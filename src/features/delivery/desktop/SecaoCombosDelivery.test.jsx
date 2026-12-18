// @vitest-environment jsdom
//
// Combo no painel do delivery (20270204). Antes o combo ia para o site
// sozinho, sem foto, sem descrição, e não aparecia na aba Delivery: para
// tirar um combo só do site era preciso desativá-lo no PDV também.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
