// I-10: o login das pautas também manda o token do captcha quando ele está ligado.
import { describe, it, expect, vi, beforeEach } from "vitest";

const signIn = vi.hoisted(() => vi.fn(() => Promise.resolve({ data: { user: { email: "ana@socios.local" } }, error: null })));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { signInWithPassword: signIn } } }));
const captcha = vi.hoisted(() => ({ comCaptcha: vi.fn(async (o = {}) => o) }));
vi.mock("@/lib/captcha", () => captcha);

import { entrar } from "./pautasAuth";

beforeEach(() => { signIn.mockClear(); captcha.comCaptcha.mockImplementation(async (o = {}) => o); });

describe("pautas, login com captcha", () => {
  it("com captcha, o token vai nas opções", async () => {
    captcha.comCaptcha.mockImplementation(async (o = {}) => ({ ...o, captchaToken: "tok-p" }));
    await entrar("ana", "segredo");
    expect(signIn.mock.calls[0][0]).toMatchObject({ options: { captchaToken: "tok-p" } });
  });

  it("captcha que não confirma vira mensagem, sem ir ao Auth", async () => {
    captcha.comCaptcha.mockRejectedValue(new Error("Não conseguimos confirmar que você não é um robô. Tente de novo."));
    const r = await entrar("ana", "segredo");
    expect(r).toMatchObject({ ok: false, error: "Não conseguimos confirmar que você não é um robô. Tente de novo." });
    expect(signIn).not.toHaveBeenCalled();
  });
});
