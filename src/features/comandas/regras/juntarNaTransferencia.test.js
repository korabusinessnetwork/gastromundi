import { describe, it, expect } from "vitest";
import { mesmaLinha } from "./linhaDoCarrinho";
import { podeJuntarNaTransferencia } from "./juntarNaTransferencia";
import { CASOS_DA_JUNCAO } from "./juntarNaTransferencia.casos";

// TD118 (rodada 342): o Pão "sem glúten" escrito no caixa, transferido para uma comanda que já tem Pão,
// perdia a observação. Pode ser alergia.
describe("podeJuntarNaTransferencia, uma linha só no destino", () => {
  it.each(CASOS_DA_JUNCAO)("%s", (_caso, chega, jaLa, junta) => {
    const [a, b] = [JSON.parse(chega), JSON.parse(jaLa)];
    expect(podeJuntarNaTransferencia(a, b)).toBe(junta);
    expect(podeJuntarNaTransferencia(b, a)).toBe(junta);
  });

  it("não muda a regra de quem soma no carrinho: ali a linha sem o preço e a observação iguais continua a mesma", () => {
    expect(mesmaLinha({ id: 1, price: 9, obs: ["sem glúten"] }, { id: 1, price: 8 })).toBe(true);
  });
});
