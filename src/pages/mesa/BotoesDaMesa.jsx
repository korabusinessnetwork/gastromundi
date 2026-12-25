import { useEffect, useState } from "react";
import { LuBellRing, LuCheck, LuReceipt } from "react-icons/lu";
import { botaoDaMesa, FECHADO, textoDaSituacao } from "@/features/qrNaMesa/regras/mesaDoCliente";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import "./BotoesDaMesa.css";

/**
 * Chamar o garçom e pedir a conta, sempre à mão embaixo da página (rodada 301). O que
 * aconteceu aparece logo acima dos botões, com a hora e o que esperar.
 *
 * Pedir a conta pergunta antes: um toque sem querer, rolando o cardápio, traria a conta
 * no meio do jantar, e o cliente não tem como desfazer. O "Ainda não" fica no lugar em
 * que o dedo acabou de tocar, então o segundo toque de um toque repetido não pede nada.
 *
 * `children` é a barra do pedido (rodada 320), em cima de tudo.
 */
export default function BotoesDaMesa({ mesa, situacao, libera, chamando, aviso, onChamar, children }) {
  const [confirmando, setConfirmando] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  // O botão que espera se solta sozinho, sem depender da consulta, e cada um na sua hora.
  useEffect(() => {
    let relogio;
    const conferir = () => {
      const hora = Date.now();
      setAgora(hora);
      const faltas = Object.values(libera).map((quando) => quando - hora).filter((falta) => falta > 0);
      if (faltas.length > 0) relogio = setTimeout(conferir, Math.min(...faltas));
    };
    conferir();
    return () => clearTimeout(relogio);
  }, [libera]);

  const garcom = botaoDaMesa("garcom", situacao, libera, agora);
  const conta = botaoDaMesa("conta", situacao, libera, agora);
  const recados = situacao.atendendo
    ? [["garcom", garcom], ["conta", conta]].map(([motivo, botao]) => ({ motivo, texto: textoDaSituacao(motivo, situacao[motivo], !botao.travado) })).filter((r) => r.texto)
    : [];

  return (
    <div className="botoes-mesa">
      <div className="botoes-mesa__dentro">
        {children}
        <div className="botoes-mesa__recados" role="status">
          {!situacao.atendendo && <p className="botoes-mesa__recado">{FECHADO}</p>}
          {recados.map(({ motivo, texto }) => (
            <p key={motivo} className="botoes-mesa__recado botoes-mesa__recado--certo">
              <LuCheck aria-hidden="true" />
              <span><strong>{texto.titulo}</strong> <span className="botoes-mesa__detalhe">{texto.detalhe}</span></span>
            </p>
          ))}
        </div>
        {aviso && <p className="botoes-mesa__aviso" role="alert">{aviso}</p>}

        {confirmando && !conta.travado ? (
          <div className="botoes-mesa__confirmar" role="group" aria-label="Confirmar o pedido da conta">
            <p>Pedir a conta da {rotuloDaMesa(mesa)}?</p>
            <div className="botoes-mesa__linha">
              <button type="button" className="botoes-mesa__botao botoes-mesa__botao--cheio" onClick={() => { setConfirmando(false); onChamar("conta"); }}>
                Sim, pedir a conta
              </button>
              <button type="button" className="botoes-mesa__botao" onClick={() => setConfirmando(false)}>Ainda não</button>
            </div>
          </div>
        ) : (
          <div className="botoes-mesa__linha">
            <button
              type="button"
              className="botoes-mesa__botao botoes-mesa__botao--cheio"
              disabled={garcom.travado || chamando !== null}
              onClick={() => onChamar("garcom")}
            >
              <LuBellRing aria-hidden="true" /> {chamando === "garcom" ? "Avisando…" : garcom.rotulo}
            </button>
            <button
              type="button"
              className="botoes-mesa__botao"
              disabled={conta.travado || chamando !== null}
              onClick={() => setConfirmando(true)}
            >
              <LuReceipt aria-hidden="true" /> {chamando === "conta" ? "Pedindo…" : conta.rotulo}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
