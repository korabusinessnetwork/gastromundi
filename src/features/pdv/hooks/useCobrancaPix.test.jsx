// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const useChavePix = vi.hoisted(() => vi.fn());
vi.mock("@/features/caixa/hooks/useChavePix", () => ({ useChavePix }));

import { setAppMock } from "@/test/mockApp";
import { useCobrancaPix } from "./useCobrancaPix";

const CHAVE = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", cidade: "Sao Paulo" };
const usuario = (role) => ({ id: 1, username: "u", name: "U", role, permissions: {} });
const montar = (p) => renderHook(() => useCobrancaPix(p)).result.current;

beforeEach(() => {
  // Como o gancho de verdade: desligado, não há chave.
  useChavePix.mockImplementation(({ ativo }) => (ativo ? { estado: "pronta", chave: CHAVE } : { estado: "carregando", chave: null }));
  setAppMock({ currentUser: usuario("caixa") });
});

describe("useCobrancaPix", () => {
  it("com a chave, monta o código do valor pedido e diz quem recebe", () => {
    const pix = montar();
    expect(pix.codigoDe(47.9)).toContain("540547.90");
    expect(pix.codigoDe(47.9)).toContain("011411222333000181");
    expect(pix.codigoDe(0)).toBeNull();
    expect(pix.nome).toBe("Cantina A");
    expect(pix.convidar).toBe(false);
  });

  it("sem chave não há código, e só o administrador vê o convite para cadastrar", () => {
    useChavePix.mockReturnValue({ estado: "sem_chave", chave: null });
    for (const [role, convidar] of [["admin", true], ["gerente", false], ["caixa", false], ["garcom", false]]) {
      setAppMock({ currentUser: usuario(role) });
      const pix = montar();
      expect(pix.codigoDe(10)).toBeNull();
      expect(pix.convidar).toBe(convidar);
    }
  });

  it("se a leitura falhou ou ainda não voltou, não convida: pode já haver chave", () => {
    setAppMock({ currentUser: usuario("admin") });
    for (const estado of ["indisponivel", "carregando"]) {
      useChavePix.mockReturnValue({ estado, chave: null });
      expect(montar()).toMatchObject({ convidar: false, nome: null });
      expect(montar().codigoDe(10)).toBeNull();
    }
  });

  it("com o Pix passando pela maquininha, não mostra outro QR Code nem convida", () => {
    setAppMock({ currentUser: usuario("admin"), addonHabilitado: (a) => a === "tef", metodosTef: ["credito", "pix"] });
    const pix = montar();
    expect(pix.codigoDe(10)).toBeNull();
    expect(pix.convidar).toBe(false);
    expect(useChavePix).toHaveBeenLastCalledWith({ ativo: false });
  });

  it("fora da cobrança, não lê a chave", () => {
    expect(montar({ ativo: false }).codigoDe(10)).toBeNull();
    expect(useChavePix).toHaveBeenLastCalledWith({ ativo: false });
  });

  it("diz quando a chave é a guardada no aparelho", () => {
    expect(montar().daCopia).toBe(false);
    useChavePix.mockReturnValue({ estado: "pronta", chave: CHAVE, origem: "copia" });
    expect(montar().daCopia).toBe(true);
  });

  it("diz que está carregando só quando há uma chave guardada: sem ela, ninguém espera QR Code", () => {
    useChavePix.mockReturnValue({ estado: "carregando", chave: null });
    expect(montar().carregando).toBe(false);
    useChavePix.mockReturnValue({ estado: "carregando", chave: null, guardada: true });
    expect(montar().carregando).toBe(true);
    // Fora da cobrança e na maquininha a chave nem é lida.
    expect(montar({ ativo: false }).carregando).toBe(false);
    setAppMock({ currentUser: usuario("caixa"), addonHabilitado: (a) => a === "tef", metodosTef: ["pix"] });
    expect(montar().carregando).toBe(false);
    setAppMock({ currentUser: usuario("caixa") });
    for (const estado of ["pronta", "sem_chave", "indisponivel"]) {
      useChavePix.mockReturnValue({ estado, chave: null });
      expect(montar().carregando).toBe(false);
    }
  });
});
