import { useEffect, useRef } from "react";
import { baixarEstoqueNoBanco, baixarEstoqueSubprodutoNoBanco } from "@/features/estoque/dados/saldos";
import {
  gravarVendaNormalizada
} from "@/features/caixa/dados/vendas";
import { regravarComanda, atualizarComanda, excluirComanda, gravarItensComanda } from "@/features/comandas/dados/comandas";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { criarLancamento } from "@/features/financeiro/dados/financeiro";
import { emitirDocumentoFiscal } from "@/features/fiscal/dados/fiscal";
import { destinoDaNotaNoDreno } from "@/features/fiscal/regras/nfceMensagem";
import { logAction } from "@/features/auditoria/dados/logger";
import { gerarAlertaBaixaFalhou, iniciarLoteDeBaixas, fecharLoteDeBaixas } from "@/features/estoque/regras/estoque";
import { isErroDeRede } from "@/lib/offline/rede";
import {
  motivoParaGuardar,
  vendaGuardadaDaOp,
  uidsPresosSemAVenda,
  MOTIVO_CONTA_NAO_FECHA,
  MOTIVO_VENDA_GUARDADA,
} from "@/features/caixa/regras/descontoNoBanco";
import { registroDaTrocaDeCliente, escolhidoNaoServe } from "@/features/caixa/regras/clienteDaVendaGuardada";
import { receitaSemOClienteExcluido, MOTIVO_CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";
import {
  opEsperaQuemGrava,
  vendaAindaNaFila,
  vendaDaQualDepende,
  recusaPelaMensalidade,
  cargoQueOBancoLe,
  marcaDaMensalidadeDepoisDaPassada,
  MOTIVO_VENDA_RECUSADA,
} from "@/features/caixa/regras/esperaDaFila";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import { reportarFalha } from "@/lib/observabilidade";
import { separarCampos, COLUNAS_REPLAY_PENDING } from "@/lib/camposPermitidos";
import { drenarFila } from "@/lib/offline/fila";
import { filaOffline } from "@/lib/offline/filaApp";
import { comTravaEntreAbas } from "@/lib/offline/travaEntreAbas";
import { lerCargoDoTokenLocal, tokenLocalDoEstabelecimento } from "@/utils/session";

// Rodada 0.4 da revisão (D-07): com o link do provedor caído e o roteador
// ligado, o navegador segue "online" e o reenvio não tinha gatilho para
// recomeçar. Enquanto houver pendência, tenta de novo a cada minuto.
const REENVIO_PERIODICO_MS = 60_000;

// Reenvio da fila offline: quando a rede volta (e a carga terminou), reenvia
// cada operação guardada exatamente uma vez. Saiu da coordenação da carga na
// refatoração 3; o comportamento é coberto por AppContext.offlinePontaAPonta.test.jsx.
export function useDrenoFilaOffline({ cargaOffline, currentUser, loading, pendenciasOffline, products, redeOnline, tenantIdRef, drenandoRef: drenandoDoApp }) {
  // Rodada 235: a saída monta este gancho de novo, e a passada que ficou no meio
  // de um envio segue no antigo. A marca é a do app, para o login seguinte não
  // começar outra passada por cima dela.
  const drenandoDaqui = useRef(false);
  const drenandoRef = drenandoDoApp ?? drenandoDaqui;
  // Quem saiu não manda mais nada, nem quando o login seguinte é do mesmo
  // estabelecimento: a fila é dele, e sobe pela passada dele.
  const montadoRef = useRef(true);
  useEffect(() => {
    montadoRef.current = true;
    return () => { montadoRef.current = false; };
  }, []);
  const logado = Boolean(currentUser);
  // Rodada 212 (TD050): o cargo de quem está logado decide o que espera na fila
  // (a venda espera alguém que a grave). Lido na hora da passada: o reenvio de
  // cada minuto guarda a função da renderização em que foi armado.
  // Ajuste 1 da revisão: o banco decide pelo cargo do token guardado (o mesmo
  // para todas as abas, o do último login), lido a cada op; o cadastro da aba
  // é só a reserva. Ajuste 2: só o cargo do token do estabelecimento da sessão.
  const cargoRef = useRef(null);
  cargoRef.current = currentUser?.role ?? null;
  const cargoDaFila = () => cargoQueOBancoLe(lerCargoDoTokenLocal(tenantIdRef.current), cargoRef.current);
  // Quem está logado nesta aba, lido na hora (ajuste 1 da revisão): a passada
  // para assim que a sessão acaba ou muda.
  const sessaoRef = useRef(null);
  sessaoRef.current = currentUser ? String(currentUser.id ?? currentUser.username ?? "") : null;

  // Rodada 317: as vendas que o banco confirmou nesta passada. A op delas só sai da
  // fila no fim, e a receita e a nota precisam saber que a venda já está lá.
  const vendasQueSubiramRef = useRef(new Set());

  // Rodada 193 (C9): a fila só sai com alguém logado, com o estabelecimento da
  // sessão conhecido e com o token do Supabase guardado neste navegador, que é
  // o que autoriza as gravações. Sem isso (tela de login depois de sair sem
  // internet, por exemplo) cada operação iria como visitante, o banco recusaria,
  // e a recusa, que não é erro de rede, tiraria a venda da fila de vez. A fila
  // espera guardada o próximo login do mesmo estabelecimento.
  // Ajuste 2 da revisão da rodada 212: o token tem de ser do estabelecimento da
  // sessão. Ele é um só para as abas da mesma origem (o do último login), a
  // gravação vai com ele, e o banco grava no estabelecimento dele: com o token
  // de B guardado por outra aba, a venda paga de A entraria no caixa de B e
  // sumiria da fila de A. Com o token de outro estabelecimento, ou sem
  // estabelecimento (o Console), a fila espera.
  const temSessaoParaDrenar = () =>
    logado && Boolean(tenantIdRef.current) && tokenLocalDoEstabelecimento(tenantIdRef.current);

  // ── Offline-first (Leva 11): reenvio da fila local ───────────
  // Replay de uma operação guardada. Insert vira UPSERT por id: se a
  // primeira tentativa gravou mas a resposta se perdeu na queda de rede,
  // reenviar não duplica nem estoura chave única.
  // Rodada 212 (TD050): o estabelecimento bloqueado pela mensalidade para a
  // fila inteira, com tudo guardado, em vez de descartar o que o banco recusa.
  // Só pelo que o banco diz (a regra da mensalidade, pelo nome, ou a frase das
  // funções): uma recusa desconhecida não para a fila.
  const executarOpOffline = async (op) => {
    const resposta = await executarOpNoBanco(op);
    const error = resposta?.error;
    if (error && !error.guardarNaFila && !error.manterNaFila && recusaPelaMensalidade(error)) {
      return { error: { code: error.code, message: error.message, pararNaMensalidade: true } };
    }
    return resposta;
  };

  const executarOpNoBanco = (op) => {
    // Ajuste 1 da revisão (rodada 210): a receita e a nota fiscal de uma venda
    // guardada esperam com ela. A receita bateria na chave estrangeira da
    // venda e sairia da fila de vez; a nota seria recusada a cada minuto.
    // Ajuste da revisão da rodada 317: menos a da venda que o banco confirmou nesta
    // passada. Sem a trava entre abas, a recusa atrasada de outra aba carimba de novo a
    // venda que esta acabou de gravar, e a receita e a nota ficariam presas a uma venda
    // que sai da fila logo em seguida.
    const ops = filaOffline.listar();
    const vendaGuardada = vendasQueSubiramRef.current.has(vendaDaQualDepende(op)) ? null : vendaGuardadaDaOp(op, ops);
    if (vendaGuardada) {
      return Promise.resolve({ error: { guardarNaFila: true, motivoGuardada: MOTIVO_VENDA_GUARDADA, vendaId: vendaGuardada } });
    }
    // Rodada 317: a venda recusada e solta no meio desta passada (o "Enviar sem o
    // cliente" em outra aba) só sobe na próxima. A receita e a nota esperam por ela
    // na fila, sem carimbo, em vez de ir ao banco sem a venda e sair da fila de vez.
    if (vendaAindaNaFila(op, ops, vendasQueSubiramRef.current)) {
      return Promise.resolve({ error: { manterNaFila: true, message: "a venda ainda não subiu" } });
    }
    if (op.tipo === "insert") return regravarComanda(op.payload);
    // A operação dormiu no localStorage até a rede voltar, e o navegador deixa
    // qualquer um editar o localStorage. Filtrar de novo na saída custa nada e
    // garante que o que volta da fila tem a mesma forma do que entrou nela.
    if (op.tipo === "update") {
      const { campos } = separarCampos(op.changes, COLUNAS_REPLAY_PENDING);
      return atualizarComanda(op.id, campos);
    }
    if (op.tipo === "update_itens") return reenviarItensComanda(op);
    if (op.tipo === "delete") return excluirComanda(op.id);
    // Cobrança offline (não-TEF): venda fechada sem internet. Upsert por id
    // — se a primeira tentativa gravou mas a resposta se perdeu, reenviar
    // não duplica. Evento + gravação dupla só acontecem aqui, no reenvio
    // que confirmou (addSale offline pula os dois de propósito).
    if (op.tipo === "insert_venda") return reenviarVendaOffline(op);
    // O opId veio junto da operação original: reenviar com ele faz a RPC
    // reconhecer a baixa já aplicada em vez de descontar o item de novo.
    // Operação antiga (guardada antes desta versão) não tem opId — vai como
    // null e se comporta como antes, sem quebrar o dreno da fila.
    if (op.tipo === "rpc_baixar_estoque") {
      return baixarEstoqueNoBanco(op.produtoId, op.qtd, op.opId ?? null);
    }
    if (op.tipo === "rpc_baixar_estoque_subproduto") {
      return baixarEstoqueSubprodutoNoBanco(op.subprodutoId, op.qtd, op.opId ?? null);
    }
    if (op.tipo === "insert_lancamento") return reenviarLancamento(op);
    // Nota que não saiu (rede caiu, SEFAZ fora do ar, Edge indisponível) não
    // pode sumir: a venda está registrada e a obrigação fiscal continua de pé.
    if (op.tipo === "emitir_nfce") return reemitirNfceOffline(op);
    return Promise.resolve({ error: null }); // tipo desconhecido — descarta
  };

  // Ajuste 1 da revisão da rodada 313: a receita de Pix, dinheiro ou cartão de
  // uma venda que já entrou, recusada porque o cliente foi excluído enquanto ela
  // esperava (GMK03), vai de novo, com o mesmo id, sem o cliente: o dinheiro foi
  // recebido e a receita não precisa dele. O fiado recusado segue como antes.
  // Ajuste da revisão: a segunda gravação confere a sessão de novo, com a mesma
  // pergunta do continuar() da passada, porque a primeira esperou o banco. Com a
  // sessão trocada, devolve a recusa da primeira: a passada vê a sessão trocada
  // e para ali, sem gravar e sem descartar, e a receita sobe no próximo login.
  const reenviarLancamento = async (op) => {
    const sessao = sessaoRef.current;
    const tenant = tenantIdRef.current;
    const resposta = await criarLancamento(op.dados, op.usuario);
    const semCliente = receitaSemOClienteExcluido(op.dados, resposta?.error);
    if (!semCliente) return resposta;
    const mesmaSessao = montadoRef.current && sessao !== null && sessaoRef.current === sessao
      && tenantIdRef.current === tenant && tokenLocalDoEstabelecimento(tenant);
    return mesmaSessao ? criarLancamento(semCliente, op.usuario) : resposta;
  };

  // Reemissão da NFC-e de uma venda cuja primeira tentativa nem chegou ao
  // servidor. Seguro repetir: a emissão é IDEMPOTENTE por vendaId no servidor
  // (ver nfceIdempotencia) — venda com nota já autorizada recebe a mesma nota
  // de volta, nunca sai uma segunda.
  // Rodada 0.4 da revisão (D-05): itens lançados sem internet sobem pela
  // mesma função que mescla no banco, com os itens que a tela conhecia como
  // base. Assim o que outro aparelho lançou nesse meio tempo fica na conta.
  const reenviarItensComanda = async (op) => {
    const res = await gravarItensComanda({ id: op.id, items: op.items, baseUids: op.baseUids ?? [], total: op.total ?? null });
    let error = res?.error ?? null;
    // Banco sem a função (migration 20261202 não aplicada): grava como antes.
    if (error?.code === "PGRST202" || error?.code === "42883") {
      ({ error } = await atualizarComanda(op.id, { items: op.items, ...(op.total == null ? {} : { total: op.total }) }));
    }
    if (error) return { error };
    const { campos } = separarCampos(op.resto ?? {}, COLUNAS_REPLAY_PENDING);
    if (Object.keys(campos).length === 0) return { error: null };
    return atualizarComanda(op.id, { ...campos, updated_at: new Date().toISOString() });
  };

  const reemitirNfceOffline = async (op) => {
    const resultado = await emitirDocumentoFiscal(op.venda, { usuario: op.usuario });
    const destino = destinoDaNotaNoDreno(resultado, op);
    // Desfecho conclusivo (autorizada, rejeitada, pendente em contingência), a
    // emissão desligada, a cortesia, e a recusa que tentar de novo não resolve
    // (produto sem imposto, venda cancelada, nota que não confere): sai da
    // fila. A venda sem nota aparece para o gerente em Notas emitidas.
    if (destino.sai) {
      // C-5: depois de algumas falhas com número reservado, o aparelho para de
      // pedir a nota desta venda, para não gastar um número por minuto. O
      // gerente fica sabendo pelo Jarvas e inutiliza os números.
      if (destino.desistiu) {
        emitirEvento("fiscal.nfce_parou_com_numero_reservado", "fiscal", {
          venda_id: op.vendaId ?? op.venda?.id ?? null,
          numeros: destino.numerosReservados,
          falhas: destino.falhasComNumero,
        }, op.usuario);
        reportarFalha(new Error("nota fiscal parou depois de falhas com número reservado"), {
          acao: "reemitirNfceOffline", venda_id: op.vendaId ?? op.venda?.id ?? null, falhas: destino.falhasComNumero,
        });
      }
      return { error: null };
    }
    if (destino.marcar) filaOffline.atualizarPorUid(op.uid, destino.marcar);
    // Falha de conexão, sessão vencida, certificado recusado, configuração
    // ilegível, emissão em andamento, venda que ainda não subiu, falta de
    // certificado (sem_chave) ou de permissão de quem está logado: a nota
    // FICA na fila e insiste na próxima passada. D-03: sem travar o resto; as
    // vendas e comandas atrás dela continuam subindo.
    return { error: { message: "nota fiscal pendente", manterNaFila: true, motivo_fiscal: resultado?.status ?? "erro" } };
  };

  // TD009 (etapa 3) — o reenvio grava só nas tabelas relacionais. `sales`
  // não recebe mais venda nenhuma.
  //
  // Idempotência (fecha a pendência 6 do ADR-013): o cabeçalho em `vendas`
  // bate em violação de unicidade quando a venda já subiu, e as filhas não
  // são reinseridas. Antes, o `upsert` protegia a LINHA mas não o EVENTO —
  // cada passada do dreno reemitia `venda.finalizada` e o Jarvas via a
  // mesma venda várias vezes. Agora o evento só sai quando a venda foi
  // gravada de fato.
  const reenviarVendaOffline = async (op) => {
    const sale = op?.payload?.data;
    // Ajuste 1 da revisão: a venda sem os dados (fila corrompida ou editada à
    // mão) não tem o que mandar ao banco. Fica guardada com o aviso, como toda
    // venda recusada, em vez de quebrar a passada.
    if (!sale || typeof sale !== "object") {
      return { error: {
        code: null, message: "a venda da fila está sem os dados", guardarNaFila: true,
        motivoGuardada: MOTIVO_VENDA_RECUSADA, vendaId: op?.payload?.id ?? null,
      } };
    }
    // A gravação é uma transação só (registrar_venda_completa): a falha é sempre
    // da venda inteira, que não entrou. Rodada 212: o registro da falha não sai
    // mais daqui, a cada tentativa; sai uma vez, quando a venda é guardada
    // (drenarUmaVez). A rede, a mensalidade e o desconto da aba antiga não são
    // falha do sistema e não vão ao suporte.
    const resultado = await gravarVendaNormalizada(sale);

    // Cabeçalho não gravou = a venda não existe.
    // Rodada 210 (TD036, quarta parte): o desconto sem autorização (GMD01) e a
    // conta que não fecha (GMD02) NÃO descartam a venda, que já foi paga: ela
    // fica guardada neste aparelho, sem subir sozinha, até um gerente conferir
    // no aviso do caixa (decisão do dono).
    //
    // Rodada 212 (TD050): nenhuma recusa descarta mais a venda paga. A rede para
    // a fila; a mensalidade para a fila inteira até regularizar; qualquer outra
    // recusa definitiva guarda a venda no aparelho com o aviso e o "Tentar de
    // novo" (decisão do dono), e a receita e a nota esperam com ela.
    if (!resultado.cabecalhoGravado) {
      const error = resultado.falhas[0]?.error ?? { message: "falha ao gravar a venda reenviada" };
      if (isErroDeRede(error)) return { error };
      if (recusaPelaMensalidade(error)) return { error: { code: error.code, message: error.message, pararNaMensalidade: true } };
      // Ajuste da revisão da rodada 317: o cliente escolhido no quadro que não é deste
      // estabelecimento devolve a venda ao quadro para escolher outro.
      const motivo = motivoParaGuardar(error)
        ?? (escolhidoNaoServe(op, error) ? MOTIVO_CLIENTE_EXCLUIDO : MOTIVO_VENDA_RECUSADA);
      return { error: { code: error?.code ?? null, message: error?.message ?? String(error), guardarNaFila: true, motivoGuardada: motivo, vendaId: sale.id ?? op.payload.id ?? null } };
    }

    // Gravou (ou já estava no banco, `ja_existia`): a op sai da fila. O evento
    // da venda só sai na gravação de fato.
    vendasQueSubiramRef.current.add(sale.id);
    // Rodada 235: a resposta pode chegar depois de outro estabelecimento entrar
    // nesta aba, e o evento iria com o login dele.
    if (!resultado.jaExistia && tokenLocalDoEstabelecimento(op.__tenant)) {
      emitirEvento("venda.finalizada", "pdv", {
        venda_id: sale.id,
        total: sale.total ?? null,
        metodo: sale.metodo ?? sale.payment ?? null,
        itens: Array.isArray(sale.items) ? sale.items.length : null,
      }, currentUser?.username);
    }
    // Rodada 317: a venda que alguém enviou sem o cliente excluído, ou com outro,
    // entrou. O registro sai aqui, e não no toque, porque sem internet ele se perderia,
    // e a venda ainda podia ser recusada. Vale também para a que já estava no banco:
    // a primeira resposta se perdeu, e o registro não tinha saído.
    const registro = registroDaTrocaDeCliente(op);
    if (registro && tokenLocalDoEstabelecimento(op.__tenant)) logAction(registro.quem, registro.acao, registro.dados);
    return { error: null };
  };

  const drenarPendenciasOffline = async () => {
    if (drenandoRef.current || filaOffline.tamanho() === 0 || !temSessaoParaDrenar()) return;
    drenandoRef.current = true;
    try {
      // D-04: uma aba por vez. Se outra aba do sistema já está drenando, esta
      // pula a vez e tenta na próxima rodada.
      await comTravaEntreAbas("dreno-fila", drenarUmaVez);
    } finally {
      drenandoRef.current = false;
      // Relê a fila inteira no provedor que está na tela: a passada pode ter
      // guardado uma venda (rodada 210), e quem a começou pode ter saído.
      cargaOffline.definirPendencias(filaOffline.tamanho());
    }
  };

  // Ajuste 1 da revisão: a op que faz o reenvio lançar vira a recusa dela, para
  // nunca envenenar a fila. A venda fica guardada com o aviso; as outras têm o
  // destino de hoje (a recusa definitiva). A rede continua sendo a rede.
  const recusaDaExcecao = (op, erro) => {
    const error = { code: erro?.code ?? null, message: typeof erro?.message === "string" ? erro.message : String(erro) };
    if (op?.tipo !== "insert_venda" || isErroDeRede(error)) return error;
    return { ...error, guardarNaFila: true, motivoGuardada: MOTIVO_VENDA_RECUSADA, vendaId: op?.payload?.id ?? op?.payload?.data?.id ?? null };
  };

  const drenarUmaVez = async () => {
    {
      const tenantAtual = tenantIdRef.current;
      vendasQueSubiramRef.current = new Set();
      // Ajuste da revisão da rodada 317: o que ficou preso a uma venda que já não está
      // guardada volta a subir nesta passada.
      for (const uid of uidsPresosSemAVenda(filaOffline.listar(), tenantAtual)) filaOffline.atualizarPorUid(uid, { retida: null });
      // Ajuste 1 da revisão (P-01): a sessão era conferida só no começo da
      // passada. Se a caixa saía no meio (o botão Sair, a inatividade, o fim do
      // turno), o resto da fila ia ao banco sem o login: a receita da venda que
      // acabou de subir era descartada e a venda seguinte ficava recusada. Agora
      // a passada para, sem carimbo e sem descarte, assim que a sessão acaba ou
      // muda; tudo sobe no próximo login do mesmo estabelecimento.
      // Ajuste 2: também quando o token guardado deixa de ser do estabelecimento
      // da passada (outra aba entrou em outro estabelecimento, ou no Console).
      const sessaoDaPassada = sessaoRef.current;
      const continuar = () => montadoRef.current && sessaoRef.current !== null && sessaoRef.current === sessaoDaPassada
        && tenantIdRef.current === tenantAtual && tokenLocalDoEstabelecimento(tenantAtual);
      // Rodada 212 (TD050): antes da primeira gravação da passada, a mesma
      // pergunta que as regras do banco fazem. Com o estabelecimento bloqueado,
      // a alteração e a exclusão de comanda passam sem erro e sem gravar, e a
      // fila as daria por enviadas: com o "não" do banco, nada sai. Sem
      // resposta (a função não existe, outra falha), a fila segue como antes,
      // e a recusa da mensalidade ainda a para.
      let mensalidadeEmDia = null;
      const conferirMensalidade = async () => {
        const { data, error } = await assinaturaAtivaNoBanco();
        if (error) return { error: isErroDeRede(error) ? error : null };
        if (data === false) return { error: { pararNaMensalidade: true } };
        if (data === true) mensalidadeEmDia = true;
        return { error: null };
      };
      const { falhas, guardadas, enviadas, esperando, esperandoMensalidade, conferiu } = await drenarFila({
        fila: filaOffline,
        executar: executarOpOffline,
        isErroDeRede,
        tenantAtual,
        // O garçom (e outro cargo que não grava venda) logado: a venda, a
        // baixa, a receita e a nota esperam alguém do caixa, sem ir ao banco;
        // as comandas, que ele grava, sobem.
        esperar: (op, ops) => opEsperaQuemGrava(op, ops, cargoDaFila()),
        conferirAntes: conferirMensalidade,
        continuar,
        recusaDaExcecao,
      });
      // A marca da mensalidade só muda com a mesma sessão de quem começou a
      // passada: a troca de login já a limpou (OfflineProvider).
      if (continuar()) {
        const marca = marcaDaMensalidadeDepoisDaPassada({
          esperandoMensalidade, mensalidadeEmDia, enviadas, conferiu, esperando: esperando?.length ?? 0, tenant: tenantAtual,
        });
        if (marca !== undefined) cargaOffline.definirMensalidadeBloqueada?.(marca);
      }

      // A venda paga guardada por uma recusa que não devia acontecer vai ao
      // suporte uma vez por motivo, na primeira guarda daquele motivo, e não a
      // cada "Tentar de novo" (ajuste 1 da revisão: a guarda do desconto não
      // conta). O desconto da aba antiga é o caso previsto da transição, e a
      // receita e a nota que esperam a venda não são falha nenhuma.
      // Rodada 235: o que vem abaixo grava com o login guardado agora. Se a
      // passada terminou depois de outro estabelecimento entrar nesta aba, o
      // evento e o alerta de estoque de quem saiu apareceriam para ele.
      const mesmoEstabelecimento = tokenLocalDoEstabelecimento(tenantAtual);
      for (const { op, error, primeiraVez } of guardadas) {
        if (!primeiraVez || op?.tipo !== "insert_venda") continue;
        if (error?.motivoGuardada !== MOTIVO_VENDA_RECUSADA && error?.motivoGuardada !== MOTIVO_CONTA_NAO_FECHA) continue;
        reportarFalha(error, { acao: "drenarPendenciasOffline", op: op.tipo, destino: "guardada", venda_id: error.vendaId ?? null });
        if (mesmoEstabelecimento) emitirEvento("venda.gravacao.incompleta", "pdv", {
          venda_id: error.vendaId ?? null,
          etapa: "vendas",
          erro: error?.message ?? error?.code ?? "recusada",
        }, currentUser?.username);
      }
      // Um drain que descarta várias baixas de uma vez é a cara da falha
      // sistêmica: o lote junta tudo num alerta só em vez de encher o painel
      // do Jarvas com um cartão por produto da fila.
      iniciarLoteDeBaixas();
      try {
        for (const { op, error } of falhas) {
          console.error("[offline] operação descartada no reenvio:", op.tipo, error?.message);
          // Falha NÃO-rede ao drenar: a op foi descartada (não é reenfileirada)
          // e aqui mora a não-idempotência do estoque / evento reemitido. É bug
          // silencioso — reporta com o tipo da op (drenarFila já separou rede).
          reportarFalha(error, { acao: "drenarPendenciasOffline", op: op?.tipo });
          if (!mesmoEstabelecimento) continue;
          // Baixa recusada no reenvio é o MESMO furo de inventário do TD012: a
          // venda saiu, o estoque não desceu, e a op foi descartada de vez. Sem
          // este alerta o buraco só aparece na contagem física — Sentry e evento
          // são para quem desenvolve, o Jarvas é o que o gestor abre.
          if (op?.tipo === "rpc_baixar_estoque") {
            const produto = products.find(p => String(p.id) === String(op.produtoId));
            void gerarAlertaBaixaFalhou(
              { produtoId: op.produtoId, nome: produto?.name ?? null, quantidade: op.qtd, erro: error },
              currentUser?.username,
            );
          } else if (op?.tipo === "rpc_baixar_estoque_subproduto") {
            void gerarAlertaBaixaFalhou(
              { subprodutoId: op.subprodutoId, nome: op.nome ?? null, quantidade: op.qtd, erro: error },
              currentUser?.username,
            );
          }
        }
      } finally {
        void fecharLoteDeBaixas(currentUser?.username);
      }
    }
  };

  // `logado` entra nas duas listas: o reenvio de cada minuto guarda a função da
  // renderização em que foi armado, e sem refazer o efeito no logout ele
  // continuaria vendo o usuário que saiu; no login, é o que dispara o envio.
  useEffect(() => {
    if (redeOnline && !loading && logado) drenarPendenciasOffline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redeOnline, loading, pendenciasOffline, logado]);

  useEffect(() => {
    if (!redeOnline || loading || !logado) return undefined;
    const id = setInterval(() => {
      if (filaOffline.tamanho() > 0) drenarPendenciasOffline();
    }, REENVIO_PERIODICO_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redeOnline, loading, logado]);

  // Rodada 210: o aviso das vendas guardadas pede uma passada logo depois que
  // um gerente autoriza, sem esperar o minuto do reenvio periódico.
  return { drenarAgora: drenarPendenciasOffline };
}
