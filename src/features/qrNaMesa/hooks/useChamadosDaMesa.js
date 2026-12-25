import { useEffect, useMemo, useRef, useState } from "react";
import { useSessao, useOffline, useComandas } from "@/context/AppContext";
import { sessaoMudou } from "@/context/sessaoMudou";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { reportarFalha } from "@/lib/observabilidade";
import { listarChamados, semTabelaDeChamados, atenderChamado, assinarChamados } from "@/features/qrNaMesa/dados/chamados";
import {
  aplicarChamado, chamadosDaLista, chamadosAbertos, chaveDoChamado, recusaDoChamado, falhaSemExplicacao, ATENDER_SEM_INTERNET,
} from "@/features/qrNaMesa/regras/chamados";

const NOVA_TENTATIVA_MS = 30_000;
// O canal ao vivo entra em até 10 s. Passado isso, a segunda leitura pega o que
// chegou entre a primeira e a entrada no canal (o mesmo de useContasPedidas).
const CONFERIR_DEPOIS_DO_CANAL_MS = 12_000;
const CONFERIR_PRAZO_MS = 30_000;

/**
 * As mesas que chamaram pelo QR Code (rodada 301). Quem usa são as mesmas duas telas
 * da conta pedida: a Frente de Caixa e o celular do garçom. Mora na tela, e não num
 * provedor, para morrer com ela na saída.
 *
 * O canal ao vivo só abre depois da primeira leitura boa, então o app publicado antes
 * da migration não abre um canal que o banco recusaria.
 *
 * `aoChegar(chamados)` é chamada uma vez para cada chamado que chega com a tela aberta,
 * nunca para os que já estavam lá.
 *
 * @param {{ aoChegar?: (chamados: object[]) => void }} [p]
 * @returns {{ chamados: object[], atender: (chamado: object) => Promise<{error: {message: string}|null}> }}
 */
export function useChamadosDaMesa({ aoChegar } = {}) {
  const { currentUser } = useSessao();
  const { redeOnline, aindaComQuemPediu } = useOffline();
  const { pending } = useComandas();
  const [linhas, setLinhas] = useState({});
  const [disponivel, setDisponivel] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  // Conta o que chegou por fora da leitura: ela pode ter saído do banco antes.
  const mudancas = useRef(0);
  const lerDeNovo = useRef(() => {});
  // Os chamados que não são novidade. null: a primeira leitura ainda não veio.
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
        resposta = await listarChamados();
      } catch (error) {
        resposta = { data: null, error };
      }
      // Rodada 235: a resposta pode ser a do login de outro estabelecimento, que
      // entrou por outra aba enquanto esta esperava.
      if (!ativo || !aindaComQuemPediu()) return;
      if (resposta.error) {
        if (!semTabelaDeChamados(resposta.error)) novaTentativa = setTimeout(ler, NOVA_TENTATIVA_MS);
        return;
      }
      if (mudancas.current !== antes) {
        await ler();
        return;
      }
      conhecidos.current ??= new Set((resposta.data ?? []).map(chaveDoChamado));
      const chegou = Date.now();
      setLinhas((prev) => chamadosDaLista(resposta.data, prev, chegou));
      setAgora(chegou);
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
    const cancelar = assinarChamados((evento) => {
      mudancas.current += 1;
      const chegou = Date.now();
      setAgora(chegou);
      // A mesa excluída leva o chamado dela. Do que saiu, só vem o id.
      if (evento.eventType === "DELETE") setLinhas(({ [evento.old?.id]: _saiu, ...resto }) => resto);
      else setLinhas((prev) => aplicarChamado(prev, evento.new, chegou));
    });
    return () => {
      clearTimeout(conferir);
      cancelar();
    };
  }, [disponivel]);

  const chamados = useMemo(() => chamadosAbertos(linhas, pending, agora), [linhas, pending, agora]);

  // Enquanto há alguém esperando, o relógio anda: o chamado que venceu sai sozinho.
  const esperando = chamados.length > 0;
  useEffect(() => {
    if (!esperando) return undefined;
    const relogio = setInterval(() => setAgora(Date.now()), CONFERIR_PRAZO_MS);
    return () => clearInterval(relogio);
  }, [esperando]);

  const avisar = useFuncaoEstavel((novos) => aoChegar?.(novos));
  useEffect(() => {
    if (!conhecidos.current) return;
    const novos = chamados.filter((c) => !conhecidos.current.has(chaveDoChamado(c)));
    if (novos.length === 0) return;
    for (const c of novos) conhecidos.current.add(chaveDoChamado(c));
    avisar(novos);
  }, [chamados, avisar]);

  // Nunca vai para a fila sem internet: a mesa leria "já viram o seu chamado" meia
  // hora depois.
  const atender = async (chamado) => {
    if (redeOnline === false) return { error: { message: ATENDER_SEM_INTERNET } };
    if (!aindaComQuemPediu()) return { error: sessaoMudou("O chamado não foi atendido") };
    let resposta;
    try {
      resposta = await atenderChamado(chamado);
    } catch (error) {
      resposta = { data: null, error };
    }
    if (!aindaComQuemPediu()) return { error: null };
    if (resposta.error || !resposta.data?.id) {
      const message = recusaDoChamado(resposta.error);
      if (falhaSemExplicacao(message)) {
        reportarFalha(resposta.error ?? new Error("chamado sem resposta do banco"), { acao: "mesa:atender", tabela: "chamados_da_mesa" });
      }
      return { error: { message } };
    }
    mudancas.current += 1;
    const chegou = Date.now();
    setLinhas((prev) => aplicarChamado(prev, resposta.data, chegou));
    return { error: null };
  };

  return { chamados, atender };
}
