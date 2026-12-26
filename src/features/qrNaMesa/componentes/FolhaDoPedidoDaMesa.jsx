import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuArrowRight, LuClipboardCheck, LuPlus, LuX } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { idDoAparelho } from "@/lib/idDoAparelho";
import { formatarReais } from "@/lib/dinheiro";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { horaDoSalao } from "@/features/qrNaMesa/regras/pedidoDaMesa";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import "./FolhaDoPedidoDaMesa.css";

/** O que distingue uma comanda da outra na mesma mesa. */
const quemEhAComanda = (order, mesa) => [
  order.apelido, order.garcom, formatarReais(order.total ?? 0),
  String(order.mesa).trim() !== String(mesa).trim() && `mesa escrita “${order.mesa}”`,
].filter(Boolean).join(", ");

function QualComanda({ pedido, abertas, mesa }) {
  const { pego: { daMesa, sugerido }, escolherComanda, erro } = pedido;
  const [numero, setNumero] = useState(sugerido);
  const nome = numero.trim();
  const jaAberta = nome ? abertas.find((o) => String(o.comanda).trim() === nome) : null;
  const deOutra = jaAberta && !daMesa.includes(jaAberta);
  return (
    <>
      <p className="pedido-mesa__ajuda">
        {daMesa.length > 0 ? `A ${rotuloDaMesa(mesa)} tem ${daMesa.length === 1 ? "uma comanda que pode não ser dela" : "mais de uma comanda"}. Confira na mesa e escolha.` : `A ${rotuloDaMesa(mesa)} ainda não tem comanda aberta.`}
      </p>
      {erro && <p className="pedido-mesa__erro" role="alert">{erro}</p>}
      {daMesa.length > 0 && (
        <ul className="pedido-mesa__comandas">
          {daMesa.map((order) => (
            <li key={order.id}>
              <button type="button" className="pedido-mesa__comanda" onClick={() => escolherComanda({ order })}>
                <span>
                  <strong>{fmtComanda(order.comanda)}</strong>
                  <span className="pedido-mesa__ajuda">{quemEhAComanda(order, mesa)}</span>
                </span>
                <LuArrowRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="pedido-mesa__nova" onSubmit={(e) => { e.preventDefault(); escolherComanda({ numero }); }}>
        <label htmlFor="pedido-mesa-numero">{daMesa.length > 0 ? "Ou use outra: número da comanda" : "Número da comanda"}</label>
        <div className="pedido-mesa__linha">
          <input id="pedido-mesa-numero" value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={40} autoComplete="off" autoFocus={daMesa.length === 0} />
          <button type="submit" className={`pedido-mesa__botao${daMesa.length === 0 ? " pedido-mesa__botao--cheio" : ""}`} disabled={!nome}>
            {jaAberta ? <LuArrowRight aria-hidden="true" /> : <LuPlus aria-hidden="true" />} {jaAberta ? "Usar esta" : "Abrir comanda"}
          </button>
        </div>
        {deOutra && (
          <p className="pedido-mesa__atencao">
            A {fmtComanda(jaAberta.comanda)} já está aberta{jaAberta.mesa ? `, na ${rotuloDaMesa(jaAberta.mesa)}` : ", sem mesa"}. Os itens vão para ela.
          </p>
        )}
      </form>
    </>
  );
}

/**
 * O pedido que o cliente mandou pela mesa, antes de virar comanda (rodada 320): o que ele
 * quer, e as duas respostas que a equipe pode dar.
 *
 * Intuitivo porque a folha é o pedido escrito, com a quantidade na frente e a observação
 * embaixo de cada item, e o botão diz para onde ele vai. Nada foi lançado, e a frase no
 * alto diz isso. Só pergunta a comanda quando há mesmo dúvida.
 *
 * @param {{ pedido: object, chamados: object[], abertas: object[] }} p `pedido` é o de `usePedidoDaMesa`
 */
export default function FolhaDoPedidoDaMesa({ pedido, chamados, abertas }) {
  const { vendo, passo, setPasso, ocupado, erro, fechar } = pedido;
  // A versão de agora: outro aparelho pode ter pegado enquanto esta folha está aberta.
  const deAgora = vendo ? chamados.find((c) => c.id === vendo.id) ?? null : null;
  const visto = useRef(null);
  if (deAgora) visto.current = deAgora;
  const mostrado = deAgora ?? (visto.current?.id === vendo?.id ? visto.current : vendo);
  // Resolvido em outro aparelho, ou vencido, com a folha aberta: ela não tem mais o que oferecer.
  const saiu = Boolean(vendo) && !deAgora && !ocupado && passo !== "comanda";
  const cartao = useRef(null);
  const aberto = Boolean(vendo);
  useEffect(() => {
    if (!aberto) return undefined;
    cartao.current?.focus();
    const aoTeclar = (e) => { if (e.key === "Escape") fechar(); };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
    // `fechar` muda a cada desenho, e faz sempre a mesma coisa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);
  if (!mostrado || !vendo) return null;

  const mesa = rotuloDaMesa(mostrado.mesa);
  const deOutro = mostrado.pego_aparelho && mostrado.pego_aparelho !== idDoAparelho();
  return createPortal(
    <div className="pedido-mesa__fundo" {...fecharAoClicarFora(fechar)}>
      <div className="pedido-mesa" role="dialog" aria-modal="true" aria-labelledby="pedido-mesa-titulo" tabIndex={-1} ref={cartao}>
        <header className="pedido-mesa__topo">
          <div>
            <h2 id="pedido-mesa-titulo" className="pedido-mesa__titulo">
              {passo === "comanda" ? "Em qual comanda?" : passo === "recusar" ? "Não vai lançar este pedido?" : `Pedido da ${mesa}`}
            </h2>
            {passo === "pedido" && <p className="pedido-mesa__ajuda">Mandado pelo celular às {horaDoSalao(mostrado.chamado_em)}. Ainda não foi para a cozinha.</p>}
          </div>
          <button type="button" className="pedido-mesa__fechar" onClick={fechar} aria-label="Fechar"><LuX aria-hidden="true" /></button>
        </header>

        {passo === "comanda" && pedido.pego && <QualComanda pedido={pedido} abertas={abertas} mesa={mostrado.mesa} />}

        {passo === "recusar" && (
          <>
            <p>O cliente vai ler no celular que o garçom vai falar com ele. O pedido sai da lista de todos os aparelhos e não volta.</p>
            <div className="pedido-mesa__botoes">
              <button type="button" className="pedido-mesa__botao" onClick={() => setPasso("pedido")} disabled={ocupado}>Voltar ao pedido</button>
              <button type="button" className="pedido-mesa__botao pedido-mesa__botao--perigo" onClick={pedido.naoVouLancar} disabled={ocupado}>
                {ocupado ? "Avisando…" : "Sim, avisar a mesa"}
              </button>
            </div>
          </>
        )}

        {passo === "pedido" && (
          <>
            {saiu ? (
              <p className="pedido-mesa__atencao" role="status">Este pedido saiu da lista: outro aparelho já resolveu, ou ele passou de duas horas.</p>
            ) : deOutro && !erro && (
              <p className="pedido-mesa__atencao">
                {mostrado.pego_por} pegou este pedido às {horaDoSalao(mostrado.pego_em)} e ainda não lançou. Confira com quem pegou antes de pôr na comanda.
              </p>
            )}
            <ul className="pedido-mesa__itens">
              {mostrado.itens.map((item, n) => (
                <li key={n} className="pedido-mesa__item">
                  <span className="pedido-mesa__qtd">{item.qtd}×</span>
                  <span className="pedido-mesa__item-textos">
                    <strong>{item.nome}</strong>
                    {item.obs && <span className="pedido-mesa__obs">“{item.obs}”</span>}
                    {item.escolhe && <span className="pedido-mesa__ajuda">Falta perguntar a opção</span>}
                  </span>
                </li>
              ))}
            </ul>
            {erro && <p className="pedido-mesa__erro" role="alert">{erro}</p>}
            <div className="pedido-mesa__botoes">
              {saiu ? (
                <button type="button" className="pedido-mesa__botao pedido-mesa__botao--cheio" onClick={fechar}>Entendi</button>
              ) : (
                <>
                  <button type="button" className="pedido-mesa__botao" onClick={() => setPasso("recusar")} disabled={ocupado}>Não vou lançar</button>
                  <button type="button" className="pedido-mesa__botao pedido-mesa__botao--cheio" onClick={pedido.porNaComanda} disabled={ocupado}>
                    <LuClipboardCheck aria-hidden="true" /> {ocupado ? "Abrindo…" : "Pôr na comanda"}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
