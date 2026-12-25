import { useEffect, useRef, useState } from "react";
import { pedidosNoCarrinho } from "@/features/qrNaMesa/regras/pedidoDaMesa";

/**
 * Os pedidos que este aparelho está gravando agora. Não mora no gancho: sair da tela não
 * para a gravação, e quem volta é outro gancho. E não basta olhar a comanda: a que ainda é
 * só da tela ganha um id novo a cada entrada.
 */
const gravandoAgora = new Set();

/**
 * Põe a conferência do pedido da mesa na frente do que grava o carrinho (rodada 320): o
 * Lançar pedido, o Finalizar comanda e o Lançar e sair. O lançamento é o de sempre, sem
 * mudar nada dentro dele. Sem item de pedido da mesa no carrinho, nem isto acontece.
 *
 * `acao(nome)` devolve a ação da tela com a conferência na frente; `conferindo` é verdade
 * até o lançamento terminar, para o botão esperar como no "Salvando".
 *
 * O toque vale para a comanda e para a entrada do pedido em que foi dado. Enquanto o banco
 * responde, a pessoa pode voltar, abrir outra comanda, ou pegar o mesmo pedido outra vez na
 * mesma: a resposta atrasada não lança o que está na tela de agora, nem mexe no carrinho.
 *
 * Sair da comanda antes da resposta também não lança, e a pessoa lê isso: ela tocou em lançar
 * e o carrinho dela sumiu. Vale para quem vai a outra tela, em que este gancho para no tempo, e
 * para quem toca no próprio menu da Frente de Caixa, que volta para a lista. Quem escolheu sair
 * sem lançar (`desistir`) não precisa ler nada.
 *
 * Fora de um lançamento, a marca do pedido que aparece numa comanda é de outro aparelho: ele
 * sai do carrinho na hora, sem esperar alguém tocar em Lançar.
 *
 * @param {object} tela o que o gancho da tela devolve
 * @param {ReturnType<typeof import("./usePedidoDaMesa").usePedidoDaMesa>} pedido
 * @param {(tela: object) => string|undefined} comandaDaTela para onde o carrinho vai
 * @param {(tela: object) => boolean} [foraDaComanda] a tela já não está em comanda nenhuma
 */
export function useLancarConferindo(tela, pedido, comandaDaTela, foraDaComanda = () => false) {
  // O lançamento em andamento: a comanda e a entrada do toque, e se já está gravando.
  const [emAndamento, setEmAndamento] = useState(null);
  const ultimo = useRef(null);
  // A tela de quando a resposta chega, e não a de quando a pessoa tocou.
  const agora = useRef(null);
  agora.current = { tela, pedido };
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  const lugar = () => ({ comanda: comandaDaTela(agora.current.tela), entrada: agora.current.pedido.naMao?.entrada });
  // O que já está gravando segura a comanda, qualquer que seja a entrada: nela a marca ainda
  // pode ser deste lançamento.
  const segura = (qual, { comanda, entrada }) => qual !== null && qual.comanda === comanda && (qual.gravando || qual.entrada === entrada);

  const marcar = (qual) => { ultimo.current = qual; setEmAndamento(qual); };
  /** A pessoa saiu porque quis. O que já está gravando termina. */
  const desistir = () => { if (ultimo.current && !ultimo.current.gravando) marcar(null); };

  const acao = (nome) => async (...args) => {
    const ids = pedidosNoCarrinho(agora.current.tela.cartItems);
    if (ids.length === 0 && !agora.current.pedido.naMao?.porEscolher.length) return agora.current.tela[nome](...args);
    const aqui = lugar();
    if (segura(ultimo.current, aqui)) return undefined;
    if (ids.some((id) => gravandoAgora.has(id))) { agora.current.pedido.avisarQueJaVai(ids); return undefined; }
    if (agora.current.pedido.faltaEscolher()) return false;
    let este = { ...aqui, gravando: false };
    marcar(este);
    const noToque = agora.current.pedido.oQueVai(ids);
    const aindaAqui = () => {
      const { comanda, entrada } = lugar();
      const noCarrinho = pedidosNoCarrinho(agora.current.tela.cartItems);
      return ultimo.current === este && comanda === este.comanda && entrada === este.entrada && ids.every((id) => noCarrinho.includes(id));
    };
    try {
      const fora = await agora.current.pedido.conferirAntesDeLancar(ids);
      if (ultimo.current === este && (!montado.current || foraDaComanda(agora.current.tela))) {
        agora.current.pedido.avisarQueParou(ids, fora, noToque);
        return undefined;
      }
      if (!aindaAqui()) return undefined;
      if (fora.length > 0) { agora.current.pedido.tirarDoCarrinho(fora); return false; }
      if (agora.current.pedido.faltaEscolher()) return false;
      este = { ...este, gravando: true };
      marcar(este);
      ids.forEach((id) => gravandoAgora.add(id));
      try {
        const resposta = await agora.current.tela[nome](...args);
        pedido.avisarQueLancou(ids);
        return resposta;
      } finally {
        ids.forEach((id) => gravandoAgora.delete(id));
      }
    } finally {
      if (ultimo.current === este) marcar(null);
    }
  };

  // A marca chega também com o lançamento daqui, e esse não é de outro.
  const lancandoEste = emAndamento !== null && emAndamento.entrada === pedido.naMao?.entrada;
  const deOutro = lancandoEste ? "" : pedido.jaLancado;
  useEffect(() => {
    const { naMao, tirarDoCarrinho } = agora.current.pedido;
    if (deOutro) tirarDoCarrinho([{ id: naMao.id, motivo: deOutro }], true);
  }, [deOutro]);

  return { acao, desistir, conferindo: segura(emAndamento, lugar()) };
}
