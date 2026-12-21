import { describe, it, expect } from "vitest";
import { podeVerOJarvas, perguntasVisiveis, assuntosVisiveis } from "./acessoAoJarvas";
import { CATALOGO } from "./catalogoPerguntas";
import MODULOS from "@/constants/modulos";

const TUDO = { pdv: true, produtos: true, relatorio: true, configuracoes: true, estoque: true, financeiro: true, jarvas: true };
const gerente = (permissions = TUDO) => ({ id: 2, role: "gerente", permissions });
const todosOsModulos = () => true;
const semModulo = (fora) => (m) => m !== fora;
const ESTABELECIMENTO = { id: "t1" };

describe("quem vê o Jarvas (sino e painel)", () => {
  it("admin ou gerente com a permissão Jarvas, no plano com o módulo jarvas", () => {
    expect(podeVerOJarvas(gerente(), todosOsModulos, ESTABELECIMENTO)).toBe(true);
    expect(podeVerOJarvas({ ...gerente(), role: "admin" }, todosOsModulos, ESTABELECIMENTO)).toBe(true);
  });

  it("sem a permissão Jarvas efetiva, não vê (nem bloqueado)", () => {
    expect(podeVerOJarvas(gerente({ ...TUDO, jarvas: false }), todosOsModulos, ESTABELECIMENTO)).toBe(false);
    expect(podeVerOJarvas(gerente({ ...TUDO, jarvas: undefined }), todosOsModulos, ESTABELECIMENTO)).toBe(false);
  });

  it("plano sem o módulo jarvas, ou sem saber o plano, não vê", () => {
    expect(podeVerOJarvas(gerente(), semModulo(MODULOS.JARVAS), ESTABELECIMENTO)).toBe(false);
    expect(podeVerOJarvas(gerente(), undefined, ESTABELECIMENTO)).toBe(false);
  });

  it("enquanto o estabelecimento não carregou, não vê: o plano ainda não é conhecido (ajuste 1)", () => {
    // O SessaoProvider responde que todo módulo está no plano enquanto o
    // estabelecimento carrega; sem esta conferência o sino piscaria no plano
    // sem o módulo, e ficaria para sempre se a leitura falhasse.
    expect(podeVerOJarvas(gerente(), todosOsModulos, null)).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos, undefined)).toBe(false);
    expect(podeVerOJarvas(gerente(), todosOsModulos)).toBe(false);
  });

  it("caixa e garçom não veem, mesmo com a chave ligada (o Jarvas é da gerência)", () => {
    expect(podeVerOJarvas({ id: 3, role: "caixa", permissions: TUDO }, todosOsModulos, ESTABELECIMENTO)).toBe(false);
    expect(podeVerOJarvas(null, todosOsModulos, ESTABELECIMENTO)).toBe(false);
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
