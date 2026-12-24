// ──────────────────────────────────────────────────────────────────
// QuandoReceber: com a loja fechada, o cliente escolhe o dia e a hora do pedido
// (rodada 300). Fica entre a entrega e o pagamento.
//
// Intuitivo porque são dois toques: o dia, em palavras ("Hoje", "Amanhã"), e a
// hora, em botões grandes. Só aparece horário que a loja aceita, então não há o
// que digitar nem o que errar, e o botão de seguir só acende com a escolha feita.
// A lista vem pronta do servidor, na hora da loja.
// ──────────────────────────────────────────────────────────────────
import { useState } from "react";
import { ehMadrugada, janelaNaLista, rotuloDoDia, textoDoHorario } from "@/features/delivery/regras/agendamento";
import { useSairDoModal } from "./useSairDoModal";
import "./QuandoReceber.css";

const comMaiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/**
 * @param {object} props
 * @param {Array<{dia: string, horas: string[]}>} props.janelas o que a loja
 *   oferece; vazia quando ela abriu com o cliente nesta tela
 * @param {string} props.hoje hoje no calendário da loja, "YYYY-MM-DD"
 * @param {{dia: string, hora: string}|null} props.marcado
 * @param {boolean} [props.retirada]
 */
export default function QuandoReceber({ janelas, hoje, marcado, retirada = false, onEscolher, onVoltar, onAvancar }) {
  const fundo = useSairDoModal(onVoltar);
  const vale = janelaNaLista(janelas, marcado);
  const [diaAberto, setDiaAberto] = useState(marcado?.dia ?? null);
  // O dia pode sair da lista com a tela aberta (a hora passou, a meia-noite
  // virou): aí vale o primeiro que sobrou.
  const dia = janelas.find((d) => d.dia === diaAberto) ?? janelas[0];
  const abriu = janelas.length === 0;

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
          {abriu ? (
            <div className="vitrine__aviso" role="status">
              O estabelecimento acabou de abrir.{" "}
              {marcado
                ? `Seu pedido continua marcado para ${textoDoHorario(marcado, hoje)}.`
                : "Seu pedido pode ir agora, sem agendar."}
            </div>
          ) : (
            <>
              <div className="quando__dias" role="group" aria-label="Dia">
                {janelas.map((d) => (
                  <button
                    key={d.dia}
                    type="button"
                    className={`quando__opcao${d === dia ? " quando__opcao--ativa" : ""}`}
                    aria-pressed={d === dia}
                    onClick={() => setDiaAberto(d.dia)}
                  >
                    {comMaiuscula(rotuloDoDia(d.dia, hoje))}
                  </button>
                ))}
              </div>
              <div className="quando__horas" role="group" aria-label={`Horário, ${rotuloDoDia(dia.dia, hoje)}`}>
                {dia.horas.map((hora) => {
                  const ativa = marcado?.dia === dia.dia && marcado.hora === hora;
                  return (
                    <button
                      key={hora}
                      type="button"
                      className={`quando__opcao${ativa ? " quando__opcao--ativa" : ""}`}
                      aria-pressed={ativa}
                      onClick={() => onEscolher({ dia: dia.dia, hora })}
                    >
                      {hora}
                      {ehMadrugada(hora) && <> <span className="quando__madrugada">da madrugada</span></>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="modal-rodape">
          <button className="btn btn--primario quando__seguir" onClick={onAvancar} disabled={!abriu && !vale}>
            {abriu || vale ? "Ir para o pagamento" : "Escolha o horário"}
          </button>
        </div>
      </div>
    </div>
  );
}
