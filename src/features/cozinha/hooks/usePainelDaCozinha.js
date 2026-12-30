import { useEffect, useMemo, useState } from "react";
import { useOffline, useSessao } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { iniciarPreparo, marcarPronto, moverRodada } from "@/features/cozinha/dados/cozinha";
import { rodadasDaComanda, porSituacao, totalAFazer } from "@/features/cozinha/regras/rodadas";
import { PASSOS, jaMexeram, nomeDoCartao, recusaDoPasso } from "@/features/cozinha/regras/passosDaRodada";
import { useAvisosDaCozinha } from "./useAvisosDaCozinha";
import { usePedidosCozinha } from "./usePedidosCozinha";
import { useReceitasDaCozinha } from "./useReceitasDaCozinha";

const RELOGIO_MS = 30_000;

/**
 * A cozinha inteira, igual no computador e no celular (rodada 251): os cartões
 * por coluna, um por rodada; o total a fazer; avançar e voltar; os avisos de
 * Acabou, com o recado do pé da tela, que mostra também o avanço que não saiu; e as
 * receitas (rodada 346). A tela só desenha.
 *
 * Sem a migration 20270311 no banco a comanda é um cartão só e avança inteira,
 * como antes; por isso só o cartão `porRodada` tem o caminho de volta.
 */
export function usePainelDaCozinha() {
  const { currentUser, tenant } = useSessao();
  const { aindaComQuemPediu } = useOffline();
  const { pedidos, loading, erro, recarregar, guardarResposta } = usePedidosCozinha(tenant?.id);
  const avisos = useAvisosDaCozinha();
  const receitas = useReceitasDaCozinha(!loading);
  const [processando, setProcessando] = useState({});

  // Os dados chegam ao vivo; só o relógio precisa andar sozinho, para o tempo
  // decorrido e o atraso continuarem verdadeiros.
  const [, andar] = useState(0);
  useEffect(() => {
    const id = setInterval(() => andar((t) => t + 1), RELOGIO_MS);
    return () => clearInterval(id);
  }, []);

  const rodadas = useMemo(() => pedidos.flatMap(rodadasDaComanda), [pedidos]);
  const colunas = useMemo(() => porSituacao(rodadas), [rodadas]);
  const total = useMemo(() => totalAFazer(rodadas), [rodadas]);

  const usuario = currentUser?.username;

  const moverSoEsta = async (rodada, passo) => {
    const vista = pedidos.find((p) => p.id === rodada.id);
    const { data, error } = await moverRodada(rodada.id, rodada.n, passo);
    if (error) {
      if (error.code === "P0002") recarregar();
      return error;
    }
    if (data) guardarResposta(vista, data);
    if (data?.moveu !== true) return { mexeram: true, situacao: data?.situacao };
    // Quem tocou pode ter saído enquanto o banco respondia: o registro iria com o
    // nome e no estabelecimento de quem entrou.
    if (!aindaComQuemPediu()) return null;
    logAction(usuario, passo.acao, { msg: `${passo.registro}, ${nomeDoCartao(rodada)}`, pedido_id: rodada.id, rodada: rodada.n });
    if (passo.evento) emitirEvento(passo.evento, "cozinha", { pedido_id: rodada.id, rodada: rodada.n }, usuario);
    return null;
  };

  const mover = async (rodada, passo, comandaInteira) => {
    if (processando[rodada.chave]) return;
    setProcessando((prev) => ({ ...prev, [rodada.chave]: true }));
    // TD024: a falha de uma ação aparece na tela. Antes ia só para o console, e o
    // cozinheiro achava que o toque não pegou.
    avisos.mostrarRecusa("");
    try {
      const error = rodada.porRodada ? await moverSoEsta(rodada, passo) : (await comandaInteira(rodada.id, usuario)).error;
      if (error) avisos.mostrarRecusa(error.mexeram ? jaMexeram(rodada, error.situacao) : recusaDoPasso(error, rodada, passo));
    } catch {
      avisos.mostrarRecusa(recusaDoPasso(null, rodada, passo));
    } finally {
      setProcessando((prev) => ({ ...prev, [rodada.chave]: false }));
    }
  };

  return {
    colunas, total, loading, erro, recarregar, avisos, receitas,
    processando: (rodada) => Boolean(processando[rodada.chave]),
    comecar: (rodada) => mover(rodada, PASSOS.comecar, iniciarPreparo),
    terminar: (rodada) => mover(rodada, PASSOS.terminar, marcarPronto),
    // Um passo para trás, para o toque errado.
    voltar: (rodada) => mover(rodada, rodada.status_cozinha === "pronto" ? PASSOS.voltarParaPreparo : PASSOS.voltarParaFila),
  };
}
