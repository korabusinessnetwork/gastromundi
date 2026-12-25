import { useRef, useState } from "react";
import { comecarPedidoAgendado, mensagemFalhaAoComecar } from "@/features/delivery/dados/deliveryPedidos";
import { diaEHoraDoPedido, situacaoDoAgendado, textoDoHorario } from "@/features/delivery/regras/agendamento";
import { formatarTelefone } from "@/lib/telefone";
import { hojeLocalISO } from "@/utils/datas";
import "./ComecarPreparo.css";

/** Até quantos minutos antes da hora o toque começa sem perguntar. */
const CEDO_DEMAIS_MIN = 15;

/**
 * O botão "Começar o preparo" do pedido agendado, no computador e no celular
 * (rodada 300). Um toque cria a comanda, manda para a cozinha e imprime, como um
 * pedido que acabou de chegar.
 *
 * Intuitivo porque pergunta só quando há o que decidir: muito antes da hora (o
 * toque sem querer poria na cozinha o pedido de amanhã, e isso não tem volta) e
 * quando algo do pedido acabou ou saiu do cardápio, dito pelo nome. Na hora, é um
 * toque só.
 *
 * @param {object} props
 * @param {object} props.pedido
 * @param {{username?: string, name?: string, role?: string}} [props.operador] quem toca,
 *   inteiro: o login, o nome e o cargo vão para o registro (reteste 3 pela tela, rodada 298)
 * @param {boolean} [props.podeCancelar] esta pessoa cancela o pedido desta tela. Quem
 *   não cancela lê a quem pedir, quando algo acabou e o cliente pode desistir
 * @param {(r: {jaComecou: boolean}) => void} props.onComecou
 * @param {(mensagem: string, error: object) => void} props.onErro
 */
export default function ComecarPreparo({ pedido, operador, podeCancelar = false, onComecou, onErro }) {
  // null: só o botão. "cedo": falta muito. "falta": algo do pedido acabou.
  const [pergunta, setPergunta] = useState(null);
  const [emFalta, setEmFalta] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);

  async function comecar(mesmoAssim) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    const r = await comecarPedidoAgendado(pedido, { mesmoAssim, operador });
    ocupado.current = false;
    setEnviando(false);
    if (r.error) {
      onErro(mensagemFalhaAoComecar(r.error), r.error);
      return;
    }
    if (r.emFalta.length > 0) {
      setEmFalta(r.emFalta);
      setPergunta("falta");
      return;
    }
    setPergunta(null);
    onComecou({ jaComecou: r.jaComecou });
  }

  function aoTocar() {
    const { etapa, minutos } = situacaoDoAgendado(pedido);
    if (etapa === "cedo" && minutos > CEDO_DEMAIS_MIN) setPergunta("cedo");
    else comecar(false);
  }

  const botao = (rotulo, acao) => (
    <button type="button" className="comecar-preparo__botao" onClick={acao} disabled={enviando}>
      {enviando ? "Começando…" : rotulo}
    </button>
  );

  if (!pergunta) return <div className="comecar-preparo">{botao("Começar o preparo", aoTocar)}</div>;

  return (
    <div className="comecar-preparo comecar-preparo--pergunta" role={pergunta === "falta" ? "alert" : "group"}>
      {pergunta === "cedo" ? (
        <p className="comecar-preparo__texto">
          Este pedido é para {textoDoHorario(diaEHoraDoPedido(pedido), hojeLocalISO())}. Quer começar agora?
        </p>
      ) : (
        <div className="comecar-preparo__texto">
          <strong>Acabou ou saiu do cardápio depois do pedido:</strong>
          <ul className="comecar-preparo__lista">
            {emFalta.map((nome) => <li key={nome}>{nome}</li>)}
          </ul>
          Fale com o cliente antes{pedido.cliente_telefone ? `, ${formatarTelefone(pedido.cliente_telefone)}` : ""}, ou comece se der para fazer.
          {!podeCancelar && " Se o cliente desistir, peça para a gerência cancelar em Delivery, Pedidos."}
        </div>
      )}
      <div className="comecar-preparo__acoes">
        {pergunta === "cedo" ? botao("Começar agora", () => comecar(false)) : botao("Começar mesmo assim", () => comecar(true))}
        <button type="button" className="comecar-preparo__voltar" onClick={() => setPergunta(null)} disabled={enviando}>
          Voltar
        </button>
      </div>
    </div>
  );
}
