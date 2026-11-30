import { formatarReais } from "@/lib/dinheiro";
import { faixaDeHoras } from "@/features/dashboard/regras/painel";
import "./GraficoHoras.css";

// Barras do faturamento por hora (uma série) e, quando existe, a média do
// mesmo dia da semana como linha tracejada. Passar o mouse numa barra mostra o
// valor daquela hora.
export default function GraficoHoras({ serie, media, horaAtual }) {
  const { de, ate } = faixaDeHoras(serie, media);
  const horas = Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  const maior = Math.max(1, ...horas.map((h) => Math.max(serie[h] ?? 0, media?.[h] ?? 0)));
  const L = 560, A = 170, largura = L / horas.length;
  const y = (v) => A - (A * v) / maior;
  const pontos = media ? horas.map((h, i) => `${(i * largura + largura / 2).toFixed(1)},${y(media[h] ?? 0).toFixed(1)}`).join(" ") : null;
  return (
    <figure className="dash-horas">
      <svg viewBox={`0 0 ${L} ${A + 22}`} role="img" aria-label="Faturamento por hora">
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={L} y1={A - A * f} y2={A - A * f} className="dash-horas__grade" />)}
        {horas.map((h, i) => {
          const v = serie[h] ?? 0;
          const alto = (A * v) / maior;
          return (
            <g key={h}>
              <rect x={i * largura} y="0" width={largura} height={A} className="dash-horas__alvo">
                <title>{`${h}h: ${formatarReais(v)}${media ? `, média ${formatarReais(media[h] ?? 0)}` : ""}`}</title>
              </rect>
              {v > 0 && <rect x={i * largura + largura * 0.18} y={A - alto} width={largura * 0.64} height={alto} rx="3" className={h === horaAtual ? "dash-horas__barra dash-horas__barra--agora" : "dash-horas__barra"} />}
              {(h % 3 === 1 || i === horas.length - 1) && <text x={i * largura + largura / 2} y={A + 16} textAnchor="middle" className="dash-horas__eixo">{h}h</text>}
            </g>
          );
        })}
        {pontos && <polyline points={pontos} className="dash-horas__media" />}
      </svg>
      <figcaption className="dash-horas__legenda">
        <span><i className="dash-horas__chave" />Faturamento</span>
        {media && <span><i className="dash-horas__chave dash-horas__chave--media" />Média das últimas 4 semanas</span>}
      </figcaption>
    </figure>
  );
}
