import { createClient } from "@supabase/supabase-js";
import { criarFetchComTimeout } from "@/lib/redeTimeout";
import { normalizarSlug } from "@/lib/slugEstabelecimento";
import { comCaptcha } from "@/lib/captcha";

/**
 * Dados do cadastro sozinho (`kora.codes/comecar`). Única camada que fala com
 * o Supabase nesta funcionalidade.
 *
 * POR QUE UM CLIENTE PRÓPRIO, com outra chave de armazenamento: o site da Kora
 * roda dentro do mesmo app do PDV, e o `SessaoProvider` lê a sessão do
 * cliente padrão ao carregar. Uma conta recém-criada aqui ainda não tem perfil
 * em `users` (ela só ganha um quando o estabelecimento nasce), então o
 * provedor a tomaria por "conta desativada" e encerraria a sessão no primeiro
 * F5, no meio do cadastro. Com a sessão guardada em outra chave, as duas
 * nunca se misturam.
 *
 * Nenhuma função aqui lança: todas devolvem `{ ok, ... }` com uma frase pronta
 * para a tela. O detalhe técnico não vai ao console (pode ter o que a pessoa
 * digitou).
 */

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL;
const CHAVE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY;
const CHAVE_SESSAO = "kora-cadastro-auth";
const FUNCAO = "cadastro-self-service";

let cliente = null;
function obterCliente() {
  if (!cliente) {
    cliente = createClient(URL_SUPABASE, CHAVE_ANON, {
      auth: { storageKey: CHAVE_SESSAO, persistSession: true, autoRefreshToken: true },
      global: { fetch: criarFetchComTimeout((...args) => fetch(...args)) },
    });
  }
  return cliente;
}

const ERRO_REDE = "Não conseguimos falar com o servidor agora. Confira a internet e tente de novo.";

/** Há uma conta de cadastro aberta neste navegador? */
export async function sessaoDoCadastro() {
  try {
    const { data } = await obterCliente().auth.getSession();
    return data?.session ?? null;
  } catch {
    return null;
  }
}

/**
 * Cria a conta (etapa 1). Se o e-mail já tem conta, tenta entrar com a senha
 * digitada: quem fechou a aba no meio do cadastro volta pelo mesmo formulário.
 *
 * @returns {Promise<{ ok: boolean, confirmarEmail?: boolean, erro?: string, campo?: string }>}
 */
export async function criarConta({ nome, email, senha }) {
  const credenciais = { email: String(email).trim().toLowerCase(), password: String(senha) };
  let options;
  try {
    // I-10: com o captcha ligado, o token vai junto (um novo por chamada).
    options = await comCaptcha({
      data: { name: String(nome).trim() },
      // Volta ao cadastro avisando que veio da confirmação: a tela abre o
      // "Entrar" em vez de "Crie sua conta", e segue de onde parou.
      emailRedirectTo: typeof window !== "undefined" ? `${window.location.origin}/comecar?confirmado=1` : undefined,
    });
  } catch (e) {
    return { ok: false, erro: e.message };
  }
  try {
    const { data, error } = await obterCliente().auth.signUp({ ...credenciais, options });
    if (!error && data?.session) return { ok: true };
    // Projeto com confirmação de e-mail ligada: a conta existe, falta o clique no link.
    if (!error && data?.user && !data.session) return { ok: false, confirmarEmail: true };

    const jaExiste = /already|registered|exists/i.test(error?.message ?? "");
    if (!jaExiste) return { ok: false, erro: "Não conseguimos criar sua conta agora. Tente de novo em instantes." };

    const entrou = await entrar(credenciais);
    if (entrou.ok) return { ok: true };
    return { ok: false, campo: "senha", erro: "Este e-mail já tem conta. Confira a senha para continuar." };
  } catch {
    return { ok: false, erro: ERRO_REDE };
  }
}

/** Entra numa conta de cadastro que já existe (depois de confirmar o e-mail, por exemplo). */
export async function entrar({ email, password, senha }) {
  let options;
  try {
    options = await comCaptcha();
  } catch (e) {
    return { ok: false, erro: e.message };
  }
  try {
    const credenciais = { email: String(email).trim().toLowerCase(), password: String(password ?? senha ?? "") };
    const { data, error } = await obterCliente().auth.signInWithPassword(
      options.captchaToken ? { ...credenciais, options } : credenciais,
    );
    if (error || !data?.session) return { ok: false, erro: "E-mail ou senha não conferem." };
    return { ok: true };
  } catch {
    return { ok: false, erro: ERRO_REDE };
  }
}

/** Sai da conta de cadastro deste navegador. */
export async function sairDoCadastro() {
  try {
    await obterCliente().auth.signOut();
  } catch {
    // Sem rede o token local some do mesmo jeito na próxima vez.
  }
}

/**
 * O endereço está livre? Pergunta enquanto a pessoa digita.
 *
 * @returns {Promise<{ ok: boolean, disponivel?: boolean, sugestao?: string|null }>}
 */
export async function verificarEndereco(endereco) {
  const slug = normalizarSlug(endereco);
  if (slug.length < 2) return { ok: false };
  try {
    const { data, error } = await obterCliente().rpc("endereco_disponivel", { p_slug: slug });
    if (error || !data || typeof data.disponivel !== "boolean") return { ok: false };
    return { ok: true, disponivel: data.disponivel, sugestao: data.sugestao ?? null };
  } catch {
    return { ok: false };
  }
}

/**
 * Lê a resposta da função, inclusive quando ela respondeu com erro (409, 400):
 * o corpo traz o código que a tela precisa (`venda_fechada`, `endereco_em_uso`).
 */
async function chamar(corpo) {
  try {
    const { data, error } = await obterCliente().functions.invoke(FUNCAO, { body: corpo });
    if (!error) return data ?? {};
    const resposta = error.context;
    if (resposta && typeof resposta.json === "function") {
      const lido = await resposta.json().catch(() => null);
      if (lido) return lido;
    }
    return { erro: "rede" };
  } catch {
    return { erro: "rede" };
  }
}

const MENSAGENS = {
  venda_fechada: "A venda online ainda não abriu.",
  sessao: "Sua sessão terminou. Entre de novo com seu e-mail e senha.",
  rede: ERRO_REDE,
};

function traduzir(resposta) {
  if (resposta?.erro === "endereco_em_uso") {
    return {
      ok: false,
      campo: "endereco",
      sugestao: resposta.sugestao ?? "",
      erro: resposta.sugestao
        ? `Este endereço já está em uso. Que tal ${resposta.sugestao}?`
        : "Este endereço já está em uso. Escolha outro.",
    };
  }
  if (resposta?.erro) {
    return {
      ok: false,
      codigo: resposta.erro,
      campo: resposta.campo ?? undefined,
      erro: resposta.mensagem || MENSAGENS[resposta.erro] || "Não conseguimos terminar agora. Tente de novo em instantes.",
    };
  }
  return { ok: true, ...resposta };
}

/**
 * Em que ponto está o cadastro desta conta (e o servidor continua de onde
 * parou, se o pagamento já tiver sido confirmado).
 */
export async function situacaoDoCadastro() {
  return traduzir(await chamar({ acao: "situacao" }));
}

/**
 * Paga o pacote: grava o negócio e o endereço, cria a cobrança e já tenta
 * concluir.
 */
export async function pagarPacote({ responsavel, estabelecimento, endereco, documento, forma, meses = 1 }) {
  return traduzir(await chamar({
    acao: "pagar",
    forma,
    meses,
    responsavel: String(responsavel ?? "").trim(),
    estabelecimento: String(estabelecimento ?? "").trim(),
    endereco: normalizarSlug(endereco),
    documento: String(documento ?? "").replace(/\D/g, ""),
  }));
}

/** Confere de novo o pagamento (gateway que confirma depois). */
export async function confirmarPagamento() {
  return traduzir(await chamar({ acao: "confirmar" }));
}
