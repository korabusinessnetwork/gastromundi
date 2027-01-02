import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  salvarCombo, recusaDoCombo, carregarSubprodutosDoCombo, carregarProdutosDoCombo, precoDoItemNoCombo,
} from "@/features/cardapio/dados/combos";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import { valorGuardado } from "@/lib/dinheiroDigitado";
import { carregarGruposDoCombo } from "@/features/cardapio/dados/gruposEscolha";
import { recusaDeAcesso } from "@/features/cardapio/regras/recusaDeAcesso";
import EditorGruposEscolha from "../EditorGruposEscolha";
import { LuPlus, LuX, LuMinus, LuSearch, LuLayers, LuToggleRight, LuTriangleAlert, LuPackage } from "react-icons/lu";
import Toggle from "./Toggle";
import { CATS_NAO_VENDAVEIS, fmtBRL } from "./apoio";
import { nomeBateComBusca } from "@/lib/busca";

import { formatarReais } from "@/lib/dinheiro";
export default function ModalCombo({ combo, products, subprodutos, onClose, onSalvo, aoRecusarAcesso }) {
  const isEdit = !!combo;

  const [nome,       setNome]      = useState(combo?.nome ?? "");
  const [principal,  setPrincipal] = useState(
    combo ? products.find(p => p.id === combo.item_principal_id) ?? null : null
  );
  const [modo,       setModo]      = useState(combo?.modo ?? "combo");
  // Combo flexível: grupos de escolha (o cliente monta). Coexistem com
  // principal, produtos e subprodutos. O que "já vem junto" é a lista de
  // outros produtos (combo_produtos). Combo, composição e escolhas gravam
  // numa transação só (rodada 296).
  const [grupos,     setGrupos]    = useState([]);
  // Preço fixo opcional: substitui o total calculado. Combo só com grupos
  // não tem o que calcular, e ali ele é obrigatório. Na edição ele abre com o
  // preço que está valendo, com ou sem principal: o preço de venda de um combo
  // que já existe só muda quando a pessoa muda este campo (ajuste da rodada
  // 296; antes, o combo com principal abria vazio e salvar só o nome gravava
  // o calculado por cima da promoção).
  const [precoFixo,  setPrecoFixo] = useState(
    combo && combo.preco_total != null ? combo.preco_total : null
  );
  // Depois do primeiro salvar, o combo já existe: salvar de novo atualiza
  // este, não cria outro. Só acontece com o banco ainda sem a migration
  // 20270413, em que as escolhas vão numa segunda chamada e podem falhar.
  const [comboIdSalvo, setComboIdSalvo] = useState(combo?.id ?? null);
  const [itens,      setItens]     = useState([]); // [{ subproduto, quantidade, precoCustom, usarCustom }]
  const [salvando,   setSalvando]  = useState(false);
  const [erro,       setErro]      = useState("");

  // busca produto principal
  const [buscaProd,  setBuscaProd] = useState("");
  const [showProd,   setShowProd]  = useState(false);

  // busca subproduto
  const [buscaSub,   setBuscaSub]  = useState("");
  const [showSub,    setShowSub]   = useState(false);

  // outros produtos do catálogo (além do principal) — [{ cpId, produto, quantidade, precoCustom, usarCustom }]
  const [itensProd,  setItensProd] = useState([]);
  const [buscaComp,  setBuscaComp] = useState("");
  const [showComp,   setShowComp]  = useState(false);

  // Ao editar, carrega a composição (subprodutos e outros produtos) e os
  // grupos de escolha. Salvar regrava tudo isso inteiro: se a carga falhou ou
  // ainda não chegou, salvar gravaria listas vazias e apagaria o combo por
  // dentro. Por isso salvar só anda com a carga "ok". A limpeza do efeito
  // descarta resposta de um combo que não é mais o aberto.
  const [carga, setCarga] = useState(combo ? "carregando" : "ok");
  useEffect(() => {
    if (!combo) return;
    let valendo = true;
    setCarga("carregando");
    Promise.all([
      carregarSubprodutosDoCombo(combo.id),
      carregarProdutosDoCombo(combo.id),
      carregarGruposDoCombo(combo.id),
    ]).then(([subs, prods, grps]) => {
      if (!valendo) return;
      if (subs.error || prods.error || grps.error) { setCarga("erro"); return; }
      setItens((subs.data ?? []).map(r => ({
        csId:       r.id,
        subproduto: r.subprodutos,
        quantidade: r.quantidade,
        precoCustom: r.preco_customizado ?? null,
        usarCustom:  r.preco_customizado != null,
      })));
      setItensProd((prods.data ?? []).filter(r => r.products).map(r => ({
        cpId:       r.id,
        produto:    r.products,
        quantidade: r.quantidade,
        precoCustom: r.preco_customizado ?? null,
        usarCustom:  r.preco_customizado != null,
      })));
      setGrupos(Array.isArray(grps.data) ? grps.data : []);
      setCarga("ok");
    }, () => { if (valendo) setCarga("erro"); });
    return () => { valendo = false; };
  }, [combo]);
  const esperandoCarga = carga === "carregando";
  const cargaFalhou = carga === "erro";

  // produtos filtrados pela busca — só produtos vendáveis (sem insumos nem
  // itens de produção), pois só eles podem ser o principal de um combo
  const prodsFiltrados = useMemo(() => {
    const q = buscaProd.toLowerCase();
    const vendaveis = products.filter(p => !CATS_NAO_VENDAVEIS.includes(p.category));
    return q ? vendaveis.filter(p => nomeBateComBusca(p.name, q)) : vendaveis;
  }, [products, buscaProd]);

  // subprodutos filtrados (excluindo já adicionados)
  const subsFiltrados = useMemo(() => {
    const adicionados = new Set(itens.map(i => i.subproduto.id));
    const q = buscaSub.toLowerCase();
    return subprodutos.filter(s => s.ativo && !adicionados.has(s.id) && (!q || s.nome.toLowerCase().includes(q)));
  }, [subprodutos, itens, buscaSub]);

  // produtos do catálogo disponíveis como adicionais: vendáveis, que não
  // sejam o principal nem já estejam na lista de adicionais
  const compFiltrados = useMemo(() => {
    const jaAdd = new Set(itensProd.map(i => i.produto.id));
    const q = buscaComp.toLowerCase();
    return products.filter(p =>
      !CATS_NAO_VENDAVEIS.includes(p.category) &&
      p.id !== principal?.id &&
      !jaAdd.has(p.id) &&
      (!q || nomeBateComBusca(p.name, q))
    );
  }, [products, itensProd, principal, buscaComp]);

  // ao escolher o principal, ele sai da lista de produtos adicionais
  // (não faz sentido o mesmo produto ser principal e adicional do combo)
  const escolherPrincipal = (p) => {
    setPrincipal(p);
    setItensProd(prev => prev.filter(it => it.produto.id !== p.id));
    setBuscaProd("");
    setShowProd(false);
  };

  const addComp = (p) => {
    setItensProd(prev => [...prev, { produto: p, quantidade: 1, precoCustom: null, usarCustom: false }]);
    setBuscaComp("");
    setShowComp(false);
  };

  const removeComp = (idx) => setItensProd(prev => prev.filter((_, i) => i !== idx));

  const setQtdComp = (idx, v) => setItensProd(prev => prev.map((it, i) =>
    i === idx ? { ...it, quantidade: Math.max(1, v) } : it
  ));

  const setCustomComp = (idx, v) => setItensProd(prev => prev.map((it, i) =>
    i === idx ? { ...it, precoCustom: v } : it
  ));

  const toggleCustomComp = (idx) => setItensProd(prev => prev.map((it, i) =>
    i === idx ? { ...it, usarCustom: !it.usarCustom, precoCustom: it.usarCustom ? null : Number(it.produto.price) } : it
  ));

  const addSubproduto = (s) => {
    setItens(prev => [...prev, { subproduto: s, quantidade: 1, precoCustom: null, usarCustom: false }]);
    setBuscaSub("");
    setShowSub(false);
  };

  const removeItem = (idx) => setItens(prev => prev.filter((_, i) => i !== idx));

  const setQtd = (idx, v) => setItens(prev => prev.map((it, i) =>
    i === idx ? { ...it, quantidade: Math.max(1, v) } : it
  ));

  const setCustom = (idx, v) => setItens(prev => prev.map((it, i) =>
    i === idx ? { ...it, precoCustom: v } : it
  ));

  const toggleCustom = (idx) => setItens(prev => prev.map((it, i) =>
    i === idx ? { ...it, usarCustom: !it.usarCustom, precoCustom: it.usarCustom ? null : Number(it.subproduto.preco) } : it
  ));

  // preço total calculado. Cada item pela mesma leitura do que vai gravado
  // (precoDoItemNoCombo, rodada 330, TD089): o zero digitado é R$ 0 aqui e no
  // banco, e o vazio é o preço de catálogo nos dois.
  const precoTotal = useMemo(() => {
    const base = Number(principal?.price ?? 0);
    const subs = itens.reduce((acc, it) => acc + precoDoItemNoCombo(it, it.subproduto.preco) * it.quantidade, 0);
    const prods = itensProd.reduce((acc, it) => acc + precoDoItemNoCombo(it, it.produto.price) * it.quantidade, 0);
    return base + subs + prods;
  }, [principal, itens, itensProd]);

  // O preço fixo é o campo de dinheiro (rodada 330): antes era lido com
  // parseFloat, e "1.234,56" valia R$ 1,23.
  const precoFixoLido = valorGuardado(precoFixo);
  const precoFixoNum = Number.isFinite(precoFixoLido) ? precoFixoLido : 0;
  const precoFinal = precoFixoNum > 0 ? precoFixoNum : precoTotal;

  const salvar = async () => {
    if (carga !== "ok") return;
    if (Number.isNaN(precoFixoLido)) { setErro("Confira o preço fixo do combo: o aviso está junto do campo."); return; }
    if (grupos.some(g => (g.itens ?? []).some(it => Number.isNaN(it.preco)))) {
      setErro("Confira o valor das opções de escolha: o aviso está junto do campo.");
      return;
    }
    const dados = { comboId: comboIdSalvo, nome, principal, modo, precoTotal: precoFinal, itens, itensProd, grupos };
    // A mesma regra e a mesma frase do banco (salvar_combo, migration 20270413):
    // o que a tela deixa salvar, o banco aceita.
    const recusa = recusaDoCombo(dados);
    if (recusa) { setErro(recusa); return; }
    setSalvando(true);
    setErro("");
    try {
      // Combo, composição e escolhas numa transação só (tarefa 1.1 do plano
      // de refatoração e rodada 296): antes eram chamadas soltas, e uma queda
      // de rede no meio deixava o combo gravado sem itens ou sem escolhas.
      const { comboId, escolhasSalvas } = await salvarCombo(dados);
      setComboIdSalvo(comboId ?? comboIdSalvo);
      if (!escolhasSalvas) {
        setErro("O combo foi salvo, mas não deu para salvar as escolhas. Clique em salvar de novo.");
        return;
      }
      onSalvo();
    } catch (e) {
      // Rodada 300: a recusa de acesso pede a releitura do cadastro.
      if (recusaDeAcesso(e)) aoRecusarAcesso?.();
      setErro(e.message ?? "Erro ao salvar.");
    } finally {
      setSalvando(false);
    }
  };

  return createPortal(
    <div
      {...fecharAoClicarFora(onClose)}
      className="combos-view__modal-overlay"
    >
      <div className="combos-view__modal">

        {/* Título */}
        <div className="combos-view__modal-topo">
          <div className="combos-view__modal-titulo">{isEdit ? "Editar Combo" : "Criar Combo"}</div>
          <button aria-label="Fechar" onClick={onClose} className="combos-view__modal-fechar"><LuX size={20} /></button>
        </div>

        {/* Nome */}
        <div>
          <div className="combos-view__label">Nome do combo *</div>
          <input
            autoFocus
            value={nome}
            onChange={e => setNome(e.target.value)}
            placeholder="Ex: Combo X-Burguer Clássico"
            maxLength={100}
            className="combos-view__input"
          />
        </div>

        {/* Produto principal */}
        <div className="combos-view__principal-wrap">
          <div className="combos-view__label">Produto principal <span className="combos-view__opcional">(opcional no combo de montar)</span></div>
          {principal ? (
            <div className="combos-view__principal-selecionado">
              <span className="combos-view__principal-emoji"><LuPackage aria-hidden="true" /></span>
              <div className="combos-view__cresce">
                <div className="combos-view__principal-nome">{principal.name}</div>
                <div className="combos-view__principal-preco">{formatarReais(Number(principal.price))}</div>
              </div>
              <button aria-label="Fechar" onClick={() => setPrincipal(null)} className="combos-view__principal-remover"><LuX size={16} /></button>
            </div>
          ) : (
            <div>
              <div className="combos-view__busca-wrap">
                <LuSearch size={15} className="combos-view__busca-icone" />
                <input
                  value={buscaProd}
                  onChange={e => { setBuscaProd(e.target.value); setShowProd(true); }}
                  onFocus={() => setShowProd(true)}
                  placeholder="Buscar produto..."
                  className="combos-view__input combos-view__input--busca"
                />
              </div>
              {showProd && prodsFiltrados.length > 0 && (
                <div className="combos-view__dropdown">
                  {prodsFiltrados.slice(0, 20).map(p => (
                    <button
                      key={p.id}
                      onClick={() => escolherPrincipal(p)}
                      className="combos-view__dropdown-item"
                    >
                      <span className="combos-view__dropdown-item-emoji"><LuPackage aria-hidden="true" /></span>
                      <div className="combos-view__cresce">
                        <div className="combos-view__dropdown-item-nome">{p.name}</div>
                        <div className="combos-view__dropdown-item-preco">{formatarReais(Number(p.price))}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Outros produtos do combo (além do principal) */}
        <div>
          <div className="combos-view__label">Outros produtos <span className="combos-view__opcional">(opcional)</span></div>
          <div className="combos-view__ajuda">
            Produtos do catálogo que também compõem o combo, cada um baixa o próprio estoque. Ex.: Hambúrguer (principal) + Coca Zero.
          </div>

          {itensProd.length > 0 && (
            <div className="combos-view__itens-lista">
              {itensProd.map((it, idx) => (
                <div key={it.produto.id} className="combos-view__item-card">
                  <div className={`combos-view__item-linha${it.usarCustom ? " combos-view__item-linha--custom" : ""}`}>
                    {/* Nome */}
                    <div className="combos-view__cresce">
                      <div className="combos-view__item-nome"><LuPackage aria-hidden="true" /> {it.produto.name}</div>
                      <div className="combos-view__item-info">{it.produto.category ?? "Produto"} · {!it.usarCustom ? fmtBRL(it.produto.price) : "preço custom"}</div>
                    </div>
                    {/* Quantidade */}
                    <div className="combos-view__item-qtd-controles">
                      <button aria-label="Diminuir" onClick={() => setQtdComp(idx, it.quantidade - 1)} className="combos-view__qtd-btn"><LuMinus size={11} /></button>
                      <span className="combos-view__item-qtd-valor">{it.quantidade}</span>
                      <button aria-label="Aumentar" onClick={() => setQtdComp(idx, it.quantidade + 1)} className="combos-view__qtd-btn"><LuPlus size={11} /></button>
                    </div>
                    {/* Toggle custom */}
                    <div className="combos-view__item-custom-toggle">
                      <span className="combos-view__item-custom-label">Custom</span>
                      <Toggle value={it.usarCustom} onChange={() => toggleCustomComp(idx)} />
                    </div>
                    {/* Remover */}
                    <button aria-label="Remover" onClick={() => removeComp(idx)} className="combos-view__item-remover"><LuX size={15} /></button>
                  </div>
                  {/* Campo preço custom */}
                  {it.usarCustom && (
                    <CampoDinheiro
                      valor={it.precoCustom}
                      onValor={v => setCustomComp(idx, v)}
                      placeholder="Preço para este combo (R$)"
                      aria-label={`Preço de ${it.produto.name} neste combo`}
                      className="combos-view__input combos-view__input--custom"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Busca produto adicional */}
          <div className="combos-view__busca-wrap">
            <LuSearch size={15} className="combos-view__busca-icone" />
            <input
              value={buscaComp}
              onChange={e => { setBuscaComp(e.target.value); setShowComp(true); }}
              onFocus={() => setShowComp(true)}
              placeholder="Buscar e adicionar produto..."
              className="combos-view__input combos-view__input--busca"
            />
            {showComp && compFiltrados.length > 0 && (
              <div className="combos-view__dropdown">
                {compFiltrados.slice(0, 20).map(p => (
                  <button
                    key={p.id}
                    onClick={() => addComp(p)}
                    className="combos-view__dropdown-item"
                  >
                    <span className="combos-view__dropdown-item-emoji"><LuPackage aria-hidden="true" /></span>
                    <div className="combos-view__cresce">
                      <div className="combos-view__dropdown-item-nome">{p.name}</div>
                      <div className="combos-view__dropdown-item-preco">{formatarReais(Number(p.price))}</div>
                    </div>
                    <LuPlus size={14} className="combos-view__icone-mais" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Modo */}
        <div>
          <div className="combos-view__label">Comportamento do combo</div>
          <div className="combos-view__modo-grid">
            {[
              { id: "combo",      icon: LuLayers,      title: "Exibir como combo",           desc: "Aparece como opção adicional ao lado do produto" },
              { id: "substituir", icon: LuToggleRight,  title: "Substituir produto",          desc: "Enquanto ativo, substitui o produto principal" },
            ].map(m => {
              const ativo = modo === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => setModo(m.id)}
                  className={`combos-view__modo-card${ativo ? " combos-view__modo-card--ativo" : ""}`}
                >
                  <m.icon size={20} className="combos-view__modo-icone" />
                  <div className="combos-view__modo-titulo">{m.title}</div>
                  <div className="combos-view__modo-desc">{m.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Subprodutos */}
        <div>
          <div className="combos-view__label">Subprodutos <span className="combos-view__opcional">(opcional)</span></div>

          {itens.length > 0 && (
            <div className="combos-view__itens-lista">
              {itens.map((it, idx) => (
                <div key={it.subproduto.id} className="combos-view__item-card">
                  <div className={`combos-view__item-linha${it.usarCustom ? " combos-view__item-linha--custom" : ""}`}>
                    {/* Nome */}
                    <div className="combos-view__cresce">
                      <div className="combos-view__item-nome">{it.subproduto.nome}</div>
                      <div className="combos-view__item-info">{it.subproduto.categoria} · {!it.usarCustom ? fmtBRL(it.subproduto.preco) : "preço custom"}</div>
                    </div>
                    {/* Quantidade */}
                    <div className="combos-view__item-qtd-controles">
                      <button aria-label="Diminuir" onClick={() => setQtd(idx, it.quantidade - 1)} className="combos-view__qtd-btn"><LuMinus size={11} /></button>
                      <span className="combos-view__item-qtd-valor">{it.quantidade}</span>
                      <button aria-label="Aumentar" onClick={() => setQtd(idx, it.quantidade + 1)} className="combos-view__qtd-btn"><LuPlus size={11} /></button>
                    </div>
                    {/* Toggle custom */}
                    <div className="combos-view__item-custom-toggle">
                      <span className="combos-view__item-custom-label">Custom</span>
                      <Toggle value={it.usarCustom} onChange={() => toggleCustom(idx)} />
                    </div>
                    {/* Remover */}
                    <button aria-label="Remover" onClick={() => removeItem(idx)} className="combos-view__item-remover"><LuX size={15} /></button>
                  </div>
                  {/* Campo preço custom */}
                  {it.usarCustom && (
                    <CampoDinheiro
                      valor={it.precoCustom}
                      onValor={v => setCustom(idx, v)}
                      placeholder="Preço para este combo (R$)"
                      aria-label={`Preço de ${it.subproduto.nome} neste combo`}
                      className="combos-view__input combos-view__input--custom"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Busca subproduto */}
          <div className="combos-view__busca-wrap">
            <LuSearch size={15} className="combos-view__busca-icone" />
            <input
              value={buscaSub}
              onChange={e => { setBuscaSub(e.target.value); setShowSub(true); }}
              onFocus={() => setShowSub(true)}
              placeholder="Buscar e adicionar subproduto..."
              className="combos-view__input combos-view__input--busca"
            />
            {showSub && subsFiltrados.length > 0 && (
              <div className="combos-view__dropdown">
                {subsFiltrados.slice(0, 20).map(s => (
                  <button
                    key={s.id}
                    onClick={() => addSubproduto(s)}
                    className="combos-view__dropdown-item"
                  >
                    <div className="combos-view__cresce">
                      <div className="combos-view__dropdown-item-nome">{s.nome}</div>
                      <div className="combos-view__dropdown-item-preco">{s.categoria} · {fmtBRL(s.preco)}</div>
                    </div>
                    <LuPlus size={14} className="combos-view__icone-mais" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Grupos de escolha: o cliente monta o combo */}
        <div>
          <div className="combos-view__label">O cliente escolhe <span className="combos-view__opcional">(opcional)</span></div>
          <EditorGruposEscolha grupos={grupos} onChange={setGrupos} products={products} />
        </div>

        {/* Preço total */}
        <div className="combos-view__preco-total">
          <div className="combos-view__preco-total-label">Preço total calculado</div>
          <div className="combos-view__preco-total-valor">{fmtBRL(precoTotal)}</div>
        </div>
        <div>
          <label className="combos-view__label" htmlFor="combo-preco-fixo">Preço fixo do combo <span className="combos-view__opcional">(substitui o calculado; obrigatório no combo só de escolhas)</span></label>
          <CampoDinheiro
            id="combo-preco-fixo"
            className="combos-view__input"
            placeholder="Ex.: 29,90"
            valor={precoFixo}
            onValor={setPrecoFixo}
          />
          <div className="combos-view__ajuda">Opções com acréscimo somam a este valor na venda.</div>
        </div>

        {cargaFalhou && (
          <div role="alert" className="combos-view__erro">
            <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> Não deu para carregar a composição e as escolhas deste combo. Feche e abra de novo para editar.
          </div>
        )}

        {erro && <div className="combos-view__erro"><LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erro}</div>}

        <div className="combos-view__modal-botoes">
          <button onClick={onClose} className="combos-view__btn-cancelar">Cancelar</button>
          <button onClick={salvar} disabled={salvando || esperandoCarga || cargaFalhou} className="combos-view__btn-salvar">
            {salvando ? "Salvando…" : esperandoCarga ? "Carregando o combo…" : isEdit ? "Salvar alterações" : "Criar combo"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── View principal ─────────────────────────────────────────────────
