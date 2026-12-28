// Rodada 294 (QA de 24/12/2026, g13 e g20): a planilha gerada pela biblioteca
// xlsx de verdade, aberta de novo pelos bytes do arquivo. Só a gravação em
// disco é dublê.
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as XLSX from "xlsx";

const { gravados } = vi.hoisted(() => ({ gravados: [] }));
vi.mock("xlsx", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeFile: (wb, nome) => { gravados.push({ wb, nome, bytes: real.write(wb, { type: "buffer", bookType: "xlsx" }) }); } };
});

import { exportToXLSX } from "./exportReport";
import { emReais, emPercentual, FORMATO_REAIS } from "./celulasExportadas";

beforeEach(() => { gravados.length = 0; });

const abrir = () => {
  const wb = XLSX.read(gravados.at(-1).bytes, { type: "buffer", cellNF: true });
  return wb.Sheets[wb.SheetNames[0]];
};

describe("exportToXLSX, valores e linha de total", () => {
  const HEADERS = ["Comanda", "Total (R$)", "Participação (%)"];
  const ROWS = [["1", emReais(27), emPercentual(40)], ["2", emReais(1234.5), emPercentual(60)]];

  it("o valor em R$ é número com formato de moeda, e a porcentagem é número", () => {
    exportToXLSX("Vendas Resumido", HEADERS, ROWS, "hoje", { empresa: "CASA COFFEE by Kora" });
    const ws = abrir();

    // Linha 1: empresa e período; 2 em branco; 3: cabeçalho; 4 em diante: dados.
    expect(ws.A1.v).toBe("CASA COFFEE by Kora, Vendas Resumido");
    expect(ws.B3.v).toBe("Total (R$)");
    expect(ws.B4).toMatchObject({ t: "n", v: 27, z: FORMATO_REAIS });
    expect(ws.B5).toMatchObject({ t: "n", v: 1234.5, z: FORMATO_REAIS });
    expect(ws.C4).toMatchObject({ t: "n", v: 40 });
  });

  it("termina com a linha de total, com o total como número", () => {
    exportToXLSX("Vendas Resumido", HEADERS, ROWS, "hoje", { linhaDeTotal: ["Total de 2 venda(s)", emReais(1261.5), ""] });
    const ws = abrir();

    expect(XLSX.utils.decode_range(ws["!ref"]).e.r).toBe(5); // a sexta linha é a última
    expect(ws.A6.v).toBe("Total de 2 venda(s)");
    expect(ws.B6).toMatchObject({ t: "n", v: 1261.5, z: FORMATO_REAIS });
    expect(ws.C6).toBeUndefined(); // a célula deixada em branco fica vazia
  });

  it("sem linha de total, a planilha termina na última linha, como antes", () => {
    exportToXLSX("Logs de Operadores", ["Ação"], [["entrou"]], "hoje");
    const ws = abrir();
    expect(XLSX.utils.decode_range(ws["!ref"]).e.r).toBe(3);
  });

  it("cada coluna tem largura para o valor formatado, para o Excel não mostrar ####", () => {
    exportToXLSX("Vendas Resumido", HEADERS, [["1", emReais(123456.78), emPercentual(1)]], "hoje");
    const cols = gravados.at(-1).wb.Sheets["Vendas Resumido"]["!cols"];
    // "R$ 123,456.78" tem 13 caracteres; o cabeçalho "Total (R$)", 10.
    expect(cols[1].wch).toBeGreaterThanOrEqual(13);
    // A linha da empresa e do período não alarga a primeira coluna.
    expect(cols[0].wch).toBeLessThan("CASA COFFEE by Kora, Vendas Resumido".length);
  });
});
