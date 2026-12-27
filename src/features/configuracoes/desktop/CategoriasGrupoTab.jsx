import { useState, useMemo } from "react";
import { useCatalogo } from "@/context/AppContext";
import { fraseDaRecusa } from "@/features/cardapio/regras/recusaDeAcesso";

// ── Aba Grupos de Categoria (C3) ──────────────────────────────────
// Mapeia cada categoria de produto (texto livre) a um grupo (comida/bebida/
// sobremesa/cafe…). O Palm usa isso no Radar de Oportunidades para sugerir a
// venda que falta (comida sem bebida, comida sem sobremesa). Padrão das outras
// tabs. Os grupos disponíveis vêm de grupos_categoria (semeados por tenant).
export default function CategoriasGrupoTab({ sz }) {
  const { products, gruposCategoria, categoriaGrupos, setCategoriaGrupo } = useCatalogo();
  const [salvandoCat, setSalvandoCat] = useState(null);
  // A recusa dizia nada: o tipo voltava ao que era, e a pessoa não sabia que
  // nada foi gravado (integração das rodadas 330 a 336, resíduo 2 da rodada 332).
  const [erro, setErro] = useState(null);

  // categorias existentes nos produtos (texto livre), únicas e ordenadas
  const categorias = useMemo(
    () => [...new Set(products.map(p => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [products],
  );
  const grupoPorCategoria = useMemo(() => {
    const m = {};
    for (const r of categoriaGrupos) m[r.category] = r.grupo_id;
    return m;
  }, [categoriaGrupos]);

  const handleChange = async (category, grupoId) => {
    setSalvandoCat(category);
    setErro(null);
    const r = await setCategoriaGrupo(category, grupoId === "" ? null : Number(grupoId));
    if (r?.error) setErro(`Não deu para salvar o tipo de "${category}". ${fraseDaRecusa(r.error) ?? "Tente de novo."}`);
    setSalvandoCat(null);
  };

  return (
    <div className="categorias-grupo-tab" style={{ "--geral-pad": `${sz.pad}px`, "--geral-pad-sm": `${sz.padSm}px` }}>
      <div className="geral-tab__card categorias-grupo-tab__intro">
        <div className="geral-tab__titulo">Radar de Oportunidades</div>
        <div className="geral-tab__ajuda">
          Defina o que é comida, bebida e sobremesa: associe cada categoria a um grupo.
          O Palm usa isso no Painel do garçom para avisar a venda que falta (ex.:
          "pediu comida e não pediu bebida e sobremesa", ou "pediu bebida e não pediu
          comida"). Categoria sem grupo é
          ignorada pelo radar.
        </div>
      </div>

      {erro && <div className="categorias-grupo-tab__erro" role="alert">{erro}</div>}

      {categorias.length === 0 ? (
        <div className="categorias-grupo-tab__vazio">
          Nenhuma categoria de produto cadastrada ainda.
        </div>
      ) : (
        <div className="categorias-grupo-tab__lista">
          {categorias.map(cat => (
            <div key={cat} className="geral-tab__card categorias-grupo-tab__cat">
              <div className="categorias-grupo-tab__cat-nome">{cat}</div>
              <select
                value={grupoPorCategoria[cat] ?? ""}
                onChange={e => handleChange(cat, e.target.value)}
                disabled={salvandoCat === cat}
                className={`categorias-grupo-tab__select-grupo${grupoPorCategoria[cat] ? " categorias-grupo-tab__select-grupo--com-grupo" : ""}`}
              >
                <option value="">Sem tipo</option>
                {gruposCategoria.map(g => (
                  <option key={g.id} value={g.id}>{g.nome}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
