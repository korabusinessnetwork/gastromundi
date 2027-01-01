import { limparReservaMesa } from "@/features/mesas/dados/mesas";
import { useSessao, useOffline, useConfig, useCatalogo, useComandas, useCaixa } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { criarLancamento } from "@/features/financeiro/dados/financeiro";
import { emitirDocumentoFiscal, emissaoFiscalLigada } from "@/features/fiscal/dados/fiscal";
import { destDoCliente } from "@/features/fiscal/regras/nfceVenda";
import { notaFicaNaFila } from "@/features/fiscal/regras/nfceMensagem";
import { processarPagamentoTef, metodoUsaTef } from "@/features/pdv/regras/tef";
import { consumoParaEstoque } from "@/utils/conversaoUnidades";
import { estoqueDaVenda, subprodutosDaVenda } from "@/features/pdv/regras/estoqueDaVenda";
import { isErroDeRede } from "@/lib/offline/rede";
import { round2 } from "@/features/caixa/regras/vendas";
import { reportarFalha, resumoErro } from "@/lib/observabilidade";
import { iniciarLoteDeBaixas, fecharLoteDeBaixas } from "@/features/estoque/regras/estoque";
import { hojeLocalISO, diaLocalDaqui } from "@/utils/datas";
import { ehLinha, porQueNaoSoma, totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { recusaPorClienteExcluido, avisoDoFiadoSemCliente, receitaSemOClienteExcluido } from "@/features/clientes/regras/clienteComFiado";

import { formatarReais } from "@/lib/dinheiro";
// Normalizado por nome: "fiado" ainda não existe como meio de pagamento
// cadastrado hoje, mas a checagem já fica pronta para quando existir
// (via meiosPagamento/metodosCustom em ConfiguracoesView).
const isFiado = (metodo) => String(metodo ?? "").trim().toLowerCase() === "fiado";

/**
 * TD011 — extraído de PDVView.handleConfirmPayment para ser testável
 * isoladamente (sem montar a árvore inteira do PDV). Mesma lógica de
 * antes, sem mudança de comportamento: grava a venda, remove a
 * pending, libera a reserva da mesa, desconta estoque dos itens
 * vendidos e registra o log de auditoria.
 *
 * Módulo Financeiro (fase 1): depois da venda gravada, cria a receita
 * automática por pagamento — fire-and-forget, nunca bloqueia a venda.
 * Pagamentos normais viram receita 'recebido'; pagamentos 'fiado'
 * viram conta a receber ('previsto', vencimento em 30 dias).
 *
 * NFC-e (`@/features/fiscal/dados/fiscal`) e TEF (`@/lib/tef`) são chamados
 * aqui, também fire-and-forget. A nota sai quando a emissão está ligada
 * (decisão 054: o pacote libera a NFC-e, o adicional `nfe` saiu do caminho);
 * o TEF, só com o add-on `tef`. Sem nenhum dos dois, o pagamento é idêntico
 * a antes desta fase existir.
 *
 * O chamador (PDVView) continua responsável por setSalvando/try-catch
 * e por voltar para a grade de comandas (handleBack) após concluir.
 *
 * `semComanda` (venda de balcão, PDV rápido do Palm): a venda não nasceu
 * de uma linha em `pending`, então não há o que remover nem risco de
 * cobrança dupla por comanda que "não sai da grade". Com a opção ligada
 * o passo de remoção é PULADO por inteiro — sem DELETE inútil e sem o
 * erro de remoção, que no balcão seria um alarme falso. Chamador que não
 * passa nada (todo o PDV de desktop) segue idêntico a antes.
 */
export function useFinalizarPagamento() {
  const { currentUser, addonHabilitado } = useSessao();
  const { redeOnline, enfileirarOffline, aindaNesteEstabelecimento, aindaComQuemPediu } = useOffline();
  const { metodosTef } = useConfig();
  const { baixarEstoque, baixarEstoqueSubproduto, products } = useCatalogo();
  const { removePending } = useComandas();
  const { addSale, conferirCaixaAberto } = useCaixa();

  const finalizarPagamento = async (selected, cartItems, { vendaId, pagamentos, total, taxaServico, valorTaxa, ajuste, valorAjuste, clienteId, cliente, dest }, { onNfce, onAviso, semComanda = false } = {}) => {
    // TEF é só online: a maquininha precisa de comunicação em tempo real —
    // não dá pra "guardar pra depois" uma cobrança de cartão. Métodos sem
    // TEF (dinheiro, Pix etc.) podem fechar offline: a venda entra na fila
    // local e sobe quando a internet voltar.
    const exigeTef = (m) => addonHabilitado?.("tef") && metodoUsaTef(m, metodosTef);
    if (!redeOnline && (pagamentos ?? []).some((p) => exigeTef(p?.metodo))) {
      throw new Error("Sem internet: pagamento pela maquininha (TEF) fica indisponível. Cobre em dinheiro, Pix ou outro método, ou aguarde a conexão voltar.");
    }
    // O plano de quem cobra, lido antes da primeira espera: depois dela, a pessoa
    // pode ter saído e o plano ser o de outro estabelecimento.
    const temTef = addonHabilitado?.("tef");
    // D-12: outro aparelho pode ter fechado o caixa com esta tela aberta, e a
    // venda entraria numa sessão que o fechamento não soma mais. Sem resposta
    // do banco (sem internet), segue como antes.
    const doBanco = (await conferirCaixaAberto?.()) ?? {};
    if (doBanco.caixaAberto === false) {
      throw new Error("O caixa foi fechado em outro aparelho. Abra o caixa para continuar a venda.");
    }
    const itensAcumulados = Array.isArray(selected.items) ? selected.items : [];
    const itensLocais     = cartItems.map(({ _key, ...rest }) => rest);
    const todosItens      = [...itensAcumulados, ...itensLocais].filter(ehLinha);
    // P7 — arredonda o subtotal na ORIGEM (não só na gravação em vendas.js):
    // este `subtotal` vai para recibo, UI e sales.data; sem round2 o erro de
    // ponto flutuante (0.1+0.2) vazaria para essas superfícies.
    // Rodada 342, ajuste 3: a mesma soma da tela de receber. O item que não dá para ler para a venda aqui,
    // antes de qualquer gravação: somado, ele fazia a comanda inteira ser gravada por R$ 0,00.
    const contaIlegivel   = porQueNaoSoma(todosItens);
    if (contaIlegivel) throw new Error(contaIlegivel);
    const subtotal        = totalItensAtivos(todosItens);
    // Mesmo motivo do subtotal acima: o total chega pronto do chamador e vai
    // direto para sales.data, para o recibo e para o log. Um chamador que
    // some centavos sem arredondar (divisão da conta, taxa, desconto) gravava
    // 47.900000000000006 como o valor cobrado do cliente.
    const totalVenda      = round2(total);

    const sale = {
      // O checkout manda o id em que a autorização do desconto foi registrada
      // (rodada 210); quem não manda (o PDV rápido do celular) ganha um novo.
      id:          vendaId ?? crypto.randomUUID(),
      comanda:     selected.comanda,
      // A mesa da comanda vai para vendas.mesa (rodada 293, g25); sem mesa, nula.
      // O PDV rápido do celular manda a comanda de balcão com mesa nula de
      // propósito, e a venda dele continua sem mesa.
      mesa:        selected.mesa || null,
      items:       todosItens,
      subtotal,
      taxaServico: taxaServico ?? false,
      valorTaxa:   valorTaxa   ?? 0,
      ajuste:      ajuste      ?? null,
      valorAjuste: valorAjuste ?? 0,
      total:       totalVenda,
      pagamentos,
      cashier:     currentUser?.name || "",
      // C3 — preserva quem lançou a comanda (garçom), não só quem cobrou
      // (cashier). Permite atribuir a venda finalizada ao garçom no painel.
      garcom:      selected.garcom     ?? null,
      created_by:  selected.created_by ?? null,
      clienteId:   clienteId ?? null, // F010 — vínculo opcional ao cliente
      // Destinatário fiscal (CPF/CNPJ na nota). Quando a etapa "CPF na nota"
      // resolve o documento (objeto informado ou null para anônima), ele manda.
      // Sem esse passo (payload sem `dest`), cai no automático: puxa o documento
      // do cliente vinculado — sem cliente/documento, null e a NFC-e sai anônima.
      dest:        dest !== undefined ? dest : destDoCliente(cliente),
      at:          new Date().toISOString(),
    };

    // Rodada 317, ajuste da revisão: a venda que foi para a fila leva junto a receita, a
    // conta a receber e a nota fiscal dela (abaixo).
    const vendaNaFila = Boolean((await addSale(sale))?.offline);
    // Ajuste da revisão da rodada 235: a pessoa pode sair e outra entrar nesta aba,
    // até de outro estabelecimento, com a venda pela metade. Cada passo daqui em diante confere
    // antes de gravar (`addSale`, `removePending` e as baixas conferem sozinhos), e
    // o que falta vai para a fila, com o carimbo de quem cobrou.

    // Financeiro (fase 1): receita automática por pagamento — nunca bloqueia a venda.
    void (async () => {
      try {
        // Dia LOCAL do estabelecimento, nunca o dia UTC: comanda fechada às
        // 21h30 pertence à noite de hoje, não ao Financeiro de amanhã.
        const hoje = hojeLocalISO();
        for (const p of pagamentos ?? []) {
          const valorPagamento = Number(p?.valor) || 0;
          if (!p?.metodo || valorPagamento <= 0) continue;

          // D-06: id gerado aqui, para o reenvio pela fila não criar uma
          // segunda receita quando a primeira gravou e a resposta se perdeu.
          const id = crypto.randomUUID();
          const dados = isFiado(p.metodo)
            ? {
                id,
                tipo: "receita", categoria: "vendas",
                descricao: `Fiado, comanda ${selected.comanda}`,
                valor: valorPagamento, competencia: hoje,
                vencimento: diaLocalDaqui(30),
                status: "previsto",
                origem: "venda", venda_id: sale.id, cliente_id: clienteId ?? null,
              }
            : {
                id,
                tipo: "receita", categoria: "vendas",
                descricao: `Venda, comanda ${selected.comanda}`,
                valor: valorPagamento, competencia: hoje, status: "recebido",
                origem: "venda", venda_id: sale.id, cliente_id: clienteId ?? null,
              };
          // A venda que está na fila ainda não existe no banco: se a internet volta
          // neste instante, a receita tentada direto é recusada (a chave da venda), não
          // é erro de rede, e o Financeiro ficava sem ela. Vai para a fila, atrás da venda.
          let naFila = vendaNaFila || !aindaComQuemPediu();
          let gravar = dados;
          let { error } = naFila ? { error: null } : await criarLancamento(gravar, currentUser?.username);
          // Ajuste 1 da revisão da rodada 313: o cliente foi excluído entre a
          // venda e a receita, e o banco recusou a receita de Pix, dinheiro ou
          // cartão (GMK03). O dinheiro foi recebido: ela vai de novo, com o
          // mesmo id, sem o cliente. O fiado segue para o aviso abaixo.
          const semCliente = naFila ? null : receitaSemOClienteExcluido(gravar, error);
          if (semCliente) {
            gravar = semCliente;
            // Ajuste da revisão: a primeira gravação esperou o banco, e a pessoa
            // pode ter saído nesse meio tempo. Com o login trocado, a receita vai
            // para a fila, já sem o cliente, como no primeiro passo.
            naFila = !aindaComQuemPediu();
            if (!naFila) ({ error } = await criarLancamento(gravar, currentUser?.username));
          }
          // Sem internet a receita não se perde: entra na fila local e é
          // recriada no reenvio. Outros erros seguem fire-and-forget (a
          // venda nunca é bloqueada pelo financeiro).
          if (naFila || isErroDeRede(error)) enfileirarOffline({ tipo: "insert_lancamento", dados: gravar, usuario: currentUser?.username });
          // Fiado é a dívida do cliente: o saldo devedor sai deste lançamento.
          // Recusado pelo servidor (permissão, validação), a venda continua
          // gravada, mas o cliente sairia sem dever nada e ninguém saberia.
          // Avisa o operador com o caminho e sobe para o diagnóstico.
          else if (error && isFiado(p.metodo)) {
            reportarFalha(error, { risco: "fiado_sem_divida", acao: "criarLancamento", comanda: selected.comanda, venda_id: sale.id });
            // Rodada 313: o cliente foi excluído entre a venda e o fiado (GMK03).
            // Não há mais ficha onde lançar: o aviso diz o que aconteceu.
            const conta = cliente?.nome ? `de ${cliente.nome}` : "do cliente";
            onAviso?.(recusaPorClienteExcluido(error)
              ? avisoDoFiadoSemCliente(valorPagamento)
              : `A venda foi registrada, mas o fiado não entrou na conta ${conta}. Lance ${formatarReais(valorPagamento)} na ficha do cliente.`);
          }
        }
      } catch (err) {
        console.error("financeiro (receita por venda):", resumoErro(err));
      }
    })();

    // NFC-e: fire-and-forget, nunca bloqueia nem quebra a venda. Decisão 054:
    // o caixa olha só se a emissão está ligada (e o certificado vale, ver
    // emitirDocumentoFiscal); o adicional `nfe` saiu do caminho.
    void (async () => {
      // Com a emissão desligada, a venda sai sem nota: nada de aviso nem de
      // fila (regra do dono, 2026-12-03).
      if (aindaComQuemPediu() && !(await emissaoFiscalLigada())) return;
      // Emitida daqui, a nota sairia com o certificado de quem entrou.
      if (!aindaComQuemPediu()) {
        enfileirarOffline({ tipo: "emitir_nfce", vendaId: sale.id, venda: sale, usuario: currentUser?.username });
        return;
      }
      // Integração da rodada 317: a venda está na fila e ainda não existe no banco, então a
      // nota tentada agora seria recusada. Ela espera na fila, atrás da venda, e muda junto
      // se a venda sair sem o cliente. Pendurada na emissão, entrava depois, com o nome dele.
      if (vendaNaFila) {
        enfileirarOffline({ tipo: "emitir_nfce", vendaId: sale.id, venda: sale, usuario: currentUser?.username });
        onNfce?.({ estado: "concluido", resultado: { status: "erro", vendaId: sale.id, naFila: true }, venda: sale });
        return;
      }
      // Leva 7: a modal do cupom abre JÁ em 'emitindo' (logo aqui, antes do
      // round-trip) e se atualiza para 'concluido' quando a promise resolve —
      // sem NUNCA dar await (a venda não pode esperar a SEFAZ). Sem callback
      // (ex.: chamador sem UI de cupom) o comportamento é idêntico a antes.
      onNfce?.({ estado: "emitindo", resultado: null, venda: sale });
      // Nota que não saiu por falha de conexão (ou por uma pendência que se
      // resolve sozinha, como o certificado trocado) não pode sumir: vai para
      // a fila local e o sistema reemite sozinho. Seguro repetir porque a
      // emissão é idempotente por vendaId no servidor (ver nfceIdempotencia).
      // Recusa que tentar de novo não resolve (produto sem imposto, sem
      // permissão, venda cancelada) não entra na fila (T-1, T-11, C-4).
      const enfileirarNota = (extra = {}) =>
        enfileirarOffline({ tipo: "emitir_nfce", vendaId: sale.id, venda: sale, usuario: currentUser?.username, ...extra });
      emitirDocumentoFiscal(sale, { usuario: currentUser?.username })
        .then((resultado) => {
          if (resultado?.status === "desligada") { onNfce?.({ estado: "desligada", resultado, venda: sale }); return; }
          const naFila = notaFicaNaFila(resultado);
          // C-5: a falha com número reservado conta, para o aparelho parar de
          // pedir a nota (e gastar número) depois de algumas.
          if (naFila) {
            enfileirarNota(resultado.status === "numero_reservado"
              ? { falhasComNumero: 1, numerosReservados: resultado.numero != null ? [resultado.numero] : [] }
              : {});
          }
          onNfce?.({ estado: "concluido", resultado: { ...resultado, naFila }, venda: sale });
        })
        .catch((err) => {
          // emitirDocumentoFiscal já é "nunca lança"; o catch é rede de
          // segurança e ainda assim conclui a modal (nunca a deixa girando).
          console.error("fiscal (nf-e):", resumoErro(err));
          enfileirarNota();
          onNfce?.({
            estado: "concluido",
            resultado: { status: "erro", vendaId: sale.id, detalhe: err?.message ?? "Falha ao emitir NFC-e.", naFila: true },
            venda: sale,
          });
        });
    })();
    if (temTef && aindaNesteEstabelecimento()) {
      for (const p of pagamentos ?? []) {
        if (!metodoUsaTef(p?.metodo, metodosTef)) continue;
        void processarPagamentoTef(p, { usuario: currentUser?.username, comanda: selected.comanda }).catch((err) => {
          console.error("tef:", resumoErro(err));
        });
      }
    }

    // Venda já está gravada — se a remoção da pending falhar, a comanda
    // reaparece na grade e o operador cobra DE NOVO (cobrança dupla).
    // Tenta uma segunda vez e, se ainda falhar, avisa alto no fim do fluxo.
    let remocaoFalhou = null;
    // Venda de balcão não tem linha em `pending`: não há remoção a fazer
    // nem cobrança dupla possível — o passo inteiro não se aplica.
    if (!semComanda) {
      let { error } = await removePending(selected.id);
      if (error) ({ error } = await removePending(selected.id));
      remocaoFalhou = error ?? null;
    }
    if (selected.mesa && aindaNesteEstabelecimento()) {
      limparReservaMesa(selected.mesa)
        .then(() => {}, (err) => console.error("Falha ao limpar reserva da mesa:", resumoErro(err)));
    }

    // Desconta estoque dos itens vendidos. A conta (itens ativos com produto,
    // produtos de combo e opções escolhidas) mora em estoqueDaVenda, a mesma
    // que o cancelamento usa para devolver (R-07). O combo sem principal baixa
    // os outros produtos e os subprodutos dele também (rodada 331, TD088).
    const delta = estoqueDaVenda(todosItens);
    // Baixas recusadas pelo servidor (RLS, constraint...). Offline não conta:
    // a RPC entra na fila local e é reaplicada quando a conexão voltar.
    const baixasFalhadas = [];
    // Abre o lote antes da primeira baixa: se a venda inteira falhar em
    // descontar (RLS caída, sessão expirada), o gestor recebe UM alerta
    // dizendo que o sistema não está descontando, e não um cartão por
    // produto repetindo a mesma frase. `finally` porque um lote deixado
    // aberto engoliria os alertas das vendas seguintes.
    iniciarLoteDeBaixas();
    try {
      for (const [prodId, qty] of Object.entries(delta)) {
        // Todo item vendido passa pela baixa, sem exceção — quem decide se há
        // o que descontar é o servidor, não o mapa que este aparelho tem na
        // memória. Antes, produto fora do mapa era pulado como "sem controle
        // de estoque"; como `addProduct` nunca criou a linha, isso valia para
        // TODO produto cadastrado pelo app: vendia sem descontar, para sempre,
        // e a tela de Estoque mostrava "0" como se fosse saldo. Estoque zerado
        // também não pula: a RPC clampa em zero e o Jarvas sinaliza a venda
        // sem estoque (oversell).
        const produto = (products ?? []).find(p => String(p.id) === prodId);
        // Crítico 7 — converte a quantidade vendida (unidade de consumo)
        // para unidade de estoque via fator_consumo_estoque do produto.
        const qtdEstoque = produto ? consumoParaEstoque(qty, produto) : qty;
        // Com a venda: a chave da baixa sai dela, e é por essa chave que o
        // cancelamento acha o que de fato saiu do saldo e devolve só isso
        // (rodada 295).
        const { error } = (await baixarEstoque(prodId, qtdEstoque, { vendaId: sale.id })) ?? {};
        if (error) baixasFalhadas.push({ produto_id: prodId, nome: produto?.name ?? null, quantidade: qtdEstoque });
      }

      // B4 — combos também descontam o estoque dos subprodutos que os compõem
      // (a receita viaja no item do carrinho; só entram os com controla_estoque).
      // Mesma filosofia da baixa do principal: nunca bloqueia nem quebra a venda.
      for (const baixa of subprodutosDaVenda(todosItens)) {
        const { error } = (await baixarEstoqueSubproduto(baixa.subprodutoId, baixa.qtd, baixa.nome)) ?? {};
        if (error) baixasFalhadas.push({ subproduto_id: baixa.subprodutoId, nome: baixa.nome ?? null, quantidade: baixa.qtd });
      }
    } finally {
      void fecharLoteDeBaixas(currentUser?.username);
    }

    // Com outro estabelecimento já nesta aba, a atividade iria com o login dele.
    const registrarAtividade = (...dados) => { if (aindaNesteEstabelecimento()) logAction(...dados); };
    const metodoResumo = (pagamentos ?? []).map(p => p?.metodo).filter(Boolean).join(" + ") || "—";
    registrarAtividade(currentUser?.username, "comanda:finalizar", { msg: `Comanda ${selected.comanda} finalizada · ${formatarReais(totalVenda)} · ${metodoResumo}`, name: currentUser?.name, role: currentUser?.role, comanda: selected.comanda, total: totalVenda, metodo: metodoResumo });

    // As baixas de estoque nunca bloqueiam a venda (decisão antiga), mas até
    // aqui o retorno delas era jogado fora: a venda saía como sucesso total
    // enquanto o estoque ficava sem descontar, e ninguém ligava um furo de
    // inventário à comanda que o causou. Mesmo padrão do `remocaoFalhou`
    // acima: registra o que falhou, sem atrapalhar a venda.
    if (baixasFalhadas.length) {
      registrarAtividade(currentUser?.username, "comanda:finalizar:estoque_falhou", {
        msg: `Venda da comanda ${selected.comanda} gravada, mas ${baixasFalhadas.length} baixa(s) de estoque não foram aplicadas`,
        name: currentUser?.name, role: currentUser?.role,
        comanda: selected.comanda, venda_id: sale.id, itens: baixasFalhadas,
      });
    }

    if (remocaoFalhou) {
      registrarAtividade(currentUser?.username, "comanda:finalizar:remocao_falhou", { msg: `Venda gravada, mas a comanda ${selected.comanda} não foi removida da grade`, name: currentUser?.name, role: currentUser?.role, comanda: selected.comanda, venda_id: sale.id, erro: remocaoFalhou?.message ?? String(remocaoFalhou) });
      // Risco de cobrança dupla: a venda gravou mas a comanda não saiu da
      // grade (removePending falhou nas 2 tentativas). É exatamente o tipo de
      // falha silenciosa que o operador pode não notar — sobe pro Sentry.
      reportarFalha(remocaoFalhou, { risco: "cobranca_dupla", acao: "removePending", comanda: selected.comanda, venda_id: sale.id });
      // Lança DEPOIS dos efeitos (mesa/estoque/log) para não perdê-los:
      // o CheckoutView exibe esta mensagem e o operador resolve manualmente.
      throw new Error(`Venda registrada, mas a comanda ${selected.comanda} não saiu da tela. NÃO cobre de novo, feche a comanda manualmente.`);
    }

    return sale;
  };

  return { finalizarPagamento };
}
