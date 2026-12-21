// @vitest-environment jsdom
// O gancho da conversa do Jarvas (rodada 217, ajuste 1 da revisão): o que
// chega do banco depois de a pessoa logada mudar é jogado fora.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("../dados/painelDoJarvas", () => ({
  lerRetratoDoNegocio: vi.fn(),
  lerPerguntasRestantes: vi.fn(async () => ({ estado: "ausente" })),
  contarUsoDoPainel: vi.fn(async () => {}),
}));
vi.mock("../dados/jarvasAssistente", () => ({ perguntarAoJarvas: vi.fn() }));

import { lerRetratoDoNegocio } from "../dados/painelDoJarvas";
import { useConversaDoJarvas } from "./useConversaDoJarvas";

const PERMISSOES = { pdv: true, produtos: true, estoque: true, relatorio: true, financeiro: true, jarvas: true };
const pessoaA = { id: 1, permissions: PERMISSOES };
const pessoaB = { id: 2, permissions: PERMISSOES };
const todosOsModulos = () => true;
// O retrato de A diz que o banco não deixou A ler vendas nem contas.
const RETRATO_DE_A = {
  versao: 1, fuso: "America/Sao_Paulo", hoje: "2026-12-20", ontem: "2026-12-19", dia_da_semana: 0,
  periodos: {}, permissoes: { relatorio: false, financeiro: false, estoque: true, pdv: true },
};

const props = (usuario, ativo) => ({ usuario, tenantId: "t1", moduloHabilitado: todosOsModulos, ativo });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useConversaDoJarvas, a pessoa muda com o retrato em voo", () => {
  it("o retrato de quem saiu, chegando depois, nunca aparece no estado de quem entrou", async () => {
    let soltarDeA;
    lerRetratoDoNegocio.mockImplementationOnce(() => new Promise((r) => { soltarDeA = r; }));
    const { result, rerender } = renderHook((p) => useConversaDoJarvas(p), { initialProps: props(pessoaA, true) });
    expect(result.current.estadoDosNumeros).toBe("carregando");

    // A sai e B entra; o painel de A fecha (a conversa não está na tela).
    rerender(props(pessoaB, false));
    expect(result.current.estadoDosNumeros).toBe("parado");

    await act(async () => { soltarDeA({ estado: "ok", retrato: RETRATO_DE_A }); });
    expect(result.current.estadoDosNumeros).toBe("parado");

    // B abre a conversa: enquanto o retrato de B não chega, nada do de A vale,
    // nem as permissões que o banco deu para A.
    lerRetratoDoNegocio.mockImplementationOnce(() => new Promise(() => {}));
    rerender(props(pessoaB, true));
    expect(result.current.estadoDosNumeros).toBe("carregando");
    expect(result.current.assuntos.map((a) => a.rotulo)).toEqual(["Vendas", "Caixa", "Estoque", "Contas", "Como usar"]);
  });
});
