import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { ROLES } from "@/constants/roles";

/**
 * Guard da 20270425 (rodada 312): só quem tem a permissão Relatórios libera o
 * Relatório para o Caixa. Decisão do dono (2026-12-26).
 *
 * O cadeado do Relatório conferia a senha pela verificar_senha_admin, que só
 * pergunta se o usuário digitado é gerente ou administrador ativo da loja. A
 * verificar_senha_relatorio é dela, só do cadeado: o ramo do usuário da
 * verificar_senha_admin vigente, com a mesma tabela de tentativas, o mesmo
 * bloqueio e a mesma recusa, e mais a leitura da permissão Relatórios do
 * cadastro, como o app calcula (a do funcionário, senão a do cargo nesta loja,
 * senão o padrão do cargo). A verificar_senha_admin, que o cancelamento, a
 * sangria e o estoque usam, não muda.
 *
 * Comportamento real em scripts/cenarios-banco/196-relatorio-so-quem-tem-a-permissao.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270425_relatorio_so_quem_tem_a_permissao";
const DIR = join(RAIZ, "supabase", "migrations");
const CAMINHO = join(DIR, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");
const normalizar = (sql) => sql.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();

const ASSINATURA = "public.verificar_senha_relatorio(text, text)";
const CABECALHO = normalizar(`CREATE OR REPLACE FUNCTION public.verificar_senha_relatorio(
  p_usuario text,
  p_senha text
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$`);

/** O corpo da função nova, do CREATE ao fim do $$. */
const corpoDe = (sql, nome) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  if (inicio < 0) return "";
  const abre = sql.indexOf("AS $$", inicio);
  const fim = sql.indexOf("$$;", abre + 5);
  return sql.slice(inicio, fim < 0 ? undefined : fim + 3);
};
const CORPO = normalizar(corpoDe(SQL, "verificar_senha_relatorio"));

/** A última migration que define cada função, e o corpo dela ali. */
function definicoesVigentes(excluir) {
  const arquivos = readdirSync(DIR).filter((n) => n.endsWith(".sql") && n !== excluir).sort();
  const vigentes = new Map();
  for (const arquivo of arquivos) {
    const sql = semComentario(readFileSync(join(DIR, arquivo), "utf8").replace(/\r/g, ""));
    for (const m of sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\s*\(/g)) {
      const abre = /AS (\$\w*\$)/.exec(sql.slice(m.index));
      if (!abre) continue;
      const inicioCorpo = m.index + abre.index + abre[0].length;
      const fim = sql.indexOf(`${abre[1]};`, inicioCorpo);
      vigentes.set(m[1], { arquivo, corpo: sql.slice(m.index, fim < 0 ? undefined : fim) });
    }
  }
  return vigentes;
}
const VIGENTES_ANTES = definicoesVigentes(`${NOME}.sql`);
const ADMIN_VIGENTE = normalizar(VIGENTES_ANTES.get("verificar_senha_admin")?.corpo ?? "");

/** O trecho da verificar_senha_admin vigente entre `de` e o fim de `ate` (inclusive). */
const trechoDaAdmin = (de, ate) => {
  const i = ADMIN_VIGENTE.indexOf(de);
  const f = ADMIN_VIGENTE.indexOf(ate, i);
  return i < 0 || f < 0 ? null : ADMIN_VIGENTE.slice(i, f + ate.length);
};

/** O limite: a linha criada antes da conferência, a trava e a recusa de muitas tentativas. */
const LIMITE = trechoDaAdmin(
  "INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio) VALUES (v_caller, 0, now())",
  "RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.'; END IF;",
);
/** A falha contada: a janela de 1 minuto, sem apagar nada no acerto (TD043). */
const FALHA = trechoDaAdmin(
  "INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio) VALUES (v_caller, 1, now())",
  "ELSE now() END;",
);
/** Os candidatos do ramo com usuário: mesma loja, cadastro ativo, gerente ou admin. */
const FILTRO_DO_USUARIO = trechoDaAdmin("WHERE pu.username = lower(trim(p_username))", "AND pu.tenant_id = public.tenant_atual_id()");

/** Os cargos da gerência que têm Relatórios por padrão no app (roles.js). */
const PADRAO_EM_SQL = ["admin", "gerente"].filter((c) => ROLES[c].permissions.relatorio).sort().map((c) => `'${c}'`).join(", ");
const JUNCAO_DO_CARGO = "LEFT JOIN public.role_permissions rp ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role";
const PERMISSAO_RELATORIOS = normalizar(`CASE
  WHEN jsonb_typeof(pu.permissions) = 'object' AND pu.permissions ? 'relatorio' THEN pu.permissions ->> 'relatorio' = 'true'
  WHEN jsonb_typeof(rp.permissions) = 'object' AND rp.permissions ? 'relatorio' THEN rp.permissions ->> 'relatorio' = 'true'
  ELSE pu.role IN (${PADRAO_EM_SQL})
END IS TRUE`);

describe("20270425: a função do cadeado do Relatório", () => {
  it("a migration existe e termina aceitando a referência do vigia", () => {
    expect(CRU, `${NOME}.sql não existe`).not.toBe("");
    expect(SQL.trim().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("só cria a verificar_senha_relatorio: nada mais é criado, trocado ou apagado", () => {
    const fora = SQL.replace(/AS \$\$[\s\S]*?\$\$;/g, () => "AS $$ $$;");
    const comandos = fora.split(";").map((c) => normalizar(c)).filter(Boolean);
    const permitidos = [
      /^CREATE OR REPLACE FUNCTION public\.verificar_senha_relatorio\(p_usuario text, p_senha text\) RETURNS text .* AS \$\$ \$\$$/,
      /^REVOKE ALL ON FUNCTION public\.verificar_senha_relatorio\(text, text\) FROM PUBLIC, anon$/,
      /^GRANT EXECUTE ON FUNCTION public\.verificar_senha_relatorio\(text, text\) TO authenticated$/,
      new RegExp(`^SELECT public\\.vigia_aceitar\\('${NOME}'\\)$`),
    ];
    for (const comando of comandos) {
      expect(permitidos.some((p) => p.test(comando)), `comando fora do esperado: ${comando.slice(0, 120)}`).toBe(true);
    }
    expect(comandos).toHaveLength(4);
  });

  it("SECURITY DEFINER com o search_path fixo da verificar_senha_admin, e só authenticated executa", () => {
    expect(CORPO.startsWith(CABECALHO)).toBe(true);
    expect(ADMIN_VIGENTE).toContain("SECURITY DEFINER SET search_path = public, auth, extensions AS $$");
    expect(SQL).toMatch(new RegExp(`REVOKE ALL ON FUNCTION ${ASSINATURA.replace(/[.()]/g, "\\$&")} FROM PUBLIC, anon;`));
    expect(SQL).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION ${ASSINATURA.replace(/[.()]/g, "\\$&")} TO authenticated;`));
    expect(SQL).not.toMatch(/GRANT[^;]*\banon\b/);
    expect(SQL).not.toMatch(/GRANT[^;]*\bservice_role\b/);
  });

  it("o limite de tentativas é o da verificar_senha_admin, na mesma tabela, antes de conferir a senha", () => {
    expect(LIMITE, "o trecho do limite não foi achado na verificar_senha_admin vigente").not.toBeNull();
    expect(FALHA, "o trecho da falha não foi achado na verificar_senha_admin vigente").not.toBeNull();
    expect(CORPO).toContain(LIMITE);
    expect(CORPO).toContain(FALHA);
    expect(CORPO.indexOf(LIMITE)).toBeLessThan(CORPO.indexOf("crypt(p_senha"));
    // O acerto não apaga as falhas (TD043): nenhum DELETE na tabela.
    expect(CORPO).not.toMatch(/DELETE FROM public\.senha_admin_tentativas/);
    // A única recusa que vira erro é a de muitas tentativas: as outras voltam
    // como resposta, para a falha contada não ser desfeita.
    expect(CORPO.match(/RAISE EXCEPTION/g)).toHaveLength(1);
  });

  it("confere só o usuário digitado, nos mesmos candidatos da verificar_senha_admin", () => {
    expect(FILTRO_DO_USUARIO, "o filtro do usuário não foi achado na verificar_senha_admin vigente").not.toBeNull();
    expect(CORPO).toContain(FILTRO_DO_USUARIO.replace("p_username", "p_usuario"));
    expect(CORPO).toContain("JOIN auth.users au ON au.id = pu.auth_id");
    expect(CORPO).toContain("(au.encrypted_password = crypt(p_senha, au.encrypted_password))");
  });

  it("a permissão Relatórios é a do cadastro, lida como o app calcula", () => {
    expect(CORPO).toContain(JUNCAO_DO_CARGO);
    expect(CORPO).toContain(PERMISSAO_RELATORIOS);
    expect(PADRAO_EM_SQL).toBe("'admin', 'gerente'");
    // Não lê o cargo nem a permissão do token: o cadastro, na hora.
    expect(CORPO).not.toMatch(/auth\.jwt\(\)/);
  });

  it("três respostas: liberado, sem_permissao só com a senha certa, e senha_incorreta para todo o resto", () => {
    const respostas = [...CORPO.matchAll(/RETURN '(\w+)';/g)].map((m) => m[1]);
    expect([...new Set(respostas)].sort()).toEqual(["liberado", "sem_permissao", "senha_incorreta"]);
    expect(CORPO).toContain("IF v_ok AND v_permissao THEN RETURN 'liberado'; END IF;");
    expect(CORPO).toContain("IF v_ok THEN RETURN 'sem_permissao'; END IF;");
    // Toda resposta que não libera conta como falha, inclusive a sem permissão.
    const contaFalha = CORPO.indexOf("IF NOT (v_ok AND v_permissao) THEN");
    expect(contaFalha).toBeGreaterThan(0);
    expect(CORPO.indexOf(FALHA)).toBeGreaterThan(contaFalha);
    expect(CORPO.indexOf(FALHA)).toBeLessThan(CORPO.indexOf("RETURN 'liberado'"));
  });

  it("o usuário que não existe gasta o mesmo tempo de conferência que o que existe", () => {
    // Sem isto, a resposta igual viria mais depressa para o usuário que não é
    // gerente nem admin ativo desta loja, e o tempo diria quem existe.
    expect(CORPO).toMatch(/LIMIT 1; IF NOT FOUND THEN PERFORM crypt\(p_senha, gen_salt\('bf', 10\)\); END IF;/);
  });

  it("a verificar_senha_admin não muda: nenhuma migration nova a redefine", () => {
    expect(SQL).not.toMatch(/FUNCTION public\.verificar_senha_admin/);
    expect(definicoesVigentes("").get("verificar_senha_admin")?.arquivo).toBe("20270210_sangria_com_autorizacao.sql");
  });

  it("o texto que pode chegar à tela não tem travessão nem emoji", () => {
    const frases = [...CRU.matchAll(/RAISE EXCEPTION '([^']*)'/g)].map((m) => m[1]);
    expect(frases).toEqual(["Muitas tentativas de senha. Aguarde um minuto e tente novamente."]);
    for (const f of frases) {
      expect(f).not.toContain("—");
      expect(f).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe("20270425: o app, o cenário e os arquivos de integração", () => {
  it("o cadeado chama a função nova, e só ele", () => {
    const dados = lerFonte("src", "features", "sessao", "dados", "adminAuth.js");
    expect(dados).toMatch(/supabase\.rpc\("verificar_senha_relatorio", \{\s*p_usuario: username,\s*p_senha: password,\s*\}\)/);
    expect(dados).toContain('data === "liberado"');
    expect(dados).toContain('data === "sem_permissao"');
    const hook = lerFonte("src", "app", "hooks", "useSidebar.js");
    expect(hook).toContain("verificarSenhaDoRelatorio(username, senha)");
    expect(hook).not.toContain("verificarSenhaUsuario");
  });

  it("o cenário de banco 196 existe, e a 20270425 entra na reaplicação do rodar.sh", () => {
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "196-relatorio-so-quem-tem-a-permissao.sql"))).toBe(true);
    expect(lerFonte("scripts", "cenarios-banco", "rodar.sh")).toMatch(new RegExp(`\\b${NOME}\\b`));
  });

  it("o schema.sql aponta a função para a migration", () => {
    expect(lerFonte("supabase", "schema.sql")).toMatch(/verificar_senha_relatorio\(p_usuario text, p_senha text\)\s+→ 20270425_relatorio_so_quem_tem_a_permissao\.sql/);
  });
});
