// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const dados = vi.hoisted(() => ({ lerChavePix: vi.fn(), guardarCopiaDaChavePix: vi.fn(), lerCopiaDaChavePix: vi.fn() }));
vi.mock("@/features/caixa/dados/chavePix", () => dados);

import { setAppMock } from "@/test/mockApp";
import { useChavePix, ESPERA_DA_CHAVE_MS } from "./useChavePix";

// O estabelecimento padrão do mock de contexto é "t1".
const NOVA = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", cidade: "Sao Paulo" };
const ANTIGA = { ...NOVA, tipo: "cpf", chave: "52998224725" };
const FALHA_DE_REDE = { data: null, error: { message: "TypeError: Failed to fetch" } };

const montar = (props = {}) => renderHook((p) => useChavePix(p), { initialProps: props });
const usuario = (role) => ({ id: 1, username: "u", name: "U", role, permissions: {} });

beforeEach(() => {
  vi.clearAllMocks();
  dados.lerChavePix.mockResolvedValue({ data: NOVA, error: null });
  dados.lerCopiaDaChavePix.mockReturnValue(null);
  setAppMock({ redeOnline: true, currentUser: usuario("caixa") });
});
afterEach(() => vi.useRealTimers());

describe("useChavePix", () => {
  it("com internet, lê do banco e guarda a cópia no aparelho", async () => {
    const { result } = montar();
    expect(result.current).toEqual({ estado: "carregando", chave: null });
    await waitFor(() => expect(result.current).toEqual({ estado: "pronta", chave: NOVA }));
    expect(dados.guardarCopiaDaChavePix).toHaveBeenCalledWith(NOVA);
  });

  it("não mostra a chave guardada enquanto o banco ainda responde: ela pode ter sido trocada", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(ANTIGA);
    let responder;
    dados.lerChavePix.mockReturnValue(new Promise((r) => { responder = r; }));
    const { result } = montar();
    expect(result.current.chave).toBeNull();
    await act(async () => { responder({ data: NOVA, error: null }); });
    expect(result.current.chave).toEqual(NOVA);
  });

  it("sem chave cadastrada, diz isso e apaga a cópia", async () => {
    dados.lerChavePix.mockResolvedValue({ data: null, error: null });
    const { result } = montar();
    await waitFor(() => expect(result.current).toEqual({ estado: "sem_chave", chave: null }));
    expect(dados.guardarCopiaDaChavePix).toHaveBeenCalledWith(null);
  });

  it("sem internet, usa a chave já carregada no aparelho, sem esperar a rede", () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    setAppMock({ redeOnline: false, currentUser: usuario("caixa") });
    const { result } = montar();
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA });
    expect(dados.lerChavePix).not.toHaveBeenCalled();
  });

  it("sem internet e sem cópia, fica indisponível: a cobrança segue como antes", () => {
    setAppMock({ redeOnline: false, currentUser: usuario("caixa") });
    expect(montar().result.current).toEqual({ estado: "indisponivel", chave: null });
  });

  it("a rede caiu no meio da leitura: vale a cópia", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    dados.lerChavePix.mockResolvedValue(FALHA_DE_REDE);
    const { result } = montar();
    await waitFor(() => expect(result.current).toEqual({ estado: "pronta", chave: NOVA }));
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });

  it("o banco recusou a leitura (ou ainda não tem a tabela): indisponível, mesmo com cópia", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(ANTIGA);
    dados.lerChavePix.mockResolvedValue({ data: null, error: { code: "42P01", message: "relation does not exist" } });
    const { result } = montar();
    await waitFor(() => expect(result.current).toEqual({ estado: "indisponivel", chave: null }));
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });

  it("rede lenta: depois da espera vale a cópia, e a resposta do banco, quando chega, manda", async () => {
    vi.useFakeTimers();
    dados.lerCopiaDaChavePix.mockReturnValue(ANTIGA);
    let responder;
    dados.lerChavePix.mockReturnValue(new Promise((r) => { responder = r; }));
    const { result } = montar();
    act(() => { vi.advanceTimersByTime(ESPERA_DA_CHAVE_MS - 1); });
    expect(result.current.estado).toBe("carregando");
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toEqual({ estado: "pronta", chave: ANTIGA });
    await act(async () => { responder({ data: NOVA, error: null }); });
    expect(result.current.chave).toEqual(NOVA);
  });

  it("chave de outro estabelecimento nunca é usada, do banco nem da cópia", async () => {
    // Outra aba entrou em outro estabelecimento: o token do navegador é o dela.
    dados.lerChavePix.mockResolvedValue({ data: { ...NOVA, tenant_id: "t2" }, error: null });
    const { result } = montar();
    await waitFor(() => expect(result.current).toEqual({ estado: "indisponivel", chave: null }));
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();

    dados.lerCopiaDaChavePix.mockReturnValue({ ...NOVA, tenant_id: "t2" });
    setAppMock({ redeOnline: false, currentUser: usuario("caixa") });
    expect(montar().result.current).toEqual({ estado: "indisponivel", chave: null });
  });

  it("aberto sem internet, o estabelecimento ainda não carregou: vale a cópia do login guardado", () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    setAppMock({ redeOnline: false, tenant: null, currentUser: usuario("caixa") });
    expect(montar().result.current.chave).toEqual(NOVA);
  });

  it("quem não registra venda no banco não pede a chave nem apaga a cópia da caixa", async () => {
    setAppMock({ redeOnline: true, currentUser: usuario("garcom") });
    const { result } = montar();
    await act(async () => {});
    expect(result.current.estado).toBe("indisponivel");
    expect(dados.lerChavePix).not.toHaveBeenCalled();
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });

  it("lê de novo a cada cobrança: a chave trocada no meio do turno vale na próxima", async () => {
    dados.lerChavePix.mockResolvedValueOnce({ data: ANTIGA, error: null });
    const { result, rerender } = montar({ ativo: true });
    await waitFor(() => expect(result.current.chave).toEqual(ANTIGA));
    rerender({ ativo: false });
    expect(result.current).toEqual({ estado: "carregando", chave: null });
    rerender({ ativo: true });
    expect(result.current.chave).toBeNull();
    await waitFor(() => expect(result.current.chave).toEqual(NOVA));
    expect(dados.lerChavePix).toHaveBeenCalledTimes(2);
  });

  it("a resposta que chega depois de sair da cobrança não muda nada", async () => {
    let responder;
    dados.lerChavePix.mockReturnValue(new Promise((r) => { responder = r; }));
    const { result, rerender } = montar({ ativo: true });
    rerender({ ativo: false });
    await act(async () => { responder({ data: NOVA, error: null }); });
    expect(result.current).toEqual({ estado: "carregando", chave: null });
  });
});
