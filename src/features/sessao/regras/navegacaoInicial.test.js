import { describe, it, expect } from "vitest";
import { rotaInicialPermitida } from "./navegacaoInicial";

/** A pessoa com estas permissões; o cargo só importa para o Delivery. */
const com = (permissions, role) => ({ role, permissions });

describe("rotaInicialPermitida, casa segura do usuário (anti-loop)", () => {
  it("caixa/admin com pdv cai no PDV", () => {
    expect(rotaInicialPermitida(com({ pdv: true, palm: true }))).toBe("/app/pdv");
  });

  it("garçom (palm, sem pdv) cai no Palm, não no PDV (evita o laço)", () => {
    const garcom = { pdv: false, palm: true, cozinha: true, clientes: true };
    expect(rotaInicialPermitida(com(garcom))).toBe("/palm");
  });

  it("usuário só com permissão gated por plano cai na rota quando o módulo está habilitado", () => {
    const perms = { pdv: false, palm: false, financeiro: true };
    expect(rotaInicialPermitida(com(perms), () => true)).toBe("/app/financeiro");
  });

  it("pula rotas cujo módulo o plano não inclui (nunca escolhe a casa que cairia no upgrade)", () => {
    const perms = { pdv: false, palm: false, financeiro: true, clientes: true };
    const soClientes = (m) => m === "clientes";
    expect(rotaInicialPermitida(com(perms), soClientes)).toBe("/app/clientes");
  });

  it("sem nenhuma permissão de navegação retorna null (chamador mostra 'sem acesso')", () => {
    expect(rotaInicialPermitida(com({}))).toBeNull();
    expect(rotaInicialPermitida(com(null))).toBeNull();
    expect(rotaInicialPermitida(null)).toBeNull();
  });

  it("sem função de módulo, não aplica gating de plano (rotas gated valem pela permissão)", () => {
    expect(rotaInicialPermitida(com({ cozinha: true }))).toBe("/app/cozinha");
  });
});

// Rodada 318, ajuste 2: o Delivery abre pelo cargo (rodada 291), e não por uma
// permissão da lista. Quem só tem essa tela lia que não tinha acesso a nenhuma.
describe("rotaInicialPermitida, o Delivery é o último destino (rodada 318)", () => {
  const semDelivery = (m) => m !== "delivery";

  it.each(["caixa", "gerente"])("o %s sem nenhuma permissão de tela vai para o Delivery", (cargo) => {
    expect(rotaInicialPermitida(com({}, cargo), () => true)).toBe("/app/delivery");
    expect(rotaInicialPermitida(com({}, cargo))).toBe("/app/delivery");
  });

  it("no plano sem delivery, não", () => {
    expect(rotaInicialPermitida(com({}, "caixa"), semDelivery)).toBeNull();
  });

  it.each(["garcom", "plataforma", undefined])("o cargo %s, que não lê os pedidos do delivery, continua sem acesso", (cargo) => {
    expect(rotaInicialPermitida(com({}, cargo), () => true)).toBeNull();
  });

  it("quem abre outra tela da lista continua indo para ela", () => {
    expect(rotaInicialPermitida(com({ configuracoes: true }, "caixa"), () => true)).toBe("/app/configuracoes");
    expect(rotaInicialPermitida(com({ pdv: true }, "caixa"), () => true)).toBe("/app/pdv");
  });
});
