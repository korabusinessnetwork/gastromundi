import { readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { CHAVES_CONFIG_DA_ABERTURA } from "./config";

/**
 * Varredura de 2026-12-17, achado C2 (rodada 190): `modo_pdv` e
 * `taxa_servico_percentual` eram gravadas mas não eram pedidas ao banco na
 * abertura, e o ajuste do dono voltava ao padrão ao reabrir. A abertura só traz
 * as chaves desta lista, então chave que o app grava e não está aqui é ajuste
 * que se perde. Esta guarda lê quem grava (`gravarConfig("chave", ...)`) e
 * cobra que toda chave gravada seja lida de volta.
 */
const QUEM_GRAVA = ["src/context/ConfigProvider.jsx", "src/context/CaixaProvider.jsx"];

function chavesGravadas(arquivo) {
  const fonte = readFileSync(join(process.cwd(), arquivo), "utf8");
  return [...fonte.matchAll(/gravarConfig\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
}

describe("chaves de config lidas na abertura", () => {
  it("inclui o modo do caixa e o percentual da taxa de serviço", () => {
    expect(CHAVES_CONFIG_DA_ABERTURA).toContain("modo_pdv");
    expect(CHAVES_CONFIG_DA_ABERTURA).toContain("taxa_servico_percentual");
  });

  it.each(QUEM_GRAVA)("toda chave que %s grava é lida de volta na abertura", (arquivo) => {
    const gravadas = chavesGravadas(arquivo);
    expect(gravadas.length, `nenhuma gravação encontrada em ${arquivo}`).toBeGreaterThan(0);
    const esquecidas = gravadas.filter((chave) => !CHAVES_CONFIG_DA_ABERTURA.includes(chave));
    expect(esquecidas).toEqual([]);
  });
});
