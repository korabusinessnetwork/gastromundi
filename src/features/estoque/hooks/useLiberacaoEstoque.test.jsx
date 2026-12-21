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

/** Uma resposta do banco que só chega quando o teste mandar. */
function aCaminho() {
  let chegar;
  const promessa = new Promise((resolve) => { chegar = resolve; });
  return { promessa, chegar };
}

/** Digita a senha e manda conferir, sem esperar a resposta. */
function mandarConferir(result, senha = "senha-do-gil") {
  act(() => { result.current.setSenha(senha); });
  let conferencia;
  act(() => { conferencia = result.current.liberar(); });
  return conferencia;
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

describe("useLiberacaoEstoque, desistir com a resposta do banco a caminho (revisão de segurança da rodada 209)", () => {
  it("Cancelar durante a conferência: a resposta que chega depois não libera a tela, e a liberação sai do banco", async () => {
    const resposta = aCaminho();
    liberarEstoqueNoBanco.mockReturnValueOnce(resposta.promessa);
    const { result } = montar();
    const conferencia = mandarConferir(result);
    expect(result.current.verificando).toBe(true);

    act(() => { result.current.desistir(); });
    let ok;
    await act(async () => { resposta.chegar(LIBEROU); ok = await conferencia; });

    expect(ok).toBe(false);
    expect(result.current.liberado).toBe(false);
    expect(result.current.autorizadoPor).toBe(null);
    expect(result.current.verificando).toBe(false);
    // O banco gravou a liberação: a tela que desistiu a apaga.
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);

    // A desistência vale só para aquela conferência: a próxima senha libera.
    liberarEstoqueNoBanco.mockResolvedValueOnce(LIBEROU);
    expect(await digitarELiberar(result)).toBe(true);
    expect(result.current.liberado).toBe(true);
  });

  it("Cancelar sem conferência a caminho não atrapalha a próxima senha", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result } = montar();

    act(() => { result.current.desistir(); });

    expect(await digitarELiberar(result)).toBe(true);
    expect(result.current.liberado).toBe(true);
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("sair da tela durante a conferência: a liberação que chega depois sai do banco", async () => {
    const resposta = aCaminho();
    liberarEstoqueNoBanco.mockReturnValueOnce(resposta.promessa);
    const { result, unmount } = montar();
    const conferencia = mandarConferir(result);

    unmount();
    // Ainda não há liberação no banco para apagar.
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();

    let ok;
    await act(async () => { resposta.chegar(LIBEROU); ok = await conferencia; });
    expect(ok).toBe(false);
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("sair da tela durante a conferência com a senha errada: nada para apagar no banco", async () => {
    const resposta = aCaminho();
    liberarEstoqueNoBanco.mockReturnValueOnce(resposta.promessa);
    const { result, unmount } = montar();
    const conferencia = mandarConferir(result, "errada");

    unmount();
    await act(async () => { resposta.chegar({ data: { liberado: false, recusa: "senha_incorreta" }, error: null }); await conferencia; });

    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });
});

describe("useLiberacaoEstoque, sair da tela com uma gravação a caminho (revisão de segurança da rodada 209)", () => {
  it("a liberação só sai do banco quando a gravação termina, e não antes", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result, unmount } = montar();
    await digitarELiberar(result);
    const gravacao = aCaminho();
    let gravando;
    act(() => { gravando = result.current.enquantoGrava(() => gravacao.promessa); });

    unmount();
    // Apagar agora faria o resto da gravação cair em liberação vencida.
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();

    let resultado;
    await act(async () => { gravacao.chegar({ error: null }); resultado = await gravando; });
    expect(resultado).toEqual({ error: null });
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("a gravação que falha com a tela já fechada também apaga a liberação no fim", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result, unmount } = montar();
    await digitarELiberar(result);
    let gravando;
    act(() => { gravando = result.current.enquantoGrava(() => Promise.reject(new Error("caiu"))); });

    unmount();
    await act(async () => { await gravando.catch(() => {}); });
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("com a tela aberta, terminar a gravação não apaga a liberação", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const { result, unmount } = montar();
    await digitarELiberar(result);

    await act(async () => { await result.current.enquantoGrava(() => Promise.resolve({ error: null })); });
    expect(result.current.liberado).toBe(true);
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();

    // E sair da tela depois, sem gravação a caminho, apaga na hora, uma vez só.
    unmount();
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });
});

describe("useLiberacaoEstoque, integração da rodada 209 (pontos da verificação)", () => {
  it("banco ainda sem a função: desistir com a conferência a caminho não libera a tela", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.liberar_estoque" } });
    const resposta = aCaminho();
    verificarSenhaAdmin.mockReturnValueOnce(resposta.promessa);
    const { result } = montar();
    const conferencia = mandarConferir(result);
    // Espera a primeira chamada voltar e a conferência de antes começar.
    await act(async () => { await Promise.resolve(); });

    act(() => { result.current.desistir(); });
    let ok;
    await act(async () => { resposta.chegar({ ok: true, erro: null }); ok = await conferencia; });

    expect(ok).toBe(false);
    expect(result.current.liberado).toBe(false);
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("a resposta perdida na rede apaga a liberação que o banco pode ter gravado", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const { result } = montar();

    expect(await digitarELiberar(result)).toBe(false);

    expect(result.current.senhaErro).toBe(ESTOQUE_SEM_INTERNET);
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("a recusa do banco (senha errada, muitas tentativas) não tem liberação para apagar", async () => {
    liberarEstoqueNoBanco.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." } });
    const { result } = montar();

    expect(await digitarELiberar(result)).toBe(false);

    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("a gravação da tela que saiu não apaga a liberação que outra tela fez depois", async () => {
    liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
    const antiga = montar();
    await digitarELiberar(antiga.result);
    const gravacao = aCaminho();
    let gravando;
    act(() => { gravando = antiga.result.current.enquantoGrava(() => gravacao.promessa); });
    antiga.unmount();

    // A pessoa volta ao Estoque e libera de novo antes de a gravação antiga terminar.
    const nova = montar();
    await digitarELiberar(nova.result);
    await act(async () => { gravacao.chegar({ error: null }); await gravando; });

    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
    expect(nova.result.current.liberado).toBe(true);
  });
});

