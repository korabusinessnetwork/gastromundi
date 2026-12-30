import { transferirItensNoBanco, relerDepoisDaTransferencia } from "@/features/comandas/dados/comandas";
import {
  FALTA_A_SENHA_PARA_TRANSFERIR, SENHA_RECUSADA_AO_TRANSFERIR, TRANSFERENCIA_INDISPONIVEL, TRANSFERENCIA_NAO_ACONTECEU,
  TRANSFERENCIA_SEM_CONFIRMACAO, recusaDaTransferencia,
} from "@/features/comandas/regras/transferirItens";
import { donoDaTrava } from "@/features/comandas/regras/comandaLock";
import { funcaoAindaNaoExiste } from "@/features/caixa/dados/caixa";
import { sessaoMudou } from "@/context/sessaoMudou";
import { isErroDeRede } from "@/lib/offline/rede";

const FRASES_DA_SENHA = { senha_incorreta: SENHA_RECUSADA_AO_TRANSFERIR, senha_necessaria: FALTA_A_SENHA_PARA_TRANSFERIR };
/** As recusas que dizem que uma das comandas não está como a tela mostra. */
const A_TELA_ESTA_VELHA = ["item_mudou", "comanda_fechada", "destino_fechado", "em_uso", "ja_existe"];

/**
 * Transferir itens entre comandas pela função do banco (rodada 342). Quem chama é o `ComandasProvider`, que
 * é o dono da lista das comandas abertas (`definirComandas`).
 *
 * Contrato: `{ error: null, destino, origemSaiu, autorizadoPor, jaFeita }` quando transferiu (`jaFeita`: foi
 * uma tentativa anterior com a mesma chave, e não esta; `destino` nulo: a comanda que recebeu já saiu das
 * abertas); `{ error }` quando não, com `code` para a folha decidir onde mostrar. `sem_confirmacao` é o único em que não se sabe: a resposta
 * se perdeu e a releitura também falhou. Transferir nunca vai para a fila sem internet: a senha não pode ser
 * guardada no aparelho para conferir depois.
 */
export function useAcoesDeTransferencia({ definirComandas, currentUser, aindaComQuemPediu, registrarEvento, reportarFalha, reportarInconsistencia }) {
  const trocarNaTela = (comandas, sairam = []) => definirComandas((prev) => {
    const novas = comandas.filter((c) => !prev.some((o) => o.id === c.id));
    return [
      ...novas,
      ...prev.filter((o) => !sairam.includes(o.id)).map((o) => ({ ...o, ...comandas.find((c) => c.id === o.id) })),
    ];
  });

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
  const conferirTransferencia = async (origem, pedido) => {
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
    trocarNaTela([...comandas, ...novas], sairam);
    const destino = marcadas.find((c) => c.id !== origem.id);
    if (marcadas.length === 0) return { error: { code: "nao_transferiu", message: TRANSFERENCIA_NAO_ACONTECEU } };
    if (destino) registrarAbertura(destino, pedido);
    return { error: null, destino: destino ?? null, origemSaiu: sairam.includes(origem.id), autorizadoPor: null };
  };

  /**
   * @param {object} origem a comanda de onde os itens saem
   * @param {{ itens: object[], destino: { id: string }|{ nome: string }, senha?: string, chave: string }} pedido
   *   `chave`: uma por folha aberta, e a mesma em toda nova tentativa
   */
  const transferirItens = async (origem, pedido) => {
    if (!aindaComQuemPediu()) return { error: sessaoMudou("A transferência não foi feita") };
    let resposta;
    try {
      resposta = await transferirItensNoBanco(origem.id, { ...pedido, aparelho: donoDaTrava(currentUser?.username) });
    } catch (error) {
      resposta = { data: null, error };
    }
    const { data, error } = resposta ?? {};
    if (!aindaComQuemPediu()) return { error: sessaoMudou("A transferência não foi conferida") };
    if (isErroDeRede(error)) return conferirTransferencia(origem, pedido);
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
      const conferida = await conferirTransferencia(origem, pedido);
      return conferida.error ? { error: recusa } : conferida;
    }
    // A recusa da senha volta sem erro, para a tentativa contada no banco valer.
    if (FRASES_DA_SENHA[data?.recusa]) return { error: { code: data.recusa, message: FRASES_DA_SENHA[data.recusa] } };
    // A tentativa que já tinha acontecido volta sem destino quando ele já foi pago: quem diz é a origem.
    const semDestino = data?.ja_feita === true && Boolean(data.origem?.id);
    if (data?.transferido !== true || !(data.destino?.id || semDestino)) {
      reportarInconsistencia("transferência sem resposta do banco", { acao: "transferirItens", tabela: "pending", id: origem.id });
      return conferirTransferencia(origem, pedido);
    }
    // As duas comandas como o banco as deixou, sem esperar o tempo real.
    trocarNaTela([data.origem, data.destino].filter(Boolean), data.origem ? [] : [origem.id]);
    if (!data.ja_feita) registrarAbertura(data.destino, pedido);
    return { error: null, destino: data.destino, origemSaiu: !data.origem, autorizadoPor: data.autorizado_por ?? null, jaFeita: data.ja_feita === true };
  };

  return { transferirItens, conferirTransferencia };
}
