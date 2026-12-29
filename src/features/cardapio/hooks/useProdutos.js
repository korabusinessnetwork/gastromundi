import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { carregarGruposDoProduto, salvarGrupos } from "@/features/cardapio/dados/gruposEscolha";
import { useSessao, useCatalogo, useOffline } from "@/context/AppContext";
import { lerCategoriasExtra, mudarCategoriasExtra } from "@/features/cardapio/dados/categorias";
import { mudarCategoriaNaLista } from "@/features/cardapio/regras/mudancaNasCategorias";
import { listarUnidadesMedida } from "@/features/estoque/dados/unidadesMedida";
import { logAction } from "@/features/auditoria/dados/logger";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { CATS_FIXAS, chaveCategoria, ehCategoriaFixa } from "@/features/cardapio/regras/categoriasProduto";
import { opcoesTipoRadar, TIPO_OUTRO } from "@/features/cardapio/regras/tipoRadar";
import { FEATURE_BARCODE_SCANNER } from "@/constants/features";
import { novoUid } from "@/lib/uidLista";
import { EMPTY_COMPRA, EMPTY_FORM, CAT_SEM_CATEGORIA } from "@/features/cardapio/regras/produto";
import { useEstadoCategorias } from "./useEstadoCategorias";
import { nomeBateComBusca } from "@/lib/busca";
import { ehGerencia } from "@/constants/roles";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";
import { valorGuardado } from "@/lib/dinheiroDigitado";
import { noPrazo } from "@/lib/dados/mudarConfig";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";
import { recusaDeAcesso, fraseDaRecusa, fraseDaGravacaoDoProduto } from "@/features/cardapio/regras/recusaDeAcesso";
import { isErroDeRede } from "@/lib/offline/rede";

const CATEGORIAS_NAO_CARREGARAM = `Não deu para carregar as categorias personalizadas, e por isso criar, renomear e excluir estão travados. ${COMO_LER_DE_NOVO}`;

/** Nenhum produto fora do que a tela mostra (ver `naoMostrados`). */
const NENHUM = { categoria: null, ids: [] };

/** Por que a mudança na categoria não entrou, pela `etapa` de `mudarCategoriasExtra`. */
const MOTIVOS = {
  conferencia: `Nada foi alterado: não deu para conferir quais produtos estão nela. ${COMO_LER_DE_NOVO}`,
  leitura: `Nada foi alterado: a lista que já está gravada não pôde ser lida. ${COMO_LER_DE_NOVO}`,
  demora: "Nada foi alterado: o sistema demorou demais para responder. Confira a internet e tente de novo.",
  vazia: "Nada foi alterado: a lista gravada veio vazia, e aqui na tela havia categorias. Toque em Tentar de novo para ler outra vez.",
  gravacao: "Nada foi alterado, tente de novo.",
};

// Estado e ações da tela de Produtos: lista, filtros, cadastro e exclusão do
// produto e as categorias personalizadas.
export function useProdutos() {
  // `conferirMeuCadastro`: a gravação recusada por acesso relê o cadastro (rodada
  // 300). As do catálogo (produto e tipo da categoria) já pedem pelo provedor; as
  // categorias e as opções de escolha gravam por fora dele e pedem daqui.
  const { currentUser, loading, tenant, conferirMeuCadastro } = useSessao();
  const { products, addProduct, updateProduct, removeProduct, recarregarProdutos, categoriaGrupos, setCategoriaGrupo, gruposCategoria, marcarVoltou } = useCatalogo();
  const { aindaComQuemPediu } = useOffline();
  const tenantId = tenant?.id;
  const { width } = useResponsive();
  const sz = getSizes(width);

  // Logo depois do login o bootstrap ainda está em voo e a lista chega vazia.
  // A tela anunciava "0 cadastrados" e "Nenhum produto cadastrado" num
  // estabelecimento com 18 produtos — dá pra achar que o cadastro sumiu.
  // "Ainda não sei" e "não tem nada" precisam parecer coisas diferentes.
  const carregando = loading && products.length === 0;

  const [modal,     setModal]     = useState(null);
  // Grupos de escolha do produto (produto com seleção: qual refrigerante).
  const [grupos,    setGrupos]    = useState([]);
  // Salvar APAGA os grupos do produto e regrava a lista da tela. Enquanto a
  // lista não veio do banco ("carregando") ou não veio ("erro"), salvar
  // gravaria uma lista vazia por cima das escolhas de verdade. Por isso o
  // salvar só anda com "ok". `cargaVez` marca qual abertura está valendo: a
  // resposta atrasada de um produto aberto antes é ignorada.
  const [cargaGrupos, setCargaGrupos] = useState("ok");
  const cargaVez = useRef(0);
  const [form,      setForm]      = useState(EMPTY_FORM);
  const [editId,    setEditId]    = useState(null);
  const [salvando,  setSalvando]  = useState(false);
  const [erro,      setErro]      = useState("");
  const [deleteId,  setDeleteId]  = useState(null);
  const [deletando, setDeletando] = useState(false);
  const [catFiltro,    setCatFiltro]    = useState("Todos");
  const [busca,     setBusca]     = useState("");
  const [unidadesMedida, setUnidadesMedida] = useState([]);
  const [editingCompra, setEditingCompra] = useState(null);
  const [isInsumo, setIsInsumo] = useState(false);
  const [isProducao, setIsProducao] = useState(false);


  const {
    showCatModal, setShowCatModal, catExtra, setCatExtra, catEditando, setCatEditando, catNova, setCatNova, catNovaTipo, setCatNovaTipo, catOpLoading, setCatOpLoading, catConfirmDelete, setCatConfirmDelete, catErro, setCatErro, catExtraCarregado, setCatExtraCarregado,
  } = useEstadoCategorias();

  // O estabelecimento da sessão com que as categorias carregaram: vale quando o
  // sistema abre sem saber qual é, porque o token muda se outra aba entrar em outro.
  const daCarga = useRef(null);
  const [catCarregando, setCatCarregando] = useState(false);

  // Sem conseguir ler a lista, a edição fica travada. Vazio só é "ainda não criou
  // nenhuma" com prova (rodada 254): com o login vencido o banco responde vazio sem
  // erro, e a primeira categoria criada ia sozinha por cima de todas as outras.
  const carregarCategorias = useCallback(async () => {
    setCatCarregando(true);
    const { data, error, estabelecimento } = await lerCategoriasExtra(tenantId, daCarga.current);
    daCarga.current ??= estabelecimento ?? estabelecimentoDoToken(lerTokenAuthLocal());
    setCatErro(error ? CATEGORIAS_NAO_CARREGARAM : "");
    setCatExtraCarregado(!error);
    if (!error) setCatExtra(data);
    setCatCarregando(false);
  }, [tenantId, setCatErro, setCatExtra, setCatExtraCarregado]);

  // Ao recarregar a página, a tela aparece antes de o estabelecimento chegar. Ler
  // sem ele daria falha em quem ainda não criou categoria nenhuma.
  const esperandoEstabelecimento = loading && !tenantId;
  useEffect(() => { if (!esperandoEstabelecimento) carregarCategorias(); }, [carregarCategorias, esperandoEstabelecimento]);

  useEffect(() => {
    listarUnidadesMedida()
      .then(({ data }) => { if (data) setUnidadesMedida(data); });
  }, []);

  // Os produtos por causa dos quais a última exclusão foi recusada. O que está aqui
  // e a tela não tem, mesmo depois de reler, ficou fora da lista de produtos: a API
  // corta no teto dela, sem avisar. Ele entra na contagem, e excluir de novo vale.
  const [naoMostrados, setNaoMostrados] = useState(NENHUM);
  const idsNaTela = (categoria) => [
    ...products.filter(p => p.category === categoria).map(p => p.id),
    ...(naoMostrados.categoria === categoria ? naoMostrados.ids.filter(id => !products.some(p => p.id === id)) : []),
  ];
  const quantosProdutos = (categoria) => idsNaTela(categoria).length;
  // O que a tela chegou a mostrar deixa de contar como "fora dela": apagado aqui, ele
  // sairia de `products` e voltaria a ser contado.
  useEffect(() => {
    setNaoMostrados((n) => {
      const ids = n.ids.filter(id => !products.some(p => p.id === id));
      return ids.length === n.ids.length ? n : { ...n, ids };
    });
  }, [products, naoMostrados]);

  // O supabase-js repete a leitura parada, e a tela ficaria presa por mais de um minuto.
  const relerProdutos = async () => (await noPrazo(recarregarProdutos())) ?? { error: { message: "a releitura passou do prazo" } };

  /**
   * Cria, renomeia ou exclui UMA categoria, sobre a lista que está no banco agora.
   * A tela passa a mostrar a lista como ficou lá, com o que outro aparelho mudou.
   *
   * @param {{antes?: string, depois?: string}} mudanca - ver `mudarCategoriaNaLista`
   * @param {string} oQueNaoDeu - "criar a categoria ..." e afins, para a mensagem
   * @returns {Promise<number[]|null>} os produtos que estavam nela no banco, para seguir com eles; `null`
   *   se a mudança não entrou
   */
  const mudarCategorias = async ({ antes, depois }, oQueNaoDeu) => {
    const naTela = antes === undefined ? [] : idsNaTela(antes);
    const { data, error, etapa } = await mudarCategoriasExtra({
      tenantId,
      daCarga: daCarga.current,
      tinhaAlgo: catExtra.length > 0,
      produtosDe: antes === undefined ? undefined : { antes, depois, naTela },
      mudar: (lista, { ids, jaForam } = { ids: [], jaForam: false }) => {
        // Quem pediu já saiu, e outra pessoa pode ter entrado nesta aba: a lista, e
        // depois os produtos e o tipo, iriam com o login dela.
        if (!aindaComQuemPediu()) return { lista, mudou: false, ids: null };
        // A pessoa confirmou a exclusão pelo que a tela mostrava. Mandar outros para
        // "Sem Categoria" perderia, sem aviso, de onde eles vieram.
        if (depois === undefined && ids.some(id => !naTela.includes(id))) return { lista, mudou: false, ids, ganhouProdutos: true };
        return {
          ids,
          ...mudarCategoriaNaLista(lista, {
            antes, depois, jaForam,
            naTela: catExtra.includes(antes),
            depoisNaTela: catExtra.includes(depois),
            sumiram: naTela.length > 0 && ids.length === 0,
          }),
        };
      },
    });
    if (error) {
      // Rodada 300: a gravação que o banco recusou a quem perdeu o cargo de gestão.
      // Tentar de novo nunca resolve, e a sessão relê o cadastro. A recusa pela
      // mensalidade tem a frase dela e não relê nada (ajuste da revisão).
      const recusa = etapa === "gravacao" ? fraseDaRecusa(error) : null;
      if (recusa && recusaDeAcesso(error)) conferirMeuCadastro?.();
      setCatErro(`Não deu para ${oQueNaoDeu}. ${recusa ?? MOTIVOS[etapa]}`);
      // A lista da tela deixou de valer: a próxima mudança parte do que está no banco.
      if (etapa === "vazia") setCatExtraCarregado(false);
      return null;
    }
    if (!aindaComQuemPediu()) return null;
    if (data.saiu || data.ganhouProdutos) {
      // A lista só fica em dia junto com os produtos: com os daqui atrasados, a
      // próxima tentativa desfaria o que foi feito lá.
      const { error: semProdutos } = await relerProdutos();
      if (!semProdutos) {
        setCatExtra(data.lista);
        setNaoMostrados(data.ganhouProdutos ? { categoria: antes, ids: data.ids } : NENHUM);
      }
      // Filtrada pela que saiu, a tela de produtos ficaria vazia.
      if (data.saiu && catFiltro === antes) setCatFiltro("Todos");
      const ficaram = data.ids?.length ?? 0;
      // Só foi excluída, e não trocada por outro nome: a resposta de uma exclusão daqui se
      // perdeu depois de gravar a lista, e os produtos ficaram.
      const ganhouNome = data.lista.some(c => !catExtra.includes(c));
      if (data.saiu && depois === undefined && ficaram > 0 && !ganhouNome && !semProdutos) {
        setCatErro(`Falta pouco para ${oQueNaoDeu}. Ela já saiu da lista de categorias, mas ainda tem ${ficaram} produto${ficaram === 1 ? "" : "s"}. Exclua de novo para mandar para Sem Categoria.`);
        return null;
      }
      const motivo = data.ganhouProdutos
        ? "Ela tem produtos que esta tela ainda não mostrava."
        : "Ela já mudou de nome ou foi excluída, e esta tela ainda mostrava como era antes.";
      setCatErro(`Não deu para ${oQueNaoDeu}. ${motivo} Nada foi alterado${semProdutos ? ". Recarregue a página para ver como ficou." : ", e a lista abaixo já está em dia."}`);
      return null;
    }
    setCatExtra(data.lista);
    setNaoMostrados(NENHUM);
    return data.ids;
  };

  /** Troca a categoria dos `ids` e diz quantos não aceitaram. */
  const trocarCategoriaDosProdutos = async (ids, de, para) => {
    const resultados = await Promise.all(ids.map(id => updateProduct(id, { category: para })));
    // A tela mostrava outros nela: só relendo aparece onde eles estão.
    const naTela = idsNaTela(de);
    if (naTela.length !== ids.length || naTela.some(id => !ids.includes(id))) {
      const { error } = await relerProdutos();
      if (error) setCatErro("A mudança foi feita, mas esta tela não conseguiu se atualizar. Recarregue a página para ver como ficou.");
    }
    return resultados.filter(r => r?.error).length;
  };

  const criarCategoria = async () => {
    const nome = catNova.trim();
    // O tipo no Radar é escolhido junto com o nome: categoria nova já nasce
    // reconhecida (ou marcada como Outro), sem configuração à parte depois.
    if (!nome || !catNovaTipo || catOpLoading || !catExtraCarregado || categorias.includes(nome)) return;
    setCatOpLoading(true);
    setCatErro("");
    if (!(await mudarCategorias({ depois: nome }, `criar a categoria "${nome}"`))) {
      setCatOpLoading(false);
      return;
    }
    if (catNovaTipo !== TIPO_OUTRO) {
      const r = await setCategoriaGrupo(nome, Number(catNovaTipo));
      // A primeira parte já diz que a categoria foi criada: depois dela, só o que
      // resolve, sem o "Nada foi gravado" (ajuste da revisão, A-2).
      if (r?.error) setCatErro(`A categoria "${nome}" foi criada, mas o tipo dela não foi salvo. ${fraseDaRecusa(r.error, { composta: true }) ?? "Escolha o tipo de novo na lista."}`);
    }
    setCatOpLoading(false);
    setCatNova("");
    setCatNovaTipo("");
  };

  const grupoDaCategoria = (nome) =>
    (Array.isArray(categoriaGrupos) ? categoriaGrupos : []).find(r => r.category === nome)?.grupo_id ?? null;

  const opcoesTipo = useMemo(() => opcoesTipoRadar(gruposCategoria), [gruposCategoria]);
  /** Tipo atual da categoria no Radar: id do grupo em texto, ou null sem tipo. */
  const tipoDaCategoria = (nome) => { const g = grupoDaCategoria(nome); return g == null ? null : String(g); };
  /** Grava o tipo escolhido ("outro" tira do Radar). Devolve `{ error }`. */
  const definirTipoCategoria = async (nome, valor) => {
    const r = await setCategoriaGrupo(nome, valor === TIPO_OUTRO ? null : Number(valor));
    if (r?.error) setCatErro(`Não deu para salvar o tipo de "${nome}". ${fraseDaRecusa(r.error) ?? "Tente de novo."}`);
    return r ?? { error: null };
  };

  const renomearCategoria = async () => {
    if (!catEditando || catOpLoading || !catExtraCarregado) return;
    const novoNome   = catEditando.input.trim();
    const nomeAntigo = catEditando.name;
    if (!novoNome || novoNome === nomeAntigo) { setCatEditando(null); return; }
    setCatOpLoading(true);
    setCatErro("");
    const produtos = await mudarCategorias({ antes: nomeAntigo, depois: novoNome }, `renomear "${nomeAntigo}"`);
    if (!produtos) {
      setCatOpLoading(false);
      return;
    }
    const falhas = await trocarCategoriaDosProdutos(produtos, nomeAntigo, novoNome);
    if (falhas > 0) setCatErro(`A categoria virou "${novoNome}", mas ${falhas} produto${falhas === 1 ? "" : "s"} continuou em "${nomeAntigo}". Abra o produto e corrija a categoria.`);
    // A ligação com o grupo do Radar (comida, bebida...) acompanha o nome novo.
    // Sem isso o Radar deixava de reconhecer os produtos da categoria.
    const grupoId = grupoDaCategoria(nomeAntigo);
    if (grupoId != null) {
      const novo = await setCategoriaGrupo(novoNome, grupoId);
      const velho = novo?.error ? null : await setCategoriaGrupo(nomeAntigo, null);
      if (novo?.error || velho?.error) {
        // A categoria já virou: depois disso, só o que resolve (ajuste da revisão, A-2).
        const recusa = fraseDaRecusa(novo?.error, { composta: true }) ?? fraseDaRecusa(velho?.error, { composta: true });
        setCatErro(`A categoria virou "${novoNome}", mas o grupo dela no Radar não foi atualizado. ${recusa ?? "Confira em Configurações, Radar de oportunidades."}`);
      }
    }
    if (catFiltro === nomeAntigo) setCatFiltro(novoNome);
    setCatEditando(null);
    setCatOpLoading(false);
  };

  const excluirCategoria = async (nome) => {
    if (catOpLoading || !catExtraCarregado || nome === CAT_SEM_CATEGORIA) return;
    setCatOpLoading(true);
    setCatErro("");
    // A lista sai primeiro: se essa gravação falhar, nada foi mexido. Na ordem
    // antiga (produtos primeiro) a mesma falha deixava todo mundo em "Sem
    // Categoria" com a categoria ainda de pé — perda silenciosa.
    const produtos = await mudarCategorias({ antes: nome }, `excluir "${nome}"`);
    if (!produtos) {
      setCatOpLoading(false);
      return;
    }
    // Produtos dentro da categoria não são excluídos: caem no balde "Sem
    // Categoria".
    const falhas = await trocarCategoriaDosProdutos(produtos, nome, CAT_SEM_CATEGORIA);
    if (falhas > 0) setCatErro(`${falhas} produto${falhas === 1 ? " continuou" : "s continuaram"} em "${nome}", então a categoria segue na lista. Tente de novo.`);
    // Categoria que saiu não fica ligada a grupo do Radar apontando para o vazio.
    else if (grupoDaCategoria(nome) != null) await setCategoriaGrupo(nome, null);
    if (catFiltro === nome) setCatFiltro(produtos.length > 0 ? CAT_SEM_CATEGORIA : "Todos");
    setCatOpLoading(false);
  };

  const categorias = useMemo(() => {
    const fromProducts = products.map(p => p.category).filter(Boolean);
    return [...new Set([...CATS_FIXAS, ...catExtra, ...fromProducts])].sort();
  }, [products, catExtra]);

  // O que o cadastro de PRODUTO pode escolher: tudo menos as categorias de
  // sistema. Quem quer cadastrar insumo ou item de produção usa o botão
  // próprio — não existe caminho torto até lá.
  const categoriasProduto = useMemo(
    () => categorias.filter(cat => !ehCategoriaFixa(cat)),
    [categorias],
  );

  const produtosFiltrados = useMemo(() => {
    return products
      .filter(p => catFiltro === "Todos" || p.category === catFiltro)
      .filter(p => !busca || nomeBateComBusca(p.name, busca.toLowerCase()));
  }, [products, catFiltro, busca]);

  // ── Modal ─────────────────────────────────────────────────────

  const abrirNovo = (insumo = false, producao = false) => {
    setIsInsumo(insumo);
    setIsProducao(producao);
    setForm({ ...EMPTY_FORM, category: insumo ? "Insumo" : producao ? "Produção" : "" });
    setErro("");
    setEditId(null);
    cargaVez.current += 1;
    setGrupos([]);
    setCargaGrupos("ok");
    setModal("novo");
  };

  const abrirEditar = (p) => {
    const insumo   = p.category === "Insumo";
    const producao = p.category === "Produção";
    setIsInsumo(insumo);
    setIsProducao(producao);
    let compras = [];
    if (Array.isArray(p.unidades_compra) && p.unidades_compra.length > 0) {
      compras = p.unidades_compra.map(u => ({
        uid:     novoUid(),
        nome:    u.nome ?? "",
        unidade: u.unidade ?? "",
        fator:   u.fator != null ? String(u.fator) : "",
      }));
    }

    setForm({
      name:            p.name,
      price:           String(p.price ?? "0"),
      category:        p.category ?? "",
      unidade_estoque: p.unidade_estoque ?? p.unidade ?? "",
      compras,
      unidade_consumo: p.unidade_consumo ?? "",
      fator_consumo:   p.fator_consumo_estoque != null && Number(p.fator_consumo_estoque) !== 1 ? String(p.fator_consumo_estoque) : "",
      codigo_barras:   p.codigo_barras ?? "",
      validade_dias:    p.validade_dias != null ? String(p.validade_dias) : "",
      proxima_validade: p.proxima_validade ?? "",
    });
    setErro("");
    setEditId(p.id);
    setGrupos([]);
    setModal("editar");
    const vez = ++cargaVez.current;
    // Grupos de escolha só existem para produto comum (não insumo/produção).
    if (insumo || producao) { setCargaGrupos("ok"); return; }
    setCargaGrupos("carregando");
    const terminar = (lista) => {
      if (vez !== cargaVez.current) return;
      if (lista) setGrupos(lista);
      setCargaGrupos(lista ? "ok" : "erro");
    };
    carregarGruposDoProduto(p.id).then(
      ({ data, error }) => terminar(!error && Array.isArray(data) ? data : null),
      () => terminar(null),
    );
  };

  // O cadastro novo que ficou sem resposta do banco pode ter sido gravado (ajuste
  // da revisão da rodada 300). A lista de produtos não chega em tempo real: ela é
  // relida ao fechar a janela, ou quando a rede voltar, até uma leitura dar certo,
  // como nos subprodutos.
  const listaDesatualizadaRef = useRef(false);
  const relerSeDesatualizada = () => {
    if (!listaDesatualizadaRef.current) return;
    relerProdutos().then(({ error }) => { if (!error) listaDesatualizadaRef.current = false; });
  };
  const relerSeDesatualizadaRef = useRef(relerSeDesatualizada);
  useLayoutEffect(() => { relerSeDesatualizadaRef.current = relerSeDesatualizada; });
  useEffect(() => {
    const aoVoltarARede = () => relerSeDesatualizadaRef.current();
    window.addEventListener("online", aoVoltarARede);
    return () => window.removeEventListener("online", aoVoltarARede);
  }, []);

  const fecharModal = () => {
    setModal(null);
    setEditingCompra(null);
    setErro("");
    relerSeDesatualizada();
  };

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const addCompra = () => setForm(f => {
    const n = f.compras.length + 1;
    const nome = f.compras.filter(c => c.nome.startsWith("Fornecedor")).length > 0
      ? `Fornecedor ${n}` : "Fornecedor";
    return { ...f, compras: [...f.compras, { ...EMPTY_COMPRA, uid: novoUid(), nome }] };
  });

  const setCompra = (idx, k, v) => setForm(f => ({
    ...f,
    compras: f.compras.map((c, i) => i === idx ? { ...c, [k]: v } : c),
  }));

  const removeCompra = (idx) => setForm(f => ({
    ...f,
    compras: f.compras.filter((_, i) => i !== idx),
  }));

  // ── Validação ─────────────────────────────────────────────────
  const validar = () => {
    if (!form.name.trim())            return "Informe o nome.";
    if (!isInsumo) {
      // O preço vem do campo de dinheiro (rodada 330): número, vazio ou NaN (o
      // texto que não dá para entender); o do banco, sem mexer, vem como texto.
      const p = valorGuardado(form.price);
      if (p === null)                 return "Informe o preço.";
      if (Number.isNaN(p))            return "Confira o preço digitado: o aviso está junto do campo.";
      if (p <= 0)                     return "Preço deve ser maior que zero.";
    }
    // O acréscimo de uma opção de escolha que não dá para entender iria como
    // "sem acréscimo" (rodada 330): não deixa salvar.
    if (grupos.some((g) => (g.itens ?? []).some((it) => Number.isNaN(it.preco)))) {
      return "Confira o valor das opções de escolha: o aviso está junto do campo.";
    }
    if (!form.category.trim())        return "Informe a categoria.";
    // Rede de segurança do bloqueio acima: nem o chip nem o campo livre levam
    // um produto comum para as categorias de sistema. A porta é o botão certo.
    if (!isInsumo && !isProducao && ehCategoriaFixa(form.category)) {
      return chaveCategoria(form.category) === "insumo"
        ? 'Para cadastrar um insumo, use o botão "+ Novo Insumo".'
        : 'Para cadastrar um item de produção, use o botão "+ Item de Produção".';
    }
    if (!form.unidade_estoque.trim()) return "Selecione a unidade de estoque.";
    for (const c of form.compras) {
      if (c.unidade && !c.fator) return `Informe o fator de conversão do fornecedor "${c.nome || "sem nome"}".`;
    }
    if (form.fator_consumo !== "") {
      const f = parseFloat(String(form.fator_consumo).replace(",", "."));
      if (isNaN(f) || f <= 0) return "O fator de consumo deve ser um número maior que zero.";
    }
    return null;
  };

  // Ligar e desligar a venda de um produto sem abrir o cadastro. O produto
  // desabilitado continua na lista (é onde se religa); quem deixa de
  // oferecê-lo são as telas de venda.
  const [alternandoId, setAlternandoId] = useState(null);
  const [erroVenda, setErroVenda] = useState("");
  const alternarVenda = async (p) => {
    if (!isAdmin || alternandoId != null) return;
    const ligando = p.active === false;
    setAlternandoId(p.id);
    setErroVenda("");
    const { error } = await updateProduct(p.id, { active: ligando });
    setAlternandoId(null);
    if (error) {
      // Insumo e item de produção não se vendem (TD033): religar é voltar a usar.
      const religar = ehCategoriaFixa(p.category) ? "voltar a usar" : "voltar a vender";
      // Rodada 300: a recusa a quem perdeu o cargo não manda tentar de novo, que
      // nunca resolve (o catálogo já pediu a releitura do cadastro).
      setErroVenda(
        `Não deu para ${ligando ? religar : "desabilitar"} "${p.name}". ${fraseDaRecusa(error) ?? "Nada foi alterado. Tente de novo."}`,
      );
    }
  };

  // O produto que a cozinha avisou que acabou (rodada 231). Quem pode desfazer
  // é quem tem a permissão Cozinha, e não o admin por ser admin: o banco
  // confere a mesma coisa.
  const podeAvisarQueVoltou = Boolean(currentUser?.permissions?.cozinha);
  const [voltandoId, setVoltandoId] = useState(null);
  const avisarQueVoltou = async (p) => {
    if (voltandoId != null) return;
    // Com a janela de edição aberta o recado aparece nela.
    const mostrarErro = modal ? setErro : setErroVenda;
    setVoltandoId(p.id);
    mostrarErro("");
    const { error } = await marcarVoltou(p);
    setVoltandoId(null);
    if (error) mostrarErro(error.message);
  };

  const salvar = async () => {
    if (cargaGrupos !== "ok") return;
    const err = validar();
    if (err) { setErro(err); return; }
    setSalvando(true);
    const ue = form.unidade_estoque.trim() || "un";
    const payload = {
      // O nome vai pro banco como o usuário digitou (só sem espaço sobrando).
      // Antes era forçado em CAIXA ALTA aqui, o que gritava no PDV, na comanda
      // impressa e na nota — e contradizia o importador de cardápio, que já
      // normaliza para Título (limparCategoria em lib/importacao/pdfCardapio.js).
      name:                  form.name.trim(),
      price:                 isInsumo ? 0 : valorGuardado(form.price),
      category:              isInsumo ? "Insumo" : isProducao ? "Produção" : form.category.trim(),
      unidade_estoque:       ue,
      unidade_consumo:       form.unidade_consumo.trim() || null,
      // crítico 7 — fator real informado no cadastro; sem unidade de
      // consumo (ou campo vazio) a conversão é 1:1.
      fator_consumo_estoque: (() => {
        if (!form.unidade_consumo.trim() || form.fator_consumo === "") return 1;
        const f = parseFloat(String(form.fator_consumo).replace(",", "."));
        return !isNaN(f) && f > 0 ? f : 1;
      })(),
      unidades_compra:       form.compras
        .filter(c => c.unidade && c.fator)
        .map(c => ({ nome: c.nome.trim() || null, unidade: c.unidade, fator: parseFloat(c.fator), unidade_destino: ue })),
      ...(FEATURE_BARCODE_SCANNER ? { codigo_barras: form.codigo_barras.trim() || null } : {}),
      // C1 — validade (ambos nullable). validade_dias: shelf life; proxima_validade: data a acompanhar
      validade_dias:    form.validade_dias !== "" && !isNaN(Number(form.validade_dias)) ? Math.max(0, parseInt(form.validade_dias, 10)) : null,
      proxima_validade: form.proxima_validade || null,
    };
    let dbError = null;
    let produtoId = editId;
    if (modal === "novo") {
      const { data, error } = await addProduct({ id: crypto.randomUUID(), ...payload });
      dbError = error;
      const tipo = isInsumo ? "Insumo" : isProducao ? "Item de Produção" : "Produto";
      if (!error) {
        // A partir daqui é edição: se os grupos falharem, salvar de novo
        // atualiza este produto em vez de criar um segundo.
        produtoId = data?.id;
        setEditId(produtoId);
        setModal("editar");
      }
      if (!error) logAction(currentUser?.username, isInsumo ? "insumo:criar" : isProducao ? "producao:criar" : "produto:criar", { msg: `${tipo} cadastrado: ${payload.name}`, name: currentUser?.name, role: currentUser?.role });
    } else {
      const tipo = isInsumo ? "Insumo" : isProducao ? "Item de Produção" : "Produto";
      const { error } = await updateProduct(editId, payload);
      dbError = error;
      if (!error) logAction(currentUser?.username, isInsumo ? "insumo:editar" : isProducao ? "producao:editar" : "produto:editar", { msg: `${tipo} editado: ${payload.name}`, name: currentUser?.name, role: currentUser?.role });
    }
    // Rodada 300: nunca o texto do banco na tela (fraseDaGravacaoDoProduto).
    // Ajuste da revisão: sem resposta do banco, o produto novo pode ter sido
    // gravado. A frase manda conferir a lista, e ela é relida ao fechar a janela.
    if (dbError) {
      if (modal === "novo" && isErroDeRede(dbError)) listaDesatualizadaRef.current = true;
      setSalvando(false);
      setErro(fraseDaGravacaoDoProduto(dbError, { novo: modal === "novo" }));
      return;
    }

    if (!isInsumo && !isProducao && produtoId != null) {
      const { error: erroGrupos } = await salvarGrupos({ produtoId, grupos });
      if (erroGrupos) {
        setSalvando(false);
        // As opções gravam por fora do catálogo: a recusa por acesso pede a
        // releitura do cadastro daqui (rodada 300).
        // A primeira parte já diz que o produto foi salvo: depois dela, só o que
        // resolve, sem o "Nada foi gravado" (ajuste da revisão, A-2).
        const recusa = fraseDaRecusa(erroGrupos, { composta: true });
        if (recusa) {
          if (recusaDeAcesso(erroGrupos)) conferirMeuCadastro?.();
          setErro(`O produto foi salvo, mas as opções de escolha não. ${recusa}`);
          return;
        }
        setErro("O produto foi salvo, mas não deu para salvar as opções de escolha. Clique em salvar de novo.");
        return;
      }
    }
    setSalvando(false);
    fecharModal();
  };

  // Recusa do banco fica na janela, e o log só registra o que saiu de verdade
  // (varredura de 2026-12-16, item 5). Produto que faz parte de um combo é
  // recusado pelo banco (combo_produtos, ON DELETE RESTRICT, código 23503).
  const [erroDelete, setErroDelete] = useState("");
  useEffect(() => { setErroDelete(""); }, [deleteId]);

  const confirmarDelete = async () => {
    if (!deleteId || deletando) return;
    setDeletando(true);
    setErroDelete("");
    const p = products.find(x => x.id === deleteId);
    const { error } = (await removeProduct(deleteId)) ?? {};
    if (error) {
      setErroDelete(error.code === "23503"
        ? "Este produto faz parte de um combo. Tire ele do combo antes de excluir."
        : fraseDaRecusa(error) ?? "Não deu para excluir o produto. Nada foi apagado, tente de novo.");
      setDeletando(false);
      return;
    }
    logAction(currentUser?.username, "produto:remover", { msg: `Produto removido: ${p?.name ?? deleteId}`, name: currentUser?.name, role: currentUser?.role });
    setDeletando(false);
    setDeleteId(null);
  };

  const isAdmin = ehGerencia(currentUser);

  // Ajuste da revisão da rodada 300: quem deixa de ser da gerência e continua na
  // tela (o cargo novo vê o Cadastro de Produtos pela matriz) não fica com uma
  // janela aberta cujo Salvar o banco recusa. A do produto, a das categorias e a
  // confirmação de exclusão fecham; o aviso da sessão diz por quê.
  useEffect(() => {
    if (isAdmin) return;
    setModal(null);
    setEditingCompra(null);
    setErro("");
    setShowCatModal(false);
    setCatConfirmDelete(null);
    setDeleteId(null);
  }, [isAdmin, setShowCatModal, setCatConfirmDelete]);

  const unidadesEstoque = unidadesMedida.filter(u => u.tipo === "estoque");
  const unidadesCompra  = unidadesMedida.filter(u => u.tipo === "compra");
  const unidadesConsumo = unidadesMedida.filter(u => u.tipo === "consumo");

  const [abaAtiva, setAbaAtiva] = useState("produtos");

  const ABAS = [
    { id: "produtos",    label: "Produtos" },
    { id: "subprodutos", label: "Subprodutos" },
    { id: "combos",      label: "Combos" },
  ];

  return {
    // A releitura do cadastro para as abas de subprodutos e combos (rodada 300).
    conferirMeuCadastro,
    modal,
    setModal,
    form,
    setForm,
    editId,
    setEditId,
    salvando,
    setSalvando,
    erro,
    setErro,
    deleteId,
    setDeleteId,
    deletando,
    setDeletando,
    catFiltro,
    setCatFiltro,
    busca,
    setBusca,
    unidadesMedida,
    setUnidadesMedida,
    editingCompra,
    setEditingCompra,
    isInsumo,
    setIsInsumo,
    isProducao,
    setIsProducao,
    abaAtiva,
    setAbaAtiva,
    currentUser,
    loading,
    products,
    addProduct,
    updateProduct,
    removeProduct,
    width,
    showCatModal,
    setShowCatModal,
    catExtra,
    setCatExtra,
    catEditando,
    setCatEditando,
    catNova,
    setCatNova,
    catNovaTipo,
    setCatNovaTipo,
    opcoesTipo,
    tipoDaCategoria,
    definirTipoCategoria,
    catOpLoading,
    setCatOpLoading,
    catConfirmDelete,
    setCatConfirmDelete,
    catErro,
    setCatErro,
    catExtraCarregado,
    setCatExtraCarregado,
    sz,
    carregando,
    catCarregando,
    carregarCategorias,
    criarCategoria,
    renomearCategoria,
    excluirCategoria,
    categorias,
    categoriasProduto,
    quantosProdutos,
    produtosFiltrados,
    abrirNovo,
    abrirEditar,
    fecharModal,
    setField,
    addCompra,
    setCompra,
    removeCompra,
    validar,
    salvar,
    confirmarDelete,
    isAdmin,
    alternandoId,
    erroVenda,
    setErroVenda,
    alternarVenda,
    podeAvisarQueVoltou,
    voltandoId,
    avisarQueVoltou,
    grupos,
    setGrupos,
    cargaGrupos,
    erroDelete,
    unidadesEstoque,
    unidadesCompra,
    unidadesConsumo,
    ABAS,
  };
}
