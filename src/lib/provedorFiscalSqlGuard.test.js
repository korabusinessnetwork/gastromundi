import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270305 (rodada 240): emissor de notas por provedor (Brasil NFe).
 *
 * - tenant_fiscal_config.provedor ('sefaz' por padrão, ou 'brasilnfe'), que só
 *   a plataforma muda: pela fiscal_definir_provedor (guarda IS NOT TRUE) ou
 *   direto pelo service_role; o gatilho recusa o usuário comum;
 * - tenant_provedor_fiscal: a situação do cadastro no emissor e o id do
 *   segredo do Token da empresa no Vault. RLS ligada, sem policy e sem grant
 *   para anon e authenticated: só o servidor lê e grava;
 * - fiscal_gravar_provedor_empresa e fiscal_ler_token_provedor, só do
 *   service_role, no padrão da 20261222;
 * - fiscal_situacao_provedor (admin e gerente do próprio estabelecimento) e
 *   fiscal_situacao_provedores_plataforma (super-admin), sem segredo;
 * - apagar_dados_estabelecimento apaga também o segredo do token.
 *
 * Comportamento real em scripts/cenarios-banco/135-provedor-fiscal.sql.
 */

const RAIZ = process.cwd();
const MIGRATIONS = join(RAIZ, "supabase", "migrations");
const NOME = "20270305_provedor_fiscal";
const CAMINHO = join(MIGRATIONS, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);

const corpoDe = (sqlBruto, cabecalho) => {
  // O cabeçalho pode quebrar linha entre os parâmetros: compara sem as quebras.
  const sql = sqlBruto.replace(/\(\n\s*/g, "(").replace(/,\n\s*/g, ", ").replace(/\n\)/g, ")");
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION ${cabecalho}`);
  if (inicio < 0) return "";
  const fimDolar = sql.indexOf("$$;", inicio);
  const fimFuncao = sql.indexOf("$function$;", inicio);
  const fins = [fimDolar, fimFuncao].filter((n) => n > inicio);
  return sql.slice(inicio, fins.length ? Math.min(...fins) : undefined);
};

const GRAVAR = "public.fiscal_gravar_provedor_empresa(p_tenant uuid, p_provedor text, p_situacao text, p_mensagem text, p_token text, p_ambiente smallint, p_usuario uuid)";
const GRAVAR_ASS = "public.fiscal_gravar_provedor_empresa(uuid, text, text, text, text, smallint, uuid)";
const LER = "public.fiscal_ler_token_provedor(p_tenant uuid)";
const LER_ASS = "public.fiscal_ler_token_provedor(uuid)";
const DEFINIR = "public.fiscal_definir_provedor(p_tenant uuid, p_provedor text)";
const DEFINIR_ASS = "public.fiscal_definir_provedor(uuid, text)";
const SITUACAO = "public.fiscal_situacao_provedor()";
const PLATAFORMA = "public.fiscal_situacao_provedores_plataforma()";
const GATILHO = "public.tenant_fiscal_provedor_protegido()";
const APAGAR = "public.apagar_dados_estabelecimento(p_tenant_id uuid, p_confirmacao text)";

describe("20270305: a migration existe e avisa o vigia", () => {
  it("existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(CRU.trim().split("\n").pop()).toBe(`SELECT public.vigia_aceitar('${NOME}');`);
  });

  it("tem a conferência DO no fim, que aborta se faltar ponta", () => {
    expect(SQL).toMatch(/DO \$conf\$[\s\S]*RAISE EXCEPTION[\s\S]*\$conf\$;/);
  });
});

describe("20270305: o provedor da configuração fiscal", () => {
  it("coluna provedor text NOT NULL DEFAULT 'sefaz', com CHECK em sefaz e brasilnfe", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.tenant_fiscal_config\s+ADD COLUMN IF NOT EXISTS provedor text NOT NULL DEFAULT 'sefaz'/);
    expect(SQL).toMatch(/CHECK \(provedor IN \('sefaz', 'brasilnfe'\)\)/);
  });

  it("o gatilho recusa a troca por quem não é plataforma nem servidor, e não é SECURITY DEFINER", () => {
    const corpo = corpoDe(SQL, GATILHO);
    expect(corpo).not.toBe("");
    expect(corpo).not.toContain("SECURITY DEFINER");
    expect(corpo).toMatch(/SET search_path = public/);
    expect(corpo).toMatch(/IF current_user NOT IN \('authenticated', 'anon'\) THEN\s+RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;/);
    expect(corpo).toMatch(/TG_OP = 'INSERT' AND NEW\.provedor IS DISTINCT FROM 'sefaz'/);
    expect(corpo).toMatch(/TG_OP = 'UPDATE' AND NEW\.provedor IS DISTINCT FROM OLD\.provedor/);
    expect(corpo).toMatch(/IF public\.is_super_admin\(\) IS NOT TRUE THEN\s+RAISE EXCEPTION/);
    expect(SQL).toMatch(/CREATE TRIGGER tenant_fiscal_provedor_protegido\s+BEFORE INSERT OR UPDATE OR DELETE ON public\.tenant_fiscal_config/);
  });

  it("ajuste 1: o gatilho recusa o DELETE de quem não está na Sefaz direta (apagar e recriar voltaria ao padrão)", () => {
    const corpo = corpoDe(SQL, GATILHO);
    expect(corpo).toMatch(/IF TG_OP = 'DELETE' THEN\s+IF OLD\.provedor IS DISTINCT FROM 'sefaz' AND public\.is_super_admin\(\) IS NOT TRUE THEN\s+RAISE EXCEPTION/);
    expect(corpo).toMatch(/RETURN OLD;/);
  });

  it("fiscal_definir_provedor: só o super-admin (IS NOT TRUE), SECURITY DEFINER, search_path fixo, sem anon", () => {
    const corpo = corpoDe(SQL, DEFINIR);
    expect(corpo).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(corpo).toMatch(/IF public\.is_super_admin\(\) IS NOT TRUE THEN\s+RAISE EXCEPTION/);
    expect(corpo).not.toMatch(/IF NOT public\.is_super_admin/);
    expect(corpo).toMatch(/p_provedor NOT IN \('sefaz', 'brasilnfe'\)/);
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${DEFINIR_ASS} FROM PUBLIC, anon;`);
    expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${DEFINIR_ASS} TO authenticated, service_role;`);
  });

  it("não troca o emissor com nota esperando envio: a da Sefaz (XML assinado) e a do emissor (envio guardado pelo servidor)", () => {
    const corpo = corpoDe(SQL, DEFINIR);
    expect(corpo).toMatch(/n\.status = 'pendente' AND n\.xml_tipo = 'assinado'/);
    expect(corpo).toMatch(/EXISTS \(SELECT 1 FROM public\.nfce_envio_provedor e WHERE e\.tenant_id = p_tenant\)/);
    // Ajuste 1: a coluna provedor de nfce_emitidas o caixa grava; não decide.
    expect(corpo).not.toMatch(/n\.provedor IS NOT NULL/);
  });
});

describe("20270305: a tabela do cadastro no emissor (só o servidor)", () => {
  const tabela = () => SQL.match(/CREATE TABLE IF NOT EXISTS public\.tenant_provedor_fiscal \([\s\S]*?\n\);/)?.[0] ?? "";

  it("tenant_id PK com FK para tenants ON DELETE CASCADE, situação, mensagem até 500, id do segredo", () => {
    expect(tabela()).toMatch(/tenant_id\s+uuid PRIMARY KEY REFERENCES public\.tenants\(id\) ON DELETE CASCADE/);
    expect(tabela()).toMatch(/situacao\s+text NOT NULL CHECK \(situacao IN \('cadastrada', 'recusada'\)\)/);
    expect(tabela()).toMatch(/mensagem\s+text CHECK \(mensagem IS NULL OR char_length\(mensagem\) <= 500\)/);
    expect(tabela()).toMatch(/token_secret_id\s+uuid/);
    expect(tabela()).toMatch(/ambiente\s+smallint/);
    expect(tabela()).toMatch(/atualizado_em\s+timestamptz NOT NULL DEFAULT now\(\)/);
    expect(tabela()).toMatch(/atualizado_por\s+uuid/);
    expect(tabela()).not.toMatch(/\btoken\s+text/);
  });

  it("RLS ligada, sem policy, sem grant para anon e authenticated", () => {
    expect(SQL).toContain("ALTER TABLE public.tenant_provedor_fiscal ENABLE ROW LEVEL SECURITY;");
    expect(SQL).toContain("REVOKE ALL ON public.tenant_provedor_fiscal FROM PUBLIC, anon, authenticated;");
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*ON public\.tenant_provedor_fiscal/);
    expect(SQL).not.toMatch(/GRANT[^;]*ON (TABLE )?public\.tenant_provedor_fiscal[^;]*TO[^;]*(anon|authenticated)/);
  });
});

describe("20270305: gravar e ler o token, só o service_role", () => {
  it("gravar: SECURITY DEFINER, search_path vazio, guarda o token no Vault e nunca em coluna", () => {
    const corpo = corpoDe(SQL, GRAVAR);
    expect(corpo).toMatch(/SECURITY DEFINER SET search_path = ''/);
    expect(corpo).toContain("vault.create_secret(p_token");
    expect(corpo).toContain("vault.update_secret(v_atual, p_token)");
    expect(corpo).toMatch(/replace\(v_msg, p_token, '\*\*\*'\)/);
    expect(corpo).toMatch(/left\(v_msg, 500\)/);
  });

  it("ler: devolve o token do Vault só ao servidor", () => {
    const corpo = corpoDe(SQL, LER);
    expect(corpo).toMatch(/SECURITY DEFINER SET search_path = ''/);
    expect(corpo).toContain("vault.decrypted_secrets");
  });

  it("REVOKE de PUBLIC, anon e authenticated; EXECUTE só para o service_role", () => {
    for (const a of [GRAVAR_ASS, LER_ASS]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${a} FROM PUBLIC, anon, authenticated;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${a} TO service_role;`);
      expect(SQL).not.toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION ${a.replace(/[()]/g, "\\$&")} TO [^;]*authenticated`));
    }
  });
});

describe("20270305: as situações, sem segredo", () => {
  it("fiscal_situacao_provedor: admin ou gerente ativos do próprio estabelecimento, o resto é recusado", () => {
    const corpo = corpoDe(SQL, SITUACAO);
    expect(corpo).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(corpo).toContain("v_tenant uuid := public.tenant_atual_id();");
    expect(corpo).toMatch(/NOT IN \('admin', 'gerente'\)/);
    expect(corpo).toMatch(/u\.auth_id = auth\.uid\(\)[\s\S]*u\.active[\s\S]*u\.role IN \('admin', 'gerente'\)/);
    expect(corpo).toContain("'nao_cadastrada'");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.fiscal_situacao_provedor() FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.fiscal_situacao_provedor() TO authenticated;");
  });

  it("fiscal_situacao_provedores_plataforma: só o super-admin (IS NOT TRUE)", () => {
    const corpo = corpoDe(SQL, PLATAFORMA);
    expect(corpo).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(corpo).toMatch(/IF public\.is_super_admin\(\) IS NOT TRUE THEN\s+RAISE EXCEPTION/);
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.fiscal_situacao_provedores_plataforma() FROM PUBLIC, anon;");
  });

  it("nenhuma das duas lê o Vault nem devolve o id do segredo", () => {
    for (const corpo of [corpoDe(SQL, SITUACAO), corpoDe(SQL, PLATAFORMA)]) {
      expect(corpo).not.toBe("");
      expect(corpo).not.toMatch(/vault|token_secret_id|decrypted/i);
    }
  });
});

describe("20270305: apagar o estabelecimento apaga o segredo do token", () => {
  // A ÚLTIMA definição anterior (20270111) tem de estar inteira, na mesma ordem,
  // dentro da nova: a nova só acrescenta o segredo do token.
  const anteriores = readdirSync(MIGRATIONS)
    .filter((n) => n.endsWith(".sql") && n < `${NOME}.sql`)
    .sort()
    .filter((n) => readFileSync(join(MIGRATIONS, n), "utf8").includes(`CREATE OR REPLACE FUNCTION ${APAGAR}`));
  const ultima = anteriores[anteriores.length - 1];
  const linhas = (sql) => sql.split("\n").map((l) => l.trim()).filter(Boolean);

  it("a migration recria a função e a anterior vigente é a 20270111", () => {
    expect(ultima).toBe("20270111_espelho_da_producao.sql");
    expect(corpoDe(SQL, APAGAR)).not.toBe("");
  });

  it("a nova contém a anterior linha a linha, na ordem", () => {
    const antiga = linhas(corpoDe(semComentario(readFileSync(join(MIGRATIONS, ultima), "utf8")), APAGAR));
    const nova = linhas(corpoDe(SQL, APAGAR));
    let i = 0;
    for (const l of nova) if (i < antiga.length && l === antiga[i]) i += 1;
    expect(antiga.length).toBeGreaterThan(50);
    expect(antiga.slice(i)).toEqual([]);
  });

  it("guarda o id do segredo antes da varredura e apaga do Vault depois", () => {
    const corpo = corpoDe(SQL, APAGAR);
    const guarda = corpo.indexOf("FROM public.tenant_provedor_fiscal");
    const varre = corpo.indexOf("WHILE array_length(v_pendentes, 1) IS NOT NULL LOOP");
    const apaga = corpo.indexOf("DELETE FROM vault.secrets WHERE id = ANY (v_segredos);");
    expect(guarda).toBeGreaterThan(0);
    expect(guarda).toBeLessThan(varre);
    expect(apaga).toBeGreaterThan(varre);
    expect(SQL).toContain("REVOKE EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) FROM PUBLIC, anon;");
  });
});

describe("20270305: nota emitida pelo provedor", () => {
  it("nfce_emitidas ganha só provedor; o envio NÃO mora lá (o app grava nessa tabela, ajuste 1)", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.nfce_emitidas\s+ADD COLUMN IF NOT EXISTS provedor text/);
    expect(SQL).not.toMatch(/ADD COLUMN IF NOT EXISTS envio_provedor/);
    // A única saída permitida é a da coluna da primeira versão desta migration.
    const drops = [...SQL.matchAll(/DROP (COLUMN|CONSTRAINT)[^;]*;/gi)].map((m) => m[0]);
    expect(drops).toEqual(["DROP COLUMN IF EXISTS envio_provedor;"]);
  });
});

describe("20270305: o envio guardado da nota pendente, só do servidor (ajuste 1)", () => {
  const tabela = () => SQL.match(/CREATE TABLE IF NOT EXISTS public\.nfce_envio_provedor \([\s\S]*?\n\);/)?.[0] ?? "";
  const GUARDAR = "public.fiscal_guardar_envio_provedor(p_tenant uuid, p_nota uuid, p_venda text, p_numero integer, p_serie integer, p_tp_amb smallint, p_chave text, p_dh_emi timestamptz, p_v_nf numeric, p_envio jsonb)";
  const ASSINATURAS = [
    "public.fiscal_guardar_envio_provedor(uuid, uuid, text, integer, integer, smallint, text, timestamptz, numeric, jsonb)",
    "public.fiscal_ler_envios_provedor(uuid, text, integer)",
    "public.fiscal_descartar_envio_provedor(uuid, uuid)",
  ];

  it("nfce_envio_provedor: por nota, com estabelecimento, venda, número, série, ambiente e o envio", () => {
    expect(tabela()).toMatch(/nota_id\s+uuid PRIMARY KEY/);
    expect(tabela()).toMatch(/tenant_id\s+uuid NOT NULL REFERENCES public\.tenants\(id\) ON DELETE CASCADE/);
    expect(tabela()).toMatch(/envio\s+jsonb NOT NULL CHECK \(jsonb_typeof\(envio\) = 'object'\)/);
    // Sem FK para nfce_emitidas: a linha do app não decide se o envio existe.
    expect(tabela()).not.toMatch(/REFERENCES public\.nfce_emitidas/);
  });

  it("RLS ligada, sem policy, sem grant para anon e authenticated", () => {
    expect(SQL).toContain("ALTER TABLE public.nfce_envio_provedor ENABLE ROW LEVEL SECURITY;");
    expect(SQL).toContain("REVOKE ALL ON public.nfce_envio_provedor FROM PUBLIC, anon, authenticated;");
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*ON public\.nfce_envio_provedor/);
    expect(SQL).not.toMatch(/GRANT[^;]*ON (TABLE )?public\.nfce_envio_provedor[^;]*TO[^;]*(anon|authenticated)/);
  });

  it("guardar confere o envio com a nota e a nota com o estabelecimento", () => {
    const corpo = corpoDe(SQL, GUARDAR);
    expect(corpo).toMatch(/SECURITY DEFINER SET search_path = ''/);
    expect(corpo).toContain("(p_envio ->> 'Numero') IS DISTINCT FROM p_numero::text");
    expect(corpo).toContain("(p_envio ->> 'TipoAmbiente') IS DISTINCT FROM p_tp_amb::text");
    expect(corpo).toMatch(/FROM public\.nfce_emitidas n WHERE n\.id = p_nota AND n\.tenant_id = p_tenant/);
  });

  it("as três funções: REVOKE de PUBLIC, anon e authenticated; EXECUTE só para o service_role", () => {
    for (const a of ASSINATURAS) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${a} FROM PUBLIC, anon, authenticated;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${a} TO service_role;`);
      expect(SQL).not.toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION ${a.replace(/[()]/g, "\\$&")} TO [^;]*authenticated`));
    }
  });

  it("a conferência DO cobra a tabela nova, as funções e a ausência da coluna em nfce_emitidas", () => {
    const conf = SQL.slice(SQL.indexOf("DO $conf$"));
    expect(conf).toContain("'public.nfce_envio_provedor'");
    for (const a of ASSINATURAS) expect(conf).toContain(`'${a}'`);
    expect(conf).toMatch(/column_name = 'envio_provedor'/);
    expect(conf).toMatch(/tgtype & 8/);
  });
});

describe("20270305: guarda de super-admin e mensagens", () => {
  it("nenhum IF NOT is_super_admin em SQL ativo", () => {
    expect(SQL).not.toMatch(/IF\s+NOT\s+(public\.)?is_super_admin\(\)/i);
  });

  it("nenhuma mensagem de recusa com travessão", () => {
    for (const m of [...SQL.matchAll(/RAISE EXCEPTION '((?:[^']|'')*)'/g)].map((x) => x[1])) {
      expect(m).not.toMatch(/—/);
    }
  });
});

describe("20270305: o id e o provedor da linha da nota não mudam pelo app (ajuste 3)", () => {
  const PROTEGE = "public.nfce_emitidas_identidade_protegida()";
  const corpo = corpoDe(SQL, PROTEGE);

  it("gatilho BEFORE UPDATE em nfce_emitidas, por linha", () => {
    expect(SQL).toMatch(/CREATE TRIGGER nfce_emitidas_identidade_protegida\s+BEFORE UPDATE ON public\.nfce_emitidas\s+FOR EACH ROW EXECUTE FUNCTION public\.nfce_emitidas_identidade_protegida\(\);/);
  });

  it("recusa a troca do id e do provedor de quem é authenticated ou anon; o servidor passa", () => {
    expect(corpo).toMatch(/current_user NOT IN \('authenticated', 'anon'\)/);
    expect(corpo).toMatch(/NEW\.id IS DISTINCT FROM OLD\.id/);
    expect(corpo).toMatch(/NEW\.provedor IS DISTINCT FROM OLD\.provedor/);
    expect(corpo).not.toMatch(/SECURITY DEFINER/);
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${PROTEGE} FROM PUBLIC, anon, authenticated;`);
  });

  it("a coluna do envio continua fora de nfce_emitidas, e a conferência cobra o gatilho novo", () => {
    expect(SQL).not.toMatch(/ADD COLUMN[^;]*envio_provedor/);
    const conf = SQL.slice(SQL.indexOf("DO $conf$"));
    expect(conf).toContain("'nfce_emitidas_identidade_protegida'");
  });
});
