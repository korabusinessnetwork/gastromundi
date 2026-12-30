import {
  LuClipboardList, LuTruck, LuShoppingCart, LuPercent, LuFileText, LuWallet, LuReceipt, LuFileCheck, LuMessageSquare,
  LuBookMarked,
} from "react-icons/lu";

import { formatarReais } from "@/lib/dinheiro";
export const uid   = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

export const fmtR  = (v) => formatarReais(v ?? 0);

// A data da compra é gravada como "AAAA-MM-DD". `new Date()` leria isso como
// meia-noite UTC, que no Brasil ainda é o dia anterior: a compra do dia 20
// aparecia como 19. O dia é montado direto do texto, sem passar pelo fuso.
export const fmtDt = (d) => {
  const [ano, mes, dia] = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? "")?.slice(1) ?? [];
  return ano ? `${dia}/${mes}/${ano.slice(2)}` : "—";
};

export const STATUS_COMPRA = {
  // A cor de cada status fica no CSS: `compras-tab__status--<status>`.
  pendente:  { label: "Pendente"  },
  pago:      { label: "Pago"      },
  cancelado: { label: "Cancelado" },
};

/** No lugar de "nenhum cadastrado" quando a leitura falhou; o botão está no aviso do topo. */
export const LISTA_SEM_LEITURA = "A lista não carregou. Toque em Tentar de novo.";

// ── Shared UI ─────────────────────────────────────────────────────

export const FICHA_VAZIA = { id: "", produtoId: null, nome: "", categoria: "", rendimento: "1", ingredientes: [], preparo: "" };

export const ING_VAZIO   = { produtoId: null, nome: "", qtd: "", unidade: "g", custoUnit: "" };

export const FORN_VAZIO = { id: "", nome: "", cnpj: "", categoria: "", contato: "", telefone: "", email: "", observacoes: "" };

export const COMPRA_VAZIA = { id: "", fornecedor: "", data: "", itens: [], status: "pendente", observacoes: "" };

export const ITEM_VAZIO   = { nome: "", qtd: "", unidade: "un", valorUnit: "" };

// Seções com `secao` são abas internas da Área Admin (abrem aqui mesmo).
// Seções com `to` são atalhos para telas próprias (Financeiro, Notas Emitidas,
// Config. Fiscal) — saíram da sidebar (que estava lotada) e agora vivem aqui.
// `perm` esconde a seção de quem não tem acesso a ela. Rodada 280: as seções que
// gravam nos cadastros do estabelecimento pedem Configurações, porque a Gestão
// passou a abrir também para quem tem só Financeiro ou Relatórios (o Gerente de
// fábrica), e ele vê só Financeiro, Notas Emitidas e Manuais.
export const SECOES = [
  { id: "fichas",         label: "Ficha Técnica",       desc: "Receitas, ingredientes e custo por porção",         Icon: LuClipboardList, tom: "destaque", perm: "configuracoes" },
  { id: "fornecedores",   label: "Fornecedores",        desc: "Contatos e cadastro de fornecedores",               Icon: LuTruck,         tom: "azul",     perm: "configuracoes" },
  { id: "compras",        label: "Compras",             desc: "Registro de compras e pedidos",                     Icon: LuShoppingCart,  tom: "verde",    perm: "configuracoes" },
  { id: "impostos",       label: "Impostos",            desc: "Alíquotas por categoria",                           Icon: LuPercent,       tom: "laranja",  perm: "configuracoes" },
  { id: "notas_fiscais",  label: "Notas de Entrada",    desc: "Importação de NF-e (XML) dos fornecedores",         Icon: LuFileText,      tom: "azul",     perm: "configuracoes" },
  { id: "financeiro",     label: "Financeiro",          desc: "Fluxo de caixa, contas e lucro",                    Icon: LuWallet,        tom: "verde", to: "/app/financeiro",    perm: "financeiro"    },
  { id: "notas_emitidas", label: "Notas Emitidas",      desc: "Consulta, reimpressão e cancelamento de NFC-e",     Icon: LuReceipt,       tom: "azul",  to: "/app/notas-fiscais", perm: "relatorio"     },
  { id: "config_fiscal",  label: "Configuração Fiscal", desc: "CNPJ, série, ambiente e certificado do emissor",    Icon: LuFileCheck,     tom: "laranja", to: "/app/fiscal",        perm: "configuracoes" },
  { id: "feedbacks",      label: "Feedbacks",           desc: "O que a equipe relatou e o que os clientes acharam", Icon: LuMessageSquare, tom: "destaque", to: "/app/feedbacks",   perm: "configuracoes" },
  // Rodada 226: os manuais do sistema, em estilo blog. Desde a rodada 341 têm
  // endereço próprio, para toda a equipe: sem `perm`, e o cartão só leva a ele.
  { id: "manuais",        label: "Manuais",             desc: "Passo a passo de cada tela do sistema",             Icon: LuBookMarked,    tom: "azul", to: "/app/manuais" },
];

/**
 * Quem abre a Gestão: quem tem a permissão de alguma seção dela (rodada 280). O
 * menu lateral e a rota `/app/admin` leem daqui, para os dois concordarem.
 */
export const PERMISSOES_DA_GESTAO = Object.freeze([...new Set(SECOES.map((s) => s.perm).filter(Boolean))]);
