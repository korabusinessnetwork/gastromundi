import { metodoUsaTef } from "./tef";

/**
 * O Pix do estabelecimento passa pela maquininha? Com o add-on de TEF ligado e
 * o Pix marcado em Configurações, quem mostra o QR Code e recebe é a
 * maquininha. O caixa não mostra outro, para o cliente não pagar duas vezes.
 *
 * @param {{ tefLigado?: boolean, metodosTef?: string[]|null }} p
 */
export function pixNaMaquininha({ tefLigado, metodosTef }) {
  return Boolean(tefLigado) && metodoUsaTef("pix", metodosTef);
}
