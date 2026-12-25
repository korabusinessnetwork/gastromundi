import { useEffect, useState } from "react";
import { LuBellRing, LuCheck, LuClipboardList, LuReceipt } from "react-icons/lu";
import { chaveDoChamado, tempoDoChamado } from "@/features/qrNaMesa/regras/chamados";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import { horaDoSalao } from "@/features/qrNaMesa/regras/pedidoDaMesa";
import { useToqueRepetido } from "@/features/contaPedida/hooks/useToqueRepetido";
import "./MesasChamando.css";

const ATUALIZAR_MS = 20_000;

/**
 * As mesas que chamaram pelo QR Code (rodada 301), no alto da lista de comandas, no
 * computador e no celular. Fica numa faixa própria, e não no cartão da comanda, porque
 * quem chama pode ainda nem ter comanda.
 *
 * Intuitivo porque a frase é a da mesa ("Mesa 5, Chama o garçom há 3 min"), quem espera
 * há mais tempo vem primeiro, e o único botão é a resposta que o garçom daria: "Já vou".
 * A mesa que mandou pedido (rodada 320) está na mesma fila, e o botão dela é "Ver pedido".
 */
export default function MesasChamando({ chamados, onAtender, onVerPedido }) {
  const [agora, setAgora] = useState(() => Date.now());
  // Os que esperam a resposta do banco: cada um trava só o próprio botão.
  const [ocupados, setOcupados] = useState([]);
  const alguem = chamados.length > 0;
  useEffect(() => {
    if (!alguem) return undefined;
    setAgora(Date.now());
    const relogio = setInterval(() => setAgora(Date.now()), ATUALIZAR_MS);
    return () => clearInterval(relogio);
  }, [alguem]);
  // A mesa atendida sai, e a seguinte sobe para debaixo do dedo.
  const acabouDeTrocar = useToqueRepetido(chamados.map(chaveDoChamado).join());

  if (!alguem) return null;

  const atender = async (chamado) => {
    const chave = chaveDoChamado(chamado);
    if (ocupados.includes(chave) || acabouDeTrocar()) return;
    setOcupados((antes) => [...antes, chave]);
    try {
      await onAtender(chamado);
    } finally {
      setOcupados((antes) => antes.filter((c) => c !== chave));
    }
  };

  return (
    <ul className="mesas-chamando" aria-label="Mesas chamando">
      {chamados.map((chamado) => {
        const mesa = rotuloDaMesa(chamado.mesa);
        const conta = chamado.motivo === "conta";
        const pedido = chamado.motivo === "pedido";
        const Icone = pedido ? LuClipboardList : conta ? LuReceipt : LuBellRing;
        return (
          <li key={chamado.id} className="mesas-chamando__item">
            <Icone className="mesas-chamando__icone" aria-hidden="true" />
            <span className="mesas-chamando__textos">
              <strong className="mesas-chamando__mesa">{mesa}</strong>
              <span className="mesas-chamando__tempo">{tempoDoChamado(chamado, Math.max(agora, Date.parse(chamado.chamado_em)))}</span>
              {conta && <span className="mesas-chamando__ajuda">Confira na mesa de qual comanda é</span>}
              {pedido && chamado.pego_por && <span className="mesas-chamando__ajuda">{chamado.pego_por} pegou às {horaDoSalao(chamado.pego_em)}, falta lançar</span>}
            </span>
            {pedido ? (
              <button type="button" className="mesas-chamando__botao" onClick={() => onVerPedido?.(chamado)} aria-label={`Ver pedido, ${mesa}`}>
                Ver pedido
              </button>
            ) : (
              <button
                type="button"
                className="mesas-chamando__botao"
                onClick={() => atender(chamado)}
                disabled={ocupados.includes(chaveDoChamado(chamado))}
                aria-label={`Já vou, ${mesa}`}
              >
                <LuCheck aria-hidden="true" /> Já vou
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
