// ──────────────────────────────────────────────────────────────────
// Leitura do cardápio pelo Jarvas (rodada 218): a última da fila.
//
// O app só chama depois de a leitura grátis ficar confusa ou não achar nada,
// e depois de a pessoa confirmar num botão que a leitura conta uma pergunta
// do dia do Jarvas. O PDF vai em base64 para a função de borda
// jarvas-ler-cardapio, que confere de novo quem pode, conta a pergunta e fala
// com o Claude com a chave que vive só no servidor. A resposta passa pelo
// normalizador do importador (normalizarItensIA), que não confia na IA.
// ──────────────────────────────────────────────────────────────────

import { supabase } from "@/lib/supabase";
import { normalizarItensIA } from "@/features/importacao/regras/pdfCardapio";
import { lerCorpoDoErro } from "@/features/importacao/dados/iaCardapio";

/** O mesmo teto da função de borda (MAX_BYTES_PDF). */
export const MAX_BYTES_PDF_JARVAS = 6 * 1024 * 1024;

const FALHOU = "O Jarvas não conseguiu ler o cardápio agora. Tente de novo em instantes.";
const PEDACO = 0x8000;

/** Bytes em base64, em pedaços (String.fromCharCode estoura a pilha num PDF grande). */
export function emBase64(bytes) {
  let binario = "";
  for (let i = 0; i < bytes.length; i += PEDACO) {
    binario += String.fromCharCode(...bytes.subarray(i, i + PEDACO));
  }
  return btoa(binario);
}

const falha = (mensagem) => ({ produtos: [], avisos: [{ linha: 0, mensagem }], falhou: true });

/**
 * Lê o PDF do cardápio pelo Jarvas. Devolve os produtos no formato do
 * importador ({ name, price, category }), e `falhou` quando a leitura não
 * chegou (a pergunta do dia volta sozinha no servidor).
 * @param {File} arquivo
 */
export async function lerCardapioPeloJarvas(arquivo) {
  if (!arquivo || arquivo.size > MAX_BYTES_PDF_JARVAS) {
    return falha("O PDF passa de 6 MB. Envie só as páginas do cardápio.");
  }
  try {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const { data, error } = await supabase.functions.invoke("jarvas-ler-cardapio", { body: { pdf: emBase64(bytes) } });
    if (error) return falha((await lerCorpoDoErro(error)) || FALHOU);
    if (data?.erro) return falha(data.dica ? `${data.erro} ${data.dica}` : String(data.erro));
    return { ...normalizarItensIA(data?.itens ?? data), falhou: false };
  } catch {
    return falha(FALHOU);
  }
}
