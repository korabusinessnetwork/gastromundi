import { useEffect, useRef, useState } from "react";
import { useComandas, useOffline } from "@/context/AppContext";
import { sessaoMudou } from "@/context/sessaoMudou";
import { reportarFalha } from "@/lib/observabilidade";
import { listarCombosParaVenda } from "@/features/cardapio/dados/combos";
import { carregarTodosGrupos } from "@/features/cardapio/dados/gruposEscolha";
import { nomeTrava } from "@/features/comandas/regras/comandaLock";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import { pegarPedido, recusarPedido, anotarPedido } from "@/features/qrNaMesa/dados/pedidosDaMesa";
import {
  avisoDoQueFicou, comandaDoPedido, comandasParaOPedido, itemEscolhido, montarItensDoPedido, numeroSugerido, pedidoSemExplicacao, pedidosNasComandas,
  pedidosNoCarrinho, porQueForaDaVenda, porQueNaoPego, quantosJaLevavam, recusaDoPedido, semOPedido,
} from "@/features/qrNaMesa/regras/pedidoDaMesa";

// Com a internet ruim, a conferência não pode segurar o Lançar pedido: sem resposta nesse
// prazo ele segue, e quem cuida é o caminho sem internet de sempre.
const CONFERIR_ATE_MS = 5_000;
const SEM_RESPOSTA = { message: "tempo limite" };
const semResposta = () => new Promise((responder) => { setTimeout(() => responder({ data: null, error: SEM_RESPOSTA }), CONFERIR_ATE_MS); });

const SEM_OPCOES = "Não deu para carregar as opções dos produtos. Toque de novo.";

/**
 * Os pedidos de que uma frase na tela diz que continuam na lista, ou manda buscar lá (ajuste 2 da revisão da
 * rodada 340). Quem a lê e não acha o pedido digita tudo à mão, e ele vai em dobro: ela sai quando ele sai.
 * Não mora no gancho: o aviso fixo da Frente de Caixa é do computador inteiro, e continua na tela quando a
 * pessoa vai a outra e volta.
 */
const ditosNaLista = new Set();
/** Os do lançamento que parou com algo da pessoa no carrinho: ela tem uma frase só do que é dela, em outro aviso. */
const comAlgoDela = new Set();
const oQueEraDela = (id) => `${id}:a-mais`;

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
 * `naMao` é o dono do que liga o pedido ao carrinho, e nada disso se guarda em outro lugar:
 * de qual pedido são os itens, o que veio dele e quanto (`prontos`), o que falta escolher, tudo
 * o que ele trazia ao entrar, também o que a pessoa tirou depois (`vieram`), para qual comanda
 * vai (`destino`) e em qual entrada (`entrada`, um número por toque em Pôr na comanda). Quando
 * ele fica null, tudo isso deixa de valer junto: a comanda de destino é solta, e a conferência
 * que estava no ar não lança mais nada. Fica null quando a pessoa tira tudo, limpa ou volta
 * (`largar`), e quando o pedido já não se lança daqui (`tirarDoCarrinho`), aí com o aviso e o
 * carrinho sem o que era dele.
 *
 * @param {{ products: object[], abertas: object[], cartItems: object[], setCartItems: Function, emUsoPorOutro: (order: object) => boolean,
 *   avisar: (texto: string, porLer?: string) => void, tirarAviso?: (id: string) => void, entrar: (destino: object, naMao: object) => void,
 *   impedimento?: (p: { vendo: object, naMao: object|null }) => string, aoCompletar?: () => void, aoPerder?: () => void,
 *   naoVai?: (item: object) => boolean, escreveObs?: boolean }} p
 *   `aoPerder`: o pedido saiu do carrinho sem a pessoa tirar.
 *   `avisar` recebe em `porLer` o pedido de que a frase fala quando ela precisa ser lida: a pessoa
 *   pode nem estar olhando, ou o que ficou no carrinho engana. A tela a mostra, sem nada por cima,
 *   até alguém dizer que leu, ou até `tirarAviso`.
 *   `naoVai` e `escreveObs` são os de `avisoDoQueFicou`.
 */
export function usePedidoDaMesa({
  products, abertas, cartItems, setCartItems, emUsoPorOutro, avisar, tirarAviso, entrar, impedimento, aoCompletar, aoPerder, naoVai, escreveObs,
}) {
  const { redeOnline, aindaComQuemPediu } = useOffline();
  const { pending } = useComandas();
  // O pedido aberto na folha, e em que passo ela está: "pedido", "comanda" ou "recusar".
  const [vendo, setVendo] = useState(null);
  const [passo, setPasso] = useState("pedido");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  // Pego por este aparelho, à espera de a pessoa dizer a comanda.
  const [pego, setPego] = useState(null);
  const [naMao, setNaMao] = useState(null);
  const entradas = useRef(0);
  // Quantas unidades da pessoa já levavam a observação de cada item do pedido que está na mão (`quantosJaLevavam`).
  const jaLevavam = useRef({});
  const [escolhendo, setEscolhendo] = useState(null);
  // A tela de quando a resposta chega, e não a de quando a pessoa tocou: nesse meio tempo a
  // comanda da mesa pode ter sido paga, ou o produto, acabado.
  const deAgora = useRef(null);
  deAgora.current = { products, abertas, pending, cartItems, naMao, emUsoPorOutro, entrar };
  // A folha que estava aberta quando a pessoa tocou: fechada no meio, a resposta não abre nada.
  const folha = useRef(0);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  /** A frase que espera a pessoa. `naLista`: ela só vale com o pedido na lista. */
  const avisarPorLer = (texto, id, { naLista = false } = {}) => {
    if (naLista) ditosNaLista.add(id); else ditosNaLista.delete(id);
    avisar(texto, id);
  };
  const calar = (id) => { ditosNaLista.delete(id); tirarAviso?.(id); };
  // Os que estavam na lista da última vez: ela começa vazia, até a primeira leitura chegar.
  const naLista = useRef([]);
  /** A lista de agora: a frase de quem saiu dela, ou já tem a marca numa comanda da tela, sai junto. */
  const conferirFrases = (chamados) => {
    const agora = chamados.map((c) => c.id);
    const lancados = pedidosNasComandas(pending);
    for (const id of [...ditosNaLista]) if (lancados.has(id) || (naLista.current.includes(id) && !agora.includes(id))) calar(id);
    naLista.current = agora;
  };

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
    entradas.current += 1;
    const vieram = [...quais.prontos, ...quais.porEscolher.map((p) => ({ ...itemEscolhido(quais.id, p, [], p.qtd), _key: p.chave }))];
    const mao = { ...quais, vieram, entrada: entradas.current, entrou: false, destino: { comanda: String(order?.comanda ?? destino.numero), mesa: order?.mesa || quais.mesa, apelido: order?.apelido ?? "" } };
    fechar();
    // "O pedido continua na lista" deixou de ser verdade: ele está no carrinho. O lançamento que parou recomeça aqui.
    calar(mao.id);
    jaLevavam.current = {};
    if (comAlgoDela.delete(mao.id)) tirarAviso?.(oQueEraDela(mao.id));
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
    calar(data.pedido.id);
    // No celular dá para recusar com os itens dele no carrinho.
    if (deAgora.current.naMao?.id === data.pedido.id) tirarDoCarrinho([{ id: data.pedido.id, motivo: `O pedido da ${rotuloDaMesa(data.pedido.mesa)} não vai ser lançado.` }]);
  };

  /** A tela entrou na comanda, e os itens estão no carrinho. */
  const chegou = () => setNaMao((mao) => (mao ? { ...mao, entrou: true } : mao));
  /** O carrinho não é mais deste pedido. Ele continua na lista, se não foi lançado. */
  const largar = () => { setNaMao(null); setEscolhendo(null); };
  // A pessoa tirou do carrinho tudo o que era do pedido, e não falta escolher nada. É também
  // como o pedido que acabou de ser lançado daqui sai da mão: o carrinho esvaziou.
  const semNada = Boolean(naMao?.entrou) && naMao.porEscolher.length === 0 && !pedidosNoCarrinho(cartItems).includes(naMao.id);
  // O que o carrinho engana (`avisoDoQueFicou`), por qualquer caminho e em qualquer ordem. É dito uma vez, quando
  // passa a valer; a internet que cai ou volta depois não é motivo para dizer de novo. Enquanto o pedido
  // está na mão, o que deixa de valer (a pessoa escreveu a observação) sai da tela.
  if (naMao?.entrou) jaLevavam.current = quantosJaLevavam({ ...naMao, itens: cartItems, naoVai }, jaLevavam.current);
  const fraseDoQueFicou = (semInternet) => (naMao?.entrou
    ? avisoDoQueFicou({ ...naMao, itens: cartItems, mesa: rotuloDaMesa(naMao.mesa), escreveObs, semInternet, naoVai, jaLevavam: jaLevavam.current }) : "");
  const oQueFicou = fraseDoQueFicou(false);
  const dito = useRef("");
  useEffect(() => {
    const antes = dito.current;
    dito.current = oQueFicou;
    if (oQueFicou) avisarPorLer(fraseDoQueFicou(redeOnline === false), naMao.id, { naLista: true });
    else if (antes && naMao) calar(naMao.id);
    // As funções são as do desenho em que a conta mudou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oQueFicou]);
  useEffect(() => { if (semNada) { setNaMao(null); setEscolhendo(null); } }, [semNada]);
  /**
   * O pedido já não se lança daqui. `fora`: `[{ id, motivo }]`, com a frase de por quê. `semToque`: a
   * pessoa não acabou de tocar em nada, e pode nem estar olhando.
   */
  const tirarDoCarrinho = (fora, semToque = false) => {
    for (const { id, motivo } of fora) {
      const { naMao: mao, cartItems: itens } = deAgora.current;
      const ficou = semOPedido(itens, id).length > 0;
      setCartItems((atuais) => semOPedido(atuais, id));
      if (mao?.id === id) largar();
      const texto = `${motivo} Os itens dele saíram do carrinho${ficou ? ", e o que você pôs a mais ficou" : ""}.`;
      if (semToque) avisarPorLer(texto, id); else avisar(texto);
    }
    aoPerder?.();
  };

  /**
   * A quantidade que a pessoa mudou numa linha do carrinho (rodada 340). `mudar` é a da tela, que
   * recebe também quantos o cliente pediu naquela linha: até ali o mais devolve o que ela tirou.
   */
  const mudarQtd = (mudar) => (indice, qtd) => mudar(indice, qtd, naMao?.prontos.find((p) => p._key === cartItems[indice]?._key)?.qty);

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
    const item = itemEscolhido(naMao.id, esperando, escolhas, quantos);
    setCartItems((itens) => [...itens, item]);
    const mao = { ...semEscolher(naMao, esperando.chave, quantos), prontos: [...naMao.prontos, item] };
    // Uma por uma: a próxima unidade do mesmo item já abre em seguida.
    if (mao.porEscolher.some((p) => p.chave === esperando.chave)) setNaMao(mao);
    else seguirEscolhendo(mao);
    return "";
  };
  const tirar = (chave) => {
    setNaMao((mao) => ({ ...mao, porEscolher: mao.porEscolher.filter((p) => p.chave !== chave) }));
    if (escolhendo?.chave === chave) setEscolhendo(null);
  };

  // O que o tempo real já trouxe vale sem perguntar a ninguém: com a marca numa comanda desta
  // tela, lançar seria a segunda vez, haja ou não internet.
  const jaEstaNaComanda = (id) => {
    const { pending: comandas, naMao: mao } = deAgora.current;
    const onde = comandaDoPedido(comandas, id);
    return onde ? porQueNaoPego({ resultado: "anotado", comanda: onde.comanda, pedido: { mesa: mao?.id === id ? mao.mesa : "" } }) : "";
  };
  /** Por que este pedido não pode mais ser lançado daqui, ou "". */
  const porQueNaoLancar = async (id) => {
    const antes = jaEstaNaComanda(id);
    if (antes || redeOnline === false || !aindaComQuemPediu()) return antes;
    let resposta;
    try {
      resposta = await Promise.race([pegarPedido(id), semResposta()]);
    } catch (error) {
      resposta = { data: null, error };
    }
    // A comanda do outro aparelho pode ter chegado na espera, também depois de o banco ter
    // dito que o pedido ainda era daqui.
    return (resposta.data && porQueNaoPego(resposta.data)) || jaEstaNaComanda(id);
  };

  /** Falta escolher alguma opção? Diz qual, e abre a escolha. */
  const faltaEscolher = () => {
    const [falta] = naMao?.porEscolher ?? [];
    if (!falta) return false;
    avisar(`Falta escolher a opção de ${falta.titulo}. Escolha, ou tire do pedido.`);
    setEscolhendo({ chave: falta.chave, todas: falta.qtd === 1 });
    return true;
  };

  /**
   * Antes de lançar: o pedido ainda é deste aparelho, e não está em comanda nenhuma? Devolve
   * os que não podem ir, `[{ id, motivo }]`. Sem internet, e sem a marca dele nas comandas da
   * tela, pode, como todo lançamento: ele foi pego com internet, e quem o quiser depois lê
   * que está aqui.
   */
  const conferirAntesDeLancar = async (ids) => {
    const fora = [];
    for (const id of ids) {
      const motivo = await porQueNaoLancar(id);
      if (motivo) fora.push({ id, motivo });
    }
    return fora;
  };

  const nomeDaMesa = (ids) => {
    const { naMao: mao } = deAgora.current;
    return mao?.mesa && ids.includes(mao.id) ? rotuloDaMesa(mao.mesa) : "mesa";
  };
  /** A pessoa tocou em lançar um pedido que este aparelho ainda está gravando. */
  const avisarQueJaVai = (ids) => avisar(`O pedido da ${nomeDaMesa(ids)} já está sendo lançado. Espere um instante.`);
  /** De que mesa são estes pedidos, e se há mais no carrinho do que veio deles. */
  const oQueVai = (ids) => {
    const sobra = ids.reduce(semOPedido, deAgora.current.cartItems);
    return { mesa: nomeDaMesa(ids), aMais: sobra.length > 0 };
  };
  /** Ela tocou em lançar e saiu da comanda antes da resposta: nada foi gravado, e o carrinho sumiu. */
  const avisarQueParou = (ids, fora, { mesa, aMais }) => {
    if (!aindaComQuemPediu()) return;
    const [id] = ids;
    const parou = (fim) => `O lançamento parou, porque você saiu da comanda antes de ele terminar. ${fim}`;
    if (fora.length > 0) {
      avisarPorLer(parou(`${fora.map((f) => f.motivo).join(" ")}${aMais ? " O que você pôs a mais também não foi lançado: ponha de novo." : ""}`), id);
      return;
    }
    if (!aMais) { avisarPorLer(parou(`O pedido da ${mesa} continua na lista.`), id, { naLista: true }); return; }
    // São dois avisos, porque só o do pedido deixa de valer quando outro o lança. Trocar a frase única traria de
    // volta a que a pessoa já leu: o aviso fixo não conta que ela tocou em Entendi, e ela poria o item outra vez.
    comAlgoDela.add(id);
    avisar(parou("O que você pôs a mais não foi lançado: ponha de novo."), oQueEraDela(id));
    avisarPorLer(`O pedido da ${mesa} também não foi lançado, e continua na lista.`, id, { naLista: true });
  };

  /** Lançou: o banco confere a marca na comanda e avisa o cliente e os outros aparelhos. */
  const avisarQueLancou = (ids) => {
    if (redeOnline === false || !aindaComQuemPediu()) return;
    for (const id of ids) Promise.resolve(anotarPedido(id)).catch(() => {});
  };

  return {
    vendo, abrir: mudarFolha, fechar, passo, setPasso, ocupado, erro, porNaComanda, naoVouLancar,
    pego, escolherComanda,
    naMao, chegou, largar, tirarDoCarrinho, conferirFrases,
    // O pedido que está na mão já apareceu numa comanda desta tela: a frase, ou "".
    jaLancado: naMao?.entrou && !semNada ? jaEstaNaComanda(naMao.id) : "",
    esperando, escolhendo, escolher: (chave, todas) => setEscolhendo({ chave, todas }), fecharEscolha: () => setEscolhendo(null), confirmarEscolha, tirar,
    esquecerFora: () => setNaMao((mao) => (mao ? { ...mao, fora: [] } : mao)),
    mudarQtd, faltaEscolher, conferirAntesDeLancar, avisarQueLancou, avisarQueJaVai, oQueVai, avisarQueParou,
  };
}
