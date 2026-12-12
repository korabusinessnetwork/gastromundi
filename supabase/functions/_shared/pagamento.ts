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

/** Como a pessoa escolheu pagar. Débito não existe em assinatura no Asaas. */
export type FormaPagamento = "pix" | "cartao" | "boleto";
export const FORMAS_PAGAMENTO: FormaPagamento[] = ["pix", "cartao", "boleto"];

export function formaValida(v: unknown): FormaPagamento | null {
  return FORMAS_PAGAMENTO.includes(v as FormaPagamento) ? (v as FormaPagamento) : null;
}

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
  /** A forma que a pessoa escolheu na tela. */
  forma?: FormaPagamento;
  /** Cobrança única (período pago adiantado), em vez da mensalidade que renova. */
  avulsa?: boolean;
}

export interface DetalheCobranca {
  situacao: SituacaoCobranca;
  forma: FormaPagamento | null;
  urlPagamento: string | null;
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
  /** Situação, forma e página de pagamento de uma cobrança já criada. */
  detalharCobranca(cobrancaId: string): Promise<DetalheCobranca>;
  /** Cancela uma cobrança ainda não paga (e a assinatura dela, quando houver). */
  cancelarCobranca(cobrancaId: string): Promise<void>;

  // ── Recarga da assinatura (Minha assinatura) ──
  /** Cria o cliente no gateway e devolve o id dele. */
  criarCliente(cliente: { nome: string; cpfCnpj: string; email?: string; referencia: string }): Promise<string>;
  /** Cria a cobrança da recarga: avulsa, ou a assinatura mensal no cartão. */
  criarRecarga(pedido: PedidoRecarga): Promise<RecargaCriada>;
  /** O pagamento como o gateway o vê: situação, valor e a quem pertence. */
  detalharPagamento(pagamentoId: string): Promise<PagamentoDetalhado>;
  /** Encerra a assinatura recorrente: as próximas cobranças deixam de existir. */
  cancelarAssinatura(assinaturaId: string): Promise<void>;
  /** Devolve o valor inteiro de um pagamento já recebido. */
  estornarPagamento(pagamentoId: string): Promise<void>;
}

/**
 * Forma da recarga. Débito vai pela página do gateway, onde a pessoa escolhe.
 * Boleto liberado na recarga em 2026-12-12 (pedido do dono), como no cadastro.
 */
export type FormaRecarga = "pix" | "cartao" | "debito" | "boleto";
export const FORMAS_RECARGA: FormaRecarga[] = ["pix", "cartao", "debito", "boleto"];

export interface PedidoRecarga {
  clienteId: string;
  /** Nossa referência ("recarga:<uuid>"), que o gateway devolve em cada pagamento. */
  referencia: string;
  /** Valor em reais. */
  valor: number;
  descricao: string;
  forma: FormaRecarga;
  /** Assinatura mensal no cartão, cobrada todo mês até cancelar. */
  recorrente: boolean;
}

export interface RecargaCriada {
  cobrancaId: string;
  assinaturaId: string | null;
  situacao: SituacaoCobranca;
  urlPagamento: string | null;
}

export interface PagamentoDetalhado {
  id: string;
  situacao: SituacaoCobranca;
  /** Valor em reais. */
  valor: number;
  referencia: string | null;
  assinaturaId: string | null;
  billingType: string | null;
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
  detalharCobranca(cobrancaId) {
    return Promise.resolve({ situacao: String(cobrancaId ?? "").startsWith(PREFIXO_TESTE) ? "paga" : "pendente", forma: null, urlPagamento: null });
  },
  cancelarCobranca() {
    return Promise.resolve();
  },
  criarCliente({ referencia }) {
    return Promise.resolve(`${PREFIXO_TESTE}cliente_${referencia}`);
  },
  criarRecarga(pedido) {
    const id = `${PREFIXO_TESTE}${pedido.referencia}`;
    return Promise.resolve({ cobrancaId: id, assinaturaId: pedido.recorrente ? `${PREFIXO_TESTE}sub_${pedido.referencia}` : null, situacao: "paga", urlPagamento: null });
  },
  detalharPagamento(pagamentoId) {
    const id = String(pagamentoId ?? "");
    const pago = id.startsWith(PREFIXO_TESTE);
    return Promise.resolve({ id, situacao: pago ? "paga" : "pendente", valor: 0, referencia: pago ? id.slice(PREFIXO_TESTE.length) : null, assinaturaId: null, billingType: null });
  },
  cancelarAssinatura() {
    return Promise.resolve();
  },
  estornarPagamento() {
    return Promise.resolve();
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

const BILLING_DA_FORMA: Record<FormaPagamento, string> = { pix: "PIX", cartao: "CREDIT_CARD", boleto: "BOLETO" };
const FORMA_DO_BILLING: Record<string, FormaPagamento> = { PIX: "pix", CREDIT_CARD: "cartao", BOLETO: "boleto" };

/** A forma de uma cobrança do Asaas; UNDEFINED (a escolher) vira null. */
export function formaDoAsaas(billingType: unknown): FormaPagamento | null {
  return FORMA_DO_BILLING[String(billingType ?? "")] ?? null;
}

/** Situação de uma cobrança do Asaas, no vocabulário do cadastro. */
export function situacaoDoAsaas(status: unknown): SituacaoCobranca {
  switch (String(status ?? "")) {
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
    // Contestação vencida pelo estabelecimento, aguardando o repasse: o
    // dinheiro volta para a conta, então os dias voltam também.
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "paga";
    case "REFUNDED":
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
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
      // Período pago adiantado (3, 6 ou 12 meses): uma cobrança só, sem renovar.
      if (pedido.avulsa) {
        const unica = await pedir("POST", "/payments", {
          customer: cliente.id,
          billingType: pedido.forma ? BILLING_DA_FORMA[pedido.forma] : "UNDEFINED",
          value: pedido.valor,
          dueDate: hojeEmBrasilia(),
          description: pedido.descricao,
          externalReference: referencia,
        });
        return { id: String(unica.id), situacao: situacaoDoAsaas(unica.status), urlPagamento: (unica.invoiceUrl as string) ?? null };
      }
      const assinatura = await pedir("POST", "/subscriptions", {
        customer: cliente.id,
        // A forma que a pessoa escolheu na tela. Sem escolha, o Asaas mostra as
        // que a conta tiver liberadas.
        billingType: pedido.forma ? BILLING_DA_FORMA[pedido.forma] : "UNDEFINED",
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
    async detalharCobranca(cobrancaId) {
      const id = String(cobrancaId ?? "").trim();
      if (!id) return { situacao: "pendente", forma: null, urlPagamento: null };
      const c = await pedir("GET", `/payments/${encodeURIComponent(id)}`);
      return { situacao: situacaoDoAsaas(c.status), forma: formaDoAsaas(c.billingType), urlPagamento: (c.invoiceUrl as string) ?? null };
    },
    async cancelarCobranca(cobrancaId) {
      const id = String(cobrancaId ?? "").trim();
      if (!id) return;
      const c = await pedir("GET", `/payments/${encodeURIComponent(id)}`);
      // Assinatura: apagar a assinatura remove as cobranças ainda não pagas dela.
      if (typeof c.subscription === "string" && c.subscription) {
        await pedir("DELETE", `/subscriptions/${encodeURIComponent(c.subscription)}`);
      } else {
        await pedir("DELETE", `/payments/${encodeURIComponent(id)}`);
      }
    },
    async criarCliente({ nome, cpfCnpj, email, referencia }) {
      const doc = String(cpfCnpj ?? "").replace(/\D/g, "");
      if (doc.length !== 11 && doc.length !== 14) throw new Error("Cliente sem CPF ou CNPJ.");
      const cliente = await pedir("POST", "/customers", {
        name: String(nome ?? "").trim() || "Cliente KORA",
        cpfCnpj: doc,
        email: email || undefined,
        externalReference: referencia,
      });
      return String(cliente.id);
    },
    async criarRecarga(pedido) {
      if (!pedido?.clienteId || !pedido?.referencia) throw new Error("Recarga sem cliente ou sem referência.");
      // Débito: cobrança "a escolher", e a pessoa paga no débito pela página
      // do Asaas, quando a conta tiver o débito liberado.
      const billingType = pedido.forma === "pix" ? "PIX"
        : pedido.forma === "cartao" ? "CREDIT_CARD"
        : pedido.forma === "boleto" ? "BOLETO"
        : "UNDEFINED";
      if (pedido.recorrente) {
        const assinatura = await pedir("POST", "/subscriptions", {
          customer: pedido.clienteId,
          billingType: "CREDIT_CARD",
          value: pedido.valor,
          nextDueDate: hojeEmBrasilia(),
          cycle: "MONTHLY",
          description: pedido.descricao,
          externalReference: pedido.referencia,
        });
        for (let tentativa = 0; tentativa < 4; tentativa++) {
          const lista = await pedir("GET", `/subscriptions/${encodeURIComponent(String(assinatura.id))}/payments`);
          const primeira = Array.isArray(lista.data) ? (lista.data as Array<Record<string, unknown>>)[0] : null;
          if (primeira?.id) {
            return { cobrancaId: String(primeira.id), assinaturaId: String(assinatura.id), situacao: situacaoDoAsaas(primeira.status), urlPagamento: (primeira.invoiceUrl as string) ?? null };
          }
          await dormir(1500);
        }
        throw new Error("O Asaas ainda não gerou a cobrança da assinatura. Tente de novo em alguns segundos.");
      }
      const cobranca = await pedir("POST", "/payments", {
        customer: pedido.clienteId,
        billingType,
        value: pedido.valor,
        dueDate: hojeEmBrasilia(),
        description: pedido.descricao,
        externalReference: pedido.referencia,
      });
      return { cobrancaId: String(cobranca.id), assinaturaId: null, situacao: situacaoDoAsaas(cobranca.status), urlPagamento: (cobranca.invoiceUrl as string) ?? null };
    },
    async detalharPagamento(pagamentoId) {
      const id = String(pagamentoId ?? "").trim();
      if (!id) throw new Error("Pagamento sem identificação.");
      const c = await pedir("GET", `/payments/${encodeURIComponent(id)}`);
      return {
        id,
        situacao: situacaoDoAsaas(c.status),
        valor: Number(c.value) || 0,
        referencia: typeof c.externalReference === "string" && c.externalReference ? c.externalReference : null,
        assinaturaId: typeof c.subscription === "string" && c.subscription ? c.subscription : null,
        billingType: typeof c.billingType === "string" ? c.billingType : null,
      };
    },
    async cancelarAssinatura(assinaturaId) {
      const id = String(assinaturaId ?? "").trim();
      if (!id) return;
      await pedir("DELETE", `/subscriptions/${encodeURIComponent(id)}`);
    },
    async estornarPagamento(pagamentoId) {
      const id = String(pagamentoId ?? "").trim();
      if (!id) throw new Error("Pagamento sem identificação.");
      await pedir("POST", `/payments/${encodeURIComponent(id)}/refund`, {});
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
