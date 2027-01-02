import { useState } from "react";
import { listarItensDoProdutoNaNota, listarUltimasCompras } from "@/features/estoque/dados/compras";
import { custoPelaCompra, linhaComFatorSuspeito, precoPorUnidade, ultimaCompra } from "@/features/estoque/regras/precoDoIngrediente";
import { labelEstoque } from "@/utils/conversaoUnidades";
import { rotuloDiaBR } from "@/utils/datas";

/** O custo que o sistema põe no campo; vazio quando não dá para ter certeza dele. */
const custoSugerido = (unidade, { produto, compra, suspeita }) => {
  const custo = suspeita ? null : custoPelaCompra(unidade, produto, compra.preco);
  return custo === null ? "" : String(custo);
};

/**
 * A última compra do produto e a linha da nota que põe o preço dela em dúvida.
 * `null` quando ele nunca foi comprado por nota; lança se a leitura falhar.
 */
async function lerUltimaCompra(produto) {
  const { data, error } = await listarUltimasCompras([produto.id]);
  if (error) throw error;
  const compra = ultimaCompra(data);
  if (!compra) return null;
  // A nota foi apagada: não sobrou unidade nem fator para conferir.
  if (!compra.notaId) return { produto, compra, suspeita: null };
  const itens = await listarItensDoProdutoNaNota(compra.notaId, produto.id);
  // A compra veio desta nota, então vir vazio é leitura que falhou.
  if (itens.error || !itens.data?.length) throw itens.error ?? new Error("itens da nota voltaram vazios");
  return { produto, compra, suspeita: linhaComFatorSuspeito(itens.data, produto) };
}

const emNumero = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false });

/** Por que o custo ficou vazio, com o preço como está na nota: o da unidade do estoque pode sair mil vezes errado. */
function fraseDaSuspeita({ unidadeXml, fator, preco }, produto) {
  return `${precoPorUnidade(preco, unidadeXml || "unidade")} na nota. O estoque é em “${labelEstoque(produto)}” e o fator de conversão da nota ficou ${emNumero(fator)}, por isso o custo não veio preenchido.`;
}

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
    const lida = await lerUltimaCompra(produto).catch(() => ({ falhou: true }));
    if (!lida) return;
    setCompras((c) => ({ ...c, [uid]: lida }));
    if (lida.falhou) return;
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
    const { produto, compra, suspeita } = lida;
    const inicio = `Última compra em ${rotuloDiaBR(compra.data)}:`;
    const nome = String(unidade ?? "").trim();
    if (suspeita) return `${inicio} ${fraseDaSuspeita(suspeita, produto)} Digite o custo${nome ? ` de 1 ${nome}` : ""}.`;
    const frase = `${inicio} ${precoPorUnidade(compra.preco, labelEstoque(produto))}.`;
    if (custoSugerido(unidade, lida) !== "" || !nome) return frase;
    return `${frase} O sistema não sabe converter, digite o custo de 1 ${nome}.`;
  };

  return { preencherCusto, mudarUnidade, recadoDaCompra };
}
