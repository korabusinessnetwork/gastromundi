/**
 * Pagamento do cadastro sozinho, por ADAPTADOR.
 *
 * A Edge Function `cadastro-self-service` só conversa com a interface
 * `ProvedorPagamento`: criar a cobrança, consultar a situação dela e ler o
 * aviso (webhook) que o gateway manda quando o pagamento muda. Trocar de
 * gateway é escrever um provedor novo e um `case` em `escolherProvedor`; a
 * função, o banco e a tela não mudam.
 *
 * NENHUM GATEWAY REAL ESTÁ LIGADO. Contratar um é decisão de custo do dono
 * (CLAUDE.md, Restrições de Custo; comparativo em
 * `docs/09_BACKLOG/gateway_pagamento.md`). Hoje só existe o provedor de TESTE,
 * que aprova na hora, e ele só liga quando as DUAS variáveis dizem que o
 * ambiente é de teste:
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

/** O mínimo de `Deno.env` que a escolha usa, para o teste passar um objeto. */
export interface LeitorAmbiente {
  get(nome: string): string | undefined;
}

/**
 * Qual provedor está ligado neste ambiente, ou null quando a venda online
 * ainda não abriu.
 */
export function escolherProvedor(ambiente: LeitorAmbiente): ProvedorPagamento | null {
  const provedor = (ambiente.get("PAGAMENTO_PROVEDOR") ?? "").trim().toLowerCase();
  const tipoAmbiente = (ambiente.get("PAGAMENTO_AMBIENTE") ?? "").trim().toLowerCase();
  switch (provedor) {
    case "teste":
      return tipoAmbiente === "teste" ? provedorDeTeste : null;
    // Gateway real entra aqui quando o dono decidir qual (ver o comparativo).
    default:
      return null;
  }
}
