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
//
// Rodada 292: a sacola refeita diz "com os preços de hoje", e o cardápio que a
// página guarda pode ter até 2 minutos. Por isso cada toque lê o cardápio de
// agora antes de montar, com o botão dizendo que está conferindo. Sem essa
// leitura (sem internet, ou erro) a tela diz isso e a sacola não muda: montar
// com o preço velho seria mostrar o aviso ao lado do número errado.
//
// Ajuste da revisão da rodada 292: esperar a leitura não desliga o botão
// tocado (o botão desligado perde o foco, que cai no body), só o marca como
// ocupado; um pedido lendo faz os outros esperarem; e a loja que fechou desde
// que a página abriu é dita em voz alta, com o foco indo para o motivo.
// ──────────────────────────────────────────────────────────────────
import { useEffect, useId, useRef, useState } from "react";
import { pedidoPodeSerRefeito, refazerPedido } from "@/features/delivery/regras/pedirDeNovo";
import { LuRotateCcw } from "react-icons/lu";
import "./PedirDeNovo.css";

/**
 * O que dizer quando o cardápio de agora não veio. Sem rede o aparelho sabe
 * dizer; com rede, a falha foi do nosso lado e passa sozinha.
 */
function fraseDaFalha() {
  const semInternet = typeof navigator !== "undefined" && navigator.onLine === false;
  return semInternet
    ? "Você está sem internet, e a sacola não mudou. Quando a conexão voltar, toque de novo."
    : "Não conseguimos conferir os preços de hoje, e a sacola não mudou. Tente de novo em instantes.";
}

/**
 * @param {object} props
 * @param {object} props.pedido um pedido de meus_pedidos_delivery
 * @param {() => Promise<{cardapio?: object, travado?: string, erro?: boolean}>} props.lerCardapio
 *   lê no banco o cardápio de agora (e o põe na página). Devolve o cardápio e,
 *   quando a loja não aceita pedido nesse instante, o motivo; ou erro
 * @param {string} props.travado por que não dá para pedir agora; vazio quando dá
 * @param {boolean} props.outroLendo outro pedido da lista está conferindo os
 *   preços: este espera, para não montarem a sacola os dois ao mesmo tempo
 * @param {number} props.itensNaSacola quantas unidades já estão na sacola
 * @param {(refeito: object, modo: {juntar: boolean, numero: string}) => void} props.onRefazer
 *   juntar falso tira da sacola o que já estava lá; numero é o do pedido
 * @param {() => void} props.onVerCardapio
 */
export default function PedirDeNovo({
  pedido,
  lerCardapio,
  travado = "",
  outroLendo = false,
  itensNaSacola = 0,
  onRefazer,
  onVerCardapio,
}) {
  // null: só o botão. "perguntar": juntar ou trocar. "nada": nada do pedido
  // está disponível hoje.
  const [passo, setPasso] = useState(null);
  // Qual toque espera o cardápio de agora: "pedir", "juntar" ou "trocar".
  const [lendo, setLendo] = useState(null);
  // A frase de quando a leitura não veio; vazia quando veio.
  const [falha, setFalha] = useState("");
  // O toque descobriu que a loja fechou: o motivo que a página passa a
  // mostrar é anunciado e recebe o foco, porque o botão travado não pode
  // ficar com ele.
  const [fechouNoToque, setFechouNoToque] = useState(false);
  // A loja reabriu: se fechar de novo sem um toque, o motivo aparece calado,
  // como na abertura da página, e não puxa o foco de onde a pessoa estiver.
  const [travadoVisto, setTravadoVisto] = useState(travado);
  if (travado !== travadoVisto) {
    setTravadoVisto(travado);
    if (!travado) setFechouNoToque(false);
  }
  const idMotivo = useId();

  // Quem fecha Meus pedidos no meio da leitura desistiu: a resposta que chega
  // depois não abre a sacola sozinha.
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  // A resposta aparece no lugar do botão. O foco vai junto: o leitor de tela
  // segue dali, e no último pedido da lista a tela rola até os botões novos.
  const respostaRef = useRef(null);
  useEffect(() => {
    if (passo) respostaRef.current?.focus();
  }, [passo]);
  const motivoRef = useRef(null);
  useEffect(() => {
    if (fechouNoToque && travado) motivoRef.current?.focus();
  }, [fechouNoToque, travado]);

  // Servidor de antes da 20270303: sem o que falta para refazer, sem botão.
  if (!pedidoPodeSerRefeito(pedido)) return null;

  // A conta é refeita em cada toque, no botão e na resposta, sobre o cardápio
  // lido naquele toque: o preço pode ter mudado e o pedido inteiro pode ter
  // saído do cardápio com a pergunta aberta. Sem nada para pôr no lugar, a
  // sacola não muda.
  async function refazer(toque, seguir) {
    if (lendo || outroLendo) return;
    setLendo(toque);
    setFalha("");
    let lido;
    try {
      lido = await lerCardapio();
    } catch {
      lido = { erro: true };
    }
    if (!montado.current) return;
    setLendo(null);
    if (lido?.erro || !lido?.cardapio) {
      setFalha(fraseDaFalha());
      return;
    }
    // A loja fechou (ou parou de receber pedidos) desde que a página abriu: a
    // página já trava o botão com o motivo, e nada entra escondido na sacola.
    if (lido.travado) {
      setPasso(null);
      setFechouNoToque(true);
      return;
    }
    const refeito = refazerPedido(pedido, lido.cardapio);
    if (refeito.linhas.length === 0 && refeito.revisar.length === 0) setPasso("nada");
    else seguir(refeito);
  }
  const responder = (juntar, toque) =>
    refazer(toque, (refeito) => onRefazer(refeito, { juntar, numero: pedido.numero }));
  // Com a sacola vazia não há o que trocar, e não há o que perguntar.
  const aoTocar = () =>
    itensNaSacola > 0 ? refazer("pedir", () => setPasso("perguntar")) : responder(true, "pedir");
  const conferindo = "Conferindo os preços de hoje…";
  // Esperar a própria leitura não desliga o botão: desligado, o botão com o
  // foco o perde, e quem usa teclado ou leitor de tela perde o lugar. Fica
  // marcado como indisponível, e o toque repetido para no começo de refazer.
  const esperando = lendo ? true : undefined;
  const avisoDeFalha = falha && (
    <p className="pedir-de-novo__falha" role="alert">
      {falha}
    </p>
  );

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
          onClick={() => responder(true, "juntar")}
          disabled={outroLendo}
          aria-disabled={esperando}
          aria-busy={lendo === "juntar"}
        >
          {lendo === "juntar" ? conferindo : "Juntar com a sacola"}
        </button>
        <button
          type="button"
          className="pedir-de-novo__botao"
          onClick={() => responder(false, "trocar")}
          disabled={outroLendo}
          aria-disabled={esperando}
          aria-busy={lendo === "trocar"}
        >
          {lendo === "trocar" ? conferindo : "Trocar por este pedido"}
        </button>
        {/* Voltar no meio da leitura deixaria a resposta abrir a sacola
            depois de a pessoa desistir: ele espera também, com cara de quem
            espera (PedirDeNovo.css). */}
        <button
          type="button"
          className="pedir-de-novo__voltar"
          onClick={() => !lendo && setPasso(null)}
          aria-disabled={esperando}
        >
          Voltar
        </button>
        {avisoDeFalha}
      </div>
    );
  }

  return (
    <div className="pedir-de-novo">
      <button
        type="button"
        className="pedir-de-novo__botao"
        onClick={aoTocar}
        disabled={!!travado || outroLendo}
        aria-disabled={esperando}
        aria-busy={!!lendo}
        // Cada pedido tem o seu botão; quem ouve a tela precisa saber de qual.
        aria-label={`${lendo ? "Conferindo os preços de hoje" : "Pedir de novo"}, pedido ${pedido.numero}`}
        aria-describedby={travado ? idMotivo : undefined}
      >
        <LuRotateCcw aria-hidden="true" />
        {lendo ? conferindo : "Pedir de novo"}
      </button>
      {travado && (
        // Depois de um toque, o motivo nasce de novo como alerta (a chave
        // troca o elemento), para o leitor de tela o dizer.
        <p
          key={fechouNoToque ? "anunciado" : "motivo"}
          ref={motivoRef}
          className="pedir-de-novo__motivo"
          id={idMotivo}
          role={fechouNoToque ? "alert" : undefined}
          tabIndex={fechouNoToque ? -1 : undefined}
        >
          {travado}
        </p>
      )}
      {!travado && avisoDeFalha}
    </div>
  );
}
