import { describe, it, expect, vi, beforeEach } from "vitest";

// Rodada 218: o app chama a função de borda jarvas-ler-cardapio com o PDF em
// base64. Aqui a chamada é dublada: nenhuma IA de verdade é chamada em teste.

const invoke = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: (...a) => invoke(...a) } } }));

import { lerCardapioPeloJarvas, emBase64, MAX_BYTES_PDF_JARVAS } from "./leituraPeloJarvas";

const arquivoPdf = (texto = "%PDF-1.4 teste", tamanho) => ({
  name: "cardapio.pdf",
  size: tamanho ?? texto.length,
  arrayBuffer: async () => new TextEncoder().encode(texto).buffer,
});

beforeEach(() => invoke.mockReset());

describe("emBase64", () => {
  it("converte os bytes em base64, mesmo em arquivo grande (em pedaços)", () => {
    const bytes = new Uint8Array(100000).fill(65);
    expect(emBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});

describe("lerCardapioPeloJarvas", () => {
  it("manda o PDF para a função do Jarvas e normaliza o que volta", async () => {
    invoke.mockResolvedValue({ data: { itens: '{"itens": [{"name": "X-Bacon", "price": "28,00", "category": "Lanches"}]}' }, error: null });
    const r = await lerCardapioPeloJarvas(arquivoPdf());
    expect(invoke).toHaveBeenCalledWith("jarvas-ler-cardapio", { body: { pdf: Buffer.from("%PDF-1.4 teste").toString("base64") } });
    expect(r.produtos).toEqual([{ name: "X-Bacon", price: 28, category: "Lanches" }]);
    expect(r.falhou).toBe(false);
  });

  it("PDF acima do teto nem sai do aparelho", async () => {
    const r = await lerCardapioPeloJarvas(arquivoPdf("%PDF", MAX_BYTES_PDF_JARVAS + 1));
    expect(invoke).not.toHaveBeenCalled();
    expect(r).toMatchObject({ produtos: [], falhou: true });
    expect(r.avisos[0].mensagem).toMatch(/6 MB/);
  });

  it("a recusa da função (limite do dia, permissão) aparece com a frase dela", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({ erro: "O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo." }) } },
    });
    const r = await lerCardapioPeloJarvas(arquivoPdf());
    expect(r).toMatchObject({ produtos: [], falhou: true });
    expect(r.avisos[0].mensagem).toMatch(/30 perguntas de hoje/);
  });

  it("sem resposta legível, frase genérica e sem detalhe técnico", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "FunctionsFetchError: 500 at host x" } });
    const r = await lerCardapioPeloJarvas(arquivoPdf());
    expect(r.avisos[0].mensagem).toBe("O Jarvas não conseguiu ler o cardápio agora. Tente de novo em instantes.");
  });

  it("exceção no caminho (o arquivo não abre) vira a mesma frase", async () => {
    const quebrado = { name: "c.pdf", size: 10, arrayBuffer: async () => { throw new Error("arquivo"); } };
    const r = await lerCardapioPeloJarvas(quebrado);
    expect(r).toMatchObject({ produtos: [], falhou: true });
    expect(r.avisos[0].mensagem).toBe("O Jarvas não conseguiu ler o cardápio agora. Tente de novo em instantes.");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("a leitura que a função diz já cobrada avisa que a pergunta foi gasta, com o motivo (ajuste 3 da revisão)", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({
        erro: "O cardápio é grande demais para ler de uma vez.", dica: "Mande o PDF em partes, algumas páginas por vez.",
        motivo: "grande-demais", pergunta_gasta: true,
      }) } },
    });
    const r = await lerCardapioPeloJarvas(arquivoPdf());
    expect(r).toMatchObject({ produtos: [], falhou: true, perguntaGasta: true, motivo: "grande-demais" });
    expect(r.avisos[0].mensagem).toBe(
      "O cardápio é grande demais para ler de uma vez. Essa leitura já usou 1 das perguntas de hoje do Jarvas. Mande o PDF em partes, algumas páginas por vez.",
    );
  });

  it("a falha que não cobrou não diz que a pergunta foi gasta", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({ erro: "O Jarvas não conseguiu ler o cardápio agora.", dica: "A pergunta de hoje não foi gasta. Tente de novo em instantes." }) } },
    });
    const r = await lerCardapioPeloJarvas(arquivoPdf());
    expect(r.perguntaGasta).toBeFalsy();
    expect(r.motivo).toBeUndefined();
    expect(r.avisos[0].mensagem).toBe("O Jarvas não conseguiu ler o cardápio agora. A pergunta de hoje não foi gasta. Tente de novo em instantes.");
  });
});
