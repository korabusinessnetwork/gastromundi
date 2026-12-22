// ──────────────────────────────────────────────────────────────────
// PedirDeNovo: o botão de cada pedido em Meus pedidos (rodada 232).
//
// Um toque refaz a sacola com o que foi pedido, no cardápio de hoje. Só há um
// segundo passo quando a sacola já tem alguma coisa: aí a pessoa escolhe entre
// juntar e trocar, porque trocar apaga o que ela montou. Com a loja sem
// receber pedidos o botão fica travado com o motivo embaixo: a barra da sacola
// não existe nessa hora, e o item entraria sem ninguém ver.
//
// Não envia nada: enche a sacola, e o caminho até confirmar é o de sempre.
// ──────────────────────────────────────────────────────────────────
import { useEffect, useId, useRef, useState } from "react";
import { pedidoPodeSerRefeito, refazerPedido } from "@/features/delivery/regras/pedirDeNovo";
import { LuRotateCcw } from "react-icons/lu";
import "./PedirDeNovo.css";

/**
 * @param {object} props
 * @param {object} props.pedido um pedido de meus_pedidos_delivery
 * @param {object} props.cardapio o cardápio que está no ar agora
 * @param {string} props.travado por que não dá para pedir agora; vazio quando dá
 * @param {number} props.itensNaSacola quantas unidades já estão na sacola
 * @param {(refeito: object, modo: {juntar: boolean, numero: string}) => void} props.onRefazer
 *   juntar falso tira da sacola o que já estava lá; numero é o do pedido
 * @param {() => void} props.onVerCardapio
 */
export default function PedirDeNovo({ pedido, cardapio, travado = "", itensNaSacola = 0, onRefazer, onVerCardapio }) {
  // null: só o botão. "perguntar": juntar ou trocar. "nada": nada do pedido
  // está disponível hoje.
  const [passo, setPasso] = useState(null);
  const idMotivo = useId();

  // A resposta aparece no lugar do botão. O foco vai junto: o leitor de tela
  // segue dali, e no último pedido da lista a tela rola até os botões novos.
  const respostaRef = useRef(null);
  useEffect(() => {
    if (passo) respostaRef.current?.focus();
  }, [passo]);

  // Servidor de antes da 20270303: sem o que falta para refazer, sem botão.
  if (!pedidoPodeSerRefeito(pedido)) return null;

  // A conta é refeita em cada toque, no botão e na resposta: o cardápio se
  // atualiza sozinho, e o pedido inteiro pode ter saído dele com a pergunta
  // aberta. Sem nada para pôr no lugar, a sacola não muda.
  function refazer(seguir) {
    const refeito = refazerPedido(pedido, cardapio);
    if (refeito.linhas.length === 0 && refeito.revisar.length === 0) setPasso("nada");
    else seguir(refeito);
  }
  const responder = (juntar) => refazer((refeito) => onRefazer(refeito, { juntar, numero: pedido.numero }));
  // Com a sacola vazia não há o que trocar, e não há o que perguntar.
  const aoTocar = () => (itensNaSacola > 0 ? refazer(() => setPasso("perguntar")) : responder(true));

  if (!travado && passo === "nada") {
    return (
      <div className="pedir-de-novo" ref={respostaRef} tabIndex={-1}>
        <p className="pedir-de-novo__texto" role="status">
          Nada deste pedido está disponível hoje.
        </p>
        <button type="button" className="pedir-de-novo__botao" onClick={onVerCardapio}>
          Ver o cardápio
        </button>
      </div>
    );
  }

  if (!travado && passo === "perguntar") {
    return (
      <div className="pedir-de-novo" ref={respostaRef} tabIndex={-1} role="group" aria-label="Sua sacola já tem itens">
        <p className="pedir-de-novo__texto" role="status">
          Sua sacola já tem {itensNaSacola === 1 ? "1 item" : `${itensNaSacola} itens`}. Quer juntar ou trocar? Trocar
          tira da sacola o que já está lá.
        </p>
        <button
          type="button"
          className="pedir-de-novo__botao pedir-de-novo__botao--principal"
          onClick={() => responder(true)}
        >
          Juntar com a sacola
        </button>
        <button type="button" className="pedir-de-novo__botao" onClick={() => responder(false)}>
          Trocar por este pedido
        </button>
        <button type="button" className="pedir-de-novo__voltar" onClick={() => setPasso(null)}>
          Voltar
        </button>
      </div>
    );
  }

  return (
    <div className="pedir-de-novo">
      <button
        type="button"
        className="pedir-de-novo__botao"
        onClick={aoTocar}
        disabled={!!travado}
        // Cada pedido tem o seu botão; quem ouve a tela precisa saber de qual.
        aria-label={`Pedir de novo, pedido ${pedido.numero}`}
        aria-describedby={travado ? idMotivo : undefined}
      >
        <LuRotateCcw aria-hidden="true" />
        Pedir de novo
      </button>
      {travado && (
        <p className="pedir-de-novo__motivo" id={idMotivo}>
          {travado}
        </p>
      )}
    </div>
  );
}
