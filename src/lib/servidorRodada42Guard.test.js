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


// Rodada 4.4: NFC-e antes de ligar.
describe("inutilizar-nfce (S-09)", () => {
  const src = ler("inutilizar-nfce");
  it("faixa com teto e só abaixo do próximo número", () => {
    expect(src).toMatch(/const MAX_FAIXA_INUTILIZACAO = 1000;/);
    expect(src).toMatch(/nNFFin - nNFIni \+ 1 > MAX_FAIXA_INUTILIZACAO/);
    expect(src).toMatch(/nNFFin >= Number\(config\.proximo_numero\)/);
    expect(src).toMatch(/select\("tenant_id, ativo, cnpj, uf, ambiente, url_inutilizacao, proximo_numero"\)/);
  });
});

describe("reenviar-nfce (S-08)", () => {
  it("a fila só pega nota com XML assinado", () => {
    const src = ler("reenviar-nfce");
    const fila = src.slice(src.indexOf('.from("nfce_emitidas")'), src.indexOf(".limit(LIMITE_LOTE)"));
    expect(fila).toMatch(/\.eq\("status", "pendente"\)/);
    expect(fila).toMatch(/\.eq\("xml_tipo", "assinado"\)/);
    expect(fila).toMatch(/\.not\("xml", "is", null\)/);
  });
});

describe("endereços da SEFAZ pela tabela (S-11)", () => {
  const casos = {
    "emitir-nfce": ["url_qrcode", "url_autorizacao"],
    "reenviar-nfce": ["url_autorizacao"],
    "cancelar-nfce": ["url_recepcao_evento"],
    "inutilizar-nfce": ["url_inutilizacao"],
  };
  for (const [f, campos] of Object.entries(casos)) {
    it(`${f} sobrescreve a config com enderecosDaSefaz`, () => {
      const src = ler(f);
      expect(src).toMatch(/const enderecosSefaz = enderecosDaSefaz\(config\.uf, config\.ambiente\);/);
      for (const c of campos) expect(src).toMatch(new RegExp(`config\\.${c} = enderecosSefaz\\.${c};`));
      expect(src.indexOf("enderecosDaSefaz(config.uf")).toBeGreaterThan(src.indexOf('.from("tenant_fiscal_config")'));
    });
  }
});

describe("emitir-nfce confere com a venda gravada (S-03)", () => {
  it("lê a venda pelo id e recusa o que não confere, antes de numerar", () => {
    const src = ler("emitir-nfce");
    expect(src).toMatch(/\.from\("vendas"\)\.select\("id, total, cancelada"\)\.eq\("id", vendaId\)\.maybeSingle\(\)/);
    expect(src).toMatch(/conferirNotaComVenda\(venda\?\.itens, vendaGravada\)/);
    expect(src.indexOf("conferirNotaComVenda(venda")).toBeLessThan(src.indexOf('rpc("proximo_numero_nfce"'));
  });
});

describe("trava de emissão por venda (S-04)", () => {
  const src = ler("emitir-nfce");
  it("pega a trava antes de numerar e solta no finally", () => {
    expect(src).toMatch(/supabase\.from\("nfce_emissao_trava"\)\.insert\(\{ venda_id: vendaId \}\)/);
    expect(src.indexOf('from("nfce_emissao_trava").insert')).toBeLessThan(src.indexOf('rpc("proximo_numero_nfce"'));
    expect(src).toMatch(/finally \{\s+if \(soltarTrava\) await soltarTrava\(\)\.catch\(\(\) => \{\}\);/);
    expect(src).toMatch(/motivo: "emissao_em_andamento"/);
  });
});

describe("tabela da trava (20270119)", () => {
  const sql = readFileSync(join(__dirname, "../../supabase/migrations/20270119_trava_emissao_nfce.sql"), "utf8");
  it("RLS, isolamento por estabelecimento e só quem emite", () => {
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = public\.tenant_atual_id\(\)\)/);
    expect(sql).toMatch(/IN \('caixa', 'gerente', 'admin'\)/);
    expect(sql).toMatch(/PRIMARY KEY \(tenant_id, venda_id\)/);
    expect(sql).toMatch(/REVOKE ALL ON public\.nfce_emissao_trava FROM anon;/);
  });
});
