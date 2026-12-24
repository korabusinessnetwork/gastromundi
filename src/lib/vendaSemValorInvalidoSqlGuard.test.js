import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270411 (ajuste da rodada 291): valor e quantidade de venda são
 * números de verdade.
 *
 * Em numeric, NaN é maior que qualquer número, e por isso passava pelas travas
 * "valor >= 0", "preco >= 0" e "qtd > 0" da 20270118. O que não pode se perder:
 * - as três travas, nos itens e nos pagamentos. A da quantidade é uma comparação
 *   só: abaixo de 1e309, o que barra NaN, infinito e o número enorme que derruba o
 *   relatório, e deixa passar tudo que o app consegue escrever;
 * - o que o app manda nunca esbarra nelas: venda paga não pode ser recusada;
 * - NOT VALID (o que já está gravado não impede a migration) e nenhuma VALIDATE,
 *   com espera curta pelo bloqueio das tabelas do caixa;
 * - nada em `vendas`: ela já recusa o caixa, e uma trava nela impediria cancelar a
 *   venda antiga com valor inválido;
 * - só as travas: a registrar_venda_completa e as regras de acesso não mudam.
 *
 * Comportamento real em scripts/cenarios-banco/173-venda-sem-valor-invalido.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270411_venda_sem_valor_invalido";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const ler = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? normalizar(semComentario(readFileSync(caminho, "utf8"))) : "";
};
const SQL = ler(NOME);

const CERTA = "SET lock_timeout = '5s'; "
  + "ALTER TABLE public.venda_itens "
  + "DROP CONSTRAINT IF EXISTS venda_itens_preco_e_numero, DROP CONSTRAINT IF EXISTS venda_itens_qtd_e_numero, "
  + "ADD CONSTRAINT venda_itens_preco_e_numero CHECK (preco <> 'NaN'::numeric) NOT VALID, "
  + "ADD CONSTRAINT venda_itens_qtd_e_numero CHECK (qtd < 1e309) NOT VALID; "
  + "ALTER TABLE public.venda_pagamentos "
  + "DROP CONSTRAINT IF EXISTS venda_pagamentos_valor_e_numero, "
  + "ADD CONSTRAINT venda_pagamentos_valor_e_numero CHECK (valor <> 'NaN'::numeric) NOT VALID; "
  + "RESET lock_timeout; "
  + `SELECT public.vigia_aceitar('${NOME}');`;

describe(`valor e quantidade de venda são números de verdade (${NOME})`, () => {
  // O texto inteiro, sem comentário: cabe numa olhada, e qualquer coisa a mais ou a
  // menos (VALIDATE, trava em vendas, função recriada, regra de acesso) reprova.
  it("a migration são as três travas, NOT VALID, com espera curta, e o aviso ao vigia", () => {
    expect(SQL).toBe(CERTA);
  });

  it("o teto da quantidade fica acima do maior número que o JavaScript escreve", () => {
    const teto = SQL.match(/qtd < (1e\d+)/)[1];
    expect(Number(teto)).toBe(Infinity);
    expect(Number(teto.replace(/\d+$/, (n) => String(n - 1)))).toBeLessThan(Number.MAX_VALUE);
  });

  it("nenhuma migration depois desta tira as travas", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /_e_numero|DROP CONSTRAINT[^;]*venda_(itens|pagamentos)_/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  it("entra na reaplicação dos cenários e está no schema de referência", () => {
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
    const schema = readFileSync(join(RAIZ, "supabase/schema.sql"), "utf8");
    for (const trava of ["venda_itens_preco_e_numero", "venda_itens_qtd_e_numero", "venda_pagamentos_valor_e_numero"]) expect(schema).toContain(trava);
  });
});
