import { useId } from "react";
import {
  LuPrinter, LuDownload
} from "react-icons/lu";

// PDF e Excel da aba. Desligados (`desabilitado`) quando o arquivo sairia
// incompleto; a `dica` diz por que e o que fazer, à vista, e não só no título,
// que no toque não aparece.
export default function ExportBar({ onPDF, onXLSX, desabilitado = false, dica = "" }) {
  const idDaDica = useId();
  const comDica = desabilitado && !!dica;
  return (
    <div className="relatorio-view__export-bar">
      {comDica && (
        <span id={idDaDica} className="relatorio-view__export-dica">{dica}</span>
      )}
      <button
        onClick={onPDF}
        title="Exportar PDF"
        className="relatorio-view__export-btn"
        disabled={desabilitado}
        aria-describedby={comDica ? idDaDica : undefined}
      >
        <LuPrinter size={13} /> PDF
      </button>
      <button
        onClick={onXLSX}
        title="Exportar Excel"
        className="relatorio-view__export-btn"
        disabled={desabilitado}
        aria-describedby={comDica ? idDaDica : undefined}
      >
        <LuDownload size={13} /> Excel
      </button>
    </div>
  );
}
