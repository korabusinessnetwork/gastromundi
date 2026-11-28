import { useState } from "react";
import { LuPencil, LuTrash2, LuCheck, LuX, LuPower } from "react-icons/lu";
import "./MetodoPagamentoCard.css";

/**
 * Uma forma de pagamento na aba Meios de Pagamento. Tocar no cartão liga ou
 * desliga, como antes; embaixo ficam as ações por extenso, porque só o clique
 * no cartão não se descobria.
 *
 * Formas do sistema (Dinheiro, Crédito, Débito, Pix) só ligam e desligam: o
 * troco, o fechamento do caixa e a maquininha dependem delas. As criadas pelo
 * estabelecimento podem ser renomeadas e excluídas; excluir pede confirmação.
 */
export default function MetodoPagamentoCard({ metodo, ativo, podeEditar, onAlternar, onRenomear, onExcluir }) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(metodo.label);
  const [erro, setErro] = useState("");
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const abrirEdicao = () => { setNome(metodo.label); setErro(""); setEditando(true); };
  const salvarNome = async () => {
    if (salvando) return;
    setSalvando(true);
    const { erro: e } = await onRenomear(metodo.id, nome);
    setSalvando(false);
    if (e) { setErro(e); return; }
    setEditando(false);
  };
  const excluir = async () => {
    if (salvando) return;
    setSalvando(true);
    await onExcluir(metodo.id);
    setSalvando(false);
  };

  return (
    <div className={`metodo-card${ativo ? " metodo-card--ativo" : ""}`}>
      <button
        type="button"
        onClick={() => onAlternar(metodo.id)}
        disabled={!podeEditar || editando}
        className="metodo-card__corpo"
        aria-pressed={ativo}
        title={podeEditar ? (ativo ? "Clique para desativar" : "Clique para ativar") : undefined}
      >
        <metodo.Icon size={26} />
        <div className="metodo-card__nome">{metodo.label}</div>
        <div className="metodo-card__desc">{metodo.desc}</div>
        <div className="metodo-card__status">{ativo ? "Ativo" : "Desativado"}</div>
      </button>

      {podeEditar && editando && (
        <div className="metodo-card__edicao">
          <input
            autoFocus
            value={nome}
            onChange={(e) => { setNome(e.target.value); setErro(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") salvarNome(); if (e.key === "Escape") setEditando(false); }}
            maxLength={40}
            aria-label={`Novo nome de ${metodo.label}`}
            className="metodo-card__input"
          />
          {erro && <div className="metodo-card__erro" role="alert">{erro}</div>}
          <div className="metodo-card__acoes">
            <button type="button" onClick={salvarNome} disabled={salvando} className="metodo-card__acao metodo-card__acao--salvar">
              <LuCheck size={14} /> Salvar
            </button>
            <button type="button" onClick={() => setEditando(false)} className="metodo-card__acao">
              <LuX size={14} /> Cancelar
            </button>
          </div>
        </div>
      )}

      {podeEditar && !editando && confirmandoExclusao && (
        <div className="metodo-card__confirmacao" role="alertdialog" aria-label={`Excluir ${metodo.label}`}>
          <div className="metodo-card__confirmacao-texto">
            Excluir "{metodo.label}"? Ela some do caixa. As vendas antigas continuam no relatório.
          </div>
          <div className="metodo-card__acoes">
            <button type="button" onClick={excluir} disabled={salvando} className="metodo-card__acao metodo-card__acao--excluir">
              <LuTrash2 size={14} /> Sim, excluir
            </button>
            <button type="button" onClick={() => setConfirmandoExclusao(false)} className="metodo-card__acao">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {podeEditar && !editando && !confirmandoExclusao && (
        <div className="metodo-card__acoes">
          {metodo.custom ? (
            <>
              <button type="button" onClick={abrirEdicao} className="metodo-card__acao">
                <LuPencil size={14} /> Editar
              </button>
              <button type="button" onClick={() => setConfirmandoExclusao(true)} className="metodo-card__acao metodo-card__acao--perigo">
                <LuTrash2 size={14} /> Excluir
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onAlternar(metodo.id)} className="metodo-card__acao">
              <LuPower size={14} /> {ativo ? "Desativar" : "Ativar"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
