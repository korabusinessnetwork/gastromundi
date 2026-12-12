// I-10: com o captcha ligado, o login manda o token ao Supabase Auth.
import { describe, it, expect, vi, beforeEach } from "vitest";

const signIn = vi.hoisted(() => vi.fn(() => Promise.resolve({ data: {}, error: null })));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { signInWithPassword: signIn } } }));

import { entrarComSenha } from "./auth";

beforeEach(() => signIn.mockClear());

describe("entrarComSenha e o captcha", () => {
  it("sem token, chama o Auth como antes", async () => {
    await entrarComSenha("ana@casa.local", "segredo");
    expect(signIn).toHaveBeenCalledWith({ email: "ana@casa.local", password: "segredo" });
  });

  it("com token, manda nas opções", async () => {
    await entrarComSenha("ana@casa.local", "segredo", "tok-9");
    expect(signIn).toHaveBeenCalledWith({ email: "ana@casa.local", password: "segredo", options: { captchaToken: "tok-9" } });
  });
});
