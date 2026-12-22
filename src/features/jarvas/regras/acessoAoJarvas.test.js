import { describe, it, expect } from "vitest";
import { podeVerOJarvas, perguntasVisiveis, assuntosVisiveis, motivoDaPerguntaFechada, permissoesDaConversa } from "./acessoAoJarvas";
import { CATALOGO } from "./catalogoPerguntas";
import MODULOS from "@/constants/modulos";

const TUDO = { pdv: true, produtos: true, relatorio: true, configuracoes: true, estoque: true, financeiro: true, jarvas: true };
const gerente = (permissions = TUDO) => ({ id: 2, role: "gerente", permissions });
const todosOsModulos = () => true;
const semModulo = (fora) => (m) => m !== fora;
const ESTABELECIMENTO = { id: "t1" };
// O estabelecimento da pessoa logada, como o banco lê (o do token da sessão).
const DA_SESSAO = "t1";

describe("quem vê o Jarvas (sino e painel)", () => {
  it("admin ou gerente com a permissão Jarvas, no plano com o módulo jarvas", () => {
    expect(podeVerOJarvas(gerente(), todosOsModulos, ESTABELECIMENTO, DA_SESSAO)).toBe(true);
    expect(podeVerOJarvas({ ...gerente(), role: "admin" }, todosOsModulos, ESTABELECIMENTO, DA_SESSAO)).toBe(true);
  });

  it("sem a permissão Jarvas efetiva, não vê (nem bloqueado)", () => {
    expect(podeVerOJarvas(gerente({ ...TUDO, jarvas: false }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO)).toBe(false);
    expect(podeVerOJarvas(gerente({ ...TUDO, jarvas: undefined }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO)).toBe(false);
  });

  it("plano sem o módulo jarvas, ou sem saber o plano, não vê", () => {
    expect(podeVerOJarvas(gerente(), semModulo(MODULOS.JARVAS), ESTABELECIMENTO, DA_SESSAO)).toBe(false);
    expect(podeVerOJarvas(gerente(), undefined, ESTABELECIMENTO, DA_SESSAO)).toBe(false);
  });

  it("enquanto o estabelecimento não carregou, não vê: o plano ainda não é conhecido (ajuste 1)", () => {
    // O SessaoProvider responde que todo módulo está no plano enquanto o
    // estabelecimento carrega; sem esta conferência o sino piscaria no plano
    // sem o módulo, e ficaria para sempre se a leitura falhasse.
    expect(podeVerOJarvas(gerente(), todosOsModulos, null, DA_SESSAO)).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos, undefined, DA_SESSAO)).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos)).toBe(false);
  });

  it("só com o estabelecimento da pessoa logada: o carregado para quem saiu não vale para quem entrou (ajuste 2)", () => {
    // O SessaoProvider troca a pessoa antes de carregar o estabelecimento
    // dela e não zera o anterior no logout: por um instante, quem entra de
    // outro estabelecimento chega com o plano do de antes.
    expect(podeVerOJarvas(gerente(), todosOsModulos, { id: "t1" }, "t1")).toBe(true);
    expect(podeVerOJarvas(gerente(), todosOsModulos, { id: "t1" }, "t2")).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos, { id: "t1" }, null)).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos, { id: "t1" })).toBe(false);
    // Sem id dos dois lados não é "o mesmo estabelecimento".
    expect(podeVerOJarvas(gerente(), todosOsModulos, {}, undefined)).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos, { id: "" }, "")).toBe(false);
  });

  it("caixa e garçom não veem sem saber a escolha do estabelecimento, mesmo com a chave ligada", () => {
    expect(podeVerOJarvas({ id: 3, role: "caixa", permissions: TUDO }, todosOsModulos, ESTABELECIMENTO, DA_SESSAO)).toBe(false);
    expect(podeVerOJarvas({ id: 3, role: "caixa", permissions: TUDO }, todosOsModulos, ESTABELECIMENTO, DA_SESSAO, null)).toBe(false);
    expect(podeVerOJarvas(null, todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(false);
  });
});

// 20270227: o estabelecimento escolhe se o Jarvas é de toda a equipe (o
// padrão) ou só da gerência. A regra é a mesma do banco
// (jarvas_portas_do_login): para caixa e garçom, a exceção da pessoa decide
// quando existe, e a matriz do cargo não entra.
describe("quem vê o Jarvas, pela escolha do estabelecimento (20270227)", () => {
  const SEM_JARVAS = { ...TUDO, jarvas: false };
  const equipe = (role, override = null) => ({ id: 5, role, permissions: SEM_JARVAS, permissoesOverride: override });

  it("toda a equipe: caixa e garçom sem exceção veem, mesmo com a chave do cargo desligada", () => {
    for (const cargo of ["caixa", "garcom"]) {
      expect(podeVerOJarvas(equipe(cargo), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos"), cargo).toBe(true);
      expect(podeVerOJarvas(equipe(cargo, { pdv: false }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos"), cargo).toBe(true);
    }
  });

  it("toda a equipe: a exceção da pessoa decide quando existe, e só sim libera", () => {
    expect(podeVerOJarvas(equipe("caixa", { jarvas: false }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(false);
    expect(podeVerOJarvas(equipe("caixa", { jarvas: 1 }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(false);
    expect(podeVerOJarvas(equipe("garcom", { jarvas: true }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(true);
  });

  it("só a gerência: caixa e garçom não veem, nem com a exceção ligada; a gerência continua vendo", () => {
    expect(podeVerOJarvas(equipe("caixa"), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "gerencia")).toBe(false);
    expect(podeVerOJarvas(equipe("garcom", { jarvas: true }), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "gerencia")).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "gerencia")).toBe(true);
    expect(podeVerOJarvas({ ...gerente(), role: "admin" }, todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(true);
  });

  it("a gerência continua precisando da própria permissão Jarvas, com qualquer escolha", () => {
    for (const para of ["todos", "gerencia", null]) {
      expect(podeVerOJarvas(gerente(SEM_JARVAS), todosOsModulos, ESTABELECIMENTO, DA_SESSAO, para), String(para)).toBe(false);
    }
  });

  it("o plano, o estabelecimento carregado e o da sessão valem para caixa e garçom também", () => {
    expect(podeVerOJarvas(equipe("caixa"), semModulo(MODULOS.JARVAS), ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(false);
    expect(podeVerOJarvas(equipe("caixa"), todosOsModulos, null, DA_SESSAO, "todos")).toBe(false);
    expect(podeVerOJarvas(equipe("caixa"), todosOsModulos, { id: "t1" }, "t2", "todos")).toBe(false);
  });

  it("cargo desconhecido não vê, nem com toda a equipe", () => {
    expect(podeVerOJarvas({ id: 7, role: "supervisor", permissions: TUDO, permissoesOverride: { jarvas: true } }, todosOsModulos, ESTABELECIMENTO, DA_SESSAO, "todos")).toBe(false);
  });

  it("a conversa de caixa e garçom filtra com a chave jarvas ligada; a da gerência, com as permissões de sempre", () => {
    expect(permissoesDaConversa(equipe("caixa"))).toEqual({ ...SEM_JARVAS, jarvas: true });
    expect(permissoesDaConversa(gerente(SEM_JARVAS))).toEqual(SEM_JARVAS);
    expect(permissoesDaConversa(null)).toBeUndefined();
  });

  it("quem não vê os avisos não recebe a pergunta dos avisos", () => {
    const avisos = CATALOGO.find((c) => c.assunto === "avisos");
    expect(avisos).toBeTruthy();
    const contexto = { permissoes: { ...TUDO, jarvas: true }, moduloHabilitado: todosOsModulos };
    expect(motivoDaPerguntaFechada(avisos, contexto)).toBeNull();
    expect(motivoDaPerguntaFechada(avisos, { ...contexto, veAvisos: false })).toBe("permissao");
    const ids = perguntasVisiveis(CATALOGO, { ...contexto, veAvisos: false }).map((c) => c.id);
    expect(ids).not.toContain(avisos.id);
    expect(ids).toContain("o_que_voce_faz");
  });
});

describe("quais perguntas prontas a pessoa vê", () => {
  const ids = (lista) => lista.map((c) => c.id);

  it("com tudo liberado, vê todas", () => {
    expect(perguntasVisiveis(CATALOGO, { permissoes: TUDO, moduloHabilitado: todosOsModulos })).toHaveLength(CATALOGO.length);
  });

  it("sem a permissão de Relatórios, as perguntas de vendas somem em vez de aparecer bloqueadas", () => {
    const vis = ids(perguntasVisiveis(CATALOGO, { permissoes: { ...TUDO, relatorio: false }, moduloHabilitado: todosOsModulos }));
    expect(vis).not.toContain("vendas_total");
    expect(vis).not.toContain("cancelamentos");
    expect(vis).toContain("caixa_status");
  });

  it("sem o módulo no plano, a pergunta some", () => {
    const vis = ids(perguntasVisiveis(CATALOGO, { permissoes: TUDO, moduloHabilitado: semModulo(MODULOS.FINANCEIRO) }));
    expect(vis).not.toContain("contas_vencidas");
    expect(vis).toContain("estoque_baixo");
  });

  it("o retrato diz o que o banco deixou ler: sem permissão lá, a pergunta também some", () => {
    const vis = ids(perguntasVisiveis(CATALOGO, { permissoes: TUDO, moduloHabilitado: todosOsModulos, permissoesDoRetrato: { relatorio: true, financeiro: false, estoque: true, pdv: true } }));
    expect(vis).not.toContain("contas_da_semana");
    expect(vis).toContain("vendas_total");
  });

  it("os assuntos do menu seguem as perguntas que sobraram, na ordem do menu", () => {
    const so = perguntasVisiveis(CATALOGO, { permissoes: { jarvas: true, pdv: true }, moduloHabilitado: todosOsModulos });
    expect(assuntosVisiveis(so).map((a) => a.rotulo)).toEqual(["Caixa", "Como usar"]);
    expect(assuntosVisiveis(CATALOGO).map((a) => a.rotulo)).toEqual(["Vendas", "Caixa", "Estoque", "Contas", "Como usar"]);
  });
});

describe("por que uma pergunta deixou de ser liberada (ajuste 2)", () => {
  const vendas = CATALOGO.find((c) => c.id === "vendas_total");
  const base = { permissoes: TUDO, moduloHabilitado: todosOsModulos };

  it("liberada: nenhum motivo", () => {
    expect(motivoDaPerguntaFechada(vendas, base)).toBeNull();
    expect(motivoDaPerguntaFechada(vendas, { ...base, permissoesDoRetrato: { relatorio: true } })).toBeNull();
  });

  it("o plano sem o módulo vem antes da permissão: o administrador não libera o que o plano não tem", () => {
    expect(motivoDaPerguntaFechada(vendas, { ...base, moduloHabilitado: semModulo(MODULOS.RELATORIOS) })).toBe("modulo");
    expect(motivoDaPerguntaFechada(vendas, { permissoes: { ...TUDO, relatorio: false }, moduloHabilitado: semModulo(MODULOS.RELATORIOS) })).toBe("modulo");
  });

  it("a chave da pessoa desligada, ou o banco que não deixou ler no retrato: permissão", () => {
    expect(motivoDaPerguntaFechada(vendas, { ...base, permissoes: { ...TUDO, relatorio: false } })).toBe("permissao");
    expect(motivoDaPerguntaFechada(vendas, { ...base, permissoesDoRetrato: { relatorio: false } })).toBe("permissao");
  });

  it("é a mesma conta da lista de perguntas visíveis", () => {
    const contextos = [
      base,
      { ...base, permissoes: { ...TUDO, relatorio: false, estoque: false } },
      { ...base, moduloHabilitado: semModulo(MODULOS.FINANCEIRO) },
      { ...base, permissoesDoRetrato: { relatorio: true, financeiro: false, estoque: true, pdv: true } },
    ];
    for (const ctx of contextos) {
      const visiveis = new Set(perguntasVisiveis(CATALOGO, ctx).map((c) => c.id));
      for (const c of CATALOGO) expect(motivoDaPerguntaFechada(c, ctx) === null, c.id).toBe(visiveis.has(c.id));
    }
  });
});
