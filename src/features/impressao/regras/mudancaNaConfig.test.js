import { describe, it, expect } from "vitest";
import { mudarPartes } from "./mudancaNaConfig";
import { blocoNovo, completarLayoutComanda, layoutComandaDeConfig, normalizarLayoutComanda } from "./layoutComanda";

const windows = (nome) => ({ tipo: "windows", nome });
const ponto = (id, nome, impressora = null, padrao = false) => ({ id, nome, impressora, padrao });
const COZINHA = ponto("p1", "Cozinha", windows("EPSON"), true);
const BAR = ponto("p2", "Bar", windows("BEMATECH"));
const CHAPA = ponto("p3", "Chapa");
const PERFIL = { larguraMm: 80, margemMm: 2, cortaPapel: true, fonteBase: null, driver: "escpos-ponte", impressora: windows("CAIXA") };

/** A configuração já normalizada, como a leitura entrega. */
const config = (extra = {}) => ({
  imprimirAoLancar: true, imprimirContaNoCheckout: false, perfilImpressora: PERFIL, layoutComanda: [],
  pontosImpressao: [COZINHA, BAR], roteamento: { categorias: { Bebidas: "p2" }, produtos: { 7: "p1" } }, ...extra,
});
const ANTES = config();

/** Uma mudança só: o campo, como ficou aqui e como está no banco agora. */
const mudar = (campo, depois, agora = {}, tentativas) => mudarPartes(config(agora), ANTES, { [campo]: depois }, tentativas);
const nomes = ({ campos }) => campos.pontosImpressao.map((p) => p.nome);

describe("chaves", () => {
  it("troca só a chave", () => {
    expect(mudar("imprimirAoLancar", false)).toEqual({ campos: { imprimirAoLancar: false }, conflitos: [] });
  });

  it("a mesma chave já mudada lá não grava de novo nem é conflito", () => {
    expect(mudar("imprimirAoLancar", false, { imprimirAoLancar: false })).toEqual({ campos: {}, conflitos: [] });
  });
});

describe("estações", () => {
  const pontos = (depois, agora) => mudar("pontosImpressao", depois, agora && { pontosImpressao: agora });

  it("muda, inclui e tira só a estação tocada, e a do outro aparelho fica", () => {
    const agora = [COZINHA, BAR, ponto("x1", "Copa")];
    expect(nomes(pontos([COZINHA, { ...BAR, nome: "Bar do salão" }], agora))).toEqual(["Cozinha", "Bar do salão", "Copa"]);
    expect(nomes(pontos([COZINHA, BAR, CHAPA], agora))).toEqual(["Cozinha", "Bar", "Chapa", "Copa"]);
    expect(nomes(pontos([COZINHA], agora))).toEqual(["Cozinha", "Copa"]);
  });

  it("a que o outro mudou e a que ele tirou ficam como ele deixou, se aqui ninguém tocou nelas", () => {
    const agora = [{ ...COZINHA, impressora: windows("NOVA") }];
    const { campos, conflitos } = pontos([COZINHA, BAR, CHAPA], agora);
    expect(conflitos).toEqual([]);
    expect(campos.pontosImpressao).toEqual([{ ...COZINHA, impressora: windows("NOVA") }, CHAPA]);
  });

  it("sem mudança aqui, não há o que gravar", () => {
    expect(pontos([COZINHA, BAR], [COZINHA, BAR, CHAPA])).toEqual({ campos: {}, conflitos: [] });
  });

  it("a mesma mudança nos dois aparelhos não é conflito", () => {
    const novo = [COZINHA, { ...BAR, nome: "Bar do salão" }];
    expect(pontos(novo, novo)).toEqual({ campos: {}, conflitos: [] });
    expect(pontos([COZINHA], [COZINHA])).toEqual({ campos: {}, conflitos: [] });
  });

  it.each([
    ["mudada aqui e lá", [COZINHA, { ...BAR, nome: "Bar A" }], [COZINHA, { ...BAR, nome: "Bar B" }], ['o ponto "Bar A" foi mudado']],
    ["mudada aqui e tirada lá", [COZINHA, { ...BAR, nome: "Bar A" }], [COZINHA], ['o ponto "Bar A" foi removido']],
    ["tirada aqui e mudada lá", [COZINHA], [COZINHA, { ...BAR, nome: "Bar B" }], ['o ponto "Bar" foi mudado']],
  ])("a mesma estação %s é conflito, e nada é gravado", (_, depois, agora, conflitos) => {
    expect(pontos(depois, agora)).toEqual({ campos: {}, conflitos });
  });

  describe("ponto padrão", () => {
    const padrao = (id, lista) => lista.map((p) => ({ ...p, padrao: p.id === id }));
    const TRES = [COZINHA, BAR, CHAPA];

    it("trocar o padrão não desfaz o nome que o outro deu, e continua um só", () => {
      const agora = [{ ...COZINHA, nome: "Cozinha quente" }, BAR];
      const { campos } = pontos(padrao("p2", [COZINHA, BAR]), agora);
      expect(campos.pontosImpressao).toEqual([{ ...COZINHA, nome: "Cozinha quente", padrao: false }, { ...BAR, padrao: true }]);
    });

    it("tirar daqui o ponto padrão deixa um padrão", () => {
      expect(pontos([{ ...BAR, padrao: true }]).campos.pontosImpressao).toEqual([{ ...BAR, padrao: true }]);
    });

    it.each([
      ["trocado para outro nos dois aparelhos", TRES, padrao("p2", TRES), padrao("p3", TRES)],
      ["aqui passa a ser o que lá foi tirado", [COZINHA, BAR], padrao("p2", [COZINHA, BAR]), [COZINHA]],
      ["lá passa a ser o que aqui foi tirado", [COZINHA, BAR], [COZINHA], padrao("p2", [COZINHA, BAR])],
      ["cada aparelho tirou um: não pode sobrar lista vazia", [COZINHA, BAR], [COZINHA], [{ ...BAR, padrao: true }]],
    ])("%s é conflito", (_, antes, depois, agora) => {
      const r = mudarPartes(config({ pontosImpressao: agora }), config({ pontosImpressao: antes }), { pontosImpressao: depois });
      expect(r.campos).toEqual({});
      expect(r.conflitos.length).toBeGreaterThan(0);
    });
  });
});

describe("destino de cada item", () => {
  const rotas = (depois, agora, pontosAgora = [COZINHA, BAR]) => mudar(
    "roteamento", { ...ANTES.roteamento, ...depois }, { pontosImpressao: pontosAgora, roteamento: { ...ANTES.roteamento, ...agora } },
  );

  it("muda só a categoria e o produto tocados", () => {
    const { campos, conflitos } = rotas(
      { categorias: { Bebidas: "p1" }, produtos: { 7: "p1", 9: "p2" } },
      { categorias: { Bebidas: "p2", Pratos: "p1" }, produtos: { 7: "p2", 8: "p2" } },
    );
    expect(conflitos).toEqual([]);
    expect(campos.roteamento).toEqual({ categorias: { Bebidas: "p1", Pratos: "p1" }, produtos: { 7: "p2", 8: "p2", 9: "p2" } });
  });

  it("tirar um destino tira só ele, com qualquer grafia da categoria", () => {
    expect(rotas({ categorias: {}, produtos: {} }, { categorias: { bebidas: "p2", Pratos: "p1" } }).campos.roteamento)
      .toEqual({ categorias: { Pratos: "p1" }, produtos: {} });
  });

  it("o mesmo destino mudado nos dois é conflito", () => {
    expect(rotas({ categorias: { Bebidas: "p1" } }, { categorias: {} })).toEqual({ campos: {}, conflitos: ['o destino de "Bebidas" foi mudado'] });
    expect(rotas({ produtos: { 7: "p2" } }, { produtos: {} })).toEqual({ campos: {}, conflitos: ["a exceção de um produto foi mudada"] });
  });

  // Gravaria um destino que não existe, e o item sairia no ponto padrão sem ninguém saber.
  it("mandar o item para a estação que o outro aparelho tirou é conflito", () => {
    expect(rotas({ categorias: { Bebidas: "p2", Pratos: "p2" } }, {}, [COZINHA])).toEqual({ campos: {}, conflitos: ['o ponto "Bar" foi removido'] });
    // Estação criada aqui e ainda não salva: a tela já avisa, e continua podendo.
    expect(rotas({ categorias: { Bebidas: "p2", Pratos: "p9" } }, {}).campos.roteamento.categorias.Pratos).toBe("p9");
  });
});

describe("impressora e papel", () => {
  const perfil = (depois, agora) => mudar("perfilImpressora", depois, { perfilImpressora: { ...PERFIL, ...agora } });

  it("grava só o que mudou aqui, e o que o outro mudou fica fora", () => {
    expect(perfil({ larguraMm: 58, cortaPapel: true, fonteBase: null }, { cortaPapel: false, impressora: windows("NOVA") }))
      .toEqual({ campos: { perfilImpressora: { larguraMm: 58 } }, conflitos: [] });
  });

  it("a mesma parte mudada nos dois é conflito", () => {
    expect(perfil({ driver: PERFIL.driver, impressora: windows("A") }, { impressora: windows("B") }))
      .toEqual({ campos: {}, conflitos: ["a impressora foi mudada"] });
    expect(perfil({ larguraMm: 80, cortaPapel: true, fonteBase: 15 }, { fonteBase: 18 }).conflitos).toEqual(["o tamanho da letra foi mudado"]);
  });
});

describe("papel da comanda", () => {
  const LAYOUT = normalizarLayoutComanda([
    { tipo: "nome" }, { tipo: "separador" }, { tipo: "itens" }, { tipo: "texto", texto: "Wi-fi: casa" }, { tipo: "rodape", texto: "Obrigado" },
  ]);
  const daTela = completarLayoutComanda(LAYOUT);
  const base = config({ layoutComanda: LAYOUT });
  const comTexto = (blocos, id, texto) => blocos.map((b) => (b.id === id ? { ...b, texto } : b));
  const layout = (depois, agora = LAYOUT, tentativas) => mudarPartes(config({ layoutComanda: agora }), base, { layoutComanda: depois }, tentativas);
  const ids = (blocos) => blocos.filter((b) => LAYOUT.some((l) => l.tipo === b.tipo)).map((b) => b.texto ?? b.tipo);

  it("muda só o bloco tocado, com o espelho dos campos antigos", () => {
    const { campos, conflitos } = layout(comTexto(daTela, "rodape", "Volte sempre"), comTexto(LAYOUT, "texto-1", "Wi-fi: nova"));
    expect(conflitos).toEqual([]);
    expect(ids(campos.layoutComanda)).toEqual(["nome", "separador", "itens", "Wi-fi: nova", "Volte sempre"]);
    expect(campos).toMatchObject({ rodapePersonalizado: "Volte sempre", mostrarLogo: false });
  });

  it("quem nunca salvou o papel parte do de fábrica com os dados antigos, e só o tocado muda", () => {
    const antigo = config({ mostrarLogo: false, rodapePersonalizado: "Até logo" });
    const tela = completarLayoutComanda(layoutComandaDeConfig(antigo));
    const { campos } = mudarPartes(antigo, antigo, { layoutComanda: tela.map((b) => (b.tipo === "total" ? { ...b, tamanho: 22 } : b)) });
    expect(campos).toMatchObject({ mostrarLogo: false, rodapePersonalizado: "Até logo" });
    expect(campos.layoutComanda.find((b) => b.tipo === "total").tamanho).toBe(22);
  });

  it("bloco novo entra depois do mesmo vizinho, e o que o outro criou fica", () => {
    const novo = { ...blocoNovo("texto"), id: "novo-daqui", texto: "Daqui" };
    const doOutro = normalizarLayoutComanda([{ tipo: "texto", texto: "De lá" }, ...LAYOUT.filter((b) => b.tipo !== "texto")]);
    const { campos, conflitos } = layout([daTela[0], novo, ...daTela.slice(1)], [...LAYOUT, { tipo: "texto", texto: "De lá" }]);
    expect(conflitos).toEqual([]);
    expect(ids(campos.layoutComanda)).toEqual(["nome", "Daqui", "separador", "itens", "Wi-fi: casa", "Obrigado", "De lá"]);
    expect(new Set(campos.layoutComanda.map((b) => b.id)).size).toBe(campos.layoutComanda.length);
    // O texto daqui não mudou: vale o que o outro pôs no lugar dele.
    expect(ids(layout(comTexto(daTela, "rodape", "Tchau"), doOutro).campos.layoutComanda)).toEqual(["De lá", "nome", "separador", "itens", "Tchau"]);
  });

  it("a ordem daqui vale quando o outro não mexeu nela, e a de lá quando aqui não mexeu", () => {
    const rodapeEmCima = [daTela.find((b) => b.tipo === "rodape"), ...daTela.filter((b) => b.tipo !== "rodape")];
    const { campos } = layout(rodapeEmCima, comTexto(LAYOUT, "texto-1", "Wi-fi: nova"));
    expect(ids(campos.layoutComanda)).toEqual(["Obrigado", "nome", "separador", "itens", "Wi-fi: nova"]);
    const deLa = layout(comTexto(daTela, "rodape", "Tchau"), [LAYOUT[4], ...LAYOUT.slice(0, 4)]);
    expect(ids(deLa.campos.layoutComanda)).toEqual(["Tchau", "nome", "separador", "itens", "Wi-fi: casa"]);
  });

  it("o mesmo bloco, ou a ordem, mudados nos dois aparelhos é conflito", () => {
    expect(layout(comTexto(daTela, "rodape", "A"), comTexto(LAYOUT, "rodape", "B"))).toEqual({ campos: {}, conflitos: ['o bloco "Mensagem final" foi mudado'] });
    const [a, b, ...resto] = daTela;
    expect(layout([b, a, ...resto], [LAYOUT[4], ...LAYOUT.slice(0, 4)])).toEqual({ campos: {}, conflitos: ["a ordem dos blocos foi mudada"] });
  });

  describe("bloco que se repete: o id é a posição, e muda quando outro aparelho cria ou tira um", () => {
    const FABRICA = completarLayoutComanda(layoutComandaDeConfig(config()));
    const sem = (blocos, ...fora) => normalizarLayoutComanda(blocos.filter((b) => !fora.includes(b.id)));
    const papel = (depois, agora, antes = FABRICA) =>
      mudarPartes(config({ layoutComanda: agora }), config({ layoutComanda: antes }), { layoutComanda: depois });
    const TEXTOS = normalizarLayoutComanda([...LAYOUT, { tipo: "texto", texto: "Instagram: @casa" }]);
    const telaDosTextos = completarLayoutComanda(TEXTOS);

    it("a mesma linha divisória tirada nos dois aparelhos sai uma vez só, e não é conflito", () => {
      const daqui = FABRICA.filter((b) => b.id !== "separador-1");
      expect(papel(daqui, sem(FABRICA, "separador-1"))).toEqual({ campos: {}, conflitos: [] });
    });

    it("linhas divisórias diferentes tiradas em cada aparelho é conflito: sairia a do rodapé, que ninguém tirou", () => {
      const daqui = FABRICA.filter((b) => b.id !== "separador-2");
      expect(papel(daqui, sem(FABRICA, "separador-1"))).toEqual({ campos: {}, conflitos: ['um bloco "Linha divisória" foi removido'] });
    });

    it("tirar um texto aqui, com outro texto tirado lá, é conflito: o daqui voltaria a aparecer", () => {
      const daqui = telaDosTextos.filter((b) => b.id !== "texto-2");
      expect(papel(daqui, sem(TEXTOS, "texto-1"), TEXTOS)).toEqual({ campos: {}, conflitos: ['um bloco "Texto livre" foi removido'] });
    });

    it("mudar um aqui, com outro criado lá, é conflito: a mudança cairia no bloco errado", () => {
      const agora = normalizarLayoutComanda([{ tipo: "texto", texto: "Wi-fi: casa" }, ...TEXTOS]);
      expect(papel(comTexto(telaDosTextos, "texto-1", "Wi-fi: nova"), agora, TEXTOS))
        .toEqual({ campos: {}, conflitos: ['um bloco "Texto livre" foi incluído'] });
    });

    it("com a mesma quantidade lá, tirar uma linha daqui e mudar um texto daqui valem, com o que o outro mudou no resto", () => {
      const daqui = comTexto(telaDosTextos.filter((b) => b.id !== "separador-1"), "texto-1", "Wi-fi: nova");
      const { campos, conflitos } = papel(daqui, comTexto(TEXTOS, "rodape", "Tchau"), TEXTOS);
      expect(conflitos).toEqual([]);
      expect(ids(campos.layoutComanda)).toEqual(["nome", "itens", "Wi-fi: nova", "Tchau", "Instagram: @casa"]);
    });

    it("sem mexer aqui num bloco do mesmo tipo, vale o que o outro deixou", () => {
      const r = papel(comTexto(FABRICA, "rodape", "Volte sempre"), sem(FABRICA, "separador-1"));
      expect(r.conflitos).toEqual([]);
      expect(r.campos.layoutComanda.filter((b) => b.tipo === "separador")).toHaveLength(2);
      const incluiu = papel([...FABRICA, { ...blocoNovo("separador"), id: "novo-daqui" }], sem(FABRICA, "separador-1"));
      expect(incluiu.conflitos).toEqual([]);
      expect(incluiu.campos.layoutComanda.filter((b) => b.tipo === "separador")).toHaveLength(3);
    });
  });

  // A resposta se perdeu, mas a gravação chegou: o banco tem o que ESTA tela mandou.
  it("tentar de novo depois de a resposta se perder não repete o bloco novo nem culpa outro aparelho", () => {
    const novo = { ...blocoNovo("texto"), id: "novo-daqui", texto: "Daqui" };
    const mandado = [...daTela, novo];
    const chegou = normalizarLayoutComanda(mandado);
    expect(layout(mandado, chegou, [{ layoutComanda: mandado }])).toEqual({ campos: {}, conflitos: [] });
    const corrigido = comTexto(mandado, "novo-daqui", "Daqui, corrigido");
    const r = layout(corrigido, chegou, [{ layoutComanda: mandado }]);
    expect(r.conflitos).toEqual([]);
    expect(r.campos.layoutComanda.filter((x) => x.tipo === "texto").map((x) => x.texto)).toEqual(["Wi-fi: casa", "Daqui, corrigido"]);
  });
});

describe("a resposta que se perdeu, nas outras partes", () => {
  it("corrigir depois a mesma parte vale, inclusive voltar ao que era", () => {
    const mandado = { pontosImpressao: [COZINHA, { ...BAR, nome: "Bar A" }] };
    const chegou = { pontosImpressao: mandado.pontosImpressao };
    expect(nomes(mudar("pontosImpressao", [COZINHA, { ...BAR, nome: "Bar C" }], chegou, [mandado]))).toEqual(["Cozinha", "Bar C"]);
    expect(nomes(mudar("pontosImpressao", [COZINHA, BAR], chegou, [mandado]))).toEqual(["Cozinha", "Bar"]);
    const papel = { perfilImpressora: { larguraMm: 58, cortaPapel: true, fonteBase: null } };
    const noBanco = { perfilImpressora: { ...PERFIL, ...papel.perfilImpressora, impressora: windows("DO OUTRO") } };
    expect(mudar("perfilImpressora", { ...papel.perfilImpressora, larguraMm: 80 }, noBanco, [papel]))
      .toMatchObject({ campos: { perfilImpressora: { larguraMm: 80 } }, conflitos: [] });
  });
});
