/**
 * provedor-fiscal: o dono cadastra o PRÓPRIO estabelecimento no emissor de
 * notas (Brasil NFe) escolhido pela plataforma (rodada 240, decisão 057).
 *
 * Ação (corpo JSON):
 *   { acao: "cadastrar" }
 *     sem token guardado: AdicionarEmpresa (com o UserToken da conta da Kora)
 *     com token guardado: EditarEmpresa (atualiza CSC, endereço, regime)
 *     e depois AlterarCertificado (o A1 e a senha do cofre do estabelecimento).
 *     O passo a passo mora em _shared/provedorFiscal.ts (cadastrarNoProvedor),
 *     testado com fetch simulado. Ajuste 1 da revisão: nova tentativa que
 *     falha não derruba o cadastro que já valia; AdicionarEmpresa sem
 *     resposta (ou com "CNPJ já cadastrado") recupera o token da empresa do
 *     próprio estabelecimento na conta da Kora.
 *
 * Respostas:
 *   200 { situacao, mensagem }
 *   412 { erro, dica, falta: string[] }  falta pré-requisito (certificado
 *       válido, senha, CSC, IE, emissor não escolhido pela plataforma...)
 *   403 { erro, dica }                   sem permissão
 *   502 { erro, dica }                   o emissor recusou ou não respondeu (a conta
 *                                        da Kora recusada leva a dica do suporte)
 *   500 { erro, dica }                   falha inesperada; o detalhe fica só no log
 *   503 { erro, dica }                   o servidor ainda não tem a conta da Kora
 *
 * Regras de segurança:
 * - só o papel admin (o dono), ativo; o estabelecimento vem do perfil de quem
 *   chamou, lido com a sessão dele (RLS), nunca do corpo;
 * - certificado, senha e CSC saem do cofre por credenciaisFiscais.ts, já
 *   conferidos (CNPJ de dentro do certificado igual ao do emitente, validade);
 * - o Token devolvido pelo emissor vai direto para o Vault
 *   (fiscal_gravar_provedor_empresa) e nunca volta na resposta;
 * - a mensagem de erro é a do emissor, limpa (_shared/provedorFiscal.ts):
 *   nunca o corpo cru, nunca um token.
 *
 * Deploy:
 *   supabase functions deploy provedor-fiscal --no-verify-jwt
 *   segredo BRASILNFE_USER_TOKEN (e, opcional, BRASILNFE_URL)
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  carregarCredenciaisDoEmitente,
  carregarTokenDoProvedor,
  gravarSituacaoDoProvedor,
  provedorFiscalDoServidor,
} from "../_shared/credenciaisFiscais.ts";
import { decidirAcesso, mensagemRecusa, PAPEIS_ADMIN, registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import { cadastrarNoProvedor } from "../_shared/provedorFiscal.ts";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";
import {
  faltasParaCadastrar,
  montarEmpresaEnvio,
  presencaDasCredenciais,
  PROVEDOR_BRASILNFE,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

const COLUNAS_CONFIG =
  "tenant_id, provedor, ambiente, cnpj, ie, crt, uf, codigo_municipio, municipio, logradouro, numero_end, " +
  "complemento, bairro, cep, fone, razao_social, nome_fantasia, csc_id";

const DICA_FALTA = "Complete o que falta em Configuração fiscal e tente de novo.";
const DICA_EMISSOR = "Confira os dados fiscais e tente de novo. Se continuar, fale com o suporte da Kora.";
// Ajuste 3 da revisão (A-04): a conta da Kora recusada não é culpa do
// estabelecimento; o 500 diz o que fazer, e o detalhe técnico fica no log.
const DICA_SUPORTE = "O problema é na conta da Kora, não nos dados do estabelecimento.";
const DICA_ERRO_INTERNO = "Tente de novo em alguns minutos. Se continuar, fale com o suporte da Kora.";

Deno.serve(async (req: Request) => {
  const corsHeaders = montarCorsHeaders(req.headers.get("Origin"), ORIGENS_PERMITIDAS);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ erro: "Método não permitido.", dica: "Use o botão Cadastrar no emissor." }, 405);

  try {
    // ── 1. Quem chamou, e se pode ─────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ erro: "Não autorizado.", dica: "Entre de novo no sistema." }, 401);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return json({ erro: "Sessão inválida.", dica: "Entre de novo no sistema." }, 401);

    const { data: perfil } = await supabase
      .from("users")
      .select("id, role, active, tenant_id")
      .eq("auth_id", user.id)
      .single();
    const acesso = decidirAcesso(perfil, PAPEIS_ADMIN);
    if (!acesso.ok) {
      return json({
        erro: mensagemRecusa(acesso.motivo, "Só o dono do estabelecimento cadastra o emissor de notas."),
        dica: "Peça ao dono do estabelecimento.",
      }, 403);
    }
    const tenantId = perfil?.tenant_id as string | undefined;
    if (!tenantId) {
      return json({ erro: "Seu usuário não está ligado a um estabelecimento.", dica: "Fale com o suporte da Kora." }, 403);
    }

    const body = await req.json().catch(() => null);
    if (String(body?.acao ?? "") !== "cadastrar") {
      return json({ erro: "Pedido inválido.", dica: "Use o botão Cadastrar no emissor." }, 400);
    }

    // ── 2. A configuração fiscal, lida com a sessão do dono (RLS) ─────
    const { data: configLida, error: cfgError } = await supabase
      .from("tenant_fiscal_config")
      .select(COLUNAS_CONFIG)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (cfgError && cfgError.code !== "42703" && cfgError.code !== "PGRST204") {
      throw new Error(`ler configuração: ${cfgError.code ?? ""}`);
    }
    const config = (cfgError ? null : configLida) as unknown as Record<string, unknown> | null;
    const provedor = String(config?.provedor ?? "sefaz");

    // ── 3. Pré-requisitos (nada vai ao emissor sem eles) ──────────────
    const credenciais = config
      ? await carregarCredenciaisDoEmitente({ tenant_id: tenantId, cnpj: (config.cnpj as string | null) ?? null })
      : { ok: false as const, motivo: "sem_certificado" as const };
    // Ajuste 3 da revisão (A-03): a senha e o CSC que já estão no cofre não
    // entram na lista quando o certificado é recusado (só booleanos).
    const falta = faltasParaCadastrar({ provedor, config, ...presencaDasCredenciais(credenciais) });
    if (falta.length > 0) {
      const recusaCert = credenciais.ok === false && credenciais.motivo === "recusado" ? ` ${credenciais.mensagem}` : "";
      const erro = provedor !== PROVEDOR_BRASILNFE
        ? "Este estabelecimento emite direto na Sefaz. A Kora ainda não escolheu o emissor de notas para ele."
        : `Antes de cadastrar no emissor de notas, falta: ${falta.join(", ")}.${recusaCert}`;
      return json({
        erro,
        dica: provedor !== PROVEDOR_BRASILNFE ? "Fale com o suporte da Kora." : DICA_FALTA,
        falta,
      }, 412);
    }
    if (!credenciais.ok) throw new Error("credenciais ausentes depois da conferência");

    const emissor = provedorFiscalDoServidor();
    const cadastro = await carregarTokenDoProvedor(tenantId);
    const tokenGuardado = cadastro?.token ?? null;
    if (!emissor || (!tokenGuardado && !emissor.temContaDaKora)) {
      return json({
        erro: "O emissor de notas ainda não está ligado no servidor da Kora.",
        dica: "Fale com o suporte da Kora.",
      }, 503);
    }

    const ambiente = Number(config!.ambiente) === 1 ? 1 : 2;
    const empresa = montarEmpresaEnvio({ config, cscValor: credenciais.cscValor });
    const usuario = (perfil?.id as string | undefined) ?? null;

    // ── 4. Cadastra (ou atualiza) e envia o certificado ───────────────
    const resultado = await cadastrarNoProvedor({
      emissor,
      tenantId,
      cnpj: String(config!.cnpj ?? ""),
      empresa,
      certificado: { Base64CertificateFile: credenciais.certBase64, Senha: credenciais.certSenha },
      cadastro: cadastro ? { situacao: cadastro.situacao, token: tokenGuardado, ambiente: cadastro.ambiente } : null,
      ambiente,
      gravar: (g) => gravarSituacaoDoProvedor({ tenantId, usuario, ...g }),
    });
    if (!resultado.ok) {
      return json({ erro: resultado.mensagem, dica: resultado.contaDaKora ? DICA_SUPORTE : DICA_EMISSOR, situacao: resultado.situacao }, 502);
    }
    return json({ situacao: "cadastrada", mensagem: resultado.mensagem }, 200);
  } catch (e) {
    registrarFalhaInterna("provedor-fiscal", e);
    return json({ erro: "Falha ao cadastrar no emissor de notas.", dica: DICA_ERRO_INTERNO }, 500);
  }
});
