// ── Quando duas linhas viram uma na comanda de destino (rodada 342, TD118) ──
// Uma regra só, para a Frente de Caixa e para o banco (junta_na_transferencia, migration 20270521), que
// faz a transferência do celular. Os casos de prova são os mesmos nos dois lados
// (`juntarNaTransferencia.casos.js`).
//
// É mais estreita que a `mesmaLinha`, de quem soma no carrinho: ali a pessoa acabou de escolher o item, e
// aqui os dois já foram lançados, cada um com o preço e a observação que tinha. O Pão "sem glúten" dentro
// da linha do Pão perderia a observação, e pode ser alergia; e juntar dois preços trocaria o valor da conta.

import { mesmaLinha } from "@/features/comandas/regras/linhaDoCarrinho";

const observacoes = ({ obs }) => JSON.stringify([...new Set([obs ?? []].flat().filter(Boolean))].sort());
const preco = ({ price }) => Number(price ?? 0);

/**
 * O item que chega pode somar na linha que já está na comanda de destino: o mesmo produto, combo e
 * escolhas, o mesmo dono (o pedido da mesa e o da equipe), o mesmo preço e as mesmas observações.
 *
 * @param {object} chega
 * @param {object} jaLa
 * @returns {boolean}
 */
export const podeJuntarNaTransferencia = (chega, jaLa) =>
  mesmaLinha(chega, jaLa)
  // Sem produto do cadastro, o que diz qual é o item é o nome.
  && ((chega.id ?? null) !== null || chega.name === jaLa.name)
  && preco(chega) === preco(jaLa)
  && observacoes(chega) === observacoes(jaLa);
