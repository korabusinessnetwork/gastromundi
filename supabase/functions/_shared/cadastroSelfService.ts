/**
 * Regras do cadastro sozinho (`kora.codes/comecar`), lado do servidor.
 *
 * Quem chama é a Edge Function `cadastro-self-service`. Mora aqui, fora do
 * index.ts, pelo mesmo motivo de `provisionamento.ts`: o index.ts chama
 * `Deno.serve` e importa de URL, então nenhum teste consegue carregá-lo. Este
 * módulo recebe banco, provedor de pagamento e Auth prontos por parâmetro e é
 * exercitado por `src/features/cadastro/regras/cadastroServidor.test.js`.
 *
 * O CAMINHO, depois que a pessoa criou a conta e escolheu o endereço:
 *
 *   aguardando_pagamento  o provedor diz "paga"   pago
 *   pago                  estabelecimento criado  (tenant_id gravado)
 *   (tenant_id gravado)   acesso do dono criado   pronto
 *
 * IDEMPOTÊNCIA, que é o que importa aqui: o mesmo pagamento nunca cria dois
 * estabelecimentos. Cada passo pode rodar de novo sem efeito:
 *   - criar o estabelecimento é a RPC `criar_estabelecimento_do_cadastro`
 *     (20261224), que trava a linha do cadastro com FOR UPDATE e devolve o
 *     estabelecimento que já existe quando `tenant_id` está preenchido. Criar
 *     e gravar o `tenant_id` acontecem na MESMA transação, então não existe
 *     instante em que o estabelecimento exista sem o cadastro saber dele;
 *   - o acesso do dono só é criado quando ainda não existe perfil para a conta;
 *   - concluir é a RPC `concluir_cadastro_self_service`, que também trava e
 *     não faz nada quando o cadastro já está pronto.
 * Se a borda cair no meio (tempo esgotado, rede), a próxima chamada, da tela
 * ou do aviso do gateway, continua do passo em que parou.
 *
 * PAGAMENTO CONFIRMADO NO SERVIDOR: a situação vem sempre do provedor
 * (`consultarSituacao`), com o id de cobrança que o PRÓPRIO servidor gravou no
 * cadastro. O navegador só pede "confira"; nunca diz que pagou. E a RPC que cria
 * o estabelecimento recusa cadastro que não esteja `pago`.
 */

import { MAX_NOME, MAX_USERNAME, MIN_USERNAME, normalizarSlug, normalizarUsername } from "./validacaoProvisionamento.ts";
import type { ProvedorPagamento, SituacaoCobranca } from "./pagamento.ts";
import { loginReservado } from "./loginReservado.ts";

/** Mesmo mínimo do banco (CHECK de `slug_desejado`) e do site. */
export const MIN_ENDERECO = 2;
export const MAX_RESPONSAVEL = 80;

export type SituacaoCadastro = "aguardando_pagamento" | "pago" | "pronto";

export interface Cadastro {
  id: string;
  auth_id: string;
  responsavel_nome: string;
  /** E-mail que a pessoa usou para criar a conta; fica como contato. */
  email: string;
  estabelecimento_nome: string;
  slug_desejado: string;
  situacao: SituacaoCadastro;
  provedor: string | null;
  cobranca_id: string | null;
  tenant_id: string | null;
  endereco_final: string | null;
  admin_username: string | null;
}

export interface DadosEstabelecimento {
  responsavel: string;
  estabelecimento: string;
  slug: string;
  /** CPF ou CNPJ de quem paga, só dígitos. O gateway exige. */
  documento: string;
}

export interface ResultadoValidacao {
  erro: string | null;
  campo: "responsavel" | "estabelecimento" | "endereco" | "documento" | null;
  dados: DadosEstabelecimento | null;
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function digitoVerificador(base: string, pesos: number[]): number {
  const soma = base.split("").reduce((acc, d, i) => acc + Number(d) * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** CPF (11) ou CNPJ (14) pelos dígitos verificadores, igual a src/lib/documento.js. */
export function documentoValido(valor: unknown): boolean {
  const d = String(valor ?? "").replace(/\D/g, "");
  if (d.length === 11) {
    if (/^(\d)\1+$/.test(d)) return false;
    const p1 = digitoVerificador(d.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const p2 = digitoVerificador(d.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return p1 === Number(d[9]) && p2 === Number(d[10]);
  }
  if (d.length === 14) {
    if (/^(\d)\1+$/.test(d)) return false;
    const p1 = digitoVerificador(d.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const p2 = digitoVerificador(d.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return p1 === Number(d[12]) && p2 === Number(d[13]);
  }
  return false;
}

function recusa(campo: ResultadoValidacao["campo"], erro: string): ResultadoValidacao {
  return { erro, campo, dados: null };
}

/**
 * Valida o que a tela manda na etapa do estabelecimento. A tela valida igual
 * antes de enviar; esta é a fronteira de verdade, porque o corpo pode ter sido
 * montado à mão.
 */
export function validarDadosEstabelecimento(body: unknown): ResultadoValidacao {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return recusa(null, "Dados inválidos.");
  }
  const corpo = body as Record<string, unknown>;

  const responsavel = texto(corpo.responsavel);
  if (responsavel.length < 2) return recusa("responsavel", "Diga como podemos te chamar.");
  if (responsavel.length > MAX_RESPONSAVEL) return recusa("responsavel", "Nome muito longo.");

  const estabelecimento = texto(corpo.estabelecimento);
  if (estabelecimento.length < 2) return recusa("estabelecimento", "Diga o nome do seu negócio.");
  if (estabelecimento.length > MAX_NOME) {
    return recusa("estabelecimento", `O nome pode ter no máximo ${MAX_NOME} caracteres.`);
  }

  const slug = normalizarSlug(texto(corpo.endereco));
  if (slug.length < MIN_ENDERECO) {
    return recusa("endereco", "Escolha um endereço com pelo menos 2 letras ou números.");
  }

  const documento = texto(corpo.documento).replace(/\D/g, "");
  if (!documentoValido(documento)) return recusa("documento", "Confira o CPF ou CNPJ, ele não está certo.");

  return { erro: null, campo: null, dados: { responsavel, estabelecimento, slug, documento } };
}

/**
 * Usuário de acesso do dono: o primeiro nome, sem acento e em minúsculas
 * ("Maria José" vira "maria"). Nome que não rende 3 caracteres vira "admin".
 * O estabelecimento acabou de nascer, então não há com quem colidir.
 *
 * O login delivery é reservado para os pedidos do delivery (ajuste da revisão
 * da rodada 335): o primeiro nome que daria esse login também vira "admin".
 * Aqui ninguém digita o login, e ele nasce depois do pagamento, então não há
 * frase de recusa: recusar deixaria sem acesso quem já pagou.
 */
export function usuarioDoResponsavel(nome: unknown): string {
  const primeiro = String(nome ?? "").trim().split(/\s+/)[0] ?? "";
  const usuario = normalizarUsername(primeiro).slice(0, MAX_USERNAME);
  return usuario.length >= MIN_USERNAME && !loginReservado(usuario) ? usuario : "admin";
}

/** E-mail do Auth no namespace do estabelecimento (ADR-009), o mesmo que o login monta. */
export function emailDeAcesso(usuario: string, slug: string): string {
  return `${usuario}@${slug}.local`;
}

export type Passo = "sem_cadastro" | "sem_cobranca" | "consultar_pagamento" | "provisionar" | "pronto";

/** O que fazer com um cadastro, olhando só o que está gravado. */
export function decidirPasso(cadastro: Pick<Cadastro, "situacao" | "cobranca_id"> | null | undefined): Passo {
  if (!cadastro) return "sem_cadastro";
  if (cadastro.situacao === "pronto") return "pronto";
  if (cadastro.situacao === "pago") return "provisionar";
  // "criando:<hora>" é a reserva enquanto a cobrança nasce no gateway (S-05):
  // ainda não há o que consultar.
  const cobranca = cadastro.cobranca_id;
  return cobranca && !cobranca.startsWith("criando:") ? "consultar_pagamento" : "sem_cobranca";
}

/** O que fazer depois de perguntar ao provedor. */
export function decidirAposConsulta(situacao: SituacaoCobranca): "provisionar" | "aguardar" | "recusado" {
  if (situacao === "paga") return "provisionar";
  if (situacao === "recusada" || situacao === "cancelada") return "recusado";
  return "aguardar";
}

export interface EstabelecimentoCriado {
  id: string;
  slug: string;
  nome: string;
}

/** O que a orquestração precisa do banco. A borda implementa com o service role. */
export interface BancoCadastro {
  marcarPago(cadastroId: string): Promise<void>;
  criarEstabelecimento(cadastroId: string): Promise<EstabelecimentoCriado>;
  /** Usuário do perfil já ligado a esta conta, ou null. */
  usuarioDoPerfil(authId: string): Promise<string | null>;
  criarPerfil(perfil: { authId: string; tenantId: string; nome: string; usuario: string }): Promise<void>;
  concluir(cadastroId: string, usuario: string): Promise<void>;
}

export interface AuthCadastro {
  /** Passa a conta para o namespace do estabelecimento, mantendo a senha que a pessoa escolheu. */
  moverCredencial(authId: string, email: string, metadados: Record<string, unknown>): Promise<void>;
}

export type Resultado =
  | { situacao: "pronto"; endereco: string; usuario: string }
  | { situacao: "aguardando_pagamento" }
  | { situacao: "pagamento_recusado" }
  | { situacao: "sem_cobranca" }
  | { situacao: "sem_cadastro" };

/**
 * Leva o cadastro até onde der: confere o pagamento no provedor, cria o
 * estabelecimento, cria o acesso do dono e conclui. Pode ser chamada quantas
 * vezes for preciso; ver o cabeçalho.
 *
 * Falha de banco ou de Auth sobe como exceção. Nada fica pela metade de um
 * jeito que impeça a próxima tentativa.
 */
export async function avancarCadastro(
  cadastro: Cadastro | null,
  deps: { provedor: ProvedorPagamento | null; banco: BancoCadastro; auth: AuthCadastro },
): Promise<Resultado> {
  const passo = decidirPasso(cadastro);
  if (!cadastro || passo === "sem_cadastro") return { situacao: "sem_cadastro" };
  if (passo === "pronto") {
    return { situacao: "pronto", endereco: cadastro.endereco_final ?? "", usuario: cadastro.admin_username ?? "" };
  }
  if (passo === "sem_cobranca") return { situacao: "sem_cobranca" };

  if (passo === "consultar_pagamento") {
    // Sem provedor ligado não há como confirmar nada: fica aguardando.
    if (!deps.provedor || deps.provedor.nome !== cadastro.provedor) return { situacao: "aguardando_pagamento" };
    const decisao = decidirAposConsulta(await deps.provedor.consultarSituacao(cadastro.cobranca_id as string));
    if (decisao === "aguardar") return { situacao: "aguardando_pagamento" };
    if (decisao === "recusado") return { situacao: "pagamento_recusado" };
    await deps.banco.marcarPago(cadastro.id);
  }

  const estabelecimento = await deps.banco.criarEstabelecimento(cadastro.id);

  let usuario = await deps.banco.usuarioDoPerfil(cadastro.auth_id);
  if (!usuario) {
    usuario = usuarioDoResponsavel(cadastro.responsavel_nome);
    await deps.auth.moverCredencial(cadastro.auth_id, emailDeAcesso(usuario, estabelecimento.slug), {
      name: cadastro.responsavel_nome,
      username: usuario,
      role: "admin",
      email_contato: cadastro.email,
    });
    await deps.banco.criarPerfil({
      authId: cadastro.auth_id,
      tenantId: estabelecimento.id,
      nome: cadastro.responsavel_nome,
      usuario,
    });
  }

  await deps.banco.concluir(cadastro.id, usuario);
  return { situacao: "pronto", endereco: estabelecimento.slug, usuario };
}
