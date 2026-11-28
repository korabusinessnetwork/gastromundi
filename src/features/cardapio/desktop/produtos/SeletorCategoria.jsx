import { useState } from "react";
import { LuSearch, LuCheck, LuPlus } from "react-icons/lu";
import { filtrarCategorias } from "@/features/cardapio/regras/buscaCategoria";
import "./SeletorCategoria.css";

/**
 * Categoria do produto: um campo de busca e a lista embaixo, uma por linha.
 * Antes eram dezenas de botões espalhados pela janela, e achar "Cafés" no
 * meio de trinta exigia ler todos. Aqui a pessoa digita duas letras e a lista
 * encolhe; se a categoria não existe, a primeira linha oferece criar. Enter
 * escolhe a primeira da lista.
 */
export default function SeletorCategoria({ categorias, valor, onChange }) {
  const [busca, setBusca] = useState("");
  const { lista, criar } = filtrarCategorias(categorias, busca);

  const escolher = (cat) => {
    onChange(cat);
    setBusca("");
  };

  const aoTeclar = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (lista.length > 0) escolher(lista[0]);
    else if (criar) escolher(criar);
  };

  return (
    <div className="seletor-categoria">
      {valor ? (
        <div className="seletor-categoria__escolhida">
          <LuCheck size={14} aria-hidden="true" />
          Categoria escolhida: <strong>{valor}</strong>
        </div>
      ) : (
        <div className="seletor-categoria__escolhida seletor-categoria__escolhida--vazia">
          Escolha uma categoria na lista ou crie uma nova.
        </div>
      )}

      <div className="seletor-categoria__busca">
        <LuSearch size={15} className="seletor-categoria__lupa" aria-hidden="true" />
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder="Buscar ou criar categoria"
          aria-label="Buscar ou criar categoria"
          maxLength={40}
          className="seletor-categoria__input"
        />
      </div>

      <div className="seletor-categoria__lista" role="listbox" aria-label="Categorias">
        {lista.map((cat) => {
          const ativa = cat === valor;
          return (
            <button
              key={cat}
              type="button"
              role="option"
              aria-selected={ativa}
              onClick={() => escolher(cat)}
              className={`seletor-categoria__item${ativa ? " seletor-categoria__item--ativa" : ""}`}
            >
              <span className="seletor-categoria__nome">{cat}</span>
              {ativa && <LuCheck size={15} aria-hidden="true" />}
            </button>
          );
        })}
        {/* Criar fica no fim: quem digita "be" quase sempre procura "Bebidas". */}
        {criar && (
          <button type="button" onClick={() => escolher(criar)} className="seletor-categoria__item seletor-categoria__item--criar">
            <LuPlus size={14} aria-hidden="true" /> Criar categoria "{criar}"
          </button>
        )}
        {lista.length === 0 && !criar && (
          <div className="seletor-categoria__vazio">Nenhuma categoria ainda. Digite o nome para criar.</div>
        )}
      </div>
    </div>
  );
}
