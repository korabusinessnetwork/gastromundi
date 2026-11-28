// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LuWallet, LuZap } from "react-icons/lu";
import MetodoPagamentoCard from "./MetodoPagamentoCard";

const PIX = { id: "pix", label: "Pix", desc: "Pagamento via Pix", Icon: LuZap };
const VALE = { id: "custom_vale_1", label: "Vale refeição", desc: "Forma de pagamento personalizada", Icon: LuWallet, custom: true };

function montar(metodo, extra = {}) {
  const props = {
    ativo: true, podeEditar: true,
    onAlternar: vi.fn(), onRenomear: vi.fn(async () => ({ erro: null })), onExcluir: vi.fn(async () => {}),
    ...extra,
  };
  render(<MetodoPagamentoCard metodo={metodo} {...props} />);
  return props;
}

describe("MetodoPagamentoCard", () => {
  it("forma do sistema só tem Desativar, nunca Editar nem Excluir", async () => {
    const p = montar(PIX);
    expect(screen.queryByRole("button", { name: /Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Excluir/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Desativar/ }));
    expect(p.onAlternar).toHaveBeenCalledWith("pix");
  });

  it("forma criada pelo estabelecimento renomeia pelo Editar", async () => {
    const p = montar(VALE);
    await userEvent.click(screen.getByRole("button", { name: /Editar/ }));
    const campo = screen.getByRole("textbox", { name: /Novo nome/ });
    await userEvent.clear(campo);
    await userEvent.type(campo, "Vale alimentação");
    await userEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    expect(p.onRenomear).toHaveBeenCalledWith("custom_vale_1", "Vale alimentação");
  });

  it("nome recusado fica na tela com o motivo", async () => {
    montar(VALE, { onRenomear: vi.fn(async () => ({ erro: "Já existe uma forma de pagamento com esse nome." })) });
    await userEvent.click(screen.getByRole("button", { name: /Editar/ }));
    await userEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Já existe uma forma de pagamento com esse nome.");
  });

  it("excluir pede confirmação antes de apagar", async () => {
    const p = montar(VALE);
    await userEvent.click(screen.getByRole("button", { name: /^Excluir/ }));
    expect(p.onExcluir).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Sim, excluir/ }));
    expect(p.onExcluir).toHaveBeenCalledWith("custom_vale_1");
  });

  it("quem não é administrador não vê as ações", () => {
    montar(VALE, { podeEditar: false });
    expect(screen.queryByRole("button", { name: /Editar/ })).not.toBeInTheDocument();
  });
});
