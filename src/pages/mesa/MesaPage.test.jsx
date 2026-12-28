// @vitest-environment jsdom
// Rodada 301: a página que o cliente abre pelo QR Code da mesa.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import MesaPage from "./MesaPage";

const CODIGO = "aB3_dE6-gH9jK2mN5pQ8rS";
const COMO_ESTA = Symbol("o banco responde o que o teste já preparou");
const item = (nome, categoria, extra = {}) => ({ nome, categoria, preco: 12, foto_url: null, descricao: null, acabou: false, inclui: [], ...extra });
const LIVRE = { atendendo: true, garcom: null, conta: null };
const pagina = (extra = {}) => ({
  nome: "Cantina da Praça", tema: { accent: "#112233" }, mesa: "5",
  itens: [item("Chope", "Bebidas", { descricao: "Bem gelado", foto_url: "https://fotos.test/chope.jpg" }), item("Suco", "Bebidas", { acabou: true }), item("Executivo", "Pratos", { preco: 39.9, inclui: [{ nome: "Picanha", qtd: 1 }, { nome: "Suco", qtd: 2 }] })],
  situacao: LIVRE, ...extra,
});
// O chamado que a equipe ainda não respondeu: dá para insistir depois de cinco minutos.
const esperando = (hora = "20:14", de_novo_em = 300) => ({ estado: "esperando", hora, de_novo_em });
// A conta da comanda, na lista do caixa: não tem hora para insistir.
const contaNaLista = (hora) => esperando(hora, null);
const responde = (nome, data) => { mock.supabase.setRpcError(nome, null); mock.supabase.setRpcResult(nome, { data, error: null }); };
const chamadas = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && c.args);
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

async function abrir(dados = pagina()) {
  if (dados !== COMO_ESTA) responde("mesa_publica", dados);
  const r = render(<MemoryRouter initialEntries={[`/mesa/${CODIGO}`]}><Routes><Route path="/mesa/:codigo" element={<MesaPage />} /></Routes></MemoryRouter>);
  await passar(0);
  return r;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T23:14:00Z"));
  mock.supabase.reset();
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});
afterEach(() => { vi.useRealTimers(); });

describe("o cardápio da mesa", () => {
  it("abre com a identidade do estabelecimento, a mesa e o cardápio por categoria, mandando só o código", async () => {
    await abrir();
    expect(chamadas("mesa_publica")).toEqual([{ rpc: "mesa_publica", args: [{ p_codigo: CODIGO }] }]);
    expect(screen.getByRole("heading", { name: "Cantina da Praça" })).toBeInTheDocument();
    expect(screen.getByText("Mesa 5")).toBeInTheDocument();
    const bebidas = screen.getByRole("region", { name: "Bebidas" });
    expect(within(bebidas).getByText("Bem gelado")).toBeInTheDocument();
    expect(within(bebidas).getAllByText("R$ 12,00")).toHaveLength(2);
    expect(within(bebidas).getByRole("img", { name: "Chope" })).toHaveAttribute("src", "https://fotos.test/chope.jpg");
    expect(within(screen.getByRole("region", { name: "Pratos" })).getByText("Picanha, 2x Suco")).toBeInTheDocument();
    expect(document.title).toContain("CANTINA DA PRAÇA");
    expect(document.documentElement.style.getPropertyValue("--gm-accent")).toBe("#112233");
  });

  it("não grava a marca no aparelho: o login de outra loja no mesmo endereço não pode vestir a desta", async () => {
    await abrir();
    expect(localStorage.length).toBe(0);
  });

  it("o que acabou aparece marcado, e foto que não carrega some sem deixar buraco", async () => {
    await abrir();
    expect(screen.getByText("Suco").closest("li")).toHaveTextContent("Acabou");
    expect(screen.getByText("Chope").closest("li")).not.toHaveTextContent("Acabou");
    fireEvent.error(screen.getByRole("img", { name: "Chope" }));
    expect(screen.queryByRole("img", { name: "Chope" })).not.toBeInTheDocument();
  });

  it("a busca filtra, diz quando não achou, e limpar volta tudo", async () => {
    await abrir();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "picanha" } });
    expect(screen.getByText("Executivo")).toBeInTheDocument();
    expect(screen.queryByText("Chope")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "sushi" } });
    expect(screen.getByText(/Nada com “sushi” no cardápio/)).toBeInTheDocument();
    await tocar("Ver o cardápio inteiro");
    expect(screen.getByText("Chope")).toBeInTheDocument();
  });

  // Se a página muda de tamanho no instante em que o campo perde o foco, o botão sai de
  // debaixo do dedo no meio do toque, e o clique se perde calado.
  it("com a busca em foco a página se aperta, e só volta depois do toque que tirou o foco", async () => {
    const { container } = await abrir();
    const apertada = () => container.querySelector(".mesa-publica").classList.contains("mesa-publica--buscando");
    const busca = screen.getByRole("searchbox");
    expect(apertada()).toBe(false);
    fireEvent.focus(busca);
    expect(apertada()).toBe(true);
    fireEvent.blur(busca);
    await passar(299);
    expect(apertada()).toBe(true);
    await passar(1);
    expect(apertada()).toBe(false);
    // Quem volta à busca antes disso continua nela.
    fireEvent.focus(busca);
    fireEvent.blur(busca);
    await passar(200);
    fireEvent.focus(busca);
    await passar(1000);
    expect(apertada()).toBe(true);
  });

  it("e se o cardápio esvaziar com a pessoa na busca, a página não fica apertada", async () => {
    const { container } = await abrir();
    fireEvent.focus(screen.getByRole("searchbox"));
    expect(container.querySelector(".mesa-publica")).toHaveClass("mesa-publica--buscando");
    responde("mesa_publica", pagina({ itens: [] }));
    await passar(5 * 60_000);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await passar(300);
    expect(container.querySelector(".mesa-publica")).not.toHaveClass("mesa-publica--buscando");
  });

  // Com a página ainda apertada, o destino da rolagem é calculado com os produtos baixos:
  // eles crescem logo depois, e o cliente para no meio de outra categoria.
  it("a categoria tocada com a busca em foco rola com a página já no tamanho normal", async () => {
    const { container } = await abrir();
    const busca = screen.getByRole("searchbox");
    const apertadaNaRolagem = [];
    const deAntes = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = () => {
      apertadaNaRolagem.push(container.querySelector(".mesa-publica").classList.contains("mesa-publica--buscando"));
    };
    try {
      fireEvent.focus(busca);
      fireEvent.blur(busca);
      expect(container.querySelector(".mesa-publica")).toHaveClass("mesa-publica--buscando");
      fireEvent.click(within(screen.getByRole("navigation", { name: "Categorias" })).getAllByRole("button")[1]);
    } finally {
      Element.prototype.scrollIntoView = deAntes;
    }
    expect(apertadaNaRolagem).toEqual([false]);
  });

  it("cardápio vazio não é tela vazia, e os botões continuam", async () => {
    await abrir(pagina({ itens: [] }));
    expect(screen.getByText("O cardápio ainda está sendo preparado. Peça ao garçom.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chamar o garçom" })).toBeEnabled();
  });
});

describe("quando não abre", () => {
  it("QR Code antigo, ou de mesa que não existe mais: frase humana, sem botão nenhum que falhe", async () => {
    await abrir(null);
    expect(screen.getByRole("heading", { name: "Este QR Code não vale mais" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sem internet diz isso, e tentar de novo abre", async () => {
    mock.supabase.setRpcError("mesa_publica", { message: "Failed to fetch" });
    await abrir(COMO_ESTA);
    expect(screen.getByRole("heading", { name: "Sem internet" })).toBeInTheDocument();
    responde("mesa_publica", pagina());
    await tocar("Tentar de novo");
    expect(screen.getByText("Mesa 5")).toBeInTheDocument();
  });

  it("a internet que volta abre sozinha", async () => {
    mock.supabase.setRpcError("mesa_publica", { message: "Failed to fetch" });
    await abrir(COMO_ESTA);
    responde("mesa_publica", pagina());
    await act(async () => { globalThis.dispatchEvent(new Event("online")); });
    expect(screen.getByText("Mesa 5")).toBeInTheDocument();
  });

  it("falha do servidor não é culpa da internet de quem está na mesa", async () => {
    mock.supabase.setRpcError("mesa_publica", { code: "57014", message: "canceling statement" });
    await abrir(COMO_ESTA);
    expect(screen.getByRole("heading", { name: "Não conseguimos abrir o cardápio" })).toBeInTheDocument();
  });

  it("o código trocado com a página aberta: a tela diz, em vez de fingir que avisa", async () => {
    await abrir();
    responde("mesa_chamar", null);
    await tocar("Chamar o garçom");
    expect(screen.getByRole("heading", { name: "Este QR Code não vale mais" })).toBeInTheDocument();
  });
});

describe("chamar o garçom", () => {
  it("um toque avisa, a tela diz a hora e o que esperar, e o botão não deixa repetir", async () => {
    await abrir();
    responde("mesa_chamar", { resultado: "avisado", situacao: { ...LIVRE, garcom: esperando() } });
    await tocar("Chamar o garçom");
    expect(chamadas("mesa_chamar")).toEqual([{ rpc: "mesa_chamar", args: [{ p_codigo: CODIGO, p_motivo: "garcom" }] }]);
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
    expect(screen.getByRole("status")).toHaveTextContent("Já vamos até a sua mesa. Não precisa chamar de novo.");
    expect(screen.getByRole("button", { name: "Garçom avisado" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeEnabled();
  });

  it("dois toques seguidos mandam um chamado só", async () => {
    await abrir();
    responde("mesa_chamar", { resultado: "avisado", situacao: { ...LIVRE, garcom: esperando() } });
    const botao = screen.getByRole("button", { name: "Chamar o garçom" });
    await act(async () => { fireEvent.click(botao); fireEvent.click(botao); });
    expect(chamadas("mesa_chamar")).toHaveLength(1);
  });

  it("quando alguém atende, a tela mostra sozinha, e o botão volta depois do intervalo", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, garcom: esperando() } }));
    responde("mesa_situacao", { ...LIVRE, garcom: { estado: "atendido", hora: "20:16", de_novo_em: 90 } });
    await passar(15_000);
    expect(screen.getByRole("status")).toHaveTextContent("Seu chamado foi visto às 20:16");
    expect(screen.getByRole("button", { name: "Chamar de novo" })).toBeDisabled();
    responde("mesa_situacao", { ...LIVRE, garcom: { estado: "atendido", hora: "20:16", de_novo_em: 0 } });
    await passar(91_000);
    expect(screen.getByRole("button", { name: "Chamar de novo" })).toBeEnabled();
  });

  it("o garçom veio sem tocar em Já vou: em cinco minutos o botão se solta sozinho, e o pedido novo sai", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, garcom: esperando() } }));
    // Nenhuma consulta chega: quem solta o botão é a página.
    for (const nome of ["mesa_situacao", "mesa_publica"]) mock.supabase.setRpcError(nome, { message: "Failed to fetch" });
    await passar(299_000);
    expect(screen.getByRole("button", { name: "Garçom avisado" })).toBeDisabled();
    await passar(1_000);
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
    expect(screen.getByRole("status")).toHaveTextContent("Se ninguém veio ainda, toque em Chamar de novo.");
    expect(screen.queryByText(/Não precisa chamar de novo/)).not.toBeInTheDocument();
    responde("mesa_chamar", { resultado: "avisado", situacao: { ...LIVRE, garcom: esperando("20:19") } });
    await tocar("Chamar de novo");
    expect(chamadas("mesa_chamar")).toEqual([{ rpc: "mesa_chamar", args: [{ p_codigo: CODIGO, p_motivo: "garcom" }] }]);
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:19");
    expect(screen.getByRole("button", { name: "Garçom avisado" })).toBeDisabled();
  });

  it("quem senta depois do cliente anterior não encontra o botão travado pelo chamado dele", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, garcom: esperando("19:02", 0) } }));
    expect(screen.getByRole("button", { name: "Chamar de novo" })).toBeEnabled();
  });

  it("os dois botões esperando: cada um se solta na sua hora, mesmo sem consulta", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, garcom: { estado: "atendido", hora: "20:13", de_novo_em: 60 }, conta: esperando("20:10", 120) } }));
    mock.supabase.setRpcError("mesa_situacao", { message: "Failed to fetch" });
    await passar(60_000);
    expect(screen.getByRole("button", { name: "Chamar de novo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Conta pedida" })).toBeDisabled();
    await passar(60_000);
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Se ninguém veio ainda, toque em Pedir a conta.");
  });

  it("sem internet não diz que avisou, e confere depois se o aviso chegou", async () => {
    await abrir();
    mock.supabase.setRpcError("mesa_chamar", { message: "Failed to fetch" });
    responde("mesa_situacao", LIVRE);
    await tocar("Chamar o garçom");
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet, o aviso não chegou.");
    expect(screen.getByRole("button", { name: "Chamar o garçom" })).toBeEnabled();
    // A resposta se perdeu, mas o banco tinha recebido: a consulta seguinte acerta a tela.
    responde("mesa_situacao", { ...LIVRE, garcom: esperando() });
    await passar(60_000);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
  });

  it("muitos chamados do mesmo lugar: a frase manda acenar", async () => {
    await abrir();
    responde("mesa_chamar", { resultado: "muitos", situacao: LIVRE });
    await tocar("Chamar o garçom");
    expect(screen.getByRole("alert")).toHaveTextContent("Acene para o garçom, por favor.");
  });

  it("com o atendimento fechado o cardápio abre, e os botões ficam travados com o motivo à vista", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, atendendo: false } }));
    expect(screen.getByText("Chope")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("O atendimento está fechado agora.");
    expect(screen.getByRole("button", { name: "Chamar o garçom" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeDisabled();
  });
});

describe("o caixa fechou com a página aberta", () => {
  it("o toque diz uma vez só que o atendimento está fechado, e trava os dois botões", async () => {
    await abrir();
    responde("mesa_chamar", { resultado: "fechado", situacao: { ...LIVRE, atendendo: false } });
    await tocar("Chamar o garçom");
    expect(screen.getAllByText("O atendimento está fechado agora.")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("O atendimento está fechado agora.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chamar o garçom" })).toBeDisabled();
  });
});

describe("pedir a conta", () => {
  it("pergunta antes, porque o cliente não tem como desfazer", async () => {
    await abrir();
    await tocar("Pedir a conta");
    expect(chamadas("mesa_chamar")).toEqual([]);
    expect(screen.getByText("Pedir a conta da Mesa 5?")).toBeInTheDocument();
    responde("mesa_chamar", { resultado: "avisado", situacao: { ...LIVRE, conta: contaNaLista("21:02") } });
    await tocar("Sim, pedir a conta");
    expect(chamadas("mesa_chamar")).toEqual([{ rpc: "mesa_chamar", args: [{ p_codigo: CODIGO, p_motivo: "conta" }] }]);
    expect(screen.getByRole("status")).toHaveTextContent("A conta foi pedida às 21:02");
    expect(screen.getByRole("button", { name: "Conta pedida" })).toBeDisabled();
    // Se ninguém trouxer, há o que fazer: o outro botão.
    expect(screen.getByRole("status")).toHaveTextContent("Se demorar, chame o garçom.");
    expect(screen.getByRole("button", { name: "Chamar o garçom" })).toBeEnabled();
  });

  it("Ainda não volta aos dois botões sem pedir nada", async () => {
    await abrir();
    await tocar("Pedir a conta");
    await tocar("Ainda não");
    expect(chamadas("mesa_chamar")).toEqual([]);
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeEnabled();
  });

  it("mesa sem pedido: diz o que fazer, e nada fica marcado", async () => {
    await abrir();
    responde("mesa_chamar", { resultado: "sem_pedido", situacao: LIVRE });
    await tocar("Pedir a conta");
    await tocar("Sim, pedir a conta");
    expect(screen.getByRole("alert")).toHaveTextContent("Ainda não há nenhum pedido nesta mesa. Se você já pediu, chame o garçom.");
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeEnabled();
  });

  it("quem abre a página depois vê o que alguém da mesa já pediu", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, garcom: esperando("20:14"), conta: contaNaLista("20:20") } }));
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
    expect(screen.getByRole("status")).toHaveTextContent("A conta foi pedida às 20:20");
  });
});

describe("o cardápio continua se atualizando depois de um toque", () => {
  const NOVO = { itens: [item("Chope", "Bebidas", { acabou: true }), item("Picanha", "Pratos", { preco: 95 })] };
  const chope = () => screen.getByText("Chope").closest("li");
  const voltarParaAAba = () => act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  const chamarOGarcom = async () => {
    responde("mesa_chamar", { resultado: "avisado", situacao: { ...LIVRE, garcom: esperando() } });
    responde("mesa_situacao", { ...LIVRE, garcom: esperando() });
    await tocar("Chamar o garçom");
  };

  // O próximo cardápio pedido só chega quando o teste mandar. As outras funções seguem normais.
  const segurarOCardapio = () => {
    const normal = mock.supabase.rpc.getMockImplementation();
    let chegar;
    mock.supabase.rpc.mockImplementation((nome, ...resto) => {
      if (nome !== "mesa_publica") return normal(nome, ...resto);
      mock.supabase.rpc.mockImplementation(normal);
      return new Promise((r) => { chegar = r; });
    });
    return (dados) => act(async () => { chegar({ data: dados, error: null }); });
  };

  it("chamou o garçom e voltou para a aba: o que acabou e o preço novo aparecem, e o aviso continua", async () => {
    await abrir();
    await chamarOGarcom();
    responde("mesa_publica", pagina({ ...NOVO, situacao: { ...LIVRE, garcom: esperando() } }));
    await voltarParaAAba();
    expect(chope()).toHaveTextContent("Acabou");
    expect(screen.getByText("Picanha").closest("li")).toHaveTextContent("R$ 95,00");
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
  });

  it("o cardápio pedido antes do toque e que chega depois dele entra, sem apagar que o garçom foi avisado", async () => {
    await abrir();
    responde("mesa_situacao", LIVRE);
    const chegaOCardapio = segurarOCardapio();
    await passar(5 * 60_000);
    await chamarOGarcom();
    await chegaOCardapio(pagina({ ...NOVO, situacao: LIVRE }));
    expect(chope()).toHaveTextContent("Acabou");
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
    expect(screen.getByRole("button", { name: "Garçom avisado" })).toBeDisabled();
  });

  it("o código trocado no meio: o cardápio que tinha saído antes não traz a página de volta", async () => {
    await abrir();
    responde("mesa_situacao", LIVRE);
    const chegaOCardapio = segurarOCardapio();
    await passar(5 * 60_000);
    responde("mesa_chamar", null);
    await tocar("Chamar o garçom");
    await chegaOCardapio(pagina());
    expect(screen.getByRole("heading", { name: "Este QR Code não vale mais" })).toBeInTheDocument();
  });
});

describe("a consulta de tempos em tempos", () => {
  it("é espaçada, mais curta só com alguém esperando, e para com a tela escondida", async () => {
    responde("mesa_situacao", LIVRE);
    await abrir();
    await passar(59_000);
    expect(chamadas("mesa_situacao")).toHaveLength(0);
    await passar(1_000);
    expect(chamadas("mesa_situacao")).toHaveLength(1);
    responde("mesa_situacao", { ...LIVRE, garcom: esperando() });
    await passar(60_000);
    const antes = chamadas("mesa_situacao").length;
    await passar(30_000);
    expect(chamadas("mesa_situacao")).toHaveLength(antes + 2);
    const visivel = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await passar(5 * 60_000);
    expect(chamadas("mesa_situacao")).toHaveLength(antes + 2);
    visivel.mockRestore();
  });

  it("não abre canal ao vivo nem lê tabela nenhuma", async () => {
    await abrir();
    expect(mock.supabase.channel).not.toHaveBeenCalled();
    expect(mock.supabase.from).not.toHaveBeenCalled();
  });

  it("a consulta que falha não apaga o que já estava na tela", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, garcom: esperando() } }));
    mock.supabase.setRpcError("mesa_situacao", { message: "Failed to fetch" });
    await passar(15_000);
    expect(screen.getByRole("status")).toHaveTextContent("O garçom foi avisado às 20:14");
  });
});
