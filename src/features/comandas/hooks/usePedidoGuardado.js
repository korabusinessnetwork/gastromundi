import { useRef, useState } from "react";
import { useCaixa, useComandas, useOffline, useSessao } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { ENTRAR_DE_NOVO_NESTE_APARELHO } from "@/features/caixa/regras/esperaDaFila";
import { buscarComandaAbertaPorNumero, lerDonoDaTrava } from "@/features/comandas/dados/comandas";
import { lerRastroDaComanda } from "@/features/comandas/dados/comandaQueSaiu";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import {
  A_COMANDA_MUDOU, MENSALIDADE_AO_CONFERIR, NAO_DEU_AGORA, OUTRA_ABA_LANCANDO, PRECISA_DE_INTERNET,
  detalhesDaLinha, linhasPorLancar, pedidosGuardados, qualComanda, quantidadeDaLinha, textoDaComandaEmUso, textoDoLancado, textoDoQueJaTinhaEntrado,
} from "@/features/comandas/regras/avisoDoPedidoGuardado";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { nomeTrava, travadaPorOutro } from "@/features/comandas/regras/comandaLock";
import { COMANDA_FECHADA } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { chaveLancamento, registroLancamentos } from "@/features/impressao/regras/lancamentos";
import { pegarPedido } from "@/features/qrNaMesa/dados/pedidosDaMesa";
import { pedidosNoCarrinho, porQueNaoPego, recusaDoPedido } from "@/features/qrNaMesa/regras/pedidoDaMesa";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";
import { comTravaEntreAbas } from "@/lib/offline/travaEntreAbas";
import { novoUuid } from "@/lib/uuid";

/** As recusas do provedor que já vêm com a frase da tela. */
const COM_FRASE_PROPRIA = ["espera_a_transferencia", "mensalidade_atrasada"];
const naoDeu = (error) => ({ erro: isErroDeRede(error) ? PRECISA_DE_INTERNET : NAO_DEU_AGORA });
const oQueEra = (linhas) => linhas
  .map((l) => `${quantidadeDaLinha(l)}× ${l.name}${detalhesDaLinha(l) ? ` (${detalhesDaLinha(l)})` : ""}`).join(", ");
/** Para o histórico de ações: o apelido é nome de cliente, e fica fora. O cartão da tela o mostra. */
const paraOHistorico = ({ comanda, mesa }) => qualComanda({ comanda, mesa });
const jaLancadoNa = (cartao) => `${cartao.transferencia ? "Itens de uma transferência" : "Pedido guardado"}, já ${cartao.transferencia ? "lançados" : "lançado"} na ${paraOHistorico(cartao)}`;

/**
 * Um cartão do aviso dos pedidos que não entraram na comanda (rodada 348). Nada é decidido sozinho: "Lançar de novo"
 * primeiro diz onde o pedido vai entrar, e só lança depois de a pessoa confirmar.
 *
 * Lançar é o de sempre (`addPending` e `updatePending`), e só acrescenta. O pedido sai da fila depois de estar no
 * banco, ou na própria fila como lançamento novo, se a internet cair no meio. E não entra duas vezes: o uid de cada
 * linha é o mesmo em toda tentativa, e o que já está na comanda não vai de novo.
 *
 * Os itens de uma transferência que não terminou seguem o mesmo caminho, de volta para a origem ou para o destino, que a
 * pessoa escolhe (`alvo`). Eles já tinham sido lançados, e não são descartados (ajuste 3 da revisão).
 *
 * @param {object} cartao de `pedidosGuardados`, ou de `transferenciasGuardadas`
 * @param {{ aoMudar: () => void, aoResolver: (texto: string) => void, listar?: typeof pedidosGuardados }} avisos `aoMudar`:
 *   a fila mudou. `aoResolver`: o cartão saiu do aviso, e a frase diz onde o pedido está. `listar`: de onde veio o cartão
 */
export function usePedidoGuardado(cartao, { aoMudar, aoResolver, listar = pedidosGuardados }) {
  const { currentUser } = useSessao();
  const { redeOnline, loginDaSessao = true, loginEhODaTela, estabelecimentoDaqui } = useOffline();
  const { addPending, updatePending, addLancada } = useComandas();
  const { caixaAberto } = useCaixa();
  // null: os dois botões. "lancar": a confirmação, com `aberta`. "descartar": a pergunta.
  const [passo, setPasso] = useState(null);
  // Em qual comanda pôr: a do cartão, ou a que a pessoa escolheu.
  const [alvo, setAlvo] = useState(cartao);
  const [aberta, setAberta] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Lido na hora: o segundo toque chega antes do desenho.
  const emAndamento = useRef(false);

  const daFila = () => listar(filaOffline.listar(), estabelecimentoDaqui?.()).find(({ chave }) => chave === cartao.chave);

  /**
   * Uma leitura do banco para este cartão. O login é conferido antes e depois: o de outro estabelecimento pode entrar
   * por outra aba com a leitura no caminho, e ela traria a comanda dele (ajuste 1 da revisão).
   *
   * @returns {Promise<{ lido: any }|{ erro: string }>}
   */
  const ler = async (leitura) => {
    if (!loginEhODaTela()) return { erro: ENTRAR_DE_NOVO_NESTE_APARELHO };
    let lido;
    try {
      lido = await leitura();
    } catch (error) {
      return naoDeu(error);
    }
    return loginEhODaTela() ? { lido } : { erro: ENTRAR_DE_NOVO_NESTE_APARELHO };
  };
  /**
   * Uma leitura das comandas abertas. Com a mensalidade em atraso o banco as esconde, e a tela diria que a comanda não
   * está aberta: a mesma pergunta que a gravação faz vai junto (ajuste 3 da revisão).
   */
  const lerAsAbertas = async (leitura) => {
    const { lido, erro: naoLeu } = await ler(() => Promise.all([leitura(), assinaturaAtivaNoBanco()]));
    if (naoLeu) return { erro: naoLeu };
    const [resposta, { data: emDia }] = lido;
    if (resposta.error) return naoDeu(resposta.error);
    return emDia === false ? { erro: MENSALIDADE_AO_CONFERIR } : { resposta };
  };
  /** @returns {Promise<{ aberta: object|null }|{ erro: string }>} a comanda aberta com o número do alvo, agora */
  const lerAberta = async (onde) => {
    const { resposta, erro: naoLeu } = await lerAsAbertas(() => buscarComandaAbertaPorNumero(onde.comanda));
    return naoLeu ? { erro: naoLeu } : { aberta: resposta.data ?? null };
  };

  /** Uma ação por vez neste cartão. */
  const umaPorVez = async (acao) => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setOcupado(true);
    setErro("");
    try {
      await acao();
    } catch (error) {
      setErro(naoDeu(error).erro);
    } finally {
      emAndamento.current = false;
      setOcupado(false);
    }
  };

  const mostrarSituacao = async (onde, aviso = "") => {
    const agora = await lerAberta(onde);
    if (agora.erro) { setErro(agora.erro); return; }
    setAlvo(onde);
    setAberta(agora.aberta);
    setErro(aviso);
    setPasso("lancar");
  };
  const pedirParaLancar = (onde = cartao) => umaPorVez(() => mostrarSituacao(onde));

  const resolver = (guardado, acao, msg, linhas = linhasPorLancar(guardado)) => {
    filaOffline.removerPorUid(new Set(guardado.pedidos.map(({ uid }) => uid)));
    // O histórico vai com o login do navegador: o de outro estabelecimento não recebe o pedido deste.
    if (loginEhODaTela()) logAction(currentUser?.username, acao, {
      msg, name: currentUser?.name, role: currentUser?.role, comanda: guardado.comanda, itens: linhas,
    });
  };

  /**
   * O que do cartão ainda não está em comanda nenhuma. Uma tentativa anterior pode ter lançado e a página ter fechado
   * antes de tirá-lo da fila: a comanda em que ele entrou pode estar aberta, já ter sido paga, ou ter passado os itens
   * para outra.
   *
   * @param {object|null} [jaLida] a comanda aberta com o número, se já foi lida agora
   * @returns {Promise<{ linhas: object[] }|{ erro: string }>}
   */
  const oQueFaltaLancar = async (guardado, jaLida = null) => {
    const jaLancados = [...(jaLida?.items ?? [])];
    for (const tentada of guardado.tentadas.filter((id) => id !== jaLida?.id)) {
      const { resposta: rastro, erro: naoLeu } = await lerAsAbertas(() => lerRastroDaComanda(tentada));
      if (naoLeu) return { erro: naoLeu };
      jaLancados.push(...[rastro.aberta, ...rastro.copias].flatMap((c) => [...(c?.items ?? []), ...(c?.itens_transferidos ?? [])]));
    }
    return { linhas: linhasPorLancar(guardado, jaLancados) };
  };

  /** @returns {Promise<{ erro?: string, mudou?: boolean, texto?: string }>} */
  const lancarUmaVez = async () => {
    const daqui = daFila();
    // Outra aba já o resolveu.
    if (!daqui) return {};
    const { transferencia } = daqui;
    const guardado = transferencia ? { ...daqui, ...alvo, abriu: null } : daqui;
    const agora = await lerAberta(guardado);
    if (agora.erro) return agora;

    const { linhas, erro: naoConferiu } = await oQueFaltaLancar(guardado, agora.aberta);
    if (naoConferiu) return { erro: naoConferiu };
    const lancado = { texto: textoDoLancado(guardado.comanda, { itens: Boolean(transferencia) }) };
    if (linhas.length === 0) { resolver(guardado, "itens:lancar", jaLancadoNa(guardado)); return lancado; }

    if ((agora.aberta?.id ?? null) !== (aberta?.id ?? null)) return { mudou: true };
    if (agora.aberta) {
      // Em uso, o caixa pode estar recebendo o pagamento.
      const { data: dono } = await lerDonoDaTrava(agora.aberta.id);
      if (travadaPorOutro(dono, currentUser?.username)) return { erro: textoDaComandaEmUso(guardado.comanda, nomeTrava(dono)) };
    }
    // O pedido que o cliente mandou pela mesa pode ter sido lançado por outra pessoa, pela lista. O dos itens
    // transferidos foi: ele estava na origem.
    for (const id of transferencia ? [] : pedidosNoCarrinho(linhas)) {
      const { data, error } = await pegarPedido(id);
      if (error || !data) return { erro: recusaDoPedido(error) };
      const motivo = porQueNaoPego(data);
      if (motivo) return { erro: motivo };
    }

    const naComanda = agora.aberta?.items ?? [];
    const id = agora.aberta?.id ?? guardado.abriu ?? novoUuid();
    anotarATentativa(guardado, id, { nova: !agora.aberta });
    // O papel que este computador já mandou para a cozinha, quando o pedido foi feito, não sai de novo.
    for (const { noPapel, linhas: dele } of guardado.pedidos) {
      if (noPapel) for (const { launched_at } of dele) registroLancamentos.marcar(chaveLancamento(id, launched_at));
    }
    const { error, offline } = agora.aberta
      ? await updatePending(id, { items: [...naComanda, ...linhas], total: totalItensAtivos([...naComanda, ...linhas]) }, {
        baseItems: naComanda, jaLancados: true,
        // Se a internet cair, continuam sendo os itens daquela transferência, sem quem os tire de lugar nenhum.
        ...(transferencia ? { transferencia: { chave: novoUuid(), papel: "destino", de: transferencia.de, para: transferencia.para, itens: [] } } : {}),
      })
      : await abrirComEle(guardado, id, linhas);
    if (error?.code === COMANDA_FECHADA) return { mudou: true };
    if (error) return COM_FRASE_PROPRIA.includes(error.code) ? { erro: error.message } : naoDeu(error);
    addLancada?.(id);
    const oQue = transferencia ? "Itens de uma transferência que não terminou, postos" : "Pedido que não tinha entrado, lançado";
    resolver(guardado, "itens:lancar", `${oQue} na ${paraOHistorico(guardado)}: ${oQueEra(linhasPorLancar(guardado))}`);
    return { texto: textoDoLancado(guardado.comanda, { naFila: Boolean(offline), itens: Boolean(transferencia) }) };
  };

  /**
   * Escreve na fila, antes de ir ao banco, em qual comanda o pedido vai entrar, a nova ou a que já está aberta: se a
   * página fechar depois de gravar, a tentativa seguinte a confere.
   */
  const anotarATentativa = ({ pedidos, tentadas }, id, { nova }) => {
    const ops = filaOffline.listar();
    filaOffline.atualizarVarios(new Map(pedidos.map(({ uid }) => [uid, {
      naoEntrou: { ...ops.find((op) => op.uid === uid)?.naoEntrou, tentadas: [...new Set([...tentadas, id])], ...(nova ? { abriu: id } : {}) },
    }])));
  };

  /** Abre a comanda de novo, já com o pedido. */
  const abrirComEle = ({ comanda, mesa, apelido }, id, linhas) => {
    const agora = new Date().toISOString();
    return addPending({
      id, comanda, mesa: mesa ?? "", apelido, items: linhas, status: "open", total: totalItensAtivos(linhas),
      garcom: currentUser?.name || "", created_by: currentUser?.username || "", created_at: agora, updated_at: agora,
    });
  };

  /** @returns {Promise<{ erro?: string, texto?: string }>} */
  const descartarUmaVez = async () => {
    if (!loginEhODaTela()) return { erro: ENTRAR_DE_NOVO_NESTE_APARELHO };
    const guardado = daFila();
    if (!guardado) return {};
    const todas = linhasPorLancar(guardado);
    const { linhas, erro: naoConferiu } = await oQueFaltaLancar(guardado);
    if (naoConferiu) return { erro: naoConferiu };
    const inteiro = linhas.length === 0 && todas.length > 0;
    if (inteiro) resolver(guardado, "itens:lancar", jaLancadoNa(guardado));
    else resolver(guardado, "itens:descartar", `Pedido que não tinha entrado na ${paraOHistorico(guardado)}, descartado: ${oQueEra(linhas)}`, linhas);
    return linhas.length < todas.length ? { texto: textoDoQueJaTinhaEntrado(guardado.comanda, { inteiro }) } : {};
  };

  /** O que resolve o cartão, uma aba por vez: outra pode estar com ele no meio do caminho. */
  const umaAbaPorVez = (acao) => umaPorVez(async () => {
    let fim = { erro: OUTRA_ABA_LANCANDO };
    await comTravaEntreAbas("pedido-guardado", async () => { fim = await acao(); });
    if (fim.mudou) { await mostrarSituacao(alvo, A_COMANDA_MUDOU); return; }
    if (fim.erro) { setErro(fim.erro); return; }
    if (fim.texto) aoResolver(fim.texto);
    aoMudar();
  });
  const lancar = () => umaAbaPorVez(lancarUmaVez);
  const descartar = () => umaAbaPorVez(descartarUmaVez);

  /** A pessoa leu que a transferência não aconteceu, e os itens estão numa conta: não há mais nada a guardar. */
  const entendi = () => { filaOffline.removerPorUid(new Set([cartao.chave])); aoMudar(); };

  const voltar = () => { setPasso(null); setErro(""); };
  return {
    passo, alvo, entendi, aberta, erro, ocupado, loginDaSessao, semInternet: redeOnline === false, caixaFechado: caixaAberto === false,
    pedirParaLancar, lancar, descartar, voltar, pedirParaDescartar: () => { setErro(""); setPasso("descartar"); },
  };
}
