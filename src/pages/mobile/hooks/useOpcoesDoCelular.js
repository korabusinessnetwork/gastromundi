import { useEffect, useRef, useState } from "react";
import { useOpcoesDeVenda } from "@/features/pdv/hooks/useOpcoesDeVenda";
import {
  guardarCopiaDosGruposDeEscolha,
  lerCopiaDosGruposDeEscolha,
} from "@/features/cardapio/dados/copiaDosGruposDeEscolha";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";

/**
 * Grupos de escolha do celular do garçom: a carga do PDV (`useOpcoesDeVenda`)
 * mais a cópia guardada no aparelho para quando ela falha.
 *
 * Rodada 195, ajuste do C8. Sem os grupos não dá para saber quais produtos
 * pedem escolha, e o cardápio trava. Aberto sem internet isso tirava do garçom
 * o lançamento que vai para a fila offline. Agora:
 * - toda carga boa fica guardada no aparelho;
 * - se a carga falha e existe cópia deste estabelecimento, vale a cópia
 *   (`cargaOpcoes` "copia") e o cardápio fica liberado;
 * - sem cópia nenhuma, continua travado ("erro");
 * - depois de falhar, a carga é repetida sozinha quando a rede volta ou quando
 *   o garçom volta para o app. Enquanto ela repete, a cópia continua valendo.
 * Enquanto a primeira carga não termina, continua travado ("carregando"), como
 * antes: a cópia é para quando não dá para carregar, não para pular a carga.
 *
 * `combos` (rodada 315) são os da última carga boa desta tela, para conferir o pedido que
 * voltou do aparelho; com a cópia, ou com a carga que falhou, a conferência fica no que
 * depende só do produto (`useCatalogoDeAgora`).
 *
 * @param {{ redeOnline: boolean }} p
 * @returns {{ combos: object[], gruposPorProduto: object, cargaOpcoes: "carregando"|"ok"|"copia"|"erro", tentarCarregarOpcoes: () => void }}
 */
export function useOpcoesDoCelular({ redeOnline }) {
  const { combos, gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes } = useOpcoesDeVenda();

  // A cópia é lida quando a carga falha (no próprio render, para a faixa de
  // erro não piscar antes de a cópia entrar) e descartada quando uma carga dá
  // certo. Entre uma coisa e outra, a nova tentativa não volta a travar.
  const [copia, setCopia] = useState(null);
  const [cargaVista, setCargaVista] = useState(cargaOpcoes);
  if (cargaVista !== cargaOpcoes) {
    setCargaVista(cargaOpcoes);
    if (cargaOpcoes === "erro") setCopia(lerCopiaDosGruposDeEscolha());
    else if (cargaOpcoes === "ok") setCopia(null);
  }

  useEffect(() => {
    if (cargaOpcoes === "ok") guardarCopiaDosGruposDeEscolha(gruposPorProduto);
  }, [cargaOpcoes, gruposPorProduto]);

  const tentarRef = useRef(tentarCarregarOpcoes);
  tentarRef.current = tentarCarregarOpcoes;
  const falhou = cargaOpcoes === "erro";

  // O garçom voltou para o app (ou o tempo real voltou): tenta de novo.
  useEffect(() => {
    if (!falhou) return undefined;
    return aoVoltarParaOApp(() => tentarRef.current(), { intervaloMs: 0 });
  }, [falhou]);

  // A rede voltou: tenta de novo. Só na volta (de sem rede para com rede), e
  // não a cada falha com a rede ligada, senão a carga repetiria sem parar.
  const redeAnterior = useRef(redeOnline);
  useEffect(() => {
    const voltou = redeAnterior.current === false && redeOnline === true;
    redeAnterior.current = redeOnline;
    if (voltou && falhou) tentarRef.current();
  }, [redeOnline, falhou]);

  // `copia` só existe depois de uma falha e some na primeira carga boa.
  if (cargaOpcoes !== "ok" && copia) {
    return { combos, gruposPorProduto: copia, cargaOpcoes: "copia", tentarCarregarOpcoes };
  }
  return { combos, gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes };
}
