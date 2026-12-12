import { describe, it, expect } from "vitest";
import { METODOS_PADRAO, metodoBloqueadoSemRede, trocoEmDinheiro } from "./pagamento";

describe("METODOS_PADRAO", () => {
  it("são os quatro meios de quem não configurou os seus", () => {
    expect(METODOS_PADRAO).toEqual(["dinheiro", "credito", "debito", "pix"]);
  });
});

describe("metodoBloqueadoSemRede", () => {
  const tef = { credito: true, debito: true };

  it("sem internet e com TEF ligado, o método da maquininha fica bloqueado", () => {
    expect(metodoBloqueadoSemRede("credito", { redeOnline: false, tefLigado: true, metodosTef: tef })).toBe(true);
  });

  it("dinheiro e Pix não passam pela maquininha e seguem liberados", () => {
    expect(metodoBloqueadoSemRede("dinheiro", { redeOnline: false, tefLigado: true, metodosTef: tef })).toBe(false);
  });

  it("com internet, ou sem o add-on de TEF, nada fica bloqueado", () => {
    expect(metodoBloqueadoSemRede("credito", { redeOnline: true, tefLigado: true, metodosTef: tef })).toBe(false);
    expect(metodoBloqueadoSemRede("credito", { redeOnline: false, tefLigado: false, metodosTef: tef })).toBe(false);
  });
});

describe("trocoEmDinheiro", () => {
  it("devolve a diferença em centavos exatos", () => {
    expect(trocoEmDinheiro(10, 6.1)).toBe(3.9);
    expect(trocoEmDinheiro(100, 68.3)).toBe(31.7);
  });

  it("nunca é negativo: o que falta não é troco", () => {
    expect(trocoEmDinheiro(50, 68.3)).toBe(0);
  });

  it("recebido em branco vale zero", () => {
    expect(trocoEmDinheiro(undefined, 10)).toBe(0);
  });
});

// Rodada 1.3 da revisão (R-12): o computador aceitava "Recebido" em branco
// como valor exato e gravava recebido 0 no cartão; o celular exigia digitar e
// gravava recebido = total. A mesma venda saía diferente em cada aparelho.
describe("linhaDePagamento e faltaEmDinheiro, a mesma regra nos dois aparelhos", () => {
  it("dinheiro com recebido em branco vale o valor exato, sem troco", async () => {
    const { linhaDePagamento } = await import("./pagamento");
    expect(linhaDePagamento({ metodo: "dinheiro", valor: 30, recebido: 0 })).toEqual({ metodo: "dinheiro", valor: 30, recebido: 30, troco: 0 });
    expect(linhaDePagamento({ metodo: "dinheiro", valor: 30, recebido: "" })).toEqual({ metodo: "dinheiro", valor: 30, recebido: 30, troco: 0 });
  });

  it("dinheiro com nota maior dá troco", async () => {
    const { linhaDePagamento } = await import("./pagamento");
    expect(linhaDePagamento({ metodo: "dinheiro", valor: 30, recebido: 50 })).toEqual({ metodo: "dinheiro", valor: 30, recebido: 50, troco: 20 });
  });

  it("cartão e Pix gravam recebido igual ao valor", async () => {
    const { linhaDePagamento } = await import("./pagamento");
    expect(linhaDePagamento({ metodo: "pix", valor: 30, recebido: 0 })).toEqual({ metodo: "pix", valor: 30, recebido: 30, troco: 0 });
  });

  it("falta em dinheiro só existe quando um valor menor foi digitado", async () => {
    const { faltaEmDinheiro } = await import("./pagamento");
    expect(faltaEmDinheiro({ metodo: "dinheiro", valor: 30, recebido: 0 })).toBe(0);
    expect(faltaEmDinheiro({ metodo: "dinheiro", valor: 30, recebido: 20 })).toBe(10);
    expect(faltaEmDinheiro({ metodo: "pix", valor: 30, recebido: 5 })).toBe(0);
  });
});
