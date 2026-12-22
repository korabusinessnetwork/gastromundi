// @vitest-environment jsdom
// O gancho da conversa do Jarvas (rodada 217): o que chega do banco depois de
// a pessoa logada mudar é jogado fora (ajuste 1 da revisão); a leitura das
// perguntas restantes que saiu antes do 429 não destrava, e a opção do "Você
// quis dizer" que deixou de ser liberada diz por quê (ajuste 2).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("../dados/painelDoJarvas", () => ({
  lerRetratoDoNegocio: vi.fn(),
  lerPerguntasRestantes: vi.fn(async () => ({ estado: "ausente" })),
  contarUsoDoPainel: vi.fn(async () => {}),
}));
vi.mock("../dados/jarvasAssistente", () => ({ perguntarAoJarvas: vi.fn() }));

import { lerRetratoDoNegocio, lerPerguntasRestantes, contarUsoDoPainel } from "../dados/painelDoJarvas";
import { perguntarAoJarvas } from "../dados/jarvasAssistente";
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
  // Sem resposta do retrato, a não ser que o teste diga outra coisa.
  lerRetratoDoNegocio.mockImplementation(() => new Promise(() => {}));
  lerPerguntasRestantes.mockImplementation(async () => ({ estado: "ausente" }));
});

const PERGUNTA_LIVRE = "Que promoção posso fazer na terça?";
const RECUSA_DO_LIMITE = "O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo.";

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

describe("useConversaDoJarvas, a leitura das perguntas restantes que saiu antes do 429 (ajuste 2)", () => {
  it("não destrava o botão de perguntar; a leitura que começa depois do 429 decide", async () => {
    let soltarLeitura;
    lerPerguntasRestantes.mockImplementationOnce(() => new Promise((r) => { soltarLeitura = r; }));
    perguntarAoJarvas.mockResolvedValueOnce({ error: RECUSA_DO_LIMITE, status: 429 });
    const { result, rerender } = renderHook((p) => useConversaDoJarvas(p), { initialProps: props(pessoaA, true) });

    act(() => { result.current.enviarTexto(PERGUNTA_LIVRE); });
    const confirmacao = result.current.mensagens.find((m) => m.tipo === "confirmacao");
    expect(confirmacao).toBeTruthy();
    await act(async () => { result.current.confirmarIA(confirmacao.uid, confirmacao.pergunta); });
    expect(result.current.travado).toBe(true);

    // A leitura que saiu ao abrir a conversa volta só agora, com o número de
    // antes do 429: não vale para destravar.
    await act(async () => { soltarLeitura({ estado: "ok", liberado: true, limite: 30, usadas: 29, restantes: 1, motivo: null }); });
    expect(result.current.travado).toBe(true);

    // Reabrir a conversa lê de novo, já depois do 429: essa leitura decide.
    lerPerguntasRestantes.mockImplementationOnce(async () => ({ estado: "ok", liberado: true, limite: 30, usadas: 0, restantes: 5, motivo: null }));
    rerender(props(pessoaA, false));
    await act(async () => { rerender(props(pessoaA, true)); });
    expect(result.current.travado).toBe(false);
  });
});

describe("useConversaDoJarvas, a opção do Você quis dizer que deixou de ser liberada (ajuste 2)", () => {
  const FRASE_DE_RELATORIOS = "Essa informação é da tela Relatórios, que o seu usuário não abre. O administrador libera em Configurações, Usuários.";

  /** Escreve o texto com o retrato em voo e devolve a fala do Você quis dizer e quem solta o retrato. */
  function sugestoesAntesDoRetrato(texto) {
    let soltarRetrato;
    lerRetratoDoNegocio.mockImplementationOnce(() => new Promise((r) => { soltarRetrato = r; }));
    const hook = renderHook((p) => useConversaDoJarvas(p), { initialProps: props(pessoaA, true) });
    act(() => { hook.result.current.enviarTexto(texto); });
    const fala = hook.result.current.mensagens.find((m) => m.tipo === "sugestoes");
    return { ...hook, fala, soltarRetrato };
  }

  it("diz que a pessoa não abre aquela tela, sem gastar, e as outras opções continuam", async () => {
    const { result, fala, soltarRetrato } = sugestoesAntesDoRetrato("quanto vendi no caixa hoje");
    expect(fala.sugestoes.map((s) => s.id)).toEqual(["vendas_total", "saldo_caixa"]);
    const opcao = fala.sugestoes[0];

    // O retrato chega dizendo que o banco não deixa esta pessoa ler vendas
    // (Relatórios), mas deixa ler o caixa.
    await act(async () => { soltarRetrato({ estado: "ok", retrato: RETRATO_DE_A }); });
    act(() => { result.current.escolherSugestao(fala.uid, opcao); });

    const depois = result.current.mensagens.find((m) => m.uid === fala.uid);
    expect(depois.resolvida).not.toBe(true);
    expect(depois.sugestoes.map((s) => s.id)).toEqual(["saldo_caixa"]);
    expect(result.current.mensagens.slice(-2)).toMatchObject([
      { papel: "usuario", texto: opcao.rotulo },
      { papel: "jarvas", tipo: "resposta", texto: FRASE_DE_RELATORIOS },
    ]);
    expect(contarUsoDoPainel).not.toHaveBeenCalledWith("menu", "vendas_total");
  });

  it("sem nenhuma opção liberada sobrando, a fala fecha como depois de qualquer escolha, sem um Nenhuma destas sozinho", async () => {
    const { result, fala, soltarRetrato } = sugestoesAntesDoRetrato("quanto vendi hoje");
    expect(fala.sugestoes.map((s) => s.id)).toEqual(["vendas_total"]);

    await act(async () => { soltarRetrato({ estado: "ok", retrato: RETRATO_DE_A }); });
    act(() => { result.current.escolherSugestao(fala.uid, fala.sugestoes[0]); });

    const depois = result.current.mensagens.find((m) => m.uid === fala.uid);
    expect(depois.resolvida).toBe(true);
    expect(result.current.mensagens.at(-1)).toMatchObject({ papel: "jarvas", tipo: "resposta", texto: FRASE_DE_RELATORIOS });
    expect(contarUsoDoPainel).not.toHaveBeenCalledWith("menu", "vendas_total");
  });
});
