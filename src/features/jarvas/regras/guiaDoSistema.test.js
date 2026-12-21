import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { GUIA_DO_SISTEMA, ITENS_DO_GUIA, TITULO_DO_GUIA, ABERTURA_DO_GUIA } from "../../../../supabase/functions/_shared/guiaDoSistema.js";
import { GUIA_DO_SISTEMA as GUIA_DA_CONVERSA, INSTRUCOES_JARVAS } from "../../../../supabase/functions/_shared/conversaJarvas.ts";

// Rodada 217: o guia das telas saiu de conversaJarvas.ts para um arquivo
// compartilhado (padrão do pacoteKora.js), para a tela e a IA lerem o mesmo
// texto. O pedido à IA tem de continuar byte a byte igual ao da 216 e 221:
// os hashes abaixo são do texto de antes da mudança (main em 26f91d0c).
const sha = (s) => createHash("sha256").update(s).digest("hex");

describe("guia das telas compartilhado", () => {
  it("o texto montado é byte a byte o de antes, e as instruções à IA também", () => {
    expect(sha(GUIA_DO_SISTEMA)).toBe("25997b4b845f778eaef3396174d7d98c317a42aabca665b434b29834767143fb");
    expect(sha(INSTRUCOES_JARVAS)).toBe("84e4bbfb5867485b249f0f46e988dbdd9a5f6afb56b6b0b8c79d3af8e07d749f");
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
