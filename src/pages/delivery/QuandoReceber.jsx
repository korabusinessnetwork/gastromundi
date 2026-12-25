// ──────────────────────────────────────────────────────────────────
// QuandoReceber: com a loja fechada, o cliente escolhe o dia e a hora do pedido
// (rodada 300). Fica entre a entrega e o pagamento.
//
// Intuitivo porque são dois toques: o dia, em palavras ("Hoje", "Amanhã"), e a
// hora, em botões grandes. Só aparece horário que a loja aceita, então não há o
// que digitar nem o que errar, e o botão de seguir só acende com a escolha feita e
// diz qual ela é: olhando outro dia, a hora escolhida não está mais na tela.
// A lista vem pronta do servidor, na hora da loja. Se ela esvazia com a folha na
// tela, a folha diz qual dos dois foi: a loja abriu, ou parou de agendar.
//
// Na loja que limita os pedidos por horário (rodada 321), o cheio continua no lugar
// dele, escrito "lotado" e sem toque: sumir da lista faria a pessoa procurar.
// ──────────────────────────────────────────────────────────────────
import { useState } from "react";
import { diasParaEscolher, ehMadrugada, janelaNaLista, rotuloDoDia, textoDoHorario } from "@/features/delivery/regras/agendamento";
import { useSairDoModal } from "./useSairDoModal";
import "./QuandoReceber.css";

const comMaiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Um mesmo vazio, para a loja sem limite. */
const NENHUM = [];

/**
 * @param {object} props
 * @param {Array<{dia: string, horas: string[]}>} props.janelas o que a loja
 *   oferece; vazia quando ela abriu, ou parou de agendar, com o cliente nesta tela
 * @param {Array<{dia: string, horas: string[]}>} [props.lotados] os horários que já
 *   encheram
 * @param {boolean} props.aberto a loja está aberta agora
 * @param {string} props.abre "Abre hoje às 18:00", ou vazio sem saber
 * @param {string} props.hoje hoje no calendário da loja, "YYYY-MM-DD"
 * @param {{dia: string, hora: string, recusado?: boolean}|null} props.marcado
 *   recusado pelo servidor, não conta mais como escolha
 * @param {boolean} [props.retirada]
 * @param {() => void} props.onDesistir volta ao cardápio, com a sacola como está
 */
export default function QuandoReceber({ janelas, lotados = NENHUM, aberto, abre, hoje, marcado, retirada = false, onEscolher, onVoltar, onAvancar, onDesistir }) {
  const fundo = useSairDoModal(onVoltar);
  const vale = !marcado?.recusado && janelaNaLista(janelas, marcado);
  const [diaAberto, setDiaAberto] = useState(marcado?.dia ?? null);
  const dias = diasParaEscolher(janelas, lotados);
  // O dia pode sair da lista com a tela aberta (a hora passou, a meia-noite
  // virou): aí vale o primeiro que ainda tem horário.
  const dia = dias.find((d) => d.dia === diaAberto) ?? dias.find((d) => !d.lotado);
  const semHorarios = janelas.length === 0;
  const parou = semHorarios && !aberto;

  return (
    <div className="modal-fundo" {...fundo}>
      <div className="modal-painel modal-painel--produto">
        <div className="modal-topo">
          <h2 className="modal-titulo">{retirada ? "Quando você vai buscar?" : "Quando você quer receber?"}</h2>
          <button className="modal-fechar" onClick={onVoltar} aria-label="Voltar">
            ×
          </button>
        </div>

        <div className="modal-corpo">
          {parou ? (
            <div className="vitrine__aviso" role="status">
              {lotados.length > 0
                ? "Os horários para agendar estão todos lotados."
                : "O estabelecimento está fechado e não está aceitando pedido agendado agora."}{" "}
              {abre && `${abre}. `}Você pode pedir quando {lotados.length > 0 ? "o estabelecimento" : "ele"} abrir.
            </div>
          ) : semHorarios ? (
            <div className="vitrine__aviso" role="status">
              O estabelecimento acabou de abrir.{" "}
              {marcado
                ? `Seu pedido continua marcado para ${textoDoHorario(marcado, hoje)}.`
                : "Seu pedido pode ir agora, sem agendar."}
            </div>
          ) : (
            <>
              <div className="quando__dias" role="group" aria-label="Dia">
                {dias.map((d) => (
                  <button
                    key={d.dia}
                    type="button"
                    className={`quando__opcao${d === dia ? " quando__opcao--ativa" : ""}`}
                    aria-pressed={d === dia}
                    onClick={() => setDiaAberto(d.dia)}
                  >
                    {comMaiuscula(rotuloDoDia(d.dia, hoje))}
                    {d.lotado && <> <span className="quando__detalhe">lotado</span></>}
                  </button>
                ))}
              </div>
              {dia.lotado && (
                <div className="vitrine__aviso" role="status">
                  Todos os horários desse dia estão lotados. Escolha outro dia.
                </div>
              )}
              <div className="quando__horas" role="group" aria-label={`Horário, ${rotuloDoDia(dia.dia, hoje)}`}>
                {dia.horas.map(({ hora, lotado }) => {
                  const ativa = vale && marcado.dia === dia.dia && marcado.hora === hora;
                  return (
                    <button
                      key={hora}
                      type="button"
                      className={`quando__opcao${ativa ? " quando__opcao--ativa" : ""}`}
                      aria-pressed={ativa}
                      disabled={lotado}
                      onClick={() => onEscolher({ dia: dia.dia, hora })}
                    >
                      {hora}
                      {ehMadrugada(hora) && <> <span className="quando__detalhe">da madrugada</span></>}
                      {lotado && <> <span className="quando__detalhe">lotado</span></>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="modal-rodape">
          {parou ? (
            <button className="btn btn--primario quando__seguir" onClick={onDesistir}>
              Voltar ao cardápio
            </button>
          ) : (
            <button className="btn btn--primario quando__seguir" onClick={onAvancar} disabled={!semHorarios && !vale}>
              {semHorarios ? "Ir para o pagamento" : vale ? `Seguir com ${textoDoHorario(marcado, hoje)}` : "Escolha o horário"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
