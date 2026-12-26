// Testes do QR Code na impressora térmica (rodada 323).
//
// O que estes testes protegem: o comando que a impressora entende (GS ( k, com
// os tamanhos certos) e o papel continuar saindo quando o QR Code vem torto.
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { bytesDoQrCode, validarQrCode, TEXTO_MAXIMO, MODULO_PADRAO } from "./qrCode.js";
import { bytesDoTrabalho, montarBytes, INICIALIZAR, SELECIONAR_CP850, LINHAS_DE_AVANCO } from "./escpos.js";
import { criarTrabalho } from "./filaImpressao.js";
import { montarCodigoPix } from "@/features/caixa/regras/codigoPix";
import { montarPapelEscpos } from "@/features/impressao/regras/escposFormatador";
import { layoutComandaDeConfig } from "@/features/impressao/regras/layoutComanda";

const CODIGO = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000520400005303986540578.105802BR5916Cantina da Praca6009Sao Paulo62070503***6304ABCD";
const hex = (buf) => [...buf].map((b) => b.toString(16).padStart(2, "0")).join(" ");
const qr = (extra = {}) => ({ texto: CODIGO, modulo: 5, depoisDaLinha: 1, acima: ["Pague com Pix"], abaixo: ["Recebe: Cantina"], ...extra });

/**
 * Lê o fluxo como a impressora lê, pelo formato do comando no manual da Epson
 * (GS ( k pL pH cn fn [parâmetros], com pL + pH x 256 contando de cn em diante):
 * devolve o que ela faria, na ordem. Tamanho errado deixa sobra e o teste acusa.
 */
function comoAImpressoraLe(buf) {
  const passos = [];
  let texto = [];
  const fecharTexto = () => { if (texto.length) passos.push(Buffer.from(texto).toString("latin1")); texto = []; };
  for (let i = 0; i < buf.length;) {
    if (buf[i] === 0x1d && buf[i + 1] === 0x28 && buf[i + 2] === 0x6b) {
      fecharTexto();
      const tamanho = buf[i + 3] + buf[i + 4] * 256;
      const [cn, fn, ...resto] = buf.subarray(i + 5, i + 5 + tamanho);
      passos.push({ cn, fn, resto });
      i += 5 + tamanho;
    } else if (buf[i] === 0x1b && buf[i + 1] === 0x61) { fecharTexto(); passos.push({ alinhar: buf[i + 2] }); i += 3; }
    else if (buf[i] === 0x1b && buf[i + 1] === 0x40) { i += 2; }
    else if (buf[i] === 0x1b && buf[i + 1] === 0x74) { i += 3; }
    else { texto.push(buf[i]); i += 1; }
  }
  fecharTexto();
  return passos;
}

describe("bytesDoQrCode", () => {
  it("são os do manual: modelo 2, tamanho do quadrinho, correção M, guardar o texto e imprimir", () => {
    expect(hex(bytesDoQrCode("ABC", 5))).toBe([
      "0a", //                                linha em branco, a margem clara de cima
      "1b 61 01", //                          ESC a 1, centraliza
      "1d 28 6b 04 00 31 41 32 00", //        função 165, modelo 2
      "1d 28 6b 03 00 31 43 05", //           função 167, quadrinho de 5 pontos
      "1d 28 6b 03 00 31 45 31", //           função 169, correção de erro M
      "1d 28 6b 06 00 31 50 30 41 42 43", //  função 180, guarda "ABC" (3 + 3 bytes)
      "1d 28 6b 03 00 31 51 30", //           função 181, imprime
      "0a", //                                linha em branco, a margem clara de baixo
      "1b 61 00", //                          ESC a 0, volta para a esquerda
    ].join(" "));
  });

  it("texto com mais de 252 letras usa o segundo byte do tamanho", () => {
    const texto = "x".repeat(300);
    const guardar = comoAImpressoraLe(bytesDoQrCode(texto, 5)).find((p) => p.fn === 0x50);
    expect(Buffer.from(guardar.resto.slice(1)).toString("latin1")).toBe(texto);
  });
});

describe("montarBytes com QR Code", () => {
  it("o código sai depois da linha pedida, entre os textos dele, e o resto do papel não muda", () => {
    const passos = comoAImpressoraLe(montarBytes(["TOTAL R$ 78,10", "Obrigado"], { cortaPapel: false, qrCode: qr() }));
    expect(passos[0]).toBe("TOTAL R$ 78,10\nPague com Pix\n\n");
    expect(passos.filter((p) => p.cn).map((p) => p.fn)).toEqual([0x41, 0x43, 0x45, 0x50, 0x51]);
    const guardado = passos.find((p) => p.fn === 0x50).resto;
    expect(guardado[0]).toBe(0x30);
    expect(Buffer.from(guardado.slice(1)).toString("latin1")).toBe(CODIGO);
    expect(passos.at(-1)).toBe(`Recebe: Cantina\nObrigado\n${"\n".repeat(LINHAS_DE_AVANCO)}`);
    expect(passos.at(-2)).toEqual({ alinhar: 0 });
  });

  it("sem QR Code, os bytes são os de antes", () => {
    const esperado = Buffer.concat([INICIALIZAR, SELECIONAR_CP850, Buffer.from("OI\n"), Buffer.alloc(LINHAS_DE_AVANCO, 0x0a)]);
    expect(montarBytes(["OI"], { cortaPapel: false }).equals(esperado)).toBe(true);
    expect(montarBytes(["OI"], { cortaPapel: false, qrCode: null }).equals(esperado)).toBe(true);
  });
});

describe("bytesDoTrabalho, as vias de um papel num envio só", () => {
  const trabalho = (extra = {}) => ({ linhas: ["TOTAL", "fim"], cortaPapel: true, copias: 1, ...extra });

  it("sem QR Code, a mesma via repetida, como sempre", () => {
    const umaVia = montarBytes(["TOTAL", "fim"], { cortaPapel: true });
    expect(bytesDoTrabalho(trabalho()).equals(umaVia)).toBe(true);
    expect(bytesDoTrabalho(trabalho({ copias: 3 })).equals(Buffer.concat([umaVia, umaVia, umaVia]))).toBe(true);
  });

  it("com duas vias, só a primeira leva o QR Code: duas na mesa seriam dois pagamentos", () => {
    const comQr = montarBytes(["TOTAL", "fim"], { cortaPapel: true, qrCode: qr() });
    const semQr = montarBytes(["TOTAL", "fim"], { cortaPapel: true });
    expect(bytesDoTrabalho(trabalho({ copias: 2, qrCode: qr() })).equals(Buffer.concat([comQr, semQr]))).toBe(true);
  });
});

describe("validarQrCode", () => {
  it("aceita o do sistema e limpa os textos", () => {
    expect(validarQrCode(qr({ acima: ["a\u001bb"] }), 4)).toEqual({ texto: CODIGO, modulo: 5, depoisDaLinha: 1, acima: ["a b"], abaixo: ["Recebe: Cantina"] });
  });

  it("posição depois do fim vira o fim, e tamanho impossível vira o padrão", () => {
    expect(validarQrCode(qr({ depoisDaLinha: 99 }), 4).depoisDaLinha).toBe(4);
    expect(validarQrCode(qr({ depoisDaLinha: "x" }), 4).depoisDaLinha).toBe(4);
    for (const modulo of [0, 17, 2.5, "a", undefined]) expect(validarQrCode(qr({ modulo }), 4).modulo).toBe(MODULO_PADRAO);
  });

  it.each([
    ["nada", undefined], ["não é objeto", "x"], ["lista", []], ["sem texto", qr({ texto: "" })], ["texto não é texto", qr({ texto: 5 })],
    ["letra fora do ASCII", qr({ texto: "ação" })], ["comando no meio", qr({ texto: "a\u001d(k" })], ["grande demais", qr({ texto: "x".repeat(TEXTO_MAXIMO + 1) })],
  ])("recusa sem lançar: %s", (_nome, valor) => {
    expect(validarQrCode(valor, 4)).toBeNull();
  });
});

describe("o trabalho na fila", () => {
  const corpo = (extra = {}) => ({ destino: { tipo: "windows", nome: "EPSON" }, linhas: ["TOTAL", "fim"], ...extra });

  it("guarda o QR Code junto do papel", () => {
    expect(criarTrabalho(corpo({ qrCode: qr() })).trabalho.qrCode).toMatchObject({ texto: CODIGO, depoisDaLinha: 1 });
  });

  it("QR Code torto não impede o papel de sair", () => {
    const r = criarTrabalho(corpo({ qrCode: { texto: 5 } }));
    expect(r.ok).toBe(true);
    expect(r.trabalho).not.toHaveProperty("qrCode");
  });

  it("papel sem QR Code fica gravado como antes", () => {
    expect(criarTrabalho(corpo()).trabalho).not.toHaveProperty("qrCode");
  });
});

// O programa e o sistema são duas pontas do mesmo contrato, e mudam em dias diferentes.
describe("o combinado com o sistema", () => {
  const conta = (valor) => ({
    tipo: "cupom_pre_nota", naoFiscal: true, avisoNaoFiscal: "Sem valor fiscal", identidade: { nome: "Cantina" }, layout: layoutComandaDeConfig({}),
    comanda: "7", itens: [{ nome: "Prato", qty: 1, preco: valor, obs: [] }], subtotal: valor, valorTaxa: 0, valorAjuste: 0, total: valor, pagamentos: [],
    pix: { codigo: montarCodigoPix({ chave: "123e4567-e12b-12d1-a456-426655440000", nome: "Cantina da Praca", cidade: "Sao Paulo", valor }), valor, nome: "Cantina da Praca" },
  });

  it.each([32, 48])("o papel que o sistema monta em %d colunas passa inteiro por aqui, até os bytes", (colunas) => {
    const papel = montarPapelEscpos(conta(78.1), colunas);
    const { trabalho } = criarTrabalho({ destino: { tipo: "windows", nome: "EPSON" }, ...papel });
    expect(trabalho.linhas).toEqual(papel.linhas);
    expect(trabalho.qrCode).toEqual(papel.qrCode);
    const passos = comoAImpressoraLe(bytesDoTrabalho(trabalho));
    expect(Buffer.from(passos.find((p) => p.fn === 0x50).resto.slice(1)).toString("latin1")).toBe(conta(78.1).pix.codigo);
    expect(passos.find((p) => p.fn === 0x43).resto).toEqual([colunas === 48 ? 6 : 5]);
  });

  it("/saude e a resposta da impressão falam do QR Code com o nome que o sistema procura", () => {
    const servidor = readFileSync(new URL("../servidor.js", import.meta.url), "utf8");
    expect(servidor).toContain('const RECURSOS = ["qrCode"];');
    expect(servidor).toMatch(/versao: VERSAO, recursos: RECURSOS/);
    expect(servidor.match(/qrCode: Boolean\(/g)).toHaveLength(2); // na fila e repetido
    const sistema = readFileSync(new URL("../../src/features/ponte/dados/ponte.js", import.meta.url), "utf8");
    expect(sistema).toContain('data.recursos.includes("qrCode")');
  });
});
