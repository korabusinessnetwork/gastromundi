import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuCheck, LuInfo, LuTriangleAlert, LuX } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { fraseDoMaximo, oQueFazerComAFicha, O_QUE_NAO_ENTRA } from "@/features/cardapio/regras/precoSugerido";
import { useProdutosAcimaDoMaximo } from "@/features/dashboard/hooks/useProdutosAcimaDoMaximo";
import ProdutoAcimaDoMaximo from "./ProdutoAcimaDoMaximo";
import "./CmvAcimaModal.css";

const pct = (v) => `${String(v).replace(".", ",")}%`;
const ICONE_DO_RECADO = { ok: LuCheck, info: LuInfo, erro: LuTriangleAlert };
const lerPct = (texto) => Number(String(texto).replace(",", "."));
const pctVale = (valor) => Number.isFinite(valor) && valor > 0 && valor < 100;

// Lista dos produtos com custo acima do máximo, aberta pelo aviso do Dashboard
// para não encher a tela. Cada um com quanto cobrar, e quem pode mudar preço muda
// ali mesmo, um por um (rodada 322). O dono ajusta o máximo aqui também.
//
// Por que é intuitivo: o aviso dizia o problema, e a lista agora traz a resposta
// ao lado dele, em reais. O valor já vem no campo, o de antes e o novo ficam
// juntos antes de confirmar, e o botão diz o preço que vai ficar valendo.
export default function CmvAcimaModal({ cmv, podeAjustar, onAjustarLimite, onFechar }) {
  const { estado, base, itens, semFicha, limite, tentarDeNovo, mudarLimite, podeMudar, mudar, mudandoId, recado, usuario } = useProdutosAcimaDoMaximo(cmv);
  const [abertoId, setAbertoId] = useState(null);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const avisoRef = useRef(null);
  // Enquanto grava, a janela não fecha: a recusa do banco sairia da tela sem ninguém ler.
  const ocupado = mudandoId !== null;
  const temAberto = itens.some((i) => i.id === abertoId);
  const IconeDoRecado = ICONE_DO_RECADO[recado?.tom];

  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape" || ocupado) return;
      if (temAberto) setAbertoId(null); else onFechar();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onFechar, ocupado, temAberto]);

  // O produto que saiu da lista leva o botão embora, e o foco vai para o recado.
  useEffect(() => { if (recado) avisoRef.current?.focus(); }, [recado]);

  const salvar = async () => {
    const valor = lerPct(texto);
    if (!pctVale(valor)) { setErro("Use um número entre 1 e 99."); return; }
    const r = await onAjustarLimite(valor);
    if (!r.ok) { setErro(r.erro); return; }
    mudarLimite(valor);
    setEditando(false); setErro("");
  };

  return createPortal(
    <div {...fecharAoClicarFora(onFechar, !ocupado)} className="cmv-modal__fundo">
      <div className="cmv-modal" role="dialog" aria-modal="true" aria-labelledby="cmv-modal-titulo">
        <div className="cmv-modal__topo">
          <div>
            <h2 id="cmv-modal-titulo" className="cmv-modal__titulo">Produtos com custo acima do máximo</h2>
            {estado !== "erro" && <p className="cmv-modal__ajuda">O custo máximo da loja é {fraseDoMaximo(limite)} do preço ({pct(limite)}). {O_QUE_NAO_ENTRA}</p>}
          </div>
          <button type="button" onClick={onFechar} disabled={ocupado} aria-label="Fechar" className="cmv-modal__fechar"><LuX size={18} /></button>
        </div>

        {estado === "carregando" && <p className="cmv-modal__ajuda">Calculando os preços sugeridos...</p>}
        {estado === "erro" && (
          <div className="cmv-modal__recado cmv-modal__recado--erro" role="alert">
            <span>Não deu para calcular os preços sugeridos agora.</span>
            <button type="button" className="cmv-modal__btn" onClick={tentarDeNovo}>Tentar de novo</button>
          </div>
        )}
        {recado && (
          <div ref={avisoRef} tabIndex={-1} className={`cmv-modal__recado cmv-modal__recado--${recado.tom}`} role={recado.tom === "erro" ? "alert" : "status"}>
            <IconeDoRecado size={16} aria-hidden="true" />
            <span><strong>{recado.texto}</strong> {recado.resto}</span>
          </div>
        )}

        <div className="cmv-modal__corpo">
          {itens.length === 0 ? (
            <p className="cmv-modal__vazio">Nenhum produto com custo acima do máximo.</p>
          ) : (
            <ul className="cmv-modal__lista">
              {itens.map((item) => (
                <ProdutoAcimaDoMaximo key={item.id} item={item} base={base} limite={limite} usuario={usuario} podeMudar={podeMudar}
                  aberto={abertoId === item.id} ocupado={ocupado} mudando={mudandoId === item.id}
                  onAbrir={() => setAbertoId((id) => (id === item.id ? null : item.id))}
                  onConfirmar={async (para) => { if (await mudar(item, para)) setAbertoId(null); }} />
              ))}
            </ul>
          )}

          <div className="cmv-modal__rodape">
            {semFicha > 0 && (
              <span>{semFicha} {semFicha === 1 ? "produto à venda está sem ficha técnica e não entra" : "produtos à venda estão sem ficha técnica e não entram"} na conta. {oQueFazerComAFicha(usuario, "cadastrar")}</span>
            )}
            {podeAjustar && (editando ? (
              <div className="cmv-modal__limite">
                <label htmlFor="cmv-limite">Custo máximo (% do preço)</label>
                <input id="cmv-limite" inputMode="decimal" value={texto} autoFocus
                  onChange={(e) => { setTexto(e.target.value); setErro(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") salvar(); }} className="cmv-modal__campo" />
                <button type="button" className="cmv-modal__btn cmv-modal__btn--pri" onClick={salvar}>Salvar</button>
                <button type="button" className="cmv-modal__btn" onClick={() => { setEditando(false); setErro(""); }}>Cancelar</button>
                {erro ? <span className="cmv-modal__erro" role="alert">{erro}</span>
                  : pctVale(lerPct(texto)) && <span>{pct(lerPct(texto))} é {fraseDoMaximo(lerPct(texto))}.</span>}
              </div>
            ) : (
              <button type="button" className="cmv-modal__btn" onClick={() => { setTexto(String(limite).replace(".", ",")); setEditando(true); }}>Mudar o custo máximo</button>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
