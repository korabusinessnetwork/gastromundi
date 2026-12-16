import { apenasDigitos, validarCpf, validarCnpj, formatarDocumento } from "@/lib/documento";
import { normalizarSlug, SLUGS_RESERVADOS, MAX_SLUG } from "@/lib/slugEstabelecimento";

/**
 * Regras do cadastro sozinho (`kora.codes/comecar`), do lado da tela.
 *
 * Tudo aqui é puro: a tela usa estas funções para mostrar o erro embaixo do
 * campo antes de qualquer ida ao servidor. A fronteira de verdade continua no
 * servidor (`supabase/functions/_shared/cadastroSelfService.ts`, o Supabase
 * Auth e os CHECK da tabela `cadastros_self_service`).
 */

// Mesma forma do e-mail de `solicitacoes.js`: o domínio dividido em pedaços
// entre pontos, sem o padrão que trava o campo em texto longo.
const EMAIL_REGEX = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

import { MIN_SENHA } from "@/features/sessao/regras/senha";

export { MIN_SENHA };
// O Supabase Auth guarda a senha com bcrypt, que ignora o que passa de 72 bytes.
export const MAX_SENHA = 72;
export const MIN_ENDERECO = 2;

/**
 * @param {string} senha
 * @returns {string|null} a frase do erro, ou null quando a senha serve
 */
export function validarSenha(senha) {
  const s = String(senha ?? "");
  if (s.length < MIN_SENHA) return `Use pelo menos ${MIN_SENHA} caracteres.`;
  if (new TextEncoder().encode(s).length > MAX_SENHA) return "Senha muito longa.";
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/\d/.test(s)) return "Misture letras e números.";
  return null;
}

/**
 * Etapa 1, a conta. Devolve erro POR CAMPO, para a pessoa ver tudo o que
 * falta de uma vez.
 *
 * @param {{ nome?: string, email?: string, senha?: string }} dados
 * @returns {{ valido: boolean, erros: Record<string, string> }}
 */
export function validarConta(dados) {
  const erros = {};
  const nome = String(dados?.nome ?? "").trim();
  if (nome.length < 2) erros.nome = "Diga como podemos te chamar.";
  else if (nome.length > 80) erros.nome = "Nome muito longo.";

  const email = String(dados?.email ?? "").trim();
  if (!EMAIL_REGEX.test(email) || email.length > 160) erros.email = "Confira o e-mail digitado.";

  const erroSenha = validarSenha(dados?.senha);
  if (erroSenha) erros.senha = erroSenha;

  return { valido: Object.keys(erros).length === 0, erros };
}

/**
 * Formato do endereço do sistema (o subdomínio). Recebe o que a pessoa
 * digitou e diz se o endereço que vai nascer dele serve. A disponibilidade
 * (endereço já em uso) é pergunta para o servidor, não daqui.
 *
 * @param {string} endereco
 * @returns {string|null}
 */
export function validarEndereco(endereco) {
  const slug = normalizarSlug(endereco);
  if (slug.length < MIN_ENDERECO) return "Escolha um endereço com pelo menos 2 letras ou números.";
  if (slug.length > MAX_SLUG) return `Use no máximo ${MAX_SLUG} letras ou números.`;
  if (SLUGS_RESERVADOS.includes(slug)) return "Este endereço é reservado do sistema. Escolha outro.";
  return null;
}

/**
 * Etapa 2, o estabelecimento.
 *
 * @param {{ estabelecimento?: string, endereco?: string, documento?: string }} dados
 * @returns {{ valido: boolean, erros: Record<string, string> }}
 */
export function validarEstabelecimento(dados) {
  const erros = {};
  const nome = String(dados?.estabelecimento ?? "").trim();
  if (nome.length < 2) erros.estabelecimento = "Diga o nome do seu negócio.";
  else if (nome.length > 80) erros.estabelecimento = "Nome muito longo.";
  // O endereço nasce do nome; quando o nome ainda não serve, o erro já está
  // no campo de cima e repetir embaixo só confunde.
  if (nome.length >= 2) {
    const erroEndereco = validarEndereco(dados?.endereco);
    if (erroEndereco) erros.endereco = erroEndereco;
  }
  const erroDocumento = validarDocumentoDoPagador(dados?.documento);
  if (erroDocumento) erros.documento = erroDocumento;
  return { valido: Object.keys(erros).length === 0, erros };
}

/**
 * CPF ou CNPJ de quem paga a mensalidade (o gateway exige). O tipo sai da
 * quantidade de dígitos: 11 é CPF, 14 é CNPJ.
 *
 * @param {string} valor
 * @returns {string|null} o erro, ou null quando está certo
 */
export function validarDocumentoDoPagador(valor) {
  const d = apenasDigitos(valor);
  if (!d) return "Informe o CPF ou o CNPJ de quem vai pagar.";
  if (d.length === 11) return validarCpf(d) ? null : "Este CPF não está certo. Confira os números.";
  if (d.length === 14) return validarCnpj(d) ? null : "Este CNPJ não está certo. Confira os números.";
  return "O CPF tem 11 números e o CNPJ tem 14.";
}

/** Máscara do CPF ou CNPJ enquanto a pessoa digita. */
export function mascararDocumentoDoPagador(valor) {
  const d = apenasDigitos(valor).slice(0, 14);
  return d.length > 11 ? formatarDocumento(d, "cnpj") : formatarDocumento(d, "cpf");
}

// ── Máquina de etapas ──────────────────────────────────────────────

export const ETAPAS = Object.freeze([
  { id: "conta", rotulo: "Sua conta" },
  { id: "estabelecimento", rotulo: "Seu negócio" },
  { id: "pacote", rotulo: "Pacote" },
  { id: "pagamento", rotulo: "Pagamento" },
  { id: "pronto", rotulo: "Pronto" },
]);

const IDS = ETAPAS.map((e) => e.id);

/** @param {string} id */
export function indiceDaEtapa(id) {
  return IDS.indexOf(id);
}

/**
 * Em que etapa a tela abre, a partir do que já existe. Quem volta depois de
 * fechar a aba cai onde parou, não no começo.
 *
 * @param {{ temSessao: boolean, situacao?: string|null }} estado
 *   `situacao` é a resposta do servidor sobre o cadastro desta conta
 * @returns {string}
 */
export function etapaInicial({ temSessao, situacao }) {
  if (!temSessao) return "conta";
  if (situacao === "pronto") return "pronto";
  if (situacao === "aguardando_pagamento" || situacao === "pagamento_recusado") return "pagamento";
  return "estabelecimento";
}

/**
 * A próxima etapa, ou null na última.
 * @param {string} id
 */
export function proximaEtapa(id) {
  const i = indiceDaEtapa(id);
  return i >= 0 && i < IDS.length - 1 ? IDS[i + 1] : null;
}

/**
 * Para onde o "Voltar" leva, ou null quando não há volta. Da etapa do
 * negócio não se volta à conta (ela já foi criada) e do "Pronto" não se
 * volta a nada (já foi pago).
 *
 * @param {string} id
 */
export function etapaAnterior(id) {
  if (id === "pacote") return "estabelecimento";
  if (id === "pagamento") return "pacote";
  return null;
}
