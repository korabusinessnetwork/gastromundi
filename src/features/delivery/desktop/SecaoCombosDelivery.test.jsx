// @vitest-environment jsdom
//
// Combo no painel do delivery (20270204). Antes o combo ia para o site
// sozinho, sem foto, sem descrição, e não aparecia na aba Delivery: para
// tirar um combo só do site era preciso desativá-lo no PDV também.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const listarCombosDelivery = vi.fn();
const atualizarComboDelivery = vi.fn();
vi.mock("@/features/delivery/dados/combosDelivery", () => ({
  listarCombosDelivery: (...a) => listarCombosDelivery(...a),
  atualizarComboDelivery: (...a) => atualizarComboDelivery(...a),
}));

const enviarFotoProduto = vi.fn();
vi.mock("@/features/delivery/dados/deliveryFotos", async (importOriginal) => ({
  ...(await importOriginal()),
  enviarFotoProduto: (...a) => enviarFotoProduto(...a),
}));

import SecaoCombosDelivery from "./SecaoCombosDelivery";

const combo = (extra = {}) => ({
  id: "c1",
  nome: "Combo Lanche",
  preco_total: 35,
  ativo: true,
  foto_url: null,
  descricao: null,
  disponivel_delivery: true,
  ...extra,
});

function montar(combos, props = {}) {
  listarCombosDelivery.mockResolvedValue({ data: combos, error: null });
  const aviso = vi.fn();
  const user = userEvent.setup();
  const r = render(<SecaoCombosDelivery isAdmin tenant={{ id: "t1" }} aviso={aviso} {...props} />);
  return { ...r, aviso, user };
}

const chaveDoSite = (nome) => screen.getByRole("switch", { name: `Oferecer ${nome} no cardápio online` });

beforeEach(() => {
  listarCombosDelivery.mockReset();
  atualizarComboDelivery.mockReset();
  enviarFotoProduto.mockReset();
  atualizarComboDelivery.mockResolvedValue({ error: null });
  globalThis.URL.createObjectURL = vi.fn(() => "blob:previa");
  globalThis.URL.revokeObjectURL = vi.fn();
});

describe("SecaoCombosDelivery, o combo no painel do delivery", () => {
  it("lista os combos ativos com nome, preço e a chave do site", async () => {
    montar([combo(), combo({ id: "c2", nome: "Combo Velho", ativo: false })]);

    expect(await screen.findByRole("heading", { name: "Combos" })).toBeInTheDocument();
    expect(screen.getByText("Combo Lanche")).toBeInTheDocument();
    expect(screen.getByText("R$ 35,00")).toBeInTheDocument();
    expect(chaveDoSite("Combo Lanche")).toHaveAttribute("aria-checked", "true");
    // Desativado no Cadastro não é vendido em lugar nenhum: não polui o painel.
    expect(screen.queryByText("Combo Velho")).not.toBeInTheDocument();
  });

  it("sem combo nenhum, a seção não ocupa a tela", async () => {
    const { container } = montar([]);
    await waitFor(() => expect(listarCombosDelivery).toHaveBeenCalled());

    expect(container).toBeEmptyDOMElement();
  });

  it("tirar do site grava só a chave e o card mostra fora do ar", async () => {
    const { user, aviso } = montar([combo()]);

    await user.click(await screen.findByRole("switch", { name: /Combo Lanche/ }));

    expect(atualizarComboDelivery).toHaveBeenCalledWith("c1", { disponivel_delivery: false });
    await waitFor(() => expect(chaveDoSite("Combo Lanche")).toHaveAttribute("aria-checked", "false"));
    expect(aviso).not.toHaveBeenCalledWith(expect.anything(), "err");
  });

  it("se a gravação falha, a chave volta e o aviso diz o motivo", async () => {
    atualizarComboDelivery.mockResolvedValue({ error: new Error("Seu usuário não pode alterar combos.") });
    const { user, aviso } = montar([combo()]);

    await user.click(await screen.findByRole("switch", { name: /Combo Lanche/ }));

    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Seu usuário não pode alterar combos.", "err"));
    expect(chaveDoSite("Combo Lanche")).toHaveAttribute("aria-checked", "true");
  });

  // Rodada 331 (TD087): o combo de montar cujas opções foram pausadas sai da
  // vitrine; o card dizia o aviso geral, sem o porquê.
  it("combo de montar com as opções pausadas no site diz que nenhuma opção está à venda", async () => {
    const monte = combo({
      id: "c3", nome: "Monte seu lanche", item_principal_id: null, combo_produtos: [], combo_subprodutos: [],
      grupos_escolha: [{ minimo: 1, origem: "lista", categoria: null, grupo_escolha_itens: [{ produto_id: 3, ativo: true }] }],
    });
    montar([monte], {
      products: [{ id: 3, name: "X-Salada", price: 20, category: "Lanches", active: true }],
      linhas: [{ id: "l3", produto_id: 3, disponivel: false }],
      vitrine: { produtos: new Set(), combos: new Set() },
    });

    // Ajuste da revisão da rodada 331 (A-2): cita a opção e diz o que fazer. Desde a integração
    // das rodadas 330 a 336, a ação é a do motivo: a opção pausada no site volta pela chave dela.
    expect(await screen.findByText(
      "Fora do site: nenhuma opção das escolhas obrigatórias está à venda agora. "
      + "X-Salada está fora do cardápio online: ligue a chave dele de volta nesta aba.",
    )).toBeInTheDocument();
    expect(screen.queryByText(/Confira o cadastro e o que acabou na cozinha/)).not.toBeInTheDocument();
  });

  // Integração das rodadas 330 a 336 (27/12/2026): o menu é "Cadastro Produtos", e
  // Combos é uma aba dele (useSidebar e useProdutos). A seção e a janela mandavam para
  // um "Cadastro de Combos" que não existe, como as frases do cartão até a rodada 331.
  it("a seção e a janela do combo apontam Cadastro Produtos, aba Combos, e nunca o Cadastro de Combos", async () => {
    const { user } = montar([combo()]);

    expect(await screen.findByText(/entram no site sozinhos/)).toHaveTextContent("Cadastro Produtos, aba Combos");
    await user.click(screen.getByRole("button", { name: "Editar Combo Lanche" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Cadastro Produtos, aba Combos");
    expect(document.body.textContent).not.toContain("Cadastro de Combos");
  });

  it("para quem não é gerente, a seção também aponta Cadastro Produtos, aba Combos", async () => {
    montar([combo()], { isAdmin: false });

    expect(await screen.findByText(/entram no site sozinhos/)).toHaveTextContent("Cadastro Produtos, aba Combos");
    expect(document.body.textContent).not.toContain("Cadastro de Combos");
  });

  it("combo sem preço avisa que não aparece no site", async () => {
    montar([combo({ preco_total: 0 })]);

    expect(await screen.findByText(/sem preço no cadastro, não aparece no site/i)).toBeInTheDocument();
  });

  it("editar grava a descrição e o card mostra a nova", async () => {
    const { user, aviso } = montar([combo()]);

    await user.click(await screen.findByRole("button", { name: "Editar Combo Lanche" }));
    const janela = screen.getByRole("dialog", { name: "Combo Lanche no cardápio online" });
    await user.type(within(janela).getByLabelText("Descrição"), "Serve dois");
    await user.click(within(janela).getByRole("button", { name: "Salvar" }));

    expect(atualizarComboDelivery).toHaveBeenCalledWith("c1", { foto_url: null, descricao: "Serve dois" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Serve dois")).toBeInTheDocument();
    expect(aviso).toHaveBeenCalledWith("Combo atualizado no cardápio online.", "ok");
  });

  it("a foto nova sobe para a pasta do estabelecimento com o nome do combo", async () => {
    enviarFotoProduto.mockResolvedValue({ url: "https://fotos/t1/combo-c1.jpg?v=1", error: null });
    const { user } = montar([combo()]);

    await user.click(await screen.findByRole("button", { name: "Editar Combo Lanche" }));
    const janela = screen.getByRole("dialog");
    const arquivo = new File(["x"], "combo.png", { type: "image/png" });
    await user.upload(within(janela).getByLabelText("Escolher foto do combo"), arquivo);
    await user.click(within(janela).getByRole("button", { name: "Salvar" }));

    expect(enviarFotoProduto).toHaveBeenCalledWith({ file: arquivo, tenantId: "t1", produtoId: "combo-c1" });
    expect(atualizarComboDelivery).toHaveBeenCalledWith("c1", {
      foto_url: "https://fotos/t1/combo-c1.jpg?v=1",
      descricao: null,
    });
  });

  it("se a foto não sobe, nada é gravado e a janela diz por quê", async () => {
    enviarFotoProduto.mockResolvedValue({ url: null, error: new Error("Imagem muito grande (máximo 8 MB).") });
    const { user } = montar([combo()]);

    await user.click(await screen.findByRole("button", { name: "Editar Combo Lanche" }));
    const janela = screen.getByRole("dialog");
    await user.upload(within(janela).getByLabelText("Escolher foto do combo"), new File(["x"], "a.png", { type: "image/png" }));
    await user.click(within(janela).getByRole("button", { name: "Salvar" }));

    expect(await within(janela).findByText("Imagem muito grande (máximo 8 MB).")).toBeInTheDocument();
    expect(atualizarComboDelivery).not.toHaveBeenCalled();
  });

  it("a prévia da foto escolhida aparece na janela", async () => {
    const { user } = montar([combo()]);

    await user.click(await screen.findByRole("button", { name: "Editar Combo Lanche" }));
    const janela = screen.getByRole("dialog");
    await user.upload(within(janela).getByLabelText("Escolher foto do combo"), new File(["x"], "a.png", { type: "image/png" }));

    expect(within(janela).getByAltText("Prévia da foto do combo")).toHaveAttribute("src", "blob:previa");
  });

  it("arquivo que não é imagem não vira prévia", async () => {
    const { user } = montar([combo()]);

    await user.click(await screen.findByRole("button", { name: "Editar Combo Lanche" }));
    const janela = screen.getByRole("dialog");
    // fireEvent, e não user.upload: o seletor já filtra pelo accept, e aqui o
    // arquivo chega por fora dele (arrastado ou com o filtro trocado).
    fireEvent.change(within(janela).getByLabelText("Escolher foto do combo"), {
      target: { files: [new File(["<script>alert(1)</script>"], "a.html", { type: "text/html" })] },
    });

    expect(await within(janela).findByText("Escolha um arquivo de imagem.")).toBeInTheDocument();
    expect(within(janela).queryByAltText("Prévia da foto do combo")).not.toBeInTheDocument();
  });

  // Alerta do CodeQL no PR #286: o texto da foto ia direto para o src da
  // imagem. Um endereço que o navegador executaria não chega à tela nem
  // volta para o banco.
  it("foto com endereço que executa código não chega ao src, nem no card nem na janela", async () => {
    const { user, container } = montar([combo({ foto_url: "javascript:alert(1)" })]);

    await screen.findByText("Combo Lanche");
    expect(container.querySelector("img")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Editar Combo Lanche" }));
    const janela = screen.getByRole("dialog");
    expect(within(janela).queryByAltText("Prévia da foto do combo")).not.toBeInTheDocument();
    expect(within(janela).queryByRole("button", { name: /Remover foto/ })).not.toBeInTheDocument();

    await user.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(atualizarComboDelivery).toHaveBeenCalledWith("c1", { foto_url: null, descricao: null });
  });

  it("a foto salva aparece no card", async () => {
    montar([combo({ foto_url: "https://fotos/t1/combo-c1.jpg" })]);

    expect(await screen.findByAltText("Combo Lanche")).toHaveAttribute("src", "https://fotos/t1/combo-c1.jpg");
  });

  it("quem não é gerente vê os combos, mas não mexe", async () => {
    montar([combo()], { isAdmin: false });

    expect(await screen.findByRole("switch", { name: /Combo Lanche/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Editar Combo Lanche" })).not.toBeInTheDocument();
  });

  it("falha ao carregar mostra o erro e deixa tentar de novo", async () => {
    listarCombosDelivery.mockResolvedValueOnce({ data: [], error: { message: "rede" } });
    listarCombosDelivery.mockResolvedValueOnce({ data: [combo()], error: null });
    const user = userEvent.setup();
    render(<SecaoCombosDelivery isAdmin tenant={{ id: "t1" }} aviso={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("Combo Lanche")).toBeInTheDocument();
  });
});
