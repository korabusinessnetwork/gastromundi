// Ajuste 1 da revisão da rodada 295 (migration 20270412). O cancelamento da
// venda devolve ao estoque só o que as baixas da própria venda tiraram, e o
// banco acha essas baixas pela chave fixa da venda e do produto
// (chaveDaBaixa.js). A chave só é fixa quando quem baixa passa a venda:
// `baixarEstoque(produto, qtd, { vendaId: sale.id })`. Sem isso a chave é
// aleatória, o banco responde que não achou a baixa, e todo cancelamento do
// balcão e do celular manda conferir em vez de devolver: o saldo fica baixo a
// cada cancelamento, e o caixa ou o gerente conta e dá entrada com senha.
//
// A baixa do balcão e do celular é do PDV (useFinalizarPagamento.js), que é de
// outra frente: esta guarda falha enquanto ele não passar a venda, para o app
// desta rodada não ir para produção sem essa linha. A venda é `sale.id`, e não
// o `vendaId` que o checkout manda: o PDV rápido do celular não manda nenhum, e
// a venda dele ganha o id dentro do próprio hook.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { parse } from "@babel/parser";

const PDV = join(__dirname, "../../pdv/hooks/useFinalizarPagamento.js");

/** Cada chamada `baixarEstoque(...)` do arquivo, com a linha e os argumentos. */
function chamadasDaBaixa(fonte) {
  const ast = parse(fonte, { sourceType: "module", plugins: ["jsx"] });
  const achadas = [];
  (function visitar(no) {
    if (!no || typeof no !== "object") return;
    if (Array.isArray(no)) { no.forEach(visitar); return; }
    if (no.type === "CallExpression" && no.callee?.type === "Identifier" && no.callee.name === "baixarEstoque") {
      achadas.push({ linha: no.loc.start.line, argumentos: no.arguments });
    }
    for (const chave of Object.keys(no)) {
      if (chave !== "loc" && chave !== "start" && chave !== "end") visitar(no[chave]);
    }
  })(ast.program);
  return achadas;
}

/** O terceiro argumento é `{ vendaId: sale.id }` (com ou sem outras chaves). */
function passaAVenda(argumentos) {
  const opcoes = argumentos[2];
  if (opcoes?.type !== "ObjectExpression") return false;
  return opcoes.properties.some((p) => p.type === "ObjectProperty"
    && (p.key?.name === "vendaId" || p.key?.value === "vendaId")
    && p.value?.type === "MemberExpression"
    && p.value.object?.type === "Identifier" && p.value.object.name === "sale"
    && p.value.property?.type === "Identifier" && p.value.property.name === "id"
    && !p.value.computed);
}

describe("a baixa da venda do balcão e do celular leva a venda (rodada 295, ajuste 1)", () => {
  const chamadas = chamadasDaBaixa(readFileSync(PDV, "utf8"));

  it("o PDV baixa o estoque pela baixarEstoque (a guarda não ficou sem o que conferir)", () => {
    expect(chamadas.length).toBeGreaterThan(0);
  });

  it("toda baixa do PDV passa { vendaId: sale.id }, a venda que o cancelamento usa para achar a baixa", () => {
    const semAVenda = chamadas.filter((c) => !passaAVenda(c.argumentos)).map((c) => `useFinalizarPagamento.js:${c.linha}`);
    expect(
      semAVenda,
      "Quem integra a rodada 295: no laço das baixas de useFinalizarPagamento.js, troque "
        + "`baixarEstoque(prodId, qtdEstoque)` por `baixarEstoque(prodId, qtdEstoque, { vendaId: sale.id })`, "
        + "ajuste as asserções de useFinalizarPagamento.test.jsx para o terceiro argumento, e passe a dar a "
        + "venda do balcão e do celular como ligada à baixa (o cancelamento devolve, e a baixa atrasada da "
        + "fila não desconta depois do cancelamento) nos três lugares que hoje dizem o contrário: o parágrafo "
        + "da rodada 295 em docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md, a seção 1 do spec "
        + "specs/cancelar-venda-devolve-o-que-saiu.md e o cabeçalho da migration "
        + "supabase/migrations/20270412_estoque_devolve_o_que_saiu.sql.",
    ).toEqual([]);
  });
});
