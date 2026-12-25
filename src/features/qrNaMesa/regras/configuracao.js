import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";

const RECUSAS_NOSSAS = ["42501", "22023", "P0002"];
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/** A recusa do banco, na tela de quem configura o QR Code. */
export function recusaDoQr(error) {
  if (isErroDeRede(error)) return "Sem internet. Confira a rede e tente de novo.";
  if (recusaDaMensalidade(error)) {
    return "O sistema está bloqueado pela mensalidade. Regularize em Configurações, Minha assinatura.";
  }
  const mensagem = String(error?.message ?? "");
  if (RECUSAS_NOSSAS.includes(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return "Não deu certo agora. Tente de novo.";
}

/** As duas listas têm as mesmas categorias, em qualquer ordem? */
export function mesmasCategorias(a, b) {
  return a.length === b.length && a.every((nome) => b.includes(nome));
}
