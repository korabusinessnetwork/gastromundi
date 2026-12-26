import { LuBellRing, LuCalendarClock } from "react-icons/lu";
import { ehMadrugada, diaEHoraDoPedido, rotuloDoDia, situacaoDoAgendado } from "@/features/delivery/regras/agendamento";
import { hojeLocalISO } from "@/utils/datas";
import "./HorarioAgendado.css";

/**
 * O dia e a hora do pedido agendado, grandes, para ler de longe no balcão, e o
 * que falta: "Começar hoje às 11:00", "Hora de começar" ou "Atrasado". É o mesmo
 * no quadro do computador e no celular (rodada 300).
 *
 * Quem desenha o cartão o redesenha a cada minuto, e a frase acompanha.
 */
export default function HorarioAgendado({ pedido }) {
  const marcado = diaEHoraDoPedido(pedido);
  const { etapa, texto } = situacaoDoAgendado(pedido);
  const dia = marcado ? rotuloDoDia(marcado.dia, hojeLocalISO()) : "";

  return (
    <div className={`horario-agendado horario-agendado--${etapa}`}>
      {marcado && (
        <div className="horario-agendado__quando">
          <span className="horario-agendado__dia">{dia.charAt(0).toUpperCase() + dia.slice(1)}</span>
          <strong className="horario-agendado__hora">{marcado.hora}</strong>
          {ehMadrugada(marcado.hora) && <span className="horario-agendado__dia">da madrugada</span>}
        </div>
      )}
      <div className="horario-agendado__falta">
        {etapa === "cedo" ? <LuCalendarClock aria-hidden="true" /> : <LuBellRing aria-hidden="true" />}
        <span>{texto}</span>
      </div>
    </div>
  );
}
