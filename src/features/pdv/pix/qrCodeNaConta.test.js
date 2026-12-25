import { describe, it, expect } from "vitest";
import { avisoDaContaSemQrCode, motivoSemQrCode, qrCodeDaConta } from "./qrCodeNaConta";

const venda = (extra = {}) => ({ total: 78.1, pagamentos: [{ metodo: null, valor: 78.1 }], ...extra });
const caso = (extra = {}) => motivoSemQrCode({ venda: venda(), aceitaPix: true, naMaquininha: false, podeLer: true, ...extra });

describe("motivoSemQrCode, quando a conta sai sem o QR Code", () => {
  it("conta de um pagamento só, sem forma escolhida ou com Pix: sai com ele", () => {
    expect(caso()).toBeNull();
    expect(caso({ venda: venda({ pagamentos: [{ metodo: "pix", valor: 78.1 }] }) })).toBeNull();
  });

  it("conta dividida: o QR Code do total cobraria a mesa inteira de quem paga uma parte", () => {
    expect(caso({ venda: venda({ pagamentos: [{ metodo: null, valor: 39.05 }, { metodo: "pix", valor: 39.05 }] }) })).toBe("dividida");
  });

  it("outra forma já escolhida: o papel não convida a pagar de novo em Pix", () => {
    expect(caso({ venda: venda({ pagamentos: [{ metodo: "credito", valor: 78.1 }] }) })).toBe("outra_forma");
  });

  it("Pix na maquininha, Pix desligado nas formas de pagamento e conta zerada", () => {
    expect(caso({ naMaquininha: true })).toBe("maquininha");
    expect(caso({ aceitaPix: false })).toBe("nao_aceita_pix");
    expect(caso({ venda: venda({ total: 0 }) })).toBe("zerada");
    expect(caso({ venda: {} })).toBe("zerada");
  });

  it("garçom não lê a chave Pix: regra do banco", () => {
    expect(caso({ podeLer: false })).toBe("cargo");
    // Vem antes da conta dividida: a frase dela manda olhar um QR Code que o garçom não vê.
    expect(caso({ podeLer: false, venda: venda({ pagamentos: [{ metodo: null, valor: 39.05 }, { metodo: null, valor: 39.05 }] }) })).toBe("cargo");
  });
});

describe("avisoDaContaSemQrCode, o que quem imprimiu lê", () => {
  it.each(["dividida", "outra_forma", "cargo", "sem_certeza", "programa_antigo", "nao_sai"])("%s tem frase", (motivo) => {
    expect(avisoDaContaSemQrCode(motivo)).toMatch(/^A conta foi sem o QR Code do Pix/);
    // Uma linha no cabeçalho da tela de 960 de largura.
    expect(avisoDaContaSemQrCode(motivo).length).toBeLessThanOrEqual(105);
  });
  it("o que é escolha do dono, ou não tem o que fazer, não vira aviso a cada conta", () => {
    for (const motivo of ["maquininha", "nao_aceita_pix", "zerada", "sem_chave", "vai_sair", null, undefined]) expect(avisoDaContaSemQrCode(motivo)).toBeNull();
  });
  it("programa antigo: diz que falta atualizar, e onde ver como", () => {
    expect(avisoDaContaSemQrCode("programa_antigo")).toMatch(/Abra o Kora Printer e toque em Procurar atualização/);
  });
});

describe("qrCodeDaConta", () => {
  const chave = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina da Praca", cidade: "Sao Paulo" };
  it("cobra o total da conta, com o nome de quem recebe", () => {
    const pix = qrCodeDaConta({ venda: venda(), chave });
    expect(pix).toMatchObject({ valor: 78.1, nome: "Cantina da Praca" });
    expect(pix.codigo).toContain("540578.10");
    expect(Object.keys(pix)).toEqual(["codigo", "valor", "nome"]);
  });
  it("cadastro que não monta código não dá QR Code", () => {
    expect(qrCodeDaConta({ venda: venda(), chave: { ...chave, nome: "" } })).toBeNull();
  });
});
