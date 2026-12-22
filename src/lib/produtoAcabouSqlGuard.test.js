// Guarda da 20270302 (rodada 231): o aviso "acabou" da cozinha.
//
// Não há Postgres no CI: aqui se confere o TEXTO. O comportamento está provado
// em scripts/cenarios-banco/131-acabou-na-cozinha.sql.
//
// As três funções grandes do cardápio online são redefinidas inteiras pela
// migration. O teste delas compara com a definição ANTERIOR, seja qual for, e só
// aceita como diferença as linhas do Acabou: se outra migration redefinir uma
// delas antes desta (o PR 286 redefine cardapio_publico na 20270222) e a junção
// esquecer de trazer o que ela mudou, a suíte acusa.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { ROLES } from "@/constants/roles";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";

const NOME = "20270302_produto_acabou";
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
const SQL_INTEIRO = ler(`${NOME}.sql`);
const SQL = SQL_INTEIRO.replace(/--.*$/gm, "");

/** O texto da função numa migration, do CREATE ao `$$;` que a fecha. */
function corpo(nome, sql) {
  const inicio = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}
function corpoAnterior(nome) {
  const arquivo = migracoes().filter((f) => f < `${NOME}.sql` && corpo(nome, ler(f))).at(-1);
  return corpo(nome, ler(arquivo));
}
function corpoVigente(nome) {
  const arquivo = migracoes().filter((f) => corpo(nome, ler(f))).at(-1);
  return corpo(nome, ler(arquivo)).replace(/--.*$/gm, "");
}

const LINHAS_NOVAS = {
  montar_grupo_escolha_delivery: [
    "AND NOT public.produto_acabou(pr.id, p_tenant)",
    "AND NOT public.produto_acabou(pr.id, p_tenant)",
  ],
  cardapio_publico: [
    "AND NOT public.produto_acabou(p.id, v_tenant)",
    "AND NOT public.combo_acabou(cb.id, v_tenant)",
  ],
  criar_pedido_delivery: [
    "OR public.combo_acabou(v_combo.id, v_tenant)",
    "OR public.produto_acabou(v_prod.id, v_tenant)",
    "AND NOT public.produto_acabou(pr.id, v_tenant)",
    "AND NOT public.produto_acabou(pr.id, v_tenant)",
  ],
};

describe("a migration do Acabou", () => {
  it("existe e termina avisando o vigia", () => {
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("não toca em products, em products.active, no preço nem no espelho do delivery", () => {
    expect(SQL).not.toMatch(/(UPDATE|INSERT INTO|DELETE FROM|ALTER TABLE)\s+(ONLY\s+)?public\.(products|produto_delivery)\b/);
    expect(SQL).not.toMatch(/espelhar_/);
  });

  it("toda função SECURITY DEFINER tem search_path fixo", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION").slice(1);
    expect(blocos).toHaveLength(8);
    for (const bloco of blocos) {
      const cabecalho = bloco.slice(0, bloco.indexOf("AS $$"));
      expect(cabecalho).toMatch(/SECURITY DEFINER/);
      expect(cabecalho).toMatch(/SET search_path = public/);
    }
  });
});

describe("a tabela dos avisos", () => {
  it("nasce com RLS, leitura para quem está logado e a RESTRICTIVE do estabelecimento", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.produtos_em_falta ENABLE ROW LEVEL SECURITY;/);
    expect(SQL).toMatch(/produtos_em_falta_tenant_isolation ON public\.produtos_em_falta AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = public\.tenant_atual_id\(\)\)\s+WITH CHECK \(tenant_id = public\.tenant_atual_id\(\)\);/);
    expect(SQL.match(/CREATE POLICY/g)).toHaveLength(2);
  });

  it("o app só lê: nenhuma permissão nem regra de escrita", () => {
    expect(SQL).toMatch(/REVOKE ALL ON public\.produtos_em_falta FROM PUBLIC, anon, authenticated, service_role;/);
    expect(SQL.match(/GRANT [A-Z, ]+ ON public\.produtos_em_falta[^;]*;/g)).toEqual(["GRANT SELECT ON public.produtos_em_falta TO authenticated;"]);
    expect(SQL).toMatch(/produtos_em_falta_select_auth ON public\.produtos_em_falta FOR SELECT/);
  });

  it("chega aos outros aparelhos nos dois modos do tempo real", () => {
    expect(SQL).toMatch(/CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public\.produtos_em_falta/);
    expect(SQL).toMatch(/ALTER PUBLICATION supabase_realtime ADD TABLE public\.produtos_em_falta;/);
  });

  it("um aviso aberto por produto", () => {
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS produtos_em_falta_um_aberto_idx\s+ON public\.produtos_em_falta \(produto_id\) WHERE voltou_em IS NULL;/);
  });
});

describe("quem pode avisar", () => {
  const QUEM = corpoVigente("cozinha_quem_avisa");

  it("é a permissão efetiva: a do funcionário, senão a do cargo, senão o padrão do cargo no app", () => {
    const pessoa = QUEM.indexOf("v_pessoa ? 'cozinha'");
    const cargo = QUEM.indexOf("v_matriz ? 'cozinha'");
    const padrao = QUEM.indexOf("v_pode := true;");
    expect(pessoa).toBeGreaterThan(0);
    expect(cargo).toBeGreaterThan(pessoa);
    expect(padrao).toBeGreaterThan(cargo);
    // O padrão do banco é "sim" para os quatro: se o app mudar um deles, este teste acusa.
    expect(Object.values(ROLES).map((r) => r.permissions.cozinha)).toEqual([true, true, true, true]);
    for (const cargoDoApp of Object.keys(ROLES)) expect(QUEM).toContain(`'${cargoDoApp}'`);
    expect(QUEM).toMatch(/IF v_pode IS NOT TRUE THEN/);
  });

  it("só cadastro ativo deste estabelecimento, com a mensalidade em dia e a frase que o app reconhece", () => {
    expect(QUEM).toMatch(/u\.auth_id = auth\.uid\(\)\s+AND u\.tenant_id = v_tenant\s+AND u\.active IS TRUE/);
    expect(QUEM).toMatch(/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN/);
    expect(QUEM).toContain(RECUSA_DA_MENSALIDADE_NO_BANCO);
  });

  it.each(["marcar_produto_acabou", "desmarcar_produto_acabou"])("%s confere quem é antes de tudo, recorta o estabelecimento e só grava os avisos", (nome) => {
    const f = corpoVigente(nome);
    expect(f.indexOf("public.cozinha_quem_avisa()")).toBeLessThan(f.indexOf("FROM public.products p"));
    expect(f).toMatch(/WHERE p\.id = p_produto_id\s+AND p\.tenant_id = v_tenant/);
    const gravacoes = [...f.matchAll(/(?:UPDATE|INSERT INTO|DELETE FROM)\s+public\.(\w+)/g)].map((m) => m[1]);
    expect(new Set(gravacoes)).toEqual(new Set(["produtos_em_falta"]));
    expect(SQL).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${nome}\\([a-z, ]+\\) FROM PUBLIC, anon, service_role;`));
    expect(SQL).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${nome}\\([a-z, ]+\\) TO authenticated;`));
  });

  it("a regra e a conferência não são chamáveis pelo app", () => {
    for (const f of ["produto_acabou\\(bigint, uuid\\)", "combo_acabou\\(uuid, uuid\\)", "cozinha_quem_avisa\\(\\)"]) {
      expect(SQL).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${f} FROM PUBLIC, anon, authenticated, service_role;`));
      expect(SQL).not.toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${f}`));
    }
  });
});

describe("só hoje", () => {
  it("vale até a meia-noite no fuso do estabelecimento, sem tarefa agendada", () => {
    const f = corpoVigente("marcar_produto_acabou");
    expect(f).toMatch(/v_fuso\s+:= public\.fuso_valido\(v_fuso\);/);
    expect(f).toMatch(/v_volta := \(timezone\(v_fuso, now\(\)\)::date \+ 1\)::timestamp AT TIME ZONE v_fuso;/);
    expect(corpoVigente("produto_acabou")).toMatch(/f\.voltou_em IS NULL\s+AND \(f\.volta_em IS NULL OR f\.volta_em > now\(\)\)/);
    expect(SQL).not.toMatch(/cron\./);
  });
});

describe.each(Object.entries(LINHAS_NOVAS))("%s", (nome, novas) => {
  const linhas = (texto) => texto.split("\n").map((l) => l.trim());

  it("é a definição anterior mais as linhas do Acabou, e nada mais", () => {
    const agora = linhas(corpo(nome, SQL_INTEIRO));
    const doAcabou = agora.filter((l) => /_acabou\(/.test(l));
    expect(doAcabou).toEqual(novas);
    expect(agora.filter((l) => !/_acabou\(/.test(l))).toEqual(linhas(corpoAnterior(nome)));
  });

  it("a definição que vale hoje ainda corta o que acabou", () => {
    const vigente = linhas(corpoVigente(nome));
    for (const l of new Set(novas)) expect(vigente.filter((v) => v === l)).toHaveLength(novas.filter((n) => n === l).length);
  });
});
