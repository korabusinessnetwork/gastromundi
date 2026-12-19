import { useEffect, useRef } from "react";
import { baixarEstoqueNoBanco, baixarEstoqueSubprodutoNoBanco } from "@/features/estoque/dados/saldos";
import {
  gravarVendaNormalizada
} from "@/features/caixa/dados/vendas";
import { regravarComanda, atualizarComanda, excluirComanda, gravarItensComanda } from "@/features/comandas/dados/comandas";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { criarLancamento } from "@/features/financeiro/dados/financeiro";
import { emitirDocumentoFiscal } from "@/features/fiscal/dados/fiscal";
import { gerarAlertaBaixaFalhou, iniciarLoteDeBaixas, fecharLoteDeBaixas } from "@/features/estoque/regras/estoque";
import { isErroDeRede } from "@/lib/offline/rede";
import {
  motivoParaGuardar,
  vendaGuardadaDaOp,
  MOTIVO_DESCONTO_SEM_AUTORIZACAO,
  MOTIVO_VENDA_GUARDADA,
} from "@/features/caixa/regras/descontoNoBanco";
import { reportarFalha } from "@/lib/observabilidade";
import { separarCampos, COLUNAS_REPLAY_PENDING } from "@/lib/camposPermitidos";
import { drenarFila } from "@/lib/offline/fila";
import { filaOffline } from "@/lib/offline/filaApp";
import { comTravaEntreAbas } from "@/lib/offline/travaEntreAbas";
import { lerTokenAuthLocal } from "@/utils/session";

// Rodada 0.4 da revisão (D-07): com o link do provedor caído e o roteador
// ligado, o navegador segue "online" e o reenvio não tinha gatilho para
// recomeçar. Enquanto houver pendência, tenta de novo a cada minuto.
const REENVIO_PERIODICO_MS = 60_000;

// Reenvio da fila offline: quando a rede volta (e a carga terminou), reenvia
// cada operação guardada exatamente uma vez. Saiu da coordenação da carga na
// refatoração 3; o comportamento é coberto por AppContext.offlinePontaAPonta.test.jsx.
export function useDrenoFilaOffline({ cargaOffline, currentUser, loading, pendenciasOffline, products, redeOnline, tenantIdRef }) {
  const drenandoRef = useRef(false);
  const logado = Boolean(currentUser);

  // Rodada 193 (C9): a fila só sai com alguém logado, com o estabelecimento da
  // sessão conhecido e com o token do Supabase guardado neste navegador, que é
  // o que autoriza as gravações. Sem isso (tela de login depois de sair sem
  // internet, por exemplo) cada operação iria como visitante, o banco recusaria,
  // e a recusa, que não é erro de rede, tiraria a venda da fila de vez. A fila
  // espera guardada o próximo login do mesmo estabelecimento.
  const temSessaoParaDrenar = () =>
    logado && Boolean(tenantIdRef.current) && lerTokenAuthLocal() !== null;

  // ── Offline-first (Leva 11): reenvio da fila local ───────────
  // Replay de uma operação guardada. Insert vira UPSERT por id: se a
  // primeira tentativa gravou mas a resposta se perdeu na queda de rede,
  // reenviar não duplica nem estoura chave única.
  const executarOpOffline = (op) => {
    // Ajuste 1 da revisão (rodada 210): a receita e a nota fiscal de uma venda
    // guardada esperam com ela. A receita bateria na chave estrangeira da
    // venda e sairia da fila de vez; a nota seria recusada a cada minuto.
    const vendaGuardada = vendaGuardadaDaOp(op, filaOffline.listar());
    if (vendaGuardada) {
      return Promise.resolve({ error: { guardarNaFila: true, motivoGuardada: MOTIVO_VENDA_GUARDADA, vendaId: vendaGuardada } });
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
    if (op.tipo === "insert_lancamento") return criarLancamento(op.dados, op.usuario);
    // Nota que não saiu (rede caiu, SEFAZ fora do ar, Edge indisponível) não
    // pode sumir: a venda está registrada e a obrigação fiscal continua de pé.
    if (op.tipo === "emitir_nfce") return reemitirNfceOffline(op);
    return Promise.resolve({ error: null }); // tipo desconhecido — descarta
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
    // Desfecho conclusivo (autorizada, rejeitada, ou pendente em contingência):
    // a nota tem destino e agora existe em nfce_emitidas — sai da fila.
    if (["autorizada", "rejeitada", "pendente"].includes(resultado?.status)) return { error: null };
    // O estabelecimento não emite nota (sem configuração ou emissão
    // desligada): a venda é sem nota, então a nota sai da fila.
    if (resultado?.status === "desligada") return { error: null };
    // C4 da varredura de 2026-12-17: venda sem valor a pagar (cortesia) não
    // gera nota. Sai da fila, inclusive a que um caixa com a página antiga
    // enfileirou depois de a função de emissão recusar com 422.
    if (resultado?.status === "sem_valor") return { error: null };
    // "erro" (rede/servidor) e "sem_chave" (config fiscal incompleta): a nota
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
    const sale = op.payload.data;
    const resultado = await gravarVendaNormalizada(sale, {
      onFalha: ({ etapa, error: e, venda_id }) => {
        // Rede caiu no meio do dreno: a op fica na fila e volta na próxima
        // passada. Isso é o dreno funcionando, não inconsistência de dado.
        if (isErroDeRede(e)) return;
        // Rodada 210: a venda com desconto sem autorização (da aba aberta antes
        // da atualização) fica guardada com aviso no caixa. É o caso de
        // transição previsto, não falha do sistema.
        if (motivoParaGuardar(e) === MOTIVO_DESCONTO_SEM_AUTORIZACAO) return;
        console.error(`gravação de venda (${etapa}) venda ${venda_id}:`, e);
        reportarFalha(e, { acao: "persistirVendaNormalizada", etapa, tabela: "vendas", venda_id, origem: "reenvioOffline" });
        emitirEvento("venda.gravacao.incompleta", "pdv", {
          venda_id,
          etapa,
          erro: e?.message ?? e?.code ?? String(e),
        }, currentUser?.username);
      },
    });

    // Cabeçalho não gravou = a venda não existe. Devolve o erro para o dreno
    // decidir: erro de rede para a fila inteira e preserva a venda; erro
    // definitivo (RLS, constraint) tira a op e vira aviso na tela.
    // Rodada 210 (TD036, quarta parte): o desconto sem autorização (GMD01) e a
    // conta que não fecha (GMD02) NÃO descartam a venda, que já foi paga: ela
    // fica guardada neste aparelho, sem subir sozinha, até um gerente conferir
    // no aviso do caixa (decisão do dono).
    if (!resultado.cabecalhoGravado) {
      const error = resultado.falhas[0]?.error ?? { message: "falha ao gravar a venda reenviada" };
      const motivo = motivoParaGuardar(error);
      if (motivo) return { error: { code: error.code, message: error.message, guardarNaFila: true, motivoGuardada: motivo, vendaId: sale.id } };
      return { error };
    }

    // Cabeçalho gravou e alguma filha falhou: a venda EXISTE e está
    // incompleta. Manter na fila reprocessaria só o cabeçalho (unicidade),
    // sem nunca consertar a filha — então a op sai e a inconsistência já
    // foi registrada pelo onFalha acima.
    if (!resultado.jaExistia) {
      emitirEvento("venda.finalizada", "pdv", {
        venda_id: sale.id,
        total: sale.total ?? null,
        metodo: sale.metodo ?? sale.payment ?? null,
        itens: Array.isArray(sale.items) ? sale.items.length : null,
      }, currentUser?.username);
    }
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
      cargaOffline.definirPendencias(filaOffline.tamanho());
      // A passada pode ter guardado uma venda (rodada 210): o aviso relê a fila.
      cargaOffline.atualizarVendasGuardadas?.();
    }
  };

  const drenarUmaVez = async () => {
    {
      const { falhas } = await drenarFila({ fila: filaOffline, executar: executarOpOffline, isErroDeRede, tenantAtual: tenantIdRef.current });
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
