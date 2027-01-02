// Supabase falso para o roteiro de telas da refatoração (fase 0.1 do plano).
//
// O roteiro precisa abrir o app de verdade, mas nunca contra o banco de
// produção: lá estão dados de clientes, e uma foto de tela com eles não pode
// parar no repositório. Então o Playwright intercepta tudo o que iria para o
// Supabase e responde daqui, com um estabelecimento de demonstração fixo.
//
// O que NÃO é objetivo: imitar o PostgREST inteiro. Só `eq.` e `in.` são
// filtrados, porque são os únicos que mudam o que a carga inicial recebe;
// ordenação, limite e colunas são ignorados. Tabela sem fixture responde lista
// vazia, e RPC sem fixture responde `null`. O roteiro compara a tela contra
// ela mesma em outro commit, então o que importa é ser igual nas duas pontas,
// não ser realista.

export const HOST_FALSO = "supabase.falso.invalid";
export const URL_FALSA = `http://${HOST_FALSO}`;

const AUTH_DONO = "00000000-0000-4000-8000-000000000001";
const AUTH_PLATAFORMA = "00000000-0000-4000-8000-000000000009";

const usuarios = [
  { id: 1, name: "Ana Demo", username: "ana", role: "admin", active: true, auth_id: AUTH_DONO, permissions: null },
  { id: 2, name: "Bruno Demo", username: "bruno", role: "garcom", active: true, auth_id: "00000000-0000-4000-8000-000000000002", permissions: null },
  { id: 3, name: "Carla Demo", username: "carla", role: "caixa", active: true, auth_id: "00000000-0000-4000-8000-000000000003", permissions: null },
  { id: 9, name: "Plataforma Demo", username: "plataforma", role: "plataforma", active: true, auth_id: AUTH_PLATAFORMA, permissions: null },
];

function produto(id, name, price, category, emoji) {
  return {
    id, name, price, category, emoji, active: true,
    unidades_compra: [], unidade_estoque: "un", unidade_consumo: null,
    fator_consumo_estoque: 1, produzivel: true, validade_dias: null,
    proxima_validade: null, codigo_barras: null,
  };
}

const produtos = [
  produto(1, "Café expresso", 6, "Bebidas", "☕"),
  // Fase 5: compra em caixa com 12 unidades, para a entrada do Estoque converter.
  { ...produto(2, "Suco de laranja", 9.5, "Bebidas", "🍊"), unidades_compra: [{ unidade: "CX", fator: 12, detalhamento: "" }] },
  produto(3, "Água sem gás", 4, "Bebidas", "💧"),
  produto(4, "Pão de queijo", 5.5, "Lanches", "🧀"),
  produto(5, "Misto quente", 14, "Lanches", "🥪"),
  produto(6, "Coxinha", 8, "Lanches", "🍗"),
  produto(7, "Bolo de cenoura", 9, "Sobremesas", "🍰"),
  produto(8, "Brigadeiro", 4.5, "Sobremesas", "🍫"),
];

const CRIADO_EM = "2026-11-20T14:30:00.000Z";

export const tabelas = {
  users: usuarios,
  products: produtos,
  // Fase 5: saldos que desenham as quatro situações do Estoque. Água zerada,
  // Coxinha abaixo do mínimo, Brigadeiro sem linha (não controla), o resto OK.
  estoque: produtos.filter((p) => p.id !== 8).map((p) => ({
    produto_id: p.id, quantidade: p.id === 3 ? 0 : p.id === 6 ? 3 : 20 + p.id, minimo: 5,
  })),
  pending: [
    {
      id: "demo-comanda-12", comanda: "12", status: "open", note: null,
      items: [
        { id: 1, name: "Café expresso", price: 6, qty: 2, category: "Bebidas" },
        { id: 4, name: "Pão de queijo", price: 5.5, qty: 3, category: "Lanches" },
      ],
      total: 28.5, garcom: "Bruno Demo", created_by: "Bruno Demo",
      created_at: CRIADO_EM, updated_at: CRIADO_EM, mesa: null, apelido: null,
    },
    // Fase 5: a comanda que o carrinho do PDV e a finalização desenham com os
    // estados que o estilo precisa cobrir (emoji, observação, item cancelado).
    {
      id: "demo-comanda-15", comanda: "15", status: "open", note: null,
      items: [
        { uid: "c15-1", id: 5, name: "Misto quente", price: 14, qty: 1, category: "Lanches", emoji: "🥪", obs: ["sem tomate"] },
        { uid: "c15-2", id: 2, name: "Suco de laranja", price: 9, qty: 2, category: "Bebidas", emoji: "🍊" },
        { uid: "c15-3", id: 6, name: "Coxinha", price: 8, qty: 1, category: "Lanches", emoji: "🍗",
          cancelado: true, motivoCancelamento: "cliente desistiu" },
      ],
      total: 32, garcom: "Bruno Demo", created_by: "Bruno Demo",
      created_at: CRIADO_EM, updated_at: CRIADO_EM, mesa: "4", apelido: null,
    },
    // Fase 5, grade de comandas: os estados que o cartão desenha. O relógio do
    // roteiro está em 2026-11-20T18:00Z (15h em Brasília).
    // Esquecida: aberta há 10h e sem nenhum item.
    {
      id: "demo-comanda-3", comanda: "3", status: "open", note: null, items: [],
      total: 0, garcom: "Bruno Demo", created_by: "Bruno Demo",
      created_at: "2026-11-20T08:00:00.000Z", updated_at: "2026-11-20T08:00:00.000Z", mesa: null, apelido: null,
    },
    // Em uso por outra pessoa, aberta há 45 minutos (tempo em alerta).
    {
      id: "demo-comanda-7", comanda: "7", status: "open", note: null,
      items: [{ id: 1, name: "Café expresso", price: 6, qty: 1, category: "Bebidas" }],
      total: 6, garcom: "Carla Demo", created_by: "Carla Demo",
      created_at: "2026-11-20T17:15:00.000Z", updated_at: "2026-11-20T17:15:00.000Z", mesa: null, apelido: null,
      editando_por: "carla", editando_nome: "Carla Demo", editando_desde: "2026-11-20T17:59:00.000Z",
    },
    // Só apelido, aberta há 10 minutos.
    {
      id: "demo-comanda-20", comanda: "20", status: "open", note: null,
      items: [{ id: 8, name: "Brigadeiro", price: 4.5, qty: 4, category: "Sobremesas" }],
      total: 18, garcom: "Bruno Demo", created_by: "Bruno Demo",
      created_at: "2026-11-20T17:50:00.000Z", updated_at: "2026-11-20T17:50:00.000Z", mesa: null, apelido: "Aniversário",
    },
    // Aberta agora, sem garçom nem itens.
    {
      id: "demo-comanda-21", comanda: "21", status: "open", note: null, items: [],
      total: 0, garcom: null, created_by: "Ana Demo",
      created_at: "2026-11-20T17:59:40.000Z", updated_at: "2026-11-20T17:59:40.000Z", mesa: null, apelido: null,
    },
  ],
  config: [
    { key: "caixa_aberto", value: true },
    { key: "fundo_atual", value: 100 },
    { key: "sessao_aberta_em", value: "2026-11-20T11:00:00.000Z" },
    { key: "meios_pagamento", value: ["dinheiro", "credito", "debito", "pix"] },
    // Fase 5: uma ficha técnica para a tela de Fichas Técnicas e o editor dela
    // (um ingrediente ligado a produto e um digitado à mão).
    { key: "fichas_tecnicas", value: [{
      id: "ficha-suco", produtoId: 2, nome: "", categoria: "Bebidas", rendimento: "1",
      preparo: "Espremer as laranjas na hora.",
      ingredientes: [{ produtoId: null, nome: "Laranja", emoji: "", qtd: "4", unidade: "un", custoUnit: "1.10" }],
    }, {
      id: "ficha-misto", produtoId: 5, nome: "", categoria: "Lanches", rendimento: "1",
      preparo: "Montar o pão com presunto e queijo e tostar na chapa.",
      ingredientes: [
        { produtoId: 4, nome: "Pão de queijo", emoji: "🧀", qtd: "1", unidade: "un", custoUnit: "1.20" },
        { produtoId: null, nome: "Presunto fatiado", emoji: "", qtd: "50", unidade: "g", custoUnit: "0.06" },
      ],
    }] },
    // Fase 5: fornecedores e compras da Área Admin, uma compra em cada status.
    { key: "fornecedores", value: [
      { id: "forn-1", nome: "Padaria Modelo", cnpj: "", categoria: "Pães", contato: "Joana Exemplo", telefone: "(11) 3333-4444", email: "", observacoes: "" },
      { id: "forn-2", nome: "Distribuidora Teste", cnpj: "", categoria: "", contato: "", telefone: "", email: "", observacoes: "Entrega às terças." },
    ] },
    { key: "compras", value: [
      { id: "compra-1", fornecedor: "Padaria Modelo", data: "2026-11-19", status: "pendente", observacoes: "", total: 36,
        itens: [{ nome: "Pão francês", qtd: "60", unidade: "un", valorUnit: "0.6" }] },
      { id: "compra-2", fornecedor: "Distribuidora Teste", data: "2026-11-15", status: "pago", observacoes: "", total: 129.5,
        itens: [{ nome: "Suco de laranja", qtd: "2", unidade: "cx", valorUnit: "52" }, { nome: "Água", qtd: "25", unidade: "un", valorUnit: "1.02" }] },
      { id: "compra-3", fornecedor: "Padaria Modelo", data: "2026-11-02", status: "cancelado", observacoes: "", total: 18,
        itens: [{ nome: "Pão de queijo", qtd: "15", unidade: "un", valorUnit: "1.2" }] },
    ] },
  ],
  // Fase 5: vendas fechadas para a aba Vendas do relatório desenhar os três
  // modos (resumido, detalhado, por dia), com um pagamento dividido e uma
  // venda de ontem. O relógio do roteiro está em 20/11/2026 às 15h.
  // Fase 5: um item com a configuração fiscal feita, para a lista de Impostos
  // mostrar os dois estados (configurado e pendente).
  itens_fiscal: [
    { item_id: 1, ncm: "21069090", cest: null, cfop: "5102", origem_mercadoria: "0", csosn: "102",
      cst_icms: null, aliquota_icms: null, reducao_base_icms: null, cst_ipi: null, aliquota_ipi: null,
      cst_pis: "49", aliquota_pis: null, cst_cofins: "49", aliquota_cofins: null, aliquota_ibs: null,
      aliquota_cbs: null, aliquota_is: null, regime_tributario: "simples", observacao_fiscal: null },
  ],
  // Fase 5: clientes fictícios. A Maria tem fiado em aberto (uma conta prevista
  // e uma vencida) e uma venda; o Carlos não deve nada.
  clientes: [
    { id: "cli-1", nome: "Maria Exemplo", telefone: "11988887777", documento: null, documento_tipo: null,
      endereco: "Rua das Flores, 10, Centro", observacoes: null, created_at: "2026-10-01T12:00:00.000Z", anonimizado: false },
    { id: "cli-2", nome: "Carlos Teste", telefone: "11977776666", documento: null, documento_tipo: null,
      endereco: null, observacoes: null, created_at: "2026-10-05T12:00:00.000Z", anonimizado: false },
  ],
  lancamentos: [
    { id: "lanc-1", cliente_id: "cli-1", tipo: "receita", valor: 25, status: "previsto", competencia: "2026-11-20",
      vencimento: "2026-12-20", descricao: "Fiado, comanda 8", created_at: "2026-11-20T13:10:00.000Z" },
    { id: "lanc-2", cliente_id: "cli-1", tipo: "receita", valor: 12, status: "vencido", competencia: "2026-10-10",
      vencimento: "2026-11-09", descricao: "Fiado, comanda 3", created_at: "2026-10-10T19:00:00.000Z" },
    // Fase 5: lançamentos do mês sem cliente, um em cada status, para o Financeiro.
    { id: "lanc-3", tipo: "receita", categoria: "Venda", valor: 120, status: "recebido", competencia: "2026-11-18",
      vencimento: null, descricao: "Evento de aniversário", created_at: "2026-11-18T20:00:00.000Z" },
    { id: "lanc-4", tipo: "despesa", categoria: "Fornecedor", valor: 36, status: "pago", competencia: "2026-11-19",
      vencimento: "2026-11-19", descricao: "Padaria Modelo", created_at: "2026-11-19T10:00:00.000Z" },
    { id: "lanc-5", tipo: "despesa", categoria: "Aluguel", valor: 900, status: "vencido", competencia: "2026-11-05",
      vencimento: "2026-11-10", descricao: "Aluguel de novembro", created_at: "2026-11-01T10:00:00.000Z" },
  ],
  vendas: [
    { id: "venda-1", comanda: "8", mesa: null, subtotal: 25, taxa_servico: false, valor_taxa: 0,
      valor_ajuste: 0, total: 25, cashier: "Ana Demo", at: "2026-11-20T13:10:00.000Z", cancelada: false,
      cliente_id: "cli-1" },
    { id: "venda-2", comanda: "9", mesa: "2", subtotal: 42.5, taxa_servico: false, valor_taxa: 0,
      valor_ajuste: 0, total: 42.5, cashier: "Carla Demo", at: "2026-11-20T15:40:00.000Z", cancelada: false },
    { id: "venda-3", comanda: "5", mesa: null, subtotal: 18, taxa_servico: false, valor_taxa: 0,
      valor_ajuste: 0, total: 18, cashier: "Ana Demo", at: "2026-11-19T19:20:00.000Z", cancelada: false },
  ],
  venda_itens: [
    { venda_id: "venda-1", product_id: 5, nome: "Misto quente", preco: 14, qtd: 1, cancelado: false },
    { venda_id: "venda-1", product_id: 1, nome: "Café expresso", preco: 5.5, qtd: 2, cancelado: false },
    { venda_id: "venda-2", product_id: 7, nome: "Bolo de cenoura", preco: 9, qtd: 2, cancelado: false },
    { venda_id: "venda-2", product_id: 2, nome: "Suco de laranja", preco: 9.5, qtd: 1, cancelado: false },
    { venda_id: "venda-2", product_id: 6, nome: "Coxinha", preco: 8, qtd: 1, cancelado: false },
    { venda_id: "venda-2", product_id: 1, nome: "Café expresso", preco: 7, qtd: 1, cancelado: false },
    { venda_id: "venda-3", product_id: 4, nome: "Pão de queijo", preco: 5.5, qtd: 2, cancelado: false },
    { venda_id: "venda-3", product_id: 3, nome: "Água sem gás", preco: 7, qtd: 1, cancelado: false },
    // Fase 5: um item cancelado dentro de uma venda fechada, para a aba Cancelamentos.
    { venda_id: "venda-2", product_id: 8, nome: "Brigadeiro", preco: 4.5, qtd: 2, cancelado: true,
      motivo_cancelamento: "saiu errado da cozinha", cancelado_por: "Carla Demo" },
  ],
  // Fase 5: fechamentos de caixa (conferido, com falta e com sobra) e o registro
  // de ações dos operadores, para as abas Fechamentos e Logs do relatório.
  fechamentos: [
    { id: 1, created_at: "2026-11-19T23:00:00.000Z", data: { id: "f-1", at: "2026-11-19T23:00:00.000Z", user: "Ana Demo",
      fundo: 100, totalVendas: 18, totalEsperado: 118, totalConferido: 118, observacao: null } },
    { id: 2, created_at: "2026-11-18T23:00:00.000Z", data: { id: "f-2", at: "2026-11-18T23:00:00.000Z", user: "Carla Demo",
      fundo: 100, totalVendas: 240, totalEsperado: 340, totalConferido: 330, observacao: "Faltou troco no fim da noite." } },
    { id: 3, created_at: "2026-11-17T23:00:00.000Z", data: { id: "f-3", at: "2026-11-17T23:00:00.000Z", user: "Ana Demo",
      fundo: 100, totalVendas: 150, totalEsperado: 250, totalConferido: 255, observacao: null } },
  ],
  operator_logs: [
    { id: 1, operator_id: "ana", action_type: "auth:login", payload: { name: "Ana Demo", role: "admin", msg: "Entrou no sistema" }, created_at: "2026-11-20T11:00:00.000Z" },
    { id: 2, operator_id: "ana", action_type: "caixa:abrir", payload: { name: "Ana Demo", role: "admin", msg: "Abriu o caixa com R$ 100,00" }, created_at: "2026-11-20T11:01:00.000Z" },
    { id: 3, operator_id: "bruno", action_type: "comanda:abrir", payload: { name: "Bruno Demo", role: "garcom", msg: "Abriu a comanda 12" }, created_at: "2026-11-20T14:30:00.000Z" },
    { id: 4, operator_id: "carla", action_type: "itens:cancelar", payload: { name: "Carla Demo", role: "caixa", msg: "Cancelou 2 Brigadeiro na comanda 9" }, created_at: "2026-11-20T15:20:00.000Z" },
    { id: 5, operator_id: "ana", action_type: "produto:editar", payload: { name: "Ana Demo", msg: "Alterou o preço do Suco de laranja" }, created_at: "2026-11-20T16:00:00.000Z" },
    { id: 6, operator_id: "ana", action_type: "estoque:ajustar", payload: { name: "Ana Demo", role: "admin", msg: "Ajustou o saldo da Água sem gás" }, created_at: "2026-11-20T16:30:00.000Z" },
  ],
  venda_pagamentos: [
    { venda_id: "venda-1", metodo: "pix", valor: 25 },
    { venda_id: "venda-2", metodo: "dinheiro", valor: 20 },
    { venda_id: "venda-2", metodo: "credito", valor: 22.5 },
    { venda_id: "venda-3", metodo: "debito", valor: 18 },
  ],
  // Fase 5: subprodutos (o saldo vem embutido, como o PostgREST devolve o
  // relacionamento), um deles usado num combo, para a exclusão travar.
  subprodutos: [
    { id: "sub-1", nome: "Batata frita", categoria: "Acompanhamentos", preco: 12, unidade_medida: "Porção",
      controla_estoque: true, ativo: true, estoque_subprodutos: [{ quantidade: 30, minimo: 5 }] },
    { id: "sub-2", nome: "Molho especial", categoria: "Molhos", preco: 3, unidade_medida: "Unidade",
      controla_estoque: true, ativo: true, estoque_subprodutos: [{ quantidade: 2, minimo: 5 }] },
    { id: "sub-3", nome: "Refrigerante lata", categoria: "Bebidas", preco: 6, unidade_medida: "Unidade",
      controla_estoque: false, ativo: false, estoque_subprodutos: [] },
  ],
  // Fase 5: combos. A lista lê a composição resumida embutida; a janela de
  // edição lê as tabelas de composição filtradas por combo_id.
  combos: [
    { id: "combo-1", nome: "Combo Lanche", item_principal_id: 5, modo: "combo", preco_total: 28, ativo: true,
      created_at: "2026-11-19T12:00:00.000Z",
      combo_subprodutos: [{ quantidade: 1, subprodutos: { nome: "Batata frita", preco: 12 } }],
      combo_produtos: [{ quantidade: 1, products: { name: "Suco de laranja" } }] },
    { id: "combo-2", nome: "Café com pão de queijo", item_principal_id: 1, modo: "substituir", preco_total: 10, ativo: false,
      created_at: "2026-11-18T12:00:00.000Z", combo_subprodutos: [], combo_produtos: [] },
  ],
  combo_subprodutos: [{ id: "cs-1", combo_id: "combo-1", subproduto_id: "sub-1", quantidade: 1, preco_customizado: null,
    subprodutos: { id: "sub-1", nome: "Batata frita", categoria: "Acompanhamentos", preco: 12, unidade_medida: "Porção",
      controla_estoque: true, ativo: true } }],
  combo_produtos: [{ id: "cp-1", combo_id: "combo-1", product_id: 2, quantidade: 1, preco_customizado: 8,
    products: { id: 2, name: "Suco de laranja", price: 9.5, emoji: "🍊", category: "Bebidas" } }],
  // Fase 5: mesas, uma em cada situação do mapa (número é texto, como no banco). A 4 fica "aberta" porque a
  // comanda 15 está nela; sem posição, o mapa as desenha em grade.
  // Integração do PR #32: um produto com opção de escolha (o Misto quente
  // pede a bebida), dois entregadores (um desligado) e três feedbacks.
  grupos_escolha: [
    { id: "ge-1", produto_id: 5, combo_id: null, nome: "Bebida para acompanhar", minimo: 1, maximo: 1,
      origem: "lista", categoria: null, regra_preco: "soma", ordem: 0,
      grupo_escolha_itens: [
        { id: "gi-1", produto_id: 2, preco_customizado: 0, ordem: 0, ativo: true },
        { id: "gi-2", produto_id: 3, preco_customizado: 0, ordem: 1, ativo: true },
        { id: "gi-3", produto_id: 1, preco_customizado: 2, ordem: 2, ativo: true },
      ] },
  ],
  grupo_escolha_itens: [],
  delivery_entregadores: [
    { id: "ent-1", nome: "Diego Entregas", telefone: "11999990001", ativo: true, valor_por_entrega: 7,
      created_at: "2026-11-10T12:00:00.000Z", updated_at: "2026-11-10T12:00:00.000Z" },
    { id: "ent-2", nome: "Paula Moto", telefone: "11999990002", ativo: false, valor_por_entrega: 6.5,
      created_at: "2026-11-12T12:00:00.000Z", updated_at: "2026-11-15T12:00:00.000Z" },
  ],
  feedbacks: [
    { id: "fb-1", origem: "equipe", texto: "A impressora da cozinha travou duas vezes no almoço.", nota: null,
      tela: "Frente de Caixa", autor: "bruno", pedido_id: null, resolvido: false, created_at: "2026-11-20T13:10:00.000Z" },
    { id: "fb-2", origem: "cliente", texto: "Chegou quentinho e bem embalado.", nota: 5,
      tela: null, autor: null, pedido_id: "ped-1", resolvido: false, created_at: "2026-11-20T20:40:00.000Z" },
    { id: "fb-3", origem: "cliente", texto: "Demorou um pouco mais que o previsto.", nota: 3,
      tela: null, autor: null, pedido_id: "ped-2", resolvido: true, created_at: "2026-11-19T21:05:00.000Z" },
  ],
  mesas: [
    { numero: "1", capacidade: 4, posicao_x: null, posicao_y: null, status_manual: null },
    { numero: "2", capacidade: 2, posicao_x: null, posicao_y: null, status_manual: null },
    { numero: "3", capacidade: 4, posicao_x: null, posicao_y: null, status_manual: "reservada" },
    { numero: "4", capacidade: 6, posicao_x: null, posicao_y: null, status_manual: null },
    { numero: "5", capacidade: 4, posicao_x: null, posicao_y: null, status_manual: "manutencao" },
    { numero: "6", capacidade: 8, posicao_x: null, posicao_y: null, status_manual: null },
  ],
  grupos_categoria: [
    { id: 1, nome: "comida" }, { id: 2, nome: "bebida" },
  ],
  categoria_grupo: [
    { category: "Bebidas", grupo_id: 2 }, { category: "Lanches", grupo_id: 1 },
  ],
  // Fase 5: com o tipo, para a janela de produto desenhar os três blocos
  // (estoque, compra, consumo).
  unidades_medida: [
    { id: 1, abreviacao: "un", nome: "Unidade", tipo: "estoque" },
    { id: 2, abreviacao: "kg", nome: "Quilo", tipo: "estoque" },
    { id: 3, abreviacao: "CX", nome: "Caixa", tipo: "compra" },
    { id: 4, abreviacao: "PCT", nome: "Pacote", tipo: "compra" },
    { id: 5, abreviacao: "copo", nome: "Copo", tipo: "consumo" },
  ],
};

// Fase 5: resposta da RPC relatorio_vendas para o relatório de Desempenho.
// Aba Bugs do Console: um plano esperando o dono e um já corrigido.
const RELATOS_BUG = [
  { id: "rb1", estabelecimento: "Casa Coffee Colab", tela: "Frente de Caixa", autor: "caixa1",
    texto: "Quando o cliente paga metade no Pix e metade em dinheiro, o troco sai errado.",
    created_at: "2026-11-29T22:10:00Z", triagem: "aguardando_aprovacao",
    plano: "O troco está sendo calculado sobre o total da venda, e não sobre a parte paga em dinheiro.\nVou corrigir a conta para usar só o dinheiro entregue e colocar um teste com Pix e dinheiro juntos.\nNão muda nada no banco." },
  { id: "rb2", estabelecimento: "GastroMundi", tela: "Cozinha", autor: "chef",
    texto: "A tela da cozinha pisca toda vez que chega pedido.", created_at: "2026-11-27T19:00:00Z",
    triagem: "corrigido", triagem_nota: "A tela da cozinha não pisca mais quando chega pedido novo." },
];

const RELATORIO_ATUAL = {
  faturamento: 485.5, numero_vendas: 24,
  por_dia: [
    { dia: "2026-11-14", total: 52 }, { dia: "2026-11-15", total: 88.5 },
    { dia: "2026-11-16", total: 31 }, { dia: "2026-11-17", total: 74 },
    { dia: "2026-11-18", total: 96 }, { dia: "2026-11-19", total: 76.5 },
    { dia: "2026-11-20", total: 67.5 },
  ],
  por_metodo: [
    { metodo: "pix", total: 210 }, { metodo: "credito", total: 145.5 },
    { metodo: "dinheiro", total: 80 }, { metodo: "debito", total: 50 },
  ],
  por_hora: [
    { hora: 7, total: 18, quantidade: 2 }, { hora: 8, total: 42, quantidade: 3 }, { hora: 9, total: 55, quantidade: 3 },
    { hora: 10, total: 31, quantidade: 2 }, { hora: 11, total: 48, quantidade: 2 }, { hora: 12, total: 96, quantidade: 4 },
    { hora: 13, total: 88.5, quantidade: 3 }, { hora: 14, total: 40, quantidade: 2 }, { hora: 15, total: 27, quantidade: 1 },
    { hora: 18, total: 40, quantidade: 2 },
  ],
  por_origem: [{ origem: "pdv", quantidade: 21, total: 430 }, { origem: "delivery", quantidade: 3, total: 55.5 }],
  top_produtos: [
    { produto_id: 5, nome: "Misto quente", unidades: 14, receita: 196 },
    { produto_id: 2, nome: "Suco de laranja", unidades: 12, receita: 114 },
    { produto_id: 1, nome: "Café expresso", unidades: 18, receita: 108 },
  ],
};
const RELATORIO_ANTERIOR = { ...RELATORIO_ATUAL, faturamento: 400, numero_vendas: 30 };

// JWT só no formato: o supabase-js lê, mas ninguém confere a assinatura.
function jwtFalso(authId, extra = {}) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: authId, role: "authenticated", exp: 4102444800, ...extra,
  })}.assinatura-falsa`;
}

function usuarioAuth(authId) {
  return {
    id: authId, aud: "authenticated", role: "authenticated",
    email: `${authId}@demo.invalid`, app_metadata: { provider: "email" },
    user_metadata: {}, created_at: CRIADO_EM,
  };
}

// Sessão que o supabase-js guarda no localStorage. A chave é derivada do
// primeiro rótulo do host da URL (`sb-<rótulo>-auth-token`).
export function sessaoNoNavegador(perfil) {
  // "caixa" entra como a Carla, que pela regra de cargo não vê o Relatório.
  const authId = perfil === "plataforma" ? AUTH_PLATAFORMA
    : perfil === "caixa" ? usuarios.find((u) => u.username === "carla").auth_id
    : AUTH_DONO;
  const chave = `sb-${HOST_FALSO.split(".")[0]}-auth-token`;
  const valor = {
    access_token: jwtFalso(authId), refresh_token: "refresh-falso",
    token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
    user: usuarioAuth(authId),
  };
  return { chave, valor: JSON.stringify(valor) };
}

export function filtrar(linhas, params) {
  let resultado = linhas;
  for (const [coluna, expressao] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(coluna)) continue;
    if (expressao.startsWith("eq.")) {
      const alvo = expressao.slice(3);
      resultado = resultado.filter((l) => coluna in l && String(l[coluna]) === alvo);
    } else if (expressao.startsWith("in.(")) {
      const alvos = expressao.slice(4, -1).split(",").map((v) => v.replace(/^"|"$/g, ""));
      resultado = resultado.filter((l) => coluna in l && alvos.includes(String(l[coluna])));
    }
  }
  return resultado;
}

function json(route, status, corpo, headers = {}) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*", ...headers },
    body: corpo === undefined ? "" : JSON.stringify(corpo),
  });
}

async function responder(route) {
  const req = route.request();
  const url = new URL(req.url());
  const metodo = req.method();

  if (metodo === "OPTIONS") {
    return route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
      },
    });
  }

  if (url.pathname.startsWith("/auth/v1/user")) {
    const token = (req.headers().authorization ?? "").replace("Bearer ", "");
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "e30", "base64url").toString() || "{}");
    return json(route, 200, usuarioAuth(payload.sub ?? AUTH_DONO));
  }
  if (url.pathname.startsWith("/auth/v1/")) return json(route, 200, {});
  if (url.pathname.startsWith("/functions/v1/")) return json(route, 200, {});
  if (url.pathname.startsWith("/storage/v1/")) return json(route, 404, { message: "não existe no roteiro" });

  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    const funcao = url.pathname.slice("/rest/v1/rpc/".length);
    if (funcao === "relatorio_vendas") {
      // Período que termina a partir de 20/11 é o "atual"; o resto é a janela
      // de comparação, com faturamento menor e mais vendas, para o Desempenho
      // desenhar uma variação positiva e uma negativa.
      const { p_fim: fim } = JSON.parse(req.postData() || "{}");
      return json(route, 200, fim >= "2026-11-20" ? RELATORIO_ATUAL : RELATORIO_ANTERIOR);
    }
    if (funcao === "relatos_bug_plataforma") return json(route, 200, RELATOS_BUG);
    // Senha de gerente da demonstração: "1234".
    if (funcao === "verificar_senha_admin") {
      const { p_password: senha } = JSON.parse(req.postData() || "{}");
      return json(route, 200, senha === "1234");
    }
    // Rodada 346: a receita como o banco a manda para a cozinha, sem o custo.
    if (funcao === "fichas_da_cozinha") {
      const fichas = tabelas.config.find((c) => c.key === "fichas_tecnicas").value;
      return json(route, 200, fichas.map(({ produtoId, nome, categoria, rendimento, preparo, ingredientes }) => ({
        produtoId: String(produtoId), nome, categoria, rendimento, preparo,
        ingredientes: ingredientes.map((i) => ({ nome: i.nome, qtd: i.qtd, unidade: i.unidade })),
      })));
    }
    if (funcao === "gestao_ativa_no_cadastro") return json(route, 200, true);
    // Rodada 348: a comanda aberta devolve a lista gravada. O nulo é a que já fechou, e o app não o lê mais como gravado.
    if (funcao === "gravar_itens_comanda") {
      const { p_id: id, p_items: items, p_total: total } = JSON.parse(req.postData() || "{}");
      return json(route, 200, tabelas.pending.some((c) => c.id === id) ? { items, total, houve_mescla: false } : null);
    }
    return json(route, 200, null);
  }

  if (url.pathname.startsWith("/rest/v1/")) {
    const tabela = url.pathname.slice("/rest/v1/".length);
    // Escrita não persiste: o roteiro só fotografa. Mas o UPDATE que pede a
    // representação de volta (`Prefer: return=representation`, como a trava da
    // comanda) recebe as linhas com a mudança aplicada, igual ao banco: com a
    // lista vazia, o PDV lia "a trava é de outra pessoa" e não abria comanda.
    if (metodo !== "GET" && metodo !== "HEAD") {
      const querDeVolta = (req.headers().prefer ?? "").includes("return=representation");
      if (metodo === "PATCH" && querDeVolta) {
        const mudanca = JSON.parse(req.postData() || "{}");
        return json(route, 200, filtrar(tabelas[tabela] ?? [], url.searchParams).map((l) => ({ ...l, ...mudanca })));
      }
      // O DELETE que pede as linhas apagadas de volta (a comanda finalizada sai
      // da grade assim) recebe as linhas que o filtro pega, como o banco. Com a
      // lista vazia, o PDV lia "a comanda não saiu do banco".
      if (metodo === "DELETE" && querDeVolta) return json(route, 200, filtrar(tabelas[tabela] ?? [], url.searchParams));
      return json(route, 201, []);
    }
    const linhas = filtrar(tabelas[tabela] ?? [], url.searchParams);
    const umaLinha = (req.headers().accept ?? "").includes("vnd.pgrst.object");
    const intervalo = { "content-range": linhas.length ? `0-${linhas.length - 1}/${linhas.length}` : "*/0" };
    if (umaLinha) {
      if (linhas.length !== 1) {
        return json(route, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
      }
      return json(route, 200, linhas[0], intervalo);
    }
    return json(route, 200, linhas, intervalo);
  }

  return json(route, 404, {});
}

// Liga o Supabase falso num contexto do Playwright. Tudo que não for o app
// local nem o Supabase falso é abortado (fontes e CDNs externos), senão a foto
// dependeria da internet do momento.
export async function instalarSupabaseFalso(contexto, origemApp) {
  await contexto.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(URL_FALSA)) return responder(route);
    if (url.startsWith(origemApp) || url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
    // Subdomínio de estabelecimento simulado (*.localhost) na mesma porta do app.
    const alvo = new URL(url);
    // `localhost` puro é o site da Kora no roteiro (VITE_ROOT_DOMAIN=localhost).
    const local = alvo.hostname === "localhost" || alvo.hostname.endsWith(".localhost");
    if (local && alvo.port === new URL(origemApp).port) return route.continue();
    return route.abort();
  });
  // Realtime: o canal abre e fica mudo, como um estabelecimento sem movimento.
  await contexto.routeWebSocket(/supabase\.falso\.invalid/, () => {});
}
