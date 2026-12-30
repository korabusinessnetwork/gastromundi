// De quem é a comanda aberta com um número (rodada 348). O número é do cartão de papel, e o cliente seguinte pode já
// estar com ele: antes de um pedido entrar nela, a pessoa lê a mesa, o nome, quantos itens tem, a hora e quem abriu.
import { contarUnidades } from "@/features/comandas/regras/comandaItens";
import { diaLocalISO, fusoDoEstabelecimento, hojeLocalISO } from "@/utils/datas";

/** "às 14:32", ou "em 29/12, às 14:32" quando foi em outro dia. Vazio sem a hora. */
export function quandoFoi(iso, agora = Date.now()) {
  const instante = Date.parse(iso ?? "");
  if (!Number.isFinite(instante)) return "";
  const escrever = (opcoes) => new Intl.DateTimeFormat("pt-BR", { timeZone: fusoDoEstabelecimento(), ...opcoes }).format(instante);
  const hora = `às ${escrever({ hour: "2-digit", minute: "2-digit" })}`;
  return diaLocalISO(new Date(instante)) === hojeLocalISO(agora) ? hora : `em ${escrever({ day: "2-digit", month: "2-digit" })}, ${hora}`;
}

/** 0.35 vira "0,35". */
export const quantidadeEmTexto = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");

/**
 * "mesa 8, Ana, 2 itens, aberta às 14:32 por Rui"
 *
 * @param {object} aberta a comanda como está no banco
 */
export function deQuemE(aberta, agora) {
  const n = contarUnidades(aberta.items);
  return [
    aberta.mesa ? `mesa ${aberta.mesa}` : "", aberta.apelido, `${quantidadeEmTexto(n)} ${n === 1 ? "item" : "itens"}`,
    ["aberta", quandoFoi(aberta.created_at, agora), aberta.garcom ? `por ${aberta.garcom}` : ""].filter(Boolean).join(" "),
  ].filter(Boolean).join(", ");
}
