// Abrir e fechar o caixa pelo banco (TD046, rodada 213).
//
// Quem abre e fecha são as funções abrir_caixa e fechar_caixa (migration
// 20270215): elas conferem cargo, cadastro e mensalidade, gravam numa
// transação só (o fundo, a sessão com a hora do servidor e o caixa aberto; ou
// o fechamento e o caixa fechado) e recusam o caixa já aberto ou já fechado.
// Aqui ficam as frases que a tela mostra e a tradução das recusas do banco.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "./avisosDoCancelamento";

/** Caixa já aberto: o código próprio da abrir_caixa e a frase, a mesma do banco. */
export const CODIGO_CAIXA_JA_ABERTO = "GMC05";
export const CAIXA_JA_ABERTO = "O caixa já está aberto.";

/**
 * Caixa já fechado: o código é o do caixa fechado da retirada (GMC04), e a
 * frase, a mesma do banco, diz que este fechamento não foi registrado.
 */
export const CODIGO_CAIXA_JA_FECHADO = "GMC04";
export const CAIXA_JA_FECHADO = "O caixa já está fechado, este fechamento não foi registrado.";

/**
 * Ajuste A-01 da revisão de segurança: a tentativa anterior deste aparelho
 * ficou sem resposta (o prazo de 20 s, ou a função respondeu sem confirmar), e
 * a nova tentativa encontrou o caixa já fechado. A anterior pode ter sido a que
 * fechou: a frase não nega o registro e diz onde conferir, com os nomes da tela
 * (o item Relatório da barra lateral e a aba Fechamentos).
 */
export const CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR =
  "O caixa já está fechado. A tentativa anterior pode ter sido registrada, confira em Relatório, na aba Fechamentos.";

export const CAIXA_SEM_INTERNET = "Sem internet. Abrir e fechar o caixa precisa de conexão, confira a rede e tente de novo.";
export const MENSALIDADE_NO_CAIXA =
  "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

/** As frases de sempre, para a recusa que não é conhecida (e fica registrada como falha). */
export const ABERTURA_NAO_REGISTRADA = "Não foi possível abrir o caixa, verifique sua permissão e tente novamente.";
export const FECHAMENTO_NAO_REGISTRADO = "Não foi possível registrar o fechamento, verifique sua permissão e tente novamente.";

/** A função respondeu sem dizer que gravou: nada de "banco" na tela, que no balcão é o de dinheiro. */
export const ABERTURA_SEM_CONFIRMACAO = "O sistema não confirmou a abertura. Confira se o caixa abriu antes de tentar de novo.";
export const FECHAMENTO_SEM_CONFIRMACAO = "O sistema não confirmou o fechamento. Confira os fechamentos no Relatório antes de tentar de novo.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco ao abrir ou fechar o caixa como a tela mostra:
 * `{ code, message }`, ou null quando não é uma recusa conhecida (quem chama
 * mostra o recado de sempre e registra a falha). Sem internet vem primeiro:
 * nada mais vale sem conexão.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDoCaixa(error) {
  if (!error) return null;
  if (isErroDeRede(error)) return { code: "sem_conexao", message: CAIXA_SEM_INTERNET };
  if (error.code === CODIGO_CAIXA_JA_ABERTO) return { code: "caixa_ja_aberto", message: CAIXA_JA_ABERTO };
  if (error.code === CODIGO_CAIXA_JA_FECHADO) return { code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO };
  if (recusaDaMensalidade(error)) return { code: "mensalidade_atrasada", message: MENSALIDADE_NO_CAIXA };
  // Cargo sem permissão e dado fora do lugar: frases nossas, da migration.
  const mensagem = String(error.message ?? "");
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) {
    return { code: "recusado", message: mensagem };
  }
  return null;
}
