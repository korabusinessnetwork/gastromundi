import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { GUIA_DO_SISTEMA, ITENS_DO_GUIA, TITULO_DO_GUIA, ABERTURA_DO_GUIA } from "../../../../supabase/functions/_shared/guiaDoSistema.js";
import { GUIA_DO_SISTEMA as GUIA_DA_CONVERSA, INSTRUCOES_JARVAS } from "../../../../supabase/functions/_shared/conversaJarvas.ts";

// Rodada 217: o guia das telas saiu de conversaJarvas.ts para um arquivo
// compartilhado (padrão do pacoteKora.js), para a tela e a IA lerem o mesmo
// texto. O pedido à IA tem de continuar byte a byte igual ao da 216 e 221:
// os hashes abaixo são do texto de antes da mudança (main em 26f91d0c).
// Depois disso as instruções mudaram de propósito duas vezes: o guia de uso
// com os trechos dos tutoriais (22/12/2026) e, na 20270227, a frase de quem
// conversa, que passou a ser alguém da equipe do estabelecimento (o Jarvas
// abriu para caixa e garçom), junto com o item "jarvas" do guia, que dizia que
// só a gerência pergunta. Os dois hashes são os do texto novo.
const sha = (s) => createHash("sha256").update(s).digest("hex");

describe("guia das telas compartilhado", () => {
  it("o texto montado é byte a byte o de antes, e as instruções à IA também", () => {
    expect(sha(GUIA_DO_SISTEMA)).toBe("9b57ee90224947bb7245e47da8b1e95dae152becb41fe85503999aa42714dc0a");
    expect(sha(INSTRUCOES_JARVAS)).toBe("4dcf79f6fa9ee81586a2a60f61180b9d901e6a66428259d8438e0151453794be");
  });

  it("conversaJarvas.ts só importa o guia, não tem uma cópia", () => {
    expect(GUIA_DA_CONVERSA).toBe(GUIA_DO_SISTEMA);
  });

  it("cada item do guia tem um id estável e o texto que a tela mostra", () => {
    expect(TITULO_DO_GUIA).toBe("GUIA DAS TELAS");
    expect(ABERTURA_DO_GUIA.length).toBeGreaterThan(20);
    const ids = ITENS_DO_GUIA.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of ITENS_DO_GUIA) {
      expect(i.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(i.texto.startsWith("- ")).toBe(false);
      expect(i.texto).not.toContain("—");
    }
    expect(ids).toEqual([
      "abrir_caixa", "fechar_caixa", "retirada", "vender", "cancelar_item", "cancelar_comanda", "cancelar_venda",
      "desconto", "estoque", "produtos", "relatorios", "usuarios", "assinatura", "delivery", "gestao", "painel", "jarvas",
    ]);
  });

  it("é JavaScript puro e congelado, para o Deno e o Vite lerem o mesmo arquivo", () => {
    expect(Object.isFrozen(ITENS_DO_GUIA)).toBe(true);
    expect(Object.isFrozen(ITENS_DO_GUIA[0])).toBe(true);
  });
});
