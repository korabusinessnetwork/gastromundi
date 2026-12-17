import { LuTriangleAlert } from "react-icons/lu";
import "./FalhaCargaMesas.css";

// Carga das mesas que falhou (varredura de 2026-12-16, item 8). Antes o mapa
// e a aba de reservas diziam "Nenhuma mesa cadastrada" e mandavam cadastrar
// mesas que já existem.
export default function FalhaCargaMesas({ onRecarregar, carregando = false }) {
  return (
    <div className="falha-carga-mesas" role="alert">
      <LuTriangleAlert className="falha-carga-mesas__icone" aria-hidden="true" />
      <div className="falha-carga-mesas__titulo">Não deu para carregar as mesas.</div>
      <div className="falha-carga-mesas__texto">
        As mesas cadastradas continuam salvas. As vendas funcionam normalmente pelo modo Lista.
      </div>
      <button type="button" className="falha-carga-mesas__btn" onClick={onRecarregar} disabled={carregando}>
        {carregando ? "Tentando…" : "Tentar de novo"}
      </button>
    </div>
  );
}
