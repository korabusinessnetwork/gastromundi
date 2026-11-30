import { useEffect, useRef, useState } from "react";
import { LuLayoutGrid, LuSearch, LuX } from "react-icons/lu";
import { filtrarCategorias } from "@/features/cardapio/regras/buscaCategoria";
import "./CategoriasMenu.css";

/**
 * Menu de categorias (comanda do PDV e Estoque). Com dezenas de categorias, a fileira de
 * botões só mostra as primeiras e o resto exige arrastar. Este botão abre todas
 * de uma vez, em grade, com busca: duas letras e a lista encolhe. Escolher
 * fecha o menu; Esc ou clique fora também.
 */
export default function CategoriasMenu({ categorias, ativa, onEscolher }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const raizRef = useRef(null);
  const { lista } = filtrarCategorias(categorias, busca);

  useEffect(() => {
    if (!aberto) return undefined;
    const fecharFora = (e) => { if (raizRef.current && !raizRef.current.contains(e.target)) setAberto(false); };
    const fecharEsc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fecharFora);
    document.addEventListener("keydown", fecharEsc);
    return () => {
      document.removeEventListener("pointerdown", fecharFora);
      document.removeEventListener("keydown", fecharEsc);
    };
  }, [aberto]);

  const escolher = (cat) => {
    onEscolher(cat);
    setAberto(false);
    setBusca("");
  };

  return (
    <div className="categorias-menu" ref={raizRef}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-haspopup="dialog"
        className={`categorias-menu__botao${aberto ? " categorias-menu__botao--aberto" : ""}`}
      >
        <LuLayoutGrid size={15} aria-hidden="true" /> Categorias
      </button>

      {aberto && (
        <div className="categorias-menu__painel" role="dialog" aria-label="Escolher categoria">
          <div className="categorias-menu__topo">
            <div className="categorias-menu__busca">
              <LuSearch size={15} className="categorias-menu__lupa" aria-hidden="true" />
              <input
                autoFocus
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && lista[0]) escolher(lista[0]); }}
                placeholder="Buscar categoria"
                aria-label="Buscar categoria"
                className="categorias-menu__input"
              />
            </div>
            <button type="button" onClick={() => setAberto(false)} className="categorias-menu__fechar" aria-label="Fechar">
              <LuX size={16} />
            </button>
          </div>
          <div className="categorias-menu__grade">
            {lista.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => escolher(cat)}
                aria-pressed={cat === ativa}
                className={`categorias-menu__item${cat === ativa ? " categorias-menu__item--ativa" : ""}`}
              >
                {cat}
              </button>
            ))}
            {lista.length === 0 && <div className="categorias-menu__vazio">Nenhuma categoria com esse nome.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
