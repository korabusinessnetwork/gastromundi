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
    await waitFor(() => expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" }));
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

  // Ajuste da revisão: garçom com a tela liberada, ou token de outro
  // estabelecimento. O banco responde vazio, e isso não é "não há chave".
  it("quem leu não podia ler: indisponível, sem apagar a chave guardada", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    dados.lerChavePix.mockResolvedValue({ data: null, error: { code: "SEM_LEITURA", message: "x" } });
    const { result } = montar();
    await waitFor(() => expect(result.current).toEqual({ estado: "indisponivel", chave: null }));
    expect(dados.lerChavePix).toHaveBeenCalledWith("t1", expect.any(Function));
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });

  // Ajuste da revisão: quem nunca teve chave via "Carregando o QR Code do Pix...".
  it("enquanto carrega, diz se há uma chave guardada no aparelho: só aí o QR Code é esperado", () => {
    dados.lerChavePix.mockReturnValue(new Promise(() => {}));
    expect(montar().result.current).toEqual({ estado: "carregando", chave: null });
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    expect(montar().result.current).toEqual({ estado: "carregando", chave: null, guardada: true });
    // A cópia de outro estabelecimento não conta.
    dados.lerCopiaDaChavePix.mockReturnValue({ ...NOVA, tenant_id: "t2" });
    expect(montar().result.current).toEqual({ estado: "carregando", chave: null });
  });

  it("sem internet, usa a chave já carregada no aparelho, sem esperar a rede", () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    setAppMock({ redeOnline: false, currentUser: usuario("caixa") });
    const { result } = montar();
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "copia" });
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
    await waitFor(() => expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "copia" }));
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });

  it.each(["<html>502 Bad Gateway</html>", "<html>504 Gateway Time-out</html>", ""])("erro sem código (%s) é o caminho até o banco que falhou, como a rede: vale a cópia", async (message) => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    dados.lerChavePix.mockResolvedValue({ data: null, error: { message } });
    const { result } = montar();
    await waitFor(() => expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "copia" }));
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
    expect(result.current).toEqual({ estado: "pronta", chave: ANTIGA, origem: "copia" });
    await act(async () => { responder({ data: NOVA, error: null }); });
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" });
  });

  // Revisão final: o teto de 6 s jogava fora a resposta boa que chegava depois,
  // e a cobrança seguia na chave antiga, com a nova já recebida pelo aparelho.
  describe("a leitura passou do teto e a resposta chega depois", () => {
    const comTetoEstourado = async (copia) => {
      dados.lerCopiaDaChavePix.mockReturnValue(copia);
      dados.lerChavePix.mockResolvedValue({ data: null, error: { message: "A leitura demorou demais (tempo limite)." } });
      const montado = montar();
      await waitFor(() => expect(montado.result.current.estado).not.toBe("carregando"));
      return { ...montado, chegar: (r) => act(async () => { dados.lerChavePix.mock.calls[0][1](r); }) };
    };

    it("a chave nova toma o lugar da guardada, na tela e no aparelho", async () => {
      const { result, chegar } = await comTetoEstourado(ANTIGA);
      expect(result.current).toEqual({ estado: "pronta", chave: ANTIGA, origem: "copia" });
      await chegar({ data: NOVA, error: null });
      expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" });
      expect(dados.guardarCopiaDaChavePix).toHaveBeenCalledWith(NOVA);
    });

    it("sem chave guardada, o QR Code aparece quando a resposta chega", async () => {
      const { result, chegar } = await comTetoEstourado(null);
      expect(result.current.estado).toBe("indisponivel");
      await chegar({ data: NOVA, error: null });
      expect(result.current.chave).toEqual(NOVA);
    });

    it("a falha que chega depois não tira a chave da tela", async () => {
      const { result, chegar } = await comTetoEstourado(ANTIGA);
      await chegar(FALHA_DE_REDE);
      expect(result.current.chave).toEqual(ANTIGA);
    });

    it("depois de sair da cobrança, não muda nada nem guarda", async () => {
      const { unmount, chegar } = await comTetoEstourado(ANTIGA);
      unmount();
      await chegar({ data: NOVA, error: null });
      expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
    });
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

// Ajuste 1 da revisão: em rede oscilando, o QR Code sumia por até 3 segundos
// com a câmera do cliente apontada, e o botão voltava a dizer "Receber".
describe("useChavePix, a rede oscila com a chave já na tela", () => {
  /** Muda a rede no meio da cobrança e guarda o que a tela mostrou no caminho. */
  function montarComRede(redeOnline) {
    const vistas = [];
    setAppMock({ redeOnline, currentUser: usuario("caixa") });
    const gancho = renderHook(() => {
      const leitura = useChavePix();
      vistas.push(leitura.chave?.chave ?? null);
      return leitura;
    });
    const mudarRede = (online, app = {}) => {
      vistas.length = 0;
      setAppMock({ redeOnline: online, currentUser: usuario("caixa"), ...app });
      gancho.rerender();
    };
    return { ...gancho, vistas, mudarRede };
  }

  it("a internet volta: a chave fica na tela enquanto o banco responde, e depois é a confirmada", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    let responder;
    dados.lerChavePix.mockReturnValue(new Promise((r) => { responder = r; }));
    const { result, vistas, mudarRede } = montarComRede(false);
    expect(result.current.origem).toBe("copia");
    mudarRede(true);
    expect(dados.lerChavePix).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "copia" });
    await act(async () => { responder({ data: { ...NOVA }, error: null }); });
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" });
    expect(vistas).not.toContain(null);
  });

  it("a internet volta e a chave foi trocada: vale a do banco", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(ANTIGA);
    const { result, vistas, mudarRede } = montarComRede(false);
    mudarRede(true);
    await waitFor(() => expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" }));
    expect(vistas).not.toContain(null);
  });

  it("a internet volta e a chave foi removida: o QR Code sai", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(ANTIGA);
    dados.lerChavePix.mockResolvedValue({ data: null, error: null });
    const { result, mudarRede } = montarComRede(false);
    mudarRede(true);
    await waitFor(() => expect(result.current).toEqual({ estado: "sem_chave", chave: null }));
  });

  it("a rede cai e volta com falha: a chave que o banco já confirmou nesta cobrança continua, mesmo sem cópia", async () => {
    const { result, vistas, mudarRede } = montarComRede(true);
    await waitFor(() => expect(result.current.estado).toBe("pronta"));
    mudarRede(false);
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" });
    dados.lerChavePix.mockResolvedValue(FALHA_DE_REDE);
    mudarRede(true);
    await act(async () => {});
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "banco" });
    expect(vistas).not.toContain(null);
  });

  // Ajuste da revisão: um 502 do servidor no caminho tirava o QR Code da tela.
  it("a internet volta e a leitura dá 502, sem código do banco: a chave fica na tela", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    const { result, vistas, mudarRede } = montarComRede(false);
    dados.lerChavePix.mockResolvedValue({ data: null, error: { message: "<html>502 Bad Gateway</html>" } });
    mudarRede(true);
    await act(async () => {});
    expect(result.current).toEqual({ estado: "pronta", chave: NOVA, origem: "copia" });
    expect(vistas).not.toContain(null);
  });

  it("a internet volta e o banco recusa a leitura, com código: a chave sai na hora", async () => {
    dados.lerCopiaDaChavePix.mockReturnValue(NOVA);
    const { result, mudarRede } = montarComRede(false);
    dados.lerChavePix.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied" } });
    mudarRede(true);
    await waitFor(() => expect(result.current).toEqual({ estado: "indisponivel", chave: null }));
  });

  it("mudou o estabelecimento: a chave do outro sai na hora", async () => {
    const { result, mudarRede } = montarComRede(true);
    await waitFor(() => expect(result.current.chave).toEqual(NOVA));
    dados.lerChavePix.mockReturnValue(new Promise(() => {}));
    mudarRede(true, { tenant: { id: "t2", nome: "Outro", slug: "outro", tema: {} } });
    expect(result.current).toEqual({ estado: "carregando", chave: null });
  });
});
