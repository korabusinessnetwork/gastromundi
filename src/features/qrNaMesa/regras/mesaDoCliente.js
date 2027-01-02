// A página que o cliente abre pelo QR Code da mesa (rodada 301): o cardápio por
// categoria, e o que ela diz depois de cada toque. Quem lê é o cliente final, sem
// ninguém para explicar: nenhuma palavra do sistema ("comanda", "caixa") aparece.
import { normalizarTexto } from "@/features/importacao/regras/planilha";
import { isErroDeRede } from "@/lib/offline/rede";

const NAO_DEU = "Não deu para avisar agora. Toque de novo ou acene para o garçom.";

/**
 * O cardápio agrupado, `[[categoria, itens], ...]`, na ordem em que veio do banco.
 * A busca olha o nome, a descrição e o que vem no combo, sem acento nem maiúscula.
 */
export function porCategoria(itens, busca = "") {
  const termo = normalizarTexto(busca);
  const grupos = new Map();
  for (const item of itens ?? []) {
    if (termo) {
      const texto = [item.nome, item.descricao, ...(item.inclui ?? []).map((i) => i.nome)].filter(Boolean).join(" ");
      if (!normalizarTexto(texto).includes(termo)) continue;
    }
    if (!grupos.has(item.categoria)) grupos.set(item.categoria, []);
    grupos.get(item.categoria).push(item);
  }
  return [...grupos.entries()];
}

/** As categorias do cardápio, com quantos produtos há em cada uma, para o dono escolher. */
export function categoriasDoCardapio(itens) {
  return porCategoria(itens).map(([nome, lista]) => ({ nome, quantos: lista.length }));
}

const SITUACOES = {
  garcom: {
    esperando: ["O garçom foi avisado", "Já vamos até a sua mesa. Não precisa chamar de novo."],
    demorou: ["O garçom foi avisado", "Se ninguém veio ainda, toque em Chamar de novo."],
    atendido: ["Seu chamado foi visto", "O garçom já vem até a sua mesa."],
  },
  conta: {
    esperando: ["A conta foi pedida", "Já vamos levar até a sua mesa. Se demorar, chame o garçom."],
    demorou: ["A conta foi pedida", "Se ninguém veio ainda, toque em Pedir a conta."],
    atendido: ["Seu pedido da conta foi visto", "Já estamos indo até a sua mesa."],
    cancelado: ["O pedido da conta foi cancelado", "Se ainda quiser a conta, chame o garçom."],
  },
};

/**
 * O que aconteceu, a hora e o que esperar. null quando não há nada a dizer. Com
 * `podeInsistir`, ninguém respondeu e o botão já se soltou: a frase não promete mais.
 */
export function textoDaSituacao(motivo, situacao, podeInsistir = false) {
  const estado = situacao?.estado;
  const texto = SITUACOES[motivo][estado === "esperando" && podeInsistir ? "demorou" : estado];
  return texto ? { titulo: `${texto[0]} às ${situacao.hora}`, detalhe: texto[1] } : null;
}

/** O caixa está fechado: quem diz isso é a situação da mesa, e o toque não repete. */
export const FECHADO = "O atendimento está fechado agora.";

const RESULTADOS = {
  avisado: "",
  ja_avisado: "",
  aguarde: "",
  sem_pedido: "Ainda não há nenhum pedido nesta mesa. Se você já pediu, chame o garçom.",
  fechado: "",
  muitos: "Muitos chamados saíram deste lugar nos últimos minutos. Acene para o garçom, por favor.",
};

/** Vazio quando a situação da mesa já conta o que aconteceu. */
export function textoDoResultado(resultado) {
  return Object.hasOwn(RESULTADOS, resultado) ? RESULTADOS[resultado] : NAO_DEU;
}

/** O toque que não chegou ao banco. Nunca diz que avisou. */
export function textoDaFalha(error) {
  return isErroDeRede(error)
    ? "Sem internet, o aviso não chegou. Confira a conexão e toque de novo, ou acene para o garçom."
    : NAO_DEU;
}

/**
 * Quando cada botão volta a valer, no relógio deste aparelho. O banco manda quantos
 * segundos faltam, e não a hora: o relógio do celular do cliente pode estar errado.
 */
export function liberadoEm(situacao, agora = Date.now()) {
  const libera = {};
  for (const motivo of ["garcom", "conta"]) {
    const falta = situacao?.[motivo]?.de_novo_em;
    if (falta > 0) libera[motivo] = agora + falta * 1000;
  }
  return libera;
}

const ROTULOS = {
  garcom: { normal: "Chamar o garçom", esperando: "Garçom avisado", deNovo: "Chamar de novo" },
  conta: { normal: "Pedir a conta", esperando: "Conta pedida", deNovo: "Pedir a conta" },
};

/**
 * O que está escrito no botão, e se ele pode ser tocado. Sem resposta, ele se solta
 * depois do tempo que o banco mandou: o garçom costuma ir à mesa sem tocar em "Já vou".
 * `de_novo_em` nulo é a conta que está na lista do caixa, e essa espera a resposta.
 */
export function botaoDaMesa(motivo, situacao, libera, agora = Date.now()) {
  const rotulos = ROTULOS[motivo];
  const daMesa = situacao?.[motivo];
  const cedo = (libera[motivo] ?? 0) > agora;
  if (daMesa?.estado === "esperando" && (cedo || daMesa.de_novo_em == null)) return { rotulo: rotulos.esperando, travado: true };
  return { rotulo: daMesa ? rotulos.deNovo : rotulos.normal, travado: !situacao?.atendendo || cedo };
}
