/**
 * PdvModulo — tela "PDV rápido" do hub Mais no /palm (mobile).
 *
 * Venda de balcão em 2 passos: (1) escolher os itens, (2) cobrar.
 * É o mesmo caixa do desktop, só que na mão: NÃO existe regra de venda
 * própria aqui. Tudo que envolve dinheiro é reuso do que já roda em
 * produção no PDV do computador:
 *   - persistência da venda ...... `useFinalizarPagamento()` (PDVView)
 *   - arredondamento ............. `round2` (@/lib/vendas)
 *   - meios de pagamento ......... `meiosPagamento` + `metodosCustom` do tenant
 *   - rótulo do método ........... `rotuloMetodo` (@/utils/pagamentos)
 *   - guarda de TEF offline ...... `metodoUsaTef` (@/lib/tef)
 *   - comprovante ................ `montarComprovantePagamento` + `imprimirDocumento`
 *
 * A venda de balcão não tem comanda. Para reusar a regra real sem
 * duplicá-la, montamos uma "comanda sintética" (`Balcão`) e chamamos o
 * hook com `semComanda: true` — nesse modo ele pula a remoção em
 * `pending`, que no balcão não existe (nem o alarme de cobrança dupla,
 * que ali seria falso).
 *
 * Decisão 018: nenhum estilo mora no JSX (ver PdvModulo.css).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LuWallet
} from "react-icons/lu";
import { useSessao, useOffline, useConfig, useCatalogo, useCaixa } from "@/context/AppContext";
import { useFinalizarPagamento } from "./useFinalizarPagamento";
import { round2 } from "@/features/caixa/regras/vendas";
import { rotuloMetodo, daForma } from "@/utils/pagamentos";
import {
  buscarConfigImpressao, montarComprovantePagamento
} from "@/features/impressao/dados/impressao";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
import { ICONES_METODO, COMANDA_BALCAO, precoDoItem } from "@/pages/mobile/modulos/pdv/apoio";
import { METODOS_PADRAO, metodoBloqueadoSemRede, linhaDePagamento, faltaEmDinheiro } from "@/features/pdv/regras/pagamento";
import { nomeBateComBusca } from "@/lib/busca";
import { montarItemProdutoEscolhas, mesmoItemDeVenda } from "@/features/cardapio/regras/combos";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { porQueSaiuDaVenda } from "@/features/cardapio/regras/acabou";
import { useOpcoesDoCelular } from "@/pages/mobile/hooks/useOpcoesDoCelular";

// Estado e ações da venda de balcão no celular: catálogo, carrinho, meios de pagamento,
// troco e os três passos (itens, cobrar, concluído).
export function usePdvCelular({ onVoltar }) {
  const { currentUser, tenant, addonHabilitado } = useSessao();
  const { redeOnline } = useOffline();
  const { meiosPagamento, metodosCustom, metodosTef } = useConfig();
  const { products } = useCatalogo();
  const { caixaAberto } = useCaixa();
  const { finalizarPagamento } = useFinalizarPagamento();
  // Grupos de escolha: a mesma carga da aba Pedido do garçom, com a cópia
  // guardada no aparelho para quando ela falha (rodada 195).
  const { gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes } = useOpcoesDoCelular({ redeOnline });

  const [passo, setPasso] = useState("itens"); // itens | cobrar | concluido
  const [busca, setBusca] = useState("");
  const [catAtiva, setCatAtiva] = useState("Todos");
  const [carrinho, setCarrinho] = useState([]);
  const [metodo, setMetodo] = useState(null);
  const [recebido, setRecebido] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [impressao, setImpressao] = useState(null); // null | imprimindo | erro | sucesso
  const [resumoVenda, setResumoVenda] = useState(null);
  const [seletorEscolhas, setSeletorEscolhas] = useState(null); // null | { produto, grupos }

  const timerImpressao = useRef(null);
  useEffect(() => () => clearTimeout(timerImpressao.current), []);

  // ── Catálogo ────────────────────────────────────────────────────
  // Só o que está à venda, pela mesma regra da aba Pedido do garçom e do PDV
  // do computador (rodada 203, TD033): o catálogo traz também o desligado (o
  // cadastro precisa dele para religar), o insumo e o item de produção.
  const listaProdutos = useMemo(
    () => (products ?? []).filter(produtoVendavel),
    [products],
  );

  const categorias = useMemo(
    () => ["Todos", ...new Set(listaProdutos.map((p) => p.category).filter(Boolean))],
    [listaProdutos]
  );

  const produtosFiltrados = useMemo(() => {
    const daCategoria =
      catAtiva === "Todos"
        ? listaProdutos
        : listaProdutos.filter((p) => p.category === catAtiva);
    // Mesma regra de busca do resto do sistema: sem diferença de acento.
    return busca.trim()
      ? daCategoria.filter((p) => nomeBateComBusca(p.name, busca))
      : daCategoria;
  }, [listaProdutos, catAtiva, busca]);

  const qtdPorId = useMemo(
    () =>
      carrinho.reduce((acc, i) => {
        acc[i.id] = (acc[i.id] ?? 0) + i.qty;
        return acc;
      }, {}),
    [carrinho]
  );

  // ── Carrinho (mesmo formato do Palm do garçom) ──────────────────
  const total = round2(carrinho.reduce((s, i) => s + precoDoItem(i), 0));
  const qtdTotal = carrinho.reduce((s, i) => s + i.qty, 0);

  // Mesma identidade de item do PDV do computador: o mesmo produto com
  // escolhas diferentes é outra linha. Juntar só pelo id somava a Fanta na
  // linha da Coca, e a venda saía cobrando a Fanta pelo preço da Coca.
  const porNoCarrinho = (item) => {
    setCarrinho((prev) => {
      const idx = prev.findIndex((i) => mesmoItemDeVenda(i, item));
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, qty: it.qty + 1 } : it));
      }
      return [...prev, { ...item, qty: 1, _key: Date.now() + Math.random() }];
    });
  };

  const temEscolhas = (produto) => (gruposPorProduto[produto?.id]?.length ?? 0) > 0;

  // Rodada 199 (TD031): o produto que no caixa pede sabor, ponto ou tamanho
  // entrava aqui com um toque, sem a escolha e pelo preço base. Sem a carga
  // dos grupos não dá para saber quais produtos pedem escolha, então enquanto
  // ela não chega (ou se falhou sem cópia guardada no aparelho) nenhum
  // produto entra: a tela avisa e trava. Com a cópia ("copia"), vale ela.
  const adicionar = (produto) => {
    if (!produtoVendavel(produto)) return;
    if (cargaOpcoes !== "ok" && cargaOpcoes !== "copia") return;
    const grupos = gruposPorProduto[produto.id] ?? [];
    if (grupos.length > 0) {
      setSeletorEscolhas({ produto, grupos });
      return;
    }
    porNoCarrinho(produto);
  };

  // O item sai da mesma função do computador: preço base mais as escolhas,
  // com as escolhas guardadas no item para o comprovante e a baixa de estoque.
  // A folha guarda o produto de quando abriu, e a cozinha pode ter avisado que
  // ele acabou com ela aberta (rodada 231): vale o catálogo de agora. Recusado,
  // devolve a frase, que a folha mostra junto do botão.
  const confirmarEscolhas = (escolhas) => {
    if (!seletorEscolhas) return "";
    const { produto } = seletorEscolhas;
    const atual = (products ?? []).find((p) => p.id === produto.id);
    if (!produtoVendavel(atual)) return porQueSaiuDaVenda(atual ?? produto);
    const item = montarItemProdutoEscolhas(produto, escolhas);
    if (item) porNoCarrinho(item);
    setSeletorEscolhas(null);
    return "";
  };
  const fecharSeletorEscolhas = () => setSeletorEscolhas(null);

  const mudarQtd = (index, qty) => {
    if (qty <= 0) {
      setCarrinho((prev) => prev.filter((_, i) => i !== index));
    } else {
      setCarrinho((prev) => prev.map((it, i) => (i === index ? { ...it, qty } : it)));
    }
  };

  // ── Meios de pagamento do estabelecimento ───────────────────────
  const metodos = useMemo(() => {
    const rotulosCustom = Object.fromEntries((metodosCustom ?? []).filter((m) => m?.id && m?.label).map((m) => [m.id, m.label]));
    const ativos = meiosPagamento?.length ? meiosPagamento : METODOS_PADRAO;
    return ativos.filter(Boolean).map((id) => ({
      id,
      label: rotuloMetodo(id, rotulosCustom),
      Icone: daForma(ICONES_METODO, id) ?? LuWallet,
    }));
  }, [meiosPagamento, metodosCustom]);

  // TEF é só online (mesma regra do checkout do desktop): sem internet, a
  // maquininha não responde — o botão já nasce bloqueado em vez de deixar
  // o operador tentar e falhar depois de cobrar.
  const bloqueadoOffline = (id) =>
    metodoBloqueadoSemRede(id, { redeOnline, tefLigado: addonHabilitado?.("tef"), metodosTef });

  // Fiado exige cliente identificado (F010) e o PDV rápido não tem seleção
  // de cliente — em vez de gravar fiado sem dono, bloqueia e diz o caminho.
  const ehFiado = (id) => id === "fiado";

  const metodoIndisponivel = (id) => bloqueadoOffline(id) || ehFiado(id);

  // ── Troco ───────────────────────────────────────────────────────
  const ehDinheiro = metodo === "dinheiro";
  const recebidoNum = round2(Number(String(recebido).replace(",", ".")) || 0);
  // Rodada 1.3 da revisão (R-12): a mesma regra do computador. Recebido em
  // branco no dinheiro vale o valor exato; o troco sai da mesma conta.
  const linhaAtual = linhaDePagamento({ metodo, valor: total, recebido });
  const troco = ehDinheiro ? linhaAtual.troco : 0;
  const falta = faltaEmDinheiro({ metodo, valor: total, recebido });

  const podeConfirmar =
    Boolean(caixaAberto) &&
    carrinho.length > 0 &&
    Boolean(metodo) &&
    !metodoIndisponivel(metodo) &&
    falta === 0 &&
    !salvando;

  const pagamentosAtuais = () => [linhaDePagamento({ metodo, valor: total, recebido })];

  const vendaParaImpressao = () => ({
    comanda: COMANDA_BALCAO,
    items: carrinho.map(({ _key, ...resto }) => resto),
    valorTaxa: 0,
    ajuste: null,
    valorAjuste: 0,
    total,
    pagamentos: pagamentosAtuais(),
  });

  // ── Ações ───────────────────────────────────────────────────────
  const irParaCobrar = () => {
    setErro("");
    setPasso("cobrar");
  };

  const voltarParaItens = () => {
    setErro("");
    setPasso("itens");
  };

  const novaVenda = () => {
    setCarrinho([]);
    setMetodo(null);
    setRecebido("");
    setErro("");
    setImpressao(null);
    setResumoVenda(null);
    setBusca("");
    setPasso("itens");
  };

  const confirmar = async () => {
    if (!podeConfirmar) return;
    setSalvando(true);
    setErro("");

    const balcao = {
      id: crypto.randomUUID(),
      comanda: COMANDA_BALCAO,
      mesa: null,
      items: [],
      garcom: null,
      created_by: currentUser?.username ?? null,
    };
    const pagamentos = pagamentosAtuais();
    const fechado = {
      total,
      qtdTotal,
      metodo,
      metodoLabel: metodos.find((m) => m.id === metodo)?.label ?? rotuloMetodo(metodo),
      troco,
      // Congela os dados do comprovante no momento da venda: reimprimir
      // depois nunca pega um carrinho que já mudou.
      venda: vendaParaImpressao(),
    };

    try {
      await finalizarPagamento(balcao, carrinho, {
        pagamentos,
        total,
        taxaServico: false,
        valorTaxa: 0,
        ajuste: null,
        valorAjuste: 0,
        clienteId: null,
        cliente: null,
        // Sem seleção de cliente no balcão: NFC-e (quando o add-on está
        // ativo) sai anônima, de forma explícita em vez de por acidente.
        dest: null,
      }, { semComanda: true });
      setResumoVenda(fechado);
      setPasso("concluido");
    } catch (err) {
      setErro(
        err?.message ||
          "Não foi possível registrar a venda. Confira e tente de novo."
      );
    } finally {
      setSalvando(false);
    }
  };

  const imprimir = async (venda) => {
    if (impressao === "imprimindo") return;
    clearTimeout(timerImpressao.current);
    setImpressao("imprimindo");
    try {
      // buscarConfigImpressao nunca lança: sem config no servidor cai no
      // cache local e depois no padrão, então o botão sempre tem resposta.
      const { data: configImpressao } = await buscarConfigImpressao();
      const dados = montarComprovantePagamento({ venda, tenant, configImpressao });
      const { error } = await imprimirDocumento(dados, configImpressao?.perfilImpressora);
      if (error) {
        setImpressao("erro");
        return;
      }
      setImpressao("sucesso");
      timerImpressao.current = setTimeout(() => setImpressao(null), 2500);
    } catch {
      setImpressao("erro");
    }
  };

  const rotuloImpressao =
    impressao === "imprimindo"
      ? "Imprimindo…"
      : impressao === "erro"
      ? "Não imprimiu, tentar de novo"
      : impressao === "sucesso"
      ? "Comprovante enviado"
      : "Imprimir comprovante";

  return {
    passo, setPasso, busca, setBusca, catAtiva, setCatAtiva, carrinho, setCarrinho, metodo,
    setMetodo, recebido, setRecebido, salvando, setSalvando, erro, setErro, impressao,
    setImpressao, resumoVenda, setResumoVenda, currentUser, tenant, addonHabilitado, redeOnline,
    meiosPagamento, metodosCustom, metodosTef, products, caixaAberto, finalizarPagamento,
    timerImpressao, listaProdutos, categorias, produtosFiltrados, qtdPorId, total, qtdTotal,
    adicionar, mudarQtd, metodos, bloqueadoOffline, ehFiado, metodoIndisponivel, ehDinheiro,
    recebidoNum, troco, falta, podeConfirmar, pagamentosAtuais, vendaParaImpressao, irParaCobrar,
    voltarParaItens, novaVenda, confirmar, imprimir, rotuloImpressao, onVoltar,
    cargaOpcoes, tentarCarregarOpcoes, temEscolhas, seletorEscolhas, confirmarEscolhas,
    fecharSeletorEscolhas,
  };
}
