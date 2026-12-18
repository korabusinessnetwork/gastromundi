// Entrada e ajuste do saldo do estoque com a liberação conferida no banco
// (TD036, terceira parte, rodada 209).
//
// A senha do gerente ou admin é conferida pela função liberar_estoque
// (migration 20270211), que guarda no banco quem liberou e até quando; cada
// entrada e ajuste passa pela ajustar_estoque, que recusa sem a liberação no
// prazo. Aqui ficam as frases que as telas mostram e a tradução das recusas.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";

/**
 * Frase da senha recusada. O banco devolve a mesma (liberar_estoque), e o guard
 * estoqueComAutorizacaoSqlGuard confere que as duas não divergem.
 */
export const SENHA_RECUSADA_NO_ESTOQUE = "Senha incorreta. Apenas administrador ou gerente pode liberar.";
export const SENHA_NECESSARIA_NO_ESTOQUE = "Digite a senha de um gerente ou admin para liberar o estoque.";

/** Quanto a liberação vale sem gravar nada. O banco usa o mesmo prazo (o guard confere). */
export const PRAZO_DA_LIBERACAO_MINUTOS = 15;
export const PRAZO_DA_LIBERACAO_MS = PRAZO_DA_LIBERACAO_MINUTOS * 60 * 1000;

/** A liberação que o banco não tem mais: o código próprio da ajustar_estoque e a frase dela. */
export const CODIGO_LIBERACAO_VENCIDA_NO_BANCO = "GME01";
export const LIBERACAO_VENCIDA = "A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.";
/** O prazo passou com a tela aberta, sem gravar nada. */
export const LIBERACAO_VENCIDA_SEM_GRAVAR =
  `A liberação do estoque venceu depois de ${PRAZO_DA_LIBERACAO_MINUTOS} minutos sem gravar. Para continuar, digite a senha de novo.`;

export const ESTOQUE_SEM_INTERNET =
  "Sem internet. Dar entrada e ajustar o estoque precisam de conexão, confira a rede e tente de novo.";
export const MENSALIDADE_NO_ESTOQUE =
  "O sistema está bloqueado pela mensalidade, e o estoque só pode ser ajustado depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
/** A função respondeu sem dizer que gravou. */
export const ESTOQUE_SEM_CONFIRMACAO = "O sistema não confirmou a gravação. Confira o saldo antes de tentar de novo.";
/** A conferência da senha não respondeu do jeito esperado. */
export const LIBERACAO_INDISPONIVEL = "Não foi possível conferir a senha agora. Tente de novo em instantes.";
/**
 * A quantidade acima do teto da ajustar_estoque. A tela mostra a frase que o
 * banco devolve (recusa `recusado`); o guard estoqueComAutorizacaoSqlGuard
 * confere que as duas não divergem. Fala do número digitado, e não de um
 * limite do estoque, que a entrada pode passar somando.
 */
export const QUANTIDADE_ACIMA_DO_TETO = "A quantidade passa de 1 bilhão, confira o número digitado.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco como a tela mostra: `{ code, message }`, ou null quando não
 * é uma recusa conhecida (quem chama mostra o recado genérico e registra a
 * falha). Sem internet vem primeiro: nada mais vale sem conexão.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDoEstoque(error) {
  if (!error) return null;
  if (isErroDeRede(error)) return { code: "sem_conexao", message: ESTOQUE_SEM_INTERNET };
  const mensagem = String(error.message ?? "");
  if (error.code === CODIGO_LIBERACAO_VENCIDA_NO_BANCO) return { code: "liberacao_vencida", message: LIBERACAO_VENCIDA };
  if (/muitas tentativas/i.test(mensagem)) return { code: "senha_nao_verificada", message: mensagem };
  if (recusaDaMensalidade(error)) return { code: "mensalidade_atrasada", message: MENSALIDADE_NO_ESTOQUE };
  // Cargo, permissão e dado fora do lugar: frases nossas, da migration.
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) {
    return { code: "recusado", message: mensagem };
  }
  return null;
}

/**
 * A resposta da liberar_estoque que não liberou, como o campo da senha mostra.
 * A senha errada volta como resposta, e não como erro, para a tentativa contada
 * no banco valer. Devolve null quando liberou.
 *
 * @param {{ liberado?: boolean, recusa?: string }|null|undefined} resposta
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDaLiberacao(resposta) {
  if (resposta?.liberado === true) return null;
  if (resposta?.recusa === "senha_incorreta") return { code: "senha_incorreta", message: SENHA_RECUSADA_NO_ESTOQUE };
  if (resposta?.recusa === "senha_necessaria") return { code: "senha_necessaria", message: SENHA_NECESSARIA_NO_ESTOQUE };
  return { code: "resposta_inesperada", message: LIBERACAO_INDISPONIVEL };
}
