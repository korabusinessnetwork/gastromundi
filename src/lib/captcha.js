// Captcha do login e do cadastro (I-10 da revisão de 2026-12), pronto para
// ligar com o Cloudflare Turnstile, que é gratuito.
//
// O captcha do Supabase, quando ligado no painel (Authentication, Bot
// Protection), vale para TODO login e cadastro, não só para o cadastro. Por
// isso cada chamada ao Auth pede aqui um token novo (o token vale uma vez só).
//
// Sem `VITE_TURNSTILE_SITE_KEY` nada muda: não carrega script nenhum e o token
// é null. A chave pública e a secreta têm de ser ligadas juntas: chave no
// front sem a secreta no Supabase só atrasa o login; secreta no Supabase sem a
// chave no front derruba todo login. O passo a passo está nas pendências.
//
// O widget roda invisível ("interaction-only") e só aparece quando a
// Cloudflare pede uma confirmação, num canto fixo da tela.

import "./captcha.css";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const ERRO = "Não conseguimos confirmar que você não é um robô. Tente de novo.";
const ESPERA_MS = 30000;

function chavePublica() {
  return String(import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "").trim();
}

let carregando = null;

function carregarScript() {
  if (typeof window !== "undefined" && window.turnstile) return Promise.resolve(window.turnstile);
  if (carregando) return carregando;
  carregando = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.dataset.captcha = "turnstile";
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error(ERRO)));
    script.onerror = () => { carregando = null; reject(new Error(ERRO)); };
    document.head.appendChild(script);
  });
  return carregando;
}

function caixaDoWidget() {
  const caixa = document.createElement("div");
  caixa.className = "captcha-caixa";
  document.body.appendChild(caixa);
  return caixa;
}

/**
 * Um token novo do captcha, ou null quando o captcha não está ligado.
 * Lança Error com a frase para a tela quando a confirmação falha.
 *
 * @returns {Promise<string|null>}
 */
export async function tokenDoCaptcha() {
  const sitekey = chavePublica();
  if (!sitekey) return null;
  const turnstile = await carregarScript();
  const caixa = caixaDoWidget();
  let widget = null;
  try {
    return await new Promise((resolve, reject) => {
      const tempo = setTimeout(() => reject(new Error(ERRO)), ESPERA_MS);
      const fim = (fn) => (valor) => { clearTimeout(tempo); fn(valor); };
      widget = turnstile.render(caixa, {
        sitekey,
        execution: "execute",
        appearance: "interaction-only",
        callback: fim(resolve),
        "error-callback": fim(() => reject(new Error(ERRO))),
        "expired-callback": fim(() => reject(new Error(ERRO))),
      });
      turnstile.execute(widget);
    });
  } finally {
    if (widget != null) turnstile.remove(widget);
    caixa.remove();
  }
}

/**
 * As opções de uma chamada ao Supabase Auth com o token do captcha, quando ele
 * está ligado. Sem captcha, devolve as opções como vieram.
 *
 * @param {object} [opcoes]
 * @returns {Promise<object>}
 */
export async function comCaptcha(opcoes = {}) {
  const captchaToken = await tokenDoCaptcha();
  return captchaToken ? { ...opcoes, captchaToken } : opcoes;
}
