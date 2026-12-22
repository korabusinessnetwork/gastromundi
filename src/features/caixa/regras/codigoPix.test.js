import { describe, it, expect } from "vitest";
import { montarCodigoPix, crc16Pix, textoDoPix } from "./codigoPix";

// Exemplo de Pix estático do Manual de Padrões para Iniciação do Pix (Banco
// Central): chave aleatória, sem valor, txid ***. O CRC (1D3D) é o do manual.
const VETOR_DO_MANUAL =
  "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";

const FULANO = { chave: "123e4567-e12b-12d1-a456-426655440000", nome: "Fulano de Tal", cidade: "BRASILIA" };

// Lê o código de volta, campo a campo, pelo tamanho declarado: é o que o
// aplicativo do banco faz. Um tamanho errado desalinha tudo e o teste acusa.
function ler(codigo) {
  const campos = {};
  let i = 0;
  while (i < codigo.length) {
    const id = codigo.slice(i, i + 2);
    const tamanho = Number(codigo.slice(i + 2, i + 4));
    campos[id] = codigo.slice(i + 4, i + 4 + tamanho);
    i += 4 + tamanho;
  }
  expect(i).toBe(codigo.length);
  return campos;
}

describe("crc16Pix", () => {
  it("é o CRC16-CCITT com polinômio 0x1021 e início 0xFFFF: o valor de conferência conhecido", () => {
    expect(crc16Pix("123456789")).toBe("29B1");
  });

  it("dá o CRC do exemplo do manual do Banco Central", () => {
    expect(crc16Pix(VETOR_DO_MANUAL.slice(0, -4))).toBe("1D3D");
  });

  it("sai sempre com quatro dígitos maiúsculos", () => {
    for (let i = 0; i < 2000; i++) expect(crc16Pix(`gm${i}`)).toMatch(/^[0-9A-F]{4}$/);
    // Pelo menos um deles começa com zero, senão a conferência acima não prova nada.
    expect(Array.from({ length: 2000 }, (_, i) => crc16Pix(`gm${i}`)).some((c) => c.startsWith("0"))).toBe(true);
  });
});

describe("montarCodigoPix", () => {
  it("é o exemplo do manual com o campo do valor a mais, na ordem", () => {
    const codigo = montarCodigoPix({ ...FULANO, valor: 10 });
    expect(codigo).toContain("5303986540510.005802BR");
    const semValor = codigo.replace("540510.00", "").slice(0, -4);
    expect(semValor + crc16Pix(semValor)).toBe(VETOR_DO_MANUAL);
  });

  it("todos os campos saem com o tamanho certo e o CRC fecha", () => {
    const codigo = montarCodigoPix({ chave: "+5511912345678", nome: "Cantina da Praça", cidade: "São Paulo", valor: 1234.5 });
    const campos = ler(codigo);
    expect(campos).toEqual({
      "00": "01",
      "26": "0014br.gov.bcb.pix0114+5511912345678",
      "52": "0000",
      "53": "986",
      "54": "1234.50",
      "58": "BR",
      "59": "Cantina da Praca",
      "60": "Sao Paulo",
      "62": "0503***",
      "63": crc16Pix(codigo.slice(0, -4)),
    });
    expect(Object.keys(ler(campos["26"]))).toEqual(["00", "01"]);
  });

  it("o valor vai em centavos exatos, com ponto e duas casas, sem ruído de conta", () => {
    const valorDe = (valor) => ler(montarCodigoPix({ ...FULANO, valor }))["54"];
    expect(valorDe(0.1 + 0.2)).toBe("0.30");
    expect(valorDe(47.900000000000006)).toBe("47.90");
    expect(valorDe(0.01)).toBe("0.01");
    expect(valorDe(33.34)).toBe("33.34");
    expect(valorDe(12345.67)).toBe("12345.67");
  });

  it("valor zero, negativo, que não é número ou grande demais não gera código", () => {
    for (const valor of [0, -5, 0.001, NaN, Infinity, null, undefined, "", "10", true, 1e13]) {
      expect(montarCodigoPix({ ...FULANO, valor })).toBeNull();
    }
  });

  it("sem chave, nome ou cidade que sirvam não gera código", () => {
    expect(montarCodigoPix({ ...FULANO, chave: "", valor: 10 })).toBeNull();
    expect(montarCodigoPix({ ...FULANO, chave: "chave com espaço", valor: 10 })).toBeNull();
    expect(montarCodigoPix({ ...FULANO, chave: "a".repeat(78), valor: 10 })).toBeNull();
    expect(montarCodigoPix({ ...FULANO, nome: "  ", valor: 10 })).toBeNull();
    expect(montarCodigoPix({ ...FULANO, cidade: "日本", valor: 10 })).toBeNull();
    expect(montarCodigoPix({ valor: 10 })).toBeNull();
    expect(montarCodigoPix()).toBeNull();
  });

  it("a chave mais comprida (77 letras) cabe no campo de dois dígitos", () => {
    const chave = `${"a".repeat(65)}@exemplo.com`;
    expect(chave).toHaveLength(77);
    expect(ler(montarCodigoPix({ ...FULANO, chave, valor: 10 }))["26"]).toHaveLength(99);
  });
});

describe("textoDoPix", () => {
  it("tira o acento, junta os espaços e corta no limite sem sobrar espaço no fim", () => {
    expect(textoDoPix("  Pão   de Açúcar & Cia ", 25)).toBe("Pao de Acucar & Cia");
    expect(textoDoPix("São José dos Campos", 15)).toBe("Sao Jose dos Ca");
    expect(textoDoPix("Bar do Zé da Esquina Velha Ltda", 14)).toBe("Bar do Ze da E");
    expect(textoDoPix("Abcde fgh", 6)).toBe("Abcde");
  });

  it("o que o Pix não aceita some, e nada vira a palavra undefined", () => {
    expect(textoDoPix("Café\nCentral\u0007", 25)).toBe("Cafe Central");
    expect(textoDoPix("Loja 日本", 25)).toBe("Loja");
    expect(textoDoPix(null, 25)).toBe("");
    expect(textoDoPix(undefined, 25)).toBe("");
  });
});
