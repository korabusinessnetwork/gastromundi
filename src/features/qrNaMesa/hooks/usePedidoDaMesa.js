import { useEffect, useRef, useState } from "react";
import { useComandas, useOffline } from "@/context/AppContext";
import { sessaoMudou } from "@/context/sessaoMudou";
import { reportarFalha } from "@/lib/observabilidade";
import { listarCombosParaVenda } from "@/features/cardapio/dados/combos";
import { carregarTodosGrupos } from "@/features/cardapio/dados/gruposEscolha";
import { nomeTrava } from "@/features/comandas/regras/comandaLock";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { pegarPedido, recusarPedido, anotarPedido } from "@/features/qrNaMesa/dados/pedidosDaMesa";
import {
  comandaDoPedido, comandasParaOPedido, itemEscolhido, montarItensDoPedido, numeroSugerido, pedidoSemExplicacao, pedidosNoCarrinho,
  porQueForaDaVenda, porQueNaoPego, recusaDoPedido, semOPedido,
} from "@/features/qrNaMesa/regras/pedidoDaMesa";

// Com a internet ruim, a conferência não pode segurar o Lançar pedido: sem resposta nesse
// prazo ele segue, e quem cuida é o caminho sem internet de sempre.
const CONFERIR_ATE_MS = 5_000;
const SEM_RESPOSTA = { message: "tempo limite" };
const semResposta = () => new Promise((responder) => { setTimeout(() => responder({ data: null, error: SEM_RESPOSTA }), CONFERIR_ATE_MS); });

const SEM_OPCOES = "Não deu para carregar as opções dos produtos. Toque de novo.";

/**
 * O pedido que o cliente mandou pela mesa, do toque em "Ver pedido" até o Lançar pedido
 * de sempre (rodada 320). Aqui só há o que é comum ao computador e ao celular; quem sabe
 * entrar na comanda é cada tela, por `entrar`.
 *
 * O banco dá o pedido a um aparelho de cada vez. Ele é pego ao pôr no carrinho, e a vez é
 * conferida de novo ao lançar: quem ficou com os itens no carrinho depois de outro ter
 * lançado não lança outra vez. Desistir não precisa avisar ninguém, porque o pedido só
 * sai da lista quando a marca dele aparece numa comanda gravada.
 *
 * @param {{ products: object[], abertas: object[], cartItems: object[], setCartItems: Function, emUsoPorOutro: (order: object) => boolean,
 *   avisar: (texto: string) => void, entrar: (destino: object, naMao: object) => void,
 *   impedimento?: (p: { vendo: object, naMao: object|null }) => string, aoCompletar?: () => void }} p
 */
export function usePedidoDaMesa({ products, abertas, cartItems, setCartItems, emUsoPorOutro, avisar, entrar, impedimento, aoCompletar }) {
  const { redeOnline, aindaComQuemPediu } = useOffline();
  const { pending } = useComandas();
  // O pedido aberto na folha, e em que passo ela está: "pedido", "comanda" ou "recusar".
  const [vendo, setVendo] = useState(null);
  const [passo, setPasso] = useState("pedido");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  // Pego por este aparelho, à espera de a pessoa dizer a comanda.
  const [pego, setPego] = useState(null);
  // Os itens que estão no carrinho, ou que faltam para ele ficar completo.
  const [naMao, setNaMao] = useState(null);
  const [escolhendo, setEscolhendo] = useState(null);
  // A tela de quando a resposta chega, e não a de quando a pessoa tocou: nesse meio tempo a
  // comanda da mesa pode ter sido paga, ou o produto, acabado.
  const deAgora = useRef(null);
  deAgora.current = { products, abertas, pending, emUsoPorOutro, entrar };
  // A folha que estava aberta quando a pessoa tocou: fechada no meio, a resposta não abre nada.
  const folha = useRef(0);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  const mudarFolha = (chamado) => {
    folha.current += 1;
    setVendo(chamado);
    setPasso("pedido");
    setErro("");
    setPego(null);
    setOcupado(false);
  };
  const fechar = () => mudarFolha(null);

  /** Vai ao banco com o login de quem tocou. `{ saiu: true }`: a resposta já não é de ninguém. */
  const pedir = async (ida) => {
    if (redeOnline === false) return { error: { message: "Failed to fetch" } };
    if (!aindaComQuemPediu()) return { error: { ...sessaoMudou("O pedido não foi mexido"), code: "42501" } };
    const aberta = folha.current;
    let resposta;
    try {
      resposta = await ida();
    } catch (error) {
      resposta = { data: null, error };
    }
    return montado.current && aindaComQuemPediu() && aberta === folha.current ? resposta : { saiu: true };
  };
  const recusado = (error) => {
    const texto = recusaDoPedido(error);
    if (pedidoSemExplicacao(texto)) reportarFalha(error ?? new Error("pedido da mesa sem resposta do banco"), { acao: "mesa:pedido", tabela: "pedidos_da_mesa" });
    setErro(texto);
  };

  const emUso = (order) => {
    if (!order || !deAgora.current.emUsoPorOutro(order)) return false;
    setErro(`${fmtComanda(order.comanda)} está em uso por ${nomeTrava(order)}. Aguarde liberar.`);
    return true;
  };
  const levar = (destino, quais) => {
    const { order } = destino;
    if (emUso(order)) return;
    const mao = { ...quais, entrou: false, destino: { comanda: String(order?.comanda ?? destino.numero), mesa: order?.mesa || quais.mesa, apelido: order?.apelido ?? "" } };
    fechar();
    setNaMao(mao);
    deAgora.current.entrar(destino, mao);
    if (mao.porEscolher.length > 0) setEscolhendo({ chave: mao.porEscolher[0].chave, todas: mao.porEscolher[0].qtd === 1 });
  };

  const porNaComanda = async () => {
    if (ocupado || !vendo) return;
    const impede = impedimento?.({ vendo, naMao });
    if (impede) { setErro(impede); return; }
    // A comanda da mesa está aberta em outro aparelho: nem pega o pedido, para quem está
    // nela poder pegar.
    if (emUso(comandasParaOPedido(vendo.mesa, abertas).certa)) return;
    setErro("");
    setOcupado(true);
    const resposta = await pedir(async () => {
      const [vez, combos, grupos] = await Promise.all([pegarPedido(vendo.id), listarCombosParaVenda(), carregarTodosGrupos()]);
      return vez.error ? vez : { ...vez, combos, grupos };
    });
    if (resposta.saiu) return;
    setOcupado(false);
    const { data, error, combos, grupos } = resposta;
    if (error || !data) { recusado(error); return; }
    if (data.resultado !== "seu") { setErro(porQueNaoPego(data)); return; }
    if (combos.error || grupos.error) { setErro(SEM_OPCOES); return; }
    const { id, mesa, enviado_em } = data.pedido;
    const quais = {
      id, mesa, enviado_em,
      ...montarItensDoPedido(data.pedido, {
        products: deAgora.current.products, gruposPorProduto: grupos.porProduto, combos: (combos.data ?? []).map((c) => ({ ...c, grupos: grupos.porCombo[c.id] ?? [] })),
      }),
    };
    if (quais.prontos.length + quais.porEscolher.length === 0) {
      setErro("Nada deste pedido está à venda agora. Toque em Não vou lançar e fale com a mesa.");
      return;
    }
    const doSalao = deAgora.current.abertas;
    const { certa, daMesa } = comandasParaOPedido(mesa, doSalao, data.mesas_parecidas ?? []);
    if (certa) { levar({ order: certa }, quais); return; }
    setPego({ quais, daMesa, sugerido: daMesa.length > 0 ? "" : numeroSugerido(mesa, doSalao) });
    setPasso("comanda");
  };

  /** `order` é uma comanda aberta; `numero`, o que a pessoa escreveu. O de uma aberta vai para ela. */
  const escolherComanda = ({ order, numero }) => {
    if (!pego) return;
    const nome = String(numero ?? "").trim();
    if (!order && !nome) { setErro("Diga o número da comanda."); return; }
    const aberta = abertas.find((o) => (order ? o.id === order.id : String(o.comanda).trim() === nome));
    if (order && !aberta) { setErro(`${fmtComanda(order.comanda)} não está mais aberta. Escolha outra.`); return; }
    levar(aberta ? { order: aberta } : { numero: nome }, pego.quais);
  };

  const naoVouLancar = async () => {
    if (ocupado || !vendo) return;
    setErro("");
    setOcupado(true);
    const { data, error, saiu } = await pedir(() => recusarPedido(vendo.id));
    if (saiu) return;
    setOcupado(false);
    if (error || !data) { recusado(error); setPasso("pedido"); return; }
    if (data.resultado !== "recusado") { setErro(porQueNaoPego(data)); setPasso("pedido"); return; }
    fechar();
  };

  /** A tela entrou na comanda, e os itens estão no carrinho. */
  const chegou = () => setNaMao((mao) => (mao ? { ...mao, entrou: true } : mao));
  /** O carrinho não é mais deste pedido. Ele continua na lista, se não foi lançado. */
  const largar = () => { setNaMao(null); setEscolhendo(null); };
  // A pessoa tirou do carrinho tudo o que era do pedido, e não falta escolher nada.
  const semNada = Boolean(naMao?.entrou) && naMao.porEscolher.length === 0 && !pedidosNoCarrinho(cartItems).includes(naMao.id);
  useEffect(() => { if (semNada) { setNaMao(null); setEscolhendo(null); } }, [semNada]);

  const semEscolher = (mao, chave, quantos) => ({
    ...mao,
    porEscolher: mao.porEscolher.flatMap((p) => {
      if (p.chave !== chave) return p;
      return p.qtd > quantos ? { ...p, qtd: p.qtd - quantos } : [];
    }),
  });
  const seguirEscolhendo = (mao) => {
    setNaMao(mao);
    const [proximo] = mao.porEscolher;
    if (proximo) setEscolhendo({ chave: proximo.chave, todas: proximo.qtd === 1 });
    else { setEscolhendo(null); aoCompletar?.(); }
  };
  const esperando = naMao?.porEscolher.find((p) => p.chave === escolhendo?.chave) ?? null;
  /** Devolve a frase de por que o item não entra mais, ou nada. */
  const confirmarEscolha = (escolhas) => {
    if (!esperando) return "";
    const fora = porQueForaDaVenda(esperando, products);
    if (fora) return fora;
    const quantos = escolhendo.todas ? esperando.qtd : 1;
    setCartItems((itens) => [...itens, itemEscolhido(naMao.id, esperando, escolhas, quantos)]);
    const mao = semEscolher(naMao, esperando.chave, quantos);
    // Uma por uma: a próxima unidade do mesmo item já abre em seguida.
    if (mao.porEscolher.some((p) => p.chave === esperando.chave)) setNaMao(mao);
    else seguirEscolhendo(mao);
    return "";
  };
  const tirar = (chave) => {
    const item = naMao.porEscolher.find((p) => p.chave === chave);
    setNaMao(semEscolher(naMao, chave, item.qtd));
    if (escolhendo?.chave === chave) setEscolhendo(null);
  };

  /** Por que este pedido não pode mais ser lançado daqui, ou "". */
  const porQueNaoLancar = async (id) => {
    // O que o tempo real já trouxe vale sem perguntar a ninguém: com a marca numa comanda
    // desta tela, lançar seria a segunda vez, haja ou não internet.
    const jaLancado = () => {
      const onde = comandaDoPedido(deAgora.current.pending, id);
      return onde ? porQueNaoPego({ resultado: "anotado", comanda: onde.comanda, pedido: { mesa: naMao?.id === id ? naMao.mesa : "" } }) : "";
    };
    const antes = jaLancado();
    if (antes || redeOnline === false || !aindaComQuemPediu()) return antes;
    let resposta;
    try {
      resposta = await Promise.race([pegarPedido(id), semResposta()]);
    } catch (error) {
      resposta = { data: null, error };
    }
    // Sem resposta do banco, a comanda do outro aparelho pode ter chegado na espera.
    return resposta.data ? porQueNaoPego(resposta.data) : jaLancado();
  };

  /**
   * Antes de lançar: falta escolher alguma opção? O pedido ainda é deste aparelho, e não
   * está em comanda nenhuma? Sem internet, e sem a marca dele nas comandas da tela, segue,
   * como todo lançamento: ele foi pego com internet, e quem o quiser depois lê que está aqui.
   */
  const conferirAntesDeLancar = async (ids) => {
    const [falta] = naMao?.porEscolher ?? [];
    if (falta) {
      avisar(`Falta escolher a opção de ${falta.titulo}. Escolha, ou tire do pedido.`);
      setEscolhendo({ chave: falta.chave, todas: falta.qtd === 1 });
      return false;
    }
    let pode = true;
    for (const id of ids) {
      const motivo = await porQueNaoLancar(id);
      if (!motivo) continue;
      pode = false;
      setCartItems((itens) => semOPedido(itens, id));
      avisar(`${motivo} Os itens dele saíram do carrinho.`);
    }
    return pode;
  };

  /** Lançou: o banco confere a marca na comanda e avisa o cliente e os outros aparelhos. */
  const avisarQueLancou = (ids) => {
    if (redeOnline === false || !aindaComQuemPediu()) return;
    for (const id of ids) Promise.resolve(anotarPedido(id)).catch(() => {});
  };

  return {
    vendo, abrir: mudarFolha, fechar, passo, setPasso, ocupado, erro, porNaComanda, naoVouLancar,
    pego, escolherComanda,
    naMao, chegou, largar,
    esperando, escolhendo, escolher: (chave, todas) => setEscolhendo({ chave, todas }), fecharEscolha: () => setEscolhendo(null), confirmarEscolha, tirar,
    esquecerFora: () => setNaMao((mao) => (mao ? { ...mao, fora: [] } : mao)),
    conferirAntesDeLancar, avisarQueLancou,
  };
}
