import { useRef } from "react";
import { enviarOpsDaComanda, transferirItensNoBanco, relerDepoisDaTransferencia } from "@/features/comandas/dados/comandas";
import {
  FALTA_A_SENHA_PARA_TRANSFERIR, PEDIDO_NA_FILA, SENHA_RECUSADA_AO_TRANSFERIR, TRANSFERENCIA_INDISPONIVEL, TRANSFERENCIA_NAO_ACONTECEU,
  TRANSFERENCIA_SEM_CONFIRMACAO, recusaDaTransferencia, textoDaOrigemQueSaiu, textoDeEsperarAResposta,
} from "@/features/comandas/regras/transferirItens";
import { comoATelaMostra, porSubirDaComanda, temPedidoPorSubir } from "@/features/comandas/regras/comandasDaFila";
import { comOsDestinos } from "@/features/comandas/regras/transferenciaNaFila";
import { donoDaTrava } from "@/features/comandas/regras/comandaLock";
import { funcaoAindaNaoExiste } from "@/features/caixa/dados/caixa";
import { sessaoMudou } from "@/context/sessaoMudou";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";
import { comTravaEntreAbas } from "@/lib/offline/travaEntreAbas";

const FRASES_DA_SENHA = { senha_incorreta: SENHA_RECUSADA_AO_TRANSFERIR, senha_necessaria: FALTA_A_SENHA_PARA_TRANSFERIR };
/** Quanto a transferência espera um pedido que está a caminho do banco. Preso por mais que isso, ela não sai. */
const MS_ESPERANDO_O_PEDIDO = 15_000;
/** As recusas que dizem que uma das comandas não está como a tela mostra. */
const A_TELA_ESTA_VELHA = ["item_mudou", "comanda_fechada", "destino_fechado", "em_uso", "ja_existe"];

/**
 * Transferir itens entre comandas pela função do banco (rodada 342). Quem chama é o `ComandasProvider`, que
 * é o dono da lista das comandas abertas (`definirComandas`).
 *
 * Contrato: `{ error: null, destino, origemSaiu, autorizadoPor, jaFeita }` quando transferiu (`jaFeita`: foi
 * uma tentativa anterior com a mesma chave, e não esta; `destino` nulo: a comanda que recebeu já saiu das
 * abertas; `origemSaiu`: a de onde os itens saíram já não está na lista); `{ error }` quando não, com `code` para a folha decidir onde mostrar. `sem_confirmacao` é o único em que não se sabe: a resposta
 * se perdeu e a releitura também falhou. Transferir nunca vai para a fila sem internet: a senha não pode ser
 * guardada no aparelho para conferir depois.
 *
 * O que o banco não conhece não pode ser apagado por aqui (ajuste 3 da revisão). O pedido que este aparelho lançou numa
 * das duas comandas e ainda está a caminho (`acompanhar`) ou na fila chega antes; se não der, a transferência não sai
 * (`pedido_na_fila`). E a comanda que deve uma resposta não recebe pedido (`antesDeLancar`): se ela ficou sem item, já saiu das abertas.
 *
 * @param {() => string|null} estabelecimentoDaqui de quem são as operações da fila que valem aqui
 * @param {() => void} relerFila a fila mudou fora do reenvio: o contador do aparelho é outro
 */
export function useAcoesDeTransferencia({
  definirComandas, currentUser, aindaComQuemPediu, estabelecimentoDaqui, relerFila, registrarEvento, reportarFalha, reportarInconsistencia,
}) {
  /**
   * As comandas do banco no lugar das que a tela tinha.
   *
   * @returns {string[]} as que saíram da tela: as de `sairam`, e a que já foi paga aqui e ficou sem nada a cobrar
   */
  const trocarNaTela = (comandas, sairam = []) => {
    const doBanco = comoATelaMostra(comandas, filaOffline.listar(), estabelecimentoDaqui?.());
    const fora = [...sairam, ...comandas.map(({ id }) => id).filter((id) => !doBanco.some((c) => c.id === id))];
    definirComandas((prev) => {
      const novas = doBanco.filter((c) => !prev.some((o) => o.id === c.id));
      return [
        ...novas,
        ...prev.filter((o) => !fora.includes(o.id)).map((o) => ({ ...o, ...doBanco.find((c) => c.id === o.id) })),
      ];
    });
    return fora;
  };

  /**
   * Manda já o que este aparelho lançou nestas comandas e ainda está na fila. O que uma transferência tira delas só vai
   * depois do que ela põe no destino (rodada 348, ajuste 3 da revisão).
   *
   * @param {string[]} ids
   * @param {{ seJaEstaIndo?: () => void }} [avisos] `seJaEstaIndo`: não foi daqui porque o reenvio está passando agora, e
   *   não por falta de internet (ajuste 2 da revisão da rodada 348)
   * @returns {Promise<boolean>} não falta mais nenhum pedido delas
   */
  const enviarPedidosDaComanda = async (ids, { seJaEstaIndo } = {}) => {
    const tenant = estabelecimentoDaqui?.();
    const falta = () => temPedidoPorSubir(filaOffline.listar(), ids, tenant);
    if (!falta()) return true;
    // A mesma trava do reenvio: se ele está passando, em qualquer aba, é ele quem manda.
    const asDestas = () => { const ops = filaOffline.listar(); return porSubirDaComanda(ops, comOsDestinos(ops, ids), tenant); };
    const mandou = await comTravaEntreAbas("dreno-fila", () => enviarOpsDaComanda(asDestas(), { continuar: aindaComQuemPediu }));
    relerFila?.();
    const subiu = !falta();
    if (!subiu && !mandou) seJaEstaIndo?.();
    return subiu;
  };

  // As gravações de itens que saíram e ainda não voltaram: [{ id, fim }]. Elas não estão na fila, e o banco não as conhece.
  const aCaminho = useRef([]);
  /** Guarda a gravação de uma comanda até ela terminar: no banco, na fila ou recusada. */
  const acompanhar = (id, gravacao) => {
    const uma = { id };
    uma.fim = gravacao.catch(() => {}).then(() => { aCaminho.current = aCaminho.current.filter((g) => g !== uma); });
    aCaminho.current = [...aCaminho.current, uma];
    return gravacao;
  };
  /** @returns {Promise<boolean>} terminaram todas as destas comandas */
  const esperarOsPedidos = async (ids) => {
    const destas = () => aCaminho.current.filter((g) => ids.includes(g.id));
    if (destas().length === 0) return true;
    let relogio;
    const prazo = new Promise((r) => { relogio = setTimeout(r, MS_ESPERANDO_O_PEDIDO); });
    await Promise.race([Promise.all(destas().map((g) => g.fim)), prazo]);
    clearTimeout(relogio);
    return destas().length === 0;
  };

  // As transferências sem resposta, por comanda de origem: { origem, pedido, noCaminho }.
  const semResposta = useRef(new Map());
  /** Guarda a comanda como devendo a resposta até `acao` trazer uma. */
  const devendo = async (origem, pedido, acao, noCaminho) => {
    semResposta.current.set(origem.id, { origem, pedido, noCaminho });
    const resultado = await acao();
    if (resultado.error?.code === "sem_confirmacao") semResposta.current.set(origem.id, { origem, pedido, noCaminho: false });
    else semResposta.current.delete(origem.id);
    return resultado;
  };

  const deveResposta = (id) => semResposta.current.has(id);
  /**
   * Antes de pôr itens numa comanda que deve uma resposta: confere, e diz por que não dá, ou null quando dá.
   *
   * @param {string} id
   * @returns {Promise<{ code: string, message: string }|null>}
   */
  const antesDeLancar = async (id) => {
    const { origem, pedido, noCaminho } = semResposta.current.get(id);
    const espere = { code: "espera_a_transferencia", message: textoDeEsperarAResposta(origem.comanda) };
    // Com a transferência ainda a caminho, o banco pode dizer que não aconteceu e ela acontecer em seguida.
    if (noCaminho) return espere;
    const { error, origemSaiu, destino } = await conferirTransferencia(origem, pedido);
    if (error) return error.code === "sem_confirmacao" ? espere : error.code === "nao_transferiu" ? null : error;
    return origemSaiu ? { code: "comanda_fechada", message: textoDaOrigemQueSaiu(origem.comanda, destino?.comanda) } : null;
  };

  /** A comanda nova é um pedido aberto como outro qualquer, na trilha do estabelecimento. */
  const registrarAbertura = (destino, pedido) => {
    if (pedido.destino.id) return;
    registrarEvento("pedido.aberto", "pedidos", {
      pedido_id: destino.id, comanda: destino.comanda, mesa: destino.mesa ?? null, total: destino.total ?? null, garcom: destino.garcom ?? null,
    }, destino.created_by ?? currentUser?.username);
  };

  /**
   * O que o banco tem agora. Com a chave desta tentativa numa das comandas, ela aconteceu: a tela mostra e
   * segue. Sem a chave, não aconteceu. A leitura vazia não prova nada (com o login vencido, o banco devolve
   * vazio sem erro), e a tela fica como está.
   */
  const reler = async (origem, pedido) => {
    const ids = [origem.id, pedido.destino.id].filter(Boolean);
    let leitura;
    try {
      leitura = await relerDepoisDaTransferencia(ids, pedido.chave);
    } catch (error) {
      leitura = { data: null, error };
    }
    if (!aindaComQuemPediu()) return { error: sessaoMudou("A transferência não foi conferida") };
    const { comandas = [], marcadas = [] } = leitura.data ?? {};
    if (leitura.error) return { error: { code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO } };
    if (comandas.length + marcadas.length === 0) {
      return { error: { code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO, leituraVazia: true } };
    }
    const sairam = ids.filter((id) => !comandas.some((c) => c.id === id));
    const novas = marcadas.filter((c) => !comandas.some((o) => o.id === c.id));
    const fora = trocarNaTela([...comandas, ...novas], sairam);
    const destino = marcadas.find((c) => c.id !== origem.id);
    if (marcadas.length === 0) return { error: { code: "nao_transferiu", message: TRANSFERENCIA_NAO_ACONTECEU } };
    if (destino) registrarAbertura(destino, pedido);
    return { error: null, destino: destino ?? null, origemSaiu: fora.includes(origem.id), autorizadoPor: null };
  };

  const conferirTransferencia = (origem, pedido) => devendo(origem, pedido, () => reler(origem, pedido), false);

  /**
   * @param {object} origem a comanda de onde os itens saem
   * @param {{ itens: object[], destino: { id: string }|{ nome: string }, senha?: string, chave: string }} pedido
   *   `chave`: uma por folha aberta, e a mesma em toda nova tentativa
   */
  const transferirItens = async (origem, pedido) => {
    if (!aindaComQuemPediu()) return { error: sessaoMudou("A transferência não foi feita") };
    const ids = [origem.id, pedido.destino.id].filter(Boolean);
    const subiu = await esperarOsPedidos(ids) && await enviarPedidosDaComanda(ids);
    if (!aindaComQuemPediu()) return { error: sessaoMudou("A transferência não foi feita") };
    if (!subiu) return { error: { code: "pedido_na_fila", message: PEDIDO_NA_FILA } };
    return devendo(origem, pedido, () => mandar(origem, pedido), true);
  };

  const mandar = async (origem, pedido) => {
    let resposta;
    try {
      resposta = await transferirItensNoBanco(origem.id, { ...pedido, aparelho: donoDaTrava(currentUser?.username) });
    } catch (error) {
      resposta = { data: null, error };
    }
    const { data, error } = resposta ?? {};
    if (!aindaComQuemPediu()) return { error: sessaoMudou("A transferência não foi conferida") };
    if (isErroDeRede(error)) return reler(origem, pedido);
    if (funcaoAindaNaoExiste(error)) return { error: { code: "indisponivel", message: TRANSFERENCIA_INDISPONIVEL } };
    if (error) {
      const recusa = recusaDaTransferencia(error);
      if (!recusa) {
        reportarFalha(error, { acao: "transferirItens", tabela: "pending", id: origem.id });
        return { error: { code: "falha", message: "Não foi possível transferir. Nada mudou, tente de novo." } };
      }
      if (!A_TELA_ESTA_VELHA.includes(recusa.code)) return { error: recusa };
      // Relê para a folha mostrar como as comandas estão. Se a chave desta tentativa está lá, foi ela que as
      // mudou, e a resposta é que se perdeu.
      const conferida = await reler(origem, pedido);
      return conferida.error ? { error: recusa } : conferida;
    }
    // A recusa da senha volta sem erro, para a tentativa contada no banco valer.
    if (FRASES_DA_SENHA[data?.recusa]) return { error: { code: data.recusa, message: FRASES_DA_SENHA[data.recusa] } };
    // A tentativa que já tinha acontecido volta sem destino quando ele já foi pago: quem diz é a origem.
    const semDestino = data?.ja_feita === true && Boolean(data.origem?.id);
    if (data?.transferido !== true || !(data.destino?.id || semDestino)) {
      reportarInconsistencia("transferência sem resposta do banco", { acao: "transferirItens", tabela: "pending", id: origem.id });
      return reler(origem, pedido);
    }
    // As duas comandas como o banco as deixou, sem esperar o tempo real.
    const fora = trocarNaTela([data.origem, data.destino].filter(Boolean), data.origem ? [] : [origem.id]);
    if (!data.ja_feita) registrarAbertura(data.destino, pedido);
    return { error: null, destino: data.destino, origemSaiu: fora.includes(origem.id), autorizadoPor: data.autorizado_por ?? null, jaFeita: data.ja_feita === true };
  };

  return { transferirItens, conferirTransferencia, enviarPedidosDaComanda, deveResposta, antesDeLancar, acompanhar };
}
