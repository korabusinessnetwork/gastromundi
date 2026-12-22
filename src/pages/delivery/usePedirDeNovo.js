// ──────────────────────────────────────────────────────────────────
// usePedirDeNovo: o que acontece com a sacola quando um pedido antigo é
// refeito, e o que ficou esperando a pessoa conferir (rodada 232).
//
// `refeito` é o que o PedidoRefeito mostra no alto da sacola; `conferindo` é o
// item aberto no ProdutoModal, já preenchido. Só em memória: recarregar a
// página guarda a sacola e esquece os avisos.
// ──────────────────────────────────────────────────────────────────
import { useRef, useState } from "react";
import { refazerItem } from "@/features/delivery/regras/pedirDeNovo";

/**
 * @param {{cardapio: object|null, sacolaVazia: boolean, adicionar: (linha: object) => void, limpar: () => void}} deps
 *   o cardápio de agora, se a sacola tem alguma coisa e as duas ações dela (useCarrinho)
 */
export function usePedirDeNovo({ cardapio, sacolaVazia, adicionar, limpar }) {
  const [refeito, setRefeito] = useState(null);
  const [conferindo, setConferindo] = useState(null);
  // Dois itens iguais no mesmo pedido precisam de chaves diferentes na lista.
  const serie = useRef(0);
  // A linha que entra sem a pessoa abrir o produto diz na sacola o que ele é
  // hoje (revisarSacola): ela não passou pelo cardápio para ler.
  const porNaSacola = (linha) => adicionar({ ...linha, refeita: true });

  function refazer({ linhas, revisar, fora }, { juntar, numero }) {
    if (!juntar) limpar();
    linhas.forEach(porNaSacola);
    const novos = revisar.map((r) => ({ ...r, numero, chave: ++serie.current }));
    // Só quem escolhe trocar abre mão do que já esperava. Com a sacola vazia
    // ninguém respondeu nada: o que é de outro pedido continua esperando, e o
    // mesmo pedido, tocado de novo, volta uma vez só.
    const continua = (r) => juntar && !(sacolaVazia && r.numero === numero);
    setRefeito((antes) => ({
      entrou: linhas.length > 0,
      fora,
      revisar: [...(antes?.revisar ?? []).filter(continua), ...novos],
    }));
  }

  const tirarDaEspera = (chave, mudanca = {}) =>
    setRefeito((antes) => antes && { ...antes, ...mudanca, revisar: antes.revisar.filter((r) => r.chave !== chave) });

  /**
   * Abre o item para a pessoa completar. Confere de novo contra o cardápio de
   * agora, que se atualiza sozinho enquanto a sacola está aberta.
   * @returns {boolean} abriu? Falso quando não há mais o que conferir: o item
   *   saiu do cardápio (vira aviso) ou voltou a fechar (entra na sacola)
   */
  function conferir(item) {
    const agora = refazerItem(item.item, cardapio);
    if (agora.situacao === "fora") {
      tirarDaEspera(item.chave, { fora: [...new Set([...refeito.fora, agora.nome])] });
      return false;
    }
    if (agora.situacao === "pronto") {
      porNaSacola(agora.linha);
      tirarDaEspera(item.chave, { entrou: true });
      return false;
    }
    setConferindo({ ...agora, chave: item.chave });
    return true;
  }

  function concluirConferencia(linha) {
    adicionar(linha);
    tirarDaEspera(conferindo.chave);
    setConferindo(null);
  }

  return {
    refeito,
    conferindo,
    refazer,
    conferir,
    concluirConferencia,
    desistirDaConferencia: () => setConferindo(null),
    deixarDeFora: (item) => tirarDaEspera(item.chave),
    // A sacola foi fechada: os recados já foram lidos, o que espera continua.
    avisosLidos: () => setRefeito((antes) => (antes?.revisar.length ? { ...antes, entrou: false, fora: [] } : null)),
    esquecer: () => setRefeito(null),
  };
}

export default usePedirDeNovo;
