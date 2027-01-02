import { describe, it, expect, vi, afterEach } from "vitest";
import {
  comoChamado, comandaDoPedido, pedidosNasComandas, pedidosNoCarrinho, semOPedido, montarItensDoPedido, itemEscolhido,
  comandasParaOPedido, porQueNaoPego, recusaDoPedido, numeroSugerido, avisoDoQueFicou, quantosJaLevavam,
} from "./pedidoDaMesa";
import { chamadosAbertos, chaveDoChamado, oQueAMesaPede, tempoDoChamado, textoDoAvisoDeChamado, quantasMesasChamando, aplicarChamado } from "./chamados";

const AGORA = Date.parse("2026-12-24T23:14:00Z");
const linha = (extra = {}) => ({
  id: "p1", mesa: "5", itens: [], enviado_em: "2026-12-24T23:11:00Z", vez: 1, situacao: "aberto",
  pego_em: null, pego_por: null, pego_aparelho: null, resolvido_em: null, ...extra,
});
const doCardapio = (extra = {}) => ({ produto_id: 1, combo_id: null, nome: "Chope", preco: 12, qtd: 2, obs: null, escolhe: false, ...extra });
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const REFRI = { id: 2, name: "Refri", price: 8, category: "Bebidas", active: true };
const PICANHA = { id: 3, name: "Picanha", price: 90, category: "Pratos", active: true };
const GRUPO = { id: "g1", nome: "Qual refri?", minimo: 1, maximo: 1, origem: "lista", itens: [] };
const catalogo = (extra = {}) => ({ products: [CHOPE, REFRI, PICANHA], combos: [], gruposPorProduto: {}, ...extra });

describe("o pedido da mesa na faixa de quem chamou", () => {
  it("entra na mesma lista, na ordem da espera, com a frase dele", () => {
    const pedido = comoChamado(linha());
    const garcom = { id: "c1", mesa: "7", motivo: "garcom", vez: 1, chamado_em: "2026-12-24T23:05:00Z", esperando_desde: "2026-12-24T23:05:00Z", atendido_em: null };
    expect(chamadosAbertos({ p1: pedido, c1: garcom }, [], AGORA).map((c) => c.id)).toEqual(["c1", "p1"]);
    expect(oQueAMesaPede(pedido)).toBe("Fez um pedido");
    expect(tempoDoChamado(pedido, AGORA)).toBe("Fez um pedido há 3 min");
    expect(textoDoAvisoDeChamado([pedido])).toBe("Mesa 5 fez um pedido.");
    expect(quantasMesasChamando([pedido, { ...garcom, mesa: "05" }])).toBe(1);
  });

  it("anotado ou recusado sai; quem pegou não faz dele um pedido novo, para não tocar o som outra vez", () => {
    expect(chamadosAbertos({ p1: comoChamado(linha({ situacao: "anotado", resolvido_em: "2026-12-24T23:13:00Z" })) }, [], AGORA)).toEqual([]);
    expect(chamadosAbertos({ p1: comoChamado(linha({ situacao: "recusado", resolvido_em: "2026-12-24T23:13:00Z" })) }, [], AGORA)).toEqual([]);
    expect(chaveDoChamado(comoChamado(linha({ vez: 2, pego_por: "Ana" })))).toBe(chaveDoChamado(comoChamado(linha())));
  });

  it("a marca numa comanda da tela já o tira da lista, antes de qualquer resposta do banco", () => {
    const linhas = { p1: comoChamado(linha()), p2: comoChamado(linha({ id: "p2" })) };
    const comandas = [{ id: "o1", status: "open", items: [{ name: "Chope", pedidoDaMesa: "p1" }] }, { id: "o2", status: "open", items: null }];
    expect(chamadosAbertos(linhas, comandas, AGORA).map((c) => c.id)).toEqual(["p2"]);
    expect([...pedidosNasComandas(comandas)]).toEqual(["p1"]);
    // A comanda, para dizer à pessoa onde ele está.
    const abertas = [{ comanda: "7", items: null }, { comanda: "12", items: [{ name: "Chope" }, { name: "Suco", cancelado: true, pedidoDaMesa: "p1" }] }];
    expect([comandaDoPedido(abertas, "p1"), comandaDoPedido(abertas, "p2"), comandaDoPedido(undefined, "p1")]).toEqual([abertas[1], null, null]);
  });

  it("no computador com o relógio adiantado, pegar o pedido não recomeça a espera", () => {
    const adiantado = Date.parse("2026-12-25T06:00:00Z");
    const antes = aplicarChamado({}, comoChamado(linha()), adiantado);
    const depois = aplicarChamado(antes, comoChamado(linha({ vez: 2, pego_por: "Ana" })), adiantado + 60_000);
    expect(depois.p1.esperando_desde).toBe(antes.p1.esperando_desde);
    expect(depois.p1.pego_por).toBe("Ana");
  });
});

describe("os itens no carrinho", () => {
  it("levam o preço do catálogo de agora, a observação e a marca do pedido", () => {
    const { prontos, porEscolher, fora } = montarItensDoPedido({ id: "p1", itens: [doCardapio({ obs: "sem gelo" }), doCardapio({ qtd: 1 })] }, catalogo());
    expect(prontos).toEqual([
      expect.objectContaining({ id: 1, name: "Chope", price: 13, category: "Bebidas", qty: 2, obs: ["sem gelo"], pedidoDaMesa: "p1" }),
      expect.objectContaining({ id: 1, qty: 1, pedidoDaMesa: "p1" }),
    ]);
    expect(prontos[1]).not.toHaveProperty("obs");
    expect(prontos[0]._key).not.toBe(prontos[1]._key);
    expect([porEscolher, fora]).toEqual([[], []]);
  });

  // Integração das rodadas 330 a 336 (27/12/2026, resíduo da rodada 331): a chave era
  // Date.now() + Math.random(), e a parte sorteada se perdia na soma com o número de 13
  // dígitos (passo de 0,000244): duas linhas montadas no mesmo milissegundo saíam com a
  // mesma chave mais ou menos uma vez em quatro mil. Aqui, o sorteio que empata.
  describe("a chave de cada linha", () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it("é uma para cada linha, mesmo no mesmo milissegundo e com o sorteio que a soma de antes empatava", () => {
      vi.spyOn(Date, "now").mockReturnValue(1766800000000);
      vi.spyOn(Math, "random").mockReturnValueOnce(0.5).mockReturnValueOnce(0.50001);
      const { prontos } = montarItensDoPedido({ id: "p1", itens: [doCardapio(), doCardapio({ qtd: 1 })] }, catalogo());
      expect(prontos).toHaveLength(2);
      expect(prontos[0]._key).not.toBe(prontos[1]._key);
    });
  });

  it("o produto que na grade pede escolha espera a escolha, com a quantidade e a observação", () => {
    const { prontos, porEscolher } = montarItensDoPedido({ id: "p1", itens: [doCardapio({ produto_id: 2, nome: "Refri", obs: "com limão" })] }, catalogo({ gruposPorProduto: { 2: [GRUPO] } }));
    expect(prontos).toEqual([]);
    expect(porEscolher).toEqual([expect.objectContaining({ titulo: "Refri", qtd: 2, obs: "com limão", grupos: [GRUPO], precoBase: 8 })]);
    const escolhas = [{ produtoId: 9, nome: "Coca", qtd: 1, preco: 1, grupoId: "g1", regra: "soma" }];
    expect(itemEscolhido("p1", porEscolher[0], escolhas, 1)).toEqual(expect.objectContaining({
      id: 2, name: "Refri", price: 9, qty: 1, obs: ["com limão"], pedidoDaMesa: "p1", combo: { escolhas: [expect.objectContaining({ nome: "Coca" })] },
    }));
  });

  it("o combo entra como na grade: com a receita e a categoria do principal, ou esperando as escolhas dele", () => {
    const executivo = { id: "k1", nome: "Executivo", item_principal_id: 3, preco_total: 99, combo_produtos: [{ quantidade: 1, products: { id: 1, name: "Chope" } }], grupos: [] };
    // Com uma opção à venda: o combo de montar sem opção fica de fora (ajuste da revisão da rodada 331).
    const casal = { id: "k2", nome: "Casal", item_principal_id: null, preco_total: 70, grupos: [{ ...GRUPO, itens: [{ produtoId: 2, preco: 0 }] }] };
    const pedido = { id: "p1", itens: [doCardapio({ produto_id: null, combo_id: "k1", nome: "Executivo", qtd: 1 }), doCardapio({ produto_id: null, combo_id: "k2", nome: "Casal", qtd: 1 })] };
    const { prontos, porEscolher } = montarItensDoPedido(pedido, catalogo({ combos: [executivo, casal] }));
    expect(prontos).toEqual([expect.objectContaining({ id: 3, name: "Executivo", price: 99, category: "Pratos", qty: 1, pedidoDaMesa: "p1", combo: expect.objectContaining({ comboId: "k1" }) })]);
    expect(porEscolher).toEqual([expect.objectContaining({ titulo: "Casal", precoBase: 70 })]);
    expect(itemEscolhido("p1", porEscolher[0], [], 1)).toEqual(expect.objectContaining({ id: null, name: "Casal", combo: expect.objectContaining({ comboId: "k2" }) }));
  });

  it("o que saiu da venda depois do envio não vai para o carrinho, e a tela diz qual e por quê", () => {
    const acabou = { ...CHOPE, acabou: { acabou_por: "Chef", acabou_em: "2026-12-24T23:10:00Z" } };
    const combo = { id: "k1", nome: "Executivo", item_principal_id: 1, preco_total: 99, grupos: [] };
    const pedido = { id: "p1", itens: [doCardapio(), doCardapio({ produto_id: 2, nome: "Refri" }), doCardapio({ produto_id: 77, nome: "Vinho" }),
      doCardapio({ produto_id: null, combo_id: "k1", nome: "Executivo" }), doCardapio({ produto_id: null, combo_id: "sumiu", nome: "Antigo" })] };
    const { prontos, fora } = montarItensDoPedido(pedido, catalogo({ products: [acabou, { ...REFRI, active: false }], combos: [combo] }));
    expect(prontos).toEqual([]);
    expect(fora.map((f) => `${f.qtd} ${f.nome}: ${f.motivo}`)).toEqual([
      expect.stringMatching(/^2 Chope: Chope acabou\. Chef avisou/), "2 Refri: Refri não está mais à venda.", "2 Vinho: Vinho não está mais à venda.",
      expect.stringMatching(/^2 Executivo: Chope acabou\./), "2 Antigo: Antigo não está mais à venda.",
    ]);
  });

  // Ajuste da revisão da rodada 331 (B-01): o combo de montar que a grade trava
  // ia para o carrinho pelo preço cheio, vazio, ou para a janela que deixava
  // confirmar sem nada. Agora fica de fora, com a frase, como o que acabou.
  it("o combo de montar que a grade trava fica de fora, com o porquê: o do cadastro e o de agora", () => {
    const semNadaFixo = { item_principal_id: null, preco_total: 30, combo_produtos: [], combo_subprodutos: [] };
    const vazio = { ...semNadaFixo, id: "k3", nome: "Monte o seu", grupos: [] };
    const soOpcional = { ...semNadaFixo, id: "k4", nome: "Lanche livre", grupos: [{ ...GRUPO, minimo: 0, itens: [{ produtoId: 2, preco: 0 }] }] };
    const acabouAOpcao = { ...semNadaFixo, id: "k5", nome: "Monte seu chope", grupos: [{ ...GRUPO, itens: [{ produtoId: 1, preco: 0 }] }] };
    const chopeAcabou = { ...CHOPE, acabou: { acabou_por: "Chef", acabou_em: "2026-12-24T23:10:00Z" } };
    const pedido = { id: "p1", itens: ["k3", "k4", "k5"].map((combo_id, n) => doCardapio({ produto_id: null, combo_id, nome: ["Monte o seu", "Lanche livre", "Monte seu chope"][n], qtd: 1 })) };
    const { prontos, porEscolher, fora } = montarItensDoPedido(pedido, catalogo({ products: [chopeAcabou, REFRI, PICANHA], combos: [vazio, soOpcional, acabouAOpcao] }));
    expect([prontos, porEscolher]).toEqual([[], []]);
    expect(fora).toEqual([
      { nome: "Monte o seu", qtd: 1, motivo: "Monte o seu está incompleto. Complete este combo em Cadastro Produtos, aba Combos." },
      { nome: "Lanche livre", qtd: 1, motivo: "Lanche livre está incompleto. Complete este combo em Cadastro Produtos, aba Combos." },
      { nome: "Monte seu chope", qtd: 1, motivo: "Monte seu chope está sem opção agora: nenhuma opção das escolhas está à venda." },
    ]);
  });

  // Integração das rodadas 330 a 336 (27/12/2026): a categoria que não existe
  // mais (renomeada) caía em "sem opção agora", como se algo estivesse pausado
  // hoje. Como na grade e no painel do delivery, ela vem antes e diz o que fazer.
  it("o combo de montar com a categoria que não existe mais fica de fora, dizendo para escolher a categoria de novo", () => {
    const semNadaFixo = { item_principal_id: null, preco_total: 30, combo_produtos: [], combo_subprodutos: [] };
    const sumiu = { ...GRUPO, id: "g2", origem: "categoria", categoria: "Sobremesas" };
    const soACategoria = { ...semNadaFixo, id: "k6", nome: "Monte a sobremesa", grupos: [sumiu] };
    const comOutra = { ...semNadaFixo, id: "k7", nome: "Monte o jantar", grupos: [{ ...GRUPO, itens: [{ produtoId: 1, preco: 0, ativo: false }] }, sumiu] };
    const daCategoria = { ...semNadaFixo, id: "k8", nome: "Monte a bebida", grupos: [{ ...sumiu, categoria: "Bebidas" }] };
    const pedido = { id: "p1", itens: ["k6", "k7", "k8"].map((combo_id) => doCardapio({ produto_id: null, combo_id, nome: combo_id, qtd: 1 })) };
    const desligados = [{ ...CHOPE, active: false }, { ...REFRI, active: false }, PICANHA];
    const { prontos, porEscolher, fora } = montarItensDoPedido(pedido, catalogo({ products: desligados, combos: [soACategoria, comOutra, daCategoria] }));
    expect([prontos, porEscolher]).toEqual([[], []]);
    const escolhaDeNovo = "Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos.";
    expect(fora).toEqual([
      { nome: "k6", qtd: 1, motivo: `Monte a sobremesa está sem opção: a categoria Sobremesas, da escolha obrigatória, não existe mais. ${escolhaDeNovo}` },
      { nome: "k7", qtd: 1, motivo: `Monte o jantar está sem opção: a categoria Sobremesas, da escolha obrigatória, não existe mais. ${escolhaDeNovo}` },
      // A categoria que existe, com tudo desligado, continua sem opção agora.
      { nome: "k8", qtd: 1, motivo: "Monte a bebida está sem opção agora: nenhuma opção das escolhas está à venda." },
    ]);
  });

  it("de quais pedidos são os itens, e tirar só os de um", () => {
    const carrinho = [{ id: 1, pedidoDaMesa: "p1" }, { id: 2 }, { id: 3, pedidoDaMesa: "p1" }];
    expect(pedidosNoCarrinho(carrinho)).toEqual(["p1"]);
    expect(semOPedido(carrinho, "p1")).toEqual([{ id: 2 }]);
    expect(pedidosNoCarrinho([])).toEqual([]);
  });

  // Rodada 340: o que a pessoa acrescenta tem linha dela, e a do pedido sai inteira, também com a
  // observação que ela escreveu nela pela Frente de Caixa.
  it("a linha do pedido sai inteira, e a da pessoa do mesmo item fica como estava", () => {
    const daPessoa = { _key: 9, id: 1, qty: 1, obs: ["copo alto"] };
    const carrinho = [{ _key: 1, id: 1, qty: 2, obs: ["sem gelo", "bem cheio"], pedidoDaMesa: "p1" }, daPessoa, { _key: 2, id: 2, qty: 1, pedidoDaMesa: "p1" }];
    const ficou = semOPedido(carrinho, "p1");
    expect(ficou).toEqual([daPessoa]);
    expect(ficou[0]).toBe(daPessoa);
  });
});

// Ajuste 1 da revisão da rodada 340: tirado o do cliente, o que a pessoa pôs a mais do mesmo produto parece ele.
describe("o que a tela diz quando o item do pedido sai e o da pessoa fica, seja qual for a ordem e o caminho", () => {
  const SAIU = "O pedido da Mesa 5 saiu do carrinho e continua na lista. O que você pôs a mais não faz parte dele.";
  const semEla = (qual) => `Você tirou ${qual} do pedido da Mesa 5. O que você pôs a mais entrou sem a observação do cliente. Para levá-la, `;
  const LIMPE = "limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado.";
  const SEM_ELA = semEla("Chope") + LIMPE;
  const ALERGIA = "sem amendoim, alergia";
  const refri = (sabor, extra = {}) => ({ ...REFRI, qty: 1, combo: { escolhas: [{ produtoId: sabor, nome: sabor, qtd: 1 }] }, ...extra });
  let n = 0;
  const doCliente = (item, obs) => ({ ...item, qty: 1, pedidoDaMesa: "p1", _key: `k${n++}`, ...(obs ? { obs: [obs] } : {}) });
  const chope = { ...CHOPE, qty: 1 };
  /** `vieram`: o que o pedido trazia pronto; `itens`: o carrinho de agora. */
  const diz = ({ vieram, itens, ...resto }) => avisoDoQueFicou({ vieram, prontos: vieram, porEscolher: [], itens, mesa: "Mesa 5", ...resto });

  it("o pedido saiu inteiro: olha tudo o que veio nele, e não só o que saiu por último", () => {
    expect(diz({ vieram: [doCliente(CHOPE, "sem gelo"), doCliente(PICANHA)], itens: [chope] })).toBe(SAIU);
    expect(diz({ vieram: [doCliente(CHOPE)], itens: [chope] })).toBe(SAIU);
  });

  it("o mesmo produto com outra escolha também: quem trocou o sabor pela grade montou um item que não é do pedido", () => {
    expect(diz({ vieram: [doCliente(refri("Coca"))], itens: [refri("Fanta")] })).toBe(SAIU);
  });

  it("o combo é outro item, também quando o principal dele é o próprio produto", () => {
    const balde = { ...CHOPE, qty: 1, combo: { comboId: "k1", escolhas: [] } };
    expect(diz({ vieram: [doCliente(CHOPE)], itens: [balde] })).toBe("");
    expect(diz({ vieram: [doCliente(balde)], itens: [balde] })).toBe(SAIU);
  });

  it("nada parecido ficou, nada ficou, ou nada saiu: não diz nada", () => {
    const pedido = [doCliente(CHOPE, "sem gelo")];
    expect(diz({ vieram: pedido, itens: [{ ...PICANHA, qty: 1 }] })).toBe("");
    expect(diz({ vieram: pedido, itens: [] })).toBe("");
    expect(diz({ vieram: pedido, itens: [...pedido, chope] })).toBe("");
  });

  it("com outro item do pedido no carrinho, ele ainda vai: só avisa se a observação do cliente saiu com o dele, e diz a saída", () => {
    const picanha = doCliente(PICANHA);
    expect(diz({ vieram: [doCliente(CHOPE, ALERGIA), picanha], itens: [chope, picanha] })).toBe(SEM_ELA);
    expect(diz({ vieram: [doCliente(CHOPE), picanha], itens: [chope, picanha] })).toBe("");
    expect(diz({ vieram: [doCliente(CHOPE, ALERGIA), picanha], itens: [{ ...chope, obs: [ALERGIA] }, picanha] })).toBe("");
  });

  it("com outro por escolher, também; e o que ainda espera a escolha não saiu", () => {
    const espera = { chave: "p1:1", titulo: "Refri", produto: REFRI, qtd: 1, obs: "com limão" };
    const oRefri = { ...itemEscolhido("p1", espera, [], 1), _key: "p1:1" };
    const chopeDele = doCliente(CHOPE, ALERGIA);
    const base = { vieram: [chopeDele, oRefri], prontos: [chopeDele], porEscolher: [espera] };
    expect(avisoDoQueFicou({ ...base, itens: [chope], mesa: "Mesa 5" })).toBe(SEM_ELA);
    expect(avisoDoQueFicou({ ...base, itens: [chopeDele, refri("Fanta")], mesa: "Mesa 5" })).toBe("");
    // Escolhido, ele é outra linha do carrinho, com a mesma observação: continua indo.
    const escolhido = itemEscolhido("p1", espera, [{ produtoId: 9, nome: "Coca", qtd: 1 }], 1);
    expect(avisoDoQueFicou({ ...base, porEscolher: [], prontos: [chopeDele, escolhido], itens: [chopeDele, escolhido, refri("Fanta")], mesa: "Mesa 5" })).toBe("");
    expect(avisoDoQueFicou({ ...base, porEscolher: [], prontos: [chopeDele, escolhido], itens: [chopeDele, refri("Fanta")], mesa: "Mesa 5" })).toBe(semEla("Refri") + LIMPE);
  });

  it("o mesmo produto noutra linha do pedido, com outra observação ou sem nenhuma, não leva a que saiu", () => {
    const [comAlergia, semNada, comGelo] = [doCliente(CHOPE, ALERGIA), doCliente(CHOPE), doCliente(CHOPE, "com gelo")];
    expect(diz({ vieram: [comAlergia, semNada], itens: [semNada, chope] })).toBe(SEM_ELA);
    expect(diz({ vieram: [comAlergia, comGelo], itens: [comGelo, chope] })).toBe(SEM_ELA);
  });

  it("saiu só uma parte do item, ou a pessoa apagou a observação na linha dele: ele ainda vai", () => {
    const [um, outro] = [doCliente(CHOPE, ALERGIA), doCliente(CHOPE, ALERGIA)];
    expect(diz({ vieram: [um, outro], itens: [outro, chope] })).toBe("");
    expect(diz({ vieram: [um], itens: [{ ...um, obs: [] }, chope] })).toBe("");
  });

  it("dois itens com observação saíram: a frase diz os dois, porque a tela mostra só a última", () => {
    const picanha = doCliente(PICANHA);
    const vieram = [doCliente(CHOPE, "sem gelo"), doCliente(refri("Coca"), "com limão"), picanha];
    expect(diz({ vieram, itens: [chope, refri("Fanta"), picanha] })).toBe(semEla("Chope e Refri") + LIMPE);
  });

  it("onde há campo de observação, a saída é escrever, com a observação que saiu da tela", () => {
    const picanha = doCliente(PICANHA);
    const vieram = [doCliente(CHOPE, ALERGIA), doCliente(refri("Coca"), "com limão"), picanha];
    expect(diz({ vieram, itens: [chope, picanha], escreveObs: true })).toBe(`${semEla("Chope")}escreva “${ALERGIA}” em Obs. de Chope.`);
    expect(diz({ vieram, itens: [chope, refri("Fanta"), picanha], escreveObs: true }))
      .toBe(`${semEla("Chope e Refri")}escreva “${ALERGIA}” em Obs. de Chope e “com limão” em Obs. de Refri.`);
  });

  it("sem internet, limpar o carrinho antes de ela voltar prenderia o resto: a frase manda esperar", () => {
    const picanha = doCliente(PICANHA);
    expect(diz({ vieram: [doCliente(CHOPE, ALERGIA), picanha], itens: [chope, picanha], semInternet: true }))
      .toBe(`${semEla("Chope")}espere a internet voltar e só então ${LIMPE}`);
  });

  // Integração da rodada 349, revisão de segurança (B-1).
  it("a pessoa já tinha outra unidade com a mesma alergia, também de outro sabor: ela não cala o aviso do item refeito sem ela", () => {
    const EM_PARTE = `Você tirou Refri do pedido da Mesa 5. Parte do que você pôs a mais entrou sem a observação do cliente. Para levá-la, escreva “${ALERGIA}” em Obs. de Refri.`;
    const picanha = doCliente(PICANHA);
    const dele = doCliente(refri("Coca"), ALERGIA);
    const vieram = [dele, picanha];
    const guarana = refri("Guaraná", { obs: [ALERGIA] });
    const mao = { vieram, prontos: vieram, porEscolher: [] };
    // Enquanto o do cliente ainda vai, a conta acompanha o carrinho. Depois que ele sai, fica a última.
    let jaLevavam = quantosJaLevavam({ ...mao, itens: [dele, picanha] });
    jaLevavam = quantosJaLevavam({ ...mao, itens: [dele, picanha, guarana] }, jaLevavam);
    jaLevavam = quantosJaLevavam({ ...mao, itens: [picanha, guarana] }, jaLevavam);
    const agora = (...itens) => diz({ vieram, itens: [picanha, guarana, ...itens], escreveObs: true, jaLevavam });
    expect(agora()).toBe("");
    expect(agora(refri("Fanta"))).toBe(EM_PARTE);
    expect(agora(refri("Fanta", { obs: [ALERGIA] }))).toBe("");
    expect(agora(refri("Fanta", { obs: [ALERGIA] }), refri("Fanta"))).toBe("");
    // A que não pode mais ir não contava, e o que espera a escolha ainda vai.
    expect(Object.values(quantosJaLevavam({ ...mao, itens: [dele, guarana], naoVai: (i) => i === guarana }))).toEqual([[0], []]);
    const espera = { chave: "p1:1", titulo: "Refri", produto: REFRI, qtd: 1, obs: ALERGIA };
    const oRefri = { ...itemEscolhido("p1", espera, [], 1), _key: "p1:1" };
    expect(quantosJaLevavam({ vieram: [oRefri], prontos: [], porEscolher: [espera], itens: [guarana] })).toEqual({ "p1:1": [1] });
  });

  it("o da pessoa que não pode mais ir não conta: ele não vai para a cozinha com nem sem observação", () => {
    const picanha = doCliente(PICANHA);
    const naoVai = (i) => i.id === CHOPE.id;
    expect(diz({ vieram: [doCliente(CHOPE, ALERGIA), picanha], itens: [chope, picanha], naoVai })).toBe("");
    expect(diz({ vieram: [doCliente(CHOPE, ALERGIA)], itens: [chope], naoVai })).toBe("");
  });
});

describe("a comanda certa", () => {
  const c = (id, mesa, extra = {}) => ({ id, comanda: id, mesa, status: "open", items: [], created_by: "gabi", ...extra });

  it("uma só, escrita de qualquer jeito, é a certa", () => {
    expect(comandasParaOPedido("5", [c("7", "05"), c("8", "6"), c("9", "")]).certa.id).toBe("7");
    expect(comandasParaOPedido("5", [c("7", "Mesa 5")]).certa.id).toBe("7");
  });

  it("nenhuma ou mais de uma: a pessoa escolhe", () => {
    expect(comandasParaOPedido("5", [c("8", "6")])).toEqual({ certa: null, daMesa: [] });
    const duas = comandasParaOPedido("5", [c("7", "5"), c("8", "05")]);
    expect(duas.certa).toBeNull();
    expect(duas.daMesa.map((x) => x.id)).toEqual(["7", "8"]);
  });

  it("com as mesas 5 e 05 cadastradas, a 05 é da outra, e a Mesa 5 não diz de qual é", () => {
    expect(comandasParaOPedido("5", [c("7", "05"), c("8", "5")], ["05"]).certa.id).toBe("8");
    const duvida = comandasParaOPedido("5", [c("7", "Mesa 5")], ["05"]);
    expect(duvida.certa).toBeNull();
    expect(duvida.daMesa.map((x) => x.id)).toEqual(["7"]);
  });

  it("a paga, a cancelada e a do delivery não contam", () => {
    expect(comandasParaOPedido("5", [c("1", "5", { status: "closed" }), c("2", "5", { status: "cancelada" }), c("3", "5", { created_by: "delivery" })]).daMesa).toEqual([]);
  });

  it("para abrir outra, sugere o número da mesa quando ele está livre, como o Mapa faz", () => {
    expect(numeroSugerido("5", [c("7", "5")])).toBe("5");
    expect(numeroSugerido("5", [c("5", "9")])).toBe("");
    expect(numeroSugerido("Varanda", [])).toBe("Varanda");
  });
});

describe("o que a tela diz quando não pega", () => {
  const resposta = (resultado, extra = {}) => ({ resultado, comanda: null, pedido: linha({ pego_por: "Ana" }), ...extra });

  it("conta quem está com ele, onde ele já está, ou por que saiu", () => {
    expect(porQueNaoPego(resposta("com_outro"))).toBe("Ana acabou de pegar o pedido da Mesa 5. Se em um minuto não estiver na comanda, toque de novo.");
    expect(porQueNaoPego(resposta("anotado", { comanda: "12" }))).toBe("O pedido da Mesa 5 já está na Comanda 12.");
    expect(porQueNaoPego(resposta("anotado"))).toBe("O pedido da Mesa 5 já está na comanda.");
    expect(porQueNaoPego(resposta("recusado"))).toBe("O pedido da Mesa 5 já foi encerrado sem lançar: a mesa espera alguém ir lá.");
    expect(porQueNaoPego(resposta("venceu"))).toBe("O pedido da Mesa 5 tem mais de duas horas. Confirme na mesa antes de lançar.");
    expect(porQueNaoPego(resposta("seu"))).toBe("");
    expect(porQueNaoPego({ resultado: "anotado", comanda: "12", pedido: { mesa: "" } })).toBe("O pedido da mesa já está na Comanda 12.");
  });

  it("a recusa do banco vira frase da tela, sem texto técnico", () => {
    expect(recusaDoPedido({ message: "Failed to fetch" })).toMatch(/^Sem internet/);
    expect(recusaDoPedido({ code: "P0002", message: "Este pedido não está mais na lista. Atualize a tela." })).toBe("Este pedido não está mais na lista. Atualize a tela.");
    expect(recusaDoPedido({ code: "42501", message: "Seu usuário não pode pedir a conta." })).toBe("Seu usuário não pode resolver os pedidos das mesas.");
    expect(recusaDoPedido({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." })).toMatch(/bloqueado pela mensalidade/);
    expect(recusaDoPedido({ code: "XX000", message: "relation does not exist" })).toBe("Não deu certo agora. Toque de novo.");
  });
});
