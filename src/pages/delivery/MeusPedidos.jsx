// ──────────────────────────────────────────────────────────────────
// MeusPedidos — o que aconteceu com o pedido, sem criar conta.
//
// Antes, depois do "Pedido enviado!" o cliente não tinha mais nada: nem
// status, nem histórico, e nem o número do pedido se fechasse a aba. Aqui
// ele volta na página e encontra os próprios pedidos, porque o aparelho
// guarda uma identidade anônima (ver lib/deliveryDispositivo.js).
//
// Intuitividade (princípio nº 1): o estado do pedido é uma frase do dia a
// dia ("Saiu para entrega"), não um código; a linha do tempo mostra onde
// ele está sem exigir leitura; e "Pedir de novo" (PedirDeNovo.jsx) existe
// porque repetir o último pedido é o motivo nº 1 de alguém abrir esta tela.
// ──────────────────────────────────────────────────────────────────
import { useState } from "react";
import { formatarPreco } from "@/features/delivery/delivery";
import { pedidoAntigo } from "@/features/delivery/regras/pedirDeNovo";
import { textoDoAgendado } from "@/features/delivery/regras/agendamento";
import { useSairDoModal } from "./useSairDoModal";
import { useRepetirEnquantoVisivel } from "./useRepetirEnquantoVisivel";
import PedirDeNovo from "./PedirDeNovo";
import BotaoFalarComALoja from "./BotaoFalarComALoja";
import { LuReceipt } from "react-icons/lu";
import "./MeusPedidos.css";

// Os mesmos estados do painel do estabelecimento (lib/deliveryPedidos.js),
// ditos para quem está esperando a comida e não para quem a despacha:
// "Novo pedido" é a visão de quem recebe; quem pediu quer saber que o
// restaurante VIU.
const ETAPAS = [
  { id: "recebido", cliente: "Pedido recebido" },
  { id: "em_preparo", cliente: "Em preparo" },
  { id: "saiu_entrega", cliente: "Saiu para entrega" },
  { id: "entregue", cliente: "Entregue" },
];

const ETAPAS_RETIRADA = [
  { id: "recebido", cliente: "Pedido recebido" },
  { id: "em_preparo", cliente: "Em preparo" },
  { id: "saiu_entrega", cliente: "Pronto para retirar" },
  { id: "entregue", cliente: "Retirado" },
];

export function etapasDoPedido(tipoEntrega) {
  return tipoEntrega === "retirada" ? ETAPAS_RETIRADA : ETAPAS;
}

// O pedido agendado (rodada 300) espera a hora dele e vai direto para o preparo:
// na trilha, "Agendado" fica no lugar de "Pedido recebido".
const ETAPA_AGENDADO = { id: "agendado", cliente: "Agendado" };

/**
 * Em que passo o pedido está, e como se chama esse passo para o cliente.
 * Pura. `indice` é -1 quando o pedido saiu do fluxo (cancelado).
 */
export function situacaoDoPedido(pedido) {
  const doTipo = etapasDoPedido(pedido?.tipo_entrega);
  const etapas = pedido?.agendado ? [ETAPA_AGENDADO, ...doTipo.slice(1)] : doTipo;
  if (pedido?.status === "cancelado") {
    return { indice: -1, rotulo: "Cancelado", cancelado: true, etapas };
  }
  const indice = etapas.findIndex((e) => e.id === pedido?.status);
  return {
    indice,
    // Status desconhecido (o painel pode ganhar um novo antes desta tela)
    // não vira código na cara do cliente: sem etapa conhecida, a frase
    // honesta é a de que o pedido está andando.
    rotulo: indice >= 0 ? etapas[indice].cliente : "Em andamento",
    cancelado: false,
    etapas,
  };
}

/** "hoje às 19:42" / "12/09 às 19:42" — data só quando não é hoje. */
export function quando(iso, agora = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const mesmoDia =
    d.getDate() === agora.getDate() &&
    d.getMonth() === agora.getMonth() &&
    d.getFullYear() === agora.getFullYear();
  if (mesmoDia) return `hoje às ${hora}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${hora}`;
}

/**
 * Há quanto tempo a lista chegou, numa frase discreta: "Atualizado agora",
 * "Atualizado há 3 min" e, passada uma hora, "Atualizado às 19:42". É o que
 * diz ao cliente que o status na tela é o de agora (a tela se atualiza
 * sozinha), e que está velho quando a rede não deixa atualizar.
 * Pura: `agora` vem de fora.
 * @param {number|null|undefined} em instante (ms) da última atualização
 * @param {number} agora instante (ms) de agora
 * @returns {string} vazio quando ainda não houve atualização
 */
export function rotuloAtualizacao(em, agora) {
  const instante = Number(em);
  if (em === null || em === undefined || !Number.isFinite(instante)) return "";
  const minutos = Math.floor(Math.max(0, Number(agora) - instante) / 60000);
  if (minutos < 1) return "Atualizado agora";
  if (minutos < 60) return `Atualizado há ${minutos} min`;
  const hora = new Date(instante).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `Atualizado às ${hora}`;
}

// A frase do "Atualizado há N min" é refeita a cada 15 segundos, só com a
// aba à vista.
const TIQUE_DO_ROTULO_MS = 15 * 1000;

function Pedido({ pedido, agora, pedirDeNovo, onVerCardapio, whatsappDaLoja }) {
  const { indice, rotulo, cancelado, etapas } = situacaoDoPedido(pedido);
  const itens = Array.isArray(pedido.itens) ? pedido.itens : [];
  // Para quando é, enquanto isso ainda importa.
  const terminou = cancelado || pedido.status === "entregue";
  const marcado = terminou ? "" : textoDoAgendado(pedido.agendado, agora);

  return (
    <div className={`meu-pedido${cancelado ? " meu-pedido--cancelado" : ""}`}>
      <div className="meu-pedido__topo">
        <span className="meu-pedido__numero">Pedido {pedido.numero}</span>
        <span className="meu-pedido__quando">{quando(pedido.created_at)}</span>
      </div>

      <div className={`meu-pedido__status${cancelado ? " meu-pedido__status--cancelado" : ""}`}>
        {rotulo}
      </div>
      {marcado && <p className="meu-pedido__marcado">Para {marcado}</p>}

      {/* Linha do tempo: onde o pedido está, sem precisar ler. Some no
          cancelado — não há caminho a percorrer. */}
      {!cancelado && (
        <ol className="meu-pedido__trilha" aria-label={`Situação: ${rotulo}`}>
          {etapas.map((e, i) => (
            <li
              key={e.id}
              className={`meu-pedido__passo${i <= indice ? " meu-pedido__passo--feito" : ""}`}
            >
              <span className="meu-pedido__passo-bolinha" aria-hidden="true" />
              <span className="meu-pedido__passo-texto">{e.cliente}</span>
            </li>
          ))}
        </ol>
      )}

      {itens.length > 0 && (
        <p className="meu-pedido__itens">
          {itens.map((i) => `${i.qtd}× ${i.nome}`).join(" · ")}
        </p>
      )}

      <div className="meu-pedido__rodape">
        <span className="meu-pedido__total">{formatarPreco(pedido.total)}</span>
        <span className="meu-pedido__tipo">
          {pedido.tipo_entrega === "retirada" ? "Retirada no local" : "Entrega"}
        </span>
      </div>

      {/* Falar com a loja sobre ESTE pedido: a mensagem já leva o número,
          e a loja não precisa perguntar qual é. Vale também para o
          cancelado, que é justamente quando a pessoa quer saber o porquê. */}
      <BotaoFalarComALoja whatsapp={whatsappDaLoja} numeroDoPedido={pedido.numero} onde="pedido" />

      {pedirDeNovo && pedidoAntigo(pedido, agora) && (
        <PedirDeNovo pedido={pedido} {...pedirDeNovo} onVerCardapio={onVerCardapio} />
      )}
    </div>
  );
}

/**
 * `pedirDeNovo` é o que o botão de cada pedido precisa saber da página:
 * { lerCardapio, travado, itensNaSacola, onRefazer } (ver PedirDeNovo.jsx).
 * Daqui cada botão recebe também `outroLendo`: um pedido de cada vez.
 * `whatsappDaLoja` é o número do botão "Falar com a loja no WhatsApp" de cada
 * pedido; null esconde o botão.
 */
export default function MeusPedidos({
  pedidos,
  carregando,
  erro,
  atualizadoEm = null,
  onFechar,
  onTentarDeNovo,
  onEsquecer,
  pedirDeNovo = null,
  whatsappDaLoja = null,
}) {
  // Sair daqui: tocar fora ou apertar Esc. Arrastar para selecionar
  // texto dentro do painel NÃO fecha — era esse o defeito.
  const fundo = useSairDoModal(onFechar);
  const lista = pedidos ?? [];
  const temPedidos = lista.length > 0;
  const vazio = !carregando && !erro && !temPedidos;
  // A lista se atualiza sozinha a cada 45 segundos. Com pedidos na tela, a
  // atualização acontece por baixo: piscar "Carregando…" ou um erro grande a
  // cada volta do relógio esconderia justamente o status que a pessoa lê.
  const [agora, setAgora] = useState(() => Date.now());
  useRepetirEnquantoVisivel(() => setAgora(Date.now()), TIQUE_DO_ROTULO_MS, temPedidos);
  const rotulo = rotuloAtualizacao(atualizadoEm, Math.max(agora, Number(atualizadoEm) || 0));

  // Pedir de novo, um pedido de cada vez (ajuste da rodada 292): enquanto um
  // confere os preços, o botão dos outros espera. Antes, tocar no segundo
  // durante a leitura do primeiro o descartava calado, e as duas respostas
  // chegando juntas punham os dois pedidos na sacola.
  const [lendoNumero, setLendoNumero] = useState(null);
  const pedirDeNovoDo = (numero) =>
    pedirDeNovo && {
      ...pedirDeNovo,
      outroLendo: lendoNumero !== null && lendoNumero !== numero,
      lerCardapio: async () => {
        setLendoNumero(numero);
        try {
          return await pedirDeNovo.lerCardapio();
        } finally {
          setLendoNumero((atual) => (atual === numero ? null : atual));
        }
      },
    };

  return (
    <div className="modal-fundo" {...fundo}>
      <div className="modal-painel">
        <div className="modal-topo">
          <h2 className="modal-titulo">Meus pedidos</h2>
          <button className="modal-fechar" onClick={onFechar} aria-label="Fechar">
            ×
          </button>
        </div>

        <div className="modal-corpo">
          {carregando && !temPedidos && (
            <div className="vitrine__aviso">Carregando seus pedidos…</div>
          )}

          {!carregando && erro && !temPedidos && (
            <div className="vitrine__aviso vitrine__aviso--erro" role="alert">
              <span>Não conseguimos carregar seus pedidos agora.</span>
              <button type="button" className="vitrine__aviso-acao" onClick={onTentarDeNovo}>
                Tentar de novo
              </button>
            </div>
          )}

          {/* Com pedidos na tela, a falha da atualização não apaga nada: o
              rótulo mostra há quanto tempo é o que está ali. */}
          {!carregando && erro && temPedidos && (
            <div className="vitrine__aviso">
              <span>Não conseguimos atualizar agora. Tentamos de novo sozinhos em instantes.</span>
              <button type="button" className="vitrine__aviso-acao" onClick={onTentarDeNovo}>
                Tentar de novo
              </button>
            </div>
          )}

          {temPedidos && rotulo && <p className="meus-pedidos__atualizado">{rotulo}</p>}

          {vazio && (
            <div className="vitrine__estado">
              <div className="vitrine__estado-emoji"><LuReceipt aria-hidden="true" /></div>
              <p>
                Seus pedidos aparecem aqui assim que você fizer o primeiro, sem
                precisar criar conta.
              </p>
            </div>
          )}

          {lista.map((p) => (
            <Pedido
              key={p.numero}
              pedido={p}
              agora={agora}
              pedirDeNovo={pedirDeNovoDo(p.numero)}
              onVerCardapio={onFechar}
              whatsappDaLoja={whatsappDaLoja}
            />
          ))}

          {temPedidos && (
            <>
              {/* A verdade sobre o que isto é: fica guardado NESTE aparelho.
                  Prometer histórico eterno seria mentir para quem vai trocar
                  de celular. */}
              <p className="meus-pedidos__nota">
                Seus pedidos ficam guardados neste aparelho, sem cadastro. Se você
                limpar o navegador ou trocar de celular, eles somem daqui.
              </p>
              {/* Saída de quem pediu do celular de outra pessoa: sem isto, os
                  pedidos dela ficariam visíveis ali para sempre. */}
              <p className="meus-pedidos__nota">
                Limpar tira daqui os pedidos, o endereço e o que estiver na sacola.
              </p>
              <button type="button" className="meus-pedidos__esquecer" onClick={onEsquecer}>
                Não é você? Limpar deste aparelho
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
