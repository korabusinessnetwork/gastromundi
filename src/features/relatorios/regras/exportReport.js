import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { MARCA_PLATAFORMA } from "@/lib/tema";
import { textoDaCelula, celulaDaPlanilha } from "@/features/relatorios/regras/celulasExportadas";

// Fallback quando o chamador não informa a identidade do tenant
// (white-label, decisão 017): nunca assumir a marca de um cliente. Ele
// mesmo era a marca de um cliente ("GASTROMUNDI by Kora"), então qualquer
// export sem `opts.empresa` carimbava o nome de outra empresa no PDF/planilha
// que o estabelecimento manda para o contador. Agora cai na plataforma.
const EMPRESA_FALLBACK = MARCA_PLATAFORMA;
const DARK    = [10, 17, 34];   // header fill
const LIGHT   = [245, 247, 250]; // alternate row

function periodoLabel(periodo) {
  return { hoje: "Hoje", semana: "Últimos 7 dias", mes: "Últimos 30 dias", tudo: "Todo o período" }[periodo] ?? periodo;
}

/**
 * Exports tabular data as a PDF file.
 * @param {string}   titulo    - Report title (also used as filename base)
 * @param {string[]} headers   - Column header strings
 * @param {Array[]}  rows      - Row arrays (values are converted to strings; emReais/emPercentual viram texto com casas fixas)
 * @param {string}   periodo   - Period key for subtitle
 * @param {object}   [opts]    - { landscape: bool, totais: string, empresa: string }
 */
export function exportToPDF(titulo, headers, rows, periodo, opts = {}) {
  const empresa = opts.empresa || EMPRESA_FALLBACK;
  const orientation = opts.landscape !== false ? "landscape" : "portrait";
  const doc = new jsPDF({ orientation, unit: "mm" });
  const W   = doc.internal.pageSize.width;
  const now = new Date().toLocaleString("pt-BR");

  // ── Cabeçalho ────────────────────────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(empresa, 14, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(60, 60, 60);
  doc.text(titulo, 14, 22);

  doc.setFontSize(8);
  doc.setTextColor(140, 140, 140);
  doc.text(`Período: ${periodoLabel(periodo)}`, 14, 28);
  doc.text(`Gerado em: ${now}`, W - 14, 28, { align: "right" });
  doc.setTextColor(0, 0, 0);

  // ── Linha separadora ─────────────────────────────────────────
  doc.setDrawColor(220, 220, 220);
  doc.line(14, 31, W - 14, 31);

  // ── Tabela ───────────────────────────────────────────────────
  autoTable(doc, {
    head:     [headers],
    body:     rows.map(r => r.map(textoDaCelula)),
    startY:   35,
    margin:   { left: 14, right: 14 },
    styles:         { fontSize: 8.5, cellPadding: 3.5, valign: "middle" },
    headStyles:     { fillColor: DARK, textColor: 255, fontStyle: "bold", fontSize: 9 },
    alternateRowStyles: { fillColor: LIGHT },
    tableLineColor: [210, 210, 210],
    tableLineWidth: 0.2,
  });

  // ── Rodapé opcional ──────────────────────────────────────────
  if (opts.totais) {
    const finalY = doc.lastAutoTable.finalY + 6;
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text(opts.totais, W - 14, finalY, { align: "right" });
  }

  doc.save(`${titulo.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.pdf`);
}

/**
 * Largura de cada coluna da planilha, pelo texto mais longo dela. Sem isto, o
 * Excel abre a coluna estreita e mostra "####" no lugar do valor em R$ que não
 * cabe (o número com formato não transborda para a célula do lado, como o
 * texto). A linha do cabeçalho com a empresa e o período fica de fora da conta.
 */
function largurasDasColunas(linhas) {
  const larguras = [];
  for (const linha of linhas) {
    linha.forEach((celula, i) => {
      if (celula == null) return;
      const texto = typeof celula === "object" && celula.z
        ? XLSX.SSF.format(celula.z, celula.v)
        : String(typeof celula === "object" ? celula.v : celula);
      larguras[i] = Math.max(larguras[i] ?? 0, texto.length);
    });
  }
  return Array.from(larguras, (n) => ({ wch: Math.min(Math.max((n ?? 0) + 2, 8), 50) }));
}

/**
 * Exports tabular data as an XLSX file.
 * @param {string}   titulo    - Sheet name and filename base
 * @param {string[]} headers   - Column header strings
 * @param {Array[]}  rows      - Row arrays (emReais/emPercentual viram número com formato)
 * @param {string}   periodo   - Period key
 * @param {object}   [opts]    - { empresa: string, linhaDeTotal: Array }
 *
 * `linhaDeTotal` é a última linha da planilha, o rodapé que o PDF escreve em
 * `totais`, com o total como número (rodada 294, g20).
 */
export function exportToXLSX(titulo, headers, rows, periodo, opts = {}) {
  const empresa  = opts.empresa || EMPRESA_FALLBACK;
  const metaRow  = [`${empresa}, ${titulo}`, "", "", `Período: ${periodoLabel(periodo)}`, "", `Gerado em: ${new Date().toLocaleString("pt-BR")}`];
  const emptyRow = [];

  const tabela = [headers, ...rows, ...(opts.linhaDeTotal ? [opts.linhaDeTotal] : [])]
    .map((linha) => linha.map(celulaDaPlanilha));
  const ws   = XLSX.utils.aoa_to_sheet([metaRow, emptyRow, ...tabela]);
  ws["!cols"] = largurasDasColunas(tabela);
  const wb   = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, ws, titulo.slice(0, 31));
  XLSX.writeFile(wb, `${titulo.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.xlsx`);
}
