// @vitest-environment jsdom
//
// Rodada 232: o botão "Pedir de novo" de cada pedido em Meus pedidos. Um toque
// refaz a sacola. O que se prova aqui é o que o botão faz ANTES de mexer nela:
// some quando o servidor ainda não manda o que falta, trava com o motivo
// quando a loja não recebe pedido, pergunta quando já há itens na sacola, e
// diz com clareza quando nada do pedido existe mais.
//
// Rodada 292: cada toque lê o cardápio de agora (lerCardapio) antes de montar,
// e sem essa leitura a sacola não muda.
import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import PedirDeNovo from "./PedirDeNovo";

const CARDAPIO = {
  aberto: true,
  produtos: [{ produto_id: 7, nome: "X-Burguer", preco: 30, grupos: [] }],
  combos: [],
};
const item = (extra = {}) => ({
  nome: "X-Burguer", qtd: 2, produto_id: 7, combo_id: null, complementos: [], escolhas: null, obs: null, ...extra,
});
const pedido = (...itens) => ({ numero: "260730-001", itens });
// O cardápio que a leitura do toque traz.
const lendo = (cardapio = CARDAPIO, travado = "") => vi.fn(() => Promise.resolve({ cardapio, travado }));

function abrir(props = {}) {
  const onRefazer = vi.fn();
  const onVerCardapio = vi.fn();
  const lerCardapio = props.lerCardapio ?? lendo();
  const tela = render(
    <PedirDeNovo
      pedido={pedido(item())}
      travado=""
      itensNaSacola={0}
      onRefazer={onRefazer}
      onVerCardapio={onVerCardapio}
      {...props}
      lerCardapio={lerCardapio}
    />
  );
  return { ...tela, onRefazer, onVerCardapio, lerCardapio, user: userEvent.setup() };
}

const botao = () => screen.queryByRole("button", { name: /Pedir de novo/ });
// O toque lê o cardápio antes de seguir; dentro do act, a leitura e o que ela
// muda na tela terminam antes de o teste olhar.
const tocar = (user, alvo) => act(async () => { await user.click(alvo); });

describe("PedirDeNovo", () => {
  it("sacola vazia: um toque basta, com as linhas prontas e sem pergunta", async () => {
    const { user, onRefazer } = abrir();
    await tocar(user, botao());

    expect(onRefazer).toHaveBeenCalledTimes(1);
    const [resultado, modo] = onRefazer.mock.calls[0];
    expect(resultado.linhas).toEqual([
      { produto_id: 7, combo_id: null, nome: "X-Burguer", preco: 30, qtd: 2, complementosEscolhidos: [], obs: "" },
    ]);
    // Nada para trocar: o que esperava conferência de outro pedido não se perde.
    expect(modo).toEqual({ juntar: true, numero: "260730-001" });
  });

  it("servidor de antes da migration (só nome e quantidade): o botão não aparece", () => {
    const { container } = abrir({ pedido: pedido({ nome: "X-Burguer", qtd: 2 }) });
    expect(botao()).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("loja que não recebe pedido agora: travado, com o motivo escrito e ligado ao botão", async () => {
    const { user, onRefazer } = abrir({ travado: "O estabelecimento está fechado agora." });
    expect(botao()).toBeDisabled();
    expect(botao()).toHaveAccessibleDescription("O estabelecimento está fechado agora.");
    await tocar(user, botao());
    expect(onRefazer).not.toHaveBeenCalled();
  });

  it("com itens na sacola, pergunta antes de mexer nela", async () => {
    const { user, onRefazer } = abrir({ itensNaSacola: 3 });
    await tocar(user, botao());

    expect(onRefazer).not.toHaveBeenCalled();
    expect(screen.getByText(/Sua sacola já tem 3 itens/)).toBeInTheDocument();
    expect(screen.getByText(/Trocar tira da sacola o que já está lá/)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Sua sacola já tem itens" })).toHaveFocus();

    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));
    expect(onRefazer).toHaveBeenCalledWith(expect.objectContaining({ fora: [] }), { juntar: true, numero: "260730-001" });
  });

  it("trocar é um toque separado, e só ele tira o que já estava lá", async () => {
    const { user, onRefazer } = abrir({ itensNaSacola: 1 });
    await tocar(user, botao());
    expect(screen.getByText(/Sua sacola já tem 1 item\./)).toBeInTheDocument();
    await tocar(user, screen.getByRole("button", { name: "Trocar por este pedido" }));
    expect(onRefazer).toHaveBeenCalledWith(expect.anything(), { juntar: false, numero: "260730-001" });
  });

  it("o pedido inteiro saiu do cardápio com a pergunta aberta: nenhuma das respostas mexe na sacola", async () => {
    for (const resposta of ["Juntar com a sacola", "Trocar por este pedido"]) {
      const lerCardapio = lendo();
      const { user, onRefazer, unmount } = abrir({ itensNaSacola: 1, lerCardapio });
      await tocar(user, botao());
      // A leitura da resposta já não traz o produto.
      lerCardapio.mockResolvedValue({ cardapio: { ...CARDAPIO, produtos: [] }, travado: "" });
      await tocar(user, screen.getByRole("button", { name: resposta }));
      expect(onRefazer).not.toHaveBeenCalled();
      expect(screen.getByRole("status")).toHaveTextContent("Nada deste pedido está disponível hoje.");
      unmount();
    }
  });

  it("dá para voltar atrás sem mexer em nada", async () => {
    const { user, onRefazer } = abrir({ itensNaSacola: 1 });
    await tocar(user, botao());
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onRefazer).not.toHaveBeenCalled();
    expect(botao()).toBeEnabled();
  });

  it("nada do pedido existe hoje: diz isso, não pergunta nada, e leva ao cardápio", async () => {
    const { user, onRefazer, onVerCardapio } = abrir({
      pedido: pedido(item({ nome: "Bolo do dia", produto_id: 99 })),
      itensNaSacola: 2,
    });
    await tocar(user, botao());

    expect(onRefazer).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Nada deste pedido está disponível hoje.");
    await user.click(screen.getByRole("button", { name: "Ver o cardápio" }));
    expect(onVerCardapio).toHaveBeenCalledTimes(1);
  });

  it("a loja que fecha com a pergunta aberta trava também a pergunta", async () => {
    const props = { pedido: pedido(item()), lerCardapio: lendo(), itensNaSacola: 2, onRefazer: vi.fn(), onVerCardapio: vi.fn() };
    const { rerender } = render(<PedirDeNovo {...props} travado="" />);
    const user = userEvent.setup();
    await tocar(user, botao());
    rerender(<PedirDeNovo {...props} travado="Fechado." />);
    expect(screen.queryByRole("button", { name: "Juntar com a sacola" })).toBeNull();
    expect(botao()).toBeDisabled();
  });
});

describe("PedirDeNovo, o cardápio de agora (rodada 292)", () => {
  it("cada toque lê o cardápio, e a sacola sai com o que a leitura trouxe", async () => {
    const { user, onRefazer, lerCardapio } = abrir({
      lerCardapio: lendo({ ...CARDAPIO, produtos: [{ ...CARDAPIO.produtos[0], preco: 33 }] }),
    });
    await tocar(user, botao());

    expect(lerCardapio).toHaveBeenCalledTimes(1);
    expect(onRefazer.mock.calls[0][0].linhas[0].preco).toBe(33);
  });

  it("com a pergunta aberta, a resposta lê de novo", async () => {
    const { user, onRefazer, lerCardapio } = abrir({ itensNaSacola: 1 });
    await tocar(user, botao());
    lerCardapio.mockResolvedValue({ cardapio: { ...CARDAPIO, produtos: [{ ...CARDAPIO.produtos[0], preco: 35 }] }, travado: "" });
    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));

    expect(lerCardapio).toHaveBeenCalledTimes(2);
    expect(onRefazer.mock.calls[0][0].linhas[0].preco).toBe(35);
  });

  it("enquanto lê, o toque tocado diz que está conferindo e os outros esperam", async () => {
    let responder;
    const lerCardapio = vi.fn(() => Promise.resolve({ cardapio: CARDAPIO, travado: "" }));
    const { user, onRefazer } = abrir({ itensNaSacola: 1, lerCardapio });
    await tocar(user, botao());
    lerCardapio.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    await tocar(user, screen.getByRole("button", { name: "Trocar por este pedido" }));

    const trocar = screen.getByRole("button", { name: "Conferindo os preços de hoje…" });
    expect(trocar).toBeDisabled();
    expect(trocar).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Juntar com a sacola" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeDisabled();
    expect(onRefazer).not.toHaveBeenCalled();

    await act(async () => responder({ cardapio: CARDAPIO, travado: "" }));
    expect(onRefazer).toHaveBeenCalledWith(expect.anything(), { juntar: false, numero: "260730-001" });
  });

  it("leitura que falha: a frase aparece, nada vai para a sacola, e o próximo toque tenta de novo", async () => {
    const lerCardapio = vi.fn(() => Promise.resolve({ erro: true }));
    const { user, onRefazer } = abrir({ lerCardapio });
    await tocar(user, botao());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não conseguimos conferir os preços de hoje, e a sacola não mudou. Tente de novo em instantes."
    );
    expect(onRefazer).not.toHaveBeenCalled();

    lerCardapio.mockResolvedValue({ cardapio: CARDAPIO, travado: "" });
    await tocar(user, botao());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onRefazer).toHaveBeenCalledTimes(1);
  });

  it("leitura que estoura (exceção) também vira a frase, e o botão não fica preso conferindo", async () => {
    const { user, onRefazer } = abrir({ lerCardapio: vi.fn(() => Promise.reject(new Error("rede"))) });
    await tocar(user, botao());
    expect(screen.getByRole("alert")).toHaveTextContent(/Não conseguimos conferir os preços de hoje/);
    expect(botao()).toBeEnabled();
    expect(onRefazer).not.toHaveBeenCalled();
  });

  it("sem internet, a frase diz isso", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const { user } = abrir({ lerCardapio: vi.fn(() => Promise.resolve({ erro: true })) });
      await tocar(user, botao());
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Você está sem internet, e a sacola não mudou. Quando a conexão voltar, toque de novo."
      );
    } finally {
      online.mockRestore();
    }
  });

  it("a leitura diz que a loja não aceita pedido agora: nada vai para a sacola", async () => {
    const { user, onRefazer } = abrir({ lerCardapio: lendo(CARDAPIO, "O estabelecimento está fechado agora.") });
    await tocar(user, botao());
    expect(onRefazer).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a lista fechou durante a leitura: a resposta que chega depois não mexe na sacola", async () => {
    let responder;
    const { user, onRefazer, unmount } = abrir({
      lerCardapio: vi.fn(() => new Promise((r) => { responder = r; })),
    });
    await tocar(user, botao());
    unmount();
    await act(async () => responder({ cardapio: CARDAPIO, travado: "" }));
    expect(onRefazer).not.toHaveBeenCalled();
  });
});
