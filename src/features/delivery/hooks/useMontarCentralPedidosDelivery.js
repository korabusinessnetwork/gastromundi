import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useListaPedidosDelivery } from "./usePedidosDelivery";
import { useHoraDosAgendados } from "./useHoraDosAgendados";
import { useSomDosPedidos } from "./useSomDosPedidos";
import {
  detectarNovosPedidos,
  alertarPedidosNovos,
  avisosQueSeguem,
  lerPreferenciaDeAvisos,
  gravarPreferenciaDeAvisos,
  notificacoesSuportadas,
  permissaoNotificacao,
} from "@/features/delivery/regras/deliveryAlertas";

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
 *  • a hora de começar o pedido agendado (useHoraDosAgendados): o mesmo som e o
 *    mesmo aviso. Na tela ele fica até alguém começar ou cancelar; o X o encolhe
 *    para a faixa no alto (FaixaDosAgendados), que o traz de volta com um toque e
 *    fica até o pedido começar ou ser cancelado. Antes, o X tirava o agendado da
 *    frente até recarregar a página (reteste 3 da rodada 298). Com a tela do
 *    Delivery na frente a faixa sai, a tela inteira e não por aba;
 *  • o som: estado (liberado ou bloqueado pelo navegador) e o botão de
 *    ativar, para o balcão nunca ficar mudo sem saber.
 *
 * @param {{ ativo: boolean, aoAbrirPedido?: (pedido: object) => void, naTelaDoDelivery?: boolean }} p
 *   `naTelaDoDelivery`: o computador está na tela do Delivery, em qualquer aba (quem
 *   sabe é o provedor, pela rota)
 */
export function useMontarCentralPedidosDelivery({ ativo, aoAbrirPedido, naTelaDoDelivery = false }) {
  const lista = useListaPedidosDelivery({ ativo });

  // Preferência deste aparelho (vale depois de recarregar). Ligada de fábrica.
  const [avisosLigados, setAvisosLigados] = useState(lerPreferenciaDeAvisos);
  const avisosRef = useRef(avisosLigados);
  avisosRef.current = avisosLigados;

  const { som, ativarSom } = useSomDosPedidos({ ativo: ativo && avisosLigados });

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

  const { novos: paraComecar, naFaixa, dispensar, reabrir: reabrirAgendados } = useHoraDosAgendados({ ativo, pedidos, carregando, avisosLigados, aoClicar: abrirPedido });
  const dispensarAviso = useCallback(() => {
    setAvisados([]);
    dispensar();
  }, [dispensar]);

  // O aviso da tela: os que chegaram, e os agendados que ninguém começou. Estes
  // não somem só de passar pelo quadro.
  const naTela = useMemo(() => [...avisados, ...paraComecar], [avisados, paraComecar]);
  // A faixa dos agendados tirados da frente. Com a tela do Delivery na frente ela
  // sai: o pedido está ali, no grupo Agendados (no computador, a um toque, na aba
  // Pedidos). Sai a tela inteira, e não por aba: no computador, a rota do Delivery
  // em qualquer aba; no celular, o módulo Delivery, que registra o quadro do começo
  // ao fim, qualquer que seja a etapa escolhida (DeliveryModulo). Por aba, a faixa
  // entrava no Cardápio e saía em Pedidos, e a casca inteira descia e subia 44px
  // debaixo do mouse a cada troca (ajuste da revisão do aviso do agendado, rodada
  // 298). Ao sair da tela sem começar, ela volta, e aí é a tela toda que troca.
  const agendadosNaFaixa = naTelaDoDelivery || paineisAbertos > 0 ? 0 : naFaixa;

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
      agendadosNaFaixa,
      reabrirAgendados,
      abrirPedido,
      foco,
      painelAberto: paineisAbertos > 0,
      registrarPainelAberto,
    }),
    [lista, avisosLigados, alternarAvisos, som, ativarSom, naTela, dispensarAviso, agendadosNaFaixa, reabrirAgendados, abrirPedido, foco, paineisAbertos, registrarPainelAberto],
  );
}
