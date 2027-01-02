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
import { useState } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

    // Esperar não é desligar: o botão tocado fica com o foco (rodada 292,
    // ajuste), e os outros dois e o Voltar avisam que esperam.
    const trocar = screen.getByRole("button", { name: "Conferindo os preços de hoje…" });
    expect(trocar).toHaveAttribute("aria-busy", "true");
    expect(trocar).toHaveFocus();
    for (const nome of ["Conferindo os preços de hoje…", "Juntar com a sacola", "Voltar"]) {
      const alvo = screen.getByRole("button", { name: nome });
      expect(alvo).not.toBeDisabled();
      expect(alvo).toHaveAttribute("aria-disabled", "true");
    }
    // Tocar nos que esperam não faz nada: nem outra leitura, nem voltar.
    await user.click(screen.getByRole("button", { name: "Juntar com a sacola" }));
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(lerCardapio).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("group", { name: "Sua sacola já tem itens" })).toBeInTheDocument();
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

  it("enquanto lê, o botão fica com o foco e o toque repetido não lê de novo; na falha, o foco continua nele", async () => {
    let responder;
    const lerCardapio = vi.fn(() => new Promise((r) => { responder = r; }));
    const { user, onRefazer } = abrir({ lerCardapio });
    await tocar(user, botao());

    // Desligar o botão focado mandaria o foco para o body: quem usa teclado ou
    // leitor de tela perderia o lugar dentro de Meus pedidos.
    const conferindo = screen.getByRole("button", { name: "Conferindo os preços de hoje, pedido 260730-001" });
    expect(conferindo).toHaveFocus();
    expect(conferindo).not.toBeDisabled();
    expect(conferindo).toHaveAttribute("aria-disabled", "true");
    await tocar(user, conferindo);
    expect(lerCardapio).toHaveBeenCalledTimes(1);

    await act(async () => responder({ erro: true }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Não conseguimos conferir os preços de hoje/);
    expect(botao()).toHaveFocus();
    expect(botao()).not.toHaveAttribute("aria-disabled");
    expect(onRefazer).not.toHaveBeenCalled();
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

// Rodada 292, ajuste da revisão (A-1): o toque descobre que a loja fechou desde
// que a página abriu. A página passa a travar o botão com o motivo; o botão
// travado não pode ficar com o foco, e o motivo precisa ser dito a quem não vê
// a tela. Aqui a "página" é um dublê pequeno: a leitura dela trava o botão,
// como a de verdade faz ao gravar o cardápio novo.
describe("PedirDeNovo, a loja fechou entre a abertura da página e o toque", () => {
  const MOTIVO = "O estabelecimento está fechado agora. Você pode pedir de novo quando ele abrir.";

  function abrirComPagina({ itensNaSacola = 0 } = {}) {
    const onRefazer = vi.fn();
    const lerCardapio = vi.fn();
    let travar;
    function Pagina() {
      const [travado, setTravado] = useState("");
      travar = setTravado;
      lerCardapio.mockImplementation(async () => {
        setTravado(MOTIVO);
        return { cardapio: { ...CARDAPIO, aberto: false }, travado: MOTIVO };
      });
      return (
        <PedirDeNovo
          pedido={pedido(item())}
          lerCardapio={lerCardapio}
          travado={travado}
          itensNaSacola={itensNaSacola}
          onRefazer={onRefazer}
          onVerCardapio={vi.fn()}
        />
      );
    }
    render(<Pagina />);
    return { onRefazer, lerCardapio, travar: (motivo) => act(() => travar(motivo)), user: userEvent.setup() };
  }

  it("a leitura diz que a loja fechou: o motivo é anunciado, recebe o foco, e nada vai para a sacola", async () => {
    const { user, onRefazer, lerCardapio } = abrirComPagina();
    await tocar(user, botao());

    expect(lerCardapio).toHaveBeenCalledTimes(1);
    expect(onRefazer).not.toHaveBeenCalled();
    const motivo = screen.getByRole("alert");
    expect(motivo).toHaveTextContent(MOTIVO);
    expect(motivo).toHaveFocus();
    expect(botao()).toBeDisabled();
    expect(botao()).toHaveAccessibleDescription(MOTIVO);
    expect(screen.queryByText("Nada deste pedido está disponível hoje.")).toBeNull();
  });

  it("com a pergunta aberta, Juntar descobre que a loja fechou: o foco vai para o motivo, e não para o body", async () => {
    const { user, onRefazer, lerCardapio } = abrirComPagina({ itensNaSacola: 2 });
    lerCardapio.mockImplementationOnce(async () => ({ cardapio: CARDAPIO, travado: "" }));
    await tocar(user, botao());
    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));

    expect(onRefazer).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Juntar com a sacola" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(MOTIVO);
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it("a loja reabre e depois fecha sem toque: o motivo volta calado e não puxa o foco", async () => {
    const { user, travar } = abrirComPagina();
    await tocar(user, botao());
    expect(screen.getByRole("alert")).toHaveFocus();

    await travar("");
    expect(botao()).toBeEnabled();
    botao().focus();
    await travar(MOTIVO);

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(MOTIVO)).not.toHaveFocus();
    expect(botao()).toHaveAccessibleDescription(MOTIVO);
  });
});

// Rodada 292, ajuste da revisão: tocar no P-2 durante a leitura do P-1
// descartava o P-2 sem aviso, e as duas respostas chegando juntas punham os
// dois pedidos na sacola. Meus pedidos diz a cada botão quando outro pedido
// está lendo.
describe("PedirDeNovo, um pedido de cada vez", () => {
  it("outro pedido da lista está conferindo os preços: este botão espera e não lê", async () => {
    const { user, lerCardapio, onRefazer } = abrir({ outroLendo: true });
    expect(botao()).toBeDisabled();
    await tocar(user, botao());
    expect(lerCardapio).not.toHaveBeenCalled();
    expect(onRefazer).not.toHaveBeenCalled();
  });

  it("com a pergunta aberta, Juntar e Trocar esperam também, e voltam quando a outra leitura termina", async () => {
    const props = { pedido: pedido(item()), lerCardapio: lendo(), itensNaSacola: 1, onRefazer: vi.fn(), onVerCardapio: vi.fn(), travado: "" };
    const { rerender } = render(<PedirDeNovo {...props} outroLendo={false} />);
    const user = userEvent.setup();
    await tocar(user, botao());
    rerender(<PedirDeNovo {...props} outroLendo />);

    for (const nome of ["Juntar com a sacola", "Trocar por este pedido"]) {
      expect(screen.getByRole("button", { name: nome })).toBeDisabled();
      await tocar(user, screen.getByRole("button", { name: nome }));
    }
    expect(props.lerCardapio).toHaveBeenCalledTimes(1);
    expect(props.onRefazer).not.toHaveBeenCalled();

    rerender(<PedirDeNovo {...props} outroLendo={false} />);
    await tocar(user, screen.getByRole("button", { name: "Juntar com a sacola" }));
    expect(props.onRefazer).toHaveBeenCalledTimes(1);
  });
});

// Ajuste da revisão (A-2): o Voltar ficava desligado durante a leitura com a
// mesma cara de ligado (a cor do autor vence o cinza do navegador, e o hover
// acendia). O jsdom não aplica CSS, então a regra é cobrada no arquivo. Vale
// para os dois jeitos de esperar: `disabled` (loja fechada, outro pedido
// lendo) e `aria-disabled` (o próprio toque lendo, sem perder o foco).
describe("PedirDeNovo, o que espera tem cara de quem espera", () => {
  const CSS = readFileSync(join(__dirname, "PedirDeNovo.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const regras = [...CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, seletores, corpo]) => ({
    seletores: seletores.split(",").map((s) => s.trim()),
    corpo,
  }));
  const corpoDe = (seletor) => regras.find((r) => r.seletores.includes(seletor))?.corpo ?? "";

  it.each([".pedir-de-novo__botao", ".pedir-de-novo__voltar"])(
    "%s desligado ou esperando fica apagado e sem a mãozinha",
    (classe) => {
      for (const estado of [":disabled", '[aria-disabled="true"]']) {
        expect(corpoDe(`${classe}${estado}`), `${classe}${estado}`).toMatch(/opacity:\s*0\.55/);
        expect(corpoDe(`${classe}${estado}`), `${classe}${estado}`).toMatch(/cursor:\s*not-allowed/);
      }
    }
  );

  it("o hover não acende botão que espera", () => {
    const hovers = regras.flatMap((r) => r.seletores).filter((s) => /^\.pedir-de-novo__(botao|voltar)/.test(s) && s.includes(":hover"));
    expect(hovers.some((s) => s.startsWith(".pedir-de-novo__voltar"))).toBe(true);
    for (const seletor of hovers) {
      expect(seletor).toContain(":not(:disabled)");
      expect(seletor).toContain(':not([aria-disabled="true"])');
    }
  });
});
