import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * TD026: o título da janela "Desconto / Acréscimo" era `#fff` cravado, e num
 * tema claro sumia (branco sobre o fundo branco da janela). Cor de título vem
 * do tema do estabelecimento (`--gm-*`, decisão 023), nunca de cor literal.
 *
 * Lê o CSS pelo caminho: se o arquivo mudar de lugar, o teste tem de reprovar,
 * nunca passar calado.
 */
const CSS = readFileSync(join(__dirname, "..", "CheckoutView.css"), "utf8");

function corDaRegra(seletor) {
  const regra = CSS.match(new RegExp(`(^|\\n)${seletor.replace(".", "\\.")}\\s*\\{([^}]*)\\}`));
  expect(regra, `regra ${seletor} não encontrada em CheckoutView.css`).not.toBeNull();
  const cor = regra[2].match(/(^|[;\s])color:\s*([^;]+);/);
  expect(cor, `regra ${seletor} sem color`).not.toBeNull();
  return cor[2].trim();
}

describe("títulos das janelas do pagamento seguem o tema (TD026)", () => {
  it.each([".ajuste__titulo", ".remocao__titulo"])("%s usa cor do tema", (seletor) => {
    expect(corDaRegra(seletor)).toMatch(/^var\(--gm-[a-z-]+\)$/);
  });
});
