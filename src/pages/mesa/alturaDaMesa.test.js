import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Rodada 301, ajuste 2: com dois avisos na tela e o teclado aberto no Android, sobravam
 * 111 px para o cabeçalho, a busca e os resultados, e a busca não mostrava produto
 * nenhum. jsdom não faz layout: a medida, em 360 x 380, foi feita no Chrome (o spec tem
 * os números), e aqui se cobram as pontas que a sustentam.
 */
const ler = (nome) => readFileSync(join(__dirname, nome), "utf8");
const PAGINA = ler("MesaPage.css");
/** O corpo da regra, a partir de onde ela começa. */
const corpo = (css, abertura, de = 0) => {
  const i = css.indexOf(abertura, de);
  return i < 0 ? "" : css.slice(i + abertura.length, css.indexOf("}", i));
};
const variaveis = (texto) => Object.fromEntries([...texto.matchAll(/(--mesa-[\w-]+):\s*([^;]+);/g)].map((m) => m.slice(1)));

describe("a página da mesa na tela baixa", () => {
  const baixa = variaveis(corpo(PAGINA, ".mesa-publica {", PAGINA.indexOf("@media (max-height: 520px)")));
  const buscando = variaveis(corpo(PAGINA, ".mesa-publica--buscando {"));

  it("os avisos ficam em uma linha e os botões mais baixos, sem passar do mínimo para o dedo", () => {
    expect(baixa).toMatchObject({ "--mesa-detalhe": "none", "--mesa-botao": "var(--tap-min)" });
    expect(ler("BotoesDaMesa.css")).toMatch(/\.botoes-mesa__detalhe \{\s*display: var\(--mesa-detalhe\);/);
    expect(ler("BotoesDaMesa.css")).toMatch(/min-height: var\(--mesa-botao\);/);
    expect(ler("BotoesDaMesa.jsx")).toMatch(/<strong>\{texto\.titulo\}<\/strong> <span className="botoes-mesa__detalhe">/);
  });

  it("com a busca em foco é a mesma coisa, porque o teclado do iPhone cobre a página sem a encolher", () => {
    expect(buscando).toEqual(baixa);
  });

  // O campo perde o foco no começo do toque, e o clique só vem no fim: com a regra presa
  // ao foco, a página crescia no meio e o botão saía de debaixo do dedo (ajuste 3).
  it("o tamanho da página não depende do foco, e sim da classe que espera o toque terminar", () => {
    const regras = PAGINA.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(regras).not.toMatch(/:focus|:has\(/);
  });

  it("a página encolhe com o teclado no Android", () => {
    expect(readFileSync(join(process.cwd(), "index.html"), "utf8")).toMatch(/interactive-widget=resizes-content/);
    expect(PAGINA).toMatch(/height: 100dvh/);
  });

  it("o aviso de versão nova não cobre os dois botões", () => {
    expect(corpo(PAGINA, ".mesa-publica ~ .aviso-versao {")).toMatch(/top: [^;]+;\s*bottom: auto;/);
  });
});
