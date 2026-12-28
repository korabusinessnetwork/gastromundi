import { useCallback, useEffect, useRef, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { lerConfigImpressaoGravada, mudarConfigImpressao } from "@/features/impressao/dados/impressao";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

/** O que dizer quando a mudança não entrou, pela `etapa` de `mudarConfigImpressao`. */
const MENSAGENS = {
  leitura: `Nada foi salvo: não deu para ler a configuração que já está gravada. ${COMO_LER_DE_NOVO}`,
  demora: "Nada foi salvo: o sistema demorou demais para responder. Confira a internet e tente de novo.",
  vazia: "Nada foi salvo: a configuração gravada veio vazia, e aqui na tela havia uma. Toque em Carregar de novo para conferir.",
  gravacao: "Falha ao salvar, nada mudou. Tente de novo.",
};

const juntar = (frases) => [frases.slice(0, -1).join(", "), frases.at(-1)].filter(Boolean).join(" e ");
const mensagemDoConflito = (conflitos) =>
  `Nada foi salvo: em outro aparelho, ${juntar(conflitos)} enquanto você editava. Anote o que você mudou aqui e toque em Carregar de novo para ver como ficou.`;

/** Só a parte salva acompanha o banco: o resto da tela continua comparado com o que ela carregou. */
const acompanhar = (tela, banco, depois) => Object.fromEntries(Object.keys(depois).map((campo) => [
  campo,
  campo === "perfilImpressora"
    ? { ...tela[campo], ...Object.fromEntries(Object.keys(depois[campo]).map((k) => [k, banco[campo][k]])) }
    : banco[campo],
]));

/**
 * A configuração de impressão como está no banco, para as telas que a mudam
 * (rodada 254): a carga, a falha dela e a gravação de uma parte por vez.
 *
 * `gravada` é a que esta tela carregou, e nunca a cópia do aparelho. Sem
 * conseguir ler, `erroCarga` tranca a tela: abrir com a de fábrica no lugar
 * faria o próximo Salvar apagar a de verdade.
 *
 * @param {(config: object) => void} [aoCarregar] - recebe a configuração lida, para a tela encher os
 *   campos dela. Estável (`useCallback`): mudar de função carrega de novo
 */
export function useConfigImpressaoGravada(aoCarregar) {
  const { tenant, loading: sistemaAbrindo } = useSessao();
  const tenantId = tenant?.id;
  // Ao recarregar a página, a tela aparece antes de o estabelecimento chegar.
  // Ler sem ele daria falha em quem ainda não configurou nada.
  const esperandoEstabelecimento = Boolean(sistemaAbrindo) && !tenantId;
  const [gravada, setGravada] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState(false);
  const existia = useRef(false);
  // O que esta tela mandou gravar e o banco não confirmou: a gravação pode ter
  // chegado e só a resposta se perdido.
  const tentativas = useRef([]);
  // O estabelecimento da sessão com que esta tela carregou: vale quando o
  // sistema abre sem saber qual é, porque o token muda se outra aba entrar em outro.
  const daCarga = useRef(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroCarga(false);
    const { data, existe, error, estabelecimento } = await lerConfigImpressaoGravada(tenantId, daCarga.current);
    daCarga.current ??= estabelecimento ?? estabelecimentoDoToken(lerTokenAuthLocal());
    setErroCarga(Boolean(error));
    if (!error) {
      existia.current = existe;
      tentativas.current = [];
      setGravada(data);
      aoCarregar?.(data);
    }
    setCarregando(false);
  }, [tenantId, aoCarregar]);
  useEffect(() => { if (!esperandoEstabelecimento) carregar(); }, [carregar, esperandoEstabelecimento]);

  /**
   * Grava só `depois` (ver `mudarPartes`), sobre o que está no banco agora.
   *
   * @param {object} depois
   * @returns {Promise<{config: object}|{mensagem: string, carregarDeNovo: boolean}>} `config` é a do banco
   *   depois de gravar, com o que outro aparelho mudou nesse meio
   */
  const salvar = async (depois) => {
    const { data, error, etapa } = await mudarConfigImpressao({
      tenantId, daCarga: daCarga.current, tinhaAlgo: existia.current, antes: gravada, depois, tentativas: tentativas.current,
    });
    if (error) {
      if (etapa === "gravacao") tentativas.current.push(depois);
      return { mensagem: MENSAGENS[etapa], carregarDeNovo: etapa === "vazia" };
    }
    if (data.conflitos.length > 0) return { mensagem: mensagemDoConflito(data.conflitos), carregarDeNovo: true };
    existia.current = true;
    tentativas.current = tentativas.current.filter((t) => !Object.keys(depois).some((campo) => campo in t));
    setGravada((atual) => ({ ...atual, ...acompanhar(atual, data.config, depois) }));
    return { config: data.config };
  };

  return { gravada, carregando, erroCarga, carregar, salvar };
}
