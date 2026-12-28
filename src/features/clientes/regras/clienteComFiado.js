// Só a gerência deixa um cliente sem nome ou com telefone inválido, e cliente
// excluído não recebe venda nem fiado (rodada 313, decisões do dono de
// 2026-12-26; a primeira valia só para o cliente com fiado até o ajuste da
// revisão, quando o dono decidiu "Fechar para todos").
//
// O banco recusa as duas coisas (migration 20270426): deixar um cliente sem nome
// ou com telefone inválido, para quem não é da gerência (GMK02), e gravar venda ou
// fiado para cliente excluído (GMK03). Aqui ficam os códigos, as frases (as do
// banco são conferidas byte a byte pelo guarda
// src/lib/clienteComFiadoProtegidoSqlGuard), a regra do nome em branco, que é a
// mesma do banco, e o que a tela, o fechamento da conta e a fila dizem em cada caso.
import { formatarReais } from "@/lib/dinheiro";

export const CODIGO_CONTATO_SO_GERENCIA = "GMK02";
export const CODIGO_CLIENTE_EXCLUIDO = "GMK03";

/**
 * A recusa do banco quando quem não é da gerência deixa um cliente sem nome ou
 * com telefone inválido. Não fala de fiado: vale para qualquer cliente, e a
 * resposta igual para todos é o que impede a recusa de dizer quem deve.
 */
export const CONTATO_SO_GERENCIA =
  "Só o gerente ou o administrador pode deixar o cliente sem nome ou com um telefone inválido.";
/** A recusa do banco para venda ou fiado de cliente excluído. */
export const CLIENTE_EXCLUIDO =
  "Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.";

/** A edição que não salvou por um motivo que não é de tela. */
export const EDICAO_NAO_SALVA = "Não foi possível salvar as alterações. Tente de novo.";
/** Por que o Salvar da edição fica travado: o campo apagado. */
export const NOME_EM_BRANCO = "O nome não pode ficar em branco.";
export const NOME_SEM_LETRA = "O nome precisa ter pelo menos uma letra ou um número.";
export const TELEFONE_EM_BRANCO = "O telefone não pode ficar em branco. É o contato para cobrar o fiado e para o delivery.";

/**
 * O fechamento da conta sem fiado, quando o banco recusou a venda porque o
 * cliente foi excluído (ajuste 1 da revisão). Sem fiado não há seletor de
 * cliente na tela, então a frase do banco ("Escolha outro cliente") mandaria
 * escolher onde não dá: esta diz que o cliente saiu da venda e a próxima ação.
 */
export const CLIENTE_EXCLUIDO_SAIU_DA_VENDA =
  "Este cliente foi excluído do cadastro e saiu desta venda. Confirme o pagamento de novo para registrar a venda sem cliente.";

/** Por que a venda ficou guardada no aparelho: o cliente dela foi excluído. */
export const MOTIVO_CLIENTE_EXCLUIDO = "cliente_excluido";
/** O aviso das vendas guardadas, para a venda do cliente excluído. */
export const VENDA_GUARDADA_CLIENTE_EXCLUIDO =
  "O cliente desta venda foi excluído do cadastro enquanto ela esperava para subir, e o sistema não registra venda para cliente excluído. Anote a comanda e o total e fale com o suporte.";

// As recusas da edição que vêm com a frase pronta para a tela: o contato
// apagado (GMK02) e o cliente excluído em outro aparelho (42501, da 20270330).
const RECUSAS_DA_EDICAO = [CODIGO_CONTATO_SO_GERENCIA, "42501"];

// Texto técnico do Postgres que nunca vai para a tela. O 42501 vem também da
// regra de acesso, em inglês ("violates row-level security policy").
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value|JSON|fetch|failed/i;

const mensagemDoBanco = (error) => String(error?.message ?? "").trim();

/** O que a edição do cliente diz quando o banco não salvou: a frase dele, ou a geral. */
export function mensagemDaEdicaoRecusada(error) {
  const mensagem = mensagemDoBanco(error);
  if (RECUSAS_DA_EDICAO.includes(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return EDICAO_NAO_SALVA;
}

/** O banco recusou a venda ou o fiado porque o cliente foi excluído? */
export function recusaPorClienteExcluido(error) {
  return error?.code === CODIGO_CLIENTE_EXCLUIDO;
}

/** A frase do cliente excluído: a do banco, ou a mesma escrita aqui. */
export function mensagemDoClienteExcluido(error) {
  const mensagem = mensagemDoBanco(error);
  return mensagem && !TECNICO.test(mensagem) ? mensagem : CLIENTE_EXCLUIDO;
}

/**
 * O aviso do fechamento da conta quando a venda entrou e o fiado foi recusado
 * porque o cliente foi excluído no meio do caminho: não há mais ficha onde lançar.
 *
 * @param {number} valor - o valor do fiado que ficou de fora
 */
export function avisoDoFiadoSemCliente(valor) {
  return `A venda foi registrada, mas o fiado de ${formatarReais(valor)} não entrou: o cliente foi excluído do cadastro nesse meio tempo. Fale com o gerente para combinar a cobrança.`;
}

/**
 * A receita de Pix, dinheiro ou cartão que o banco recusou porque o cliente foi
 * excluído entre a venda e a receita (ajuste 1 da revisão). O dinheiro foi
 * recebido e a receita não precisa do cliente: volta o mesmo lançamento, com o
 * mesmo id, sem o cliente, para gravar de novo. O fiado não volta, porque a conta
 * a receber precisa de um dono (o aviso do fiado e o diagnóstico cuidam dele).
 *
 * @param {object} dados - o lançamento que foi recusado
 * @param {object|null} error - a recusa do banco
 * @returns {object|null} o lançamento sem o cliente, ou null quando não é o caso
 */
export function receitaSemOClienteExcluido(dados, error) {
  if (!recusaPorClienteExcluido(error)) return null;
  if (dados?.tipo !== "receita" || dados?.status !== "recebido" || !dados?.cliente_id) return null;
  return { ...dados, cliente_id: null };
}

// Os preenchimentos do coreano (U+115F, U+1160, U+3164 e U+FFA0) contam como
// letra para o Unicode e para o banco, e não aparecem na tela.
const PREENCHIMENTOS_DO_COREANO = /[\u115F\u1160\u3164\uFFA0]/gu;
// Letra de qualquer escrita, algarismo e número romano: o que o banco conta como
// [[:alnum:]]. Fração e expoente (½, ²) não contam, como no banco.
const LETRA_OU_ALGARISMO = /[\p{L}\p{Nd}\p{Nl}]/u;

/**
 * O nome sem nenhuma letra nem algarismo é nome em branco (ajuste da revisão da
 * rodada 313): o vazio, os espaços, os caracteres invisíveis de qualquer faixa e
 * a pontuação sozinha. É a regra do banco (20270426), sem lista de caracteres a
 * manter; o guarda confere as duas com os mesmos casos.
 *
 * @param {string|null|undefined} nome
 * @returns {boolean}
 */
export function nomeSemLetraNemAlgarismo(nome) {
  return !LETRA_OU_ALGARISMO.test(String(nome ?? "").replace(PREENCHIMENTOS_DO_COREANO, ""));
}

/**
 * Por que o Salvar da edição do cliente está travado, campo a campo: o nome em
 * branco (vazio ou só espaços), o nome sem letra nem algarismo e o telefone
 * apagado. O telefone incompleto já tem o aviso dele na tela.
 *
 * @param {{ nome?: string, telefone?: string }} dados
 * @returns {{ nome: string|null, telefone: string|null }}
 */
export function campoEmBrancoNaEdicao({ nome, telefone } = {}) {
  const nomeDigitado = String(nome ?? "").trim();
  return {
    nome: !nomeDigitado ? NOME_EM_BRANCO : nomeSemLetraNemAlgarismo(nomeDigitado) ? NOME_SEM_LETRA : null,
    telefone: String(telefone ?? "").trim() ? null : TELEFONE_EM_BRANCO,
  };
}
