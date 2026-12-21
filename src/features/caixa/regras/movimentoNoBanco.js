// Sangria e suprimento registrados pelo banco (TD036, segunda parte, rodada 208).
//
// Quem registra é a função registrar_movimento_caixa (migration 20270210): ela
// confere cargo, mensalidade, tipo, valor, motivo, caixa aberto e limite, e a
// senha do gerente ou admin por último quando a sangria passa do limite. Aqui
// ficam as frases que a janela mostra e a tradução das recusas do banco.
import { isErroDeRede } from "@/lib/offline/rede";
import { formatarReais } from "@/lib/dinheiro";
import { recusaDaMensalidade } from "./avisosDoCancelamento";
import { fraseDoJaRetirado } from "./caixaMovimentos";

/**
 * Frase da senha recusada. O banco devolve a mesma (migration 20270210), e o
 * guard sangriaComAutorizacaoSqlGuard confere que as duas não divergem.
 */
export const SENHA_RECUSADA_NA_RETIRADA = "Senha incorreta. Só gerente ou admin pode autorizar a retirada.";

/** Caixa fechado no banco: o código próprio da função e a frase da janela, a mesma do banco. */
export const CODIGO_CAIXA_FECHADO_NO_BANCO = "GMC04";
export const CAIXA_FECHADO = "O caixa está fechado, abra o caixa antes de movimentar dinheiro.";

/**
 * TD044 (rodada 213, migration 20270215): a retirada maior que o dinheiro na
 * gaveta da sessão, contado no banco com a conta da janela. O banco recusa com
 * o código próprio e a frase da janela (validarMovimento) com o valor que ele
 * contou ("A gaveta tem R$ 80,00, não dá para retirar mais que isso."), ou a
 * da gaveta vazia, que é também a frase de reserva.
 */
export const CODIGO_GAVETA_NO_BANCO = "GMC06";
export const GAVETA_SEM_DINHEIRO = "Não há dinheiro na gaveta para retirar.";

/**
 * Recusas que são da senha: a janela mostra no campo da senha. `senha_incorreta`
 * é a senha que não confere; `senha_nao_verificada`, a que não deu para conferir
 * (muitas tentativas no mesmo minuto); `senha_necessaria`, a sangria que o banco
 * achou acima do limite e chegou sem senha (o limite mudou em outro aparelho).
 */
export const RECUSAS_DA_SENHA_NO_MOVIMENTO = ["senha_incorreta", "senha_nao_verificada", "senha_necessaria"];

export const MOVIMENTO_SEM_INTERNET = "Sem internet. Registrar dinheiro do caixa precisa de conexão, confira a rede e tente de novo.";
/** A função respondeu sem dizer que gravou: nada de "banco" na tela, que no balcão é o de dinheiro. */
export const MOVIMENTO_SEM_CONFIRMACAO = "O sistema não confirmou o registro. Confira os movimentos do caixa antes de tentar de novo.";
export const MOVIMENTO_NAO_REGISTRADO = "Não foi possível registrar agora. Tente novamente.";
export const MENSALIDADE_NO_MOVIMENTO =
  "O sistema está bloqueado pela mensalidade, e o dinheiro do caixa só pode ser movimentado depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

/**
 * O "autorizado por" do caminho de antes (banco ainda sem a 20270210): a janela
 * não tem mais a lista de gerentes, e a conferência da senha à parte
 * (verificar_senha_admin) diz só se a senha é de algum gerente ou admin, não de
 * qual. Grava isto, que é verdade, em vez de um nome que pode não ser o dono da
 * senha.
 */
export const AUTORIZADO_PELA_SENHA_SEM_NOME = "Gerente ou admin, pela senha";

/**
 * A sangria precisa da senha: a frase do quadro da senha, com o limite. Desde o
 * TD047 (migration 20270214) o limite vale para a soma das retiradas sem senha
 * deste caixa: com alguma já feita, a frase diz quanto saiu (o número do
 * banco, quando foi ele que pediu). Sem nenhuma, ou sem o número (banco ainda
 * na 20270210), a frase de cada retirada.
 */
export function senhaNecessaria(limite, jaRetirado) {
  const ja = Number(jaRetirado);
  if (Number.isFinite(ja) && ja > 0) {
    return `${fraseDoJaRetirado({ jaRetirado: ja, limite })} Esta retirada precisa da senha de um gerente ou admin.`;
  }
  return `Retirada acima de ${formatarReais(Number(limite) || 0)} precisa da senha de um gerente ou admin.`;
}

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco como a janela mostra: `{ code, message }`, ou null quando
 * não é uma recusa conhecida (quem chama mostra o recado genérico e registra a
 * falha). Sem internet vem primeiro: nada mais vale sem conexão.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDoMovimento(error) {
  if (!error) return null;
  if (isErroDeRede(error)) return { code: "sem_conexao", message: MOVIMENTO_SEM_INTERNET };
  const mensagem = String(error.message ?? "");
  if (/muitas tentativas/i.test(mensagem)) return { code: "senha_nao_verificada", message: mensagem };
  if (error.code === CODIGO_CAIXA_FECHADO_NO_BANCO) return { code: "caixa_fechado", message: CAIXA_FECHADO };
  // A gaveta do banco tem menos (outro aparelho retirou, ou a lista da tela
  // está velha): a frase dele, que diz quanto ele contou.
  if (error.code === CODIGO_GAVETA_NO_BANCO) {
    return { code: "gaveta_sem_dinheiro", message: mensagem && !TECNICO.test(mensagem) ? mensagem : GAVETA_SEM_DINHEIRO };
  }
  if (recusaDaMensalidade(error)) return { code: "mensalidade_atrasada", message: MENSALIDADE_NO_MOVIMENTO };
  // Cargo sem permissão e dado fora do lugar: frases nossas, da migration.
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) {
    return { code: "recusado", message: mensagem };
  }
  return null;
}
