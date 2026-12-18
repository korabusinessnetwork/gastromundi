// @vitest-environment jsdom
//
// TD036, terceira parte (rodada 209): a liberação do estoque, usada pela tela do
// computador e pela contagem do celular. A senha é conferida no banco
// (liberar_estoque), que guarda quem liberou; a liberação vale até Bloquear,
// sair da tela ou ficar 15 minutos sem gravar, e cada gravação renova o prazo.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/features/estoque/dados/saldos", () => ({
  liberarEstoqueNoBanco: vi.fn(),
  bloquearEstoqueNoBanco: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(),
}));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn() }));

import { liberarEstoqueNoBanco, bloquearEstoqueNoBanco } from "@/features/estoque/dados/saldos";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import { reportarFalha } from "@/lib/observabilidade";
import { useLiberacaoEstoque } from "./useLiberacaoEstoque";
import {
  SENHA_RECUSADA_NO_ESTOQUE,
  LIBERACAO_VENCIDA,
  LIBERACAO_VENCIDA_SEM_GRAVAR,
  LIBERACAO_INDISPONIVEL,
  ESTOQUE_SEM_INTERNET,
  PRAZO_DA_LIBERACAO_MS,
} from "@/features/estoque/regras/liberacaoEstoque";

const LIBEROU = { data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-18T22:00:00Z" }, error: null };

function montar(aoVencer = vi.fn()) {
  const r = renderHook(() => useLiberacaoEstoque({ aoVencer }));
  return { ...r, aoVencer };
}

async function digitarELiberar(result, senha = "senha-do-gil") {
  act(() => { result.current.setSenha(senha); });
  let ok;
  await act(async () => { ok = await result.current.liberar(); });
  return ok;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useLiberacaoEstoque, liberar com a senha conferida no banco", () => {
  it("a senha certa libera, diz quem liberou e não fica guardada", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result } = montar();

    expect(await digitarELiberar(result)).toBe(true);

    expect(liberarEstoqueNoBanco).toHaveBeenCalledWith("senha-do-gil");
    expect(result.current.liberado).toBe(true);
    expect(result.current.autorizadoPor).toBe("Gil Gerente");
    expect(result.current.senha).toBe("");
    expect(result.current.senhaErro).toBe("");
    expect(verificarSenhaAdmin).not.toHaveBeenCalled();
  });

  it("a senha errada fica no campo da senha, com a frase da janela, e não libera", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: { liberado: false, recusa: "senha_incorreta" }, error: null });
    const { result } = montar();

    expect(await digitarELiberar(result, "errada")).toBe(false);

    expect(result.current.liberado).toBe(false);
    expect(result.current.senhaErro).toBe(SENHA_RECUSADA_NO_ESTOQUE);
  });

  it("muitas tentativas aparece no campo da senha, com a frase do banco", async () => {
    const frase = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { code: "P0001", message: frase } });
    const { result } = montar();

    await digitarELiberar(result);

    expect(result.current.senhaErro).toBe(frase);
    expect(result.current.liberado).toBe(false);
  });

  it("sem internet diz que precisa de conexão, sem registrar falha do sistema", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const { result } = montar();

    await digitarELiberar(result);

    expect(result.current.senhaErro).toBe(ESTOQUE_SEM_INTERNET);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("erro desconhecido diz que não deu para conferir, e fica registrado", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { code: "XX000", message: "algo quebrou" } });
    const { result } = montar();

    await digitarELiberar(result);

    expect(result.current.senhaErro).toBe(LIBERACAO_INDISPONIVEL);
    expect(reportarFalha).toHaveBeenCalled();
  });

  it("sem senha não chama o banco", async () => {
    const { result } = montar();

    await digitarELiberar(result, "");

    expect(liberarEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("banco ainda sem a função: confere a senha como antes e libera só na tela", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.liberar_estoque" } });
    verificarSenhaAdmin.mockResolvedValue({ ok: true, erro: null });
    const { result, unmount } = montar();

    expect(await digitarELiberar(result)).toBe(true);

    expect(verificarSenhaAdmin).toHaveBeenCalledWith("senha-do-gil");
    expect(result.current.liberado).toBe(true);
    expect(result.current.autorizadoPor).toBe(null);
    // Sem liberação no banco, sair da tela não tem o que apagar lá.
    unmount();
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("banco ainda sem a função e senha errada: a frase de sempre", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
    verificarSenhaAdmin.mockResolvedValue({ ok: false, erro: null });
    const { result } = montar();

    expect(await digitarELiberar(result, "errada")).toBe(false);
    expect(result.current.senhaErro).toBe(SENHA_RECUSADA_NO_ESTOQUE);
  });
});

describe("useLiberacaoEstoque, até quando vale", () => {
  it("Bloquear apaga a liberação no banco e volta a tela para bloqueada", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result } = montar();
    await digitarELiberar(result);

    act(() => { result.current.bloquear(); });

    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
    expect(result.current.liberado).toBe(false);
    expect(result.current.autorizadoPor).toBe(null);
  });

  it("sair da tela liberada apaga a liberação no banco", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result, unmount } = montar();
    await digitarELiberar(result);

    unmount();

    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("sair da tela sem ter liberado não chama o banco", () => {
    const { unmount } = montar();
    unmount();
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("15 minutos sem gravar volta a tela para bloqueada, com aviso", async () => {
    vi.useFakeTimers();
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result, aoVencer } = montar();
    await digitarELiberar(result);

    act(() => { vi.advanceTimersByTime(PRAZO_DA_LIBERACAO_MS - 1000); });
    expect(result.current.liberado).toBe(true);

    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.liberado).toBe(false);
    expect(aoVencer).toHaveBeenCalledWith(LIBERACAO_VENCIDA_SEM_GRAVAR);
  });

  it("cada gravação renova o prazo", async () => {
    vi.useFakeTimers();
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result } = montar();
    await digitarELiberar(result);

    act(() => { vi.advanceTimersByTime(PRAZO_DA_LIBERACAO_MS - 60000); });
    act(() => { result.current.renovar(); });
    act(() => { vi.advanceTimersByTime(PRAZO_DA_LIBERACAO_MS - 1000); });
    expect(result.current.liberado).toBe(true);

    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.liberado).toBe(false);
  });

  it("a liberação vencida no banco volta a tela para bloqueada, com o aviso do banco", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result, aoVencer } = montar();
    await digitarELiberar(result);

    act(() => { result.current.venceu(); });

    expect(result.current.liberado).toBe(false);
    expect(aoVencer).toHaveBeenCalledWith(LIBERACAO_VENCIDA);
    // O GME01 vem também de quem liberou e foi desligado ou perdeu a permissão
    // Estoque, com a liberação ainda no prazo lá: ela sai do banco (integração
    // da rodada 209). A recusa do banco desfaz a chamada, então quem apaga é a tela.
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("a liberação vencida só na tela (banco ainda sem a função) não chama o banco", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.liberar_estoque" } });
    verificarSenhaAdmin.mockResolvedValue({ ok: true });
    const { result } = montar();
    await digitarELiberar(result);
    expect(result.current.liberado).toBe(true);

    act(() => { result.current.venceu(); });

    expect(result.current.liberado).toBe(false);
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });
});
