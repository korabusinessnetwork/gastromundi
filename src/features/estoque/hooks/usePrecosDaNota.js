import { useState, useEffect, useMemo, useCallback } from "react";
import { useCatalogo, useSessao } from "@/context/AppContext";
import { listarEntradasDaNota, listarUltimasCompras } from "@/features/estoque/dados/compras";
import { buscarFichasTecnicas } from "@/features/relatorios/dados/relatorios";
import { mudarCadastro } from "@/features/admin/dados/administrativo";
import { estabelecimentoDaSessao } from "@/features/admin/dados/leituraConferida";
import {
  compararPrecos, efeitoNasFichas, fatorContradizAUnidade, fatorFicouSemPreencher, aplicarNovosCustos,
} from "@/features/estoque/regras/precoDoIngrediente";

/** Lê o que esta nota gravou, as compras de antes e as fichas. `null` se algo falhar. */
async function lerParaComparar(notaId, produtoIds) {
  try {
    // O custo só pode ser gravado no estabelecimento em que foi comparado.
    const estabelecimento = await estabelecimentoDaSessao();
    const [daNota, compras, fichas] = await Promise.all([
      listarEntradasDaNota(notaId), listarUltimasCompras(produtoIds), buscarFichasTecnicas(),
    ]);
    // A nota acabou de gravar estas entradas: vir vazio é leitura que falhou.
    if (daNota.error || compras.error || fichas.error || !daNota.data?.length) return null;
    return { daNota: daNota.data, compras: compras.data, fichas: fichas.data, estabelecimento };
  } catch {
    return null;
  }
}

/**
 * O que mudou de preço na nota que acabou de entrar e o custo dos pratos que
 * usam esses ingredientes (rodada 233). Nada é gravado sem `atualizar()`.
 *
 * @param {object} dados
 * @param {string} dados.notaId
 * @param {object[]} dados.itens - itens da nota vinculados a produto
 * @param {(fichas: object[]) => void} [dados.onFichasAtualizadas]
 * @param {(gravando: boolean) => void} [dados.onGravando] - quem tem botão que tira o quadro da tela espera a gravação
 */
export function usePrecosDaNota({ notaId, itens, onFichasAtualizadas, onGravando }) {
  const { products } = useCatalogo();
  const { tenant } = useSessao();
  const [lido, setLido] = useState(null);
  const [falhou, setFalhou] = useState(false);
  const [desmarcados, setDesmarcados] = useState(() => new Set());
  const [gravando, setGravando] = useState(false);
  const [erroAoGravar, setErroAoGravar] = useState(false);
  const [resultado, setResultado] = useState(null);

  const comparar = useCallback(async () => {
    setFalhou(false);
    const dados = await lerParaComparar(notaId, [...new Set(itens.map((i) => i.produto.id))]);
    setLido(dados);
    setFalhou(!dados);
  }, [notaId, itens]);
  useEffect(() => { comparar(); }, [comparar]);

  const comparacao = useMemo(() => {
    if (!lido) return null;
    const produtosEmDuvida = new Set(itens.filter(fatorContradizAUnidade).map((i) => i.produto.id));
    const unidadesSemFator = new Map(itens.filter(fatorFicouSemPreencher).map((i) => [i.produto.id, i.unidadeXml]));
    const precos = compararPrecos({ notaId, ...lido, produtos: products, produtosEmDuvida, unidadesSemFator });
    return { precos, fichas: lido.fichas, ...efeitoNasFichas({ itens: precos, fichas: lido.fichas, produtos: products }) };
  }, [lido, itens, notaId, products]);

  const alternarPrato = (fichaId) => setDesmarcados((atual) => {
    const novo = new Set(atual);
    if (!novo.delete(fichaId)) novo.add(fichaId);
    return novo;
  });
  const marcados = (comparacao?.pratos ?? []).filter((p) => !desmarcados.has(p.fichaId));

  // Troca só o custo confirmado, sobre as fichas que estão no banco agora: o que
  // outra pessoa mudou enquanto esta conferia fica (`mudarCadastro`). Há prato
  // confirmado, então a lista voltar vazia é leitura que falhou (sessão vencida),
  // e passar isso adiante zeraria a tela da Ficha Técnica.
  const atualizar = async () => {
    if (gravando || marcados.length === 0) return;
    setGravando(true);
    onGravando?.(true);
    setErroAoGravar(false);
    const { data, error } = await mudarCadastro("fichas_tecnicas", {
      tenantId: tenant?.id,
      daCarga: lido.estabelecimento,
      tinhaItens: true,
      mudar: (atuais) => {
        const { fichas, ...resto } = aplicarNovosCustos(atuais, marcados);
        return { lista: fichas, ...resto };
      },
    });
    if (error) {
      setErroAoGravar(true);
    } else {
      onFichasAtualizadas?.(data.lista);
      setResultado({ atualizados: data.atualizados, deFora: data.deFora });
    }
    setGravando(false);
    onGravando?.(false);
  };

  return { comparacao, falhou, comparar, desmarcados, alternarPrato, marcados, atualizar, gravando, erroAoGravar, resultado };
}
