// Guarda da 20270308 (rodada 250): o WhatsApp da loja e a função pública que o
// cardápio online usa para mostrar o botão "Falar com a loja no WhatsApp".
//
// delivery_contato_da_loja é pública (anon chama sem login), então o que ela
// DEVOLVE importa tanto quanto quem ela resolve: só o número, nada além. E o
// número que entra no banco é cobrado por CHECK com a mesma régua do telefone
// do cliente no checkout. Aqui se confere o texto da última definição: uma
// cópia futura que devolva outra coluna, resolva a loja sem o helper da
// vitrine, perca o search_path ou abra a função a PUBLIC, reprova.
//
// Não há Postgres no CI. O comportamento está provado em
// scripts/cenarios-banco/138-delivery-whatsapp-da-loja.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { telefoneValido } from "@/lib/telefone";
import { validarWhatsappDaLoja } from "@/features/delivery/regras/admin";

const NOME = "20270308_delivery_whatsapp_da_loja";
const RAIZ = join(__dirname, "../..");
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
const semComentario = (sql) => sql.replace(/--.*$/gm, "");
const enxuto = (sql) => sql.replace(/\s+/g, " ").trim();

const SQL = migracoes().includes(`${NOME}.sql`) ? semComentario(ler(`${NOME}.sql`)) : "";

const MARCA = "CREATE OR REPLACE FUNCTION public.delivery_contato_da_loja(";
function corpoEm(arquivo) {
  if (!arquivo) return "";
  const sql = semComentario(ler(arquivo));
  const inicio = sql.lastIndexOf(MARCA);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}
const VIGENTE = corpoEm(migracoes().filter((f) => semComentario(ler(f)).includes(MARCA)).at(-1));

/** A régua do CHECK, tirada do próprio texto da migration. */
function reguaDoCheck() {
  const m = SQL.match(
    /ADD CONSTRAINT config_delivery_whatsapp_loja_valido\s+CHECK \(whatsapp_loja IS NULL OR whatsapp_loja ~ '([^']+)'\)/
  );
  return m ? m[1] : null;
}

describe("a coluna e o CHECK", () => {
  it("a migration existe com o nome reservado", () => {
    expect(SQL, `${NOME}.sql não existe`).not.toBe("");
  });

  it("whatsapp_loja nasce texto, pode ser nula e sem valor padrão: loja que não preencheu não tem botão", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.config_delivery\s+ADD COLUMN IF NOT EXISTS whatsapp_loja text;/);
  });

  it("o CHECK cobra nulo ou só dígitos com DDD, e é refeito ao reaplicar", () => {
    expect(SQL).toMatch(/DROP CONSTRAINT IF EXISTS config_delivery_whatsapp_loja_valido;/);
    expect(reguaDoCheck()).toBe("^(1[1-9]|[2-9][0-9])([2-9][0-9]{7}|9[0-9]{8})$");
  });

  it("a régua do CHECK é a do telefone do cliente no checkout, número a número", () => {
    const regua = new RegExp(reguaDoCheck());
    const diferentes = [];
    for (let ddd = 0; ddd <= 99; ddd++) {
      for (let primeiro = 0; primeiro <= 9; primeiro++) {
        for (const tamanho of [8, 9, 10, 11, 12]) {
          const n = String(ddd).padStart(2, "0") + String(primeiro) + "7".repeat(tamanho - 3);
          if (regua.test(n) !== telefoneValido(n)) diferentes.push(n);
          // E o que a aba Entrega deixa gravar, o banco aceita (e vice-versa).
          const tela = validarWhatsappDaLoja(n);
          if ((tela.ok && tela.valor === n) !== regua.test(n)) diferentes.push(`tela:${n}`);
        }
      }
    }
    expect(diferentes).toEqual([]);
    // Máscara, espaço e +55 não entram: o banco guarda só os dígitos.
    for (const ruim of ["(11) 98765-4321", " 11987654321", "+5511987654321", "", "5511987654321"]) {
      expect(regua.test(ruim), ruim).toBe(false);
    }
  });
});

describe("a função pública delivery_contato_da_loja", () => {
  it("é SECURITY DEFINER com search_path fixo, só lê, e devolve jsonb", () => {
    expect(VIGENTE).toMatch(
      /delivery_contato_da_loja\(p_slug text\)\s+RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+STABLE/
    );
  });

  it("resolve a loja pelo helper da vitrine, a mesma regra do cardápio, e lê só a linha dela", () => {
    expect(VIGENTE).toMatch(/v_tenant\s+uuid\s*:=\s*public\.delivery_tenant_por_slug\(p_slug\);/);
    expect(enxuto(VIGENTE)).toContain(
      "SELECT c.whatsapp_loja INTO v_whatsapp FROM public.config_delivery c WHERE c.tenant_id = v_tenant;"
    );
    // Nenhum outro caminho até a loja: nada de ler tenants pelo slug direto.
    expect(VIGENTE).not.toMatch(/public\.tenants\b|\.slug\b/);
  });

  it("devolve só o número: uma chave, e nenhuma outra coluna da configuração", () => {
    expect(enxuto(VIGENTE)).toContain("RETURN jsonb_build_object('whatsapp', v_whatsapp);");
    expect(VIGENTE.match(/jsonb_build_object\(/g)).toHaveLength(1);
    // Das colunas de config_delivery, só whatsapp_loja aparece.
    const colunasLidas = [...new Set([...VIGENTE.matchAll(/\bc\.(\w+)/g)].map((m) => m[1]))].sort();
    expect(colunasLidas).toEqual(["tenant_id", "whatsapp_loja"]);
    expect(VIGENTE).not.toMatch(/SELECT \*/i);
  });

  it("slug desconhecido, loja fora da vitrine e loja sem número respondem igual: whatsapp nulo", () => {
    // Fora da vitrine, o helper devolve nulo e a leitura não acontece; sem
    // número, a coluna é nula. Nos dois casos sai a mesma resposta.
    expect(enxuto(VIGENTE)).toMatch(/IF v_tenant IS NOT NULL THEN SELECT c\.whatsapp_loja/);
    expect(VIGENTE).not.toMatch(/RAISE|RETURN NULL/);
  });

  it("fechada a PUBLIC, aberta só a anon e authenticated", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.delivery_contato_da_loja(text) FROM PUBLIC;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.delivery_contato_da_loja(text) TO anon, authenticated;");
    expect(SQL).not.toMatch(/GRANT[^;]*delivery_tenant_por_slug/);
  });
});

describe("a migration", () => {
  it("não redefine nenhuma função que já existe: a única criada é a nova", () => {
    const criadas = [...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((m) => m[1]);
    expect(criadas).toEqual(["delivery_contato_da_loja"]);
    expect(SQL).not.toMatch(/cardapio_publico|criar_pedido_delivery|registrar_venda_delivery/);
    expect(SQL).not.toMatch(/CREATE POLICY|DROP POLICY|DISABLE ROW LEVEL SECURITY/);
  });

  it("confere ao vivo no banco: coluna, CHECK, a régua contra telefone_br_valido, a função, as permissões e a resposta", () => {
    expect(SQL).toMatch(/DO \$conf\$/);
    expect(SQL).toContain("pg_get_constraintdef");
    expect(SQL).toContain("public.telefone_br_valido(");
    expect(SQL).toContain("p.prosecdef");
    expect(SQL).toMatch(/has_function_privilege\('public', 'public\.delivery_contato_da_loja\(text\)', 'EXECUTE'\)/);
    expect(SQL).toMatch(/has_function_privilege\('anon', 'public\.delivery_contato_da_loja\(text\)', 'EXECUTE'\)/);
    expect(SQL).toMatch(/has_function_privilege\('authenticated', 'public\.delivery_contato_da_loja\(text\)', 'EXECUTE'\)/);
    expect(SQL).toMatch(/has_function_privilege\('anon', 'public\.delivery_tenant_por_slug\(text\)', 'EXECUTE'\)/);
    expect(SQL).toMatch(/IS DISTINCT FROM '\{"whatsapp": null\}'::jsonb/);
  });

  it("termina aceitando a referência do vigia com o próprio nome", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});

describe("o app", () => {
  it("a vitrine lê o número pela função nova, com o slug, e nunca pela tabela", () => {
    const dados = readFileSync(join(RAIZ, "src/features/delivery/dados/contatoDaLoja.js"), "utf8");
    expect(dados).toContain('supabase.rpc("delivery_contato_da_loja", { p_slug: slug })');
    expect(dados).not.toMatch(/\.from\(/);
  });

  it("os tipos do banco conhecem a coluna e a função", () => {
    const tipos = readFileSync(join(RAIZ, "src/types/database.ts"), "utf8");
    expect(tipos.match(/whatsapp_loja\??: string \| null/g)).toHaveLength(3);
    expect(tipos).toContain("delivery_contato_da_loja: { Args: { p_slug: string }; Returns: Json }");
  });
});
