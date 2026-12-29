// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const propsDaGrade = vi.hoisted(() => ({ atual: null }));
vi.mock("../ProductGrid", () => ({ default: (props) => { propsDaGrade.atual = props; return <div>grade</div>; } }));
const propsDoCarrinho = vi.hoisted(() => ({ atual: null }));
vi.mock("../CartPanel", () => ({ default: (props) => { propsDoCarrinho.atual = props; return <div>carrinho</div>; } }));

import AreaPedido from "./AreaPedido";

const telaBase = (extra) => ({
  selected: { id: "p1", comanda: "5", items: [] }, setSelected: vi.fn(), cartItems: [], salvando: false,
  abaAtiva: "produtos", setAbaAtiva: vi.fn(), combos: [], gruposPorProduto: {}, currentUser: {},
  products: [], updatePending: vi.fn(), isMob: false, handleAddProduct: vi.fn(), handleChangeQty: vi.fn(),
  handleChangeObs: vi.fn(), handleLancar: vi.fn(), handleFinalizar: vi.fn(), notify: vi.fn(), modoPdv: "salao",
  cargaOpcoes: "ok", tentarCarregarOpcoes: vi.fn(),
  ...extra,
});

// Item 7 da varredura de 2026-12-16: a falha na carga dos combos e escolhas
// aparece em cima da grade, com tentar de novo.
describe("AreaPedido, combos e escolhas que não carregaram", () => {
  it("avisa e oferece tentar de novo", () => {
    const tentarCarregarOpcoes = vi.fn();
    render(<AreaPedido tela={telaBase({ cargaOpcoes: "erro", tentarCarregarOpcoes })} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Combos e opções de escolha não carregaram.");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(tentarCarregarOpcoes).toHaveBeenCalledTimes(1);
  });

  it("carga boa não mostra aviso", () => {
    render(<AreaPedido tela={telaBase()} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // Integração das rodadas 330 a 336 (27/12/2026, resíduo da rodada 331): com a
  // carga falhada, o combo de montar chega sem grupos e o cartão dizia "Combo
  // incompleto", porque a grade não sabia da falha. Agora ela recebe a carga.
  it("a grade sabe da carga das escolhas, para o cartão do combo não culpar o cadastro", () => {
    render(<AreaPedido tela={telaBase({ cargaOpcoes: "erro" })} />);
    expect(propsDaGrade.atual.cargaOpcoes).toBe("erro");
  });
});

// TD036 (rodada 207): cancelar item lançado no carrinho vai para a função do
// banco com a senha, e a tela aplica o que o banco devolveu.
describe("AreaPedido, cancelar item lançado", () => {
  const CERVEJA = { uid: "i1", name: "Cerveja", price: 16.1, qty: 3 };
  const VELHA = { name: "Água", price: 5, qty: 1 };

  it("manda o item pelo uid, ou pela posição quando a linha é antiga, e aplica a lista devolvida", async () => {
    const depois = [{ ...CERVEJA, qty: 2 }, { uid: "x", name: "Cerveja", price: 16.1, qty: 1, cancelado: true }, VELHA];
    const cancelarItensComSenha = vi.fn(() => Promise.resolve({ error: null, items: depois, total: 37.2 }));
    const setSelected = vi.fn();
    const selected = { id: "p1", comanda: "5", items: [CERVEJA, VELHA] };
    render(<AreaPedido tela={telaBase({ selected, setSelected, cancelarItensComSenha })} />);

    let r;
    await act(async () => { r = await propsDoCarrinho.atual.onRemoveAcumulado(0, 1, "caiu", "1234"); });
    expect(cancelarItensComSenha).toHaveBeenCalledWith(selected, [{ uid: "i1", qty: 1 }], { motivo: "caiu", senha: "1234" });
    expect(r).toEqual({ error: null });
    expect(setSelected.mock.calls[0][0]({ ...selected })).toMatchObject({ items: depois, total: 37.2 });

    await act(async () => { await propsDoCarrinho.atual.onRemoveAcumulado(1, 1, "caiu", "1234"); });
    expect(cancelarItensComSenha).toHaveBeenLastCalledWith(selected, [{ indice: 1, name: "Água", price: 5, qty: 1 }], { motivo: "caiu", senha: "1234" });
  });

  it("item que mudou em outro aparelho: avisa e mostra a comanda como está no banco", async () => {
    const noBanco = [{ ...CERVEJA, cancelado: true }];
    const erro = { code: "item_mudou", message: "Este item já foi cancelado ou mudou em outro aparelho." };
    const cancelarItensComSenha = vi.fn(() => Promise.resolve({ error: erro, items: noBanco }));
    const setSelected = vi.fn();
    const notify = vi.fn();
    render(<AreaPedido tela={telaBase({ selected: { id: "p1", items: [CERVEJA] }, setSelected, notify, cancelarItensComSenha })} />);

    let r;
    await act(async () => { r = await propsDoCarrinho.atual.onRemoveAcumulado(0, 3, "m", "1"); });
    expect(r.error).toBe(erro);
    expect(notify).toHaveBeenCalledWith(erro.message, "err");
    expect(setSelected.mock.calls[0][0]({ id: "p1" })).toMatchObject({ items: noBanco, total: 0 });
  });

  it("recusa da senha ou falta de internet volta para a janela, sem aviso por fora", async () => {
    const erro = { code: "senha_incorreta", message: "Senha incorreta." };
    const cancelarItensComSenha = vi.fn(() => Promise.resolve({ error: erro }));
    const notify = vi.fn();
    render(<AreaPedido tela={telaBase({ selected: { id: "p1", items: [CERVEJA] }, notify, cancelarItensComSenha })} />);

    let r;
    await act(async () => { r = await propsDoCarrinho.atual.onRemoveAcumulado(0, 1, "m", "1"); });
    expect(r.error).toBe(erro);
    expect(notify).not.toHaveBeenCalled();
  });
});
