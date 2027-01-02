// @vitest-environment jsdom
//
// Rodada 232: "Pedir de novo" na vitrine inteira, do toque em Meus pedidos até
// o que chega ao servidor. As regras e o carrinho são os de verdade; só as idas
// ao servidor viram dublê.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const SLUG = "resto";

const { mockCarregarCardapio, mockCalcularTaxa, mockViaCep, mockGeocodificar, mockEnviarPedido, mockMeusPedidos } =
  vi.hoisted(() => ({
    mockCarregarCardapio: vi.fn(),
    mockCalcularTaxa: vi.fn(),
    mockViaCep: vi.fn(),
    mockGeocodificar: vi.fn(),
    mockEnviarPedido: vi.fn(),
    mockMeusPedidos: vi.fn(),
  }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

vi.mock("@/features/delivery/delivery", async () => {
  const real = await vi.importActual("@/features/delivery/delivery");
  return {
    ...real,
    carregarCardapio: mockCarregarCardapio,
    calcularTaxaEntrega: mockCalcularTaxa,
    buscarEnderecoViaCep: mockViaCep,
    localizarEndereco: mockGeocodificar,
    enviarPedido: mockEnviarPedido,
    meusPedidos: mockMeusPedidos,
  };
});

vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBrandingPorSlug: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

vi.mock("@/lib/tenantSlug", () => ({
  slugDoSubdominio: () => SLUG,
  resolverSlugTenant: () => SLUG,
  slugDaVitrine: () => ({ slug: SLUG, origem: "subdominio" }),
}));

import CardapioPage from "./CardapioPage";

const ADICIONAIS = {
  id: "g-extra", nome: "Adicionais", min: 0, max: 0, subgrupos: [],
  itens: [{ id: "bacon", nome: "Bacon", preco: 5 }],
};
const BORDA = {
  id: "g-borda", nome: "Borda", min: 1, max: 1, subgrupos: [],
  itens: [{ id: "catupiry", nome: "Catupiry", preco: 8 }, { id: "sem", nome: "Sem borda", preco: 0 }],
};
const LANCHE = { produto_id: 7, nome: "X-Burguer", preco: 30, categoria: "Lanches", grupos: [ADICIONAIS] };
const PIZZA = { produto_id: 8, nome: "Pizza Grande", preco: 50, categoria: "Pizzas", grupos: [BORDA] };
const REFRI = { produto_id: 9, nome: "Refrigerante", preco: 8, categoria: "Bebidas", grupos: [] };

const CARDAPIO = { aberto: true, pedido_minimo: 0, tempo_preparo_min: 40, produtos: [LANCHE, PIZZA, REFRI], combos: [] };

const itemLanche = {
  nome: "X-Burguer", qtd: 2, produto_id: 7, combo_id: null,
  complementos: [{ id: "bacon", qtd: 2 }], escolhas: "2x Bacon", obs: "sem cebola",
};
const itemBolo = { nome: "Bolo do dia", qtd: 1, produto_id: 99, combo_id: null, complementos: [], escolhas: null, obs: null };
const itemPizza = { nome: "Pizza Grande", qtd: 1, produto_id: 8, combo_id: null, complementos: [], escolhas: null, obs: "bem assada" };

const pedidoCom = (...itens) => ({
  numero: "261201-004", status: "entregue", total: 60, taxa_entrega: 5, tipo_entrega: "entrega",
  endereco: "Rua X, 10", created_at: "2026-12-01T22:00:00Z", itens,
});

const NA_SACOLA = {
  _linha: "linha-1", produto_id: 9, combo_id: null, nome: "Refrigerante", preco: 8, qtd: 1, complementosEscolhidos: [], obs: "",
};
const chaveSacola = `kora.delivery.sacola.${SLUG}`;
const sacolaGuardada = () => JSON.parse(sessionStorage.getItem(chaveSacola));

const abrirMeusPedidos = (...itens) => abrirCom([pedidoCom(...itens)]);

async function abrirCom(pedidos) {
  mockMeusPedidos.mockResolvedValue({ data: pedidos, error: null });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await act(async () => {
    render(<CardapioPage />);
  });
  await user.click(screen.getByRole("button", { name: "Meus pedidos" }));
  return user;
}
const pedirDeNovo = () => screen.getByRole("button", { name: /Pedir de novo/ });
// Rodada 292: o toque lê o cardápio antes de montar a sacola, e a sacola chega
// depois do clique. Dentro do act, a leitura e o que ela muda na tela (e na
// sacola guardada) terminam antes de o teste olhar.
const tocar = (user, botao) => act(async () => { await user.click(botao); });
const atualizarCardapio = async (cardapio) => {
  mockCarregarCardapio.mockResolvedValue({ data: cardapio, error: null });
  await act(async () => { vi.advanceTimersByTime(2 * 60 * 1000); });
  await act(async () => {});
};
const sacola = () => screen.getByText("Sua sacola").closest(".modal-painel");

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO, error: null });
  mockViaCep.mockResolvedValue({ data: null, error: null });
  mockGeocodificar.mockResolvedValue({ data: null, error: null });
  mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 7.5 }, error: null });
  mockEnviarPedido.mockResolvedValue({ data: { ok: true, numero: "261222-001" }, error: null });
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  localStorage.clear();
});

describe("Pedir de novo, um toque", () => {
  it("abre a sacola pronta, com escolhas, observação e o preço de hoje", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());

    const painel = within(sacola());
    expect(painel.getByText("X-Burguer")).toBeInTheDocument();
    expect(painel.getByText("2x Bacon")).toBeInTheDocument();
    expect(painel.getByText("Obs.: sem cebola")).toBeInTheDocument();
    // (30 + 2 x 5) x 2, e não o total antigo do pedido.
    expect(painel.getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 80,00");
    expect(painel.getByText(/Pedido refeito com os preços de hoje/)).toBeInTheDocument();
  });

  it("o que vai ao servidor é o mesmo pedido, e o aviso não sobra para o próximo", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());
    await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
    await user.type(screen.getByLabelText("Seu nome"), "Ana");
    await user.type(screen.getByLabelText("Telefone"), "11912345678");
    await user.type(screen.getByLabelText("Rua"), "Rua X");
    await user.type(screen.getByLabelText("Número"), "10");
    await user.type(screen.getByLabelText(/^CEP/), "90000000");
    await act(async () => { vi.advanceTimersByTime(1500); });
    await act(async () => {});
    await user.click(screen.getByRole("button", { name: "Ir para o pagamento" }));
    await user.click(screen.getByText("Pix na entrega"));
    await act(async () => { screen.getByRole("button", { name: /Confirmar pedido/ }).click(); });

    expect(mockEnviarPedido.mock.calls[0][1].itens).toEqual([
      { produto_id: 7, combo_id: null, qtd: 2, complementos: [{ id: "bacon", qtd: 2 }], obs: "sem cebola" },
    ]);
    expect(sacolaGuardada()).toEqual([]);

    // Compra nova, sem Pedir de novo: a sacola não fala mais do pedido antigo.
    await user.click(screen.getByRole("button", { name: "Voltar ao cardápio" }));
    await user.click(screen.getByText("Refrigerante"));
    await user.click(document.querySelector(".modal-rodape .btn--primario"));
    await user.click(screen.getByRole("button", { name: "Ver a sacola" }));
    expect(screen.queryByText(/Pedido refeito/)).toBeNull();
  });
});

describe("Pedir de novo, sacola que já tem itens", () => {
  beforeEach(() => sessionStorage.setItem(chaveSacola, JSON.stringify([NA_SACOLA])));

  it("nada muda até a pessoa responder, e juntar mantém o que estava lá", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["Refrigerante"]);

    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["Refrigerante", "X-Burguer"]);
    expect(within(sacola()).getByText("Refrigerante")).toBeInTheDocument();
  });

  it("trocar deixa só o pedido antigo", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());
    await tocar(user, screen.getByRole("button", { name: "Trocar por este pedido" }));
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["X-Burguer"]);
  });

  it("o pedido inteiro sai do cardápio com a pergunta aberta: trocar não esvazia a sacola", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());
    await atualizarCardapio({ ...CARDAPIO, produtos: [PIZZA, REFRI] });

    await tocar(user, screen.getByRole("button", { name: "Trocar por este pedido" }));
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["Refrigerante"]);
    expect(screen.getByText("Nada deste pedido está disponível hoje.")).toBeInTheDocument();
  });
});

describe("Pedir de novo, o que já esperava conferência", () => {
  // Dois pedidos: no primeiro, só a pizza, que fica esperando a borda.
  const DOIS = [{ ...pedidoCom(itemPizza), numero: "P-1" }, { ...pedidoCom(itemLanche), numero: "P-2" }];
  const tocarNo = async (user, numero) => {
    await tocar(user, screen.getByRole("button", { name: `Pedir de novo, pedido ${numero}` }));
  };
  const voltarAosPedidos = async (user) => {
    await user.click(within(sacola()).getByRole("button", { name: "Fechar" }));
    await user.click(screen.getByRole("button", { name: "Meus pedidos" }));
  };
  const esperando = () => screen.queryAllByRole("button", { name: "Conferir Pizza Grande" });

  it("com a sacola vazia, pedir outro pedido não descarta calado o que esperava", async () => {
    const user = await abrirCom(DOIS);
    await tocarNo(user, "P-1");
    expect(esperando()).toHaveLength(1);
    expect(sacolaGuardada()).toEqual([]);

    await voltarAosPedidos(user);
    await tocarNo(user, "P-2");
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["X-Burguer"]);
    expect(esperando()).toHaveLength(1);
  });

  it("tocar de novo no mesmo pedido traz o item de volta uma vez só", async () => {
    const user = await abrirCom(DOIS);
    await tocarNo(user, "P-1");
    await voltarAosPedidos(user);
    await tocarNo(user, "P-1");
    expect(esperando()).toHaveLength(1);
  });

  it("trocar tira também o que esperava, porque a pessoa escolheu ficar só com este pedido", async () => {
    sessionStorage.setItem(chaveSacola, JSON.stringify([NA_SACOLA]));
    const user = await abrirCom(DOIS);
    await tocarNo(user, "P-1");
    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));
    expect(esperando()).toHaveLength(1);

    await voltarAosPedidos(user);
    await tocarNo(user, "P-2");
    await tocar(user, screen.getByRole("button", { name: "Trocar por este pedido" }));
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["X-Burguer"]);
    expect(esperando()).toHaveLength(0);
  });
});

describe("Não é você? Limpar deste aparelho", () => {
  it("leva junto a sacola refeita e os dados de entrega digitados, sem precisar recarregar", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());
    await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
    await user.type(screen.getByLabelText("Seu nome"), "Ana");
    await user.type(screen.getByLabelText("Telefone"), "11912345678");
    await user.type(screen.getByLabelText("Rua"), "Rua das Flores");
    await user.type(screen.getByLabelText("Número"), "10");
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    await user.click(within(sacola()).getByRole("button", { name: "Fechar" }));

    // O dublê responde por aparelho, como o servidor.
    const desteAparelho = localStorage.getItem(`kora.delivery.dispositivo:${SLUG}`);
    mockMeusPedidos.mockImplementation((_slug, id) =>
      Promise.resolve({ data: id === desteAparelho ? [pedidoCom(itemLanche)] : [], error: null })
    );
    await user.click(screen.getByRole("button", { name: "Meus pedidos" }));
    // O botão leva a sacola junto, então a tela avisa antes do toque.
    expect(screen.getByText(/Limpar tira daqui os pedidos, o endereço e o que estiver na sacola/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Limpar deste aparelho/ }));

    expect(sacolaGuardada()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Ver a sacola" })).toBeNull();
    const guardado = JSON.stringify([{ ...sessionStorage }, { ...localStorage }]);
    expect(guardado).not.toMatch(/Ana|91234|Flores|sem cebola|X-Burguer/);

    // Quem pega o celular em seguida começa do zero.
    await user.click(screen.getByText("Refrigerante"));
    await user.click(document.querySelector(".modal-rodape .btn--primario"));
    await user.click(screen.getByRole("button", { name: "Ver a sacola" }));
    await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
    for (const campo of ["Seu nome", "Telefone", "Rua", "Número"]) {
      expect(screen.getByLabelText(campo)).toHaveValue("");
    }
  });
});

describe("Pedir de novo, cardápio que mudou", () => {
  it("combo do dia trocado pelo dono: entra pronto e diz o que vem nele hoje", async () => {
    mockCarregarCardapio.mockResolvedValue({
      data: {
        ...CARDAPIO,
        combos: [{ combo_id: "combo-1", nome: "Combo do dia", preco: 30, grupos: [], inclui: [{ nome: "Peixe frito", qtd: 1 }, { nome: "Suco", qtd: 1 }] }],
      },
      error: null,
    });
    const user = await abrirMeusPedidos({
      nome: "Combo do dia", qtd: 1, produto_id: null, combo_id: "combo-1", complementos: [], escolhas: null, obs: null,
    });
    await tocar(user, pedirDeNovo());
    expect(within(sacola()).getByText("Vem no combo: Peixe frito, Suco")).toBeInTheDocument();
  });

  it("produto refeito mostra a descrição de hoje; o que foi adicionado pelo cardápio, não", async () => {
    const descrito = { ...LANCHE, descricao: "Pão, carne e queijo", grupos: [] };
    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, produtos: [descrito] }, error: null });
    const user = await abrirMeusPedidos({ ...itemLanche, complementos: [], escolhas: null });
    await tocar(user, pedirDeNovo());
    expect(within(sacola()).getAllByText("Pão, carne e queijo")).toHaveLength(1);

    await user.click(within(sacola()).getByRole("button", { name: "Fechar" }));
    await user.click(screen.getByText("X-Burguer"));
    await user.click(document.querySelector(".modal-rodape .btn--primario"));
    await user.click(screen.getByRole("button", { name: "Ver a sacola" }));
    expect(within(sacola()).getAllByText("X-Burguer")).toHaveLength(2);
    expect(within(sacola()).getAllByText("Pão, carne e queijo")).toHaveLength(1);
  });

  it("combo salvo de novo pelo dono (outro id, mesma bebida): entra pronto, com o preço de hoje", async () => {
    const bebida = {
      id: "g-bebida-nova", nome: "Bebida", min: 1, max: 1, regra: "soma", subgrupos: [],
      itens: [{ id: "coca-nova", nome: "Coca", preco: 2 }, { id: "guarana-novo", nome: "Guaraná", preco: 0 }],
    };
    mockCarregarCardapio.mockResolvedValue({
      data: { ...CARDAPIO, combos: [{ combo_id: "combo-1", nome: "Combo da casa", preco: 40, inclui: [], grupos: [bebida] }] },
      error: null,
    });
    const user = await abrirMeusPedidos({
      nome: "Combo da casa", qtd: 1, produto_id: null, combo_id: "combo-1",
      complementos: [{ id: "coca-velha", qtd: 1 }], escolhas: "Bebida: Coca", obs: null,
    });
    await tocar(user, pedirDeNovo());

    const painel = within(sacola());
    expect(painel.queryByText(/não está mais disponível/)).toBeNull();
    expect(painel.queryByText(/Falta conferir/)).toBeNull();
    expect(painel.getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 42,00");
    expect(sacolaGuardada()[0].complementosEscolhidos).toMatchObject([{ id: "coca-nova", grupoId: "g-bebida-nova" }]);
  });

  it("o que saiu é avisado pelo nome e o resto segue para a entrega", async () => {
    const user = await abrirMeusPedidos(itemBolo, itemLanche);
    await tocar(user, pedirDeNovo());
    expect(within(sacola()).getByText(/ficou de fora/)).toHaveTextContent("Bolo do dia");
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["X-Burguer"]);
    expect(screen.getByRole("button", { name: /Ir para a entrega/ })).toBeEnabled();
  });

  it("obrigatório novo: o aviso leva ao produto, e completar põe o item na sacola", async () => {
    const user = await abrirMeusPedidos(itemPizza, itemLanche);
    await tocar(user, pedirDeNovo());

    // O lanche entrou, a pizza espera.
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["X-Burguer"]);
    expect(within(sacola()).getByText("Falta escolher: Borda.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Conferir Pizza Grande" }));
    expect(screen.queryByText("Sua sacola")).toBeNull();
    expect(screen.getByLabelText("Alguma observação?")).toHaveValue("bem assada");

    await user.click(screen.getByRole("button", { name: "Catupiry" }));
    await user.click(document.querySelector(".modal-rodape .btn--primario"));

    // De volta à sacola, completa e sem pendência.
    expect(sacola()).toBeInTheDocument();
    expect(screen.queryByText("Falta escolher: Borda.")).toBeNull();
    expect(sacolaGuardada()).toHaveLength(2);
    expect(sacolaGuardada()[1]).toMatchObject({
      nome: "Pizza Grande", obs: "bem assada",
      complementosEscolhidos: [{ id: "catupiry", preco: 8, grupoId: "g-borda" }],
    });
  });

  it("fechar o produto sem completar volta à sacola com a pendência no lugar", async () => {
    const user = await abrirMeusPedidos(itemPizza, itemLanche);
    await tocar(user, pedirDeNovo());
    await user.click(screen.getByRole("button", { name: "Conferir Pizza Grande" }));
    await user.click(screen.getByRole("button", { name: "Fechar" }));
    expect(within(sacola()).getByText("Falta escolher: Borda.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deixar Pizza Grande de fora" }));
    expect(screen.queryByText("Falta escolher: Borda.")).toBeNull();
  });

  it("nada mais existe: diz isso, não mexe na sacola e leva ao cardápio", async () => {
    sessionStorage.setItem(chaveSacola, JSON.stringify([NA_SACOLA]));
    const user = await abrirMeusPedidos(itemBolo);
    await tocar(user, pedirDeNovo());

    expect(screen.getByText("Nada deste pedido está disponível hoje.")).toBeInTheDocument();
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["Refrigerante"]);
    await user.click(screen.getByRole("button", { name: "Ver o cardápio" }));
    expect(screen.queryByText("Nada deste pedido está disponível hoje.")).toBeNull();
    expect(screen.getByText("X-Burguer")).toBeInTheDocument();
  });

  it("o item que saiu do cardápio enquanto esperava vira aviso, em vez de abrir um produto que não existe", async () => {
    const user = await abrirMeusPedidos(itemPizza, itemLanche);
    await tocar(user, pedirDeNovo());
    await atualizarCardapio({ ...CARDAPIO, produtos: [LANCHE] });

    await user.click(screen.getByRole("button", { name: "Conferir Pizza Grande" }));
    expect(within(sacola()).getByText(/ficou de fora/)).toHaveTextContent("Pizza Grande");
    expect(screen.queryByRole("button", { name: "Conferir Pizza Grande" })).toBeNull();
  });
});

describe("Pedir de novo, quando não dá", () => {
  it("loja fechada: travado com o motivo, e nada entra escondido na sacola", async () => {
    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, aberto: false }, error: null });
    const user = await abrirMeusPedidos(itemLanche);
    expect(pedirDeNovo()).toBeDisabled();
    expect(pedirDeNovo()).toHaveAccessibleDescription(
      "O estabelecimento está fechado agora. Você pode pedir de novo quando ele abrir."
    );
    await tocar(user, pedirDeNovo());
    expect(sacolaGuardada()).toEqual([]);
  });

  it("estabelecimento sem pedidos online: travado com o mesmo recado da recusa do servidor", async () => {
    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, recebe_pedidos: false }, error: null });
    await abrirMeusPedidos(itemLanche);
    expect(pedirDeNovo()).toBeDisabled();
    expect(pedirDeNovo()).toHaveAccessibleDescription(
      "Este estabelecimento não está recebendo pedidos pelo cardápio online agora."
    );
  });

  it("página nova com o servidor antigo: Meus pedidos igual a hoje, sem o botão", async () => {
    await abrirMeusPedidos({ nome: "X-Burguer", qtd: 2 });
    expect(screen.getByText("2× X-Burguer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir de novo/ })).toBeNull();
  });
});

// Rodada 292 (g8 do QA de 24/12/2026): o aviso diz "com os preços de hoje", mas
// a sacola era montada com o cardápio guardado na página, relido só a cada 2
// minutos. O dono subia o preço, o cliente tocava em Pedir de novo logo depois
// e via o preço antigo ao lado do aviso. Agora o toque lê o cardápio antes de
// montar, e sem essa leitura a sacola não muda.
describe("Pedir de novo, os preços de hoje", () => {
  const COM_PRECO_NOVO = { ...CARDAPIO, produtos: [{ ...LANCHE, preco: 33 }, PIZZA, REFRI] };
  const precoMudou = () => mockCarregarCardapio.mockResolvedValue({ data: COM_PRECO_NOVO, error: null });
  const semLeitura = () => mockCarregarCardapio.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } });
  // A leitura presa de um teste não pode sobrar para a abertura do seguinte.
  beforeEach(() => {
    mockCarregarCardapio.mockReset();
    mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO, error: null });
  });

  it("o preço mudou depois que a página abriu: a sacola sai com o preço de agora, sem esperar a releitura", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    const leiturasAntes = mockCarregarCardapio.mock.calls.length;
    precoMudou();
    await tocar(user, pedirDeNovo());

    expect(mockCarregarCardapio.mock.calls.length).toBe(leiturasAntes + 1);
    const painel = within(sacola());
    // (33 + 2 x 5) x 2, e não os R$ 80,00 do cardápio que a página tinha.
    expect(painel.getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 86,00");
    expect(painel.getByText(/Pedido refeito com os preços de hoje/)).toBeInTheDocument();
    expect(painel.queryByText("Preço atualizado pelo estabelecimento")).toBeNull();
    expect(sacolaGuardada()[0].preco).toBe(33);
  });

  it("enquanto lê, o botão diz que está conferindo, não aceita outro toque e a sacola espera", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    let responder;
    mockCarregarCardapio.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    await tocar(user, pedirDeNovo());

    const botao = screen.getByRole("button", { name: "Conferindo os preços de hoje, pedido 261201-004" });
    expect(botao).toHaveTextContent("Conferindo os preços de hoje…");
    // Ajuste da revisão: espera sem desligar, para o foco não cair no body.
    expect(botao).toHaveAttribute("aria-disabled", "true");
    expect(botao).toHaveFocus();
    const leituras = mockCarregarCardapio.mock.calls.length;
    await tocar(user, botao);
    expect(mockCarregarCardapio.mock.calls.length).toBe(leituras);
    expect(screen.queryByText("Sua sacola")).toBeNull();
    expect(sacolaGuardada()).toEqual([]);

    await act(async () => responder({ data: COM_PRECO_NOVO, error: null }));
    expect(within(sacola()).getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 86,00");
  });

  it("sem internet: diz isso, não monta a sacola com o preço velho, e tocar de novo com a conexão de volta monta", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    semLeitura();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      await tocar(user, pedirDeNovo());
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Você está sem internet, e a sacola não mudou. Quando a conexão voltar, toque de novo."
      );
      expect(screen.queryByText("Sua sacola")).toBeNull();
      expect(sacolaGuardada()).toEqual([]);
    } finally {
      online.mockRestore();
    }

    precoMudou();
    await tocar(user, pedirDeNovo());
    expect(within(sacola()).getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 86,00");
  });

  it("erro na leitura com internet: diz isso e a sacola continua como estava", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    semLeitura();
    await tocar(user, pedirDeNovo());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não conseguimos conferir os preços de hoje, e a sacola não mudou. Tente de novo em instantes."
    );
    expect(screen.queryByText("Sua sacola")).toBeNull();
    expect(sacolaGuardada()).toEqual([]);
    expect(pedirDeNovo()).toBeEnabled();
  });

  it("a loja fechou depois que a página abriu: o botão trava com o motivo e nada entra na sacola", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, aberto: false }, error: null });
    await tocar(user, pedirDeNovo());

    expect(sacolaGuardada()).toEqual([]);
    expect(screen.queryByText("Sua sacola")).toBeNull();
    expect(pedirDeNovo()).toBeDisabled();
    expect(pedirDeNovo()).toHaveAccessibleDescription(
      "O estabelecimento está fechado agora. Você pode pedir de novo quando ele abrir."
    );
    // Ajuste da revisão (A-1): o motivo é anunciado e fica com o foco, que o
    // botão travado não pode guardar.
    const motivo = screen.getByRole("alert");
    expect(motivo).toHaveTextContent("O estabelecimento está fechado agora. Você pode pedir de novo quando ele abrir.");
    expect(motivo).toHaveFocus();
  });

  it("sacola com itens: a resposta também lê, e juntar usa o preço de agora", async () => {
    sessionStorage.setItem(chaveSacola, JSON.stringify([NA_SACOLA]));
    const user = await abrirMeusPedidos(itemLanche);
    await tocar(user, pedirDeNovo());
    precoMudou();

    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));
    // 8 do refrigerante + (33 + 2 x 5) x 2.
    expect(within(sacola()).getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 94,00");
    expect(sacolaGuardada().map((i) => [i.nome, i.preco])).toEqual([["Refrigerante", 8], ["X-Burguer", 33]]);
  });

  it("fechar Meus pedidos durante a leitura não abre a sacola depois", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    let responder;
    mockCarregarCardapio.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    await tocar(user, pedirDeNovo());
    await user.click(screen.getByRole("button", { name: "Fechar" }));

    await act(async () => responder({ data: CARDAPIO, error: null }));
    expect(screen.queryByText("Sua sacola")).toBeNull();
    expect(sacolaGuardada()).toEqual([]);
  });

  // Ajuste da revisão: tocar no P-2 durante a leitura do P-1 descartava o P-2
  // sem aviso, e as duas respostas chegando juntas punham os dois na sacola.
  it("um pedido de cada vez: enquanto um confere os preços, o Pedir de novo dos outros espera", async () => {
    const user = await abrirCom([{ ...pedidoCom(itemLanche), numero: "P-1" }, { ...pedidoCom(itemLanche), numero: "P-2" }]);
    let responder;
    mockCarregarCardapio.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    const leituras = mockCarregarCardapio.mock.calls.length;
    await tocar(user, screen.getByRole("button", { name: "Pedir de novo, pedido P-1" }));

    const outro = screen.getByRole("button", { name: "Pedir de novo, pedido P-2" });
    expect(outro).toBeDisabled();
    await tocar(user, outro);
    expect(mockCarregarCardapio.mock.calls.length).toBe(leituras + 1);

    await act(async () => responder({ data: CARDAPIO, error: null }));
    expect(sacolaGuardada().map((i) => i.nome)).toEqual(["X-Burguer"]);
  });

  // Ajuste da revisão: a leitura do toque invalidava a releitura de segundo
  // plano mesmo quando falhava. Com a releitura dizendo que a loja fechou, o
  // botão continuava tocável por até mais 2 minutos.
  it("a leitura do toque falha com uma releitura no ar: a releitura ainda vale, e a loja que fechou trava o botão", async () => {
    const user = await abrirMeusPedidos(itemLanche);
    let releitura;
    mockCarregarCardapio.mockReturnValueOnce(new Promise((r) => { releitura = r; }));
    const leituras = mockCarregarCardapio.mock.calls.length;
    await act(async () => { vi.advanceTimersByTime(2 * 60 * 1000); });
    expect(mockCarregarCardapio.mock.calls.length).toBe(leituras + 1);

    semLeitura();
    await tocar(user, pedirDeNovo());
    expect(screen.getByRole("alert")).toHaveTextContent(/Não conseguimos conferir os preços de hoje/);

    await act(async () => releitura({ data: { ...CARDAPIO, aberto: false }, error: null }));
    expect(pedirDeNovo()).toBeDisabled();
    expect(pedirDeNovo()).toHaveAccessibleDescription(
      "O estabelecimento está fechado agora. Você pode pedir de novo quando ele abrir."
    );
    expect(screen.getByText("Fechado no momento")).toBeInTheDocument();
  });

  // Ajuste da revisão: no sentido contrário, a leitura do toque que chegava
  // depois de uma releitura mais nova passava por cima dela.
  it("uma releitura que começou depois do toque e chegou antes vale: a sacola e a página ficam com o preço dela", async () => {
    const MAIS_NOVO = { ...CARDAPIO, produtos: [{ ...LANCHE, preco: 36 }, PIZZA, REFRI] };
    const user = await abrirMeusPedidos(itemLanche);
    let leituraDoToque;
    mockCarregarCardapio.mockReturnValueOnce(new Promise((r) => { leituraDoToque = r; }));
    await tocar(user, pedirDeNovo());

    await atualizarCardapio(MAIS_NOVO);
    await act(async () => leituraDoToque({ data: COM_PRECO_NOVO, error: null }));

    const painel = within(sacola());
    // (36 + 2 x 5) x 2, e não os R$ 86,00 da leitura mais velha.
    expect(painel.getByRole("button", { name: /Ir para a entrega/ })).toHaveTextContent("R$ 92,00");
    expect(painel.queryByText("Preço atualizado pelo estabelecimento")).toBeNull();
    expect(sacolaGuardada()[0].preco).toBe(36);
  });
});
