// Rodada 333 (migration 20270512): a chave das baixas do estoque é de cada
// estabelecimento (TD085), a nota fiscal e a planilha de estoque gravam na
// ordem do produto (TD090), e a entrada sem senha é só do gerente e do
// administrador ativos (TD037).
//
// Os cenários de banco (202) provam o comportamento num Postgres de verdade.
// Esta guarda prende o texto da definição que VALE de cada função (a da
// última migration que a define): uma migration futura que copie um corpo
// antigo, com a chave comum a todos os estabelecimentos, a nota na ordem dos
// itens ou a entrada aberta ao caixa, devolve o defeito sem erro nenhum.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { ultimaDefinicaoDe, migracoes, MIGRATIONS_DIR } from "@/test/migracoes";

/** O corpo da função, de `CREATE OR REPLACE FUNCTION` ao `$$;` que o fecha. */
function corpoDe(nome) {
  const texto = ultimaDefinicaoDe(nome);
  const inicio = texto.search(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${nome}\\b`));
  if (inicio < 0) return "";
  const abre = texto.indexOf("AS $$", inicio);
  const fecha = texto.indexOf("$$;", abre + 5);
  return abre < 0 || fecha < 0 ? "" : texto.slice(inicio, fecha);
}

/** Tira os comentários de linha do SQL, para a guarda ler só o código. */
const semComentarios = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

const GRAVAM_NA_TABELA = ["baixar_estoque", "baixar_estoque_subproduto", "entrada_estoque", "estoque_devolver_da_venda"];

describe("estoque_baixas_aplicadas, a chave por estabelecimento (TD085, rodada 333)", () => {
  it("a última migration que mexe na chave primária da tabela a deixa (tenant_id, op_id), com o estabelecimento obrigatório", () => {
    const daChave = migracoes().filter((f) => {
      const sql = semComentarios(readFileSync(join(MIGRATIONS_DIR, f), "utf8"));
      return /estoque_baixas_aplicadas[\s\S]{0,200}PRIMARY KEY|op_id\s+uuid\s+PRIMARY KEY/.test(sql)
        && sql.includes("estoque_baixas_aplicadas");
    });
    const ultima = semComentarios(readFileSync(join(MIGRATIONS_DIR, daChave.at(-1)), "utf8"));
    expect(daChave.at(-1)).toBe("20270512_estoque_chave_por_loja_e_importacoes_em_ordem.sql");
    expect(ultima).toMatch(/ADD CONSTRAINT estoque_baixas_aplicadas_pkey PRIMARY KEY \(tenant_id, op_id\)/);
    expect(ultima).toMatch(/ALTER TABLE public\.estoque_baixas_aplicadas ALTER COLUMN tenant_id SET NOT NULL/);
  });

  it.each(GRAVAM_NA_TABELA)("%s grava a chave com o estabelecimento (ON CONFLICT (tenant_id, op_id)), nunca na chave comum", (nome) => {
    const corpo = semComentarios(corpoDe(nome));
    expect(corpo, `${nome} sem definição`).not.toBe("");
    expect(corpo).toMatch(/ON CONFLICT \(tenant_id, op_id\)/);
    expect(corpo).not.toMatch(/ON CONFLICT \(op_id\)/);
  });

  it.each(GRAVAM_NA_TABELA)("%s só muda ou apaga a linha da chave deste estabelecimento", (nome) => {
    const corpo = semComentarios(corpoDe(nome));
    const comandos = corpo.match(/(UPDATE|DELETE FROM)\s+public\.estoque_baixas_aplicadas[\s\S]*?;/g) ?? [];
    for (const comando of comandos) {
      expect(comando, `${nome}: ${comando}`).toMatch(/tenant_id\s*=/);
    }
  });

  it("a baixa com a chave de outro estabelecimento não é mais recusada: a recusa da 20270412 saiu das duas baixas", () => {
    for (const nome of ["baixar_estoque", "baixar_estoque_subproduto"]) {
      expect(corpoDe(nome)).not.toContain("já é usada por outro estabelecimento");
    }
  });
});

describe("a nota fiscal e a planilha gravam o estoque na ordem do produto (TD090, rodada 333)", () => {
  it("a importar_nota_fiscal soma item por item na ordem do produto e, no mesmo produto, na ordem da nota", () => {
    const corpo = semComentarios(corpoDe("importar_nota_fiscal"));
    expect(corpo).toMatch(/jsonb_array_elements\(p_itens\) WITH ORDINALITY AS x\(e, n\)[\s\S]*?ORDER BY 1, x\.n\s+LOOP[\s\S]*?entrada_estoque\(/);
  });

  it("a importar_estoque confere a planilha inteira antes e grava na ordem do produto", () => {
    const corpo = semComentarios(corpoDe("importar_estoque"));
    const grava = corpo.indexOf("ORDER BY v_ids[s.i], s.i");
    expect(grava).toBeGreaterThan(0);
    // As recusas da planilha vêm antes da primeira gravação, e a trava da
    // linha (FOR UPDATE) e a gravação vêm depois da ordenação.
    expect(corpo.lastIndexOf("Um produto da planilha não é deste estabelecimento")).toBeLessThan(grava);
    expect(corpo.indexOf("FOR UPDATE")).toBeGreaterThan(grava);
    expect(corpo.indexOf("INSERT INTO public.estoque AS e")).toBeGreaterThan(grava);
    expect(corpo.indexOf("INSERT INTO public.estoque_ajustes")).toBeGreaterThan(grava);
  });
});

describe("a entrada sem senha é só da gestão ativa no cadastro (TD037, rodada 333)", () => {
  it("a entrada_estoque confere o cadastro antes de tudo, e não o cargo do token", () => {
    const corpo = semComentarios(corpoDe("entrada_estoque"));
    const inicio = corpo.indexOf("BEGIN");
    const primeiroIf = corpo.indexOf("IF ", inicio);
    expect(corpo.slice(primeiroIf, primeiroIf + 70)).toMatch(/^IF public\.gestao_ativa_no_cadastro\(\) IS NOT TRUE THEN/);
    expect(corpo).not.toMatch(/gastro_role/);
  });

  it("nenhum arquivo do app chama a entrada_estoque (a entrada da tela é a da senha, ajustar_estoque)", () => {
    const raiz = join(__dirname, "../../..");
    const chamadas = [];
    (function andar(pasta) {
      for (const nome of readdirSync(pasta)) {
        const caminho = join(pasta, nome);
        if (statSync(caminho).isDirectory()) { andar(caminho); continue; }
        if (!/\.(js|jsx|ts|tsx)$/.test(nome) || /\.test\.(js|jsx|ts|tsx)$/.test(nome)) continue;
        if (/\.rpc\(\s*["'`]entrada_estoque["'`]/.test(readFileSync(caminho, "utf8"))) chamadas.push(caminho.slice(raiz.length + 1));
      }
    })(raiz);
    expect(chamadas).toEqual([]);
  });
});
