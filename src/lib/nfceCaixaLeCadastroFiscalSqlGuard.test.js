import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guarda da 20270310 (rodada 231, frente 2 do raio-x da nota fiscal de
 * 2026-12-20): o caixa lê o cadastro fiscal e o banco fiscal fechado.
 *
 * O que este guarda cobra no texto do SQL (não há Postgres no CI; o
 * comportamento real está em scripts/cenarios-banco/120-nfce-caixa-le-cadastro-fiscal.sql):
 * - S-1: o caixa do próprio estabelecimento lê itens_fiscal (a emitir-nfce lê
 *   o cadastro com a sessão de quem fechou a venda), só leitura;
 * - S-5: nfce_emitidas e nfce_inutilizacoes só para caixa, gerente e admin do
 *   próprio estabelecimento; a coluna xml continua legível para eles (a
 *   segunda via usa);
 * - S-12: anon sem privilégio nenhum nas quatro tabelas fiscais;
 * - S-7: authenticated sem UPDATE em proximo_numero, com UPDATE nas outras
 *   colunas;
 * - S-10: apagar_dados_estabelecimento é a vigente da 20270305 linha a linha,
 *   mais a leitura dos três ids de segredo antes da varredura e o DELETE deles
 *   em vault.secrets na mesma transação;
 * - nenhuma migration posterior desfaz nada disso.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270310_nfce_caixa_le_cadastro_fiscal";
const ESPELHO = "20270305_provedor_fiscal";
const CENARIO = join(RAIZ, "scripts", "cenarios-banco", "120-nfce-caixa-le-cadastro-fiscal.sql");
const TABELAS = ["itens_fiscal", "nfce_emitidas", "nfce_inutilizacoes", "tenant_fiscal_config"];

const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const lerCru = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? readFileSync(caminho, "utf8").replace(/\r/g, "") : "";
};
const migracoes = () => readdirSync(PASTA).filter((f) => f.endsWith(".sql")).map((f) => f.replace(/\.sql$/, "")).sort();
const posteriores = () => migracoes().filter((m) => m > NOME);

const CRU = lerCru(NOME);
const SQL = normalizar(semComentario(CRU));

/** A definição de apagar_dados_estabelecimento de um arquivo, crua (com comentários). */
function apagarDe(cru) {
  const inicio = cru.indexOf("CREATE OR REPLACE FUNCTION public.apagar_dados_estabelecimento(");
  if (inicio < 0) return "";
  const fim = cru.indexOf("$function$;", inicio);
  return fim < 0 ? "" : cru.slice(inicio, fim + "$function$;".length);
}

/** Uma regra de acesso desta migration, do CREATE POLICY ao `;`, normalizada. */
function regra(sql, nome, tabela) {
  const marca = `CREATE POLICY "${nome}" ON public.${tabela}`;
  const inicio = sql.indexOf(marca);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf(";", inicio) + 1);
}

const PAPEL = "(auth.jwt() -> 'app_metadata' ->> 'gastro_role')";
const TENANT = "tenant_id = public.tenant_atual_id()";

describe(`o caixa lê o cadastro fiscal e o banco fiscal fechado (${NOME})`, () => {
  it("a migration e o cenário de banco existem, e o cenário aplica a migration lida do arquivo", () => {
    expect(CRU).not.toBe("");
    expect(existsSync(CENARIO)).toBe(true);
    expect(readFileSync(CENARIO, "utf8")).toContain(`/supabase/migrations/${NOME}.sql`);
  });

  it("S-1: o caixa do próprio estabelecimento só lê itens_fiscal", () => {
    const r = regra(SQL, "itens_fiscal_select_caixa", "itens_fiscal");
    expect(SQL).toContain('DROP POLICY IF EXISTS "itens_fiscal_select_caixa" ON public.itens_fiscal;');
    expect(r).toBe(`CREATE POLICY "itens_fiscal_select_caixa" ON public.itens_fiscal FOR SELECT TO authenticated USING ( ${PAPEL} = 'caixa' AND ${TENANT} );`);
    // A gravação continua de gerente e admin: esta migration não mexe nela.
    expect(SQL).not.toMatch(/itens_fiscal_all_gerente_admin/);
    expect(SQL).not.toMatch(/ON public\.itens_fiscal FOR (ALL|INSERT|UPDATE|DELETE)/);
  });

  it("S-5: notas emitidas e inutilizações só para caixa, gerente e admin do próprio estabelecimento", () => {
    for (const [nome, tabela] of [["nfce_emitidas_select", "nfce_emitidas"], ["nfce_inutilizacoes_select", "nfce_inutilizacoes"]]) {
      expect(SQL).toContain(`DROP POLICY IF EXISTS "${nome}" ON public.${tabela};`);
      expect(regra(SQL, nome, tabela)).toBe(
        `CREATE POLICY "${nome}" ON public.${tabela} FOR SELECT USING ( ( ${PAPEL} IN ('caixa', 'gerente', 'admin') AND ${TENANT} ) OR public.is_super_admin() );`,
      );
    }
  });

  it("S-5: a coluna xml continua legível para quem lê a nota (a segunda via usa)", () => {
    expect(SQL).not.toMatch(/REVOKE[^;]*\(\s*[^)]*\bxml\b[^)]*\)\s*ON public\.nfce_emitidas/i);
    expect(SQL).not.toMatch(/REVOKE (ALL|SELECT)[^;]*ON public\.nfce_emitidas FROM [^;]*authenticated/i);
  });

  it("S-12: anon sem privilégio nenhum nas quatro tabelas fiscais", () => {
    for (const t of TABELAS) expect(SQL).toContain(`REVOKE ALL ON public.${t} FROM anon;`);
  });

  it("S-7: authenticated sem UPDATE, INSERT nem DELETE que mexa em proximo_numero, com UPDATE e INSERT nas outras colunas", () => {
    const revoga = SQL.indexOf("REVOKE UPDATE, INSERT, DELETE ON public.tenant_fiscal_config FROM authenticated;");
    const devolve = SQL.indexOf("GRANT UPDATE (%s) ON public.tenant_fiscal_config TO authenticated");
    expect(revoga).toBeGreaterThan(-1);
    expect(devolve).toBeGreaterThan(revoga);
    expect(SQL).toContain("WHERE a.attrelid = 'public.tenant_fiscal_config'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attname <> 'proximo_numero';");
    expect(SQL.indexOf("GRANT INSERT (%s) ON public.tenant_fiscal_config TO authenticated")).toBeGreaterThan(revoga);
    expect(SQL).toContain("REVOKE UPDATE (proximo_numero), INSERT (proximo_numero) ON public.tenant_fiscal_config FROM authenticated;");
    expect(SQL).not.toMatch(/GRANT (ALL|UPDATE|INSERT|DELETE) ON (TABLE )?public\.tenant_fiscal_config TO/i);
  });

  it("S-10: apagar_dados_estabelecimento é a da 20270305 linha a linha, mais o cofre do certificado", () => {
    const nova = apagarDe(CRU);
    const antiga = apagarDe(lerCru(ESPELHO));
    expect(nova).not.toBe("");
    expect(antiga).not.toBe("");
    // Tirando os dois trechos do cofre e a variável nova, sobra a vigente sem mudar uma linha.
    const semCofre = nova
      .replace("  v_segredos_nfce uuid[];\n", "")
      .replace(/ {2}-- ── Os segredos do certificado no cofre[\s\S]*?v_segredos_nfce := coalesce\(v_segredos_nfce, ARRAY\[\]::uuid\[\]\);\n\n/, "")
      .replace(/\n {2}-- ── O cofre: certificado, senha e CSC[\s\S]*?jsonb_build_object\('vault\.secrets', v_n\);\n/, "");
    expect(semCofre).toBe(antiga);
  });

  it("S-10: lê os ids antes da varredura e apaga do cofre depois dela, antes do cadastro, na mesma função", () => {
    const f = normalizar(semComentario(apagarDe(CRU)));
    const leIds = f.indexOf("SELECT array_remove(ARRAY[c.cert_secret_id, c.senha_secret_id, c.csc_secret_id], NULL) INTO v_segredos_nfce FROM public.tenant_certificado_fiscal c WHERE c.tenant_id = p_tenant_id;");
    const varredura = f.indexOf("v_pendentes := ARRAY(");
    const cofre = f.indexOf("DELETE FROM vault.secrets s WHERE s.id = ANY (v_segredos_nfce) OR s.name IN ('nfce_cert_a1_' || p_tenant_id::text, 'nfce_cert_senha_' || p_tenant_id::text, 'nfce_csc_' || p_tenant_id::text);");
    const cadastro = f.indexOf("DELETE FROM public.tenants WHERE id = p_tenant_id;");
    expect(leIds).toBeGreaterThan(-1);
    expect(varredura).toBeGreaterThan(leIds);
    expect(cofre).toBeGreaterThan(varredura);
    expect(cadastro).toBeGreaterThan(cofre);
    expect(f).toContain("v_contagem := v_contagem || jsonb_build_object('vault.secrets', v_n);");
  });

  it("S-10: a guarda da plataforma é IS NOT TRUE e só a plataforma chama", () => {
    const f = normalizar(semComentario(apagarDe(CRU)));
    expect(f).toContain("IF public.is_super_admin() IS NOT TRUE THEN");
    expect(f).not.toMatch(/IF NOT\s+(public\.)?is_super_admin/);
    expect(f).toContain("SECURITY DEFINER SET search_path TO 'public'");
    expect(SQL).toContain("REVOKE EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) FROM PUBLIC, anon;");
  });

  it("não mexe em coluna, não muda a escrita das notas e avisa o vigia no fim", () => {
    expect(SQL).not.toMatch(/ALTER TABLE/i);
    expect(SQL).not.toMatch(/nfce_emitidas_(insert|update)/);
    expect(SQL).not.toMatch(/\bBEGIN;|\bCOMMIT;/);
    expect(CRU.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("nenhuma migration posterior desfaz a frente", () => {
    for (const m of posteriores()) {
      const sql = normalizar(semComentario(lerCru(m)));
      for (const t of TABELAS) {
        expect(sql, m).not.toMatch(new RegExp(`GRANT [^;]* ON (TABLE )?public\\.${t} TO [^;]*\\banon\\b`, "i"));
      }
      expect(sql, m).not.toMatch(/GRANT (ALL|UPDATE|INSERT|DELETE)( PRIVILEGES)? ON (TABLE )?public\.tenant_fiscal_config TO [^;]*authenticated/i);
      expect(sql, m).not.toMatch(/GRANT (UPDATE|INSERT) \([^)]*\bproximo_numero\b[^)]*\) ON public\.tenant_fiscal_config/i);
      expect(sql, m).not.toMatch(/GRANT UPDATE \([^)]*\bproximo_numero\b[^)]*\) ON public\.tenant_fiscal_config/i);
      expect(sql, m).not.toMatch(/DROP POLICY (IF EXISTS )?"?itens_fiscal_select_caixa"?/i);
      if (/CREATE POLICY "?nfce_emitidas_select"?/.test(sql)) expect(sql, m).toMatch(/nfce_emitidas_select[^;]*IN \('caixa', 'gerente', 'admin'\)/);
      if (/CREATE POLICY "?nfce_inutilizacoes_select"?/.test(sql)) expect(sql, m).toMatch(/nfce_inutilizacoes_select[^;]*IN \('caixa', 'gerente', 'admin'\)/);
      if (apagarDe(lerCru(m))) expect(apagarDe(lerCru(m)), m).toMatch(/DELETE FROM vault\.secrets/);
    }
  });

  it("coluna nova em tenant_fiscal_config, numa migration posterior, vem com o UPDATE e o INSERT dela para authenticated", () => {
    // Desde a 20270310 o UPDATE e o INSERT são coluna a coluna: coluna nova sem GRANT fica
    // fora do salvar da tela do admin, calada.
    for (const m of posteriores()) {
      const sql = normalizar(semComentario(lerCru(m)));
      for (const c of sql.matchAll(/ALTER TABLE (?:ONLY )?public\.tenant_fiscal_config ADD COLUMN (?:IF NOT EXISTS )?(\w+)/gi)) {
        expect(sql, `${m}: ${c[1]}`).toMatch(new RegExp(`GRANT UPDATE \\([^)]*\\b${c[1]}\\b[^)]*\\) ON public\\.tenant_fiscal_config TO [^;]*authenticated`, "i"));
        expect(sql, `${m}: ${c[1]}`).toMatch(new RegExp(`GRANT INSERT \\([^)]*\\b${c[1]}\\b[^)]*\\) ON public\\.tenant_fiscal_config TO [^;]*authenticated`, "i"));
      }
    }
  });
});
