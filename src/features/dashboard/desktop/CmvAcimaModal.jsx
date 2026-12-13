import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LuX } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { formatarReais } from "@/lib/dinheiro";
import "./CmvAcimaModal.css";

const pct = (v) => `${String(v).replace(".", ",")}%`;
const vezes = (v) => `${v.toFixed(2).replace(".", ",")}x`;

// Lista dos produtos com CMV acima do limite, aberta pelo aviso do Dashboard
// para não encher a tela. CMV é quanto do preço vai em custo; markup é quantas
// vezes o preço cobre o custo. O dono ajusta o limite aqui mesmo.
export default function CmvAcimaModal({ cmv, podeAjustar, onAjustarLimite, onFechar }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(String(cmv.limite));
  const [erro, setErro] = useState("");

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onFechar(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onFechar]);

  const salvar = async () => {
    const valor = Number(String(texto).replace(",", "."));
    if (!Number.isFinite(valor) || valor <= 0 || valor >= 100) { setErro("Use um número entre 1 e 99."); return; }
    const r = await onAjustarLimite(valor);
    if (!r.ok) { setErro(r.erro); return; }
    setEditando(false); setErro("");
  };

  return createPortal(
    <div {...fecharAoClicarFora(onFechar)} className="cmv-modal__fundo">
      <div className="cmv-modal" role="dialog" aria-modal="true" aria-labelledby="cmv-modal-titulo">
        <div className="cmv-modal__topo">
          <div>
            <h2 id="cmv-modal-titulo" className="cmv-modal__titulo">Produtos com custo acima de {pct(cmv.limite)} do preço</h2>
            <p className="cmv-modal__ajuda">O custo da mercadoria (%) é quanto do preço vai em custo, pela ficha técnica. "Preço sobre custo" é quantas vezes o preço cobre o custo.</p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="cmv-modal__fechar"><LuX size={18} /></button>
        </div>

        {cmv.acima.length === 0 ? (
          <p className="cmv-modal__vazio">Nenhum produto acima do limite.</p>
        ) : (
          <div className="cmv-modal__tabela-moldura">
            <table className="cmv-modal__tabela">
              <thead><tr><th>Produto</th><th>Preço</th><th>Custo</th><th>Custo da mercadoria (%)</th><th>Preço sobre custo</th></tr></thead>
              <tbody>
                {cmv.acima.map((p) => (
                  <tr key={p.id}>
                    <td className="cmv-modal__nome">{p.nome}</td>
                    <td>{formatarReais(p.preco)}</td>
                    <td>{formatarReais(p.custo)}</td>
                    <td className="cmv-modal__cmv">{pct(p.cmv)}</td>
                    <td>{vezes(p.markup)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="cmv-modal__rodape">
          {cmv.semFicha > 0 && (
            <span>{cmv.semFicha} {cmv.semFicha === 1 ? "produto à venda está" : "produtos à venda estão"} sem ficha técnica e não entram na conta. Cadastre a ficha na Gestão, Ficha Técnica.</span>
          )}
          {podeAjustar && (editando ? (
            <div className="cmv-modal__limite">
              <label htmlFor="cmv-limite">Custo máximo (% do preço)</label>
              <input id="cmv-limite" inputMode="decimal" value={texto} autoFocus
                onChange={(e) => { setTexto(e.target.value); setErro(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") salvar(); }} className="cmv-modal__campo" />
              <button type="button" className="cmv-modal__btn cmv-modal__btn--pri" onClick={salvar}>Salvar</button>
              <button type="button" className="cmv-modal__btn" onClick={() => { setEditando(false); setErro(""); setTexto(String(cmv.limite)); }}>Cancelar</button>
              {erro && <span className="cmv-modal__erro" role="alert">{erro}</span>}
            </div>
          ) : (
            <button type="button" className="cmv-modal__btn" onClick={() => setEditando(true)}>Mudar o custo máximo</button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
