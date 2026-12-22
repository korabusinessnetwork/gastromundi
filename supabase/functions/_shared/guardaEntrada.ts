/**
 * Guardas de entrada das Edge Functions: quem pode chamar e o que o corpo
 * pode conter.
 *
 * Vive aqui, fora dos index.ts, pelo mesmo motivo de
 * `validacaoProvisionamento.ts`: o index.ts chama `Deno.serve` no topo e
 * importa de URL, então nenhum teste consegue carregá-lo. Este módulo não
 * toca em nada do Deno e é exercitado por `src/lib/functionsGuardaEntrada.test.js`.
 *
 * O FURO QUE ISTO FECHA
 * As cinco funções não-fiscais decidiam o acesso olhando só o PAPEL:
 *
 *     if (callerData?.role !== "admin") return 403;
 *
 * `public.users` tem `active boolean NOT NULL DEFAULT true`, e o app inteiro
 * honra essa coluna: o login busca o perfil com `.eq("active", true)` e a
 * lista de usuários também (src/context/AppContext.jsx). Desativar é como o
 * sistema tira alguém de circulação sem apagar o histórico dele.
 *
 * Só que desativar a linha em `users` NÃO invalida o JWT já emitido, e nenhuma
 * Edge Function olhava a coluna. Pelo tempo de vida do token, um admin
 * desativado seguia podendo criar e apagar contas de acesso (`manage-user`),
 * gravar por cima do cardápio (`importar-dados`), ler o resumo do negócio
 * (`jarvas-assistente`) e queimar a cota de IA (`ler-cardapio-ia`) — e um
 * super-admin da plataforma desativado seguia criando estabelecimentos novos
 * (`provisionar-estabelecimento`), o papel mais poderoso do sistema. A tela
 * dizia que ele estava fora; o servidor, que estava dentro.
 */

import { avisarSentry } from "./sentry.ts";

/** Papéis aceitos por função — o mesmo gate que a tela já aplica. */
export const PAPEIS_ADMIN = ["admin"] as const;
export const PAPEIS_GERENCIA = ["admin", "gerente"] as const;
/**
 * Quem pode chegar às portas do Jarvas (20270227): a equipe do
 * estabelecimento. Serve só para a conferência do cadastro ativo; a decisão
 * por cargo é a escolha do estabelecimento (config 'jarvas_para'), conferida
 * em decidirPortasDoJarvas e, de verdade, no banco (jarvas_portas_do_login,
 * pela jarvas_consumir_pergunta). Nunca 'plataforma'.
 */
export const PAPEIS_JARVAS = ["admin", "gerente", "caixa", "garcom"] as const;
export const PAPEIS_IMPORTACAO = ["plataforma", "admin"] as const;
/** Só o Console da Plataforma — criar estabelecimento não é ação de cliente. */
export const PAPEIS_PLATAFORMA = ["plataforma"] as const;
/**
 * Emitir NFC-e (e reenviar a que ficou em contingência) é ato de CAIXA: o
 * cupom sai junto com o pagamento e o front chama a função com o JWT de quem
 * está na frente de caixa. Por isso a lista é mais larga que PAPEIS_GERENCIA —
 * mas o GARÇOM fica de fora: quem só tira pedido não emite documento fiscal em
 * nome do estabelecimento. Cancelar continua em PAPEIS_GERENCIA e inutilizar
 * faixa em PAPEIS_ADMIN — atos irreversíveis pesam mais que emitir.
 */
export const PAPEIS_FISCAL_EMISSAO = ["admin", "gerente", "caixa"] as const;

export type MotivoRecusa = "sem_perfil" | "inativo" | "papel";

export interface PerfilChamador {
  role?: unknown;
  active?: unknown;
}

export interface DecisaoAcesso {
  ok: boolean;
  motivo: MotivoRecusa | null;
}

/**
 * Decide se o dono do JWT pode agir, a partir da linha de `users` dele.
 *
 * Falha FECHADO em tudo: sem perfil recusa, `active` diferente de `true`
 * recusa, papel fora da lista recusa. `active` é NOT NULL DEFAULT true no
 * banco, então o único jeito de ele chegar aqui indefinido é a consulta ter
 * esquecido de pedir a coluna — e nesse caso recusar é o certo, porque o
 * contrário seria liberar quem foi desativado por causa de um `select`
 * incompleto.
 *
 * O motivo volta separado da mensagem de propósito: cada função fala com um
 * público diferente ("Acesso restrito a administradores." no cadastro de
 * usuários, "Assistente disponível apenas para gerência." no Jarvas) e quem
 * escolhe a frase é a borda.
 */
export function decidirAcesso(
  perfil: PerfilChamador | null | undefined,
  papeisPermitidos: readonly string[],
): DecisaoAcesso {
  if (!perfil || typeof perfil !== "object") return { ok: false, motivo: "sem_perfil" };
  if (perfil.active !== true) return { ok: false, motivo: "inativo" };
  const papel = typeof perfil.role === "string" ? perfil.role : "";
  if (!papeisPermitidos.includes(papel)) return { ok: false, motivo: "papel" };
  return { ok: true, motivo: null };
}

/** Frase para a conta desativada — igual nas quatro funções. */
export const ERRO_INATIVO =
  "Sua conta foi desativada neste estabelecimento. Fale com o administrador.";

// ── As portas do Jarvas (rodada 222) ───────────────────────────────
//
// O FURO QUE ISTO FECHA (S-1 do raio-x do Jarvas de 2026-12-20)
// A jarvas-assistente conferia só o cargo. O gerente com a permissão Jarvas
// desligada em Configurações, Usuários, perguntava à IA, e o estabelecimento
// num plano sem o módulo jarvas também, enquanto o plano tivesse perguntas no
// dia. Agora, além do cargo (decidirAcesso), o módulo do plano e a permissão
// Jarvas efetiva, antes de gastar a pergunta do dia e de chamar a IA. O banco
// confere as mesmas portas no consumo (jarvas_portas_do_login, 20270222), com
// as mesmas frases; src/lib/jarvasPortasDoPlanoSqlGuard.test.js cobra que as
// frases dos dois lados são iguais.

export const ERRO_SEM_ESTABELECIMENTO_JARVAS = "O assistente só responde dentro de um estabelecimento.";
export const ERRO_PLANO_SEM_JARVAS = "O plano do estabelecimento não inclui o Jarvas.";
export const ERRO_MENSALIDADE_JARVAS =
  "O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
// 20270227: a recusa por cargo só acontece quando o estabelecimento deixou o
// Jarvas para a gerência; a frase diz onde mudar.
export const ERRO_CARGO_JARVAS =
  "O Jarvas está liberado só para a gerência neste estabelecimento. O administrador muda isso em Configurações.";
export const ERRO_SEM_PERMISSAO_JARVAS =
  "Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.";
const ERRO_PORTAS_SEM_LEITURA = "Não deu para conferir o acesso ao Jarvas agora. Tente de novo em instantes.";

/** Cargos com a permissão Jarvas ligada por padrão (src/constants/roles.js). */
export const CARGOS_COM_JARVAS_POR_PADRAO = ["admin", "gerente"] as const;

/**
 * Cargos da equipe que o estabelecimento libera ou não, pela escolha
 * 'jarvas_para' (20270227). Para eles a matriz por cargo não decide: o
 * controle do cargo é a própria escolha.
 */
export const CARGOS_DA_EQUIPE_NO_JARVAS = ["caixa", "garcom"] as const;

/** Quem pode usar o Jarvas no estabelecimento: "todos" ou "gerencia". */
export type JarvasPara = "todos" | "gerencia";

/**
 * A escolha gravada em config.jarvas_para, como o banco lê
 * (`value #>> '{}'`): só o texto "gerencia" fecha; ausente, nulo ou torto é
 * "todos", o padrão. Igual a jarvasParaValido de
 * src/features/jarvas/regras/quemUsaOJarvas.js (um teste cobra os dois).
 */
export function lerJarvasPara(valor: unknown): JarvasPara {
  return valor === "gerencia" ? "gerencia" : "todos";
}

const ehObjetoSimples = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const temChave = (o: Record<string, unknown>, chave: string) => Object.prototype.hasOwnProperty.call(o, chave);
// Como o banco lê (`->> 'jarvas' = 'true'`): o true do JSON ou o texto "true".
const ehSim = (v: unknown) => v === true || v === "true";

/**
 * A permissão Jarvas efetiva, como o app lê (mesclarPermissoes) e como o
 * banco confere (20270218, 20270221, 20270222): a do funcionário, quando a
 * chave existe; senão a do cargo neste estabelecimento; senão o padrão do
 * cargo. Permissões fora do formato de objeto contam como ausentes
 * (`jsonb_typeof = 'object'` no banco). Só "sim" libera.
 */
export function permissaoJarvasEfetiva(
  perfil: (PerfilChamador & { permissions?: unknown }) | null | undefined,
  matrizDoCargo: unknown,
): boolean {
  const pessoa = perfil?.permissions;
  if (ehObjetoSimples(pessoa) && temChave(pessoa, "jarvas")) return ehSim(pessoa.jarvas);
  if (ehObjetoSimples(matrizDoCargo) && temChave(matrizDoCargo, "jarvas")) return ehSim(matrizDoCargo.jarvas);
  const papel = typeof perfil?.role === "string" ? perfil.role : "";
  return (CARGOS_COM_JARVAS_POR_PADRAO as readonly string[]).includes(papel);
}

/**
 * A permissão Jarvas de caixa e garçom quando o estabelecimento deixou o
 * Jarvas para toda a equipe (20270227): a exceção da própria pessoa decide
 * quando existe; sem ela, libera. A matriz por cargo não entra.
 */
export function permissaoJarvasDaEquipe(perfil: (PerfilChamador & { permissions?: unknown }) | null | undefined): boolean {
  const pessoa = perfil?.permissions;
  if (ehObjetoSimples(pessoa) && temChave(pessoa, "jarvas")) return ehSim(pessoa.jarvas);
  return true;
}

export type DecisaoDasPortas = { segue: true } | { segue: false; status: number; mensagem: string };

/**
 * Decide as portas do Jarvas na função de borda, depois do cadastro ativo
 * (decidirAcesso com PAPEIS_JARVAS): o plano do estabelecimento com o módulo
 * jarvas (`tenant_atual_tem_modulo('jarvas')`), o cargo pela escolha do
 * estabelecimento (`jarvas_para`, 20270227) e a permissão Jarvas efetiva.
 * Falha fechado: a leitura que falha não libera (503, sem gastar a pergunta),
 * e só o `true` da leitura do plano abre a porta. Cada leitura só pesa quando
 * é ela que decide: a matriz do cargo, para a gerência sem a chave na pessoa;
 * a escolha do estabelecimento, para caixa e garçom. É a mesma regra de
 * jarvas_portas_do_login, que confere de novo ao contar a pergunta.
 */
export function decidirPortasDoJarvas(p: {
  perfil: (PerfilChamador & { permissions?: unknown }) | null | undefined;
  planoTemJarvas: unknown;
  erroDoPlano: unknown;
  matrizDoCargo: unknown;
  erroDaMatriz: unknown;
  jarvasPara?: unknown;
  erroDoJarvasPara?: unknown;
}): DecisaoDasPortas {
  if (p.erroDoPlano) return { segue: false, status: 503, mensagem: ERRO_PORTAS_SEM_LEITURA };
  if (p.planoTemJarvas !== true) return { segue: false, status: 403, mensagem: ERRO_PLANO_SEM_JARVAS };
  const papel = typeof p.perfil?.role === "string" ? p.perfil.role : "";
  if ((CARGOS_DA_EQUIPE_NO_JARVAS as readonly string[]).includes(papel)) {
    if (p.erroDoJarvasPara) return { segue: false, status: 503, mensagem: ERRO_PORTAS_SEM_LEITURA };
    if (lerJarvasPara(p.jarvasPara) !== "todos") return { segue: false, status: 403, mensagem: ERRO_CARGO_JARVAS };
    if (!permissaoJarvasDaEquipe(p.perfil)) return { segue: false, status: 403, mensagem: ERRO_SEM_PERMISSAO_JARVAS };
    return { segue: true };
  }
  if (!(PAPEIS_GERENCIA as readonly string[]).includes(papel)) {
    return { segue: false, status: 403, mensagem: ERRO_SEM_PERMISSAO_JARVAS };
  }
  const pessoa = p.perfil?.permissions;
  const decidePelaPessoa = ehObjetoSimples(pessoa) && temChave(pessoa, "jarvas");
  if (!decidePelaPessoa && p.erroDaMatriz) return { segue: false, status: 503, mensagem: ERRO_PORTAS_SEM_LEITURA };
  if (!permissaoJarvasEfetiva(p.perfil, p.matrizDoCargo)) {
    return { segue: false, status: 403, mensagem: ERRO_SEM_PERMISSAO_JARVAS };
  }
  return { segue: true };
}

/**
 * Mensagem pronta a partir da decisão: `inativo` tem causa própria (a pessoa
 * precisa saber que foi desativada, não que "não é admin"), o resto usa a
 * frase da função.
 */
export function mensagemRecusa(motivo: MotivoRecusa | null, padrao: string): string {
  return motivo === "inativo" ? ERRO_INATIVO : padrao;
}

// ── Histórico do Jarvas ────────────────────────────────────────────

export const MAX_TURNOS_HISTORICO = 6;
export const MAX_TEXTO_HISTORICO = 2000;

export interface TurnoConversa {
  role: "user" | "assistant";
  content: string;
}

/**
 * Converte o histórico que o cliente manda no formato que a API da Anthropic
 * aceita, descartando o que não é turno de verdade.
 *
 * O código anterior fazia `historico.slice(-6).map((m) => ({ role: m.papel === ... }))`
 * direto no que veio do corpo. Dois jeitos de quebrar, ambos sem defesa:
 * um item `null` no array estourava `m.papel` (TypeError → 500 "Erro interno
 * do assistente"), e um `texto` vazio virava um bloco de conteúdo vazio, que a
 * Anthropic recusa com 400 — a borda traduzia em 502 "Falha ao consultar o
 * assistente". Nos dois casos o gerente via defeito nosso por causa de um
 * corpo malformado.
 */
export function sanitizarHistorico(historico: unknown): TurnoConversa[] {
  if (!Array.isArray(historico)) return [];
  const turnos: TurnoConversa[] = [];
  for (const item of historico.slice(-MAX_TURNOS_HISTORICO)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { papel, texto } = item as { papel?: unknown; texto?: unknown };
    if (typeof texto !== "string") continue;
    const content = texto.trim().slice(0, MAX_TEXTO_HISTORICO);
    if (!content) continue;
    turnos.push({ role: papel === "jarvas" ? "assistant" : "user", content });
  }
  return turnos;
}

// ── Falha inesperada: registra dentro, devolve genérico fora ───────────
//
// O `catch` de fim de função pega o que ninguém previu — erro do Postgres,
// timeout de rede, parse de XML da SEFAZ. A mensagem dessas exceções conta
// nome de tabela, coluna, constraint, host interno e às vezes trecho do
// payload: material de reconhecimento para quem estiver sondando a API, e
// nada que ajude o operador do caixa. Então o texto cru vai para o log da
// função (visível a quem tem acesso ao projeto Supabase) e o cliente recebe
// só a etiqueta do incidente.
//
// Rejeição de negócio (SEFAZ rejeitou, senha curta, número já usado) NÃO
// passa por aqui — ela tem caminho próprio, com cStat/xMotivo, e continua
// sendo explicada por extenso na tela.
export function registrarFalhaInterna(contexto: string, e: unknown): string {
  const detalhe = e instanceof Error ? (e.stack ?? e.message) : String(e);
  console.error(`[${contexto}] falha inesperada:`, detalhe);
  avisarSentry(contexto, e);
  return "Erro interno. O detalhe técnico foi registrado no log da função.";
}

// ── Corpo do pedido (S-15) ──────────────────────────────────────────────
//
// `await req.json()` sem catch transformava um corpo malformado em 500 com o
// texto da exceção. Corpo que não é um objeto JSON volta null, e a função
// responde 400 "Pedido inválido.".
export async function lerCorpoJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const corpo = await req.json();
    return corpo && typeof corpo === "object" && !Array.isArray(corpo) ? corpo as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
