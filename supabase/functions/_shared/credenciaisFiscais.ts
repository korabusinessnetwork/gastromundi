/**
 * Credenciais fiscais DO ESTABELECIMENTO (certificado A1, senha, CSC).
 *
 * Única porta de entrada das funções de nota (emitir, cancelar, inutilizar,
 * reenviar) para o certificado. Substitui o certificado único do servidor
 * (variável NFCE_CERT_A1_BASE64), que faria dois estabelecimentos emitirem no
 * mesmo CNPJ.
 *
 * Regras:
 * - o tenant vem da configuração fiscal lida COM A SESSÃO de quem chamou (RLS
 *   de tenant_fiscal_config), nunca do corpo da requisição;
 * - o certificado é lido do Vault pelo service_role, só o desse tenant;
 * - antes de entregar, o certificado é aberto e o CNPJ de DENTRO dele é
 *   comparado com o CNPJ do emitente. Diferente, vencido ou ilegível: recusa.
 *
 * SECRET BOUNDARY: o que esta função devolve vai só para assinar/transmitir.
 * Nunca entra em resposta HTTP, log ou registro.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import forge from "https://esm.sh/node-forge@1.3.1";
import { lerDadosDoCertificado, conferirCertificadoDoEmitente } from "../../../src/features/fiscal/regras/certificadoA1.js";

export type Credenciais =
  | { ok: true; certBase64: string; certSenha: string; cscValor: string | null }
  | { ok: false; motivo: "sem_certificado" }
  | { ok: false; motivo: "recusado"; mensagem: string };

export function clienteServico() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

/**
 * @param config linha de tenant_fiscal_config lida com a sessão do chamador
 *               (precisa de tenant_id e cnpj)
 */
export async function carregarCredenciaisDoEmitente(config: { tenant_id: string; cnpj: string | null }): Promise<Credenciais> {
  if (!config?.tenant_id) return { ok: false, motivo: "sem_certificado" };
  const admin = clienteServico();
  const { data, error } = await admin.rpc("fiscal_ler_credenciais", { p_tenant: config.tenant_id });
  if (error) throw new Error(`Não deu para ler o certificado do estabelecimento: ${error.message}`);
  const linha = Array.isArray(data) ? data[0] : data;
  if (!linha?.cert || !linha?.senha) return { ok: false, motivo: "sem_certificado" };

  // Confere o que está DENTRO do arquivo, e não a ficha da tabela: a ficha
  // poderia estar desatualizada; o arquivo é o que vai assinar.
  const dados = lerDadosDoCertificado(forge, linha.cert, linha.senha);
  if (!dados.ok) return { ok: false, motivo: "recusado", mensagem: `O certificado guardado não abre: ${dados.mensagem}` };
  const trava = conferirCertificadoDoEmitente(dados, config.cnpj ?? "");
  if (!trava.ok) return { ok: false, motivo: "recusado", mensagem: trava.mensagem };

  return { ok: true, certBase64: linha.cert, certSenha: linha.senha, cscValor: linha.csc ?? null };
}
