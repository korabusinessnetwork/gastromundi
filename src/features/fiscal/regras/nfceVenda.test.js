import { describe, it, expect } from "vitest";
import { montarVendaFiscal, tPagDoMetodo, destDoCliente } from "./nfceVenda";
import { totalDosItensFiscais } from "./nfceConferencia";
import { linhaDePagamento } from "@/features/pdv/regras/pagamento";

describe("tPagDoMetodo", () => {
  it("mapeia os métodos comuns do PDV para o tPag da SEFAZ", () => {
    expect(tPagDoMetodo("dinheiro")).toBe("01");
    expect(tPagDoMetodo("credito")).toBe("03");
    expect(tPagDoMetodo("debito")).toBe("04");
    expect(tPagDoMetodo("pix")).toBe("17");
    expect(tPagDoMetodo("fiado")).toBe("05");
  });

  it("é insensível a caixa/espaço e cai em 99 (Outros) para desconhecido", () => {
    expect(tPagDoMetodo("  PIX ")).toBe("17");
    expect(tPagDoMetodo("cortesia")).toBe("99");
    expect(tPagDoMetodo(null)).toBe("99");
  });
});

describe("montarVendaFiscal, itens", () => {
  it("mapeia nome/qtd/preço e calcula vProd, ignorando cancelados", () => {
    const { itens } = montarVendaFiscal({
      items: [
        { name: "X-Salada", price: 15, qty: 2, id: "p1" },
        { name: "Cancelado", price: 9, qty: 1, id: "p2", cancelado: true },
      ],
    });
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ cProd: "p1", xProd: "X-Salada", qCom: 2, vUnCom: 15, vProd: 30, uCom: "UN" });
  });

  it("não inventa dados fiscais do produto (NCM/CFOP/icms ausentes, ponto de extensão)", () => {
    const { itens } = montarVendaFiscal({ items: [{ name: "Água", price: 5, qty: 1 }] });
    expect(itens[0]).not.toHaveProperty("ncm");
    expect(itens[0]).not.toHaveProperty("cfop");
    expect(itens[0]).not.toHaveProperty("icms");
  });

  it("usa índice como código e default de qtd quando faltam", () => {
    const { itens } = montarVendaFiscal({ items: [{ name: "Item sem id", price: 10 }] });
    expect(itens[0].cProd).toBe("1");
    expect(itens[0].qCom).toBe(1);
  });
});

describe("montarVendaFiscal, pagamentos", () => {
  it("mapeia método→tPag e anexa troco só quando > 0", () => {
    const { pagamentos } = montarVendaFiscal({
      pagamentos: [
        { metodo: "dinheiro", valor: 40, troco: 10 },
        { metodo: "pix", valor: 31, troco: 0 },
      ],
    });
    // C3 da varredura de 2026-12-17: este teste fixava vPag 40 com vTroco 10,
    // o formato que a SEFAZ recusa (rejeição 869). No pagamento, `valor` é a
    // parte da conta e `troco` o que voltou ao cliente; na nota, vPag é o que o
    // cliente entregou (40 + 10) e vTroco o troco, para soma de vPag menos
    // vTroco dar o valor da nota.
    expect(pagamentos[0]).toEqual({ tPag: "01", vPag: 50, vTroco: 10 });
    expect(pagamentos[1]).toEqual({ tPag: "17", vPag: 31 });
  });

  // C3: a regra da SEFAZ é vTroco = soma de vPag menos vNF. Os pagamentos vêm
  // de linhaDePagamento, o mesmo formato que o checkout grava na venda.
  describe("com troco, soma de vPag menos vTroco é igual ao valor da nota", () => {
    const cent = (v) => Math.round((Number(v) || 0) * 100);
    const fecha = ({ itens, pagamentos }) => {
      const vNF = totalDosItensFiscais(itens);
      const somaPag = pagamentos.reduce((s, p) => s + cent(p.vPag), 0);
      const somaTroco = pagamentos.reduce((s, p) => s + cent(p.vTroco), 0);
      return { vNF: cent(vNF), pagoMenosTroco: somaPag - somaTroco };
    };

    it("conta de R$ 47,90 paga com R$ 50,00: vPag 50 e vTroco 2,10", () => {
      const nota = montarVendaFiscal({
        items: [{ id: "p1", name: "Prato", price: 47.9, qty: 1 }],
        pagamentos: [linhaDePagamento({ metodo: "dinheiro", valor: 47.9, recebido: "50" })],
      });
      expect(nota.pagamentos).toEqual([{ tPag: "01", vPag: 50, vTroco: 2.1 }]);
      const { vNF, pagoMenosTroco } = fecha(nota);
      expect(pagoMenosTroco).toBe(vNF);
    });

    it("pagamento dividido entre dinheiro com troco e Pix também fecha", () => {
      const nota = montarVendaFiscal({
        items: [{ id: "p1", name: "Prato", price: 47.9, qty: 1 }],
        pagamentos: [
          linhaDePagamento({ metodo: "dinheiro", valor: 20, recebido: "30" }),
          linhaDePagamento({ metodo: "pix", valor: 27.9 }),
        ],
      });
      expect(nota.pagamentos).toEqual([
        { tPag: "01", vPag: 30, vTroco: 10 },
        { tPag: "17", vPag: 27.9 },
      ]);
      const { vNF, pagoMenosTroco } = fecha(nota);
      expect(pagoMenosTroco).toBe(vNF);
    });

    it("com taxa de serviço e desconto, a conta continua fechando", () => {
      const nota = montarVendaFiscal({
        items: [{ id: "p1", name: "Prato", price: 30, qty: 1 }, { id: "p2", name: "Suco", price: 7, qty: 1 }],
        valorTaxa: 3.7,
        valorAjuste: -2.15,
        pagamentos: [linhaDePagamento({ metodo: "dinheiro", valor: 38.55, recebido: "50" })],
      });
      expect(nota.pagamentos[0]).toEqual({ tPag: "01", vPag: 50, vTroco: 11.45 });
      const { vNF, pagoMenosTroco } = fecha(nota);
      expect(vNF).toBe(3855);
      expect(pagoMenosTroco).toBe(vNF);
    });

    it("soma valor e troco em centavos, sem ruído de ponto flutuante", () => {
      // 1.1 + 2.2 dá 3.3000000000000003 em JavaScript.
      const { pagamentos } = montarVendaFiscal({
        pagamentos: [linhaDePagamento({ metodo: "dinheiro", valor: 1.1, recebido: "3,30" })],
      });
      expect(pagamentos[0]).toEqual({ tPag: "01", vPag: 3.3, vTroco: 2.2 });
    });

    it("sem troco, vPag segue igual ao valor do pagamento", () => {
      const { pagamentos } = montarVendaFiscal({
        pagamentos: [linhaDePagamento({ metodo: "dinheiro", valor: 47.9 })],
      });
      expect(pagamentos).toEqual([{ tPag: "01", vPag: 47.9 }]);
    });
  });

  it("descarta pagamentos sem método ou com valor não-positivo", () => {
    const { pagamentos } = montarVendaFiscal({
      pagamentos: [{ metodo: null, valor: 10 }, { metodo: "pix", valor: 0 }, { metodo: "credito", valor: 20 }],
    });
    expect(pagamentos).toHaveLength(1);
    expect(pagamentos[0].tPag).toBe("03");
  });
});

describe("montarVendaFiscal, consumidor", () => {
  it("dest nulo por padrão (NFC-e anônima) e preservado quando presente", () => {
    expect(montarVendaFiscal({}).dest).toBeNull();
    const dest = { cpf: "11122233344" };
    expect(montarVendaFiscal({ dest }).dest).toBe(dest);
  });
});

describe("destDoCliente", () => {
  it("monta o dest de CPF (só dígitos + nome) a partir do cliente", () => {
    expect(destDoCliente({ documento: "52998224725", documento_tipo: "cpf", nome: "João Silva" }))
      .toEqual({ cpf: "52998224725", xNome: "João Silva" });
  });

  it("monta o dest de CNPJ a partir do cliente", () => {
    expect(destDoCliente({ documento: "11222333000181", documento_tipo: "cnpj", nome: "Empresa X" }))
      .toEqual({ cnpj: "11222333000181", xNome: "Empresa X" });
  });

  it("descarta a máscara e guarda só os dígitos", () => {
    expect(destDoCliente({ documento: "529.982.247-25", documento_tipo: "cpf", nome: "João" }))
      .toEqual({ cpf: "52998224725", xNome: "João" });
  });

  it("sem documento_tipo assume CPF", () => {
    expect(destDoCliente({ documento: "52998224725", nome: "João" }))
      .toEqual({ cpf: "52998224725", xNome: "João" });
  });

  it("omite xNome quando o cliente não tem nome", () => {
    expect(destDoCliente({ documento: "52998224725", documento_tipo: "cpf" }))
      .toEqual({ cpf: "52998224725" });
  });

  it("retorna null sem cliente, sem documento ou com documento de tamanho errado", () => {
    expect(destDoCliente(null)).toBeNull();
    expect(destDoCliente(undefined)).toBeNull();
    expect(destDoCliente({ nome: "Sem doc" })).toBeNull();
    expect(destDoCliente({ documento: "", documento_tipo: "cpf" })).toBeNull();
    // CPF com 10 dígitos (truncado) e CNPJ com 11 → não vaza documento errado
    expect(destDoCliente({ documento: "5299822472", documento_tipo: "cpf" })).toBeNull();
    expect(destDoCliente({ documento: "52998224725", documento_tipo: "cnpj" })).toBeNull();
  });
});

// R-01: a nota sai com o valor pago. Desconto vira vDesc e taxa de serviço
// mais acréscimo viram vOutro, rateados por item ao centavo.
describe("montarVendaFiscal, desconto e taxa", () => {
  const soma = (itens, campo) => Math.round(itens.reduce((s, i) => s + (i[campo] ?? 0) * 100, 0)) / 100;
  const venda = (extra) => ({
    items: [
      { id: 1, name: "Prato", price: 30, qty: 1 },
      { id: 2, name: "Suco", price: 7, qty: 1 },
      { id: 3, name: "Café", price: 3.33, qty: 3 },
    ],
    pagamentos: [{ metodo: "dinheiro", valor: 100 }],
    ...extra,
  });

  it("desconto em reais vira vDesc, somando exatamente o desconto", () => {
    const { itens } = montarVendaFiscal(venda({ valorAjuste: -5 }));
    expect(soma(itens, "vDesc")).toBe(5);
    for (const i of itens) expect(i.vDesc).toBeLessThanOrEqual(i.vProd);
    expect(itens.every((i) => i.vOutro == null)).toBe(true);
  });

  it("taxa de serviço e acréscimo viram vOutro", () => {
    const { itens } = montarVendaFiscal(venda({ valorTaxa: 4.70, valorAjuste: 1.30 }));
    expect(soma(itens, "vOutro")).toBe(6);
    expect(itens.every((i) => i.vDesc == null)).toBe(true);
  });

  it("vProd − vDesc + vOutro fecha com o total da venda", () => {
    const sale = venda({ valorTaxa: 4.70, valorAjuste: -2.15, total: 49.54 });
    const { itens } = montarVendaFiscal(sale);
    const vNF = Math.round((soma(itens, "vProd") - soma(itens, "vDesc") + soma(itens, "vOutro")) * 100) / 100;
    expect(vNF).toBe(49.54);
  });

  it("sem desconto nem taxa, nada de vDesc ou vOutro", () => {
    const { itens } = montarVendaFiscal(venda({}));
    expect(itens.every((i) => i.vDesc == null && i.vOutro == null)).toBe(true);
  });
});
