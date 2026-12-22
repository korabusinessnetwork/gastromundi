// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn() }));
vi.mock("./OfflineContext", () => ({ useOffline: () => ({ aindaComQuemPediu: () => true }) }));

import { supabase } from "@/lib/supabase";
import { ConfigProvider, useConfigCarga } from "./ConfigProvider";
import { useConfig } from "./ConfigContext";

// Rodada 234: o que os Primeiros passos precisam da configuração. O padrão do
// sistema (salão) não é a resposta do dono, então a escolha gravada é um dado à
// parte, e o Pular da equipe fica por estabelecimento.

let config;
let carga;
function Sonda() {
  config = useConfig();
  carga = useConfigCarga();
  return null;
}

let tenantIdRef;
beforeEach(() => {
  supabase.reset();
  tenantIdRef = { current: "t1" };
  render(<ConfigProvider tenantIdRef={tenantIdRef}><Sonda /></ConfigProvider>);
});

const gravadas = () => supabase.calls.filter((c) => c.table === "config" && c.method === "upsert").map((c) => c.args[0]);

describe("ConfigProvider, o que os Primeiros passos leem", () => {
  it("antes da carga, não sabe de estabelecimento nenhum", () => {
    expect(config.configLidaDe).toBeNull();
    expect(config.modoPdvConfirmado).toBe(false);
    expect(config.equipePulada).toBe(false);
  });

  it("estabelecimento sem a chave gravada: salão é o padrão, mas ninguém confirmou", () => {
    act(() => carga.hidratarDaCarga([]));
    expect(config.configLidaDe).toBe("t1");
    expect(config.modoPdv).toBe("salao");
    expect(config.modoPdvConfirmado).toBe(false);
  });

  it("com a chave gravada, inclusive a do salão, o modo está confirmado", () => {
    act(() => carga.hidratarDaCarga([{ key: "modo_pdv", value: "salao" }, { key: "primeiros_passos_equipe_pulada", value: true }]));
    expect(config.modoPdvConfirmado).toBe(true);
    expect(config.equipePulada).toBe(true);
  });

  it("confirmar o salão, que já é o padrão, grava a escolha", async () => {
    act(() => carga.hidratarDaCarga([]));
    await act(async () => { await config.setModoPdv("salao"); });
    expect(gravadas()).toEqual([{ key: "modo_pdv", value: "salao" }]);
    expect(config.modoPdvConfirmado).toBe(true);
  });

  it("se o banco recusar, o modo volta e não fica confirmado", async () => {
    act(() => carga.hidratarDaCarga([]));
    supabase.setTableError("config", { message: "sem internet" });
    await act(async () => { await config.setModoPdv("balcao"); });
    expect(config.modoPdv).toBe("salao");
    expect(config.modoPdvConfirmado).toBe(false);
  });

  it("pular a equipe grava por estabelecimento, e só vale depois que o banco aceita", async () => {
    act(() => carga.hidratarDaCarga([]));
    supabase.setTableError("config", { message: "sem internet" });
    let r;
    await act(async () => { r = await config.pularEquipe(); });
    expect(r.error).toBeTruthy();
    expect(config.equipePulada).toBe(false);

    supabase.setTableResult("config", { data: null, error: null });
    supabase.setTableError("config", null);
    await act(async () => { r = await config.pularEquipe(); });
    expect(r.error).toBeNull();
    expect(config.equipePulada).toBe(true);
    expect(gravadas().at(-1)).toEqual({ key: "primeiros_passos_equipe_pulada", value: true });
  });

  it("outro estabelecimento na mesma aba não herda a escolha do anterior", () => {
    act(() => carga.hidratarDaCarga([{ key: "modo_pdv", value: "balcao" }, { key: "primeiros_passos_equipe_pulada", value: true }]));
    tenantIdRef.current = "t2";
    act(() => carga.hidratarDaCarga([]));
    expect(config.configLidaDe).toBe("t2");
    expect(config.modoPdvConfirmado).toBe(false);
    expect(config.equipePulada).toBe(false);
  });

  // Ajuste 1 da revisão: a contratação não grava `caixa_aberto`, e sem a chave o
  // banco lê o caixa como fechado. O app precisa saber disso.
  it("sem a chave do caixa, ninguém abriu o caixa ainda", () => {
    expect(config.caixaNuncaAberto).toBe(false); // antes da carga não sabe, então não afirma
    act(() => carga.hidratarDaCarga([]));
    expect(config.caixaNuncaAberto).toBe(true);
  });

  it("com a chave gravada, aberto ou fechado, o caixa já foi aberto alguma vez", () => {
    for (const value of [true, false, "true"]) {
      act(() => carga.hidratarDaCarga([]));
      act(() => carga.hidratarDaCarga([{ key: "caixa_aberto", value }]));
      expect(config.caixaNuncaAberto, String(value)).toBe(false);
    }
  });

  it("a cópia sem internet não diz se o caixa já foi aberto", () => {
    act(() => carga.hidratarDaCarga([]));
    act(() => carga.hidratarDoSnapshot({ caixaAberto: true }));
    expect(config.caixaNuncaAberto).toBe(false);
  });

  it("a cópia sem internet não é certeza: o guia não se apoia nela", () => {
    act(() => carga.hidratarDaCarga([]));
    act(() => carga.hidratarDoSnapshot({ modoPdv: "balcao" }));
    expect(config.configLidaDe).toBeNull();
  });
});
