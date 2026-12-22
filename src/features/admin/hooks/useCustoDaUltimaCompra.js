import { useState } from "react";
import { listarUltimasCompras } from "@/features/estoque/dados/compras";
import { custoPelaCompra, precoPorUnidade, ultimaCompra } from "@/features/estoque/regras/precoDoIngrediente";
import { labelEstoque } from "@/utils/conversaoUnidades";
import { rotuloDiaBR } from "@/utils/datas";

/** O custo que o sistema põe no campo; vazio quando a unidade não converte com certeza. */
const custoSugerido = (unidade, { produto, compra }) => {
  const custo = custoPelaCompra(unidade, produto, compra.preco);
  return custo === null ? "" : String(custo);
};

/**
 * O custo da última compra ao escolher um ingrediente do estoque (rodada 233).
 * A compra fica aqui, pela identidade da linha, e nunca dentro da ficha: o que
 * vai para o banco é só o custo, que a pessoa pode trocar.
 *
 * @param {(mudar: (form: object|null) => object|null) => void} setForm
 */
export function useCustoDaUltimaCompra(setForm) {
  const [compras, setCompras] = useState({});

  const mudarLinha = (uid, mudar) => setForm((f) => f && {
    ...f, ingredientes: f.ingredientes.map((ing) => (ing.uid === uid ? mudar(ing) : ing)),
  });

  const preencherCusto = async (uid, produto) => {
    const { data, error } = await listarUltimasCompras([produto.id]).catch((e) => ({ data: null, error: e }));
    if (error) { setCompras((c) => ({ ...c, [uid]: { falhou: true } })); return; }
    const compra = ultimaCompra(data);
    if (!compra) return;
    const lida = { produto, compra };
    setCompras((c) => ({ ...c, [uid]: lida }));
    // Só preenche o campo vazio: a pessoa pode ter digitado antes de a resposta chegar.
    mudarLinha(uid, (ing) => (String(ing.custoUnit ?? "") === "" ? { ...ing, custoUnit: custoSugerido(ing.unidade, lida) } : ing));
  };

  // O custo é por unidade: trocar a unidade com o custo que o sistema pôs
  // deixaria o preço da grama valendo para o quilo. O digitado não muda.
  const mudarUnidade = (uid, unidade) => mudarLinha(uid, (ing) => {
    const lida = compras[uid];
    const doSistema = lida?.compra && String(ing.custoUnit ?? "") === custoSugerido(ing.unidade, lida);
    return { ...ing, unidade, custoUnit: doSistema ? custoSugerido(unidade, lida) : ing.custoUnit };
  });

  /** A frase abaixo da linha, ou `null` quando não há o que dizer. */
  const recadoDaCompra = ({ uid, unidade }) => {
    const lida = compras[uid];
    if (!lida) return null;
    if (lida.falhou) return "Não deu para buscar a última compra. Digite o custo.";
    const { produto, compra } = lida;
    const frase = `Última compra em ${rotuloDiaBR(compra.data)}: ${precoPorUnidade(compra.preco, labelEstoque(produto))}.`;
    const nome = String(unidade ?? "").trim();
    if (custoSugerido(unidade, lida) !== "" || !nome) return frase;
    return `${frase} O sistema não sabe converter, digite o custo de 1 ${nome}.`;
  };

  return { preencherCusto, mudarUnidade, recadoDaCompra };
}
