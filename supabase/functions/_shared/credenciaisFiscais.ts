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
import { escolherProvedorFiscal, provedorDaConfig, type ProvedorFiscal } from "./provedorFiscal.ts";

// Ajuste 3 da revisão (A-03): temSenha e temCsc dizem, só como booleanos,
// se a senha e o CSC existem no cofre quando o certificado não serve, para a
// lista do que falta não pedir o que já está guardado. Nunca o valor.
export type Credenciais =
  | { ok: true; certBase64: string; certSenha: string; cscValor: string | null }
  | { ok: false; motivo: "sem_certificado"; temSenha?: boolean; temCsc?: boolean }
  | { ok: false; motivo: "recusado"; mensagem: string; temSenha?: boolean; temCsc?: boolean };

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
  const temSenha = Boolean(linha?.senha);
  const temCsc = Boolean(linha?.csc);
  if (!linha?.cert || !linha?.senha) return { ok: false, motivo: "sem_certificado", temSenha, temCsc };

  // Confere o que está DENTRO do arquivo, e não a ficha da tabela: a ficha
  // poderia estar desatualizada; o arquivo é o que vai assinar.
  const dados = lerDadosDoCertificado(forge, linha.cert, linha.senha);
  if (!dados.ok) return { ok: false, motivo: "recusado", mensagem: `O certificado guardado não abre: ${dados.mensagem}`, temSenha, temCsc };
  const trava = conferirCertificadoDoEmitente(dados, config.cnpj ?? "");
  if (!trava.ok) return { ok: false, motivo: "recusado", mensagem: trava.mensagem, temSenha, temCsc };

  return { ok: true, certBase64: linha.cert, certSenha: linha.senha, cscValor: linha.csc ?? null };
}

// ── Emissor de notas por provedor (rodada 240) ──────────────────────
// O Token do estabelecimento no emissor (Brasil NFe) fica no Vault, como o
// certificado, e só o service_role lê (fiscal_ler_token_provedor). Ele vai
// só no header da chamada ao emissor: nunca em resposta, log ou registro.

export type CadastroNoProvedor = {
  provedor: string;
  situacao: "cadastrada" | "recusada";
  ambiente: number | null;
  token: string | null;
};

/** O cadastro do estabelecimento no emissor, com o Token; null quando nunca foi cadastrado. */
export async function carregarTokenDoProvedor(tenantId: string): Promise<CadastroNoProvedor | null> {
  if (!tenantId) return null;
  const { data, error } = await clienteServico().rpc("fiscal_ler_token_provedor", { p_tenant: tenantId });
  if (error) throw new Error("Não deu para ler o cadastro do estabelecimento no emissor de notas.");
  const linha = Array.isArray(data) ? data[0] : data;
  if (!linha) return null;
  return {
    provedor: String(linha.provedor ?? ""),
    situacao: linha.situacao === "cadastrada" ? "cadastrada" : "recusada",
    ambiente: linha.ambiente == null ? null : Number(linha.ambiente),
    token: linha.token ? String(linha.token) : null,
  };
}

/**
 * Grava a situação do cadastro no emissor. `token` vazio mantém o guardado
 * (a recusa do certificado não apaga o cadastro já feito). A função do banco
 * troca o token por *** se ele aparecer na mensagem e corta em 500.
 */
export async function gravarSituacaoDoProvedor(p: {
  tenantId: string;
  situacao: "cadastrada" | "recusada";
  mensagem: string | null;
  token?: string | null;
  ambiente: number | null;
  usuario: string | null;
}): Promise<void> {
  const { error } = await clienteServico().rpc("fiscal_gravar_provedor_empresa", {
    p_tenant: p.tenantId,
    p_provedor: "brasilnfe",
    p_situacao: p.situacao,
    p_mensagem: p.mensagem,
    p_token: p.token ?? null,
    p_ambiente: p.ambiente,
    p_usuario: p.usuario,
  });
  if (error) throw new Error("Não deu para guardar o cadastro do estabelecimento no emissor de notas.");
}

/**
 * O emissor da configuração fiscal, lido com a sessão de quem chamou (RLS).
 * 'sefaz' (padrão, e também quando o banco ainda não tem a coluna),
 * 'brasilnfe', ou null quando a leitura falhou por outro motivo.
 */
export async function lerProvedorDoEstabelecimento(
  supabase: { from: (t: string) => any },
): Promise<"sefaz" | "brasilnfe" | null> {
  const resultado = await supabase.from("tenant_fiscal_config").select("provedor").maybeSingle();
  return provedorDaConfig(resultado);
}

/** O adaptador do emissor com as variáveis das funções (BRASILNFE_*). */
export function provedorFiscalDoServidor(): ProvedorFiscal | null {
  return escolherProvedorFiscal({ get: (nome: string) => Deno.env.get(nome) });
}

// ── O envio guardado da nota pendente do emissor (ajuste 1 da revisão) ──
// O envio que vai ao emissor (itens, valores, CPF, número, ambiente) fica em
// nfce_envio_provedor, que só o service_role lê e grava. Nunca em
// nfce_emitidas: lá o caixa grava pelo app, e um envio alterado sairia como
// NFC-e autorizada no CNPJ do estabelecimento. É também a prova de que a
// venda tem nota do emissor esperando confirmação, qualquer que seja o
// emissor de agora.

export type EnvioGuardado = {
  notaId: string;
  vendaId: string;
  identificadorInterno: string;
  numero: number;
  serie: number;
  tpAmb: 1 | 2;
  chave: string;
  dhEmi: string;
  vNF: number | null;
  envio: Record<string, unknown>;
};

/** Guarda o envio da nota recém-registrada, antes de ir ao emissor. Lança se não guardou. */
export async function guardarEnvioDoProvedor(p: {
  tenantId: string;
  notaId: string;
  vendaId: string;
  numero: number;
  serie: number;
  tpAmb: number;
  chave: string;
  dhEmi: string;
  vNF: number | null;
  envio: Record<string, unknown>;
}): Promise<void> {
  const { error } = await clienteServico().rpc("fiscal_guardar_envio_provedor", {
    p_tenant: p.tenantId,
    p_nota: p.notaId,
    p_venda: p.vendaId,
    p_numero: p.numero,
    p_serie: p.serie,
    p_tp_amb: p.tpAmb,
    p_chave: p.chave,
    p_dh_emi: p.dhEmi,
    p_v_nf: p.vNF,
    p_envio: p.envio,
  });
  if (error) throw new Error(`Não deu para guardar o envio da nota: ${error.code ?? ""}`);
}

/**
 * Os envios guardados do estabelecimento (da venda, quando informada), dos
 * mais antigos para os mais novos. Banco sem a função (publicada antes da
 * migration) não tem envio guardado: lista vazia. Outro erro lança.
 */
export async function lerEnviosDoProvedor(tenantId: string, vendaId: string | null, limite = 50): Promise<EnvioGuardado[]> {
  const { data, error } = await clienteServico().rpc("fiscal_ler_envios_provedor", {
    p_tenant: tenantId,
    p_venda: vendaId,
    p_limite: limite,
  });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return [];
    throw new Error(`Não deu para ler as notas do emissor esperando confirmação: ${error.code ?? ""}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map((l) => ({
    notaId: String(l.nota_id),
    vendaId: String(l.venda_id),
    identificadorInterno: String(l.identificador_interno),
    numero: Number(l.numero),
    serie: Number(l.serie),
    tpAmb: Number(l.tp_amb) === 1 ? 1 : 2,
    chave: String(l.chave),
    dhEmi: String(l.dh_emi),
    vNF: l.v_nf == null ? null : Number(l.v_nf),
    envio: (l.envio ?? {}) as Record<string, unknown>,
  }));
}

/** Apaga o envio guardado quando a nota sai de pendente. Falha só registra: a próxima consulta resolve de novo. */
export async function descartarEnvioDoProvedor(tenantId: string, notaId: string): Promise<void> {
  const { error } = await clienteServico().rpc("fiscal_descartar_envio_provedor", { p_tenant: tenantId, p_nota: notaId });
  if (error) console.error(`[provedor] descartar o envio guardado (nota ${notaId}): ${error.code ?? ""}`);
}

/**
 * Ajuste 3 da revisão (A-02): só o CSC do estabelecimento, para montar no
 * servidor o QR Code da nota autorizada que o emissor devolveu sem o XML.
 * Não abre o certificado (o QR não precisa dele). null quando não há CSC.
 * SECRET BOUNDARY: o valor vai só para o hash do QR; nunca para log ou resposta.
 */
export async function carregarCscDoEmitente(tenantId: string): Promise<string | null> {
  if (!tenantId) return null;
  const { data, error } = await clienteServico().rpc("fiscal_ler_credenciais", { p_tenant: tenantId });
  if (error) throw new Error("Não deu para ler o CSC do estabelecimento.");
  const linha = Array.isArray(data) ? data[0] : data;
  return linha?.csc ? String(linha.csc) : null;
}
