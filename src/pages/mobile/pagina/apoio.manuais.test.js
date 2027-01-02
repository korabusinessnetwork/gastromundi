import { describe, it, expect } from "vitest";
import { getPermissions, ROLES } from "@/constants/roles";
import { temTelaMobile } from "@/pages/mobile/modulos/registro";
import { MODULOS_MAIS, podeVerNoMais } from "./apoio";

// Rodada 341: o cartão Manuais na aba Mais, para todos os cargos do sistema, em qualquer plano.
describe("cartão Manuais do Mais", () => {
  const MANUAIS = MODULOS_MAIS.find((m) => m.chave === "manuais");
  const de = (role, permissions = getPermissions(role)) => ({ role, permissions });

  it("é o último cartão, tem tela própria no celular e o mesmo endereço do menu do computador", () => {
    expect(MODULOS_MAIS.at(-1)).toBe(MANUAIS);
    expect(MANUAIS.rota).toBe("/app/manuais");
    expect(temTelaMobile("manuais")).toBe(true);
  });

  it("aparece para todos os cargos, sem pedir permissão nem módulo do plano", () => {
    for (const role of Object.keys(ROLES)) {
      expect(podeVerNoMais(MANUAIS, de(role), () => true), role).toBe(true);
      expect(podeVerNoMais(MANUAIS, de(role), () => false), role).toBe(true);
    }
  });

  it("não aparece para cargo desconhecido, nem para quem não tem nenhuma tela", () => {
    expect(podeVerNoMais(MANUAIS, de("plataforma", { palm: true }), () => true)).toBe(false);
    expect(podeVerNoMais(MANUAIS, de("garcom", {}), () => true)).toBe(false);
    expect(podeVerNoMais(MANUAIS, null, () => true)).toBe(false);
  });
});
