import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { MIGRATIONS_DIR, migracoes, ultimaDefinicaoDe } from "@/test/migracoes";

/**
 * Guard da 20270428 (rodada 310, TD078): o Relatório e o retrato do Jarvas
 * desempatam os produtos mais vendidos que têm a mesma receita.
 *
 * O DEFEITO: a relatorio_vendas ordenava os mais vendidos só pela receita. Com
 * dois produtos de receita igual, a ordem entre eles seguia o plano da consulta, e
 * mudava de uma leitura para outra (visto na rodada 290); a lista cortada (os 5 do
 * Painel) mostrava um produto numa leitura e outro na seguinte. As formas de
 * pagamento com o mesmo total tinham o mesmo problema, e a lista por origem não
 * tinha ordem nenhuma.
 *
 * O que não pode se perder, na definição que vale (a última migration que cria a
 * função), para uma migration futura não tirar o desempate escondido:
 * - os mais vendidos: receita, depois quantidade (unidades), depois o nome e, no fim,
 *   o código do produto, no corte (a ORDER BY antes do LIMIT) e na lista (a ordem
 *   do jsonb_agg), as duas iguais;
 * - toda lista que a função devolve (jsonb_agg) diz a própria ordem;
 * - as formas de pagamento desempatam pelo id da forma, a origem pelo nome dela.
 *
 * E a 20270428 muda só isso: a definição anterior de cada função, com as trocas
 * listadas aqui, é igual à nova, letra por letra (assinatura, SECURITY INVOKER,
 * search_path, a conferência de estabelecimento, de permissão e de mensalidade do
 * retrato, e os números). A permissão de chamar é a de antes.
 *
 * Comportamento real em scripts/cenarios-banco/195-relatorio-vendas-desempate.sql.
 */

const NOME = "20270428_relatorio_vendas_desempate";
const CAMINHO = join(MIGRATIONS_DIR, `${NOME}.sql`);
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
const CRU = existsSync(CAMINHO) ? ler(`${NOME}.sql`) : "";
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (sql) => semComentario(sql).replace(/\s+/g, " ").trim();

const RELATORIO = "relatorio_vendas";
const RETRATO = "jarvas_retrato_do_negocio";

/** O CREATE da função, do cabeçalho até o $$; que fecha o corpo, como está no arquivo. */
function definicao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  if (inicio < 0) return "";
  const fim = sql.indexOf("\n$$;", inicio);
  return fim < 0 ? "" : sql.slice(inicio, fim + 4);
}

/** O texto da última migration ANTES da 20270428 que define a função. */
function anteriorA20270428(nome) {
  const re = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${nome}\\(`);
  const arquivo = migracoes().filter((f) => f < `${NOME}.sql` && re.test(ler(f))).at(-1);
  return arquivo ? ler(arquivo) : "";
}

/** Cada jsonb_agg( do texto, com o que vai dentro dos parênteses dele. */
function agregacoes(sql) {
  const saida = [];
  let pos = sql.indexOf("jsonb_agg(");
  while (pos >= 0) {
    let nivel = 0;
    let i = pos + "jsonb_agg".length;
    for (; i < sql.length; i++) {
      if (sql[i] === "(") nivel++;
      else if (sql[i] === ")" && --nivel === 0) break;
    }
    saida.push(sql.slice(pos, i + 1));
    pos = sql.indexOf("jsonb_agg(", i);
  }
  return saida;
}

// O que a 20270428 troca, e só isso. Cada troca acontece uma vez na definição anterior.
const TROCAS = {
  [RELATORIO]: [
    ["SELECT jsonb_agg(o) FROM (", "SELECT jsonb_agg(o ORDER BY o.total DESC, o.origem) FROM ("],
    ["SELECT jsonb_agg(m) FROM (", "SELECT jsonb_agg(m ORDER BY m.total DESC, m.metodo) FROM ("],
    ["         ORDER BY total DESC\n", "         ORDER BY total DESC, metodo\n"],
    ["SELECT jsonb_agg(t) FROM (", "SELECT jsonb_agg(t ORDER BY t.receita DESC, t.unidades DESC, t.nome, t.produto_id) FROM ("],
    ["         ORDER BY receita DESC\n", "         ORDER BY receita DESC, unidades DESC, nome, produto_id\n"],
  ],
  [RETRATO]: [
    ["'unidades', t.unidades, 'receita', t.receita) ORDER BY t.receita DESC, t.nome)",
      "'unidades', t.unidades, 'receita', t.receita) ORDER BY t.receita DESC, t.unidades DESC, t.nome, t.produto_id)"],
    ["                     ORDER BY receita DESC, nome\n", "                     ORDER BY receita DESC, unidades DESC, nome, produto_id\n"],
  ],
};

const DESEMPATE = "receita DESC, unidades DESC, nome, produto_id";

describe(`${NOME}: a migration existe, só reescreve as duas funções e avisa o vigia`, () => {
  it("existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(CRU.trim().split("\n").pop()).toBe(`SELECT public.vigia_aceitar('${NOME}');`);
  });

  it("só CREATE OR REPLACE das duas funções de leitura, com a permissão de antes: nada apaga, nada muda de dono, nenhuma regra de acesso", () => {
    const sql = normalizar(CRU);
    const criadas = [...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(/g)].map((m) => m[1]);
    expect(criadas).toEqual([RELATORIO, RETRATO]);
    expect(sql).not.toMatch(/\b(DROP|ALTER|TRUNCATE|DELETE|UPDATE|INSERT|POLICY|SECURITY DEFINER|OWNER)\b/i);
    const permissoes = [...sql.matchAll(/(GRANT|REVOKE)[^;]*;/g)].map((m) => m[0]);
    expect(permissoes).toEqual([
      "REVOKE ALL ON FUNCTION public.relatorio_vendas(timestamptz, timestamptz, integer, text) FROM PUBLIC, anon;",
      "GRANT EXECUTE ON FUNCTION public.relatorio_vendas(timestamptz, timestamptz, integer, text) TO authenticated;",
      "REVOKE ALL ON FUNCTION public.jarvas_retrato_do_negocio(timestamptz, integer, integer) FROM PUBLIC, anon;",
      "GRANT EXECUTE ON FUNCTION public.jarvas_retrato_do_negocio(timestamptz, integer, integer) TO authenticated;",
    ]);
  });
});

describe(`${NOME}: muda só a ordem`, () => {
  for (const nome of [RELATORIO, RETRATO]) {
    it(`${nome}: a definição anterior, com as trocas da ordem e nada mais, é igual à nova, letra por letra`, () => {
      const antes = definicao(anteriorA20270428(nome), nome);
      const depois = definicao(CRU, nome);
      expect(antes).not.toBe("");
      expect(depois).not.toBe("");
      let esperada = antes;
      for (const [de, para] of TROCAS[nome]) {
        expect(esperada.split(de).length - 1, de).toBe(1);
        esperada = esperada.replace(de, para);
      }
      expect(depois).toBe(esperada);
    });
  }
});

describe("a definição que vale desempata os mais vendidos e dá ordem a toda lista", () => {
  for (const nome of [RELATORIO, RETRATO]) {
    const corpo = () => normalizar(definicao(ultimaDefinicaoDe(nome), nome));

    it(`${nome}: os mais vendidos, no corte e na lista, por receita, quantidade, nome e código do produto`, () => {
      expect(corpo()).not.toBe("");
      // Toda ORDER BY que começa pela receita segue com o desempate inteiro.
      const pelaReceita = [...corpo().matchAll(/ORDER BY ((?:t\.)?receita DESC[^)]*?)(?=\)| LIMIT)/g)].map((m) => m[1].replace(/\bt\./g, ""));
      expect(pelaReceita).toEqual([DESEMPATE, DESEMPATE]);
      // O corte (antes do LIMIT) e a lista (o jsonb_agg) com a mesma regra.
      expect(corpo()).toMatch(new RegExp(`ORDER BY ${DESEMPATE} LIMIT `));
      expect(corpo()).toMatch(/jsonb_agg\([^;]*?ORDER BY t\.receita DESC, t\.unidades DESC, t\.nome, t\.produto_id\)/);
    });

    it(`${nome}: toda lista devolvida diz a própria ordem, e as formas de pagamento e a origem desempatam pelo próprio id`, () => {
      const listas = agregacoes(corpo());
      expect(listas.length).toBeGreaterThanOrEqual(5);
      for (const lista of listas) expect(lista, lista).toContain(" ORDER BY ");
      expect(corpo()).toMatch(/ORDER BY m\.total DESC, m\.metodo\)/);
      expect(corpo()).toMatch(/ORDER BY o\.total DESC, o\.origem\)/);
      expect(corpo()).not.toMatch(/ORDER BY (\w+\.)?total DESC(?!, (\w+\.)?(metodo|origem)\b)/);
    });
  }
});
