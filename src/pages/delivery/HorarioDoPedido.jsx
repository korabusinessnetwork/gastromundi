// ──────────────────────────────────────────────────────────────────
// HorarioDoPedido: na folha de pagamento, para quando é o pedido agendado
// (rodada 300), e o que fazer quando o horário deixou de valer ou a loja abriu
// no meio do caminho.
//
// Quem decide é sempre o cliente, com um botão que diz o que faz: o que ele
// marcou para depois não vai para agora sozinho, nem o contrário.
// ──────────────────────────────────────────────────────────────────
import { textoDoHorario } from "@/features/delivery/regras/agendamento";
import { LuCalendarClock } from "react-icons/lu";
import "./HorarioDoPedido.css";

/**
 * @param {object} props
 * @param {"agora"|"marcado"|"escolher"|"caiu"} props.situacao de
 *   situacaoDoHorario (regras/agendamento.js)
 * @param {{dia: string, hora: string}|null} props.marcado
 * @param {string} props.hoje hoje no calendário da loja
 * @param {boolean} props.aberto a loja está aberta agora
 * @param {boolean} props.temHorarios a loja oferece horário para marcar agora
 * @param {boolean} [props.acabouDeAbrir] ele chegou com a loja fechada, e ela abriu
 * @param {boolean} [props.lotou] o horário escolhido encheu (rodada 311)
 * @param {string} [props.abre] "Abre hoje às 18:00", para quando tudo lotou
 */
export default function HorarioDoPedido({ situacao, marcado, hoje, aberto, temHorarios, acabouDeAbrir = false, lotou = false, abre = "", onEscolher, onParaAgora }) {
  if (situacao === "agora") {
    return acabouDeAbrir ? (
      <div className="vitrine__aviso" role="status">
        O estabelecimento abriu enquanto você escolhia. Seu pedido vai para agora.
      </div>
    ) : null;
  }
  const texto = textoDoHorario(marcado, hoje);
  const paraAgora = (
    <button type="button" className="horario-pedido__acao" onClick={onParaAgora}>
      Quero para agora
    </button>
  );

  if (situacao === "escolher") {
    return (
      <div className="vitrine__aviso">
        O estabelecimento está fechado agora, e você já pode deixar o pedido agendado. Falta só
        escolher o dia e o horário.
      </div>
    );
  }

  if (situacao === "caiu") {
    return (
      <div className="vitrine__aviso vitrine__aviso--erro" role="alert">
        <span>
          O horário que você escolheu, {texto}, {lotou ? "acabou de lotar. Sua sacola continua como estava." : "não está mais disponível."}{" "}
          {aberto
            ? "O estabelecimento está aberto agora."
            : !temHorarios && (lotou
              ? `Não há outro horário para agendar agora.${abre && ` ${abre}.`}`
              : "O estabelecimento está fechado e não está aceitando pedido agendado agora.")}
        </span>
        {aberto && paraAgora}
      </div>
    );
  }

  return (
    <div className="horario-pedido">
      <LuCalendarClock className="horario-pedido__icone" aria-hidden="true" />
      <div className="horario-pedido__texto">
        {aberto ? (
          <span>O estabelecimento já abriu. Seu pedido continua marcado para {texto}.</span>
        ) : (
          <>
            <span className="horario-pedido__rotulo">Seu pedido é para</span>
            <strong>{texto}</strong>
          </>
        )}
      </div>
      {aberto ? paraAgora : (
        <button type="button" className="horario-pedido__acao" onClick={onEscolher}>
          Trocar o horário
        </button>
      )}
    </div>
  );
}
