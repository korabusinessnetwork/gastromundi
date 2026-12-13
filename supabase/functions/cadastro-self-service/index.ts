/**
 * Edge Function: cadastro-self-service
 *
 * O cadastro sozinho do kora.codes (`/comecar`): a pessoa cria a conta no
 * Supabase Auth pela própria tela, escolhe nome e endereço do estabelecimento,
 * paga o pacote único, e esta função cria o estabelecimento com ela como
 * administradora. Nenhum passo depende de alguém da Kora.
 *
 * Ações (POST, corpo JSON `{ acao, ... }`, com o JWT da conta recém-criada):
 *   - `situacao`: em que ponto está o cadastro desta conta (e continua de onde
 *     parou, se o pagamento já tiver sido confirmado);
 *   - `pagar`: grava estabelecimento e endereço, cria a cobrança no provedor e
 *     já tenta concluir (o provedor de teste aprova na hora);
 *   - `confirmar`: confere o pagamento no provedor e conclui.
 * E o aviso do gateway: `POST .../cadastro-self-service/aviso`, sem JWT. O
 * corpo do aviso só diz QUAL cobrança mudou; a situação é consultada de novo
 * no provedor (ver `_shared/pagamento.ts`).
 *
 * Segurança:
 *   - a situação do pagamento vem sempre do provedor, com o id de cobrança que
 *     ESTA função gravou; o navegador nunca diz que pagou;
 *   - o estabelecimento nasce pela RPC `criar_estabelecimento_do_cadastro`,
 *     que só o service role executa e que recusa cadastro não pago;
 *   - sem provedor ligado (`PAGAMENTO_PROVEDOR` e `PAGAMENTO_AMBIENTE`) ou sem
 *     o login por subdomínio (`TENANT_ROOT_DOMAIN`), a venda está fechada e
 *     nada é criado. Sem o subdomínio, todo acesso cairia no namespace do
 *     estabelecimento de fallback (ver `provisionar-estabelecimento`).
 *
 * Idempotência e retomada: ver `_shared/cadastroSelfService.ts`.
 *
 * Deploy (é do maestro, com autorização do dono, depois da migration
 * 20261224_cadastro_self_service.sql aplicada):
 *   supabase functions deploy cadastro-self-service --no-verify-jwt
 *   (o JWT é conferido aqui; o aviso do gateway chega sem JWT)
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";
import { escolherProvedor, formaValida } from "../_shared/pagamento.ts";
import { PACOTE_KORA, periodoDaAssinatura, precoDoPeriodoCentavos } from "../_shared/pacoteKora.js";
import { creditarPagamento } from "../_shared/creditoRecarga.ts";
import { avisarSentry } from "../_shared/sentry.ts";
import {
  avancarCadastro,
  validarDadosEstabelecimento,
  type BancoCadastro,
  type AuthCadastro,
  type Cadastro,
} from "../_shared/cadastroSelfService.ts";

const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

const COLUNAS = "id, auth_id, responsavel_nome, email, estabelecimento_nome, slug_desejado, documento, situacao, provedor, cobranca_id, tenant_id, endereco_final, admin_username, meses, valor_cobrado";

const ERRO_INTERNO = "Não conseguimos terminar agora. Tente de novo em instantes, o que você já fez está guardado.";

// Marca no cobranca_id enquanto a cobrança nasce no gateway (S-05), com a
// hora: reserva com mais de 2 minutos é de um pedido que caiu no meio.
const RESERVA_COBRANCA = "criando:";
const ehReserva = (id: string | null | undefined) => typeof id === "string" && id.startsWith(RESERVA_COBRANCA);
const reservaViva = (id: string | null | undefined) =>
  ehReserva(id) && Date.now() - Number(String(id).slice(RESERVA_COBRANCA.length)) < 2 * 60 * 1000;
const EM_ANDAMENTO = "Já estamos gerando o seu pagamento. Aguarde alguns segundos e tente de novo.";

Deno.serve(async (req) => {
  const corsHeaders = montarCorsHeaders(req.headers.get("Origin"), ORIGENS_PERMITIDAS);
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const provedor = escolherProvedor(Deno.env);
  const vendaAberta = !!provedor && !!Deno.env.get("TENANT_ROOT_DOMAIN");

  const banco: BancoCadastro = {
    async marcarPago(id) {
      const { error } = await admin.from("cadastros_self_service")
        .update({ situacao: "pago", updated_at: new Date().toISOString() })
        .eq("id", id).eq("situacao", "aguardando_pagamento");
      if (error) throw new Error(error.message);
    },
    async criarEstabelecimento(id) {
      const { data, error } = await admin.rpc("criar_estabelecimento_do_cadastro", { p_cadastro_id: id });
      if (error || !data) throw new Error(error?.message ?? "Estabelecimento não criado.");
      return { id: data.id, slug: data.slug, nome: data.nome };
    },
    async usuarioDoPerfil(authId) {
      const { data, error } = await admin.from("users").select("username").eq("auth_id", authId).maybeSingle();
      if (error) throw new Error(error.message);
      return data?.username ?? null;
    },
    async criarPerfil({ authId, tenantId, nome, usuario }) {
      const { error } = await admin.from("users").insert({
        name: nome, username: usuario, role: "admin", active: true, auth_id: authId, tenant_id: tenantId,
      });
      if (error) throw new Error(error.message);
    },
    async concluir(id, usuario) {
      const { error } = await admin.rpc("concluir_cadastro_self_service", { p_cadastro_id: id, p_username: usuario });
      if (error) throw new Error(error.message);
    },
  };

  const auth: AuthCadastro = {
    async moverCredencial(authId, email, metadados) {
      const { error } = await admin.auth.admin.updateUserById(authId, { email, email_confirm: true, user_metadata: metadados });
      if (error) throw new Error(error.message);
    },
  };

  const avancar = (cadastro: Cadastro | null) => avancarCadastro(cadastro, { provedor, banco, auth });

  try {
    // ── Aviso do gateway (sem JWT) ─────────────────────────────────────
    if (new URL(req.url).pathname.endsWith("/aviso")) {
      if (!provedor) return json({ ok: true });
      const aviso = await provedor.lerAviso({
        cabecalhos: Object.fromEntries(req.headers.entries()),
        corpo: await req.text(),
      });
      if (!aviso) return json({ ok: true });
      const { data: cadastro } = await admin.from("cadastros_self_service").select(COLUNAS)
        .eq("provedor", provedor.nome).eq("cobranca_id", aviso.cobrancaId).maybeSingle();
      if (cadastro) await avancar(cadastro as Cadastro);
      // Recarga de Minha assinatura e os meses seguintes da assinatura do
      // cadastro: o pagamento confirmado soma os dias. O primeiro pagamento
      // do cadastro não entra, ele já criou o estabelecimento com 30 dias.
      // Rodada 1.1 da revisão (S-06): se o crédito falhar, o gateway precisa
      // saber, para mandar o aviso de novo. Repetir é seguro: o mesmo
      // pagamento nunca é creditado duas vezes (creditar_assinatura).
      try {
        await creditarPagamento(admin, provedor, aviso.cobrancaId);
      } catch (e) {
        console.error("[aviso] crédito da assinatura falhou:", e instanceof Error ? e.message : "erro");
        return json({ ok: false }, 500);
      }
      return json({ ok: true });
    }

    // ── Chamadas da tela (com JWT da conta) ────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ erro: "sessao" }, 401);
    const chamador = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: eUser } = await chamador.auth.getUser();
    if (eUser || !user) return json({ erro: "sessao" }, 401);

    const body = await req.json().catch(() => null);
    const acao = body?.acao;

    const carregar = async () => {
      const { data, error } = await admin.from("cadastros_self_service").select(COLUNAS)
        .eq("auth_id", user.id).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as Cadastro | null) ?? null;
    };

    if (acao === "situacao" || acao === "confirmar") {
      const cadastro = await carregar();
      const resultado = await avancar(cadastro);
      // Quem voltou ao cadastro com a cobrança em aberto recebe de novo o link
      // e a forma escolhida, para pagar ou trocar a forma.
      let cobranca: { urlPagamento: string | null; forma: string | null } = { urlPagamento: null, forma: null };
      if (provedor && cadastro?.cobranca_id && !ehReserva(cadastro.cobranca_id) && cadastro.provedor === provedor.nome && (resultado as { situacao?: string }).situacao === "aguardando_pagamento") {
        try {
          const d = await provedor.detalharCobranca(cadastro.cobranca_id);
          cobranca = { urlPagamento: d.urlPagamento, forma: d.forma };
        } catch (e) {
          console.error("cadastro-self-service detalhar:", e);
        }
      }
      return json({
        ...resultado,
        ...cobranca,
        vendaAberta,
        estabelecimento: cadastro?.estabelecimento_nome ?? null,
        enderecoDesejado: cadastro?.slug_desejado ?? null,
        meses: (cadastro as Cadastro & { meses?: number } | null)?.meses ?? 1,
      });
    }

    if (acao !== "pagar") return json({ erro: "acao" }, 400);
    if (!vendaAberta || !provedor) return json({ erro: "venda_fechada" }, 409);

    // Quem voltou ao cadastro direto no pagamento (entrou de novo, outra aba)
    // não tem mais o negócio e o CPF na tela: completa com o que está guardado.
    const jaGuardado = await carregar();
    const corpo = { ...(body ?? {}) } as Record<string, unknown>;
    if (jaGuardado) {
      corpo.responsavel ||= jaGuardado.responsavel_nome;
      corpo.estabelecimento ||= jaGuardado.estabelecimento_nome;
      corpo.endereco ||= jaGuardado.slug_desejado;
      corpo.documento ||= (jaGuardado as Cadastro & { documento?: string }).documento ?? "";
    }
    const validacao = validarDadosEstabelecimento(corpo);
    if (!validacao.dados) return json({ erro: "dados_invalidos", campo: validacao.campo, mensagem: validacao.erro }, 400);
    const { responsavel, estabelecimento, slug, documento } = validacao.dados;
    const forma = formaValida(body?.forma);
    if (!forma) return json({ erro: "dados_invalidos", campo: "forma", mensagem: "Escolha como quer pagar: Pix, cartão de crédito ou boleto." }, 400);
    // Período: 1 mês (mensalidade que renova) ou 3, 6 e 12 meses pagos de uma vez,
    // com desconto. Sem período no pedido (tela antiga), vale 1 mês.
    const periodo = periodoDaAssinatura(body?.meses ?? 1);
    if (!periodo) return json({ erro: "dados_invalidos", campo: "meses", mensagem: "Escolha por quanto tempo: 1 mês, 3 meses, 6 meses ou 1 ano." }, 400);
    const valorCobrado = (precoDoPeriodoCentavos(periodo.meses) as number) / 100;

    let cadastro = jaGuardado;
    if (cadastro && cadastro.situacao !== "aguardando_pagamento") {
      // Já pagou: não cobra de novo, só continua.
      return json({ ...(await avancar(cadastro)), vendaAberta });
    }

    // Rodada 1.1 da revisão (S-07): conta que já entra num estabelecimento não
    // abre outro. O pagamento entraria e o estabelecimento novo nasceria sem
    // ninguém que conseguisse entrar nele.
    const { data: jaTrabalha } = await admin.from("users").select("id").eq("auth_id", user.id).maybeSingle();
    if (jaTrabalha) {
      return json({ erro: "conta_em_uso", mensagem: "Esta conta já entra em um estabelecimento. Para abrir outro, faça o cadastro com outro e-mail." }, 409);
    }

    // O endereço pode ter sido ocupado entre a etapa 2 e agora.
    if (!cadastro || cadastro.slug_desejado !== slug) {
      const { data: livre, error: eLivre } = await admin.rpc("endereco_disponivel", { p_slug: slug });
      if (eLivre) throw new Error(eLivre.message);
      if (!livre?.disponivel) return json({ erro: "endereco_em_uso", sugestao: livre?.sugestao ?? null }, 409);
    }

    const agora = new Date().toISOString();
    if (!cadastro) {
      const { data, error } = await admin.from("cadastros_self_service").insert({
        auth_id: user.id,
        email: String(user.email ?? "").slice(0, 160),
        responsavel_nome: responsavel,
        estabelecimento_nome: estabelecimento,
        slug_desejado: slug,
        documento,
        plano_codigo: PACOTE_KORA.planoCodigo,
        valor_mensal: PACOTE_KORA.precoMensal,
        meses: periodo.meses,
        valor_cobrado: valorCobrado,
      }).select(COLUNAS).single();
      if (error) throw new Error(error.message);
      cadastro = data as Cadastro;
    } else {
      const { data, error } = await admin.from("cadastros_self_service").update({
        responsavel_nome: responsavel, estabelecimento_nome: estabelecimento, slug_desejado: slug, documento, updated_at: agora,
        meses: periodo.meses, valor_cobrado: valorCobrado,
      }).eq("id", cadastro.id).eq("situacao", "aguardando_pagamento").select(COLUNAS).single();
      if (error) throw new Error(error.message);
      cadastro = data as Cadastro;
    }

    // Uma cobrança por cadastro: quem voltou à tela e clicou de novo continua
    // a mesma cobrança. Se escolheu OUTRA forma de pagamento, a cobrança
    // anterior (ainda não paga) é cancelada e outra nasce na forma nova.
    let urlPagamento: string | null = null;
    const periodoAnterior = Number((jaGuardado as Cadastro & { meses?: number } | null)?.meses ?? 1);
    // Rodada 1.1 da revisão (S-05): dois cliques em "pagar" ao mesmo tempo
    // criavam duas cobranças, e uma ficava órfã e viva no gateway. Quem chega
    // primeiro reserva o cadastro; o segundo clique espera.
    if (reservaViva(cadastro.cobranca_id)) return json({ erro: "em_andamento", mensagem: EM_ANDAMENTO }, 409);
    let precisaCriar = !cadastro.cobranca_id || ehReserva(cadastro.cobranca_id) || cadastro.provedor !== provedor.nome;
    if (!precisaCriar) {
      const atual = await provedor.detalharCobranca(cadastro.cobranca_id!);
      if (atual.situacao === "paga") return json({ ...(await avancar(cadastro)), vendaAberta });
      if (atual.forma === forma && atual.situacao === "pendente" && periodoAnterior === periodo.meses) {
        urlPagamento = atual.urlPagamento;
      } else {
        await provedor.cancelarCobranca(cadastro.cobranca_id!);
        precisaCriar = true;
      }
    }
    if (precisaCriar) {
      // Só reserva quem ainda vê o campo exatamente como leu: dos dois cliques,
      // um passa e o outro recebe "em andamento".
      const minhaReserva = `${RESERVA_COBRANCA}${Date.now()}`;
      const reserva = admin.from("cadastros_self_service").update({ cobranca_id: minhaReserva, updated_at: agora }).eq("id", cadastro.id);
      const { data: reservado } = await (cadastro.cobranca_id ? reserva.eq("cobranca_id", cadastro.cobranca_id) : reserva.is("cobranca_id", null)).select("id");
      if (!reservado || reservado.length === 0) return json({ erro: "em_andamento", mensagem: EM_ANDAMENTO }, 409);
      let cobranca;
      try {
        cobranca = await provedor.criarCobranca({
          referencia: cadastro.id,
          valor: valorCobrado,
          descricao: periodo.meses === 1
            ? `${PACOTE_KORA.nome}, primeira mensalidade`
            : `${PACOTE_KORA.nome}, ${periodo.rotulo} de mensalidade com ${Math.round(periodo.desconto * 100)}% de desconto`,
          avulsa: periodo.meses > 1,
          email: String(user.email ?? ""),
          nome: responsavel,
          cpfCnpj: documento,
          forma,
        });
      } catch (e) {
        console.error("cadastro-self-service cobranca:", e);
        await admin.from("cadastros_self_service").update({ cobranca_id: null }).eq("id", cadastro.id).eq("cobranca_id", minhaReserva);
        return json({ erro: "forma_indisponivel", mensagem: "Essa forma de pagamento não está disponível agora. Escolha outra." }, 409);
      }
      urlPagamento = cobranca.urlPagamento;
      const { data, error } = await admin.from("cadastros_self_service")
        .update({ provedor: provedor.nome, cobranca_id: cobranca.id, updated_at: agora })
        .eq("id", cadastro.id).select(COLUNAS).single();
      if (error) throw new Error(error.message);
      cadastro = data as Cadastro;
    }

    return json({ ...(await avancar(cadastro)), urlPagamento, forma, meses: periodo.meses, vendaAberta });
  } catch (e) {
    // O detalhe (nome de tabela, constraint) fica no log da função, não vai à tela.
    console.error("cadastro-self-service error:", e);
    avisarSentry("cadastro-self-service", e);
    return json({ erro: "interno", mensagem: ERRO_INTERNO }, 500);
  }
});
