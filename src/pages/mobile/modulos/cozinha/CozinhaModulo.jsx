import { useState } from "react";
import {
  LuArrowLeft,
  LuCheck,
  LuChefHat,
  LuCircleCheck,
  LuClock,
  LuFlame,
  LuTriangleAlert,
  LuUndo2,
} from "react-icons/lu";
import { usePainelDaCozinha } from "@/features/cozinha/hooks/usePainelDaCozinha";
import AvisosDaCozinha from "@/features/cozinha/componentes/AvisosDaCozinha";
import BotaoReceita from "@/features/cozinha/componentes/BotaoReceita";
import JanelaReceita from "@/features/cozinha/componentes/JanelaReceita";
import RotuloAcabou from "@/features/cozinha/componentes/RotuloAcabou";
import TotalAFazer from "@/features/cozinha/componentes/TotalAFazer";
import {
  estaAtrasado,
  statusCozinha,
  referenciaDaEtapa,
  formatarTempoDecorrido,
  tempoDecorridoMin,
} from "@/features/cozinha/dados/cozinha";
import { escolhasNoTexto, horaDaChegada, nomeDaRodada } from "@/features/cozinha/regras/rodadas";
import "../modulos.css";
import "./CozinhaModulo.css";

/**
 * CozinhaModulo — tela mobile da Cozinha/KDS no Palm (tela 1i do redesign).
 *
 * O estado e as ações são os do computador (`usePainelDaCozinha`): cada cartão é
 * uma rodada da comanda, o que ela ganhou num lançamento (rodada 251), com a
 * proteção contra duas estações avançarem a mesma, o Total a fazer no topo e o
 * caminho de volta para o toque errado.
 *
 * Aqui, em vez das 3 colunas do desktop (que não cabem no celular), a mesma
 * informação vira 1 lista + chips de filtro: o cozinheiro vê uma etapa por vez,
 * com a próxima ação como único botão grande do cartão.
 *
 * Tocar num item abre o "Acabou" (rodada 231), a mesma peça do computador, que
 * tira o prato de todas as telas de venda. A resposta aparece onde a pessoa
 * está: no rótulo do item e num recado preso acima da barra de abas, porque a
 * tela inteira rola e o topo dela fica fora da vista. O avanço que não saiu usa o
 * mesmo recado.
 *
 * Ao lado do item que tem ficha técnica, "Receita" (rodada 346) mostra como se faz,
 * também com a mesma peça do computador.
 */

// Quantos produtos o Total a fazer mostra antes de "Ver todos".
const LIMITE_DO_TOTAL = 4;

const FILTROS = [
  { chave: "aguardando", rotulo: "Fila" },
  { chave: "em_preparo", rotulo: "Em preparo" },
  { chave: "pronto", rotulo: "Prontos" },
];

const VAZIOS = {
  aguardando: {
    Icone: LuChefHat,
    titulo: "Nada na fila",
    texto: "Quando o salão lançar um pedido, ele aparece aqui na hora.",
  },
  em_preparo: {
    Icone: LuFlame,
    titulo: "Nada em preparo",
    texto: 'Abra a fila e toque em "Começar preparo" para o próximo pedido.',
  },
  pronto: {
    Icone: LuCircleCheck,
    titulo: "Nada pronto ainda",
    texto: "Os pedidos que você finalizar ficam listados aqui.",
  },
};

/**
 * Rótulo curto da comanda para o KDS na mão: número puro vira `#42` (cabe no
 * topo do cartão junto com a mesa); nome livre ("Mesa VIP") passa intacto.
 * Variante compacta do `fmtComanda` do Palm — mesma regra, texto mais curto.
 */
function rotuloComanda(comanda) {
  const valor = String(comanda ?? "").trim();
  return /^\d+$/.test(valor) ? `#${valor}` : valor;
}

export default function CozinhaModulo({ onVoltar }) {
  const {
    colunas, total, loading, erro: erroCarga, recarregar, avisos, receitas, processando, comecar, terminar, voltar,
  } = usePainelDaCozinha();
  const [filtro, setFiltro] = useState("aguardando");

  const lista = colunas[filtro];
  const naFila = colunas.aguardando.length;

  return (
    <div className="mod-tela">
      <header className="mod-header">
        <div className="mod-header__textos">
          <h1 className="mod-header__titulo">Cozinha</h1>
          <p className="mod-header__subtitulo">
            {naFila === 1 ? "1 pedido na fila" : `${naFila} pedidos na fila`}
          </p>
        </div>
        <button
          type="button"
          className="mod-header__voltar"
          onClick={onVoltar}
          aria-label="Voltar"
        >
          <LuArrowLeft aria-hidden="true" />
        </button>
      </header>

      <AvisosDaCozinha avisos={avisos} />
      {receitas.item && <JanelaReceita receitas={receitas} />}
      <TotalAFazer total={total} limite={LIMITE_DO_TOTAL} />

      <div className="mod-chips" role="tablist" aria-label="Etapa do preparo">
        {FILTROS.map(({ chave, rotulo }) => (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={filtro === chave}
            className={`mod-chip${filtro === chave ? " mod-chip--ativo" : ""}`}
            onClick={() => setFiltro(chave)}
          >
            {rotulo}
            <span className="mod-chip__contador">{colunas[chave].length}</span>
          </button>
        ))}
      </div>

      {/* Falha na carga: a lista pode estar incompleta, e a cozinha precisa saber. */}
      {erroCarga ? (
        <div className="mod-falha-carga" role="alert">
          <span className="mod-falha-carga__texto">
            Não deu para carregar os pedidos. Pode haver pedido esperando fora desta lista.
          </span>
          <button type="button" className="mod-falha-carga__btn" onClick={recarregar} disabled={loading}>
            {loading ? "Tentando…" : "Tentar de novo"}
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="mod-carregando">Carregando pedidos…</p>
      ) : lista.length === 0 ? (
        <Vazio filtro={filtro} />
      ) : (
        <div className="mod-lista">
          {lista.map((pedido) => (
            <CartaoPedido
              key={pedido.chave}
              pedido={pedido}
              processando={processando(pedido)}
              onComecar={() => comecar(pedido)}
              onPronto={() => terminar(pedido)}
              onVoltarPasso={() => voltar(pedido)}
              onTocarItem={avisos.disponivel ? avisos.tocarNoItem : null}
              foraDaVenda={avisos.foraDaVenda}
              receitas={receitas}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Vazio({ filtro }) {
  const { Icone, titulo, texto } = VAZIOS[filtro] ?? VAZIOS.aguardando;
  return (
    <div className="mod-vazio">
      <Icone aria-hidden="true" />
      <p className="mod-vazio__titulo">{titulo}</p>
      <p className="mod-vazio__texto">{texto}</p>
    </div>
  );
}

/** "2× Batata frita (sem sal)", para o cartão compacto não perder a escolha nem a observação. */
function itemNumaLinha(item) {
  const detalhes = [escolhasNoTexto(item), ...(Array.isArray(item.obs) ? item.obs : [])].filter(Boolean).join(" · ");
  return `${item.qty ?? 1}× ${item.name}${detalhes ? ` (${detalhes})` : ""}`;
}

function Titulo({ pedido }) {
  return (
    <span className="mod-cartao__titulo">
      {rotuloComanda(pedido.comanda)}
      {pedido.mesa ? <span className="cozinha-modulo__mesa"> Mesa {pedido.mesa}</span> : null}
    </span>
  );
}

/** Que rodada é e quando ela chegou. */
function Chegada({ pedido }) {
  if (!pedido.porRodada) return null;
  const rodada = nomeDaRodada(pedido);
  return (
    <div className="cozinha-modulo__chegada">
      {rodada ? <span className="cozinha-modulo__rodada">{rodada}</span> : null}
      <span className="cozinha-modulo__hora">{horaDaChegada(pedido.created_at)}</span>
    </div>
  );
}

/** O caminho de volta do toque errado, um passo só. */
function BotaoVoltar({ pedido, processando, onVoltarPasso }) {
  if (!pedido.porRodada) return null;
  return (
    <button type="button" className="mod-botao mod-botao--fantasma mod-botao--bloco" onClick={onVoltarPasso} disabled={processando}>
      <LuUndo2 aria-hidden="true" />
      {pedido.status_cozinha === "pronto" ? "Voltar para o preparo" : "Voltar para a fila"}
    </button>
  );
}

function CartaoPedido({ pedido, processando, onComecar, onPronto, onVoltarPasso, onTocarItem, foraDaVenda, receitas }) {
  const status = statusCozinha(pedido);
  const itens = pedido.items;
  const atrasado = estaAtrasado(pedido);

  if (status === "pronto") {
    const desdePronto = formatarTempoDecorrido(tempoDecorridoMin(pedido.pronto_em));
    return (
      <article className="mod-cartao mod-cartao--green cozinha-modulo__cartao--compacto">
        <div className="mod-cartao__topo">
          <Titulo pedido={pedido} />
          <span className="mod-badge mod-badge--ok">
            <LuCheck aria-hidden="true" />
            Pronto
          </span>
        </div>
        <Chegada pedido={pedido} />
        {/* A mesma mesa pode ter dois cartões prontos: os itens dizem qual é qual. */}
        <p className="cozinha-modulo__resumo">
          {itens.map((item) => itemNumaLinha(item)).join(", ")}
        </p>
        <p className="mod-cartao__sub">pronto há {desdePronto}</p>
        <BotaoVoltar pedido={pedido} processando={processando} onVoltarPasso={onVoltarPasso} />
      </article>
    );
  }

  const emPreparo = status === "em_preparo";
  const referencia = referenciaDaEtapa(pedido);
  const tempo = formatarTempoDecorrido(tempoDecorridoMin(referencia));

  return (
    <article className={`mod-cartao ${emPreparo ? "mod-cartao--warn" : "mod-cartao--azul"}`}>
      <div className="mod-cartao__topo">
        <Titulo pedido={pedido} />

        {emPreparo ? (
          <span className={`mod-badge mod-badge--warn${atrasado ? " cozinha-modulo__badge--atrasado" : ""}`}>
            {atrasado ? <LuTriangleAlert aria-hidden="true" /> : <LuFlame aria-hidden="true" />}
            Em preparo · {tempo}
          </span>
        ) : (
          <span className={`cozinha-modulo__tempo${atrasado ? " cozinha-modulo__tempo--atrasado" : ""}`}>
            {atrasado ? <LuTriangleAlert aria-hidden="true" /> : <LuClock aria-hidden="true" />}
            {tempo}
          </span>
        )}
      </div>

      <Chegada pedido={pedido} />

      <ul className="cozinha-modulo__itens itens-com-receita">
        {itens.map((item, idx) => {
          const escolhas = escolhasNoTexto(item);
          const conteudo = (
            <>
              <span className="cozinha-modulo__itemQtd">{item?.qty ?? 1}×</span>{" "}
              <span className="cozinha-modulo__itemNome">{item?.name}</span>
              {Array.isArray(item?.obs) && item.obs.length > 0 ? (
                <span className="cozinha-modulo__itemObs">, {item.obs.join(" · ")}</span>
              ) : null}
              {escolhas ? <span className="cozinha-modulo__itemEscolhas">{escolhas}</span> : null}
            </>
          );
          const temReceita = receitas.oferece(item);
          return (
            <li key={`${item?.id ?? item?.name ?? "item"}-${idx}`} className={`cozinha-modulo__item linha-do-item${temReceita ? " linha-do-item--com-receita" : ""}`}>
              {/* Sem o Acabou no banco ainda, o item é só texto, como antes. */}
              {onTocarItem ? (
                <button type="button" className="cozinha-modulo__itemBotao" onClick={() => onTocarItem(item)}>
                  <span className="cozinha-modulo__itemTexto">{conteudo}</span>
                  <RotuloAcabou item={item} foraDaVenda={foraDaVenda} />
                </button>
              ) : <span>{conteudo}</span>}
              {temReceita && <BotaoReceita item={item} onAbrir={receitas.abrir} />}
            </li>
          );
        })}
      </ul>

      {emPreparo ? (
        <>
          <button
            type="button"
            className="mod-botao mod-botao--ok mod-botao--bloco"
            onClick={onPronto}
            disabled={processando}
          >
            <LuCheck aria-hidden="true" />
            {processando ? "Salvando…" : "Marcar pronto"}
          </button>
          <BotaoVoltar pedido={pedido} processando={processando} onVoltarPasso={onVoltarPasso} />
        </>
      ) : (
        <button
          type="button"
          className="mod-botao mod-botao--primario mod-botao--bloco"
          onClick={onComecar}
          disabled={processando}
        >
          <LuFlame aria-hidden="true" />
          {processando ? "Começando…" : "Começar preparo"}
        </button>
      )}
    </article>
  );
}
