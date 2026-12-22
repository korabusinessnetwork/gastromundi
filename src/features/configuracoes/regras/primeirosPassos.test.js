import { describe, it, expect } from "vitest";
import {
  situacaoDaConferencia, montarPrimeirosPassos, temProdutoParaVender, equipeCadastrada, caixaEstaAberto,
  nuncaFoiAberto, podeAbrirOCaixa,
} from "./primeirosPassos";
import { CARGOS_MOVIMENTO_CAIXA } from "@/components/desktop/sidebar/apoio";
import { ROLES } from "@/constants/roles";

// Rodada 234: o guia Primeiros passos, do sistema vazio até a primeira venda.
// Só aparece com certeza de que não há venda nenhuma, e cada passo se marca
// sozinho pelo dado que existe.

const TENANT = "t-novo";
const TUDO = { pdv: true, produtos: true, configuracoes: true };
const DONA = { id: 1, name: "Ana", role: "admin", permissions: TUDO };
const GERENTE = { id: 2, name: "Gil", role: "gerente", permissions: { pdv: true, produtos: true, configuracoes: false } };
const PRODUTO = { id: 10, category: "Cafés", active: true, tenant_id: TENANT };

/** Estabelecimento que acabou de ser contratado, com tudo o que dá certeza. */
function novo(extra = {}) {
  return {
    carregando: false, currentUser: DONA, users: [DONA], cargoDoLogin: "admin",
    tenantId: TENANT, configLidaDe: TENANT, assinatura: { status: "ativo", statusConfirmado: true },
    vendas: [], esperandoEnvio: false, jaConferido: false,
    ...extra,
  };
}

/** Os dados dos passos, do mesmo estabelecimento, ainda sem nada feito. */
function vazio(extra = {}) {
  return {
    situacao: "pode", temVenda: false, tenantId: TENANT, currentUser: DONA, users: [DONA], produtos: [],
    modoConfirmado: false, modoPdv: "salao", equipePulada: false, caixaAberto: false,
    ...extra,
  };
}

const passo = (guia, chave) => guia.passos.find((p) => p.chave === chave);

describe("situacaoDaConferencia, quando dá para afirmar que não há venda", () => {
  it("estabelecimento novo, tudo lido e a mensalidade confirmada: pode conferir", () => {
    expect(situacaoDaConferencia(novo())).toBe("pode");
    expect(situacaoDaConferencia(novo({ currentUser: GERENTE, users: [GERENTE], cargoDoLogin: "gerente" }))).toBe("pode");
    expect(situacaoDaConferencia(novo({ assinatura: { status: "carencia", statusConfirmado: true } }))).toBe("pode");
  });

  it("só administrador e gerente veem", () => {
    for (const role of ["caixa", "garcom", "plataforma", undefined]) {
      expect(situacaoDaConferencia(novo({ currentUser: { ...DONA, role } })), String(role)).toBe("nao");
    }
  });

  it("restaurante com venda na tela nem precisa conferir", () => {
    expect(situacaoDaConferencia(novo({ vendas: [{ id: "v1" }] }))).toBe("nao");
  });

  it("enquanto carrega, ou com a mensalidade ainda por confirmar, aguarda", () => {
    expect(situacaoDaConferencia(novo({ carregando: true }))).toBe("aguarde");
    expect(situacaoDaConferencia(novo({ assinatura: { status: "ativo" } }))).toBe("aguarde");
  });

  // O banco esconde as linhas sem dar erro nestes casos: a lista volta vazia e
  // o restaurante que já vende pareceria novo.
  it.each([
    ["mensalidade bloqueada", { assinatura: { status: "bloqueado", statusConfirmado: true } }],
    ["assinatura que não veio", { assinatura: null }],
    ["login de outro estabelecimento, ou sem cargo, neste navegador", { cargoDoLogin: null }],
    ["cargo do login que não lê as vendas", { cargoDoLogin: "garcom" }],
  ])("%s: sem certeza, não confere nem mostra", (_nome, extra) => {
    expect(situacaoDaConferencia(novo(extra))).toBe("nao");
  });

  it.each([
    ["configuração que não carregou", { configLidaDe: null }],
    ["configuração de outro estabelecimento, da sessão anterior", { configLidaDe: "t-outro" }],
    ["estabelecimento que não carregou", { tenantId: null, configLidaDe: null }],
    ["equipe que não carregou", { users: [] }],
    ["equipe de outro estabelecimento, da sessão anterior", { users: [{ id: 99, role: "admin" }] }],
  ])("%s: não mostra", (_nome, extra) => {
    expect(situacaoDaConferencia(novo(extra))).toBe("nao");
  });

  it("com algo guardado para enviar, espera antes de afirmar; depois de conferido, o guia não some", () => {
    expect(situacaoDaConferencia(novo({ esperandoEnvio: true }))).toBe("nao");
    expect(situacaoDaConferencia(novo({ esperandoEnvio: true, jaConferido: true }))).toBe("pode");
  });
});

describe("temProdutoParaVender", () => {
  it("vale o produto ligado e de categoria de cardápio", () => {
    expect(temProdutoParaVender([PRODUTO], TENANT)).toBe(true);
    expect(temProdutoParaVender([], TENANT)).toBe(false);
    expect(temProdutoParaVender(null, TENANT)).toBe(false);
  });

  it("insumo, item de produção e produto desligado não são cardápio", () => {
    expect(temProdutoParaVender([
      { ...PRODUTO, category: "Insumo" }, { ...PRODUTO, category: "producao" }, { ...PRODUTO, active: false },
    ], TENANT)).toBe(false);
  });

  it("produto de outro estabelecimento, que ficou da sessão anterior, não conta", () => {
    expect(temProdutoParaVender([{ ...PRODUTO, tenant_id: "t-outro" }], TENANT)).toBe(false);
  });
});

describe("equipeCadastrada", () => {
  it("só a dona ainda não é equipe; com mais uma pessoa, é", () => {
    expect(equipeCadastrada([DONA], DONA)).toBe(false);
    expect(equipeCadastrada([DONA, { id: 3, role: "caixa" }], DONA)).toBe(true);
  });

  it("pessoa desativada não conta", () => {
    expect(equipeCadastrada([DONA, { id: 3, role: "caixa", active: false }], DONA)).toBe(false);
  });

  it("gerente logado já é alguém além do dono, mesmo enxergando só a si no banco", () => {
    expect(equipeCadastrada([GERENTE], GERENTE)).toBe(true);
  });
});

describe("montarPrimeirosPassos", () => {
  it("sistema vazio: quatro passos, nenhum feito, e o primeiro é o cardápio", () => {
    const g = montarPrimeirosPassos(vazio());
    expect(g.mostra).toBe(true);
    expect(g.passos.map((p) => p.chave)).toEqual(["cardapio", "atendimento", "equipe", "venda"]);
    expect([g.feitos, g.total]).toEqual([0, 4]);
    expect(g.proximo.chave).toBe("cardapio");
    expect(g.proximo.destino).toBe("/app/produtos");
  });

  it("cada passo se marca pelo dado, e o próximo é o primeiro que falta", () => {
    const comCardapio = montarPrimeirosPassos(vazio({ produtos: [PRODUTO] }));
    expect(comCardapio.proximo.chave).toBe("atendimento");
    expect(comCardapio.feitos).toBe(1);

    const comModo = montarPrimeirosPassos(vazio({ produtos: [PRODUTO], modoConfirmado: true, modoPdv: "balcao" }));
    expect(comModo.proximo.chave).toBe("equipe");
    expect(comModo.proximo.destino).toBe("/app/configuracoes?aba=usuarios");
    expect(passo(comModo, "atendimento").resumo).toBe("Balcão, sem mesa");

    const comEquipe = montarPrimeirosPassos(vazio({
      produtos: [PRODUTO], modoConfirmado: true, users: [DONA, { id: 3, role: "caixa" }],
    }));
    expect(comEquipe.proximo.chave).toBe("venda");
    expect(comEquipe.feitos).toBe(3);
  });

  it("salão é o padrão do sistema, mas sem confirmação o passo não está feito", () => {
    expect(passo(montarPrimeirosPassos(vazio({ modoPdv: "salao", modoConfirmado: false })), "atendimento").feito).toBe(false);
    expect(passo(montarPrimeirosPassos(vazio({ modoPdv: "salao", modoConfirmado: true })), "atendimento").feito).toBe(true);
  });

  it("feito fora de ordem conta, e o próximo continua o primeiro que falta", () => {
    const g = montarPrimeirosPassos(vazio({ modoConfirmado: true }));
    expect(g.feitos).toBe(1);
    expect(g.proximo.chave).toBe("cardapio");
  });

  it("pular a equipe resolve o passo e fica dito que foi pulado", () => {
    const g = montarPrimeirosPassos(vazio({ produtos: [PRODUTO], modoConfirmado: true, equipePulada: true }));
    expect(passo(g, "equipe")).toMatchObject({ feito: true, resumo: "Pulado" });
    expect(g.proximo.chave).toBe("venda");
  });

  it("quem pulou e cadastrou depois não fica como pulado", () => {
    const g = montarPrimeirosPassos(vazio({ equipePulada: true, users: [DONA, { id: 3, role: "garcom" }] }));
    expect(passo(g, "equipe").resumo).toBe("Feito");
  });

  it("o último passo muda com o caixa: fechado pede para abrir, aberto pede a venda", () => {
    const fechado = passo(montarPrimeirosPassos(vazio({ caixaAberto: false })), "venda");
    expect(fechado).toMatchObject({ acao: "abrir-caixa", titulo: "Abrir o caixa e fazer a primeira venda", destino: "/app/pdv" });
    const aberto = passo(montarPrimeirosPassos(vazio({ caixaAberto: true })), "venda");
    expect(aberto).toMatchObject({ acao: "nova-comanda", titulo: "Fazer a primeira venda", destino: "/app/pdv" });
  });

  it("não manda ninguém para tela que o acesso dele não abre", () => {
    const semAcesso = { ...DONA, permissions: { pdv: true, produtos: false, configuracoes: false } };
    const g = montarPrimeirosPassos(vazio({ currentUser: semAcesso, users: [semAcesso] }));
    expect(passo(g, "cardapio").podeAbrir).toBe(false);
    expect(passo(g, "equipe").podeAbrir).toBe(false);
    expect(passo(g, "venda").podeAbrir).toBe(true);
  });

  it("gerente nunca é mandado às Configurações: o passo da equipe já nasce feito", () => {
    const g = montarPrimeirosPassos(vazio({ currentUser: GERENTE, users: [GERENTE], produtos: [PRODUTO], modoConfirmado: true }));
    expect(passo(g, "equipe").feito).toBe(true);
    expect(g.proximo.chave).toBe("venda");
  });

  it("com venda, sem saber se há venda, ou sem certeza das leituras, não mostra", () => {
    expect(montarPrimeirosPassos(vazio({ temVenda: true })).mostra).toBe(false);
    expect(montarPrimeirosPassos(vazio({ temVenda: null })).mostra).toBe(false);
    expect(montarPrimeirosPassos(vazio({ situacao: "aguarde" })).mostra).toBe(false);
    expect(montarPrimeirosPassos(vazio({ situacao: "nao" })).mostra).toBe(false);
  });
});

// Ajuste 1 da revisão: o estabelecimento novo não tem a chave `caixa_aberto`. O
// banco lê isso como caixa fechado, e o app, que começa com ele aberto, não.
describe("caixaEstaAberto, o caixa que o banco também diz aberto", () => {
  it("nunca aberto: fechado, mesmo com a tela dizendo aberto", () => {
    expect(caixaEstaAberto({ caixaAberto: true, caixaNuncaAberto: true, sessaoAbertaEm: null })).toBe(false);
  });

  it("aberto agora, neste aparelho ou em outro: a sessão chegou, então está aberto", () => {
    expect(caixaEstaAberto({ caixaAberto: true, caixaNuncaAberto: true, sessaoAbertaEm: "2026-12-22T12:00:00.000Z" })).toBe(true);
  });

  it("quem já abriu o caixa alguma vez continua valendo o que a tela diz", () => {
    expect(caixaEstaAberto({ caixaAberto: true, caixaNuncaAberto: false, sessaoAbertaEm: null })).toBe(true);
    expect(caixaEstaAberto({ caixaAberto: false, caixaNuncaAberto: false, sessaoAbertaEm: "2026-12-22T12:00:00.000Z" })).toBe(false);
  });
});

describe("nuncaFoiAberto, o que o aviso Caixa fechado do celular diz", () => {
  it("só enquanto a chave não existe no banco e nenhuma sessão do caixa chegou", () => {
    expect(nuncaFoiAberto({ caixaNuncaAberto: true, sessaoAbertaEm: null })).toBe(true);
    // Aberto e fechado de novo sem recarregar a página: já não é a primeira vez.
    expect(nuncaFoiAberto({ caixaNuncaAberto: true, sessaoAbertaEm: "2026-12-22T12:00:00.000Z" })).toBe(false);
    expect(nuncaFoiAberto({ caixaNuncaAberto: false, sessaoAbertaEm: null })).toBe(false);
  });
});

// Só se oferece Abrir caixa a quem chega à Frente de Caixa e a quem o banco deixa abrir.
describe("podeAbrirOCaixa", () => {
  it("os cargos são os do botão Abrir Caixa do menu, que um guarda prende aos da função do banco", () => {
    const aceitos = Object.keys(ROLES).filter((role) => podeAbrirOCaixa({ role, permissions: { pdv: true } }));
    expect(aceitos.sort()).toEqual([...CARGOS_MOVIMENTO_CAIXA].sort());
  });

  it("sem a permissão da Frente de Caixa, ninguém", () => {
    expect(podeAbrirOCaixa({ role: "admin", permissions: { pdv: false } })).toBe(false);
    expect(podeAbrirOCaixa({ role: "admin" })).toBe(false);
    expect(podeAbrirOCaixa(null)).toBe(false);
  });
});
