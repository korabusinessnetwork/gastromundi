import MODULOS from "@/constants/modulos";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import { abreOsManuais } from "@/features/manuais/regras/cargosDoManual";

export const TOTAL_COMANDAS = 1000;

export const PAGE = 50;

/**
 * Módulos oferecidos na aba "Mais".
 *
 * Os que já têm tela nativa de celular (`registro.js`) abrem aqui mesmo,
 * dentro do Palm, sem sair para o desktop. Os que ainda não têm continuam
 * levando para `rota` com o aviso "melhor no computador" — daí `rota` seguir
 * obrigatória em todos. Nada hardcodado por cliente: a lista é filtrada por
 * permissão do usuário e pelo plano do tenant (`moduloHabilitado`).
 */
export const MODULOS_MAIS = [
  { chave: "pdv", perm: "pdv", modulo: MODULOS.PDV, rota: "/app/pdv", icone: "pdv", rotulo: "PDV", descricao: "Caixa e cobrança" },
  { chave: "produtos", perm: "produtos", modulo: MODULOS.CARDAPIO, rota: "/app/produtos", icone: "cardapio", rotulo: "Cardápio", descricao: "Produtos e preços" },
  { chave: "estoque", perm: "estoque", modulo: MODULOS.ESTOQUE, rota: "/app/estoque", icone: "estoque", rotulo: "Estoque", descricao: "Insumos e validade" },
  { chave: "cozinha", perm: "cozinha", modulo: MODULOS.COZINHA, rota: "/app/cozinha", icone: "cozinha", rotulo: "Cozinha", descricao: "Painel de produção" },
  // Rodada 291: o Delivery do celular é a lista de pedidos, e quem a vê é a
  // regra única do delivery (caixa, gerente e administrador). `perm: "pdv"` é
  // o que o filtro de hoje do Mais (MobilePage) entende e bate com a regra nos
  // cargos de fábrica; `podeVerNoMais` é a regra inteira, e é ela que o Mais usa.
  { chave: "delivery", perm: "pdv", modulo: MODULOS.DELIVERY, rota: "/app/delivery", icone: "delivery", rotulo: "Delivery", descricao: "Pedidos para entrega" },
  { chave: "financeiro", perm: "financeiro", modulo: MODULOS.FINANCEIRO, rota: "/app/financeiro", icone: "financeiro", rotulo: "Financeiro", descricao: "Contas e fluxo de caixa" },
  { chave: "relatorio", perm: "relatorio", modulo: MODULOS.RELATORIOS, rota: "/app/relatorio", icone: "relatorios", rotulo: "Relatórios", descricao: "Vendas e desempenho" },
  { chave: "clientes", perm: "clientes", modulo: MODULOS.CLIENTES, rota: "/app/clientes", icone: "clientes", rotulo: "Clientes", descricao: "Cadastro e histórico" },
  // Rodada 341: para toda a equipe, sem permissão nem módulo do plano; quem decide é
  // `podeVerNoMais`. O último da grade, longe do caminho de operar.
  { chave: "manuais", perm: null, modulo: null, rota: "/app/manuais", icone: "manuais", rotulo: "Manuais", descricao: "Passo a passo das telas" },
];

/**
 * Se o cartão `m` do Mais aparece para este usuário: a permissão do cartão e
 * o módulo do plano; o Delivery, pela regra única do delivery (quem vê os
 * pedidos), e os Manuais, pela regra dos manuais, as mesmas do computador.
 */
export function podeVerNoMais(m, usuario, moduloHabilitado) {
  if (m?.chave === "delivery") return acessoAoDelivery(usuario, moduloHabilitado).verPedidos;
  if (m?.chave === "manuais") return abreOsManuais(usuario, moduloHabilitado);
  return Boolean(usuario?.permissions?.[m?.perm]) && (!m?.modulo || Boolean(moduloHabilitado?.(m.modulo)));
}

/** "HH:MM" a partir de um ISO; undefined se não der para interpretar. */
export function formatHoraCurta(iso) {
  if (!iso) return undefined;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return undefined;
  const hora = String(data.getHours()).padStart(2, "0");
  const min = String(data.getMinutes()).padStart(2, "0");
  return `${hora}:${min}`;
}
