import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSessao, useCaixa, useComandas, useCatalogo, useConfig } from "@/context/AppContext";
import { buscarResumoVendas, lerMetaMensal, salvarMetaMensal, lerCmvMaximo, salvarCmvMaximo, buscarFichasTecnicas } from "@/features/dashboard/dados/dashboard";
import { lerFichaCertificado } from "@/features/fiscal/dados/certificadoFiscal";
import {
  janelasDoPeriodo, janelaDoMes, diasAnterioresDoMesmoDia, serieDeHoras, mediaDasSeries,
  comandasMaisAntigas, resumoComandasAbertas, cancelamentosDoDia, estoqueEmAlerta,
  cmvAcimaDoEsperado, CMV_MAXIMO_PADRAO,
} from "@/features/dashboard/regras/painel";
import { inicioSessao, vendasDaSessao } from "@/features/caixa/regras/sessao";
import { movimentosDaSessao, dinheiroDisponivel } from "@/features/caixa/regras/caixaMovimentos";
import { totalPorMetodo } from "@/utils/pagamentos";
import { ehGerencia } from "@/constants/roles";

const ATUALIZA_MS = 60 * 1000;

// Estado do Dashboard: os números de venda (do banco, refeitos a cada minuto e
// a cada venda nova) e o que está acontecendo agora (comandas, caixa,
// estoque, cancelamentos), lido do que o sistema já tem aberto.
export function useDashboard() {
  const { currentUser } = useSessao();
  const { sales, caixaAberto, sessaoAbertaEm, fundoAtual, movimentosCaixa } = useCaixa();
  const { pending } = useComandas();
  const { products, estoque, estoqueMinimos } = useCatalogo();
  const { metodosCustom } = useConfig();
  // O custo dos pratos é só da gerência (rodada 346), e o banco não o mostra a mais
  // ninguém. O Caixa com Relatórios também abre o Painel: para ele, nem se pede.
  const gerencia = ehGerencia(currentUser);

  const [periodo, setPeriodo] = useState("hoje");
  const [vendas, setVendas] = useState(null);
  const [erro, setErro] = useState("");
  const [atualizadoEm, setAtualizadoEm] = useState(null);
  const [meta, setMeta] = useState(null);
  const [certificado, setCertificado] = useState(null);
  const [fichas, setFichas] = useState([]);
  const [custoNaoConferido, setCustoNaoConferido] = useState(false);
  const [cmvMaximo, setCmvMaximo] = useState(CMV_MAXIMO_PADRAO);
  const pedido = useRef(0);

  const carregar = useCallback(async (tipo) => {
    const numero = ++pedido.current;
    const agora = new Date();
    const janelas = janelasDoPeriodo(tipo, agora);
    const mes = janelaDoMes(agora);
    const porDia = tipo === "hoje" || tipo === "ontem";
    const anteriores = porDia ? diasAnterioresDoMesmoDia(janelas.atual.inicio, 4) : [];
    const [atual, comparacao, doMes, ...historico] = await Promise.all([
      buscarResumoVendas({ ...janelas.atual, limiteProdutos: 5 }),
      buscarResumoVendas({ ...janelas.comparacao, limiteProdutos: 1 }),
      buscarResumoVendas({ ...mes, limiteProdutos: 1 }),
      ...anteriores.map((j) => buscarResumoVendas({ ...j, limiteProdutos: 1 })),
    ]);
    if (numero !== pedido.current) return; // trocou de período no meio
    const falhou = [atual, comparacao, doMes].find((r) => r?.error);
    if (falhou) {
      setErro("Não deu para carregar os números agora. Tentando de novo em um minuto.");
      return;
    }
    setErro("");
    setVendas({
      tipo,
      rotuloComparacao: janelas.rotuloComparacao,
      atual: atual.data,
      comparacao: comparacao.data,
      mes: doMes.data,
      mediaHoras: porDia ? mediaDasSeries(historico.filter((r) => !r?.error).map((r) => serieDeHoras(r.data?.por_hora))) : null,
    });
    setAtualizadoEm(new Date());
  }, []);

  useEffect(() => { carregar(periodo); }, [periodo, carregar]);
  useEffect(() => {
    const t = setInterval(() => carregar(periodo), ATUALIZA_MS);
    return () => clearInterval(t);
  }, [periodo, carregar]);
  // Venda nova chega em tempo real: refaz os números logo em seguida.
  const quantasVendas = sales?.length ?? 0;
  const primeiraCarga = useRef(true);
  useEffect(() => {
    if (primeiraCarga.current) { primeiraCarga.current = false; return undefined; }
    const t = setTimeout(() => carregar(periodo), 1500);
    return () => clearTimeout(t);
  }, [quantasVendas]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    lerMetaMensal().then(({ data }) => setMeta(data ?? null));
    lerFichaCertificado().then(({ data }) => setCertificado(data ?? null)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!gerencia) return;
    recarregarFichas();
    lerCmvMaximo().then(({ data }) => { if (data) setCmvMaximo(data); }).catch(() => {});
  }, [gerencia]);

  // Fichas que não carregam: o alerta de custo acima do esperado sumia como se
  // estivesse tudo certo (achado na rodada 185). Vira um aviso que tenta de novo.
  async function recarregarFichas() {
    try {
      const { data, error } = await buscarFichasTecnicas();
      setCustoNaoConferido(!!error);
      if (!error) setFichas(Array.isArray(data) ? data : []);
    } catch {
      setCustoNaoConferido(true);
    }
  }

  const definirMeta = async (valor) => {
    const anterior = meta;
    setMeta(valor);
    const { error } = await salvarMetaMensal(valor);
    if (error) { setMeta(anterior); return { ok: false, erro: "Não deu para salvar a meta. Tente de novo." }; }
    return { ok: true };
  };

  const definirCmvMaximo = async (valor) => {
    const anterior = cmvMaximo;
    setCmvMaximo(valor);
    const { error } = await salvarCmvMaximo(valor);
    if (error) { setCmvMaximo(anterior); return { ok: false, erro: "Não deu para salvar o limite. Tente de novo." }; }
    return { ok: true };
  };

  const cmv = useMemo(() => (gerencia ? cmvAcimaDoEsperado(products, fichas, cmvMaximo) : null), [gerencia, products, fichas, cmvMaximo]);

  const rotulosMetodo = useMemo(
    () => Object.fromEntries((metodosCustom ?? []).map((m) => [m.id, m.label])),
    [metodosCustom],
  );

  const aoVivo = useMemo(() => {
    const inicio = inicioSessao(sessaoAbertaEm);
    const vendasDinheiro = vendasDaSessao(sales, sessaoAbertaEm)
      .reduce((soma, v) => soma + (totalPorMetodo(v).dinheiro ?? 0), 0);
    return {
      abertas: resumoComandasAbertas(pending),
      antigas: comandasMaisAntigas(pending, Date.now(), 4),
      cancelamentos: cancelamentosDoDia(sales, pending),
      estoqueBaixo: estoqueEmAlerta(products, estoque, estoqueMinimos),
      caixa: {
        aberto: Boolean(caixaAberto),
        abertoEm: sessaoAbertaEm ?? null,
        dinheiro: dinheiroDisponivel({ fundo: fundoAtual, vendasDinheiro, movimentos: movimentosDaSessao(movimentosCaixa, inicio) }),
      },
    };
  }, [pending, sales, products, estoque, estoqueMinimos, caixaAberto, sessaoAbertaEm, fundoAtual, movimentosCaixa]);

  return {
    periodo, setPeriodo, vendas, erro, atualizadoEm, meta, definirMeta, certificado,
    rotulosMetodo, aoVivo, podeDefinirMeta: currentUser?.role === "admin", veHistorico: gerencia,
    cmv, definirCmvMaximo, custoNaoConferido: gerencia && custoNaoConferido, recarregarFichas,
  };
}
