// Emissor de notas por provedor (rodada 241, telas; o servidor é a rodada 240).
//
// O estabelecimento emite Direto na Sefaz (o padrão) ou pelo Brasil NFe, um
// emissor contratado pela plataforma: cada estabelecimento é cadastrado na
// conta da plataforma com o certificado, a senha do CSC e a Inscrição Estadual
// que ele já enviou na Configuração fiscal. Esta camada é a única que fala com
// o servidor sobre isso:
//
//   - RPC `fiscal_situacao_provedor()`: o emissor e a situação do cadastro do
//     PRÓPRIO estabelecimento (o banco resolve o tenant de quem chama; admin ou
//     gerente, os outros recebem erro);
//   - Edge Function `provedor-fiscal`, `{ acao: 'cadastrar' }`: cadastra ou
//     atualiza a empresa no emissor (só o admin);
//   - RPC `fiscal_situacao_provedores_plataforma()`: a lista de todos (só a
//     plataforma);
//   - RPC `fiscal_definir_provedor(p_tenant, p_provedor)`: troca o emissor de
//     um estabelecimento (só a plataforma).
//
// Quem decide permissão é o servidor; aqui só traduzimos o resultado em frase
// do dia a dia. Nada aqui lança: falha vira `{ data: null, error }`, com
// `error.message` sempre pronta para a tela.
//
// Banco sem a migration 20270240 (o app sobe antes da migration): a função não
// existe. A tela não pode quebrar nem mostrar erro técnico, então a leitura do
// estabelecimento vira "Direto na Sefaz" com `disponivel: false`, e a tela
// esconde o cadastro no emissor.

import { supabase } from "@/lib/supabase";

export const PROVEDORES = ["sefaz", "brasilnfe"];
const SITUACOES = ["nao_cadastrada", "cadastrada", "recusada"];

// PostgREST responde PGRST202 e o Postgres 42883 para função que o banco não
// tem (o mesmo critério de caixa.js e do vigia do Console).
function bancoSemAFuncao(error) {
  return error?.code === "PGRST202" || error?.code === "42883";
}

function semPermissao(error) {
  return error?.code === "42501";
}

function texto(v) {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function normalizarProvedor(v) {
  return PROVEDORES.includes(v) ? v : "sefaz";
}

function normalizarSituacao(v) {
  return SITUACOES.includes(v) ? v : "nao_cadastrada";
}

const FALHA_LEITURA = "Não deu para ver por onde as notas saem. Confira a internet e tente de novo.";

/**
 * O emissor do estabelecimento de quem está logado e a situação do cadastro.
 *
 * @returns {Promise<{data: null|{disponivel: boolean, provedor: string, situacao: string|null, mensagem: string|null, atualizadoEm: string|null, ambiente: number|null}, error: null|{message: string, semPermissao?: boolean}}>}
 */
export async function situacaoDoProvedor() {
  try {
    const { data, error } = await supabase.rpc("fiscal_situacao_provedor");
    if (error) {
      if (bancoSemAFuncao(error)) {
        return {
          data: { disponivel: false, provedor: "sefaz", situacao: null, mensagem: null, atualizadoEm: null, ambiente: null },
          error: null,
        };
      }
      if (semPermissao(error)) {
        return { data: null, error: { message: "Só o dono ou a gerência do estabelecimento veem o emissor de notas.", semPermissao: true } };
      }
      return { data: null, error: { message: FALHA_LEITURA } };
    }
    const r = data && typeof data === "object" ? data : {};
    const provedor = normalizarProvedor(r.provedor);
    return {
      data: {
        disponivel: true,
        provedor,
        situacao: provedor === "brasilnfe" || r.situacao ? normalizarSituacao(r.situacao) : null,
        mensagem: texto(r.mensagem),
        atualizadoEm: texto(r.atualizado_em),
        ambiente: Number.isFinite(Number(r.ambiente)) && r.ambiente !== null ? Number(r.ambiente) : null,
      },
      error: null,
    };
  } catch {
    return { data: null, error: { message: FALHA_LEITURA } };
  }
}

// O supabase-js embrulha a resposta não-2xx da Edge Function num erro cujo
// corpo fica em `error.context` (um Response), como lerCorpoDoErro em
// importacao/dados/iaCardapio.js. Aqui precisamos também do status e da lista
// `falta`, por isso a leitura é própria. Nunca lança.
async function lerRespostaDoErro(error) {
  const ctx = error?.context;
  const status = Number(ctx?.status) || 0;
  let corpo = null;
  try {
    if (ctx && typeof ctx.json === "function") corpo = await ctx.json();
  } catch {
    corpo = null;
  }
  return { status, corpo: corpo && typeof corpo === "object" ? corpo : null };
}

function fraseDoCorpo(corpo, padrao) {
  const erro = texto(corpo?.erro);
  if (!erro) return padrao;
  const dica = texto(corpo?.dica);
  return dica ? `${erro} ${dica}` : erro;
}

const FALHA_CADASTRO = "Não deu para falar com o emissor de notas agora. Confira a internet e tente de novo em alguns minutos.";

/**
 * Cadastra (ou atualiza o cadastro de) o estabelecimento no emissor de notas.
 * O servidor usa o certificado, a senha do CSC e a Inscrição Estadual já
 * guardados; nenhum segredo passa por aqui.
 *
 * `error.tipo`: `falta` (412, com `error.falta`), `sem_permissao` (403),
 * `recusado` (502), `indisponivel` (503, a conta da plataforma no emissor
 * ainda não foi configurada no servidor), `sessao` (401) ou `falha` (qualquer
 * outra coisa). O 503 e o 401 têm frase própria porque tentar de novo não
 * resolve nenhum dos dois.
 *
 * @returns {Promise<{data: null|{situacao: string, mensagem: string|null}, error: null|{message: string, tipo: string, falta?: string[]}}>}
 */
export async function cadastrarNoEmissor() {
  try {
    const { data, error } = await supabase.functions.invoke("provedor-fiscal", { body: { acao: "cadastrar" } });
    if (error) {
      const { status, corpo } = await lerRespostaDoErro(error);
      if (status === 412) {
        const falta = Array.isArray(corpo?.falta) ? corpo.falta.filter((f) => typeof f === "string" && f.trim()) : [];
        return {
          data: null,
          error: { tipo: "falta", falta, message: fraseDoCorpo(corpo, "Falta completar a Configuração fiscal antes de cadastrar no emissor.") },
        };
      }
      if (status === 403) {
        return { data: null, error: { tipo: "sem_permissao", message: "Só o dono do estabelecimento pode cadastrar no emissor de notas." } };
      }
      if (status === 503) {
        return { data: null, error: { tipo: "indisponivel", message: "O emissor de notas ainda não foi ligado pela Kora. Fale com o suporte." } };
      }
      if (status === 401) {
        return { data: null, error: { tipo: "sessao", message: "Sua sessão terminou. Entre de novo no sistema." } };
      }
      if (status === 502) {
        return {
          data: null,
          error: { tipo: "recusado", message: fraseDoCorpo(corpo, "O emissor de notas recusou o cadastro. Confira os dados e tente de novo.") },
        };
      }
      return { data: null, error: { tipo: "falha", message: FALHA_CADASTRO } };
    }
    return { data: { situacao: normalizarSituacao(data?.situacao), mensagem: texto(data?.mensagem) }, error: null };
  } catch {
    return { data: null, error: { tipo: "falha", message: FALHA_CADASTRO } };
  }
}

/**
 * Para o Console: o emissor e a situação do cadastro de cada estabelecimento.
 * Banco sem a migration: `{ disponivel: false, lista: [] }`, sem erro.
 *
 * @returns {Promise<{data: null|{disponivel: boolean, lista: Array<{tenantId: string, nome: string, provedor: string, situacao: string, mensagem: string|null, atualizadoEm: string|null}>}, error: null|{message: string, semPermissao?: boolean}}>}
 */
export async function situacaoDosProvedoresPlataforma() {
  const falha = { data: null, error: { message: "Não deu para ler o emissor de notas dos estabelecimentos. Tente de novo." } };
  try {
    const { data, error } = await supabase.rpc("fiscal_situacao_provedores_plataforma");
    if (error) {
      if (bancoSemAFuncao(error)) return { data: { disponivel: false, lista: [] }, error: null };
      if (semPermissao(error)) {
        return { data: null, error: { message: "Só a plataforma vê o emissor de cada estabelecimento.", semPermissao: true } };
      }
      return falha;
    }
    const linhas = Array.isArray(data) ? data : [];
    return {
      data: {
        disponivel: true,
        lista: linhas
          .filter((l) => l && l.tenant_id)
          .map((l) => ({
            tenantId: String(l.tenant_id),
            nome: texto(l.nome) ?? "Estabelecimento sem nome",
            provedor: normalizarProvedor(l.provedor),
            situacao: normalizarSituacao(l.situacao),
            mensagem: texto(l.mensagem),
            atualizadoEm: texto(l.atualizado_em),
          })),
      },
      error: null,
    };
  } catch {
    return falha;
  }
}

/**
 * Para o Console: troca por onde um estabelecimento emite nota. Só a
 * plataforma pode; o banco confere.
 *
 * @param {string} tenantId
 * @param {"sefaz"|"brasilnfe"} provedor
 * Recusas com frase própria: `notaEsperando` (55006, há nota esperando envio)
 * e `semConfiguracao` (P0002, o estabelecimento não tem Configuração fiscal).
 *
 * @returns {Promise<{data: null|{provedor: string}, error: null|{message: string, semPermissao?: boolean, semMigration?: boolean, notaEsperando?: boolean, semConfiguracao?: boolean}}>}
 */
export async function definirProvedor(tenantId, provedor) {
  if (!PROVEDORES.includes(provedor)) {
    return { data: null, error: { message: "Escolha Direto na Sefaz ou Brasil NFe." } };
  }
  if (typeof tenantId !== "string" || tenantId.trim() === "") {
    return { data: null, error: { message: "Estabelecimento não identificado. Feche esta janela e abra de novo." } };
  }
  const falha = { data: null, error: { message: "Não foi possível trocar o emissor de notas. Tente de novo." } };
  try {
    const { data, error } = await supabase.rpc("fiscal_definir_provedor", { p_tenant: tenantId, p_provedor: provedor });
    if (error) {
      if (bancoSemAFuncao(error)) {
        return {
          data: null,
          error: { message: "O banco ainda não tem a escolha do emissor de notas. Ela passa a funcionar depois que o banco for atualizado.", semMigration: true },
        };
      }
      if (semPermissao(error)) {
        return { data: null, error: { message: "Só a plataforma pode trocar o emissor de um estabelecimento.", semPermissao: true } };
      }
      // As duas recusas de negócio da rodada 240 que tentar de novo não
      // resolve. A frase é fixa daqui, não o texto que veio do banco.
      if (error.code === "55006") {
        return {
          data: null,
          error: { message: "Este estabelecimento tem nota esperando envio. Troque o emissor depois que ela sair.", notaEsperando: true },
        };
      }
      if (error.code === "P0002") {
        return {
          data: null,
          error: {
            message: "Este estabelecimento ainda não tem a Configuração fiscal preenchida. A troca do emissor fica disponível depois que o dono preencher.",
            semConfiguracao: true,
          },
        };
      }
      return falha;
    }
    const gravado = data && typeof data === "object" && PROVEDORES.includes(data.provedor) ? data.provedor : provedor;
    return { data: { provedor: gravado }, error: null };
  } catch {
    return falha;
  }
}
