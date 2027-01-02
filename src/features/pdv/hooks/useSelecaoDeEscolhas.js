import { useState, useMemo } from "react";
import { resolverOpcoes, regraValida } from "@/features/cardapio/dados/gruposEscolha";
import { precoComEscolhas } from "@/features/cardapio/regras/combos";
import { produtoAcabou } from "@/features/cardapio/regras/categoriasProduto";

/**
 * A seleção de um item com grupos de escolha (combo flexível ou produto com
 * seleção), a MESMA no seletor do computador e na folha de escolhas do
 * celular. Saiu de dentro do SeletorEscolhas (rodada 195) para o celular não
 * ter uma segunda cópia das regras: escolha única troca de opção, o teto do
 * grupo conta unidades, a obrigatória trava o confirmar e o total sai da
 * mesma conta que monta o item do carrinho.
 */

/** Quantas unidades foram escolhidas num grupo. */
export const unidadesEscolhidas = (qtds) => Object.values(qtds ?? {}).reduce((t, n) => t + n, 0);

// Teto de unidades do grupo. Máximo 0 é SEM LIMITE (é como se cadastra
// "quantos sabores quiser"), e virar Infinity aqui faz toda a aritmética
// abaixo — cota cheia, opção bloqueada, "escolha única" — continuar valendo
// sem um `if` de caso especial em cada uma.
export const tetoDoGrupo = (grupo) => {
  const max = Math.max(0, Number(grupo?.maximo ?? 1) || 0);
  return max === 0 ? Infinity : max;
};

/**
 * O que foi escolhido e ainda está entre as opções do grupo. O catálogo muda
 * com a janela aberta (a cozinha avisa que o sabor acabou, rodada 231), e a
 * opção que saiu da lista não pode contar como feita nem ocupar vaga.
 */
function soAsDisponiveis(qtds, opcoes) {
  const ids = new Set(opcoes.map((o) => String(o.produtoId)));
  return Object.fromEntries(Object.entries(qtds ?? {}).filter(([id]) => ids.has(id)));
}

/** A frase das opções escolhidas que saíram da lista com a janela aberta, ou "". */
function avisoDasQueSairam(qtds, disponiveis, products) {
  return Object.keys(qtds ?? {})
    .filter((id) => !(id in disponiveis))
    .map((id) => {
      const produto = products.find((p) => String(p.id) === id);
      const motivo = produtoAcabou(produto) ? "acabou" : "não está mais à venda";
      return `${produto?.name ?? "Uma opção"} ${motivo} e saiu das escolhas.`;
    })
    .join(" ");
}

/**
 * `avisos` traz, por grupo, a frase do que saiu da lista depois de escolhido.
 * Ela some quando a pessoa mexe no grupo, ou quando a opção volta. `avisoGeral`
 * junta todas, para a tela repetir ao lado do botão de adicionar: no grupo
 * opcional ele continua liberado, e o aviso pode ter rolado para fora da vista.
 *
 * @param {{ grupos: object[], products: object[], precoBase: number }} params
 * @returns {{ gruposResolvidos: object[], selecao: object[], avisos: string[], avisoGeral: string, alterar: Function, escolhas: object[], total: number, podeConfirmar: boolean }}
 */
export function useSelecaoDeEscolhas({ grupos = [], products = [], precoBase = 0 }) {
  // opções resolvidas por grupo, uma vez
  const gruposResolvidos = useMemo(
    () => grupos.map((g) => ({ ...g, opcoes: resolverOpcoes(g, products) })),
    [grupos, products],
  );

  // Seleção: por grupo, quantas unidades de cada opção. Era uma lista de
  // ids (marcado/desmarcado), o que impedia pedir a MESMA opção duas vezes
  // — o "double cheddar" não tinha como ser lançado. O carrinho e a baixa
  // de estoque já sabiam somar `qtd`; só a escolha não deixava passar de 1.
  const [marcadas, setMarcadas] = useState(() => grupos.map(() => ({})));

  // O que vale é o que ainda está à venda: é daqui que saem o mínimo, o teto,
  // o preço e o que a tela pinta como escolhido.
  const selecao = useMemo(
    () => gruposResolvidos.map((g, gi) => soAsDisponiveis(marcadas[gi], g.opcoes)),
    [gruposResolvidos, marcadas],
  );
  const avisos = selecao.map((disponiveis, gi) => avisoDasQueSairam(marcadas[gi], disponiveis, products));

  const alterar = (gi, produtoId, passo) => {
    setMarcadas((prev) => {
      const g = gruposResolvidos[gi];
      const max = tetoDoGrupo(g);
      const atual = soAsDisponiveis(prev[gi], g.opcoes);
      const chave = String(produtoId);
      const qtd = atual[chave] ?? 0;

      // Escolha única: clicar troca de opção em vez de somar — é o que o
      // operador espera de "qual hambúrguer?".
      if (max === 1) {
        const nova = qtd > 0 ? {} : { [chave]: 1 };
        return prev.map((s, i) => (i === gi ? nova : s));
      }

      const proxima = qtd + passo;
      if (proxima < 0) return prev;
      if (passo > 0 && unidadesEscolhidas(atual) >= max) return prev;

      const nova = { ...atual };
      if (proxima === 0) delete nova[chave];
      else nova[chave] = proxima;
      return prev.map((s, i) => (i === gi ? nova : s));
    });
  };

  // escolhas achatadas no formato do carrinho
  const escolhas = useMemo(() => {
    const out = [];
    gruposResolvidos.forEach((g, gi) => {
      for (const [id, qtd] of Object.entries(selecao[gi] ?? {})) {
        const op = g.opcoes.find((o) => String(o.produtoId) === String(id));
        if (op && qtd > 0) {
          out.push({
            produtoId: op.produtoId,
            nome: op.nome,
            qtd,
            preco: Number(op.preco) || 0,
            // O grupo e a regra viajam com a escolha: é o que deixa o
            // carrinho cobrar "a mais cara" dentro do grupo de sabores e
            // somar a borda, e o que faz a comanda de hoje continuar
            // explicando o próprio preço se o dono mexer no grupo amanhã.
            grupoId: g.id ?? `g${gi}`,
            regra: regraValida(g.regraPreco),
          });
        }
      }
    });
    return out;
  }, [gruposResolvidos, selecao]);

  // A MESMA conta que monta o item do carrinho (regras/combos.js). Somar
  // aqui por fora era o que deixava o modal prometer um total e a linha
  // da comanda cobrar outro assim que a regra do grupo deixasse de ser soma.
  const total = useMemo(
    () => precoComEscolhas(precoBase, escolhas),
    [precoBase, escolhas],
  );

  // todas as escolhas obrigatórias satisfeitas?
  const podeConfirmar = gruposResolvidos.every((g, gi) => unidadesEscolhidas(selecao[gi]) >= (g.minimo ?? 0));

  return {
    gruposResolvidos, selecao, avisos, avisoGeral: avisos.filter(Boolean).join(" "), alterar, escolhas, total, podeConfirmar,
  };
}
