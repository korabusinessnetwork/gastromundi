// `aguardando`: o número ainda não chegou e o cartão diz isso, em vez de
// afirmar um total menor. `nota`: uma linha curta debaixo do número, para dizer
// o que ficou de fora dele.
export default function KpiCard({ label, value, color, Icon, sz, aguardando = false, nota = "" }) {
  return (
    <div
      className="relatorio-view__kpi"
      style={{ "--kpi-pad-y": `${sz.padSm + 4}px`, "--kpi-pad-x": `${sz.pad - 4}px`, "--kpi-cor": color }}
    >
      <div className="relatorio-view__kpi-topo">
        {Icon && <Icon size={sz.fontLg} color={color} />}
        <span className="relatorio-view__kpi-label">{label}</span>
      </div>
      <div className={`relatorio-view__kpi-valor${aguardando ? " relatorio-view__kpi-valor--aguardando" : ""}`}>{value}</div>
      {nota && <div className="relatorio-view__kpi-nota">{nota}</div>}
    </div>
  );
}
