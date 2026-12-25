import { useEffect, useRef } from "react";
import { LuSend, LuTrash2, LuX } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { formatarReais } from "@/lib/dinheiro";
import QuantidadeDoItem from "@/features/qrNaMesa/componentes/QuantidadeDoItem";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import { FECHADO } from "@/features/qrNaMesa/regras/mesaDoCliente";
import { MAX_OBS, MAX_POR_ITEM, textoDoPedido } from "@/features/qrNaMesa/regras/sacolaDaMesa";
import "./FolhaDoPedido.css";

function Escolhendo({ pedido, atendendo }) {
  const { linhas, total, mandando } = pedido;
  return (
    <>
      <ul className="folha-pedido__lista">
        {linhas.map((l) => (
          <li key={l.ref} className="folha-pedido__item">
            <div className="folha-pedido__linha">
              <span className="folha-pedido__nome">
                <strong>{l.nome}</strong>
                <span>{l.fora ? "Acabou ou saiu do cardápio" : formatarReais(l.preco * l.qtd)}</span>
              </span>
              {l.fora ? (
                <button type="button" className="folha-pedido__tirar" onClick={() => pedido.porQuantidade(l, 0)} aria-label={`Tirar ${l.nome}`}><LuTrash2 aria-hidden="true" /> Tirar</button>
              ) : (
                <QuantidadeDoItem nome={l.nome} qtd={l.qtd} max={MAX_POR_ITEM} travado={mandando} onMudar={(qtd) => pedido.porQuantidade(l, qtd)} />
              )}
            </div>
            {!l.fora && (
              <input
                className="folha-pedido__obs"
                value={l.obs}
                onChange={(e) => pedido.anotar(l.ref, e.target.value)}
                maxLength={MAX_OBS}
                disabled={mandando}
                placeholder="Observação, como sem cebola"
                aria-label={`Observação para ${l.nome}`}
                enterKeyHint="done"
              />
            )}
            {l.escolhe && <p className="folha-pedido__ajuda">O garçom pergunta a opção deste item.</p>}
          </li>
        ))}
      </ul>
      <div className="folha-pedido__total">
        <span>Total deste pedido</span>
        <strong>{formatarReais(total)}</strong>
      </div>
      {linhas.some((l) => l.escolhe) && <p className="folha-pedido__ajuda">Sem contar a opção que o garçom vai perguntar, se ela mudar o preço.</p>}
      <p className="folha-pedido__ajuda">{atendendo ? "Alguém da equipe confere antes de ir para a cozinha." : `${FECHADO} Quando abrir, é só mandar.`}</p>
      <button type="button" className="folha-pedido__mandar" onClick={pedido.mandar} disabled={mandando || !atendendo || !pedido.podeMandar}>
        <LuSend aria-hidden="true" /> {mandando ? "Mandando…" : "Mandar para o garçom"}
      </button>
    </>
  );
}

/**
 * O pedido do cliente (rodada 310): o que ele está escolhendo, com a quantidade e a
 * observação, e embaixo o que ele já mandou deste celular. Nada daqui é a conta da mesa.
 *
 * Intuitivo porque há um botão só, com o que vai acontecer escrito nele, e a frase de que
 * alguém confere antes vem logo acima. Depois de mandar, o lugar do botão conta o que
 * aconteceu, com a hora.
 */
export default function FolhaDoPedido({ pedido, mesa, atendendo, onFechar }) {
  const { linhas, pedidos, aviso } = pedido;
  const cartao = useRef(null);
  const escolhendo = linhas.length > 0;
  // A folha sem nada para mostrar (ele tirou tudo, e nunca mandou) não prende a pessoa.
  const vazia = !escolhendo && pedidos.length === 0 && !aviso;
  useEffect(() => { if (vazia) onFechar(); }, [vazia, onFechar]);
  useEffect(() => {
    cartao.current?.focus();
    const aoTeclar = (e) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
    // `onFechar` muda a cada desenho da página, e faz sempre a mesma coisa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="folha-pedido__fundo" {...fecharAoClicarFora(onFechar)}>
      <div className="folha-pedido" role="dialog" aria-modal="true" aria-labelledby="folha-pedido-titulo" tabIndex={-1} ref={cartao}>
        <header className="folha-pedido__topo">
          <h2 id="folha-pedido-titulo">Seu pedido, {rotuloDaMesa(mesa)}</h2>
          <button type="button" className="folha-pedido__fechar" onClick={onFechar} aria-label="Fechar"><LuX aria-hidden="true" /></button>
        </header>
        {aviso && <p className="folha-pedido__aviso" role="alert">{aviso}</p>}
        {escolhendo && <Escolhendo pedido={pedido} atendendo={atendendo} />}
        {pedidos.length > 0 && (
          <section className="folha-pedido__mandados" aria-label="O que você já mandou">
            {escolhendo && <h3>O que você já mandou</h3>}
            <ul className="folha-pedido__lista" role="status">
              {pedidos.map((p) => {
                const { titulo, detalhe } = textoDoPedido(p);
                return (
                  <li key={p.envio} className={`folha-pedido__mandado folha-pedido__mandado--${p.estado}`}>
                    <strong>{titulo}</strong>
                    <span>{detalhe}</span>
                    <span className="folha-pedido__ajuda">{p.itens.map((i) => `${i.qtd}× ${i.nome}${i.obs ? ` (${i.obs})` : ""}`).join(", ")}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {!escolhendo && <button type="button" className="folha-pedido__voltar" onClick={onFechar}>Voltar ao cardápio</button>}
      </div>
    </div>
  );
}
