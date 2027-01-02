// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);
const { lerBaseDoPreco } = vi.hoisted(() => ({ lerBaseDoPreco: vi.fn() }));
vi.mock("@/features/cardapio/dados/baseDoPreco", () => ({ lerBaseDoPreco }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { setAppMock } from "@/test/mockApp";
import { useBaseDoPreco } from "./useBaseDoPreco";

const baseDe = (nome) => ({ data: { fichas: [{ id: nome }], limite: 35, combosNoLugar: [], comOpcoes: [] }, error: null });
/** Uma leitura que só responde quando o teste mandar. */
const segurar = () => { let responder; lerBaseDoPreco.mockReturnValueOnce(new Promise((r) => { responder = r; })); return (r) => act(async () => responder(r)); };

beforeEach(() => { lerBaseDoPreco.mockReset(); setAppMock({}); });

describe("useBaseDoPreco", () => {
  it("carrega, falha e tenta de novo, sem confundir as três coisas", async () => {
    lerBaseDoPreco.mockResolvedValueOnce({ data: null, error: { message: "caiu" } }).mockResolvedValueOnce(baseDe("a"));
    const { result } = renderHook(() => useBaseDoPreco());
    expect(result.current).toMatchObject({ estado: "carregando", base: null });
    await waitFor(() => expect(result.current.estado).toBe("erro"));
    await act(async () => { result.current.tentarDeNovo(); });
    expect(result.current).toMatchObject({ estado: "ok", base: { fichas: [{ id: "a" }] } });
  });

  it("espera o estabelecimento chegar antes de ler", async () => {
    setAppMock({ loading: true, tenant: null });
    const { result, rerender } = renderHook(() => useBaseDoPreco());
    expect(lerBaseDoPreco).not.toHaveBeenCalled();
    expect(result.current.estado).toBe("carregando");
    lerBaseDoPreco.mockResolvedValue(baseDe("a"));
    setAppMock({});
    rerender();
    await waitFor(() => expect(result.current.estado).toBe("ok"));
    expect(lerBaseDoPreco).toHaveBeenCalledWith("t1");
  });

  it("trocou de estabelecimento: o de antes some na hora, e a resposta atrasada dele não entra", async () => {
    const respostaDoPrimeiro = segurar();
    const respostaDoSegundo = segurar();
    const { result, rerender } = renderHook(() => useBaseDoPreco());
    setAppMock({ tenant: { id: "t2" } });
    rerender();
    await respostaDoPrimeiro(baseDe("do-t1"));
    expect(result.current).toMatchObject({ estado: "carregando", base: null });
    await respostaDoSegundo(baseDe("do-t2"));
    expect(result.current.base.fichas).toEqual([{ id: "do-t2" }]);
    // E no caminho de volta, antes de qualquer resposta, nada do t2 aparece.
    segurar();
    setAppMock({ tenant: { id: "t1" } });
    rerender();
    expect(result.current.base).toBeNull();
  });

  it("nenhum desenho da tela, nem o primeiro depois da troca, mostra o que é do outro", async () => {
    lerBaseDoPreco.mockImplementation(async (tenantId) => baseDe(tenantId));
    const desenhos = [];
    let tenant = { id: "t1" };
    const { result, rerender } = renderHook(() => { const r = useBaseDoPreco(); desenhos.push([tenant.id, r.base?.fichas[0].id ?? null]); return r; });
    await waitFor(() => expect(result.current.estado).toBe("ok"));
    tenant = { id: "t2" };
    setAppMock({ tenant });
    rerender();
    await waitFor(() => expect(result.current.estado).toBe("ok"));
    expect(desenhos.filter(([aberto, mostrado]) => mostrado !== null && mostrado !== aberto)).toEqual([]);
  });

  it("tentou de novo e deu certo: a falha atrasada da primeira tentativa não volta", async () => {
    const primeira = segurar();
    lerBaseDoPreco.mockResolvedValueOnce(baseDe("a"));
    const { result } = renderHook(() => useBaseDoPreco());
    await act(async () => { result.current.tentarDeNovo(); });
    expect(result.current.estado).toBe("ok");
    await primeira({ data: null, error: { message: "tempo esgotado" } });
    expect(result.current.estado).toBe("ok");
  });

  it("o custo máximo trocado na tela vale na hora", async () => {
    lerBaseDoPreco.mockResolvedValue(baseDe("a"));
    const { result } = renderHook(() => useBaseDoPreco());
    act(() => result.current.mudarLimite(20));
    await waitFor(() => expect(result.current.estado).toBe("ok"));
    act(() => result.current.mudarLimite(20));
    expect(result.current.base).toMatchObject({ limite: 20, fichas: [{ id: "a" }] });
  });
});
