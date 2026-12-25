import { useEffect, useMemo, useRef, useState } from "react";
import { useSessao, useOffline, useComandas } from "@/context/AppContext";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { semTabelaDeChamados } from "@/features/qrNaMesa/dados/chamados";
import { aplicarChamado, chamadosDaLista, chamadosAbertos, chaveDoChamado } from "@/features/qrNaMesa/regras/chamados";

const NOVA_TENTATIVA_MS = 30_000;
// O canal ao vivo entra em até 10 s. Passado isso, a segunda leitura pega o que
// chegou entre a primeira e a entrada no canal (o mesmo de useContasPedidas).
const CONFERIR_DEPOIS_DO_CANAL_MS = 12_000;
const CONFERIR_PRAZO_MS = 30_000;

/**
 * O que as mesas mandam pelo QR Code, ao vivo: os chamados (rodada 301) e os pedidos
 * (rodada 310), cada um na sua tabela e com as mesmas regras de leitura.
 *
 * O canal ao vivo só abre depois da primeira leitura boa, então o app publicado antes
 * da migration não abre um canal que o banco recusaria.
 *
 * `aoChegar(chamados)` é chamada uma vez para cada um que chega com a tela aberta, nunca
 * para os que já estavam lá.
 *
 * @param {{ listar: () => Promise<{data, error}>, assinar: (fn: Function) => () => void, comoChamado?: (linha: object) => object, aoChegar?: (chamados: object[]) => void }} p
 *   `listar`, `assinar` e `comoChamado` precisam ser sempre os mesmos
 */
export function useAoVivoDaMesa({ listar, assinar, comoChamado, aoChegar }) {
  const { currentUser } = useSessao();
  const { redeOnline, aindaComQuemPediu } = useOffline();
  const { pending } = useComandas();
  const [linhas, setLinhas] = useState({});
  const [disponivel, setDisponivel] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());

  // Conta o que chegou por fora da leitura: ela pode ter saído do banco antes.
  const mudancas = useRef(0);
  const lerDeNovo = useRef(() => {});
  // Os que não são novidade. null: a primeira leitura ainda não veio.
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
        resposta = await listar();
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
      const lidas = (resposta.data ?? []).map((linha) => (comoChamado ? comoChamado(linha) : linha));
      conhecidos.current ??= new Set(lidas.map(chaveDoChamado));
      const chegou = Date.now();
      setLinhas((prev) => chamadosDaLista(lidas, prev, chegou));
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
  }, [quem, redeOnline, aindaComQuemPediu, listar, comoChamado]);

  /** Uma linha que chegou por fora da leitura: do tempo real ou da resposta de um toque. */
  const aplicar = useFuncaoEstavel((linha) => {
    mudancas.current += 1;
    const chegou = Date.now();
    setAgora(chegou);
    setLinhas((prev) => aplicarChamado(prev, comoChamado ? comoChamado(linha) : linha, chegou));
  });

  useEffect(() => {
    if (!disponivel) return undefined;
    const conferir = setTimeout(() => lerDeNovo.current(), CONFERIR_DEPOIS_DO_CANAL_MS);
    const cancelar = assinar((evento) => {
      if (evento.eventType !== "DELETE") { aplicar(evento.new); return; }
      // A mesa excluída leva o que era dela. Do que saiu, só vem o id.
      mudancas.current += 1;
      setAgora(Date.now());
      setLinhas(({ [evento.old?.id]: _saiu, ...resto }) => resto);
    });
    return () => {
      clearTimeout(conferir);
      cancelar();
    };
  }, [disponivel, assinar, aplicar]);

  const chamados = useMemo(() => chamadosAbertos(linhas, pending, agora), [linhas, pending, agora]);

  // Enquanto há alguém esperando, o relógio anda: o que venceu sai sozinho.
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

  return { chamados, linhas, aplicar };
}
