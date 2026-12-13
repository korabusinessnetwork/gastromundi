import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { lerCorpoJson } from "../../supabase/functions/_shared/guardaEntrada.ts";

// Rodada 4.2 da revisão de 2026-12: corpo malformado vira 400 em vez de 500
// (S-15), erro cru do Supabase ou do Google não chega à tela (S-12), senha
// com limite também na troca (S-15, X-17).
const ler = (f) => readFileSync(join(__dirname, "../../supabase/functions", f, "index.ts"), "utf8");

describe("lerCorpoJson", () => {
  it("corpo que não é JSON de objeto volta null", async () => {
    expect(await lerCorpoJson(new Request("http://x", { method: "POST", body: "{quebrado" }))).toBeNull();
    expect(await lerCorpoJson(new Request("http://x", { method: "POST", body: "[1,2]" }))).toBeNull();
    expect(await lerCorpoJson(new Request("http://x", { method: "POST", body: "null" }))).toBeNull();
  });
  it("objeto volta como veio", async () => {
    expect(await lerCorpoJson(new Request("http://x", { method: "POST", body: '{"a":1}' }))).toEqual({ a: 1 });
  });
});

describe("manage-user", () => {
  const src = ler("manage-user");
  it("lê o corpo com lerCorpoJson e responde 400 quando ele é inválido", () => {
    expect(src).toMatch(/const body = await lerCorpoJson\(req\);\s+if \(!body\) return json\(\{ error: "Pedido inválido\." \}, 400\);/);
    expect(src).not.toMatch(/await req\.json\(\)/);
  });
  it("troca de senha tem os mesmos limites da criação", () => {
    const troca = src.slice(src.indexOf('if (action === "update_password")'), src.indexOf('if (action === "delete")'));
    expect(troca).toMatch(/password\.length < MIN_SENHA \|\| password\.length > MAX_SENHA/);
  });
  it("erro do Auth não vai cru para a tela", () => {
    expect(src).not.toMatch(/json\(\{ error: error\.message \}/);
  });
});

describe("ler-cardapio-ia e jarvas-assistente", () => {
  it("corpo lido por lerCorpoJson nas duas", () => {
    for (const f of ["ler-cardapio-ia", "jarvas-assistente"]) {
      expect(ler(f)).toMatch(/await lerCorpoJson\(req\)/);
      expect(ler(f)).not.toMatch(/await req\.json\(\)/);
    }
  });

  it("nenhuma frase de tela cita variável de ambiente ou o texto cru do Google", () => {
    const leitura = ler("ler-cardapio-ia").split("\n").filter((l) => !/^\s*(\*|\/\/)/.test(l)).join("\n");
    expect(leitura).not.toMatch(/(erro|dica|motivo):[^\n]*GEMINI_/);
    expect(leitura).not.toMatch(/\(Google: \$\{/);
    const jarvas = ler("jarvas-assistente");
    expect(jarvas).not.toMatch(/error: "ANTHROPIC_API_KEY/);
  });

  it("Jarvas confere a chave antes de gastar a pergunta do dia", () => {
    const j = ler("jarvas-assistente");
    expect(j.indexOf('Deno.env.get("ANTHROPIC_API_KEY")')).toBeLessThan(j.indexOf("jarvas_consumir_pergunta"));
    expect(j).not.toMatch(/GastroMundi/);
  });
});

