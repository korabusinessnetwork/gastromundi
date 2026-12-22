// Supabase Auth, a única porta do app para entrar, sair e ler a sessão
// (ADR-015, tarefas 1.5 e 2.2 do plano de refatoração). As funções devolvem o
// mesmo resultado do supabase-js, sem interpretar.

import { supabase } from "@/lib/supabase";

const protegidas = new WeakSet();
// Um por provedor de sessão no ar. Na página de verdade há um só.
const quemSabeSeHaAlguem = new Set();

/** O pedido que não saiu. A mensagem é a que `isErroDeRede` reconhece ("tempo limite"). */
class LoginSemRenovar extends Error {
  constructor(resposta) {
    super("Não conseguimos confirmar o seu login com o servidor (tempo limite). Confira a internet e tente de novo.");
    this.resposta = resposta;
  }
}

/**
 * Com alguém trabalhando nesta aba, nenhum pedido sai como visitante (segundo ajuste
 * da revisão da rodada 235).
 *
 * O supabase-js pergunta a sessão (`auth.getSession`) antes de CADA pedido. Quando o
 * login venceu e a renovação não teve resposta, a sessão vem vazia, com o erro, e ele
 * segue com a chave pública. E guarda a falha por 60 segundos: nesse prazo faz isso
 * com a internet já de volta. O banco então recusava a venda da fila, que saía dela, e
 * devolvia as listas vazias sem erro, que a tela mostrava e guardava por cima da cópia
 * do aparelho. Aqui a pergunta falha, e o pedido vira o que é, uma falha de internet:
 * a venda espera na fila, a fila para, e a abertura segue pela cópia.
 *
 * Um lugar só, por onde passam todos os pedidos: quem grava ou lê não precisa lembrar.
 * O `Proxy` troca a chamada e mais nada da função.
 *
 * @param {() => boolean} haAlguemEmUso - conferido no começo de cada pedido
 * @returns {() => void} este provedor saiu do ar: a pergunta dele não conta mais
 */
export function naoPedirComoVisitante(haAlguemEmUso) {
  quemSabeSeHaAlguem.add(haAlguemEmUso);
  protegerPerguntaDaSessao();
  return () => { quemSabeSeHaAlguem.delete(haAlguemEmUso); };
}

function protegerPerguntaDaSessao() {
  const { auth } = supabase;
  if (typeof auth?.getSession !== "function" || protegidas.has(auth.getSession)) return;
  const protegida = new Proxy(auth.getSession, {
    async apply(perguntar, _dono, args) {
      const emUso = [...quemSabeSeHaAlguem].some((haAlguem) => haAlguem());
      const resposta = await Reflect.apply(perguntar, auth, args);
      // Com ou sem erro: o login que outra aba apagou volta vazio e sem erro nenhum.
      if (emUso && !resposta?.data?.session) throw new LoginSemRenovar(resposta);
      return resposta;
    },
  });
  protegidas.add(protegida);
  auth.getSession = protegida;
}

/** A sessão, ou o motivo de ela não ter vindo: quem abre o app decide por ele. */
export async function obterSessaoAuth() {
  try {
    return await supabase.auth.getSession();
  } catch (erro) {
    if (erro instanceof LoginSemRenovar) return erro.resposta;
    throw erro;
  }
}

/** `captchaToken` só existe com o captcha ligado (I-10, src/lib/captcha.js). */
export function entrarComSenha(email, password, captchaToken = null) {
  return supabase.auth.signInWithPassword(
    captchaToken ? { email, password, options: { captchaToken } } : { email, password },
  );
}

/**
 * `soEsteNavegador`: encerra só o login guardado aqui, e a conta segue nos outros
 * aparelhos dela. Sem isso, sai de todos.
 */
export function sairDoAuth({ soEsteNavegador = false } = {}) {
  return soEsteNavegador ? supabase.auth.signOut({ scope: "local" }) : supabase.auth.signOut();
}

/** Devolve `{ data: { subscription } }`, como o supabase-js. */
export function aoMudarSessaoAuth(callback) {
  return supabase.auth.onAuthStateChange(callback);
}
