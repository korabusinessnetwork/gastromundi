import { useEffect, useRef, useState } from "react";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";

/** De quanto em quanto tempo o celular confere sozinho a transferência que ficou sem resposta. */
const MS_ENTRE_CONFERENCIAS = 30_000;

/**
 * As transferências que ainda não têm resposta, por comanda de origem (rodada 342, ajuste 1 da revisão).
 *
 * A internet que cai no meio da transferência não pode prender o garçom na janela: o celular lança sem
 * internet, e é nessa hora que as outras mesas precisam dele. A tentativa mora aqui, na tela, e não na
 * janela. Ele sai, continua trabalhando, e enquanto não se sabe se os itens mudaram a comanda só deixa
 * conferir. O celular confere sozinho: na hora em que a internet volta, de tempos em tempos e ao voltar para
 * o app. Com a janela aberta quem confere é ela, para mostrar ali mesmo o que a resposta disser (ajuste 2).
 *
 * Uma tentativa é o que a janela mandou, sem a senha, com a `situacao`: "no_caminho" (a resposta ainda não
 * veio), "a_conferir" (a resposta se perdeu) ou "livre" (não transferiu; fica só a chave, que a próxima
 * tentativa repete, para o banco reconhecer a que chegasse atrasada). A recusa que chega com outra janela da
 * mesma comanda aberta fica na "livre", em `recusa`, para essa janela mostrar (ajuste 3).
 *
 * @param {object|null} janela a janela aberta, ou null: cada abertura é um objeto novo
 * @param {(id: string) => boolean} aindaAberta a comanda está na lista das abertas
 * @param {(tentativa: object, resultado: object) => void} aoResponder a resposta que a janela não vai mostrar:
 *   a transferência que aconteceu, e a recusa que chegou com ela já fechada
 */
export function useTentativasDeTransferencia({ transferirItens, conferirTransferencia, redeOnline, janela, aindaAberta, aoResponder }) {
  const [tentativas, setTentativas] = useState({});
  const noCaminho = useRef(new Set());
  // A janela aberta põe aqui o conferir dela.
  const conferirNaJanela = useRef(null);
  const montada = useRef(true);
  useEffect(() => { montada.current = true; return () => { montada.current = false; }; }, []);
  // O do desenho mais recente, para a resposta que chega depois dele.
  const agora = useRef({});
  agora.current = { janela, aindaAberta, aoResponder, tentativas, conferirTransferencia };

  const guardar = (id, tentativa) => setTentativas(({ [id]: _antes, ...outras }) => (tentativa ? { ...outras, [id]: tentativa } : outras));

  /** Manda (transferir ou conferir) e guarda o que se sabe. Devolve o resultado, para a janela mostrar. */
  const mandar = async (acao, origem, mandado) => {
    if (noCaminho.current.has(origem.id)) return null;
    noCaminho.current.add(origem.id);
    const daJanela = agora.current.janela;
    const { destino, chave } = mandado.pedido;
    const tentativa = { ...mandado, origem: { id: origem.id, comanda: origem.comanda }, pedido: { destino, chave } };
    guardar(origem.id, { ...tentativa, situacao: "no_caminho" });
    let resultado;
    try {
      resultado = await acao(origem, mandado.pedido);
    } catch {
      resultado = { error: { code: "falha", message: "Não foi possível transferir. Confira as duas comandas e tente de novo." } };
    }
    noCaminho.current.delete(origem.id);
    if (!montada.current) return resultado;
    const semResposta = resultado.error?.code === "sem_confirmacao";
    const janelaFechou = !daJanela || agora.current.janela !== daJanela;
    // As duas comandas já saíram das abertas, pagas: não há mais o que conferir, nem onde tocar.
    const acabou = !resultado.error || (resultado.error.leituraVazia && janelaFechou && !agora.current.aindaAberta(origem.id));
    // Quem mandou já fechou, e a pessoa voltou para esta comanda: a janela que está na frente dela é que tem de dizer.
    const outraJanela = janelaFechou && agora.current.janela?.id === origem.id ? agora.current.janela : null;
    guardar(origem.id, acabou ? null : {
      ...tentativa,
      situacao: semResposta ? "a_conferir" : "livre",
      ...(resultado.error && !semResposta && outraJanela ? { recusa: { error: resultado.error, janela: outraJanela } } : {}),
    });
    if (!resultado.error || (janelaFechou && !semResposta)) agora.current.aoResponder({ ...tentativa, janelaFechou }, resultado);
    return resultado;
  };

  const pendentes = Object.values(tentativas).filter(({ situacao }) => situacao !== "livre");
  const devendo = pendentes.length > 0;
  // Sair da janela, ou voltar para ela, confere na hora.
  const forDaJanela = pendentes.some(({ origem }) => origem.id !== janela?.id);
  useEffect(() => {
    if (!devendo || redeOnline === false) return undefined;
    const conferir = () => {
      const { tentativas: todas, janela: aberta } = agora.current;
      for (const tentativa of Object.values(todas)) {
        if (tentativa.situacao !== "a_conferir") continue;
        if (tentativa.origem.id === aberta?.id && conferirNaJanela.current) conferirNaJanela.current();
        else mandar(agora.current.conferirTransferencia, tentativa.origem, tentativa);
      }
    };
    conferir();
    const relogio = setInterval(conferir, MS_ENTRE_CONFERENCIAS);
    const parar = aoVoltarParaOApp(conferir);
    return () => { clearInterval(relogio); parar(); };
    // `mandar` lê tudo do desenho mais recente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devendo, forDaJanela, redeOnline]);

  return {
    /** A tentativa desta comanda que ainda deve uma resposta, ou null. */
    pendenteDe: (id) => pendentes.find(({ origem }) => origem.id === id) ?? null,
    /** A chave que a próxima tentativa desta comanda repete, ou undefined. */
    chaveDe: (id) => tentativas[id]?.pedido.chave,
    /** A recusa que chegou para esta janela, sem ter sido ela quem mandou, com o que foi mandado; ou null. */
    recusaPara: (qual) => {
      const { recusa, ...mandado } = tentativas[qual?.id] ?? {};
      return recusa && recusa.janela === qual ? { error: recusa.error, mandado } : null;
    },
    comecar: (origem, mandado) => mandar(transferirItens, origem, mandado),
    conferir: (origem) => mandar(conferirTransferencia, origem, tentativas[origem.id]),
    /** Para a janela: é por aqui que o celular manda ela conferir sozinha. */
    conferirNaJanela,
  };
}
