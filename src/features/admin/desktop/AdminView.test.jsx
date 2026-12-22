// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

// Rodada 233: aqui só interessa o que a aba da nota devolve para a Área Admin.
// O quadro inteiro tem o teste dele (PrecosDaNota.test.jsx).
const { fichasDaNota } = vi.hoisted(() => ({ fichasDaNota: { current: [] } }));
vi.mock("@/features/estoque/desktop/NotasFiscaisTab", () => ({
  default: ({ onFichasAtualizadas, onAbrirFichas, onAddFornecedor }) => (
    <>
      <button onClick={() => { onFichasAtualizadas(fichasDaNota.current); onAbrirFichas(); }}>nota atualizou o custo</button>
      <button onClick={() => onAddFornecedor({ nome: "Atacadão Norte", cnpj: "" })}>nota cadastrou o fornecedor</button>
    </>
  ),
}));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import AdminView from "./AdminView";

const FORNECEDOR = { id: "f1", nome: "Distribuidora Sul", categoria: "Bebidas", contato: "", telefone: "", email: "", cnpj: "", observacoes: "" };

function config({ erroLeitura = null, erroGravacao = null, fornecedores = [FORNECEDOR] } = {}) {
  mockSupabase.current.setTableHandler("config", ({ method }) => {
    if (method === "select") {
      return erroLeitura
        ? { data: null, error: erroLeitura }
        : { data: [{ key: "fornecedores", value: fornecedores }], error: null };
    }
    if (method === "upsert") return { data: null, error: erroGravacao };
    return undefined;
  });
}

async function abrirFornecedores(user) {
  await user.click(await screen.findByText("Fornecedores"));
  return screen.findByRole("button", { name: /novo fornecedor/i });
}

beforeEach(() => {
  mockSupabase.current.reset();
  setAppMock();
  config();
});

describe("AdminView, carga", () => {
  it("falha de leitura avisa em vez de mostrar tudo zerado em silêncio", async () => {
    config({ erroLeitura: { message: "permission denied" } });
    renderWithProviders(<AdminView />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para carregar os dados do administrativo/i);
  });

  // Rodada 1.4 da revisão (T-04): com a leitura falhando, a lista ficava
  // vazia e salvar gravava a lista vazia por cima do banco.
  it("com a leitura falhando, salvar fica bloqueado e nada é gravado", async () => {
    const user = userEvent.setup();
    const gravacoes = [];
    mockSupabase.current.setTableHandler("config", ({ method }) => {
      if (method === "select") return { data: null, error: { message: "permission denied" } };
      if (method === "upsert") { gravacoes.push(1); return { data: null, error: null }; }
      return undefined;
    });
    renderWithProviders(<AdminView />);
    await abrirFornecedores(user);

    await user.click(screen.getByRole("button", { name: /novo fornecedor/i }));
    await user.type(screen.getByPlaceholderText("Nome do fornecedor"), "Atacadão Norte");
    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    expect(gravacoes).toHaveLength(0);
    // Item 6 da varredura de 2026-12-16: a mensagem aparece dentro da janela,
    // não só no topo da página, que fica atrás do fundo escuro.
    const janela = screen.getByPlaceholderText("Nome do fornecedor").closest(".admin__modal");
    expect(within(janela).getByRole("alert")).toHaveTextContent(/nada foi salvo.*não deu para ler a lista que já está gravada.*tente de novo/i);
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("carga boa não mostra aviso", async () => {
    renderWithProviders(<AdminView />);

    await screen.findByText("Fornecedores");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminView, salvar fornecedor", () => {
  it("gravação recusada avisa, mantém o formulário aberto e não altera a lista", async () => {
    const user = userEvent.setup();
    config({ erroGravacao: { message: "rls" } });
    renderWithProviders(<AdminView />);
    await abrirFornecedores(user);

    await user.click(screen.getByRole("button", { name: /novo fornecedor/i }));
    await user.type(screen.getByPlaceholderText("Nome do fornecedor"), "Atacadão Norte");
    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    // Item 6 da varredura de 2026-12-16: dentro da janela, não atrás dela.
    const janela = screen.getByPlaceholderText("Nome do fornecedor").closest(".admin__modal");
    expect(await within(janela).findByRole("alert")).toHaveTextContent(/não deu para salvar. a alteração não foi gravada/i);
    // O que o usuário digitou continua na tela — fechar o modal aqui jogaria
    // o cadastro fora sem ter gravado nada.
    expect(screen.getByPlaceholderText("Nome do fornecedor")).toHaveValue("Atacadão Norte");
    expect(screen.queryByRole("cell", { name: "Atacadão Norte" })).not.toBeInTheDocument();
  });

  it("gravação boa fecha o formulário e mostra o fornecedor na lista", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminView />);
    await abrirFornecedores(user);

    await user.click(screen.getByRole("button", { name: /novo fornecedor/i }));
    await user.type(screen.getByPlaceholderText("Nome do fornecedor"), "Atacadão Norte");
    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    await waitFor(() => expect(screen.queryByPlaceholderText("Nome do fornecedor")).not.toBeInTheDocument());
    expect(screen.getByText("Atacadão Norte")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminView, excluir fornecedor", () => {
  async function abrirConfirmacao(user) {
    await abrirFornecedores(user);
    const linha = screen.getByRole("cell", { name: "Distribuidora Sul" }).closest("tr");
    // A última ação da linha é a lixeira (a primeira é "Editar").
    await user.click(within(linha).getAllByRole("button").at(-1));
    return screen.findByText(/será removido permanentemente/i);
  }

  it("exclusão recusada avisa e o fornecedor continua na lista", async () => {
    const user = userEvent.setup();
    config({ erroGravacao: { message: "rls" } });
    renderWithProviders(<AdminView />);
    await abrirConfirmacao(user);

    await user.click(screen.getByRole("button", { name: /excluir/i }));

    // Item 6 da varredura de 2026-12-16: dentro da confirmação, não atrás dela.
    const confirmacao = screen.getByText(/será removido permanentemente/i).closest(".admin__delete-modal");
    expect(await within(confirmacao).findByRole("alert")).toHaveTextContent(/não deu para excluir/i);
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();
    // A confirmação continua aberta: fechá-la aqui daria a entender que a
    // exclusão foi feita, quando o banco recusou.
    expect(screen.getByText(/será removido permanentemente/i)).toBeInTheDocument();
  });

  it("exclusão aceita tira o fornecedor da lista", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminView />);
    await abrirConfirmacao(user);

    await user.click(screen.getByRole("button", { name: /excluir/i }));

    await waitFor(() => expect(screen.queryByRole("cell", { name: "Distribuidora Sul" })).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminView, registrar compra", () => {
  it("compra aberta às 21h30 nasce com a data de hoje, não a de amanhã", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminView />);

    await user.click(await screen.findByText("Compras"));
    const abrir = await screen.findByRole("button", { name: /registrar compra/i });

    // O relógio falso cobre só o clique (síncrono): com timers falsos ligados
    // durante as esperas do userEvent, os awaits nunca resolveriam.
    // 2026-07-16T00:30:00Z = 15/07 às 21h30 em São Paulo.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-07-16T00:30:00.000Z"));
      fireEvent.click(abrir);
    } finally {
      vi.useRealTimers();
    }

    // O campo "Data" não tem <label for>, então localizamos pelo tipo — o
    // modal de compra é o único lugar da tela com input de data.
    expect(document.querySelector('input[type="date"]')).toHaveValue("2026-07-15");
  });
});

describe("AdminView, custo atualizado pela nota do fornecedor", () => {
  it("a Ficha Técnica abre com o custo novo, e não com o que estava carregado", async () => {
    const user = userEvent.setup();
    const ficha = (custoUnit) => ({ id: "f1", produtoId: null, nome: "Pizza", rendimento: "1", ingredientes: [{ produtoId: 1, nome: "Queijo", qtd: "1", unidade: "kg", custoUnit }] });
    mockSupabase.current.setTableHandler("config", ({ method }) => (method === "select"
      ? { data: [{ key: "fichas_tecnicas", value: [ficha("40")] }], error: null } : undefined));
    fichasDaNota.current = [ficha("42")];
    renderWithProviders(<AdminView />);

    await user.click(await screen.findByText("Notas de Entrada"));
    await user.click(screen.getByRole("button", { name: "nota atualizou o custo" }));
    expect(await screen.findByText("Custo/porção")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 42,00").length).toBeGreaterThan(0);
    expect(screen.queryByText("R$ 40,00")).not.toBeInTheDocument();
  });
});

// Rodada 236: o cadastro de dentro da nota passa pelo mesmo caminho das abas.
describe("AdminView, fornecedor cadastrado de dentro da nota", () => {
  it("entra sobre a lista do banco, e tentar de novo depois de a resposta se perder não o cadastra duas vezes", async () => {
    const user = userEvent.setup();
    let gravados = [FORNECEDOR];
    let respostaPerdida = true;
    mockSupabase.current.setTableHandler("config", ({ method, args }) => {
      if (method === "select") return { data: [{ key: "fornecedores", value: gravados }], error: null };
      gravados = args[0].value;
      return { data: null, error: respostaPerdida ? { message: "tempo esgotado" } : null };
    });
    renderWithProviders(<AdminView />);
    await user.click(await screen.findByText("Notas de Entrada"));
    gravados = [FORNECEDOR, { ...FORNECEDOR, id: "f2", nome: "De outro aparelho" }];
    await user.click(screen.getByRole("button", { name: "nota cadastrou o fornecedor" }));
    respostaPerdida = false;
    await user.click(screen.getByRole("button", { name: "nota cadastrou o fornecedor" }));
    expect(gravados.map((f) => f.nome)).toEqual(["Distribuidora Sul", "De outro aparelho", "Atacadão Norte"]);
    // Confirmado, o próximo é outro fornecedor.
    await user.click(screen.getByRole("button", { name: "nota cadastrou o fornecedor" }));
    expect(new Set(gravados.map((f) => f.id)).size).toBe(4);
  });
});
