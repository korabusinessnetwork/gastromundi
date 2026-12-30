import { useState, useMemo, useRef, useEffect } from "react";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { useResponsive } from "@/utils/hooks";
import {
  LuPlus, LuPencil, LuTrash2, LuX, LuClipboardList, LuCheck, LuChevronDown, LuSearch, LuLink, LuPackage, LuSlidersHorizontal
} from "react-icons/lu";
import {
  consumoParaEstoque, labelEstoque, labelConsumo, temConversaoConsumo, fmtQtd
} from "@/utils/conversaoUnidades";
import { novoUid, comUid, listaSemUid } from "@/lib/uidLista";
import Field from "./Field";
import Inp from "./Inp";
import Txta from "./Txta";
import ModalBase from "./ModalBase";
import DeleteConfirm from "./DeleteConfirm";
import CardBtn from "./CardBtn";
import EmptyMsg from "./EmptyMsg";
import AddBtn from "./AddBtn";
import { uid, fmtR, FICHA_VAZIA, ING_VAZIO, LISTA_SEM_LEITURA } from "./apoio";
import { nomeBateComBusca } from "@/lib/busca";
import { useCustoDaUltimaCompra } from "@/features/admin/hooks/useCustoDaUltimaCompra";
import { useBaseDoPreco } from "@/features/cardapio/hooks/useBaseDoPreco";
import PrecoPelaFicha from "@/features/cardapio/desktop/produtos/PrecoPelaFicha";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import { textoParaGuardar } from "@/lib/dinheiroDigitado";
import "./FichasTecnicasTab.css";

export default function FichasTecnicasTab({ fichas, semLeitura, products, estoque, onSave, onDelete }) {
  const { width: vw } = useResponsive();
  const isNarrow = vw < 640;
  const [form,        setForm]        = useState(null);
  // A ficha como estava ao abrir a janela (`null` na ficha nova): é por ela que
  // se percebe que outro aparelho mudou a mesma ficha enquanto isso.
  const [original,    setOriginal]    = useState(null);
  const [saving,      setSaving]      = useState(false);
  const [aExcluir,    setAExcluir]    = useState(null);
  const [excluindo,   setExcluindo]   = useState(false);
  // Recusa do banco aparece dentro da janela aberta (varredura de 2026-12-16,
  // item 6). Some ao abrir outra janela ou fechar esta.
  const [recusa, setRecusa] = useState(null);
  const [erroExcluir, setErroExcluir] = useState("");
  useEffect(() => { setRecusa(null); }, [form?.id]);
  useEffect(() => { setErroExcluir(""); }, [aExcluir]);
  const [busca,          setBusca]          = useState("");
  const [buscaPrato,     setBuscaPrato]     = useState("");
  const [showPratoDD,    setShowPratoDD]    = useState(false);
  const [catFiltroIng,   setCatFiltroIng]   = useState("Todos");
  const [showFiltroIng,  setShowFiltroIng]  = useState(false);
  const buscaRef     = useRef(null);
  const buscaPratoRef = useRef(null);

  const abrirNova   = () => { setOriginal(null); setForm({ ...FICHA_VAZIA, id: uid() }); setBusca(""); setBuscaPrato(""); setShowPratoDD(false); setCatFiltroIng("Todos"); setShowFiltroIng(false); };
  const abrirEditar = (f) => { setOriginal(f); setForm({ ...f, ingredientes: comUid(f.ingredientes ?? []) }); setBusca(""); setBuscaPrato(""); setShowPratoDD(false); setCatFiltroIng("Todos"); setShowFiltroIng(false); };
  const fechar      = () => { setForm(null); setBusca(""); setBuscaPrato(""); setShowPratoDD(false); setCatFiltroIng("Todos"); setShowFiltroIng(false); };
  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Atualiza um campo de um ingrediente
  const setIng = (i, k, v) => setForm(f => ({
    ...f,
    ingredientes: f.ingredientes.map((ing, idx) => idx === i ? { ...ing, [k]: v } : ing),
  }));

  const { preencherCusto, mudarUnidade, recadoDaCompra } = useCustoDaUltimaCompra(setForm);
  // O custo máximo da loja, para o preço sugerido (rodada 322). A ficha é a da janela.
  const leituraDoPreco = useBaseDoPreco();

  // Adiciona produto do estoque como ingrediente, já com o custo da última compra
  const adicionarDoProduto = (produto) => {
    const linha = novoUid();
    const unidadePadrao = produto.unidade_consumo ?? produto.unidade_estoque ?? produto.unidade ?? "un";
    setForm(f => ({
      ...f,
      ingredientes: [
        ...f.ingredientes,
        { ...ING_VAZIO, uid: linha, produtoId: produto.id, nome: produto.name, unidade: unidadePadrao },
      ],
    }));
    preencherCusto(linha, produto);
    if (buscaRef.current) buscaRef.current.focus();
  };

  // Adicionar ingrediente manual
  const adicionarManual = () => setForm(f => ({
    ...f,
    ingredientes: [...f.ingredientes, { ...ING_VAZIO, uid: novoUid() }],
  }));

  const removeIng = (i) => setForm(f => ({ ...f, ingredientes: f.ingredientes.filter((_, idx) => idx !== i) }));

  // Produtos filtrados pela busca (excluindo os já adicionados por produtoId)
  const adicionados = useMemo(() => new Set((form?.ingredientes ?? []).map(i => i.produtoId).filter(Boolean)), [form?.ingredientes]);

  const categoriasIng = useMemo(() => {
    const cats = [...new Set(products.filter(p => p.active !== false).map(p => p.category).filter(Boolean))].sort();
    return ["Todos", ...cats];
  }, [products]);

  const produtosFiltrados = useMemo(() => {
    let ativos = products.filter(p => p.active !== false);
    if (catFiltroIng !== "Todos") ativos = ativos.filter(p => p.category === catFiltroIng);
    if (!busca.trim()) return ativos;
    const q = busca.toLowerCase();
    return ativos.filter(p => nomeBateComBusca(p.name, q) || p.category?.toLowerCase().includes(q));
  }, [products, busca, catFiltroIng]);

  // Produtos elegíveis para ser o "prato" da ficha (excluindo Insumo)
  const pratoElegiveis = useMemo(() => {
    const ativos = products.filter(p => p.active !== false && p.category !== "Insumo");
    if (!buscaPrato.trim()) return ativos;
    const q = buscaPrato.toLowerCase();
    return ativos.filter(p => nomeBateComBusca(p.name, q) || p.category?.toLowerCase().includes(q));
  }, [products, buscaPrato]);

  const produtoVinculado = useMemo(() =>
    form?.produtoId ? products.find(p => p.id === form.produtoId) ?? null : null
  , [form?.produtoId, products]);

  // Custo total calculado
  const custoTotal  = (form?.ingredientes ?? []).reduce((s, ing) => s + (parseFloat(ing.qtd) || 0) * (parseFloat(ing.custoUnit) || 0), 0);
  const custoPorcao = custoTotal / (parseFloat(form?.rendimento) || 1);

  const salvar = async (comoNovo = false) => {
    if (!form?.produtoId) return;
    // O custo é o campo de dinheiro (rodada 330): o que não dá para entender
    // não grava, e a frase do porquê está junto do campo.
    if ((form.ingredientes ?? []).some(ing => Number.isNaN(ing.custoUnit))) {
      setRecusa({ mensagem: "Confira o custo de um dos ingredientes: o aviso está junto do campo." });
      return;
    }
    setSaving(true);
    setRecusa(null);
    // O `uid` das linhas é chave de renderização: o destino aqui é um jsonb livre,
    // que aceitaria o campo calado e o devolveria como se fosse dado da ficha. O
    // custo vai no formato de sempre da lista ("0.05"), para quem lê a ficha.
    const ingredientes = listaSemUid(form.ingredientes ?? []).map(ing => ({ ...ing, custoUnit: textoParaGuardar(ing.custoUnit) }));
    const depois = { ...form, ingredientes };
    // Fecha só quando gravou. Antes o modal fechava mesmo com o banco
    // recusando, e a ficha inteira que o usuário digitou ia embora com ele.
    const { error, mensagem, motivo } = await onSave("fichas_tecnicas", { antes: comoNovo ? null : original, depois });
    setSaving(false);
    if (error) { setRecusa({ motivo, mensagem: mensagem ?? "Não deu para salvar. A alteração não foi gravada, tente de novo." }); return; }
    fechar();
  };

  const excluir = async () => {
    setErroExcluir("");
    setExcluindo(true);
    const { error, mensagem } = await onDelete("fichas_tecnicas", aExcluir);
    setExcluindo(false);
    if (error) { setErroExcluir(mensagem ?? "Não deu para excluir. Nada foi apagado, tente de novo."); return; }
    setAExcluir(null);
  };

  // Sem a leitura, "0 cadastrados" diria que tudo sumiu.
  const naoCarregou = semLeitura && fichas.length === 0;

  return (
    <div>
      <div className="admin__aba-header">
        <div className="admin__aba-contagem">
          {!naoCarregou && <>{fichas.length} ficha{fichas.length !== 1 ? "s" : ""} cadastrada{fichas.length !== 1 ? "s" : ""}</>}
        </div>
        <AddBtn onClick={abrirNova} label="Nova Ficha" />
      </div>

      {fichas.length === 0 ? (
        <EmptyMsg icon={LuClipboardList} msg={naoCarregou ? LISTA_SEM_LEITURA : "Nenhuma ficha técnica cadastrada"} />
      ) : (
        <div className="fichas-tab__grid">
          {fichas.map(f => {
            const ings          = f.ingredientes ?? [];
            const ct            = ings.reduce((s, ing) => s + (parseFloat(ing.qtd) || 0) * (parseFloat(ing.custoUnit) || 0), 0);
            const cp            = ct / (parseFloat(f.rendimento) || 1);
            const prodCard      = f.produtoId ? products.find(p => p.id === f.produtoId) : null;
            const nomeCard      = prodCard?.name ?? f.nome ?? "Sem produto";
            return (
              <div key={f.id} className="fichas-tab__card">

                {/* Cabeçalho */}
                <div className="fichas-tab__card-topo">
                  <div className="fichas-tab__card-identidade">
                    <div>
                      <div className="fichas-tab__card-nome">{nomeCard}</div>
                      {f.categoria && <div className="fichas-tab__card-categoria">{f.categoria}</div>}
                    </div>
                  </div>
                  <div className="fichas-tab__card-acoes">
                    <CardBtn onClick={() => abrirEditar(f)}><LuPencil size={12} /></CardBtn>
                    <CardBtn onClick={() => setAExcluir(f)}><LuTrash2 size={12} /></CardBtn>
                  </div>
                </div>

                {/* KPIs */}
                <div className="fichas-tab__kpis">
                  <div className="fichas-tab__kpi">
                    <div className="fichas-tab__kpi-label">Rendimento</div>
                    <div className="fichas-tab__kpi-valor">{f.rendimento || "—"} porç.</div>
                  </div>
                  <div className="fichas-tab__kpi fichas-tab__kpi--custo">
                    <div className="fichas-tab__kpi-label">Custo/porção</div>
                    <div className="fichas-tab__kpi-valor fichas-tab__kpi-valor--custo">{fmtR(cp)}</div>
                  </div>
                </div>

                {/* Lista de ingredientes */}
                {ings.length > 0 && (
                  <div className="fichas-tab__ing-tabela">
                    {/* Cabeçalho da tabela */}
                    <div className="fichas-tab__ing-tabela-header">
                      <div className="fichas-tab__ing-th">Ingrediente</div>
                      <div className="fichas-tab__ing-th fichas-tab__ing-th--centro">Necessário</div>
                      <div className="fichas-tab__ing-th fichas-tab__ing-th--direita">Em estoque</div>
                    </div>

                    {ings.map((ing, i) => {
                      // Sempre deriva o nome do produto atual se vinculado
                      const produto    = ing.produtoId ? products.find(p => p.id === ing.produtoId) : null;
                      const nomeShow   = produto?.name  ?? ing.nome;
                      const qtdNec     = parseFloat(ing.qtd) || 0;
                      // Converte qtd necessária (em unidade_consumo) para unidade_estoque para comparar
                      const qtdNecEst  = produto ? consumoParaEstoque(qtdNec, produto) : qtdNec;
                      const qtdEstq    = produto ? (estoque[produto.id] ?? 0) : null;
                      const suficiente = qtdEstq === null ? null : qtdEstq >= qtdNecEst;
                      const situacaoEstq = qtdEstq === 0 ? "zerado" : suficiente ? "suficiente" : "insuficiente";
                      const ueLabel    = produto ? labelEstoque(produto) : "";
                      const ucLabel    = produto ? labelConsumo(produto) : (ing.unidade || "");
                      const temConv    = produto ? temConversaoConsumo(produto) : false;
                      return (
                        // TD015: lista só de leitura de uma ficha já salva, e sem chave de domínio possível: o ingrediente manual nasce sem `produtoId` e o nome repete dentro da mesma ficha.
                        <div
                          key={i}
                          className="fichas-tab__ing-linha"
                        >
                          {/* Nome */}
                          <div className="fichas-tab__ing-nome">
                            <LuPackage size={13} color={varColor(C.muted)} className="fichas-tab__icone-fixo" />
                            <span className="fichas-tab__ing-nome-texto">
                              {nomeShow || <span className="fichas-tab__sem-nome">sem nome</span>}
                            </span>
                            {produto && (
                              <LuLink size={10} color={varColor(C.accent)} className="fichas-tab__icone-fixo" title="Vinculado ao estoque" />
                            )}
                          </div>

                          {/* Qtd necessária */}
                          <div className="fichas-tab__ing-qtd">
                            {qtdNec > 0 ? (
                              <div className="fichas-tab__ing-qtd-pilha">
                                <span>{fmtQtd(qtdNec)} {ucLabel}</span>
                                {temConv && (
                                  <span className="fichas-tab__ing-qtd-conv">
                                    ={fmtQtd(qtdNecEst)} {ueLabel}
                                  </span>
                                )}
                              </div>
                            ) : <span className="fichas-tab__traco">—</span>}
                          </div>

                          {/* Qtd em estoque */}
                          <div className="fichas-tab__ing-estoque">
                            {qtdEstq === null ? (
                              <span className="fichas-tab__ing-estoque-vazio">—</span>
                            ) : (
                              <div className="fichas-tab__ing-estoque-pilha">
                                <span className={`fichas-tab__ing-estoque-valor fichas-tab__ing-estoque-valor--${situacaoEstq}`}>
                                  {fmtQtd(qtdEstq)} {ueLabel}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {ings.length === 0 && (
                  <div className="fichas-tab__vazio-ing">
                    Nenhum ingrediente cadastrado
                  </div>
                )}

                {/* Custo total */}
                {ct > 0 && (
                  <div className="fichas-tab__custo-total">
                    Custo total dos ingredientes: <strong className="fichas-tab__valor-forte">{fmtR(ct)}</strong>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal da Ficha */}
      {form && (
        <ModalBase
          recusa={recusa}
          onCadastrarComoNovo={() => salvar(true)}
          title={original ? "Editar Ficha Técnica" : "Nova Ficha Técnica"}
          onClose={fechar}
          onSave={() => salvar()}
          saving={saving}
          width={860}
        >
          {/* Cabeçalho da ficha */}
          <div className={`fichas-tab__form-cabecalho${isNarrow ? " fichas-tab__form-cabecalho--estreito" : ""}`}>
            <Field label="Produto vinculado *">
              <div className="fichas-tab__ancora">
                {produtoVinculado ? (
                  <div className="fichas-tab__produto-vinculado">
                    <span className="fichas-tab__vinculado-emoji"><LuPackage aria-hidden="true" /></span>
                    <span className="fichas-tab__vinculado-nome">{produtoVinculado.name}</span>
                    <button aria-label="Fechar" type="button" onClick={() => { setF("produtoId", null); setF("nome", ""); setF("categoria", ""); setBuscaPrato(""); setShowPratoDD(false); }} className="fichas-tab__btn-limpar"><LuX size={13} /></button>
                  </div>
                ) : (
                  <div className="fichas-tab__ancora">
                    <LuSearch size={13} color={varColor(C.muted)} className="fichas-tab__icone-busca fichas-tab__icone-busca--sobre" />
                    <input
                      ref={buscaPratoRef}
                      value={buscaPrato}
                      onChange={e => { setBuscaPrato(e.target.value); setShowPratoDD(true); }}
                      onFocus={() => setShowPratoDD(true)}
                      onBlur={() => setTimeout(() => setShowPratoDD(false), 150)}
                      placeholder="Buscar produto..."
                      className="fichas-tab__input-busca fichas-tab__input-busca-prato"
                    />
                    {showPratoDD && (
                      <div className="fichas-tab__dropdown">
                        {pratoElegiveis.length === 0 ? (
                          <div className="fichas-tab__dropdown-vazio">Nenhum produto encontrado</div>
                        ) : pratoElegiveis.map(p => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={() => { setF("produtoId", p.id); setF("nome", p.name); setF("categoria", p.category ?? ""); setBuscaPrato(""); setShowPratoDD(false); }}
                            className="fichas-tab__dropdown-item"
                          >
                            <span className="fichas-tab__dropdown-emoji"><LuPackage aria-hidden="true" /></span>
                            <div className="fichas-tab__texto-flex">
                              <div className="fichas-tab__dropdown-nome">{p.name}</div>
                              {p.category && <div className="fichas-tab__dropdown-categoria">{p.category}</div>}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Field>
            <Field label="Categoria">
              <div className={`fichas-tab__categoria-preenchida${form.categoria ? " fichas-tab__categoria-preenchida--com-valor" : ""}`}>
                {form.categoria || "Preenchida ao vincular produto"}
              </div>
            </Field>
            <Field label="Rendimento">
              <div className="fichas-tab__rendimento">
                <Inp type="number" value={form.rendimento} onChange={v => setF("rendimento", v)} placeholder="1" />
                {/* Sempre em porções, como o cartão, o custo por porção e a Cozinha leem o número. */}
                <span className="fichas-tab__rendimento-unidade">
                  {!form.rendimento || Number(form.rendimento) >= 2 ? "porções" : "porção"}
                </span>
              </div>
            </Field>
          </div>

          {/* Painel de ingredientes — 2 colunas */}
          <div className={`fichas-tab__form-corpo${isNarrow ? " fichas-tab__form-corpo--estreito" : ""}`}>

            {/* Esquerda: lista de ingredientes adicionados */}
            <div className="fichas-tab__coluna-ingredientes">
              <div className="admin__secao-label">
                Ingredientes da receita
              </div>

              <div className="fichas-tab__ingredientes">
                {/* Cabeçalho das colunas */}
                {form.ingredientes.length > 0 && (
                  <div className={`fichas-tab__ing-grade fichas-tab__ing-grade--cabecalho${isNarrow ? " fichas-tab__ing-grade--estreito" : ""}`}>
                    {(isNarrow ? ["Ingrediente", "Qtd", "Un", ""] : ["Ingrediente", "Qtd", "Un", "R$/un", ""]).map((h, i) => (
                      // TD015: cabeçalho literal, escrito na linha acima, tamanho fixo.
                      <div key={i} className="fichas-tab__ing-col-header">{h}</div>
                    ))}
                  </div>
                )}

                {form.ingredientes.map((ing, i) => {
                  // Sempre usa dados atuais do produto vinculado
                  const prodVinc   = ing.produtoId ? products.find(p => p.id === ing.produtoId) : null;
                  const nomeChip   = prodVinc?.name  ?? ing.nome;
                  const recado     = recadoDaCompra(ing);
                  // O custo é o campo de dinheiro (rodada 330), com seis casas (o custo
                  // de 1 grama); a frase do valor que não dá para entender ocupa a
                  // linha inteira, debaixo do ingrediente.
                  return (
                  <CampoDinheiro
                    key={ing.uid}
                    casas={6}
                    valor={ing.custoUnit} onValor={v => setIng(i, "custoUnit", v)}
                    placeholder="0,00"
                    aria-label={`Custo de 1 ${String(ing.unidade ?? "").trim() || "un"} de ${nomeChip || "ingrediente"}`}
                    className="fichas-tab__ing-input fichas-tab__ing-input--direita"
                  >
                  {(campoCusto, avisoCusto) => (
                  <div className={`fichas-tab__ing-grade fichas-tab__ing-grade--item${isNarrow ? " fichas-tab__ing-grade--estreito" : ""}`}>
                    {/* Nome — chip se vinculado, input se manual */}
                    {prodVinc ? (
                      <div className="fichas-tab__ing-chip">
                        <span className="fichas-tab__ing-chip-nome">{nomeChip}</span>
                        <LuLink size={11} color={varColor(C.accent)} className="fichas-tab__icone-fixo" />
                      </div>
                    ) : (
                      <input
                        value={ing.nome}
                        onChange={e => setIng(i, "nome", e.target.value)}
                        placeholder="Nome do ingrediente"
                        className="fichas-tab__ing-input"
                      />
                    )}
                    <input
                      type="number" value={ing.qtd} onChange={e => setIng(i, "qtd", e.target.value)}
                      placeholder="0"
                      className="fichas-tab__ing-input fichas-tab__ing-input--centro"
                    />
                    <input
                      value={ing.unidade} onChange={e => mudarUnidade(ing.uid, e.target.value)}
                      placeholder="un"
                      className="fichas-tab__ing-input fichas-tab__ing-input--centro"
                    />
                    {!isNarrow && campoCusto}
                    <button aria-label="Remover" onClick={() => removeIng(i)} className="fichas-tab__btn-remover-ing">
                      <LuX size={12} />
                    </button>
                    {/* Sem lugar para a coluna do custo: ele vem na linha de baixo. */}
                    {isNarrow && (
                      <label className="fichas-tab__ing-custo-estreito">
                        Custo de 1 {String(ing.unidade ?? "").trim() || "un"} (R$)
                        {campoCusto}
                      </label>
                    )}
                    {recado && <div role="status" className="fichas-tab__ing-compra">{recado}</div>}
                    {avisoCusto && <div className="fichas-tab__ing-aviso">{avisoCusto}</div>}
                  </div>
                  )}
                  </CampoDinheiro>
                  );
                })}

                {form.ingredientes.length === 0 && (
                  <div className="fichas-tab__ing-vazio-msg">
                    Selecione itens do estoque ao lado<br />
                    <span className="fichas-tab__ing-vazio-linha2">ou adicione manualmente</span>
                  </div>
                )}

                {/* Botão manual */}
                <button
                  onClick={adicionarManual}
                  className="fichas-tab__btn-manual"
                >
                  <LuPlus size={12} /> Adicionar manualmente
                </button>
              </div>

              {/* Resumo de custo */}
              {form.ingredientes.length > 0 && (
                <div className="fichas-tab__resumo-custo">
                  <div className="fichas-tab__resumo-linha">
                    Custo total: <strong className="fichas-tab__valor-forte">{fmtR(custoTotal)}</strong>
                  </div>
                  <div className="fichas-tab__resumo-linha">
                    Por porção: <strong className="fichas-tab__valor-porcao">{fmtR(custoPorcao)}</strong>
                  </div>
                </div>
              )}
              {form.ingredientes.length > 0 && produtoVinculado && (
                <PrecoPelaFicha leitura={leituraDoPreco} produto={produtoVinculado} ficha={form} produtos={products} />
              )}
            </div>

            {/* Direita: painel de busca no estoque */}
            <div className={`fichas-tab__painel-estoque${isNarrow ? " fichas-tab__painel-estoque--estreito" : ""}`}>
              <div className="admin__secao-label">
                Itens do Estoque
              </div>

              {/* Campo de busca */}
              <div className="fichas-tab__ancora">
                <LuSearch size={13} color={varColor(C.muted)} className="fichas-tab__icone-busca" />
                <input
                  ref={buscaRef}
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                  placeholder="Buscar produto..."
                  className="fichas-tab__input-busca fichas-tab__input-busca-estoque"
                />
                {busca && (
                  <button aria-label="Remover" onClick={() => setBusca("")} className="fichas-tab__btn-limpar fichas-tab__btn-limpar--no-campo">
                    <LuX size={12} />
                  </button>
                )}
              </div>

              {/* Filtro de categorias */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowFiltroIng(v => !v)}
                  className={`fichas-tab__filtro-toggle${catFiltroIng !== "Todos" ? " fichas-tab__filtro-toggle--ativo" : ""}`}
                >
                  <LuSlidersHorizontal size={13} />
                  Filtro{catFiltroIng !== "Todos" ? `: ${catFiltroIng}` : ""}
                  <LuChevronDown size={13} className={`fichas-tab__seta${showFiltroIng ? " fichas-tab__seta--aberta" : ""}`} />
                </button>

                {showFiltroIng && (
                  <div className="fichas-tab__filtro-dropdown">
                    {categoriasIng.map(cat => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => { setCatFiltroIng(cat); if (cat !== "Todos") setShowFiltroIng(false); }}
                        className={`fichas-tab__filtro-chip${catFiltroIng === cat ? " fichas-tab__filtro-chip--ativo" : ""}`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Lista de produtos */}
              <div className={`fichas-tab__lista-produtos${isNarrow ? " fichas-tab__lista-produtos--estreito" : ""}`}>
                {produtosFiltrados.length === 0 ? (
                  <div className="fichas-tab__lista-vazia">
                    Nenhum produto encontrado
                  </div>
                ) : (
                  produtosFiltrados.map(p => {
                    const jaAdicionado = adicionados.has(p.id);
                    return (
                      <button
                        key={p.id}
                        onClick={() => !jaAdicionado && adicionarDoProduto(p)}
                        className={`fichas-tab__produto-item${jaAdicionado ? " fichas-tab__produto-item--adicionado" : ""}`}
                      >
                        <span className="fichas-tab__produto-item-emoji"><LuPackage aria-hidden="true" /></span>
                        <div className="fichas-tab__texto-flex">
                          <div className="fichas-tab__produto-item-nome">{p.name}</div>
                          <div className="fichas-tab__produto-item-categoria">{p.category}</div>
                        </div>
                        {jaAdicionado ? (
                          <LuCheck size={13} color={varColor(C.accent)} className="fichas-tab__icone-fixo" />
                        ) : (
                          <LuPlus size={13} color={varColor(C.muted)} className="fichas-tab__icone-fixo" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="fichas-tab__contador-produtos">
                {produtosFiltrados.length} produto{produtosFiltrados.length !== 1 ? "s" : ""} encontrado{produtosFiltrados.length !== 1 ? "s" : ""}
              </div>
            </div>
          </div>

          {/* Modo de preparo */}
          <Field label="Modo de preparo">
            <Txta value={form.preparo} onChange={v => setF("preparo", v)} placeholder="Descreva o preparo..." rows={3} />
          </Field>
        </ModalBase>
      )}

      {aExcluir && (
        <DeleteConfirm erro={erroExcluir} excluindo={excluindo}
          msg={<><strong>{aExcluir.nome}</strong> será removida permanentemente.</>}
          onCancel={() => setAExcluir(null)}
          onConfirm={excluir}
        />
      )}
    </div>
  );
}

// ── Aba: Notas ────────────────────────────────────────────────────

// ── Aba: Fornecedores ─────────────────────────────────────────────
