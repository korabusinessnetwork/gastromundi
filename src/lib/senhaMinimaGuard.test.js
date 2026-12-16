import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIN_SENHA } from "@/features/sessao/regras/senha";

// Onda 6 (3.2 do plano do que faltou): a senha mínima era 8 no cadastro pelo
// site e 6 nas outras portas. O servidor (Deno) não importa a regra do
// navegador, então tem a própria constante; este guarda reprova se as duas
// voltarem a divergir.
describe("senha mínima igual no navegador e no servidor", () => {
  it("o MIN_SENHA das funções do servidor é o mesmo do navegador", () => {
    const ts = readFileSync(join(__dirname, "../../supabase/functions/_shared/validacaoProvisionamento.ts"), "utf8");
    const m = ts.match(/export const MIN_SENHA = (\d+);/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBe(MIN_SENHA);
  });
});
