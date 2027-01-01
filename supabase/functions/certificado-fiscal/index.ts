/**
 * certificado-fiscal: o dono envia, troca ou remove o certificado digital A1
 * e a senha do CSC DO PRÓPRIO estabelecimento.
 *
 * Ações (corpo JSON):
 *   { acao: "salvar", pfxBase64, senha }  abre, confere e guarda no cofre
 *   { acao: "salvar_csc", csc }           guarda a senha do CSC
 *   { acao: "remover" }                   apaga certificado e CSC do cofre
 *   { acao: "testar_conexao" }            consulta o status do serviço da
 *                                         Sefaz com o certificado do cofre
 *                                         (não emite nota, não gasta número)
 *
 * Regras de segurança:
 * - só o papel admin (o dono), ativo;
 * - o estabelecimento vem do perfil de quem chamou, lido COM A SESSÃO dele
 *   (RLS, a própria linha em users), nunca do corpo: ninguém grava no cofre
 *   nem na configuração de outro;
 * - sem Configuração fiscal ainda, o certificado CRIA a configuração com o
 *   CNPJ de dentro dele; com CNPJ já salvo, os dois têm de ser iguais;
 * - depois de guardar, preenche sozinho o que estiver vazio na configuração:
 *   razão social (do certificado), endereço e regime (consulta pública do
 *   CNPJ na BrasilAPI) e os endereços da Sefaz da UF. Nunca passa por cima do
 *   que o dono digitou (preenchimentoFiscal.js);
 * - o certificado só é guardado se o CNPJ de DENTRO dele for o CNPJ do
 *   estabelecimento, e se estiver na validade (certificadoA1.js);
 * - um CNPJ só pode estar em um estabelecimento (índice único no banco);
 * - a resposta traz só dados públicos (titular, CNPJ, validade). O arquivo, a
 *   senha e o CSC nunca voltam e nunca vão para log;
 * - enviar, trocar e remover o certificado e guardar o CSC deixam registro em
 *   operator_logs: quem fez, quando e a ficha pública (rodada 233, S-11). O
 *   registro nunca trava a ação: se falhar, a ação segue.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import forge from "https://esm.sh/node-forge@1.3.1";
import { clienteServico, carregarCredenciaisDoEmitente } from "../_shared/credenciaisFiscais.ts";
import { consultarStatusServicoSefazRS } from "../_shared/nfceTransmissao.ts";
import { decidirAcesso, mensagemRecusa, PAPEIS_ADMIN, registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import {
  lerDadosDoCertificado, conferirCertificadoDoEmitente, registroDoCertificado,
} from "../../../src/features/fiscal/regras/certificadoA1.js";
import { conferirCertificadora } from "../../../src/features/fiscal/regras/certificadoIcpBrasil.js";
import { RAIZES_ICP_BRASIL_PEM, INTERMEDIARIAS_ICP_BRASIL_PEM } from "../../../src/features/fiscal/regras/icpBrasilRaizes.js";
import { camposDaConsultaCnpj, camposParaPreencher } from "../../../src/features/fiscal/regras/preenchimentoFiscal.js";
import { enderecosDaSefaz, enderecosDeConsultaDaSefaz } from "../../../src/features/fiscal/regras/enderecosSefaz.js";
import { resultadoDoTesteDeConexao } from "../../../src/features/fiscal/regras/nfceStatusServico.js";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";

const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

// Um .pfx de e-CNPJ tem de 3 a 10 KB. O teto evita corpo gigante.
const TAMANHO_MAXIMO_PFX_BASE64 = 64 * 1024;

const COLUNAS_CONFIG =
  "tenant_id, cnpj, razao_social, nome_fantasia, crt, uf, codigo_municipio, municipio, logradouro, numero_end, " +
  "complemento, bairro, cep, fone, ambiente, url_autorizacao, url_qrcode, url_recepcao_evento, url_inutilizacao";

/** Dados públicos do CNPJ (Receita, via BrasilAPI). Falha ou demora: sem preenchimento, nunca erro. */
async function consultarCnpj(cnpj: string): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const tempo = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${encodeURIComponent(cnpj)}`, { signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(tempo);
  }
}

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

  let acaoDoPedido = "";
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
      .select("id, role, active, tenant_id, username, name")
      .eq("auth_id", user.id)
      .single();
    const acesso = decidirAcesso(perfil, PAPEIS_ADMIN);
    if (!acesso.ok) {
      return json({ error: mensagemRecusa(acesso.motivo, "Só o dono do estabelecimento pode mexer no certificado digital.") }, 403);
    }
    const tenantId = perfil?.tenant_id as string | undefined;
    if (!tenantId) return json({ error: "Seu usuário não está ligado a um estabelecimento." }, 403);

    const body = await req.json().catch(() => null);
    const acao = String(body?.acao ?? "");
    acaoDoPedido = acao;
    const admin = clienteServico();

    // S-11: registro de quem mexeu no certificado. Só a ficha pública entra
    // (registroDoCertificado tem lista fechada de campos). Nunca trava a ação.
    const usuarioDoRegistro = { username: perfil?.username, name: perfil?.name, role: perfil?.role };
    const registrar = async (acaoDoRegistro: string, ficha: unknown, anterior: unknown) => {
      try {
        const linha = registroDoCertificado({ acao: acaoDoRegistro, usuario: usuarioDoRegistro, ficha, anterior, tenantId });
        const { error: eLog } = await admin.from("operator_logs").insert(linha);
        if (eLog) console.error(`[certificado-fiscal] registro não gravado (${acaoDoRegistro}): ${eLog.message}`);
      } catch (eLog) {
        console.error(`[certificado-fiscal] registro não gravado (${acaoDoRegistro}): ${String((eLog as Error)?.message ?? eLog)}`);
      }
    };
    // A ficha pública que está guardada agora (para dizer o que foi trocado ou removido).
    const fichaAtual = async () => {
      const { data } = await admin.from("tenant_certificado_fiscal")
        .select("titular, cnpj, valido_ate")
        .eq("tenant_id", tenantId)
        .maybeSingle();
      return data ?? null;
    };

    // ── 2. A configuração fiscal do estabelecimento de quem chamou ────
    const { data: configLida, error: cfgError } = await admin
      .from("tenant_fiscal_config")
      .select(COLUNAS_CONFIG)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (cfgError) throw new Error(`ler configuração: ${cfgError.message}`);
    let config = configLida as unknown as Record<string, unknown> | null;
    if (!config && acao !== "salvar") {
      return json({ error: "Envie o certificado digital primeiro." }, 412);
    }

    // ── 3a. Guardar o certificado ─────────────────────────────────────
    if (acao === "salvar") {
      const pfxBase64 = String(body?.pfxBase64 ?? "").replace(/\s/g, "");
      const senha = String(body?.senha ?? "");
      if (!pfxBase64) return json({ error: "Escolha o arquivo do certificado (.pfx ou .p12)." }, 400);
      if (pfxBase64.length > TAMANHO_MAXIMO_PFX_BASE64) return json({ error: "Este arquivo é grande demais para ser um certificado A1." }, 400);
      if (!senha) return json({ error: "Digite a senha do certificado." }, 400);

      const dados = lerDadosDoCertificado(forge, pfxBase64, senha);
      if (!dados.ok) return json({ error: dados.mensagem, motivo: dados.motivo }, 422);

      // Sem CNPJ salvo, o do certificado passa a ser o do estabelecimento; a
      // trava continua conferindo validade e, havendo CNPJ, a igualdade.
      const cnpjSalvo = String(config?.cnpj ?? "").replace(/\D/g, "");
      const trava = conferirCertificadoDoEmitente(dados, cnpjSalvo || dados.cnpj);
      if (!trava.ok) return json({ error: trava.mensagem, motivo: trava.motivo }, 422);

      // Só certificado de certificadora oficial (ICP-Brasil) ocupa o CNPJ no
      // sistema: o CNPJ dentro do arquivo é escolha de quem gera o arquivo, e um
      // autoassinado com o CNPJ de outra empresa travaria a dona de verdade.
      const oficial = conferirCertificadora(forge, dados.cadeia, {
        raizesPem: RAIZES_ICP_BRASIL_PEM,
        intermediariasPem: INTERMEDIARIAS_ICP_BRASIL_PEM,
      });
      if (!oficial.ok) return json({ error: oficial.mensagem, motivo: oficial.motivo }, 422);

      if (!config) {
        const { data: criada, error: eCria } = await admin
          .from("tenant_fiscal_config")
          .insert({ tenant_id: tenantId, cnpj: dados.cnpj })
          .select(COLUNAS_CONFIG)
          .single();
        if (eCria) throw new Error(`criar configuração: ${eCria.message}`);
        config = criada as unknown as Record<string, unknown>;
      }

      const anterior = await fichaAtual();
      const { error } = await admin.rpc("fiscal_gravar_certificado", {
        p_tenant: tenantId,
        p_cert: pfxBase64,
        p_senha: senha,
        p_titular: dados.titular,
        p_cnpj: dados.cnpj,
        p_valido_de: dados.validoDe,
        p_valido_ate: dados.validoAte,
        p_usuario: user.id,
      });
      if (error) {
        if (/tenant_certificado_fiscal_cnpj_unico|duplicate key/i.test(error.message ?? "")) {
          return json({ error: "Este CNPJ já tem certificado em outro estabelecimento do sistema. Fale com o suporte da Kora." }, 409);
        }
        throw new Error(`gravar certificado: ${error.message}`);
      }
      await registrar(anterior ? "trocar" : "enviar", { titular: dados.titular, cnpj: dados.cnpj, valido_ate: dados.validoAte }, anterior);
      // Preenche o que estiver vazio: CNPJ e razão social do certificado,
      // endereço e regime da Receita, endereços da Sefaz da UF.
      const receita = camposDaConsultaCnpj(await consultarCnpj(dados.cnpj));
      // A UF nasce "RS" de fábrica: enquanto não há endereço salvo, vale a da
      // Receita; com endereço salvo, fica a que está lá.
      const semEndereco = !String(config!.codigo_municipio ?? "").trim();
      const uf = (semEndereco && receita.uf ? String(receita.uf) : String(config!.uf ?? "")).toUpperCase();
      const descobertos = {
        cnpj: dados.cnpj,
        razao_social: String(dados.titular ?? "").slice(0, 60),
        ...receita,
        ...(enderecosDaSefaz(uf, Number(config!.ambiente ?? 2)) ?? {}),
      };
      delete (descobertos as Record<string, unknown>).uf;
      const preencher: Record<string, unknown> = camposParaPreencher(config!, descobertos);
      if (uf && uf !== String(config!.uf ?? "")) preencher.uf = uf;
      if (Object.keys(preencher).length > 0) {
        const { error: ePre } = await admin.from("tenant_fiscal_config")
          .update({ ...preencher, updated_at: new Date().toISOString() })
          .eq("tenant_id", tenantId);
        if (ePre) throw new Error(`preencher configuração: ${ePre.message}`);
      }
      return json({
        status: "salvo", titular: dados.titular, cnpj: dados.cnpj, validoDe: dados.validoDe, validoAte: dados.validoAte,
        preenchidos: Object.keys(preencher),
      });
    }

    // ── 3b. Guardar a senha do CSC ────────────────────────────────────
    if (acao === "salvar_csc") {
      const csc = String(body?.csc ?? "").trim();
      if (csc.length < 16 || csc.length > 36) {
        return json({ error: "A senha do CSC tem entre 16 e 36 caracteres. Confira no portal da Sefaz." }, 400);
      }
      const { error } = await admin.rpc("fiscal_gravar_csc", { p_tenant: tenantId, p_csc: csc, p_usuario: user.id });
      if (error) {
        if (/sem certificado/i.test(error.message ?? "")) return json({ error: "Envie o certificado digital antes da senha do CSC." }, 412);
        throw new Error(`gravar csc: ${error.message}`);
      }
      await registrar("csc", null, null);
      return json({ status: "csc_salvo" });
    }

    // ── 3c. Remover ───────────────────────────────────────────────────
    if (acao === "remover") {
      const anterior = await fichaAtual();
      const { error } = await admin.rpc("fiscal_remover_certificado", { p_tenant: tenantId });
      if (error) throw new Error(`remover certificado: ${error.message}`);
      await registrar("remover", null, anterior);
      return json({ status: "removido" });
    }

    // ── 3d. Testar a conexão com a Sefaz (rodada 233, F-12 e E-9) ─────
    // Consulta de status do serviço com o certificado do cofre: prova que o
    // servidor abre o TLS mútuo com o A1 e fala com a Sefaz da UF, no ambiente
    // da configuração. Não emite nota e não gasta número. Falha de conexão é
    // RESULTADO do teste (200 com conectou false), não erro da função.
    if (acao === "testar_conexao") {
      const uf = String(config!.uf ?? "").trim().toUpperCase();
      const ambiente = Number(config!.ambiente) === 1 ? 1 : 2;
      const urlStatusServico = enderecosDeConsultaDaSefaz(uf, ambiente)?.url_status_servico;
      if (!urlStatusServico) {
        return json({ error: "Os endereços da Sefaz do seu estado ainda não estão no sistema. Fale com o suporte da Kora." }, 412);
      }
      const cred = await carregarCredenciaisDoEmitente({ tenant_id: tenantId, cnpj: (config!.cnpj as string | null) ?? null });
      if (!cred.ok) {
        if (cred.motivo === "sem_certificado") return json({ error: "Envie o certificado digital primeiro." }, 412);
        return json({ error: cred.mensagem }, 422);
      }
      let retorno: Awaited<ReturnType<typeof consultarStatusServicoSefazRS>> | null = null;
      let erroConexao: unknown = null;
      try {
        retorno = await consultarStatusServicoSefazRS({
          urlStatusServico, uf, tpAmb: ambiente, certBase64: cred.certBase64, certSenha: cred.certSenha,
        });
      } catch (e) {
        erroConexao = e;
        // A mensagem do erro de transmissão já sai sem segredo (nfceSoap.js).
        const tipo = (e as { tipo?: string })?.tipo ?? "desconhecido";
        console.warn(`[certificado-fiscal] teste de conexão falhou (${tipo}): ${String((e as Error)?.message ?? e).slice(0, 300)}`);
      }
      const resultado = resultadoDoTesteDeConexao({ retorno, erro: erroConexao, ambiente });
      return json({
        status: "testado",
        ...resultado,
        ambiente,
        cStat: retorno?.cStat ?? null,
        xMotivo: retorno?.xMotivo ?? null,
        tipoFalha: (erroConexao as { tipo?: string } | null)?.tipo ?? null,
      });
    }

    return json({ error: "Ação inválida." }, 400);
  } catch (e) {
    // Nunca vaza segredo na mensagem de erro.
    const falha = acaoDoPedido === "testar_conexao" ? "Falha ao testar a conexão com a Sefaz." : "Falha ao guardar o certificado.";
    return json({ error: falha, detalhe: registrarFalhaInterna("certificado-fiscal", e) }, 500);
  }
});
