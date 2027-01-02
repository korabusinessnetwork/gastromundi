import { describe, it, expect } from "vitest";
import { ROLES, PERMISSION_KEYS, getPermissions, mesclarPermissoes } from "@/constants/roles";
import { MANUAIS_DO_SISTEMA } from "./manuaisDoSistema";
import { manuaisDaPessoa } from "./cargosDoManual";
import { fimNoCelular } from "./fimNoCelular";

/*
 * Ajuste da revisão da rodada 341: no celular, o fim do artigo diz a verdade sobre onde o passo
 * a passo é feito. As listas são a tabela do spec (specs/manuais-por-cargo.md, seção 14),
 * escritas à mão e não tiradas do mapa.
 */

const FEITOS_NO_CELULAR = [
  "estoque-contar-e-corrigir", "cozinha-painel-de-producao", "financeiro-receber-o-fiado",
  "configuracoes-formas-de-pagamento", "configuracoes-radar-de-oportunidades",
  "delivery-horario-automatico", "delivery-atender-os-pedidos", "celular-vender-no-balcao",
];
const LIGADAS = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
const quem = (role, ajuste = LIGADAS) => ({ id: 1, role, permissions: mesclarPermissoes(getPermissions(role), ajuste, role) });
const comVersao = () => true;
const artigo = (id) => MANUAIS_DO_SISTEMA.find((a) => a.id === id);

/** Os artigos da pessoa que terminam na versão do celular, e os que terminam na do computador. */
function finais(usuario) {
  const fins = manuaisDaPessoa(MANUAIS_DO_SISTEMA, usuario).map((a) => [a.id, fimNoCelular(a, usuario, comVersao)]).filter(([, tela]) => tela);
  const de = (noComputador) => fins.filter(([, tela]) => tela.noComputador === noComputador).map(([id]) => id).sort();
  return { celular: de(false), computador: de(true) };
}

describe("onde o passo a passo é feito, para quem lê no celular", () => {
  it("a gerência termina na versão do celular só no que ela faz", () => {
    expect(finais(quem("admin")).celular).toEqual([...FEITOS_NO_CELULAR].sort());
    expect(finais(quem("gerente")).celular).toEqual([...FEITOS_NO_CELULAR].sort());
  });

  // De fábrica: dos 25 do caixa, 17 ensinam a Frente de Caixa, que no celular é o PDV rápido,
  // venda de balcão sem comanda.
  it("o caixa: nenhum dos 17 manuais da Frente de Caixa termina no PDV rápido, e o de vender no balcão termina", () => {
    const { celular, computador } = finais(quem("caixa", null));
    expect(celular).toEqual(["celular-vender-no-balcao", "cozinha-painel-de-producao", "delivery-agendar-com-a-loja-fechada", "delivery-atender-os-pedidos"]);
    expect(computador).toHaveLength(20);
    expect(computador.filter((id) => artigo(id).tela.rota === "/app/pdv")).toHaveLength(17);
    expect(computador.filter((id) => artigo(id).tela.rota !== "/app/pdv")).toEqual([
      "financeiro-cadastrar-cliente", "financeiro-encontrar-clientes-e-aniversariantes", "relatorios-abrir-o-relatorio",
    ]);
  });

  it("o garçom: a Cozinha é a do celular, e o cadastro de clientes é do computador", () => {
    expect(finais(quem("garcom", null))).toEqual({ celular: ["cozinha-painel-de-producao"], computador: [] });
    expect(finais(quem("garcom", { clientes: true })).computador).toEqual(["financeiro-cadastrar-cliente", "financeiro-encontrar-clientes-e-aniversariantes"]);
  });

  // O caixa só lê o que o cliente vê e a hora de preparar, que o celular faz. A gerência lê
  // também como ligar, que é na aba “Entrega e taxas”, do computador.
  it("o pedido agendado: o celular prepara, e quem liga é o computador", () => {
    const id = "delivery-agendar-com-a-loja-fechada";
    expect(fimNoCelular(artigo(id), quem("caixa"), comVersao).noComputador).toBe(false);
    for (const role of ["gerente", "admin"]) expect(fimNoCelular(artigo(id), quem(role), comVersao).noComputador, role).toBe(true);
  });

  it("a tela é a do artigo, com a seção, e o artigo não muda", () => {
    const antes = JSON.stringify(MANUAIS_DO_SISTEMA);
    expect(fimNoCelular(artigo("estoque-fornecedores"), quem("admin"), comVersao))
      .toEqual({ rotulo: "Fornecedores", rota: "/app/admin", secao: "fornecedores", noComputador: true });
    expect(fimNoCelular(artigo("cozinha-painel-de-producao"), quem("garcom"), comVersao)).toEqual({ rotulo: "Cozinha", rota: "/app/cozinha", noComputador: false });
    expect(JSON.stringify(MANUAIS_DO_SISTEMA)).toBe(antes);
  });

  it("vender no balcão pelo celular ensina uma tela que só existe no celular: sem ela à mão, o artigo fica sem botão", () => {
    const vender = artigo("celular-vender-no-balcao");
    expect(vender.tela).toBeNull();
    expect(fimNoCelular(vender, quem("caixa"), comVersao)).toEqual({ rotulo: "PDV", rota: "/app/pdv", noComputador: false });
    expect(fimNoCelular(vender, quem("caixa"), () => false)).toBeNull();
  });

  it("artigo sem tela continua sem botão", () => {
    for (const id of ["celular-comandas", "configuracoes-reportar-algo", "jarvas-tutoriais"]) expect(fimNoCelular(artigo(id), quem("admin"), comVersao), id).toBeNull();
  });
});

// Rodada 347: os Manuais abertos no aviso Caixa fechado. O aviso cobre as telas do celular, e não as do computador.
describe("com o caixa fechado", () => {
  const fim = (id, usuario, temVersao = comVersao) => fimNoCelular(artigo(id), usuario, temVersao, { caixaFechado: true });

  it("a tela do celular espera o caixa abrir, e a do computador abre como sempre", () => {
    for (const id of FEITOS_NO_CELULAR) expect(fim(id, quem("admin")), id).toMatchObject({ noComputador: false, esperaOCaixa: true });
    for (const id of ["caixa-abrir", "financeiro-lancar-uma-conta", "equipe-criar-usuario"]) {
      expect(fim(id, quem("admin")), id).toMatchObject({ noComputador: true });
      expect(fim(id, quem("admin")).esperaOCaixa, id).toBeUndefined();
    }
  });

  it("com ele aberto nada espera", () => {
    for (const id of FEITOS_NO_CELULAR) expect(fimNoCelular(artigo(id), quem("admin"), comVersao).esperaOCaixa, id).toBeUndefined();
  });
});

describe("na dúvida, é no computador", () => {
  const NOVO = { id: "caixa-artigo-novo", area: "caixa", titulo: "Novo", resumo: "Novo.", modulo: null, tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" }, secoes: [] };

  it("artigo que ninguém classificou é feito no computador", () => {
    for (const role of Object.keys(ROLES)) expect(fimNoCelular(NOVO, quem(role), comVersao).noComputador, role).toBe(true);
    for (const id of ["constructor", "toString"]) expect(fimNoCelular({ ...NOVO, id }, quem("admin"), comVersao).noComputador, id).toBe(true);
  });

  it("a versão do celular que a pessoa não abre, ou que não existe, também", () => {
    expect(fimNoCelular(artigo("cozinha-painel-de-producao"), quem("caixa"), () => false).noComputador).toBe(true);
  });

  it("cargo desconhecido ou ausente também", () => {
    for (const usuario of [null, undefined, { role: "plataforma" }]) expect(fimNoCelular(artigo("cozinha-painel-de-producao"), usuario, comVersao).noComputador).toBe(true);
  });
});
