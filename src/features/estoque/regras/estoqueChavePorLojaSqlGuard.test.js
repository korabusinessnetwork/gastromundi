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
    // Desde o ajuste da revisão (B-02), só o estabelecimento do token vem
    // antes: sem ele, o cadastro nem tem onde ser conferido.
    const corpo = semComentarios(corpoDe("entrada_estoque"));
    const inicio = corpo.indexOf("BEGIN");
    const primeiroIf = corpo.indexOf("IF ", inicio);
    const segundoIf = corpo.indexOf("IF ", corpo.indexOf("END IF;", primeiroIf));
    expect(corpo.slice(primeiroIf, primeiroIf + 70)).toMatch(/^IF public\.tenant_atual_id\(\) IS NULL THEN/);
    expect(corpo.slice(segundoIf, segundoIf + 70)).toMatch(/^IF public\.gestao_ativa_no_cadastro\(\) IS NOT TRUE THEN/);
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

// ── Ajuste da revisão da rodada 333 ──────────────────────────────────
const RAIZ = join(__dirname, "../../../..");
const MIGRACAO = "20270512_estoque_chave_por_loja_e_importacoes_em_ordem.sql";
const VOLTAR = "supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql";
const lerDaRaiz = (caminho) => {
  try { return readFileSync(join(RAIZ, caminho), "utf8").replace(/\r/g, ""); } catch { return ""; }
};

/** O primeiro e o segundo IF depois do BEGIN do corpo, sem os comentários. */
function ifsDoInicio(corpo) {
  const sem = semComentarios(corpo);
  const inicio = sem.indexOf("BEGIN");
  const primeiro = sem.indexOf("IF ", inicio);
  const segundo = sem.indexOf("IF ", sem.indexOf("END IF;", primeiro));
  return [sem.slice(primeiro, primeiro + 240), sem.slice(segundo, segundo + 240)];
}

describe("ajuste da revisão da rodada 333: o token sem estabelecimento é recusado com frase (B-02)", () => {
  it.each(["baixar_estoque", "baixar_estoque_subproduto", "entrada_estoque"])("%s confere o estabelecimento do token no primeiro IF, com a frase da recusa", (nome) => {
    const corpo = corpoDe(nome);
    const [primeiro] = ifsDoInicio(corpo);
    expect(primeiro).toMatch(/^IF public\.tenant_atual_id\(\) IS NULL THEN\s+RAISE EXCEPTION 'Este acesso não tem estabelecimento\. Saia e entre de novo para mexer no estoque\.'/);
  });

  it("a entrada_estoque confere o cadastro logo depois, antes da mensalidade e de qualquer gravação", () => {
    const [, segundo] = ifsDoInicio(corpoDe("entrada_estoque"));
    expect(segundo).toMatch(/^IF public\.gestao_ativa_no_cadastro\(\) IS NOT TRUE THEN/);
  });
});

describe("ajuste da revisão da rodada 333: a nota fiscal do desligado é recusada inteira (S-1)", () => {
  it("a importar_nota_fiscal confere o cadastro no primeiro IF, antes de gravar a nota, e continua com o acesso de quem chama", () => {
    const corpo = corpoDe("importar_nota_fiscal");
    const [primeiro] = ifsDoInicio(corpo);
    expect(primeiro).toMatch(/^IF public\.gestao_ativa_no_cadastro\(\) IS NOT TRUE THEN\s+RAISE EXCEPTION 'Só o gerente ou o administrador lança a nota fiscal de entrada\.'/);
    expect(corpo).toMatch(/SECURITY INVOKER/);
    expect(corpo).not.toMatch(/SECURITY DEFINER/);
  });

  it("a gravação direta em notas_fiscais, notas_fiscais_itens e estoque_entradas exige a gestão ativa no cadastro, por cima das regras de antes", () => {
    const sql = semComentarios(readFileSync(join(MIGRATIONS_DIR, MIGRACAO), "utf8"));
    for (const tabela of ["notas_fiscais", "notas_fiscais_itens", "estoque_entradas"]) {
      expect(sql).toContain(`CREATE POLICY ${tabela}_insert_so_gestao_ativa ON public.${tabela} AS RESTRICTIVE FOR INSERT TO authenticated\n  WITH CHECK (public.gestao_ativa_no_cadastro());`);
      expect(sql).toContain(`CREATE POLICY ${tabela}_update_so_gestao_ativa ON public.${tabela} AS RESTRICTIVE FOR UPDATE TO authenticated\n  USING (public.gestao_ativa_no_cadastro()) WITH CHECK (public.gestao_ativa_no_cadastro());`);
      expect(sql).toContain(`CREATE POLICY ${tabela}_delete_so_gestao_ativa ON public.${tabela} AS RESTRICTIVE FOR DELETE TO authenticated\n  USING (public.gestao_ativa_no_cadastro());`);
    }
  });
});

describe("ajuste da revisão da rodada 333: a planilha da função de servidor grava na ordem do produto (B-01)", () => {
  it("a importar-dados monta os lotes do estoque da lista na ordem do produto, e não da ordem da planilha", () => {
    const funcao = lerDaRaiz("supabase/functions/importar-dados/index.ts");
    expect(funcao).toMatch(/import \{[^}]*\bemOrdemDoProduto\b[^}]*\} from "\.\.\/\.\.\/\.\.\/src\/features\/importacao\/regras\/plano\.js"/);
    expect(funcao).toMatch(/const definir = emOrdemDoProduto\(plano\.definir\);[\s\S]*?definir\.slice\(i, i \+ LOTE\)[\s\S]*?\.from\("estoque"\)\.upsert\(lote/);
    expect(funcao).not.toMatch(/plano\.definir\.slice\(/);
  });
});

describe("ajuste da revisão da rodada 333: o voltar atrás é uma execução só, que não para a baixa (A-1)", () => {
  const voltar = lerDaRaiz(VOLTAR);
  const codigo = semComentarios(voltar);

  it("o roteiro existe, numa transação só, e o cabeçalho da migration e o spec apontam para ele", () => {
    expect(voltar).not.toBe("");
    const linhas = codigo.split("\n").map((l) => l.trim()).filter(Boolean);
    expect(linhas[0]).toBe("BEGIN;");
    expect(linhas.at(-1)).toBe("COMMIT;");
    expect(codigo.match(/^(BEGIN|COMMIT|ROLLBACK);$/gm)).toEqual(["BEGIN;", "COMMIT;"]);
    expect(readFileSync(join(MIGRATIONS_DIR, MIGRACAO), "utf8")).toContain(VOLTAR);
    expect(lerDaRaiz("specs/estoque-chave-por-loja-e-importacoes-em-ordem.md")).toContain(VOLTAR);
  });

  it("na ordem: confere a chave em dois estabelecimentos, cria o índice único da chave sozinha, reaplica os corpos e só então troca a chave", () => {
    const confere = codigo.search(/GROUP BY b\.op_id\s+HAVING count\(DISTINCT b\.tenant_id\) > 1/);
    const indice = codigo.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS estoque_baixas_aplicadas_op_id_voltar\n  ON public.estoque_baixas_aplicadas (op_id);");
    const corpos = codigo.indexOf("CREATE OR REPLACE FUNCTION public.baixar_estoque(");
    const troca = codigo.indexOf("PRIMARY KEY USING INDEX estoque_baixas_aplicadas_op_id_voltar");
    expect(confere).toBeGreaterThan(0);
    expect(indice).toBeGreaterThan(confere);
    expect(corpos).toBeGreaterThan(indice);
    expect(troca).toBeGreaterThan(codigo.lastIndexOf("CREATE OR REPLACE FUNCTION"));
    expect(codigo.lastIndexOf("DROP CONSTRAINT")).toBeLessThan(troca);
    expect(codigo.lastIndexOf("DROP CONSTRAINT")).toBeGreaterThan(codigo.lastIndexOf("CREATE OR REPLACE FUNCTION"));
  });

  it.each([
    ["baixar_estoque", "20270412_estoque_devolve_o_que_saiu.sql"],
    ["baixar_estoque_subproduto", "20270412_estoque_devolve_o_que_saiu.sql"],
    ["estoque_devolver_da_venda", "20270412_estoque_devolve_o_que_saiu.sql"],
    ["entrada_estoque", "20270216_estoque_de_subproduto_e_mensalidade.sql"],
    ["importar_estoque", "20270211_estoque_com_autorizacao.sql"],
    ["importar_nota_fiscal", "20261124_importar_nota_fiscal_atomica.sql"],
  ])("a %s do voltar atrás é a de antes, letra por letra (%s)", (nome, origem) => {
    const corpoEm = (texto) => {
      const inicio = texto.search(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${nome}\\b`));
      if (inicio < 0) return "";
      const abre = texto.indexOf("AS $$", inicio);
      return texto.slice(inicio, texto.indexOf("$$;", abre + 5));
    };
    const antes = corpoEm(readFileSync(join(MIGRATIONS_DIR, origem), "utf8").replace(/\r/g, ""));
    expect(antes).not.toBe("");
    expect(corpoEm(voltar)).toBe(antes);
  });
});

describe("ajuste da revisão da rodada 333: a migration diz quando aplicar (o menor da revisão)", () => {
  it("o cabeçalho manda aplicar fora do horário de movimento e diz o que acontece com a baixa que começa durante ela", () => {
    const cabecalho = readFileSync(join(MIGRATIONS_DIR, MIGRACAO), "utf8").split("\n").filter((l) => l.startsWith("--")).join("\n");
    expect(cabecalho).toMatch(/fora do horário de movimento/);
    expect(cabecalho).toMatch(/Estoque não descontado/);
  });
});
