import { useState } from "react";
import { LuRefreshCw, LuTriangleAlert } from "react-icons/lu";
import { useCombosDelivery } from "@/features/delivery/hooks/useCombosDelivery";
import { atualizarComboDelivery } from "@/features/delivery/dados/combosDelivery";
import CardComboDelivery from "./CardComboDelivery";
import ModalComboDelivery from "./ModalComboDelivery";
import "./SecaoCombosDelivery.css";

// ════════════════════════════════════════════════════════════════
// Combos no cardápio online (20270204)
//
// Todo combo ativo vai para o site sozinho, como sempre foi. Esta seção
// deixa o dono ver quais são, tirar um combo SÓ do site (no PDV ele segue
// vendendo) e dar foto e descrição a ele. Desativado no Cadastro de
// Combos não é vendido em lugar nenhum, e não aparece aqui.
// ════════════════════════════════════════════════════════════════
export default function SecaoCombosDelivery({ isAdmin, tenant, aviso }) {
  const { combos, carregando, erro, recarregar, aplicar } = useCombosDelivery();
  const [editando, setEditando] = useState(null);
  const [salvandoId, setSalvandoId] = useState(null);

  const ativos = combos.filter((c) => c.ativo);

  const alternarSite = async (combo) => {
    setSalvandoId(combo.id);
    const disponivel = !combo.disponivel_delivery;
    const { error } = await atualizarComboDelivery(combo.id, { disponivel_delivery: disponivel });
    setSalvandoId(null);
    if (error) {
      aviso(error.message || "Não foi possível atualizar o combo.", "err");
      return;
    }
    aplicar(combo.id, { disponivel_delivery: disponivel });
  };

  if (carregando) return null;

  if (erro) {
    return (
      <section className="secao-combos-delivery">
        <h3 className="secao-combos-delivery__titulo">Combos</h3>
        <div className="delivery-view__aviso delivery-view__aviso--erro">
          <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erro}
        </div>
        <button type="button" onClick={recarregar} className="delivery-view__btn delivery-view__btn--sm">
          <LuRefreshCw size={14} /> Tentar de novo
        </button>
      </section>
    );
  }

  if (ativos.length === 0) return null;

  return (
    <section className="secao-combos-delivery">
      <h3 className="secao-combos-delivery__titulo">Combos</h3>
      <p className="delivery-view__hint secao-combos-delivery__desc">
        Os combos do Cadastro de Combos entram no site sozinhos. Use a chave para tirar um
        combo só do site, e o editar para colocar foto e descrição.
      </p>
      <div className="delivery-view__cards">
        {ativos.map((c) => (
          <CardComboDelivery
            key={c.id}
            combo={c}
            isAdmin={isAdmin}
            salvando={salvandoId === c.id}
            onToggle={() => alternarSite(c)}
            onEditar={() => setEditando(c)}
          />
        ))}
      </div>

      {editando && (
        <ModalComboDelivery
          combo={editando}
          tenant={tenant}
          onFechar={() => setEditando(null)}
          onSalvo={(campos) => {
            aplicar(editando.id, campos);
            setEditando(null);
            aviso("Combo atualizado no cardápio online.", "ok");
          }}
        />
      )}
    </section>
  );
}
