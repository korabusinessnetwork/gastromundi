import { useEffect, useMemo, useRef, useState } from "react";
import { useSessao, useOffline, useComandas } from "@/context/AppContext";
import { sessaoMudou } from "@/context/sessaoMudou";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { isErroDeRede } from "@/lib/offline/rede";
import { reportarFalha } from "@/lib/observabilidade";
import {
  listarPedidosDeConta, lerUltimoDesfecho, semTabelaDeContas, pedirContaNoBanco, encerrarPedidoDeConta, assinarPedidosDeConta,
} from "@/features/contaPedida/dados/contaPedida";
import {
  pedidosDaLista, aplicarPedido, contasDasComandas, comandasQuePediram, ultimoDesfecho, recusaDaConta, falhaSemExplicacao,
  PEDIR_SEM_INTERNET,
} from "@/features/contaPedida/regras/contaPedida";

const NOVA_TENTATIVA_MS = 30_000;
// O canal ao vivo entra em até 10 s, ou cai, e aí `aoVoltarParaOApp` relê.
// Passado isso, a segunda leitura pega o que foi pedido entre a primeira e a
// entrada no canal.
const CONFERIR_DEPOIS_DO_CANAL_MS = 12_000;

/**
 * As mesas que pediram a conta (rodada 252). Quem usa são as duas telas que têm
 * a lista de comandas: a Frente de Caixa e o celular do garçom. Mora na tela, e
 * não num provedor, para morrer com ela na saída.
 *
 * O canal ao vivo só abre depois da primeira leitura boa, então o app publicado
 * antes da migration não abre um canal que o banco recusaria.
 *
 * `aoChegar(comandas, contas)` é chamada uma vez para cada pedido que chega com a tela
 * aberta: nunca para os que já estavam lá, nem para o que saiu deste aparelho.
 *
 * `comandaDaFolha` é a comanda aberta na folha do celular: só dela a tela lê como
 * terminou o último pedido (`desfechoDe`). Quem não passa não faz essa leitura.
 *
 * @param {{ aoChegar?: (comandas: object[], contas: Record<string, object>) => void, comandaDaFolha?: string|null }} [p]
 * @returns {{ contas: Record<string, object>, jaPediu: (comandaId: string) => boolean, desfechoDe: (comandaId: string) => object|null, disponivel: boolean, semInternet: boolean, pedirConta: Function, cancelarConta: Function, entregarConta: Function, desfazerEntrega: Function }}
 */
export function useContasPedidas({ aoChegar, comandaDaFolha = null } = {}) {
  const { currentUser } = useSessao();
  const { redeOnline, aindaComQuemPediu } = useOffline();
  const { pending } = useComandas();
  const [pedidos, setPedidos] = useState({});
  const [disponivel, setDisponivel] = useState(false);
  const [leituraSemRede, setLeituraSemRede] = useState(false);
  // O banco respondeu que não tem a tabela: a internet que cair depois não pode
  // fazer a tela falar de um recurso que ele ainda não tem.
  const [semTabela, setSemTabela] = useState(false);
  // Conta o que chegou por fora da leitura: ela pode ter saído do banco antes.
  const mudancas = useRef(0);
  const lerDeNovo = useRef(() => {});
  // Os pedidos que não são novidade. null: a primeira leitura ainda não veio.
  const conhecidos = useRef(null);
  const quem = currentUser?.id ?? currentUser?.username ?? null;

  useEffect(() => {
    if (quem === null || redeOnline === false) return undefined;
    let ativo = true;
    let novaTentativa = null;
    const ler = async () => {
      clearTimeout(novaTentativa);
      const antes = mudancas.current;
      let resposta;
      try {
        resposta = await listarPedidosDeConta();
      } catch (error) {
        resposta = { data: null, error };
      }
      // Rodada 235: a resposta pode ser a do login de outro estabelecimento, que
      // entrou por outra aba enquanto esta esperava.
      if (!ativo || !aindaComQuemPediu()) return;
      if (resposta.error) {
        setLeituraSemRede(isErroDeRede(resposta.error));
        // O caixa fica com a tela aberta o turno inteiro: a falha tenta de novo
        // sozinha. Sem a tabela, não insiste.
        if (semTabelaDeContas(resposta.error)) setSemTabela(true);
        else novaTentativa = setTimeout(ler, NOVA_TENTATIVA_MS);
        return;
      }
      if (mudancas.current !== antes) {
        await ler();
        return;
      }
      conhecidos.current ??= new Set((resposta.data ?? []).map((p) => p.id));
      setPedidos((prev) => pedidosDaLista(resposta.data, prev));
      setLeituraSemRede(false);
      setSemTabela(false);
      setDisponivel(true);
    };
    ler();
    lerDeNovo.current = ler;
    const pararDeOuvir = aoVoltarParaOApp(ler);
    return () => {
      ativo = false;
      clearTimeout(novaTentativa);
      pararDeOuvir();
    };
  }, [quem, redeOnline, aindaComQuemPediu]);

  useEffect(() => {
    if (!disponivel) return undefined;
    const conferir = setTimeout(() => lerDeNovo.current(), CONFERIR_DEPOIS_DO_CANAL_MS);
    const cancelar = assinarPedidosDeConta((evento) => {
      if (evento.eventType === "DELETE") return; // o app nunca apaga pedido
      mudancas.current += 1;
      setPedidos((prev) => aplicarPedido(prev, evento.new));
    });
    return () => {
      clearTimeout(conferir);
      cancelar();
    };
  }, [disponivel]);

  const contas = useMemo(() => contasDasComandas(pedidos, pending), [pedidos, pending]);
  // O último pedido que esta tela viu aberto em cada comanda. Não sai de
  // `pedidos`: o que o caixa encerrou com o tempo real fora do ar só some da
  // lista relida, sem dizer que existiu.
  const vistoAberto = useRef(Object.create(null));
  for (const pedido of Object.values(contas)) vistoAberto.current[pedido.comanda_id] = pedido;
  // Como terminou o último pedido da comanda. null com um pedido aberto, e quando
  // o último sumiu sem dizer como: o desfecho mais velho que se conhece não serve.
  const desfechoDe = (comandaId) => {
    const ultimo = ultimoDesfecho(pedidos, comandaId);
    const visto = vistoAberto.current[comandaId];
    return ultimo && !(visto && Date.parse(visto.pedido_em) > Date.parse(ultimo.pedido_em)) ? ultimo : null;
  };
  // A comanda pediu a conta com esta tela aberta, e o pedido não foi cancelado: o
  // caixa vai cobrar, ou já entregou a conta e vai receber.
  const jaPediu = (comandaId) => comandaId in vistoAberto.current && desfechoDe(comandaId)?.desfecho !== "cancelado";

  // Ao abrir a folha, e quando o pedido dela some. Uma linha, só daquela comanda:
  // junto com a lista, viriam os pedidos encerrados do salão inteiro a cada
  // releitura. Se falhar, a folha só não conta como terminou.
  const folhaComPedido = !!contas[comandaDaFolha];
  useEffect(() => {
    if (!comandaDaFolha || folhaComPedido || !disponivel || redeOnline === false) return undefined;
    let ativo = true;
    (async () => {
      let linha = null;
      try {
        linha = (await lerUltimoDesfecho(comandaDaFolha)).data;
      } catch { /* a folha fica sem essa informação */ }
      if (linha && ativo && aindaComQuemPediu()) setPedidos((prev) => aplicarPedido(prev, linha));
    })();
    return () => { ativo = false; };
  }, [comandaDaFolha, folhaComPedido, disponivel, redeOnline, aindaComQuemPediu]);

  // As comandas cujo pedido este aparelho acabou de mandar. O evento do tempo real
  // costuma chegar antes da resposta da função, e quem pediu não é avisado do
  // próprio pedido.
  const pedindo = useRef(new Set());
  const avisar = useFuncaoEstavel((comandas) => aoChegar?.(comandas, contas));
  useEffect(() => {
    if (!conhecidos.current) return;
    const novas = comandasQuePediram(pending ?? [], contas).filter((c) => !conhecidos.current.has(contas[c.id].id));
    if (novas.length === 0) return;
    for (const c of novas) conhecidos.current.add(contas[c.id].id);
    const dosOutros = novas.filter((c) => !pedindo.current.has(c.id));
    if (dosOutros.length > 0) avisar(dosOutros);
  }, [contas, pending, avisar]);

  const chamar = async (acao, pedido) => {
    if (!aindaComQuemPediu()) return { error: sessaoMudou("O pedido de conta não foi enviado") };
    let resposta;
    try {
      resposta = await pedido();
    } catch (error) {
      resposta = { data: null, error };
    }
    // Quem pediu já saiu: o banco gravou com o login dele, e a tela é de outro.
    if (!aindaComQuemPediu()) return { error: null };
    const linha = resposta.data;
    if (resposta.error || !linha?.id) {
      const message = recusaDaConta(resposta.error, acao);
      if (falhaSemExplicacao(message)) {
        reportarFalha(resposta.error ?? new Error("pedido de conta sem resposta do banco"), { acao: `conta:${acao}`, tabela: "pedidos_de_conta" });
      }
      return { error: { message } };
    }
    mudancas.current += 1;
    conhecidos.current?.add(linha.id);
    setPedidos((prev) => aplicarPedido(prev, linha));
    // Como ficou no banco, que pode não ser o que a pessoa tentou fazer.
    return { error: null, pedido: linha };
  };

  const pedir = async (acao, comanda) => {
    pedindo.current.add(comanda.id);
    try {
      return await chamar(acao, () => pedirContaNoBanco(comanda.id));
    } finally {
      pedindo.current.delete(comanda.id);
    }
  };

  const semInternet = !semTabela && (redeOnline === false || (!disponivel && leituraSemRede));

  // Nunca vai para a fila sem internet: o aviso que chegasse meia hora depois
  // chamaria o caixa para uma mesa que já pagou.
  const pedirConta = (comanda) => (redeOnline === false
    ? Promise.resolve({ error: { message: PEDIR_SEM_INTERNET } })
    : pedir("pedir", comanda));
  const cancelarConta = (pedido) => chamar("encerrar", () => encerrarPedidoDeConta(pedido.id, "cancelado"));
  const entregarConta = (pedido) => chamar("encerrar", () => encerrarPedidoDeConta(pedido.id, "entregue"));

  // Encerrado não volta a abrir: desfazer é pedir de novo, em nome de quem desfez.
  const desfazerEntrega = (comanda) => pedir("desfazer", comanda);

  return { contas, jaPediu, desfechoDe, disponivel, semInternet, pedirConta, cancelarConta, entregarConta, desfazerEntrega };
}
