import { useEffect, useRef, useState } from "react";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { reportarFalha } from "@/lib/observabilidade";
import { logAction } from "@/features/auditoria/dados/logger";
import {
  listarAvisosAbertos, semTabelaDeAvisos, avisarAcabou, avisarVoltou, assinarAvisos,
} from "@/features/cardapio/dados/acabou";
import {
  avisosDaLista, aplicarAviso, proximaVolta, recusaDoAcabou, ACABOU_FALHOU,
} from "@/features/cardapio/regras/acabou";

const NOVA_TENTATIVA_MS = 30_000;
// O canal ao vivo entra em até 10 s, ou o Supabase desiste e tenta de novo, e
// aí `aoVoltarParaOApp` relê. Passado isso, a segunda leitura pega o que a
// cozinha avisou entre a primeira e a entrada no canal.
const CONFERIR_DEPOIS_DO_CANAL_MS = 12_000;
// O maior prazo que o setTimeout aceita.
const PRAZO_MAXIMO_MS = 2 ** 31 - 1;

/**
 * Os avisos da cozinha (rodada 231): lê ao entrar, ao voltar para o app e
 * quando a internet volta; acompanha ao vivo; e devolve o produto à venda na
 * virada do dia com a tela aberta. Quem usa é o CatalogoProvider, que junta os
 * avisos nos produtos.
 *
 * É uma leitura à parte do catálogo de propósito: se ela falha, ou se o banco
 * ainda não tem a tabela, o catálogo carrega e vende como sempre. O canal ao
 * vivo só abre depois da primeira leitura boa, então o app publicado antes da
 * migration não abre um canal que o banco recusaria.
 *
 * @param {{ usuario: object|null, redeOnline?: boolean }} p
 * @returns {{ avisos: Record<string, object>, agora: number, disponivel: boolean, marcarAcabou: Function, marcarVoltou: Function }}
 */
export function useAcabou({ usuario, redeOnline }) {
  const [avisos, setAvisos] = useState({});
  const [disponivel, setDisponivel] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  // Conta o que chegou por fora da leitura: ela pode ter saído do banco antes.
  const mudancas = useRef(0);
  const lerDeNovo = useRef(() => {});
  const quem = usuario?.id ?? usuario?.username ?? null;

  useEffect(() => {
    if (quem === null) {
      setAvisos({});
      setDisponivel(false);
      return undefined;
    }
    if (redeOnline === false) return undefined;
    let ativo = true;
    let novaTentativa = null;
    const ler = async () => {
      clearTimeout(novaTentativa);
      const antes = mudancas.current;
      let resposta;
      try {
        resposta = await listarAvisosAbertos();
      } catch (error) {
        resposta = { data: null, error };
      }
      if (!ativo) return;
      if (resposta.error) {
        // A tela da cozinha fica aberta o turno inteiro, sem ninguém sair e
        // voltar: a falha tenta de novo sozinha. Sem a tabela, não insiste.
        if (!semTabelaDeAvisos(resposta.error)) novaTentativa = setTimeout(ler, NOVA_TENTATIVA_MS);
        return;
      }
      if (mudancas.current !== antes) {
        await ler();
        return;
      }
      setAvisos(avisosDaLista(resposta.data));
      setAgora(Date.now());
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
  }, [quem, redeOnline]);

  useEffect(() => {
    if (!disponivel) return undefined;
    const conferir = setTimeout(() => lerDeNovo.current(), CONFERIR_DEPOIS_DO_CANAL_MS);
    const cancelar = assinarAvisos((evento) => {
      // A linha só é apagada quando o produto sai do cadastro: até o catálogo
      // ser relido aqui, ele continua travado em vez de voltar à venda.
      if (evento.eventType === "DELETE") return;
      mudancas.current += 1;
      setAvisos((prev) => aplicarAviso(prev, evento.new));
    });
    return () => {
      clearTimeout(conferir);
      cancelar();
    };
  }, [disponivel]);

  // "Só hoje": na meia-noite do estabelecimento o produto volta sozinho.
  useEffect(() => {
    const volta = proximaVolta(avisos, agora);
    if (volta === null) return undefined;
    const espera = Math.min(Math.max(volta - Date.now(), 0), PRAZO_MAXIMO_MS);
    const timer = setTimeout(() => setAgora(Date.now()), espera);
    return () => clearTimeout(timer);
  }, [avisos, agora]);

  const chamar = async (acao, pedido) => {
    let resposta;
    try {
      resposta = await pedido();
    } catch (error) {
      resposta = { data: null, error };
    }
    if (!resposta.error) return { data: resposta.data };
    const message = recusaDoAcabou(resposta.error);
    if (message === ACABOU_FALHOU) reportarFalha(resposta.error, { acao, tabela: "produtos_em_falta" });
    return { error: { message } };
  };

  const marcarAcabou = async (produto, { soHoje }) => {
    const { data, error } = await chamar("marcarAcabou", () => avisarAcabou(produto.id, soHoje));
    if (error) return { error };
    mudancas.current += 1;
    setAvisos((prev) => aplicarAviso(prev, data));
    setAgora(Date.now());
    logAction(usuario?.username, "cozinha:acabou", {
      msg: `Acabou: ${produto.name}, ${soHoje ? "só hoje" : "até avisar que voltou"}`, produto_id: produto.id,
    });
    return { error: null };
  };

  const marcarVoltou = async (produto) => {
    const { error } = await chamar("marcarVoltou", () => avisarVoltou(produto.id));
    if (error) return { error };
    mudancas.current += 1;
    setAvisos(({ [produto.id]: _voltou, ...resto }) => resto);
    logAction(usuario?.username, "cozinha:voltou", { msg: `Voltou: ${produto.name}`, produto_id: produto.id });
    return { error: null };
  };

  return { avisos, agora, disponivel, marcarAcabou, marcarVoltou };
}
