// @vitest-environment jsdom
//
// I-10: captcha pronto para ligar. O captcha do Supabase, quando ligado no
// painel, vale para todo login e cadastro; por isso cada chamada ao Auth pede
// um token novo aqui. Sem a chave pública, nada muda: não carrega script e
// devolve null.
import { describe, it, expect, vi, afterEach } from "vitest";
import { tokenDoCaptcha, comCaptcha } from "./captcha";

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.turnstile;
  document.head.querySelectorAll("script[data-captcha]").forEach((s) => s.remove());
});

describe("captcha", () => {
  it("sem chave pública: devolve null e não carrega nada", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    expect(await tokenDoCaptcha()).toBeNull();
    expect(document.head.querySelector("script[data-captcha]")).toBeNull();
  });

  it("sem chave, comCaptcha não mexe nas opções", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    expect(await comCaptcha({ data: { name: "Ana" } })).toEqual({ data: { name: "Ana" } });
  });

  it("com chave: pede um token novo ao Turnstile e põe nas opções", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "0x4AAA-chave-publica");
    window.turnstile = {
      render: vi.fn((_el, cfg) => { setTimeout(() => cfg.callback("tok-1"), 0); return "w1"; }),
      execute: vi.fn(),
      remove: vi.fn(),
    };
    const opcoes = await comCaptcha({ data: { name: "Ana" } });
    expect(opcoes).toEqual({ data: { name: "Ana" }, captchaToken: "tok-1" });
    expect(window.turnstile.render.mock.calls[0][1]).toMatchObject({ sitekey: "0x4AAA-chave-publica", execution: "execute" });
    expect(window.turnstile.remove).toHaveBeenCalledWith("w1");
  });

  it("falha do captcha vira erro em português, sem token", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "0x4AAA-chave-publica");
    window.turnstile = {
      render: vi.fn((_el, cfg) => { setTimeout(() => cfg["error-callback"]("x"), 0); return "w2"; }),
      execute: vi.fn(),
      remove: vi.fn(),
    };
    await expect(tokenDoCaptcha()).rejects.toThrow("Não conseguimos confirmar que você não é um robô. Tente de novo.");
  });
});
