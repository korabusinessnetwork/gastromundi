// Catálogo ÚNICO das perguntas prontas do Jarvas (rodada 217, decisão 053).
// Só dados: o menu, o reconhecedor de texto livre (reconhecerPergunta.js), as
// respostas montadas no aparelho (respostasProntas.js) e a contagem de uso
// leem daqui. Igual para todo estabelecimento (white-label): nada de nome de
// produto, marca ou regra de um cliente.
//
// Cada pergunta:
//   id         estável, snake_case, até 60 letras. Vai na contagem de uso
//              (jarvas_contar_uso_do_painel), nunca o texto da pessoa.
//   classe     "A" (resposta com o retrato ou com dado já carregado no app),
//              "guia" (Como usar, texto fixo do guia das telas) ou "conversa".
//   assunto    o botão do menu onde ela aparece.
//   permissao  a tela que a pessoa precisa poder abrir (chave do
//              mesclarPermissoes, em src/constants/roles.js). Quem não pode
//              abrir a tela não vê a pergunta, em vez de vê-la bloqueada.
//   modulo     o módulo do plano que a tela pede (null: não depende do plano).
//   menu       true aparece como botão; false só pela busca do texto.
//   periodo    "usa" (com os botões de período) ou "nao_usa".
//   periodos   as chaves do retrato que ela sabe responder; a primeira é a
//              padrão.
//   rotulo     a pergunta como o dono fala. {periodo}, {Periodo},
//              {de_periodo} e {comparacao} viram as frases do período
//              (periodosDoMenu.js).
//   sinonimos  outros jeitos de perguntar; o teste confere que cada um é
//              reconhecido como esta pergunta.
//   exige      grupos de conceitos (vocabularioDaPergunta.js); precisa de um
//              de cada grupo. "FAZER:0.8" é um conceito com força menor.
//   aceita     conceitos que podem aparecer sem mudar a pergunta.
//   fonte      de onde sai a resposta, sem IA.
//   destino    o botão da tela de origem (rota que já existe) ou a aba Avisos.
//   guia       (Como usar) os itens do guia das telas que respondem.
//
// Ficaram para a rodada 225 (precisam de leitura ou regra nova): ver a lista
// em specs/jarvas-perguntas-prontas.md.

import MODULOS from "@/constants/modulos";
import { periodoDoMenu } from "./periodosDoMenu";

/**
 * O assunto das perguntas de como usar o sistema. Desde 2026-12-22 (pedido do
 * dono) elas moram na aba Tutoriais do painel, e não no menu da conversa.
 */
export const ASSUNTO_DOS_TUTORIAIS = "como_usar";

/** Os assuntos das perguntas prontas, na ordem em que aparecem. */
export const ASSUNTOS = [
  { id: "vendas", rotulo: "Vendas" },
  { id: "caixa", rotulo: "Caixa" },
  { id: "estoque", rotulo: "Estoque" },
  { id: "contas", rotulo: "Contas" },
  { id: "como_usar", rotulo: "Como usar" },
];

const PAINEL = { rotulo: "Ver no Painel", rota: "/app/dashboard" };
const RELATORIO = { rotulo: "Ver em Relatório", rota: "/app/relatorio" };
const FRENTE_DE_CAIXA = { rotulo: "Ver na Frente de Caixa", rota: "/app/pdv" };
const ESTOQUE = { rotulo: "Ver no Estoque", rota: "/app/estoque" };
const FINANCEIRO = { rotulo: "Ver no Financeiro", rota: "/app/financeiro" };
const AVISOS = { rotulo: "Ver os avisos", aba: "insights" };

const TODOS_OS_PERIODOS = ["hoje", "ontem", "semana", "mes", "ultimos_30_dias"];
const PERIODOS_COM_COMPARACAO = ["hoje", "ontem", "semana", "mes"];

const vendas = (o) => ({
  classe: "A", assunto: "vendas", permissao: "relatorio", modulo: MODULOS.RELATORIOS, menu: true,
  periodo: "usa", periodos: TODOS_OS_PERIODOS, destino: PAINEL, sinonimos: [], aceita: [], ...o,
});
const caixa = (o) => ({
  classe: "A", assunto: "caixa", permissao: "pdv", modulo: MODULOS.CAIXA, menu: true,
  periodo: "nao_usa", destino: FRENTE_DE_CAIXA, sinonimos: [], aceita: [], ...o,
});
const estoque = (o) => ({
  classe: "A", assunto: "estoque", permissao: "estoque", modulo: MODULOS.ESTOQUE, menu: true,
  periodo: "nao_usa", destino: ESTOQUE, sinonimos: [], aceita: [], ...o,
});
const contas = (o) => ({
  classe: "A", assunto: "contas", permissao: "financeiro", modulo: MODULOS.FINANCEIRO, menu: true,
  periodo: "nao_usa", destino: FINANCEIRO, sinonimos: [], aceita: [], ...o,
});
const comoUsar = (o) => ({
  classe: "guia", assunto: "como_usar", modulo: null, menu: true, periodo: "nao_usa", destino: null,
  sinonimos: [], aceita: [], fonte: "GUIA_DO_SISTEMA (supabase/functions/_shared/guiaDoSistema.js), o mesmo texto que vai à IA", ...o,
});

export const CATALOGO = [
  // ── Vendas (retrato da 221, bloco periodos, e as contas do Painel) ──
  vendas({
    id: "vendas_total",
    rotulo: "Quanto vendi {periodo}?",
    sinonimos: ["quanto faturei hoje", "qual o faturamento de hoje", "quanto entrou hoje", "total de vendas de hoje"],
    exige: [["VENDER", "ENTRAR", "FAZER:0.8", "MOVIMENTO:0.85", "FECHAR:0.6", "RECEBER:0.8"]],
    aceita: ["QUANTIA", "RESUMO", "RELATORIO", "DIA", "DINHEIRO", "TER"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período> (faturamento, numero_vendas, ticket_medio) e <período>_comparacao, com variacao do Painel (dashboard/regras/painel.js)",
  }),
  vendas({
    id: "numero_vendas",
    menu: false,
    rotulo: "Quantas vendas fiz {periodo}?",
    sinonimos: ["quantas vendas hoje", "quantos pedidos tivemos hoje"],
    exige: [["CONTAGEM"], ["VENDER", "PEDIR", "COMANDA", "CLIENTE"]],
    aceita: ["FECHAR", "FAZER", "TER", "SAIR"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.numero_vendas",
  }),
  vendas({
    id: "comparar_periodo",
    periodos: PERIODOS_COM_COMPARACAO,
    rotulo: "{Periodo} vendi mais que {comparacao}?",
    sinonimos: ["vendi mais que na semana passada", "como esta a semana comparada com a passada"],
    exige: [["COMPARAR"]],
    aceita: ["VENDER", "MAIS", "MENOS", "MOVIMENTO", "RESUMO", "FAZER", "ENTRAR", "SEMANA"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período> contra <período>_comparacao, com variacao do Painel",
  }),
  vendas({
    id: "ticket_medio",
    rotulo: "Qual o ticket médio {de_periodo}?",
    sinonimos: ["qual o ticket medio de hoje", "quanto cada cliente gasta em media"],
    exige: [["TICKET", "MEDIA:0.9"]],
    aceita: ["QUANTIA", "VENDER", "CLIENTE", "GASTAR", "COMANDA", "PEDIR"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.ticket_medio e <período>_comparacao.ticket_medio",
  }),
  vendas({
    id: "formas_pagamento",
    rotulo: "Como os clientes pagaram {periodo}?",
    sinonimos: ["quanto entrou no pix hoje", "quanto foi no cartao hoje", "formas de pagamento de hoje"],
    exige: [["FORMA_PAGTO"]],
    aceita: ["QUANTIA", "ENTRAR", "VENDER", "DINHEIRO", "PAGAR", "RECEBER", "CLIENTE"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.por_metodo com rotulos_de_pagamento e rotuloMetodo (utils/pagamentos.js)",
  }),
  vendas({
    id: "horario_pico",
    rotulo: "Qual o horário de pico {de_periodo}?",
    sinonimos: ["qual o horario de pico", "que horas vende mais"],
    exige: [["HORA", "PICO"]],
    aceita: ["MAIS", "MOVIMENTO", "VENDER", "PICO", "CLIENTE"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.por_hora, na hora do estabelecimento",
  }),
  vendas({
    id: "mais_vendidos",
    rotulo: "O que mais vendeu {periodo}?",
    sinonimos: ["qual o produto mais vendido hoje", "o que mais saiu hoje"],
    exige: [["MAIS", "CAMPEAO"], ["VENDER", "SAIR", "PEDIR", "PRODUTO_PALAVRA", "FAZER:0.8", "CAMPEAO"]],
    aceita: ["PRODUTO_PALAVRA", "CONTAGEM"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.top_produtos, em reais (o critério do Painel)",
  }),
  vendas({
    id: "melhor_dia",
    periodo: "nao_usa",
    periodos: undefined,
    periodosAceitos: ["este_mes"],
    rotulo: "Qual o melhor dia do mês e a média?",
    sinonimos: ["qual foi o melhor dia do mes", "qual a media de vendas por dia este mes"],
    exige: [["DIA"], ["MAIS", "MEDIA"]],
    aceita: ["VENDER", "FAZER", "MOVIMENTO", "SEMANA", "MEDIA", "MAIS", "QUANTIA"],
    fonte: "jarvas_retrato_do_negocio: por_dia_do_mes, com serieDoMes e resumoDoMes do Painel",
  }),
  vendas({
    id: "cancelamentos",
    rotulo: "Quantos cancelamentos {periodo}?",
    destino: RELATORIO,
    sinonimos: ["teve cancelamento hoje", "quantas vendas canceladas hoje"],
    exige: [["CANCELAR"]],
    aceita: ["CONTAGEM", "QUANTIA", "VENDER", "PRODUTO_PALAVRA", "COMANDA", "TER"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.itens_cancelados e vendas_canceladas",
  }),
  vendas({
    id: "descontos",
    rotulo: "Quanto dei de desconto {periodo}?",
    destino: RELATORIO,
    sinonimos: ["teve desconto hoje", "quanto de desconto hoje"],
    exige: [["DESCONTO"]],
    aceita: ["QUANTIA", "DAR", "VENDER", "CONTAGEM", "TER"],
    fonte: "jarvas_retrato_do_negocio: periodos.<período>.descontos",
  }),

  // ── Caixa (retrato, bloco caixa; comandas do que o app já carregou) ──
  caixa({
    id: "caixa_status",
    rotulo: "O caixa está aberto?",
    sinonimos: ["o caixa esta fechado", "o caixa ja abriu"],
    exige: [["CAIXA"], ["ABRIR", "FECHAR", "RESUMO:0.7"]],
    fonte: "jarvas_retrato_do_negocio: caixa (aberto, aberto_desde, vendas_desde_a_abertura)",
  }),
  caixa({
    id: "saldo_caixa",
    rotulo: "Quanto tem na gaveta?",
    sinonimos: ["quanto tem no caixa agora", "quanto dinheiro tem na gaveta"],
    exige: [["CAIXA"], ["QUANTIA", "SALDO", "DINHEIRO", "TER:0.9", "RESUMO:0.7"]],
    aceita: ["DINHEIRO", "TER", "SALDO"],
    fonte: "jarvas_retrato_do_negocio: caixa.esperado_na_gaveta, a mesma conta que a retirada confere no banco",
  }),
  caixa({
    id: "comandas_abertas",
    modulo: MODULOS.PDV,
    rotulo: "Quantas comandas estão abertas?",
    sinonimos: ["quantas mesas estao abertas", "tem comanda aberta"],
    exige: [["COMANDA"], ["ABRIR", "PENDENTE"]],
    aceita: ["CONTAGEM", "TER", "QUANTIA"],
    fonte: "comandas já carregadas no app (useComandas().pending) com resumoComandasAbertas do Painel; sem leitura nova",
  }),

  // ── Estoque (retrato, bloco estoque_critico) ──
  estoque({
    id: "estoque_baixo",
    rotulo: "O que está acabando?",
    sinonimos: ["o que esta acabando no estoque", "o que preciso repor"],
    exige: [["ACABAR", "MINIMO", "REPOR:0.9", "ZERADO:0.9"]],
    aceita: ["ESTOQUE", "PRODUTO_PALAVRA", "PRECISAR", "TER", "NAO"],
    fonte: "jarvas_retrato_do_negocio: estoque_critico (total e os 30 mais críticos)",
  }),
  estoque({
    id: "estoque_zerado",
    rotulo: "O que está zerado?",
    sinonimos: ["o que esta zerado", "o que esgotou"],
    exige: [["ZERADO"]],
    aceita: ["ESTOQUE", "PRODUTO_PALAVRA", "TER", "CONTAGEM", "QUANTIA"],
    fonte: "jarvas_retrato_do_negocio: estoque_critico.itens com quantidade zero ou menos",
  }),

  // ── Contas (retrato, bloco contas: gerência com a permissão Financeiro) ──
  contas({
    id: "contas_vencidas",
    rotulo: "Tenho conta vencida?",
    sinonimos: ["tenho conta vencida", "tem conta atrasada"],
    exige: [["VENCIDA"], ["CONTA", "PAGAR:0.9", "RECEBER:0.8"]],
    aceita: ["TER", "CONTAGEM", "QUANTIA", "GASTAR"],
    fonte: "jarvas_retrato_do_negocio: contas.a_pagar.vencidas, contas.a_receber.vencidas e contas.lista",
  }),
  contas({
    id: "contas_da_semana",
    rotulo: "O que vence nos próximos 7 dias?",
    periodosAceitos: ["esta_semana", "ultimos_7"],
    sinonimos: ["que conta vence esta semana", "quais contas vencem nos proximos dias"],
    exige: [["VENCER"], ["CONTA", "PAGAR:0.9", "RECEBER:0.8"]],
    aceita: ["TER", "CONTAGEM", "QUANTIA", "SEMANA", "DIA", "GASTAR"],
    fonte: "jarvas_retrato_do_negocio: contas.a_pagar.vencem_em_7_dias, contas.a_receber.vencem_em_7_dias e contas.lista",
  }),

  // ── Avisos do Jarvas (só pela busca: a aba Avisos já lista) ──
  {
    id: "alertas_jarvas", classe: "A", assunto: "avisos", permissao: "jarvas", modulo: MODULOS.JARVAS, menu: false,
    periodo: "nao_usa", destino: AVISOS,
    rotulo: "Tem algum aviso para mim?",
    sinonimos: ["tem algum alerta", "quais avisos estao abertos"],
    exige: [["AVISO"]],
    aceita: ["TER", "JARVAS", "ABRIR", "PENDENTE", "CADASTRAR"],
    fonte: "avisos que o painel já carregou (buscarInsights, status novo e lido); sem leitura nova",
  },

  // ── Como usar (o guia das telas, o mesmo texto que vai à IA) ──
  comoUsar({
    id: "como_abrir_caixa", permissao: "pdv", guia: ["abrir_caixa"],
    rotulo: "Como abro o caixa?",
    sinonimos: ["como abrir o caixa"],
    exige: [["COMO"], ["ABRIR"], ["CAIXA"]], aceita: ["DINHEIRO"],
  }),
  comoUsar({
    id: "como_fechar_caixa", permissao: "pdv", guia: ["fechar_caixa"],
    rotulo: "Como fecho o caixa?",
    sinonimos: ["como fazer o fechamento do caixa"],
    exige: [["COMO"], ["FECHAR", "FECHAMENTO"], ["CAIXA"]],
  }),
  comoUsar({
    id: "como_retirar_colocar", permissao: "pdv", guia: ["retirada"],
    rotulo: "Como faço uma retirada ou ponho troco?",
    sinonimos: ["como faco sangria", "como coloco troco no caixa"],
    exige: [["COMO"], ["SANGRIA", "MOVER_DINHEIRO", "TROCO:0.9"]],
    aceita: ["CAIXA", "DINHEIRO", "SANGRIA", "MOVER_DINHEIRO", "TROCO"],
  }),
  comoUsar({
    id: "como_cadastrar_produto", permissao: "produtos", modulo: MODULOS.CARDAPIO, guia: ["produtos"],
    rotulo: "Como cadastro um produto ou tiro do cardápio?",
    sinonimos: ["como cadastrar um produto", "como mudo o preco de um produto"],
    exige: [["COMO"], ["PRODUTO_PALAVRA", "PRECO", "CATEGORIA", "CARDAPIO"]],
    aceita: ["CADASTRAR", "EDITAR", "DESATIVAR", "EXCLUIR", "PRECO", "CATEGORIA", "CARDAPIO", "PRODUTO_PALAVRA", "CATEGORIA_PALAVRA", "MOVER_DINHEIRO"],
  }),
  comoUsar({
    id: "como_dar_desconto", permissao: "pdv", guia: ["desconto"],
    rotulo: "Como dou desconto?",
    sinonimos: ["como aplicar desconto"],
    exige: [["COMO"], ["DESCONTO"]], aceita: ["DAR", "CADASTRAR"],
  }),
  comoUsar({
    id: "como_cancelar", permissao: "pdv", guia: ["cancelar_item", "cancelar_comanda", "cancelar_venda"],
    rotulo: "Como cancelo um item, uma comanda ou uma venda paga?",
    sinonimos: ["como cancelar uma comanda", "como cancelo um item"],
    exige: [["COMO"], ["CANCELAR"]],
    aceita: ["PRODUTO_PALAVRA", "COMANDA", "PEDIR", "LANCAR", "VENDER", "PAGAR", "FECHAR"],
  }),
  comoUsar({
    id: "como_entrada_estoque", permissao: "estoque", modulo: MODULOS.ESTOQUE, guia: ["estoque"],
    rotulo: "Como dou entrada no estoque?",
    sinonimos: ["como registro entrada no estoque", "como faco a contagem do estoque"],
    exige: [["COMO"], ["ESTOQUE", "MINIMO"]],
    aceita: ["LANCAR", "ENTRAR", "DAR", "CADASTRAR", "EDITAR", "PRODUTO_PALAVRA", "CONTAGEM", "COMPRAS"],
  }),
  comoUsar({
    id: "como_criar_usuario", permissao: "configuracoes", guia: ["usuarios"],
    rotulo: "Como crio um usuário e mudo o que ele acessa?",
    sinonimos: ["como cadastro um funcionario", "como mudo as permissoes"],
    exige: [["COMO"], ["USUARIO", "PERMISSAO", "SENHA"]],
    aceita: ["CADASTRAR", "EDITAR", "EXCLUIR", "PERMISSAO", "SENHA", "USUARIO"],
  }),
  // Os outros itens do guia aparecem pela busca, sem botão.
  comoUsar({
    id: "como_vender", permissao: "pdv", menu: false, guia: ["vender"],
    rotulo: "Como abro uma comanda e lanço o pedido?",
    sinonimos: ["como lanco um pedido"],
    exige: [["COMO"], ["COMANDA", "LANCAR:0.8", "VENDER:0.8"]],
    aceita: ["ABRIR", "CADASTRAR", "PEDIR", "PRODUTO_PALAVRA", "COMANDA", "LANCAR", "VENDER"],
  }),
  comoUsar({
    id: "como_relatorios", permissao: "relatorio", modulo: MODULOS.RELATORIOS, menu: false, guia: ["relatorios"],
    rotulo: "Onde vejo os relatórios?",
    sinonimos: ["onde vejo o relatorio de vendas"],
    exige: [["COMO"], ["RELATORIO"]], aceita: ["VER", "VENDER", "CANCELAR", "FECHAMENTO"],
  }),
  comoUsar({
    id: "como_assinatura", permissao: "configuracoes", menu: false, guia: ["assinatura"],
    rotulo: "Onde vejo a minha assinatura?",
    sinonimos: ["como pago a mensalidade"],
    exige: [["COMO"], ["ASSINATURA"]], aceita: ["PAGAR", "VER", "EDITAR"],
  }),
  comoUsar({
    id: "como_delivery", permissao: "produtos", modulo: MODULOS.DELIVERY, menu: false, guia: ["delivery"],
    rotulo: "Onde fica o delivery?",
    sinonimos: ["como funciona o delivery"],
    exige: [["COMO"], ["DELIVERY"]], aceita: ["CADASTRAR", "EDITAR", "VER", "CARDAPIO"],
  }),
  // Rodada 280 (TD068): a Gestão abre para quem tem Configurações, Financeiro
  // ou Relatórios (PERMISSOES_DA_GESTAO), e o Gerente de fábrica a vê. Aqui cabe
  // uma permissão só (motivoDaPerguntaFechada lê uma chave): Financeiro, que é
  // a seção que leva o Gerente à Gestão e que o administrador tem sempre.
  comoUsar({
    id: "como_gestao", permissao: "financeiro", menu: false, guia: ["gestao"],
    rotulo: "Onde ficam ficha técnica, fornecedores e notas?",
    sinonimos: ["onde fica a ficha tecnica"],
    exige: [["COMO"], ["GESTAO"]], aceita: ["CADASTRAR", "EDITAR", "VER", "LANCAR"],
  }),

  // ── Conversa (frase fixa no aparelho) ──
  {
    id: "o_que_voce_faz", classe: "conversa", assunto: "como_usar", permissao: "jarvas", modulo: MODULOS.JARVAS, menu: true,
    periodo: "nao_usa", destino: null,
    rotulo: "O que você sabe fazer?",
    sinonimos: ["o que voce sabe fazer", "como voce pode ajudar"],
    exige: [["JARVAS", "AJUDA"], ["AJUDA", "FAZER:0.9"]],
    aceita: ["JARVAS", "AJUDA"],
    fonte: "frase fixa com os assuntos do menu que a pessoa vê",
  },
  {
    id: "cumprimento", classe: "conversa", assunto: "conversa", permissao: "jarvas", modulo: MODULOS.JARVAS, menu: false,
    periodo: "nao_usa", destino: null,
    rotulo: "Oi",
    sinonimos: ["oi", "bom dia", "obrigado"],
    exige: [["SAUDACAO", "AGRADECIMENTO"]],
    aceita: ["JARVAS", "SAUDACAO", "AGRADECIMENTO"],
    fonte: "frase fixa de cumprimento ou de agradecimento",
  },
].map((item) => Object.freeze(item));

const POR_ID = new Map(CATALOGO.map((c) => [c.id, c]));

/** A pergunta do catálogo pelo id, ou null. */
export function perguntaDoCatalogo(id) {
  return POR_ID.get(id) ?? null;
}

/**
 * O rótulo da pergunta com as frases do período (e o produto, na pergunta que
 * pede um).
 * @param {object} item pergunta do catálogo
 * @param {object|null} periodo o que periodoDoMenu devolve; null usa o período padrão sem data
 * @param {{ nome: string }|null} [produto]
 */
export function rotuloDaPergunta(item, periodo, produto = null) {
  if (!item) return "";
  const p = item.periodo === "usa" ? periodo ?? periodoDoMenu(item.periodos[0], null) : null;
  return item.rotulo
    .replace("{produto}", produto?.nome ?? "um produto")
    .replace("{periodo}", p?.texto ?? "")
    .replace("{Periodo}", p?.Texto ?? "")
    .replace("{de_periodo}", p?.de ?? "")
    .replace("{comparacao}", p?.comparacao ?? "");
}
