// I-10: o cadastro (/comecar) manda o token do captcha ao criar a conta e ao entrar.
import { describe, it, expect, vi, beforeEach } from "vitest";

const auth = vi.hoisted(() => ({
  signUp: vi.fn(() => Promise.resolve({ data: { session: {}, user: {} }, error: null })),
  signInWithPassword: vi.fn(() => Promise.resolve({ data: { session: {} }, error: null })),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth }) }));
const captcha = vi.hoisted(() => ({ comCaptcha: vi.fn(async (o = {}) => ({ ...o, captchaToken: "tok-c" })) }));
vi.mock("@/lib/captcha", () => captcha);

import { criarConta, entrar } from "./cadastro";

beforeEach(() => { auth.signUp.mockClear(); auth.signInWithPassword.mockClear(); });

describe("cadastro com captcha", () => {
  it("criar a conta leva o token junto das opções de sempre", async () => {
    await criarConta({ nome: "Ana", email: "Ana@X.com", senha: "segredo123" });
    expect(auth.signUp.mock.calls[0][0].options).toMatchObject({ captchaToken: "tok-c", data: { name: "Ana" } });
  });

  it("entrar leva o token", async () => {
    await entrar({ email: "ana@x.com", senha: "segredo123" });
    expect(auth.signInWithPassword.mock.calls[0][0]).toMatchObject({ options: { captchaToken: "tok-c" } });
  });

  it("captcha que não confirma vira mensagem", async () => {
    captcha.comCaptcha.mockRejectedValueOnce(new Error("Não conseguimos confirmar que você não é um robô. Tente de novo."));
    const r = await criarConta({ nome: "Ana", email: "ana@x.com", senha: "segredo123" });
    expect(r).toMatchObject({ ok: false, erro: "Não conseguimos confirmar que você não é um robô. Tente de novo." });
    expect(auth.signUp).not.toHaveBeenCalled();
  });
});
