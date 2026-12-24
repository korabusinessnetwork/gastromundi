import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270411 (ajuste da rodada 291): valor e quantidade de venda são
 * números de verdade, e o id da venda nova é o que o app gera (segundo ajuste).
 *
 * Em numeric, NaN é maior que qualquer número, e por isso passava pelas travas
 * "valor >= 0", "preco >= 0" e "qtd > 0" da 20270118. O que não pode se perder:
 * - as três travas, nos itens e nos pagamentos. A da quantidade é uma comparação
 *   só: abaixo de 1e309, o que barra NaN, infinito e o número enorme que derruba o
 *   relatório, e deixa passar tudo que o app consegue escrever;
 * - o que o app manda nunca esbarra nelas: venda paga não pode ser recusada;
 * - NOT VALID (o que já está gravado não impede a migration) e nenhuma VALIDATE,
 *   com espera curta pelo bloqueio das tabelas do caixa;
 * - nenhuma trava (CHECK) em `vendas`: ela é conferida em todo UPDATE, e impediria
 *   cancelar a venda antiga com valor ou id inválido. O id se confere por gatilho, só no
 *   INSERT, e a venda que já existe segue para a chave única ("ja_existia");
 * - o formato do id é o mesmo aqui, na consulta do dono e na leitura das vendas
 *   (src/features/caixa/dados/vendas.js);
 * - só isso: a registrar_venda_completa e as regras de acesso não mudam.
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

const FORMATO_DO_ID = "^[A-Za-z0-9_-]{1,64}$";
const CERTA = "SET lock_timeout = '5s'; "
  + "CREATE OR REPLACE FUNCTION public.venda_id_no_formato() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ "
  + `BEGIN IF NEW.id !~ '${FORMATO_DO_ID}' AND NOT EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id) THEN `
  + "RAISE EXCEPTION 'Venda com identificador inválido.' USING ERRCODE = 'check_violation'; "
  + "END IF; RETURN NEW; END; $$; "
  + "REVOKE ALL ON FUNCTION public.venda_id_no_formato() FROM PUBLIC, anon, authenticated; "
  + "CREATE OR REPLACE TRIGGER venda_id_no_formato BEFORE INSERT ON public.vendas "
  + "FOR EACH ROW EXECUTE FUNCTION public.venda_id_no_formato(); "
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
  it("a migration são o gatilho do id e as três travas, NOT VALID, com espera curta, e o aviso ao vigia", () => {
    expect(SQL).toBe(CERTA);
  });

  it("o formato do id é o mesmo no banco, na consulta do dono e na leitura das vendas", () => {
    expect(SQL).toContain(`NEW.id !~ '${FORMATO_DO_ID}'`);
    expect(readFileSync(join(RAIZ, "specs/forma-de-pagamento-estranha.md"), "utf8")).toContain(`WHERE id !~ '${FORMATO_DO_ID}'`);
    expect(readFileSync(join(RAIZ, "src/features/caixa/dados/vendas.js"), "utf8")).toContain(`const ID_NO_FORMATO = /${FORMATO_DO_ID}/;`);
  });

  // O id de quem vende sem internet nasce no aparelho e sobe horas depois: recusado, a
  // venda já paga ficaria presa na fila.
  it("os ids que o app e o delivery geram passam", () => {
    const formato = new RegExp(FORMATO_DO_ID);
    for (let i = 0; i < 100; i++) expect(crypto.randomUUID()).toMatch(formato);
    const doDelivery = readdirSync(PASTA).filter((f) => f.endsWith(".sql"))
      .flatMap((f) => [...readFileSync(join(PASTA, f), "utf8").matchAll(/v_venda := (.+);/g)].map((m) => m[1]));
    expect(new Set(doDelivery)).toEqual(new Set(["'dlv_' || replace(gen_random_uuid()::text, '-', '')"]));
    expect(`dlv_${crypto.randomUUID().replaceAll("-", "")}`).toMatch(formato);
  });

  it("o teto da quantidade fica acima do maior número que o JavaScript escreve", () => {
    const teto = SQL.match(/qtd < (1e\d+)/)[1];
    expect(Number(teto)).toBe(Infinity);
    expect(Number(teto.replace(/\d+$/, (n) => String(n - 1)))).toBeLessThan(Number.MAX_VALUE);
  });

  it("nenhuma migration depois desta tira as travas nem o gatilho", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /_e_numero|DROP CONSTRAINT[^;]*venda_(itens|pagamentos)_|venda_id_no_formato/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  it("entra na reaplicação dos cenários e está no schema de referência", () => {
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
    const schema = readFileSync(join(RAIZ, "supabase/schema.sql"), "utf8");
    for (const trava of ["venda_itens_preco_e_numero", "venda_itens_qtd_e_numero", "venda_pagamentos_valor_e_numero", "venda_id_no_formato"]) expect(schema).toContain(trava);
  });
});
