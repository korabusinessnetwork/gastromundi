import { describe, it, expect, vi, beforeEach } from "vitest";

const { fromMock, setResposta, getChamadas } = vi.hoisted(() => {
  let chamadas;
  let resposta = { count: 0, error: null };
  const criar = () => {
    chamadas = { select: [], eq: [] };
    const b = {
      select: (...a) => { chamadas.select.push(a); return b; },
      eq: (...a) => { chamadas.eq.push(a); return b; },
      then: (ok, falha) => Promise.resolve(resposta).then(ok, falha),
    };
    return b;
  };
  return {
    fromMock: vi.fn(() => criar()),
    setResposta: (r) => { resposta = r; },
    getChamadas: () => chamadas,
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: { from: fromMock } }));

import { contarNfcePendentes } from "./nfceEmitidasRepo";

beforeEach(() => { vi.clearAllMocks(); setResposta({ count: 0, error: null }); });

describe("contarNfcePendentes", () => {
  it("conta só as pendentes com XML assinado, sem trazer linhas", async () => {
    setResposta({ count: 3, error: null });
    const r = await contarNfcePendentes();
    expect(r).toEqual({ total: 3, error: null });
    expect(fromMock).toHaveBeenCalledWith("nfce_emitidas");
    expect(getChamadas().select[0]).toEqual(["id", { count: "exact", head: true }]);
    expect(getChamadas().eq).toEqual([["status", "pendente"], ["xml_tipo", "assinado"]]);
  });
  it("erro do banco vira total zero com o erro junto", async () => {
    const erro = { message: "x" };
    setResposta({ count: null, error: erro });
    expect(await contarNfcePendentes()).toEqual({ total: 0, error: erro });
  });
});
