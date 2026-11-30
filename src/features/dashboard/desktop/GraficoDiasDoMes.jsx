import { formatarReais } from "@/lib/dinheiro";
import "./GraficoDiasDoMes.css";

// Uma barra por dia do mês; o dia de hoje em destaque. Passar o mouse mostra
// o valor do dia.
export default function GraficoDiasDoMes({ serie, hoje }) {
  const L = 560, A = 110, largura = L / Math.max(1, serie.length);
  const maior = Math.max(1, ...serie);
  return (
    <svg viewBox={`0 0 ${L} ${A + 22}`} role="img" aria-label="Faturamento de cada dia do mês" className="dash-dias">
      {[0.5, 1].map((f) => <line key={f} x1="0" x2={L} y1={A - A * f} y2={A - A * f} className="dash-dias__grade" />)}
      {serie.map((v, i) => {
        const alto = (A * v) / maior;
        const dia = i + 1;
        return (
          <g key={dia}>
            <rect x={i * largura} y="0" width={largura} height={A} className="dash-dias__alvo">
              <title>{`Dia ${dia}: ${formatarReais(v)}`}</title>
            </rect>
            {v > 0 && <rect x={i * largura + largura * 0.15} y={A - alto} width={largura * 0.7} height={alto} rx="2" className={dia === hoje ? "dash-dias__barra dash-dias__barra--hoje" : "dash-dias__barra"} />}
            {[1, 8, 15, 22, serie.length].includes(dia) && <text x={i * largura + largura / 2} y={A + 16} textAnchor="middle" className="dash-dias__eixo">{dia}</text>}
          </g>
        );
      })}
    </svg>
  );
}
