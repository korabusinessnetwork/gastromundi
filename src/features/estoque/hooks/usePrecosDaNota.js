import { useState, useEffect, useMemo, useCallback } from "react";
import { useCatalogo } from "@/context/AppContext";
import { listarEntradasDaNota, listarUltimasCompras } from "@/features/estoque/dados/compras";
import { buscarFichasTecnicas } from "@/features/relatorios/dados/relatorios";
import { salvarCadastroAdministrativo } from "@/features/admin/dados/administrativo";
import {
  compararPrecos, efeitoNasFichas, fatorContradizAUnidade, fatorFicouSemPreencher, aplicarNovosCustos,
} from "@/features/estoque/regras/precoDoIngrediente";

/** Lê o que esta nota gravou, as compras de antes e as fichas. `null` se algo falhar. */
async function lerParaComparar(notaId, produtoIds) {
  try {
    const [daNota, compras, fichas] = await Promise.all([
      listarEntradasDaNota(notaId), listarUltimasCompras(produtoIds), buscarFichasTecnicas(),
    ]);
    // A nota acabou de gravar estas entradas: vir vazio é leitura que falhou.
    if (daNota.error || compras.error || fichas.error || !daNota.data?.length) return null;
    return { daNota: daNota.data, compras: compras.data, fichas: fichas.data };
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

  // As fichas são uma lista só, gravada inteira. Relê na hora de gravar e troca
  // só o custo confirmado, para não apagar o que outra pessoa mudou enquanto
  // esta conferia.
  const atualizar = async () => {
    if (gravando || marcados.length === 0) return;
    setGravando(true);
    onGravando?.(true);
    setErroAoGravar(false);
    try {
      const { data: atuais, error } = await buscarFichasTecnicas();
      // Há prato confirmado, então a lista não pode ter voltado vazia. Com a
      // sessão vencida o banco responde "nenhuma linha", sem erro, e passar
      // isso adiante zeraria a tela da Ficha Técnica: salvar uma ficha lá
      // apagaria todas as outras.
      if (error || atuais.length === 0) throw error ?? new Error("releitura das fichas voltou vazia");
      const { fichas, atualizados, deFora, mudou } = aplicarNovosCustos(atuais, marcados);
      if (mudou) {
        const { error: recusa } = await salvarCadastroAdministrativo("fichas_tecnicas", fichas);
        if (recusa) throw recusa;
      }
      onFichasAtualizadas?.(fichas);
      setResultado({ atualizados, deFora });
    } catch {
      setErroAoGravar(true);
    } finally {
      setGravando(false);
      onGravando?.(false);
    }
  };

  return { comparacao, falhou, comparar, desmarcados, alternarPrato, marcados, atualizar, gravando, erroAoGravar, resultado };
}
