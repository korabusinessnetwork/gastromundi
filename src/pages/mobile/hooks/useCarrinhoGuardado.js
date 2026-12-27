import { useCallback } from "react";
import { juntarCarrinhos } from "@/features/comandas/regras/carrinhoGuardado";
import {
  chaveDoCarrinho, deixarCarrinhoSeIgual, guardarCarrinho, lerCarrinhoGuardado,
} from "@/features/comandas/dados/carrinhoGuardado";
import { useGuardadoNoAparelho } from "./useGuardadoNoAparelho";

const VAZIO = { itens: [], guardadoEm: null };

/** O item que volta do aparelho ganha a chave de lista da tela, como o que entra pelo toque. */
const comChaveDaLista = (item) => ({ ...item, _key: Date.now() + Math.random() });

/** O carrinho no caminho comum do que o celular guarda no aparelho. */
const CARRINHO = {
  vazio: VAZIO,
  chave: chaveDoCarrinho,
  // As marcas (o pedido da mesa, o lançamento e o levado ao caixa, ajustes da
  // revisão) voltam junto no carrinho e são gravadas de novo até ele mudar: um
  // segundo recarregar, antes de o garçom ler o aviso, não as perde. Qualquer
  // mudança no carrinho as tira. O carrinho só com o aviso do pedido da mesa volta
  // sem item, e sai do aparelho quando a tela principal mostra o aviso.
  ler: (dono) => {
    const { carrinho, vencido } = lerCarrinhoGuardado(dono);
    return {
      valor: carrinho ? { ...carrinho, itens: carrinho.itens.map(comChaveDaLista) } : VAZIO,
      volta: {
        voltou: (carrinho?.itens.length ?? 0) > 0,
        vencido,
        pedidoDaMesa: carrinho?.pedidoDaMesa === true,
        lancandoNa: carrinho?.lancandoNa ?? null,
        levadoAoCaixa: carrinho?.levadoAoCaixa === true,
      },
    };
  },
  juntar: juntarCarrinhos,
  guardar: guardarCarrinho,
  deixarSoOQueContinua: deixarCarrinhoSeIgual,
};

/**
 * O pedido que o garçom está montando no celular, antes de escolher a comanda
 * (o carrinho), guardado no aparelho (rodada 314). Antes ele vivia só num
 * `useState` e sumia ao recarregar, fechar o navegador, no "Verificar de novo" e
 * no botão de sem internet. Agora ele segue o caminho das esperas
 * (`useGuardadoNoAparelho`): volta para a mesma pessoa no mesmo
 * estabelecimento, por até 2 horas da última mudança, é gravado a cada mudança,
 * e nada é lido nem gravado sem dono.
 *
 * `setCarrinho` recebe a lista nova (ou a função que a faz, como o `setState`) e
 * marca a hora da mudança, de onde conta a validade. `versao` é essa hora: o
 * lançamento tira do aparelho só o carrinho daquela versão. `dono` é o dono do
 * carrinho, para o lançamento tirá-lo do aparelho sem depender da tela.
 *
 * `volta` diz também (ajuste 1 da revisão) se havia itens do pedido da mesa no
 * carrinho, que não ficam guardados, e para qual comanda o carrinho estava sendo
 * lançado quando a página recarregou; e (ajuste da revisão) se ele foi levado
 * para a página do Wi-Fi do caixa.
 *
 * `marca` (ajuste da revisão) é o que o carrinho da tela ainda diz sobre ter ido
 * para alguma comanda: some quando ele muda. `avisoDaVoltaMostrado` tira da tela
 * (e do aparelho) o carrinho só com o aviso do pedido da mesa, depois de a tela
 * principal mostrar o aviso.
 *
 * @param {object|null} currentUser
 * @returns {{ carrinho: object[], setCarrinho: Function, versao: number|null, volta: {voltou: boolean, vencido: boolean, pedidoDaMesa: boolean, lancandoNa: string|null, levadoAoCaixa: boolean}|null, guardado: boolean, dono: {tenant: string, conta: string}|null, marca: {lancandoNa: string|null, levadoAoCaixa: boolean}, avisoDaVoltaMostrado: Function, marcarLevadoAoCaixaNaTela: Function }}
 */
export function useCarrinhoGuardado(currentUser) {
  const { valor, setValor, volta, guardado, dono } = useGuardadoNoAparelho(currentUser, CARRINHO);
  const setCarrinho = useCallback((novo) => {
    setValor((atual) => {
      const itens = typeof novo === "function" ? novo(atual.itens) : novo;
      if (itens === atual.itens || (itens.length === 0 && atual.itens.length === 0)) return atual;
      // A versão sempre cresce, mesmo com dois toques no mesmo milissegundo: com a
      // mesma hora, o carrinho velho do aparelho passaria pelo novo, e voltaria
      // sem o último item (ou com o que já foi tirado).
      return { itens, guardadoEm: Math.max(Date.now(), (atual.guardadoEm ?? 0) + 1) };
    });
  }, [setValor]);
  const avisoDaVoltaMostrado = useCallback(() => {
    setValor((atual) => (atual.itens.length === 0 && atual.pedidoDaMesa === true ? VAZIO : atual));
  }, [setValor]);
  // A marca de levado ao caixa também vai para o carrinho da tela, com a mesma
  // versão: se o navegador volta da página do caixa pela memória, sem recarregar,
  // a linha fixa já aparece (integração da rodada 314, menor da revisão).
  const marcarLevadoAoCaixaNaTela = useCallback(() => {
    setValor((atual) => (atual.itens.length > 0 && atual.levadoAoCaixa !== true ? { ...atual, levadoAoCaixa: true } : atual));
  }, [setValor]);
  const marca = { lancandoNa: valor.lancandoNa ?? null, levadoAoCaixa: valor.levadoAoCaixa === true };
  return { carrinho: valor.itens, setCarrinho, versao: valor.guardadoEm, volta, guardado, dono, marca, avisoDaVoltaMostrado, marcarLevadoAoCaixaNaTela };
}
