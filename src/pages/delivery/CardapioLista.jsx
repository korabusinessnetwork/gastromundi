// ──────────────────────────────────────────────────────────────────
// CardapioLista — categorias + cards de produto (foto/emoji, descrição,
// preço). Card inteiro é clicável (alvo grande — uso majoritário em
// celular). Combos entram como uma categoria própria, com o que vem
// neles escrito no card e as escolhas (grupos) no modal, como produto.
// ──────────────────────────────────────────────────────────────────
import { useMemo, useState } from "react";
import { formatarPreco } from "@/features/delivery/delivery";
import { textoDoCombo, tituloDosCombos } from "@/features/delivery/regras/carrinho";
import { LuUtensils } from "react-icons/lu";

function CardProduto({ item, onAbrir }) {
  // O emoji de reserva já existia, mas só entrava quando NÃO havia foto —
  // nunca quando havia uma foto que não carrega (arquivo apagado do bucket,
  // permissão do Storage, link velho). Nesses casos a primeira tela que o
  // cliente vê enchia de ícone de imagem quebrada. Como o card é remontado
  // por produto (key), este estado é por produto e não vaza para os outros.
  const [fotoFalhou, setFotoFalhou] = useState(false);
  const mostrarFoto = Boolean(item.foto_url) && !fotoFalhou;
  // Combo sem descrição própria (20270206): o que vem nele É a descrição.
  const descricao = item.descricao || textoDoCombo(item.inclui);

  return (
    <button className="card-produto" onClick={() => onAbrir(item)}>
      <div className="card-produto__texto">
        <p className="card-produto__nome">{item.nome}</p>
        {descricao && <p className="card-produto__desc">{descricao}</p>}
        <span className="card-produto__preco">{formatarPreco(item.preco)}</span>
      </div>
      {mostrarFoto ? (
        <img
          className="card-produto__foto"
          src={item.foto_url}
          alt={item.nome}
          loading="lazy"
          onError={() => setFotoFalhou(true)}
        />
      ) : (
        <div className="card-produto__foto card-produto__foto--emoji" aria-hidden="true">
          <LuUtensils />
        </div>
      )}
    </button>
  );
}

export default function CardapioLista({ cardapio, onAbrirProduto }) {
  // Agrupa produtos por categoria, preservando a ordem já vinda da RPC.
  const categorias = useMemo(() => {
    const mapa = new Map();
    for (const p of cardapio?.produtos ?? []) {
      const cat = p.categoria || "Itens";
      if (!mapa.has(cat)) mapa.set(cat, []);
      mapa.get(cat).push(p);
    }
    return [...mapa.entries()];
  }, [cardapio]);

  // Combos: normaliza pro mesmo formato que o card/modal usam. Os grupos de
  // escolha do combo (cardapio_publico, 20270204) entram como os do produto,
  // e o modal cobra mínimo, máximo e preço do mesmo jeito. Antes os grupos
  // saíam vazios: o combo era vendido sem nenhuma escolha e a cozinha não
  // sabia qual lanche nem qual bebida montar. Servidor antigo, sem os
  // campos, cai na lista vazia e o combo segue como era.
  const combos = useMemo(
    () =>
      (cardapio?.combos ?? []).map((c) => ({
        combo_id: c.combo_id,
        produto_id: null,
        nome: c.nome,
        preco: c.preco,
        descricao: c.descricao ?? null,
        foto_url: c.foto_url ?? null,
        grupos: Array.isArray(c.grupos) ? c.grupos : [],
        inclui: Array.isArray(c.inclui) ? c.inclui : [],
      })),
    [cardapio]
  );

  const vazio = categorias.length === 0 && combos.length === 0;
  if (vazio) {
    return (
      <div className="vitrine__estado">
        <div className="vitrine__estado-emoji"><LuUtensils aria-hidden="true" /></div>
        <p>Cardápio ainda sendo preparado. Volte em breve!</p>
      </div>
    );
  }

  return (
    <>
      {categorias.map(([cat, itens]) => (
        <section key={cat}>
          <h2 className="vitrine__categoria">{cat}</h2>
          <div className="vitrine__grid">
            {itens.map((p) => (
              <CardProduto key={p.produto_id} item={p} onAbrir={onAbrirProduto} />
            ))}
          </div>
        </section>
      ))}

      {combos.length > 0 && (
        <section>
          <h2 className="vitrine__categoria">{tituloDosCombos(combos)}</h2>
          <div className="vitrine__grid">
            {combos.map((c) => (
              <CardProduto key={c.combo_id} item={c} onAbrir={onAbrirProduto} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
