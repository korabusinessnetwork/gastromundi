import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  MODELO_LEITURA_CARDAPIO,
  MAX_BYTES_PDF,
  validarPdf,
  montarPedidoLeitura,
  lerRespostaLeitura,
  decidirAcessoCardapio,
  ESQUEMA_ITENS,
} from "../../../../supabase/functions/jarvas-ler-cardapio/regras.ts";

// Rodada 218: a leitura do cardápio pelo Jarvas (Claude), a última da fila,
// só depois da leitura grátis. Regras puras da função de borda; nenhuma
// chamada de verdade à API sai daqui.

const pdfMinimo = Buffer.from("%PDF-1.4\n%fim\n").toString("base64");

describe("validarPdf", () => {
  it("aceita o PDF em base64, com ou sem o prefixo de data URL", () => {
    expect(validarPdf(pdfMinimo)).toEqual({ ok: true, dados: pdfMinimo });
    expect(validarPdf(`data:application/pdf;base64,${pdfMinimo}`)).toEqual({ ok: true, dados: pdfMinimo });
  });

  it("recusa o que não é PDF", () => {
    expect(validarPdf(Buffer.from("<html>oi</html>").toString("base64"))).toMatchObject({ ok: false, mensagem: "O arquivo não é um PDF." });
    expect(validarPdf("não é base64!")).toMatchObject({ ok: false });
    expect(validarPdf(123)).toMatchObject({ ok: false, mensagem: "Nenhum PDF de cardápio recebido." });
    expect(validarPdf("")).toMatchObject({ ok: false });
  });

  it("recusa o PDF acima de 6 MB, com o que fazer", () => {
    const grande = "A".repeat(Math.ceil(MAX_BYTES_PDF / 3) * 4 + 4);
    expect(validarPdf(grande)).toEqual({ ok: false, mensagem: "O PDF passa de 6 MB. Envie só as páginas do cardápio." });
  });
});

describe("montarPedidoLeitura", () => {
  it("usa o Claude Haiku 5.5, o PDF como documento e a saída estruturada", () => {
    const corpo = montarPedidoLeitura(pdfMinimo);
    expect(MODELO_LEITURA_CARDAPIO).toBe("claude-haiku-5-5");
    expect(corpo.model).toBe("claude-haiku-5-5");
    expect(corpo.messages[0].content[0]).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: pdfMinimo },
    });
    expect(corpo.output_config).toEqual({ effort: "low", format: { type: "json_schema", schema: ESQUEMA_ITENS } });
    // O Haiku 5.5 recusa temperatura fora do padrão e pensamento por orçamento.
    expect(corpo).not.toHaveProperty("temperature");
    expect(corpo).not.toHaveProperty("thinking");
  });

  it("o pedido manda não inventar e separar os tamanhos no nome", () => {
    const { system } = montarPedidoLeitura(pdfMinimo);
    expect(system).toMatch(/NUNCA invente/);
    expect(system).toMatch(/Pizza Calabresa P/);
  });
});

describe("lerRespostaLeitura", () => {
  it("junta o texto da resposta, sem os blocos de pensamento", () => {
    expect(lerRespostaLeitura({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"itens": []}' }] }))
      .toEqual({ itens: '{"itens": []}' });
  });

  it("recusa, resposta cortada e resposta vazia viram frase para a tela", () => {
    expect(lerRespostaLeitura({ stop_reason: "refusal", content: [] })).toMatchObject({ erro: "O Jarvas não conseguiu ler este PDF." });
    expect(lerRespostaLeitura({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] })).toMatchObject({ erro: "O cardápio é grande demais para ler de uma vez." });
    expect(lerRespostaLeitura({ stop_reason: "end_turn", content: [] })).toMatchObject({ erro: "O Jarvas não achou itens com preço neste PDF." });
    expect(lerRespostaLeitura(null)).toMatchObject({ erro: expect.any(String) });
  });
});

describe("decidirAcessoCardapio", () => {
  it("com o acesso liberado pelo banco, segue", () => {
    expect(decidirAcessoCardapio({ permitido: true }, null)).toEqual({ segue: true });
  });

  it("recusado pelo banco, devolve a frase do banco", () => {
    expect(decidirAcessoCardapio({ permitido: false, mensagem: "O plano do estabelecimento não inclui o Jarvas." }, null))
      .toEqual({ segue: false, status: 403, mensagem: "O plano do estabelecimento não inclui o Jarvas." });
  });

  it("falha fechado: sem a função no banco ou sem resposta, não gasta pergunta paga", () => {
    expect(decidirAcessoCardapio(null, { code: "PGRST202" })).toMatchObject({ segue: false, status: 503 });
    expect(decidirAcessoCardapio(null, { code: "08006" })).toMatchObject({ segue: false, status: 503 });
    expect(decidirAcessoCardapio(null, null)).toMatchObject({ segue: false, status: 403 });
    expect(decidirAcessoCardapio({ permitido: "true" }, null)).toMatchObject({ segue: false });
  });
});

describe("a função de borda", () => {
  const fonte = readFileSync(join(process.cwd(), "supabase/functions/jarvas-ler-cardapio/index.ts"), "utf8");
  const pos = (trecho) => {
    const i = fonte.indexOf(trecho);
    expect(i, trecho).toBeGreaterThan(-1);
    return i;
  };

  it("confere quem chama, o acesso no banco e o PDF antes de contar a pergunta, e conta antes de chamar a IA", () => {
    const papel = pos("decidirAcesso(callerData, PAPEIS_GERENCIA)");
    const acesso = pos('rpc("jarvas_acesso_cardapio")');
    const pdf = pos("validarPdf(");
    const chave = pos('Deno.env.get("ANTHROPIC_API_KEY")');
    const cota = pos('rpc("jarvas_consumir_pergunta")');
    const ia = pos("https://api.anthropic.com/v1/messages");
    expect(papel).toBeLessThan(acesso);
    expect(acesso).toBeLessThan(pdf);
    expect(pdf).toBeLessThan(chave);
    expect(chave).toBeLessThan(cota);
    expect(cota).toBeLessThan(ia);
  });

  it("devolve a pergunta quando a leitura não chega, com a chave de servidor", () => {
    expect(fonte).toContain("if (!respondeu && devolucao) await devolverPergunta(devolucao);");
    expect(fonte).toContain('admin.rpc("jarvas_devolver_pergunta", params)');
  });

  it("a chave da IA não aparece em log nem na resposta", () => {
    expect(fonte).not.toMatch(/console\.\w+\([^)]*apiKey/);
    expect(fonte).toMatch(/"x-api-key": apiKey/);
  });
});
