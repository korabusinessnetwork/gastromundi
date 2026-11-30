/**
 * Pagamento do cadastro sozinho, por ADAPTADOR.
 *
 * A Edge Function `cadastro-self-service` só conversa com a interface
 * `ProvedorPagamento`: criar a cobrança, consultar a situação dela e ler o
 * aviso (webhook) que o gateway manda quando o pagamento muda. Trocar de
 * gateway é escrever um provedor novo e um `case` em `escolherProvedor`; a
 * função, o banco e a tela não mudam.
 *
 * GATEWAY: Asaas, escolhido pelo dono em 2026-11-30 (comparativo em
 * `docs/09_BACKLOG/gateway_pagamento.md`). Liga com:
 *
 *     PAGAMENTO_PROVEDOR=asaas
 *     ASAAS_API_KEY=<chave da conta Asaas>         (segredo da função)
 *     ASAAS_WEBHOOK_TOKEN=<token do aviso, 32+>    (segredo da função)
 *
 * O ambiente (produção ou sandbox) sai do prefixo da própria chave
 * (`$aact_prod_` ou `$aact_hmlg_`), então não há como apontar chave de
 * produção para o sandbox nem o contrário. Sem chave ou sem token, a venda
 * fica fechada.
 *
 * Também existe o provedor de TESTE, que aprova na hora, e ele só liga quando
 * as DUAS variáveis dizem que o ambiente é de teste:
 *
 *     PAGAMENTO_PROVEDOR=teste
 *     PAGAMENTO_AMBIENTE=teste
 *
 * Duas, e não uma, porque o provedor de teste entrega um estabelecimento de
 * graça a quem pedir: uma variável esquecida num ambiente de produção não
 * pode bastar para abrir isso. Sem provedor, `escolherProvedor` devolve null
 * e a função responde "venda online ainda não abriu".
 *
 * Sem global de Deno e sem import por URL, para o Vitest carregar este
 * arquivo direto (`src/features/cadastro/regras/pagamento.test.js`).
 */

export type SituacaoCobranca = "pendente" | "paga" | "recusada" | "cancelada";

export interface PedidoCobranca {
  /** Identificador nosso (o id do cadastro), para o gateway devolver no aviso. */
  referencia: string;
  /** Valor em reais. */
  valor: number;
  descricao: string;
  email: string;
  /** Quem paga: nome e CPF ou CNPJ (só dígitos). O Asaas exige os dois. */
  nome?: string;
  cpfCnpj?: string;
}

export interface Cobranca {
  id: string;
  situacao: SituacaoCobranca;
  /** Página do gateway onde a pessoa paga, quando o gateway tiver uma. */
  urlPagamento: string | null;
}

export interface AvisoRecebido {
  cabecalhos: Record<string, string>;
  corpo: string;
}

export interface ProvedorPagamento {
  nome: string;
  criarCobranca(pedido: PedidoCobranca): Promise<Cobranca>;
  /** A verdade sobre a cobrança vem SEMPRE daqui, nunca do navegador nem do aviso. */
  consultarSituacao(cobrancaId: string): Promise<SituacaoCobranca>;
  /**
   * Lê o aviso do gateway e devolve só QUAL cobrança mudou. O corpo do aviso
   * não decide nada: quem chama consulta a situação de novo pelo
   * `consultarSituacao`, então um aviso forjado no máximo provoca uma consulta.
   */
  lerAviso(aviso: AvisoRecebido): Promise<{ cobrancaId: string } | null>;
}

const PREFIXO_TESTE = "teste_";

/**
 * Provedor de teste: toda cobrança nasce paga. Serve para exercitar o fluxo
 * inteiro (conta, pagamento, estabelecimento criado) sem gateway nenhum.
 */
export const provedorDeTeste: ProvedorPagamento = {
  nome: "teste",
  criarCobranca(pedido) {
    const referencia = String(pedido?.referencia ?? "").trim();
    if (!referencia) return Promise.reject(new Error("Cobrança sem referência."));
    return Promise.resolve({ id: `${PREFIXO_TESTE}${referencia}`, situacao: "paga", urlPagamento: null });
  },
  consultarSituacao(cobrancaId) {
    return Promise.resolve(String(cobrancaId ?? "").startsWith(PREFIXO_TESTE) ? "paga" : "pendente");
  },
  // O provedor de teste não manda aviso: a cobrança já nasce paga.
  lerAviso() {
    return Promise.resolve(null);
  },
};

// ── Asaas ──────────────────────────────────────────────────────────

type BuscarFn = (url: string, init?: RequestInit) => Promise<Response>;

const URL_ASAAS_PRODUCAO = "https://api.asaas.com/v3";
const URL_ASAAS_SANDBOX = "https://api-sandbox.asaas.com/v3";

/** Produção ou sandbox, pelo prefixo da chave; null para chave estranha. */
export function urlDoAsaas(chave: string): string | null {
  if (chave.startsWith("$aact_prod_")) return URL_ASAAS_PRODUCAO;
  if (chave.startsWith("$aact_hmlg_")) return URL_ASAAS_SANDBOX;
  return null;
}

/** Situação de uma cobrança do Asaas, no vocabulário do cadastro. */
export function situacaoDoAsaas(status: unknown): SituacaoCobranca {
  switch (String(status ?? "")) {
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
      return "paga";
    case "REFUNDED":
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "cancelada";
    default:
      // PENDING, OVERDUE, AWAITING_RISK_ANALYSIS e o que vier de novo: ainda não pagou.
      return "pendente";
  }
}

/** Comparação de tempo constante, para o token do aviso. */
function mesmoTexto(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

/** Data de hoje em Brasília, no formato do Asaas (AAAA-MM-DD). */
export function hojeEmBrasilia(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export interface OpcoesAsaas {
  chave: string;
  tokenAviso: string;
  buscar?: BuscarFn;
  esperar?: (ms: number) => Promise<void>;
}

/**
 * Provedor Asaas: cria o cliente e a ASSINATURA mensal (o pacote é cobrado
 * todo mês), e devolve a primeira cobrança dela, com a página onde a pessoa
 * paga por Pix, boleto ou cartão (`billingType: UNDEFINED`, ela escolhe).
 * O id gravado no cadastro é o da cobrança, porque é a cobrança que diz se pagou.
 */
export function criarProvedorAsaas({ chave, tokenAviso, buscar = fetch, esperar }: OpcoesAsaas): ProvedorPagamento | null {
  const base = urlDoAsaas(chave);
  if (!base || tokenAviso.length < 32) return null;
  const dormir = esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function pedir(metodo: string, caminho: string, corpo?: unknown): Promise<Record<string, unknown>> {
    const res = await buscar(`${base}${caminho}`, {
      method: metodo,
      headers: { "access_token": chave, "Content-Type": "application/json", "User-Agent": "kora-cadastro" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) {
      const motivo = Array.isArray(dados?.errors) ? dados.errors.map((e: { description?: string }) => e?.description).filter(Boolean).join(" ") : "";
      throw new Error(`Asaas recusou (${res.status})${motivo ? `: ${motivo}` : ""}`);
    }
    return dados as Record<string, unknown>;
  }

  return {
    nome: "asaas",
    async criarCobranca(pedido) {
      const referencia = String(pedido?.referencia ?? "").trim();
      const cpfCnpj = String(pedido?.cpfCnpj ?? "").replace(/\D/g, "");
      if (!referencia) throw new Error("Cobrança sem referência.");
      if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) throw new Error("Cobrança sem CPF ou CNPJ.");
      const cliente = await pedir("POST", "/customers", {
        name: String(pedido.nome ?? "").trim() || "Cliente KORA",
        cpfCnpj,
        email: pedido.email || undefined,
        externalReference: referencia,
      });
      const assinatura = await pedir("POST", "/subscriptions", {
        customer: cliente.id,
        billingType: "UNDEFINED",
        value: pedido.valor,
        nextDueDate: hojeEmBrasilia(),
        cycle: "MONTHLY",
        description: pedido.descricao,
        externalReference: referencia,
      });
      // A primeira cobrança é gerada logo depois da assinatura; espera um pouco se ainda não apareceu.
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        const lista = await pedir("GET", `/subscriptions/${encodeURIComponent(String(assinatura.id))}/payments`);
        const primeira = Array.isArray(lista.data) ? (lista.data as Array<Record<string, unknown>>)[0] : null;
        if (primeira?.id) {
          return { id: String(primeira.id), situacao: situacaoDoAsaas(primeira.status), urlPagamento: (primeira.invoiceUrl as string) ?? null };
        }
        await dormir(1500);
      }
      throw new Error("O Asaas ainda não gerou a cobrança da assinatura. Tente de novo em alguns segundos.");
    },
    async consultarSituacao(cobrancaId) {
      const id = String(cobrancaId ?? "").trim();
      if (!id) return "pendente";
      const cobranca = await pedir("GET", `/payments/${encodeURIComponent(id)}`);
      return situacaoDoAsaas(cobranca.status);
    },
    lerAviso({ cabecalhos, corpo }) {
      const recebido = String(cabecalhos["asaas-access-token"] ?? "");
      if (!mesmoTexto(recebido, tokenAviso)) return Promise.resolve(null);
      try {
        const evento = JSON.parse(corpo);
        const id = evento?.payment?.id;
        return Promise.resolve(typeof id === "string" && id ? { cobrancaId: id } : null);
      } catch {
        return Promise.resolve(null);
      }
    },
  };
}

/** O mínimo de `Deno.env` que a escolha usa, para o teste passar um objeto. */
export interface LeitorAmbiente {
  get(nome: string): string | undefined;
}

/**
 * Qual provedor está ligado neste ambiente, ou null quando a venda online
 * ainda não abriu.
 */
export function escolherProvedor(ambiente: LeitorAmbiente, buscar?: BuscarFn): ProvedorPagamento | null {
  const provedor = (ambiente.get("PAGAMENTO_PROVEDOR") ?? "").trim().toLowerCase();
  const tipoAmbiente = (ambiente.get("PAGAMENTO_AMBIENTE") ?? "").trim().toLowerCase();
  switch (provedor) {
    case "teste":
      return tipoAmbiente === "teste" ? provedorDeTeste : null;
    case "asaas":
      return criarProvedorAsaas({
        chave: (ambiente.get("ASAAS_API_KEY") ?? "").trim(),
        tokenAviso: (ambiente.get("ASAAS_WEBHOOK_TOKEN") ?? "").trim(),
        ...(buscar ? { buscar } : {}),
      });
    default:
      return null;
  }
}
