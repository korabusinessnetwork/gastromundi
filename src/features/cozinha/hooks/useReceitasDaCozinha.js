import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCatalogo, useSessao } from "@/context/AppContext";
import { produtosDoItem } from "@/features/cardapio/regras/acabou";
import { bancoSemAReceita, lerReceitas } from "@/features/cozinha/dados/receitas";
import { comboDoDelivery, receitasPorProduto } from "@/features/cozinha/regras/receita";
import { noPrazo } from "@/lib/dados/mudarConfig";
import { isErroDeRede } from "@/lib/offline/rede";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";

// Até aqui a espera não aparece: a leitura leva uma fração de segundo, e o botão que
// piscasse em todos os itens empurraria o Acabou bem na hora do toque.
const DEMORA_MS = 3000;
const SEM_RECEITA = new Map();
const NADA_LIDO = { situacao: "abrindo", receitas: SEM_RECEITA };

/**
 * As receitas do estabelecimento para a tela da Cozinha (rodada 346), iguais no
 * computador e no celular: uma leitura só por abertura, depois da fila, e qual item
 * está com a receita aberta. A que falhou é refeita ao tocar em Receita e quando a
 * internet volta, como a fila: a tela fica aberta o turno inteiro.
 *
 * `situacao`:
 * - "abrindo": ainda sem resposta, e a cozinha é como era, sem o botão;
 * - "indisponivel": o banco ainda não tem a função, idem;
 * - "carregando": está demorando, ou é a releitura da que falhou;
 * - "erro": não veio, e `semInternet` diz se foi a rede;
 * - "ok": o botão só aparece no item que tem receita.
 *
 * Fica só na memória, e vale para a pessoa e o estabelecimento que a pediram:
 * trocando qualquer um dos dois, o que estava aqui some na mesma hora, e a resposta
 * atrasada da leitura anterior é ignorada.
 *
 * @param {boolean} filaChegou - a primeira carga dos pedidos respondeu
 */
export function useReceitasDaCozinha(filaChegou) {
  const { tenant, loading, currentUser } = useSessao();
  const { products = [] } = useCatalogo();
  const tenantId = tenant?.id;
  const deQuem = `${tenantId}|${currentUser?.id}`;
  const [lido, setLido] = useState(NADA_LIDO);
  const [aberta, setAberta] = useState(null);
  const [liberada, setLiberada] = useState(false);
  const vez = useRef(0);
  const relendo = useRef(false);

  // A fila é relida ao longo do turno; a receita espera só a primeira.
  useEffect(() => { if (filaChegou) setLiberada(true); }, [filaChegou]);

  const ler = useCallback(async (demora) => {
    const minha = ++vez.current;
    const guardar = (novo) => { if (minha === vez.current) setLido({ receitas: SEM_RECEITA, ...novo, deQuem }); };
    const relogio = setTimeout(() => guardar({ situacao: "carregando" }), demora);
    const resposta = await noPrazo(lerReceitas(tenantId));
    clearTimeout(relogio);
    if (resposta?.data) guardar({ situacao: "ok", receitas: receitasPorProduto(resposta.data) });
    else if (bancoSemAReceita(resposta?.error)) guardar({ situacao: "indisponivel" });
    else guardar({ situacao: "erro", semInternet: isErroDeRede(resposta?.error) });
  }, [tenantId, deQuem]);

  // Ao recarregar a página, a tela aparece antes de o estabelecimento chegar.
  const pronta = liberada && !(loading && !tenantId);
  useEffect(() => {
    if (pronta) ler(DEMORA_MS);
    return () => { vez.current += 1; relendo.current = false; };
  }, [ler, pronta]);

  // Quando a internet volta, cada canal do tempo real avisa, todos juntos: a releitura é uma só.
  const lerDeNovo = useCallback(async () => {
    if (relendo.current) return;
    relendo.current = true;
    setLido({ situacao: "carregando", receitas: SEM_RECEITA, deQuem });
    try { await ler(0); } finally { relendo.current = false; }
  }, [ler, deQuem]);

  const { situacao, receitas, semInternet = false } = lido.deQuem === deQuem ? lido : NADA_LIDO;
  const falhou = situacao === "erro";
  useEffect(() => (falhou ? aoVoltarParaOApp(lerDeNovo) : undefined), [falhou, lerDeNovo]);

  const comReceita = useMemo(() => products.filter((p) => receitas.has(String(p.id))), [products, receitas]);

  /** Este item tem o que mostrar? Sem saber quais têm ficha, a janela é que diz. */
  const oferece = (item) => {
    if (situacao === "carregando" || falhou) return true;
    return situacao === "ok" && comReceita.length > 0 && (comboDoDelivery(item) || produtosDoItem(item, comReceita).length > 0);
  };

  return {
    situacao, receitas, semInternet, products, oferece,
    item: aberta?.deQuem === deQuem && situacao !== "abrindo" && situacao !== "indisponivel" ? aberta.item : null,
    abrir: (item) => { setAberta({ item, deQuem }); if (falhou) lerDeNovo(); },
    fechar: () => setAberta(null),
    tentarDeNovo: lerDeNovo,
  };
}
