/**
 * certificado-fiscal: o dono envia, troca ou remove o certificado digital A1
 * e a senha do CSC DO PRÓPRIO estabelecimento.
 *
 * Ações (corpo JSON):
 *   { acao: "salvar", pfxBase64, senha }  abre, confere e guarda no cofre
 *   { acao: "salvar_csc", csc }           guarda a senha do CSC
 *   { acao: "remover" }                   apaga certificado e CSC do cofre
 *
 * Regras de segurança:
 * - só o papel admin (o dono), ativo;
 * - o estabelecimento vem da configuração fiscal lida COM A SESSÃO de quem
 *   chamou (RLS), nunca do corpo: ninguém grava no cofre de outro;
 * - o certificado só é guardado se o CNPJ de DENTRO dele for o CNPJ do
 *   estabelecimento, e se estiver na validade (certificadoA1.js);
 * - um CNPJ só pode estar em um estabelecimento (índice único no banco);
 * - a resposta traz só dados públicos (titular, CNPJ, validade). O arquivo, a
 *   senha e o CSC nunca voltam e nunca vão para log.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import forge from "https://esm.sh/node-forge@1.3.1";
import { clienteServico } from "../_shared/credenciaisFiscais.ts";
import { decidirAcesso, mensagemRecusa, PAPEIS_ADMIN, registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import { lerDadosDoCertificado, conferirCertificadoDoEmitente } from "../../../src/features/fiscal/regras/certificadoA1.js";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";

const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

// Um .pfx de e-CNPJ tem de 3 a 10 KB. O teto evita corpo gigante.
const TAMANHO_MAXIMO_PFX_BASE64 = 64 * 1024;

Deno.serve(async (req: Request) => {
  const corsHeaders = montarCorsHeaders(req.headers.get("Origin"), ORIGENS_PERMITIDAS);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    // ── 1. Quem chamou, e se pode ─────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Não autorizado." }, 401);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return json({ error: "Sessão inválida." }, 401);

    const { data: perfil } = await supabase
      .from("users")
      .select("id, role, active")
      .eq("auth_id", user.id)
      .single();
    const acesso = decidirAcesso(perfil, PAPEIS_ADMIN);
    if (!acesso.ok) {
      return json({ error: mensagemRecusa(acesso.motivo, "Só o dono do estabelecimento pode mexer no certificado digital.") }, 403);
    }

    // ── 2. O estabelecimento de quem chamou (RLS), com o CNPJ ─────────
    const { data: config, error: cfgError } = await supabase
      .from("tenant_fiscal_config")
      .select("tenant_id, cnpj")
      .single();
    if (cfgError || !config?.tenant_id) {
      return json({ error: "Preencha e salve a Configuração fiscal (com o CNPJ) antes de enviar o certificado." }, 412);
    }

    const body = await req.json().catch(() => null);
    const acao = String(body?.acao ?? "");
    const admin = clienteServico();

    // ── 3a. Guardar o certificado ─────────────────────────────────────
    if (acao === "salvar") {
      const pfxBase64 = String(body?.pfxBase64 ?? "").replace(/\s/g, "");
      const senha = String(body?.senha ?? "");
      if (!pfxBase64) return json({ error: "Escolha o arquivo do certificado (.pfx ou .p12)." }, 400);
      if (pfxBase64.length > TAMANHO_MAXIMO_PFX_BASE64) return json({ error: "Este arquivo é grande demais para ser um certificado A1." }, 400);
      if (!senha) return json({ error: "Digite a senha do certificado." }, 400);

      const dados = lerDadosDoCertificado(forge, pfxBase64, senha);
      if (!dados.ok) return json({ error: dados.mensagem, motivo: dados.motivo }, 422);

      const trava = conferirCertificadoDoEmitente(dados, config.cnpj ?? "");
      if (!trava.ok) return json({ error: trava.mensagem, motivo: trava.motivo }, 422);

      const { error } = await admin.rpc("fiscal_gravar_certificado", {
        p_tenant: config.tenant_id,
        p_cert: pfxBase64,
        p_senha: senha,
        p_titular: dados.titular,
        p_cnpj: dados.cnpj,
        p_valido_de: dados.validoDe,
        p_valido_ate: dados.validoAte,
        p_usuario: perfil?.id ?? null,
      });
      if (error) {
        if (/tenant_certificado_fiscal_cnpj_unico|duplicate key/i.test(error.message ?? "")) {
          return json({ error: "Este CNPJ já tem certificado em outro estabelecimento do sistema. Fale com o suporte da Kora." }, 409);
        }
        throw new Error(`gravar certificado: ${error.message}`);
      }
      return json({ status: "salvo", titular: dados.titular, cnpj: dados.cnpj, validoDe: dados.validoDe, validoAte: dados.validoAte });
    }

    // ── 3b. Guardar a senha do CSC ────────────────────────────────────
    if (acao === "salvar_csc") {
      const csc = String(body?.csc ?? "").trim();
      if (csc.length < 16 || csc.length > 36) {
        return json({ error: "A senha do CSC tem entre 16 e 36 caracteres. Confira no portal da Sefaz." }, 400);
      }
      const { error } = await admin.rpc("fiscal_gravar_csc", { p_tenant: config.tenant_id, p_csc: csc, p_usuario: perfil?.id ?? null });
      if (error) {
        if (/sem certificado/i.test(error.message ?? "")) return json({ error: "Envie o certificado digital antes da senha do CSC." }, 412);
        throw new Error(`gravar csc: ${error.message}`);
      }
      return json({ status: "csc_salvo" });
    }

    // ── 3c. Remover ───────────────────────────────────────────────────
    if (acao === "remover") {
      const { error } = await admin.rpc("fiscal_remover_certificado", { p_tenant: config.tenant_id });
      if (error) throw new Error(`remover certificado: ${error.message}`);
      return json({ status: "removido" });
    }

    return json({ error: "Ação inválida." }, 400);
  } catch (e) {
    // Nunca vaza segredo na mensagem de erro.
    return json({ error: "Falha ao guardar o certificado.", detalhe: registrarFalhaInterna("certificado-fiscal", e) }, 500);
  }
});
