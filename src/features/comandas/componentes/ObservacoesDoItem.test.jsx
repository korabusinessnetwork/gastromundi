// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { semObservacao } from "@/features/comandas/regras/observacaoDoItem";
import BotaoDeObservacao from "./BotaoDeObservacao";
import ObservacoesDoItem from "./ObservacoesDoItem";

/**
 * Rodada 343: o Obs. é um só, na Frente de Caixa e no celular do garçom. O caminho inteiro está nos testes das duas
 * telas; aqui, o que elas não enxergam: o tamanho do toque e da letra, que o jsdom não desenha, e o teclado que abre.
 */
const CHOPE = { id: 1, name: "Chope", price: 13, qty: 1 };
const semComentarios = (caminho) => readFileSync(join(__dirname, caminho), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = semComentarios("ObservacoesDoItem.css");
const regra = (seletor) => css.slice(css.indexOf(`${seletor} {`)).match(/\{([^}]*)\}/)[1];

describe("os alvos do Obs. têm 44 px, nas duas telas", () => {
  it.each([".botao-de-observacao", ".observacao-do-item__tirar", ".observacao-do-item__confirmar", ".observacao-do-item__resposta"])("%s", (seletor) => {
    expect(regra(seletor)).toMatch(/min-width: var\(--tap-min\);/);
    expect(regra(seletor)).toMatch(/min-height: var\(--tap-min\);/);
  });

  // Confirmada no toque em outro botão, a etiqueta entra no lugar do campo: com outra altura, a lista andaria
  // embaixo do dedo, e o toque cairia ao lado.
  it("o campo e a etiqueta de uma linha têm a mesma altura", () => {
    expect(regra(".observacao-do-item,\n.observacao-do-item__campo")).toMatch(/min-height: calc\(var\(--tap-min\) \+ 2px\);/);
  });

  it("no celular a letra do campo tem 16 px, senão o Safari dá zoom", () => {
    expect(semComentarios("../../../pages/MobilePage.css")).toMatch(/\.mobile-page input,[^{]*\{\s*font-size: max\(16px, var\(--fs-base\)\);/);
    // A regra do campo não pode ganhar da do celular.
    expect(regra(".observacao-do-item__entrada")).not.toMatch(/!important/);
  });
});

describe("o teclado do celular não tapa o campo", () => {
  it("a tela encolhe quando ele abre, e a lista desce até o campo e o botão de confirmar", () => {
    const desceu = vi.fn();
    Element.prototype.scrollIntoView = desceu;
    try {
      const nada = () => {};
      const { rerender } = render(<ObservacoesDoItem item={CHOPE} escrevendo="" onEscrever={nada} onConfirmar={nada} onDesistir={nada} onTirar={nada} />);
      const linha = screen.getByRole("textbox").parentElement;
      expect(linha).toContainElement(screen.getByRole("button", { name: "Confirmar" }));
      expect(desceu.mock.contexts).toEqual([linha]);
      fireEvent(window, new Event("resize"));
      expect(desceu.mock.contexts).toEqual([linha, linha]);
      expect(desceu).toHaveBeenLastCalledWith({ block: "nearest" });
      rerender(<ObservacoesDoItem item={CHOPE} onEscrever={nada} onConfirmar={nada} onDesistir={nada} onTirar={nada} />);
      fireEvent(window, new Event("resize"));
      expect(desceu).toHaveBeenCalledTimes(2);
    } finally { delete Element.prototype.scrollIntoView; }
  });
});

describe("o botão", () => {
  it("fica aceso quando o item tem observação, ou está ganhando uma", () => {
    const { rerender } = render(<BotaoDeObservacao item={CHOPE} onAbrir={() => {}} />);
    const botao = screen.getByRole("button", { name: "Adicionar observação em Chope" });
    expect(botao).not.toHaveClass("botao-de-observacao--ativo");
    rerender(<BotaoDeObservacao item={{ ...CHOPE, obs: ["sem gelo"] }} onAbrir={() => {}} />);
    expect(botao).toHaveClass("botao-de-observacao--ativo");
    rerender(<BotaoDeObservacao item={CHOPE} escrevendo="" onAbrir={() => {}} />);
    expect(botao).toHaveClass("botao-de-observacao--ativo");
    // A cor do aceso não pode perder para a do botão, como acontecia na Frente de Caixa.
    expect(css.indexOf(".botao-de-observacao--ativo {")).toBeGreaterThan(css.indexOf(".botao-de-observacao {"));
  });
});

// Rodada 349 (decisão do dono de 2026-12-30): no pedido da mesa, a observação do cliente saía com um toque, ao lado do
// texto dela, e pode ser alergia. O xis passa a perguntar, na própria etiqueta.
describe("tirar a observação na linha do pedido da mesa pergunta antes", () => {
  const DA_MESA = { ...CHOPE, _key: "m1", obs: ["sem amendoim, alergia"], pedidoDaMesa: "ped1" };
  const nada = () => {};
  const montar = (item = DA_MESA) => {
    const onTirar = vi.fn();
    const tela = (props) => (
      <>
        <ObservacoesDoItem item={item} onEscrever={nada} onConfirmar={nada} onDesistir={nada} onTirar={onTirar} {...props} />
        <button type="button">Outro lugar</button>
      </>
    );
    const { rerender } = render(tela());
    return { onTirar, mudar: (props) => rerender(tela(props)) };
  };
  const xis = (obs) => screen.queryByRole("button", { name: `Tirar observação ${obs}` });
  const pergunta = () => screen.queryByRole("group");
  const tocar = (nome) => userEvent.click(screen.getByRole("button", { name: nome }));
  const perguntar = (obs = "sem amendoim, alergia") => tocar(`Tirar observação ${obs}`);

  it("o xis não tira: a etiqueta vira a pergunta, com a observação à vista e o Deixar com o foco", async () => {
    const { onTirar } = montar();
    const oXis = xis("sem amendoim, alergia");
    await perguntar();
    expect(onTirar).not.toHaveBeenCalled();
    expect(pergunta()).toHaveAccessibleName("Tirar “sem amendoim, alergia” do pedido do cliente?");
    expect(xis("sem amendoim, alergia")).toBeNull();
    // Nada por cima da tela.
    expect(screen.queryByRole("dialog")).toBeNull();
    // O xis ficava no canto direito: o segundo toque sem querer cai no Deixar, e a tecla Enter também.
    expect([...pergunta().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Tirar", "Deixar"]);
    expect(screen.getByRole("button", { name: "Deixar" })).toHaveFocus();
    // Nem o botão do xis vira o Tirar: o leitor de tela continua no botão que tocou.
    expect(screen.getByRole("button", { name: "Tirar" })).not.toBe(oXis);
    // Tocar no texto, para ler, não responde.
    await userEvent.click(screen.getByText("“sem amendoim, alergia”"));
    expect(pergunta()).not.toBeNull();
  });

  it("Tirar tira aquela observação, uma vez", async () => {
    const { onTirar } = montar({ ...DA_MESA, obs: ["sem gelo", "copo alto"] });
    await perguntar("copo alto");
    // A outra continua com o xis dela.
    expect(xis("sem gelo")).toBeInTheDocument();
    await tocar("Tirar");
    expect(onTirar.mock.calls).toEqual([[1]]);
    expect(pergunta()).toBeNull();
  });

  it.each([
    ["Deixar", () => tocar("Deixar")],
    ["a tecla Esc", () => userEvent.keyboard("{Escape}")],
    ["o toque em outro lugar", () => tocar("Outro lugar")],
    ["o segundo toque no lugar do xis", () => userEvent.keyboard("{Enter}")],
  ])("%s deixa a observação como estava, e a etiqueta volta", async (_como, deixar) => {
    const { onTirar } = montar();
    await perguntar();
    await deixar();
    expect(pergunta()).toBeNull();
    expect(xis("sem amendoim, alergia")).toBeInTheDocument();
    expect(onTirar).not.toHaveBeenCalled();
  });

  // Ajuste 1 da revisão: o foco caía no corpo da página, e quem usa o teclado recomeçava do alto da tela.
  it.each([
    ["Deixar", () => tocar("Deixar")],
    ["a tecla Esc", () => userEvent.keyboard("{Escape}")],
  ])("%s devolve o foco ao xis daquela etiqueta", async (_como, deixar) => {
    montar({ ...DA_MESA, obs: ["sem gelo", "copo alto", "com limão"] });
    await perguntar("copo alto");
    const focar = vi.spyOn(HTMLElement.prototype, "focus");
    await deixar();
    expect(xis("copo alto")).toHaveFocus();
    // Sem rolar a lista, que acabou de receber o toque.
    expect(focar).toHaveBeenLastCalledWith({ preventScroll: true });
    focar.mockRestore();
  });

  it("o toque em outro lugar deixa o foco onde a pessoa tocou", async () => {
    montar();
    await perguntar();
    await tocar("Outro lugar");
    expect(pergunta()).toBeNull();
    expect(screen.getByRole("button", { name: "Outro lugar" })).toHaveFocus();
  });

  // O toque em outro lugar já escolheu o botão quando a pergunta fecha: antes disso a lista andaria embaixo do dedo.
  it("o dedo que encosta em outro lugar ainda não a fecha, só o toque completo", async () => {
    montar();
    await perguntar();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outro lugar" }));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Outro lugar" }));
    expect(pergunta()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Outro lugar" }));
    expect(pergunta()).toBeNull();
  });

  it("uma de cada vez: o xis da outra passa a pergunta para ela", async () => {
    const { onTirar } = montar({ ...DA_MESA, obs: ["sem gelo", "copo alto"] });
    await perguntar("sem gelo");
    await perguntar("copo alto");
    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(pergunta()).toHaveAccessibleName("Tirar “copo alto” do pedido do cliente?");
    expect(xis("sem gelo")).toBeInTheDocument();
    expect(onTirar).not.toHaveBeenCalled();
  });

  // A observação, e não a posição: a lista muda com a pergunta aberta, e o Tirar não pode acertar a vizinha.
  it("a lista de observações muda com a pergunta aberta: ela segue a dela, e some se a dela saiu", async () => {
    const { onTirar, mudar } = montar({ ...DA_MESA, obs: ["copo alto", "sem gelo", "com limão"] });
    await perguntar("sem gelo");
    mudar({ item: { ...DA_MESA, obs: ["sem gelo", "com limão"] } });
    expect(pergunta()).toHaveAccessibleName("Tirar “sem gelo” do pedido do cliente?");
    await tocar("Tirar");
    expect(onTirar.mock.calls).toEqual([[0]]);

    await perguntar("com limão");
    mudar({ item: { ...DA_MESA, obs: ["sem gelo"] } });
    expect(pergunta()).toBeNull();
    // A mesma observação, escrita de novo, não volta já perguntando.
    mudar({ item: { ...DA_MESA, obs: ["sem gelo", "com limão"] } });
    expect(pergunta()).toBeNull();
    expect(onTirar).toHaveBeenCalledTimes(1);
  });

  it("com duas iguais, pergunta na que foi tocada", async () => {
    const { onTirar } = montar({ ...DA_MESA, obs: ["sem gelo", "copo alto", "sem gelo"] });
    await userEvent.click(screen.getAllByRole("button", { name: "Tirar observação sem gelo" })[1]);
    expect(screen.getAllByRole("button", { name: /^Tirar observação/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Tirar observação sem gelo", "Tirar observação copo alto"]);
    await tocar("Tirar");
    expect(onTirar.mock.calls).toEqual([[2]]);
  });

  it("o pedido começou a ser gravado: vale como Deixar, e não volta perguntando", async () => {
    const { onTirar, mudar } = montar();
    await perguntar();
    mudar({ travado: true });
    expect(pergunta()).toBeNull();
    expect(xis("sem amendoim, alergia")).toBeDisabled();
    mudar();
    expect(pergunta()).toBeNull();
    expect(xis("sem amendoim, alergia")).toBeEnabled();
    expect(onTirar).not.toHaveBeenCalled();
  });

  it("na linha da própria pessoa continua saindo com um toque", async () => {
    const { onTirar } = montar({ ...DA_MESA, pedidoDaMesa: undefined });
    await perguntar();
    expect(pergunta()).toBeNull();
    expect(onTirar.mock.calls).toEqual([[0]]);
  });

  it("o texto do cliente é sempre texto, e não vai em rótulo que o relatório de erros guarda", async () => {
    const MALICIOSA = "<img src=x onerror=alert(1)>";
    montar({ ...DA_MESA, obs: [MALICIOSA] });
    await perguntar(MALICIOSA);
    expect(pergunta()).toHaveTextContent(`Tirar “${MALICIOSA}” do pedido do cliente?`);
    expect(pergunta().querySelector("img")).toBeNull();
    // O Sentry escreve na migalha do toque o rótulo do botão e o de quem está em volta dele.
    for (const el of [pergunta(), ...pergunta().querySelectorAll("*")]) {
      for (const rotulo of ["aria-label", "name", "title", "alt"]) expect(el).not.toHaveAttribute(rotulo);
    }
  });

  it("cortada pelo fim da lista, a lista desce até ela inteira", async () => {
    const desceu = vi.fn();
    Element.prototype.scrollIntoView = desceu;
    try {
      montar();
      await perguntar();
      expect(desceu.mock.contexts).toEqual([pergunta()]);
      expect(desceu).toHaveBeenLastCalledWith({ block: "nearest" });
    } finally { delete Element.prototype.scrollIntoView; }
  });
});

// Ajuste 1 da revisão da rodada 349. No celular o carrinho é preso embaixo e tem a altura do conteúdo: a etiqueta que sumia
// no Tirar trazia a lixeira e o menos do mesmo item para onde ele estava, e o toque duplo levava também o item do cliente. O
// jsdom não desenha: aqui se cobra que o lugar fica, da mesma altura e sem botão. Onde o dedo cai foi medido no Chrome (spec).
describe("a observação tirada segura o lugar dela, e o segundo toque do mesmo gesto não acha nada", () => {
  const DA_MESA = { ...CHOPE, obs: ["sem gelo", "copo alto", "com limão"], pedidoDaMesa: "ped1" };
  const DA_PESSOA = { ...DA_MESA, pedidoDaMesa: undefined };
  const nada = () => {};
  function Linha({ inicial }) {
    const [item, setItem] = useState(inicial);
    return <ObservacoesDoItem item={item} onEscrever={nada} onConfirmar={nada} onDesistir={nada} onTirar={(n) => setItem((i) => semObservacao(i, n))} />;
  }
  /** O item no meio da lista, com outro embaixo, e a tela em volta dela, como nas duas telas. */
  const Tela = ({ item }) => <><ul><li><Linha inicial={item} /></li><li><button type="button">Mais do outro item</button></li></ul><button type="button">Fora da lista</button></>;
  /** O que está na tela, de cima para baixo. */
  const naTela = () => [...document.querySelectorAll(".observacao-do-item")].map((e) => e.querySelector(".observacao-do-item__texto").textContent);
  const clicar = (nome) => fireEvent.click(screen.getByRole("button", { name: nome }));
  const tirar = (obs) => { clicar(`Tirar observação ${obs}`); if (screen.queryByRole("group")) clicar("Tirar"); };
  const passar = (ms) => act(() => { vi.advanceTimersByTime(ms); });
  const comRelogio = (item, conferir) => {
    vi.useFakeTimers();
    // Cada observação com a sua altura, como na tela: a pergunta é a mais alta.
    const altura = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function () { return this.matches("[role=group]") ? 84 : 46; });
    try { render(<Tela item={item} />); conferir(); } finally { altura.mockRestore(); vi.useRealTimers(); }
  };

  it.each([["do cliente, pelo Tirar", DA_MESA, "84px"], ["da pessoa, pelo xis", DA_PESSOA, "46px"]])("na linha %s: no mesmo lugar, da altura que tinha, sem botão", (_de, item, altura) => {
    comRelogio(item, () => {
      tirar("copo alto");
      expect(naTela()).toEqual(["sem gelo", "Observação tirada", "com limão"]);
      const lugar = screen.getByText("Observação tirada").parentElement;
      expect(lugar.querySelector("button")).toBeNull();
      expect(lugar.style.getPropertyValue("--altura-que-tinha")).toBe(altura);
      expect(regra(".observacao-do-item--tirada")).toMatch(/height: var\(--altura-que-tinha\);/);
      clicar("Fora da lista");
      expect(naTela()).toEqual(["sem gelo", "com limão"]);
    });
  });

  // Ajuste 2 da revisão. O lugar fechava sozinho 700 ms depois, no ritmo de quem faz dois cliques seguidos de propósito: o item
  // de baixo subia com a pessoa já mirando, e o clique caía na lixeira dele.
  it("a lista não anda sozinha, nem com o que a pessoa faz nela: nem o tempo, nem o mouse, nem o toque em outro item", () => {
    comRelogio(DA_PESSOA, () => {
      tirar("copo alto");
      const fica = () => expect(naTela()).toEqual(["sem gelo", "Observação tirada", "com limão"]);
      for (const ms of [700, 100, 100, 100, 60000]) { passar(ms); fica(); }
      fireEvent.pointerMove(document.body, { pointerType: "mouse" });
      fica();
      fireEvent.pointerDown(screen.getByRole("button", { name: "Mais do outro item" }));
      clicar("Mais do outro item");
      passar(60000);
      fica();
    });
  });

  // No começo do toque, a folha do celular encolheria com o dedo na tela, e ele erraria o botão que tocou.
  it("fecha no fim do toque fora da lista, e não no começo", () => {
    comRelogio(DA_MESA, () => {
      tirar("copo alto");
      fireEvent.pointerDown(screen.getByRole("button", { name: "Fora da lista" }));
      expect(naTela()).toContain("Observação tirada");
      clicar("Fora da lista");
      expect(naTela()).toEqual(["sem gelo", "com limão"]);
    });
  });

  it.each([
    ["de baixo para cima", ["copo alto", "sem gelo", "com limão"], ["Observação tirada", "Observação tirada", "com limão"]],
    ["de cima para baixo", ["sem gelo", "com limão", "copo alto"], ["Observação tirada", "copo alto", "Observação tirada"]],
  ])("tiradas em seguida, %s: cada uma segura o seu lugar, e a que fica não sai do dela", (_ordem, [primeira, segunda, ultima], ficou) => {
    comRelogio(DA_MESA, () => {
      tirar(primeira);
      tirar(segunda);
      expect(naTela()).toEqual(ficou);
      tirar(ultima);
      expect(naTela()).toEqual(["Observação tirada", "Observação tirada", "Observação tirada"]);
      clicar("Fora da lista");
      expect(naTela()).toEqual([]);
    });
  });
});
