import { useRef, useState } from "react";
import { useCaixa, useComandas, useOffline, useSessao } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { ENTRAR_DE_NOVO_NESTE_APARELHO } from "@/features/caixa/regras/esperaDaFila";
import { buscarComandaAbertaPorNumero, lerDonoDaTrava } from "@/features/comandas/dados/comandas";
import { lerRastroDaComanda } from "@/features/comandas/dados/comandaQueSaiu";
import {
  A_COMANDA_MUDOU, NAO_DEU_AGORA, OUTRA_ABA_LANCANDO, PRECISA_DE_INTERNET,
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
const jaLancadoNa = (cartao) => `Pedido guardado, já lançado na ${qualComanda(cartao)}`;

/**
 * Um cartão do aviso dos pedidos que não entraram na comanda (rodada 348). Nada é decidido sozinho: "Lançar de novo"
 * primeiro diz onde o pedido vai entrar, e só lança depois de a pessoa confirmar.
 *
 * Lançar é o de sempre (`addPending` e `updatePending`), e só acrescenta. O pedido sai da fila depois de estar no
 * banco, ou na própria fila como lançamento novo, se a internet cair no meio. E não entra duas vezes: o uid de cada
 * linha é o mesmo em toda tentativa, e o que já está na comanda não vai de novo.
 *
 * @param {object} cartao de `pedidosGuardados`
 * @param {{ aoMudar: () => void, aoResolver: (texto: string) => void }} avisos `aoMudar`: a fila mudou. `aoResolver`: o
 *   cartão saiu do aviso, e a frase diz onde o pedido está
 */
export function usePedidoGuardado(cartao, { aoMudar, aoResolver }) {
  const { currentUser } = useSessao();
  const { redeOnline, loginDaSessao = true, loginEhODaTela, estabelecimentoDaqui } = useOffline();
  const { addPending, updatePending, addLancada } = useComandas();
  const { caixaAberto } = useCaixa();
  // null: os dois botões. "lancar": a confirmação, com `aberta`. "descartar": a pergunta.
  const [passo, setPasso] = useState(null);
  const [aberta, setAberta] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Lido na hora: o segundo toque chega antes do desenho.
  const emAndamento = useRef(false);

  const daFila = () => pedidosGuardados(filaOffline.listar(), estabelecimentoDaqui?.()).find(({ chave }) => chave === cartao.chave);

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
  /** @returns {Promise<{ aberta: object|null }|{ erro: string }>} a comanda aberta com este número, agora */
  const lerAberta = async () => {
    const { lido, erro: naoLeu } = await ler(() => buscarComandaAbertaPorNumero(cartao.comanda));
    if (naoLeu) return { erro: naoLeu };
    return lido.error ? naoDeu(lido.error) : { aberta: lido.data ?? null };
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

  const mostrarSituacao = async (aviso = "") => {
    const agora = await lerAberta();
    if (agora.erro) { setErro(agora.erro); return; }
    setAberta(agora.aberta);
    setErro(aviso);
    setPasso("lancar");
  };
  const pedirParaLancar = () => umaPorVez(() => mostrarSituacao());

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
      const { lido: rastro, erro: naoLeu } = await ler(() => lerRastroDaComanda(tentada));
      if (naoLeu) return { erro: naoLeu };
      if (rastro.error) return naoDeu(rastro.error);
      jaLancados.push(...[rastro.aberta, ...rastro.copias].flatMap((c) => [...(c?.items ?? []), ...(c?.itens_transferidos ?? [])]));
    }
    return { linhas: linhasPorLancar(guardado, jaLancados) };
  };

  /** @returns {Promise<{ erro?: string, mudou?: boolean, texto?: string }>} */
  const lancarUmaVez = async () => {
    const guardado = daFila();
    // Outra aba já o resolveu.
    if (!guardado) return {};
    const agora = await lerAberta();
    if (agora.erro) return agora;

    const { linhas, erro: naoConferiu } = await oQueFaltaLancar(guardado, agora.aberta);
    if (naoConferiu) return { erro: naoConferiu };
    const lancado = { texto: textoDoLancado(guardado.comanda) };
    if (linhas.length === 0) { resolver(guardado, "itens:lancar", jaLancadoNa(guardado)); return lancado; }

    if ((agora.aberta?.id ?? null) !== (aberta?.id ?? null)) return { mudou: true };
    if (agora.aberta) {
      // Em uso, o caixa pode estar recebendo o pagamento.
      const { data: dono } = await lerDonoDaTrava(agora.aberta.id);
      if (travadaPorOutro(dono, currentUser?.username)) return { erro: textoDaComandaEmUso(guardado.comanda, nomeTrava(dono)) };
    }
    // O pedido que o cliente mandou pela mesa pode ter sido lançado por outra pessoa, pela lista.
    for (const id of pedidosNoCarrinho(linhas)) {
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
      ? await updatePending(id, { items: [...naComanda, ...linhas], total: totalItensAtivos([...naComanda, ...linhas]) }, { baseItems: naComanda, jaLancados: true })
      : await abrirComEle(guardado, id, linhas);
    if (error?.code === COMANDA_FECHADA) return { mudou: true };
    if (error) return COM_FRASE_PROPRIA.includes(error.code) ? { erro: error.message } : naoDeu(error);
    addLancada?.(id);
    resolver(guardado, "itens:lancar", `Pedido que não tinha entrado, lançado na ${qualComanda(guardado)}: ${oQueEra(linhasPorLancar(guardado))}`);
    return { texto: textoDoLancado(guardado.comanda, { naFila: Boolean(offline) }) };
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
    else resolver(guardado, "itens:descartar", `Pedido que não tinha entrado na ${qualComanda(guardado)}, descartado: ${oQueEra(linhas)}`, linhas);
    return linhas.length < todas.length ? { texto: textoDoQueJaTinhaEntrado(guardado.comanda, { inteiro }) } : {};
  };

  /** O que resolve o cartão, uma aba por vez: outra pode estar com ele no meio do caminho. */
  const umaAbaPorVez = (acao) => umaPorVez(async () => {
    let fim = { erro: OUTRA_ABA_LANCANDO };
    await comTravaEntreAbas("pedido-guardado", async () => { fim = await acao(); });
    if (fim.mudou) { await mostrarSituacao(A_COMANDA_MUDOU); return; }
    if (fim.erro) { setErro(fim.erro); return; }
    if (fim.texto) aoResolver(fim.texto);
    aoMudar();
  });
  const lancar = () => umaAbaPorVez(lancarUmaVez);
  const descartar = () => umaAbaPorVez(descartarUmaVez);

  const voltar = () => { setPasso(null); setErro(""); };
  return {
    passo, aberta, erro, ocupado, loginDaSessao, semInternet: redeOnline === false, caixaFechado: caixaAberto === false,
    pedirParaLancar, lancar, descartar, voltar, pedirParaDescartar: () => { setErro(""); setPasso("descartar"); },
  };
}
