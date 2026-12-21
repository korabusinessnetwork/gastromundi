// @vitest-environment jsdom
//
// TD036 (rodada 207): o carrinho da comanda no PDV cancela item lançado com a
// senha conferida no banco, no mesmo passo. A janela manda motivo e senha e
// espera a resposta: a recusa da senha fica no campo da senha, a falta de
// internet e as outras recusas aparecem na janela, e só a resposta boa fecha.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/features/sessao/dados/adminAuth", () => ({ verificarSenhaAdmin: vi.fn() }));
vi.mock("./BotaoReimprimirVia", () => ({ default: () => null }));

import CartPanel from "./CartPanel";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";

const CERVEJA = { uid: "i1", name: "Cerveja", price: 16.1, qty: 3 };
const RODIZIO_CANCELADO = {
  uid: "i9", name: "Rodízio", price: 99, qty: 1,
  cancelado: true, motivoCancelamento: "lançado errado", canceladoPor: "Ana", autorizadoPor: "Gil Gerente",
};

function montar(onRemoveAcumulado, items = [CERVEJA]) {
  render(
    <CartPanel
      comanda={{ id: "c1", comanda: "7", items }}
      items={[]}
      onChangeQty={vi.fn()} onChangeObs={vi.fn()} onLancar={vi.fn()} onFinalizar={vi.fn()}
      onRemoveAcumulado={onRemoveAcumulado}
    />,
  );
}

async function cancelarUmaCerveja(senha = "1234") {
  fireEvent.click(screen.getByRole("button", { name: "Cancelar Cerveja" }));
  fireEvent.change(screen.getByPlaceholderText("Ex: cliente desistiu, pedido errado..."), { target: { value: "caiu no chão" } });
  fireEvent.change(screen.getByPlaceholderText("Digite a senha..."), { target: { value: senha } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar 1" })); });
}

describe("CartPanel, cancelar item lançado (TD036)", () => {
  it("manda o item, a quantidade, o motivo e a senha, sem conferir a senha à parte, e fecha com a resposta boa", async () => {
    const onRemoveAcumulado = vi.fn(() => Promise.resolve({ error: null }));
    montar(onRemoveAcumulado);
    await cancelarUmaCerveja();

    expect(onRemoveAcumulado).toHaveBeenCalledWith(0, 1, "caiu no chão", "1234");
    expect(verificarSenhaAdmin).not.toHaveBeenCalled();
    expect(screen.queryByText("Cancelar item?")).toBeNull();
  });

  it("senha recusada fica no campo da senha e a janela continua aberta", async () => {
    const onRemoveAcumulado = vi.fn(() => Promise.resolve({
      error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode cancelar itens." },
    }));
    montar(onRemoveAcumulado);
    await cancelarUmaCerveja("0000");

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode cancelar itens.");
    expect(screen.getByPlaceholderText("Digite a senha...")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Cancelar item?")).toBeInTheDocument();
  });

  it("sem internet a janela diz que cancelar precisa de conexão", async () => {
    const onRemoveAcumulado = vi.fn(() => Promise.resolve({
      error: { code: "sem_conexao", message: "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo." },
    }));
    montar(onRemoveAcumulado);
    await cancelarUmaCerveja();

    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet. Cancelar precisa de conexão");
    expect(screen.getByPlaceholderText("Digite a senha...")).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Cancelar item?")).toBeInTheDocument();
  });

  it("item que mudou em outro aparelho fecha a janela (a tela de fora avisa e atualiza)", async () => {
    const onRemoveAcumulado = vi.fn(() => Promise.resolve({
      error: { code: "item_mudou", message: "Este item já foi cancelado ou mudou em outro aparelho." },
    }));
    montar(onRemoveAcumulado);
    await cancelarUmaCerveja();

    expect(screen.queryByText("Cancelar item?")).toBeNull();
  });

  it("enquanto o banco responde, o botão espera e não manda duas vezes", async () => {
    let responder;
    const onRemoveAcumulado = vi.fn(() => new Promise((r) => { responder = r; }));
    montar(onRemoveAcumulado);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar Cerveja" }));
    fireEvent.change(screen.getByPlaceholderText("Ex: cliente desistiu, pedido errado..."), { target: { value: "m" } });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha..."), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar 1" })); });

    expect(screen.getByRole("button", { name: "Cancelando..." })).toBeDisabled();
    await act(async () => { responder({ error: null }); });
    expect(onRemoveAcumulado).toHaveBeenCalledTimes(1);
  });

  it("o item cancelado mostra o motivo e quem autorizou", () => {
    montar(vi.fn(), [CERVEJA, RODIZIO_CANCELADO]);
    expect(screen.getByText("Motivo: lançado errado")).toBeInTheDocument();
    expect(screen.getByText("Autorizado por Gil Gerente")).toBeInTheDocument();
  });
});
