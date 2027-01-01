// O aviso da transferência que não aconteceu (rodada 348, ajuste 3 da revisão): os cartões, e o que ele diz. Ela foi feita
// sem internet, e a comanda de destino fechou em outro aparelho antes de a fila subir, ou o banco não aceitou os itens nela
// (`recusada`). O que muda na fila está em `transferenciaNaFila.js`; onde os itens estão (`ondeEstao`) foi conferido no banco, em `dados/comandaQueSaiu.js`.
import { deQuemE } from "@/features/comandas/regras/deQuemEAComanda";
import { naoEntrou } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

/**
 * As transferências guardadas do estabelecimento da sessão, um cartão para cada uma, na forma de `pedidosGuardados`.
 *
 * @param {object[]} ops a fila deste aparelho
 * @param {string|null|undefined} tenant
 * @returns {object[]} `fora`: os itens não estão em conta nenhuma, e alguém precisa decidir. Nos outros não há o que
 *   lançar, só o que saber
 */
export function transferenciasGuardadas(ops, tenant) {
  if (!tenant || !Array.isArray(ops)) return [];
  return ops.filter((op) => naoEntrou(op) && op.transferencia && op.__tenant === tenant).map((op) => {
    const { linhas = [], naoSabe = false, tentadas = [], ondeEstao = "fora", recusada = false, cobradaAqui = false, levadosPara = null } = op.naoEntrou ?? {};
    const { de, para } = op.transferencia;
    return {
      chave: op.uid, comanda: para.comanda, mesa: para.mesa, apelido: para.apelido, de, para, ondeEstao, recusada, cobradaAqui, levadosPara, fora: ["fora", "nenhuma"].includes(ondeEstao), naoSabe, tentadas,
      transferencia: op.transferencia,
      // Já tinham sido lançados na origem: o papel deles não sai outra vez.
      pedidos: [{ uid: op.uid, em: op.enfileiradaEm ?? null, por: op.lancadoPor ?? null, noPapel: true, linhas }],
    };
  });
}

export const tituloDasTransferencias = (n) => (n === 1 ? "Uma transferência não aconteceu" : `${n} transferências não aconteceram`);
export const seloDasTransferencias = (n) => (n === 1 ? "1 transferência não aconteceu" : `${n} transferências não aconteceram`);

/** Os itens também foram contados em outra comanda, por este aparelho: só a pessoa sabe em qual conta eles valem. */
function ondeMaisEstao({ para, cobradaAqui = false, levadosPara = null }) {
  const destino = rotuloNaFrase(para.comanda);
  if (cobradaAqui) return ` A ${destino} já foi cobrada neste aparelho com eles na conta: confira se já foram pagos antes de cobrar de novo.`;
  if (levadosPara) return ` Este aparelho já tinha levado itens destes da ${destino} para a ${rotuloNaFrase(levadosPara)}: confira em qual comanda eles ficam antes de cobrar.`;
  return "";
}

function oQueHouve({ de, para, ondeEstao, recusada = false }) {
  const [origem, destino] = [rotuloNaFrase(de.comanda), rotuloNaFrase(para.comanda)];
  const qual = `A transferência da ${origem} para a ${destino}`;
  const EM_OUTRO = "em outro aparelho";
  const porque = recusada ? `o sistema não conseguiu pôr os itens na ${destino}` : `a ${destino} já tinha sido fechada ${EM_OUTRO}`;
  const asDuas = recusada ? `${porque}, e a ${origem} já tinha sido fechada ${EM_OUTRO}` : `as duas já tinham sido fechadas ${EM_OUTRO}`;
  if (ondeEstao === "aberta") return `${qual} não aconteceu: ${porque}. Os itens continuam na ${origem}.`;
  if (ondeEstao === "fechada") return `${qual} não aconteceu: ${asDuas}. Os itens ficaram na ${origem}, e não é preciso lançar de novo.`;
  if (ondeEstao === "conferir") return `${qual} não aconteceu: ${porque}. Nada saiu da ${origem} por aqui, mas os itens não estão mais nela. Confira antes de lançar de novo.`;
  if (ondeEstao === "nenhuma") return `${qual} não aconteceu: ${asDuas}${recusada ? ". Estes" : ", e estes"} itens não estão em nenhuma delas. Eles podem já ter ido para a cozinha.`;
  return `${qual} não terminou: ${porque}, e os itens já tinham saído da ${origem}. Eles já tinham sido lançados, e podem já ter ido para a cozinha.`;
}

/** O que houve, onde os itens estão, e o que fazer. */
export function textoDaTransferencia(cartao) {
  const transfira = cartao.recusada && cartao.ondeEstao === "aberta" ? " Se precisar, transfira de novo." : "";
  return `${oQueHouve(cartao)}${ondeMaisEstao(cartao) || transfira}`;
}

export const naoSabeSeEntraram = ({ para, fora }) =>
  `Não dá para saber ao certo se eles já tinham entrado na ${rotuloNaFrase(para.comanda)}. Confira antes de ${fora ? "pôr de volta" : "cobrar"}.`;
/** Tirar item da conta é cancelamento, com senha: aqui não há um botão para isso. */
export const PARA_NAO_COBRAR = "Se não são mais para cobrar, ponha de volta e cancele com a senha do gerente ou do administrador.";
/** Quem transfere pela Frente de Caixa é o caixa ou a gerência, e o garçom pode entrar no aparelho depois deles. */
export const CHAME_QUEM_RESOLVE = "Avise o caixa ou o gerente.";
export const textoDePorDeVolta = ({ de }) => `Pôr de volta na ${rotuloNaFrase(de.comanda)}`;
export const textoDeLancarNoDestino = ({ para }) => `Lançar na ${rotuloNaFrase(para.comanda)} de novo`;

/**
 * O que vai acontecer se a pessoa confirmar.
 *
 * @param {string} comanda
 * @param {object|null} aberta a comanda aberta com este número, como está no banco
 */
export function textoDaSituacaoDosItens(comanda, aberta, agora) {
  const qual = rotuloNaFrase(comanda);
  if (!aberta) return `A ${qual} não está aberta agora. Ela abre de novo, só com estes itens.`;
  return `A ${qual} está aberta agora: ${deQuemE(aberta, agora)}. Os itens vão para ela. Se ela já é de outro cliente, toque em Voltar.`;
}
