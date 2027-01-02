import { describe, it, expect } from "vitest";
import { textoDaTransferencia, transferenciasGuardadas } from "./avisoDaTransferencia";

// O que o quadro diz (rodada 348). Nas telas, em src/features/comandas/transferenciaQueNaoAconteceu.test.jsx.
const [de, para] = [{ id: "c5", comanda: "5" }, { id: "c6", comanda: "6" }];

// Segundo ajuste da revisão: a comanda que ia receber está aberta, e foi o banco que não aceitou os itens.
describe("o banco recusou os itens no destino", () => {
  const dizer = (ondeEstao) => textoDaTransferencia({ de, para, ondeEstao, recusada: true });
  const NAO_CONSEGUIU = "o sistema não conseguiu pôr os itens na Comanda 6";

  it.each([
    ["aberta", `não aconteceu: ${NAO_CONSEGUIU}. Os itens continuam na Comanda 5. Se precisar, transfira de novo.`],
    ["fechada", `não aconteceu: ${NAO_CONSEGUIU}, e a Comanda 5 já tinha sido fechada em outro aparelho. Os itens ficaram na Comanda 5, e não é preciso lançar de novo.`],
    ["conferir", `não aconteceu: ${NAO_CONSEGUIU}. Nada saiu da Comanda 5 por aqui, mas os itens não estão mais nela. Confira antes de lançar de novo.`],
    ["nenhuma", `não aconteceu: ${NAO_CONSEGUIU}, e a Comanda 5 já tinha sido fechada em outro aparelho. Estes itens não estão em nenhuma delas. Eles podem já ter ido para a cozinha.`],
    ["fora", `não terminou: ${NAO_CONSEGUIU}, e os itens já tinham saído da Comanda 5. Eles já tinham sido lançados, e podem já ter ido para a cozinha.`],
  ])("com os itens em %s, não diz que ela fechou", (ondeEstao, frase) => {
    expect(dizer(ondeEstao)).toBe(`A transferência da Comanda 5 para a Comanda 6 ${frase}`);
  });

  // Terceiro ajuste da revisão: "transfira de novo" mandava cobrar outra vez o que já tinha sido pago na 6.
  it.each([
    ["cobrada aqui com eles", { cobradaAqui: true }, "A Comanda 6 já foi cobrada neste aparelho com eles na conta: confira se já foram pagos antes de cobrar de novo."],
    ["com eles já levados para outra", { levadosPara: "7" }, "Este aparelho já tinha levado itens destes da Comanda 6 para a Comanda 7: confira em qual comanda eles ficam antes de cobrar."],
  ])("%s, manda conferir, onde quer que eles estejam", (_como, houve, frase) => {
    for (const ondeEstao of ["aberta", "fechada", "conferir", "nenhuma", "fora"]) {
      const texto = textoDaTransferencia({ de, para, ondeEstao, recusada: true, ...houve });
      expect(texto.endsWith(` ${frase}`)).toBe(true);
      expect(texto).not.toContain("transfira de novo");
    }
    const [cartao] = transferenciasGuardadas([{ uid: "o1", id: "c6", __tenant: "t1", retida: { motivo: "comanda_fechada" }, transferencia: { de, para }, naoEntrou: { ondeEstao: "aberta", recusada: true, ...houve } }], "t1");
    expect(textoDaTransferencia(cartao)).toContain(frase);
  });

  it("o cartão sabe que foi recusa, e o guardado sem a marca é o da comanda que fechou", () => {
    const op = { uid: "o1", id: "c6", __tenant: "t1", retida: { motivo: "comanda_fechada" }, transferencia: { de, para } };
    const cartoes = transferenciasGuardadas([{ ...op, naoEntrou: { ondeEstao: "aberta", recusada: true } }, { ...op, uid: "o2", naoEntrou: { ondeEstao: "aberta" } }], "t1");
    expect(cartoes.map((c) => c.recusada)).toEqual([true, false]);
    expect(textoDaTransferencia(cartoes[1])).toContain("a Comanda 6 já tinha sido fechada em outro aparelho. Os itens continuam na Comanda 5.");
  });
});
