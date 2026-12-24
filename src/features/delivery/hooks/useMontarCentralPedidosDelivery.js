import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useListaPedidosDelivery } from "./usePedidosDelivery";
import {
  detectarNovosPedidos,
  alertarPedidosNovos,
  avisosQueSeguem,
  assinarEstadoDoSom,
  liberarSom,
  lerPreferenciaDeAvisos,
  gravarPreferenciaDeAvisos,
  notificacoesSuportadas,
  permissaoNotificacao,
  pedirPermissaoNotificacao,
} from "@/features/delivery/regras/deliveryAlertas";
import { STATUS_AGENDADO, agendadosParaComecar } from "@/features/delivery/regras/agendamento";

/** De quanto em quanto tempo a central olha se chegou a hora de um agendado. */
const RELOGIO_DOS_AGENDADOS_MS = 20_000;

/** Um mesmo vazio, para a lista vazia não parecer novidade a cada volta. */
const NENHUM = [];

/** O que o aviso na tela guarda de cada pedido novo. */
function resumoDoAviso(p) {
  return {
    id: p.id,
    numero: p.numero,
    cliente_nome: p.cliente_nome,
    total: p.total,
    status: p.status ?? "recebido",
    tipo_entrega: p.tipo_entrega,
  };
}

/**
 * Monta a central de pedidos do delivery (o valor de CentralPedidosDelivery).
 * Quem chama é o ProvedorPedidosDelivery, no nível do app, para tudo isto
 * valer em qualquer tela do estabelecimento:
 *
 *  • a lista ao vivo (useListaPedidosDelivery), uma só para o app inteiro;
 *  • a detecção de pedido novo: a primeira carga só registra o que já
 *    existia, as seguintes avisam o que chegou;
 *  • o aviso: som e notificação do sistema (se ligados neste aparelho) e o
 *    aviso clicável por cima da tela, que some sozinho quando alguém mexe no
 *    pedido ou quando o quadro de pedidos está na frente;
 *  • a hora de começar o pedido agendado (rodada 300): o mesmo som e o mesmo
 *    aviso, uma vez por pedido em cada vez que o app abre. Não há tarefa no
 *    servidor: quem olha o relógio é o app aberto. O aviso na tela fica até
 *    alguém começar, cancelar ou fechar, e por isso o atrasado de ontem aparece
 *    de novo quando o app abre;
 *  • o som: estado (liberado ou bloqueado pelo navegador) e o botão de
 *    ativar, para o balcão nunca ficar mudo sem saber.
 *
 * @param {{ ativo: boolean, aoAbrirPedido?: (pedido: object) => void }} p
 */
export function useMontarCentralPedidosDelivery({ ativo, aoAbrirPedido }) {
  const lista = useListaPedidosDelivery({ ativo });

  // Preferência deste aparelho (vale depois de recarregar). Ligada de fábrica.
  const [avisosLigados, setAvisosLigados] = useState(lerPreferenciaDeAvisos);
  const avisosRef = useRef(avisosLigados);
  avisosRef.current = avisosLigados;

  const [som, setSom] = useState("indisponivel");
  useEffect(() => (ativo && avisosLigados ? assinarEstadoDoSom(setSom) : undefined), [ativo, avisosLigados]);

  const [avisados, setAvisados] = useState([]);
  const [foco, setFoco] = useState(null);

  // Quadros de pedidos na tela agora (aba Pedidos, módulo do celular).
  const [paineisAbertos, setPaineisAbertos] = useState(0);
  const paineisRef = useRef(0);
  paineisRef.current = paineisAbertos;
  const registrarPainelAberto = useCallback(() => {
    setPaineisAbertos((n) => n + 1);
    // Quem abriu o quadro já está vendo os pedidos: o aviso por cima sai.
    setAvisados([]);
    return () => setPaineisAbertos((n) => Math.max(0, n - 1));
  }, []);

  const aoAbrirRef = useRef(aoAbrirPedido);
  aoAbrirRef.current = aoAbrirPedido;
  const abrirPedido = useCallback((pedido) => {
    setAvisados([]);
    if (pedido?.id != null) {
      setFoco({ id: pedido.id, status: pedido.status ?? "recebido", em: Date.now() });
    }
    // Com um quadro de pedidos já na tela (clique na notificação do sistema
    // com a aba Pedidos ou o módulo do celular abertos), o foco basta: sair
    // dali para outra tela seria tirar a pessoa de onde o pedido está.
    if (paineisRef.current === 0) aoAbrirRef.current?.(pedido);
  }, []);

  // Os agendados cuja hora chegou, e os que alguém tirou da frente no X.
  const [paraComecar, setParaComecar] = useState(NENHUM);
  const [dispensados, setDispensados] = useState(NENHUM);
  const paraComecarRef = useRef(NENHUM);
  paraComecarRef.current = paraComecar;

  const dispensarAviso = useCallback(() => {
    setAvisados([]);
    setDispensados(paraComecarRef.current.map((p) => p.id));
  }, []);

  // Detecção. `null` = ainda não registrou a primeira carga que deu certo:
  // semear com uma carga que FALHOU (lista vazia) faria a próxima carga boa
  // tocar por todos os pedidos do dia.
  const idsVistosRef = useRef(null);
  useEffect(() => {
    if (!ativo) idsVistosRef.current = null;
  }, [ativo]);

  const { pedidos, carregando, erro } = lista;
  useEffect(() => {
    if (!ativo || carregando) return;
    if (idsVistosRef.current === null) {
      if (erro) return;
      idsVistosRef.current = new Set(pedidos.map((p) => String(p.id)));
      return;
    }
    const novos = detectarNovosPedidos(idsVistosRef.current, pedidos);
    for (const p of pedidos) idsVistosRef.current.add(String(p.id));

    if (novos.length > 0 && avisosRef.current) {
      alertarPedidosNovos(novos, { som: true, notificar: true, aoClicar: abrirPedido });
    }
    setAvisados((prev) => {
      const seguem = avisosQueSeguem(prev, pedidos);
      if (novos.length === 0 || paineisRef.current > 0) {
        return seguem.length === prev.length && seguem.every((a, i) => a === prev[i]) ? prev : seguem;
      }
      return [...novos.map(resumoDoAviso), ...seguem];
    });
  }, [ativo, pedidos, carregando, erro, abrirPedido]);

  // A hora do agendado. Olha agora, a cada mudança da lista, e no relógio enquanto
  // houver algum esperando.
  const chamadosRef = useRef(new Set());
  useEffect(() => {
    if (!ativo) {
      chamadosRef.current = new Set();
      setParaComecar(NENHUM);
      setDispensados(NENHUM);
      return undefined;
    }
    if (carregando) return undefined;
    const conferir = () => {
      const prontos = agendadosParaComecar(pedidos);
      const chegaram = prontos.filter((p) => !chamadosRef.current.has(p.id));
      for (const p of chegaram) chamadosRef.current.add(p.id);
      if (chegaram.length > 0 && avisosRef.current) {
        alertarPedidosNovos(chegaram, { som: true, notificar: true, aoClicar: abrirPedido });
      }
      setParaComecar((antes) => (antes.length === prontos.length && prontos.every((p, i) => p === antes[i]) ? antes : prontos));
    };
    conferir();
    if (!pedidos.some((p) => p?.status === STATUS_AGENDADO)) return undefined;
    const relogio = setInterval(conferir, RELOGIO_DOS_AGENDADOS_MS);
    return () => clearInterval(relogio);
  }, [ativo, pedidos, carregando, abrirPedido]);

  // O aviso da tela: os que chegaram, e os agendados que ninguém começou. Estes
  // não somem só de passar pelo quadro.
  const naTela = useMemo(
    () => [...avisados, ...paraComecar.filter((p) => !dispensados.includes(p.id))],
    [avisados, paraComecar, dispensados],
  );

  const ativarSom = useCallback(async () => {
    // Clique de verdade: é a hora de pedir também a notificação do sistema.
    const estado = await liberarSom();
    if (notificacoesSuportadas() && permissaoNotificacao() === "default") {
      await pedirPermissaoNotificacao();
    }
    return estado;
  }, []);

  /**
   * Liga ou desliga os avisos deste aparelho. Ao ligar (é um clique), libera
   * o som e pede a notificação do sistema. Devolve o que aconteceu, para a
   * tela dizer com palavras: 'desligados', 'ligados' ou 'ligados_sem_notificacao'.
   */
  const alternarAvisos = useCallback(async () => {
    if (avisosRef.current) {
      setAvisosLigados(false);
      gravarPreferenciaDeAvisos(false);
      return "desligados";
    }
    setAvisosLigados(true);
    gravarPreferenciaDeAvisos(true);
    await ativarSom();
    return notificacoesSuportadas() && permissaoNotificacao() === "denied"
      ? "ligados_sem_notificacao"
      : "ligados";
  }, [ativarSom]);

  return useMemo(
    () => ({
      lista,
      avisosLigados,
      alternarAvisos,
      som,
      ativarSom,
      avisados: naTela,
      dispensarAviso,
      abrirPedido,
      foco,
      painelAberto: paineisAbertos > 0,
      registrarPainelAberto,
    }),
    [lista, avisosLigados, alternarAvisos, som, ativarSom, naTela, dispensarAviso, abrirPedido, foco, paineisAbertos, registrarPainelAberto],
  );
}
