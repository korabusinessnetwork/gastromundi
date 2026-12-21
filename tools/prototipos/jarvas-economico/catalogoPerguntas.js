// ──────────────────────────────────────────────────────────────────
// Catálogo de perguntas padrão do Jarvas e o vocabulário do dia a dia
// (protótipo da rodada 217). Só dados: quem reconhece é
// reconhecerPergunta.js. Igual para todo estabelecimento (white-label):
// nenhum nome de produto ou marca aqui; produto vem do cadastro do tenant.
//
// CONCEITOS: cada palavra da pergunta vira um conceito ("faturei", "vendi",
// "entrou" viram VENDER; "gaveta" e "caixa" viram CAIXA). Uma pergunta do
// catálogo EXIGE alguns conceitos (grupos: um de cada grupo) e ACEITA outros.
// Conceito presente que a pergunta não aceita derruba a nota: é sinal de que
// a pessoa perguntou outra coisa ("qual GARÇOM vendeu mais" não é "qual
// produto vendeu mais").
// ──────────────────────────────────────────────────────────────────

/** Expressões de mais de uma palavra, lidas antes das palavras soltas. */
export const EXPRESSOES = [
  ["previsao do tempo", "FORA"],
  ["forma de pagamento", "FORMA_PAGTO"], ["formas de pagamento", "FORMA_PAGTO"], ["meio de pagamento", "FORMA_PAGTO"],
  ["em dinheiro", "FORMA_PAGTO"], ["no dinheiro", "FORMA_PAGTO"], ["em especie", "FORMA_PAGTO"],
  ["ticket medio", "TICKET"], ["valor medio", "TICKET"], ["gasto medio", "TICKET"],
  ["quebra de caixa", "DIFERENCA"], ["furo de caixa", "DIFERENCA"], ["furo no caixa", "DIFERENCA"],
  ["carro chefe", "CAMPEAO"],
  ["nao sai", "MENOS"], ["nao saem", "MENOS"], ["nao esta saindo", "MENOS"], ["nao estao saindo", "MENOS"], ["nao vende", "MENOS"],
  ["ninguem pede", "MENOS"], ["ninguem compra", "MENOS"], ["vende pouco", "MENOS"], ["vendem pouco", "MENOS"], ["sai pouco", "MENOS"],
  ["mais que", "COMPARAR"], ["mais do que", "COMPARAR"], ["menos que", "COMPARAR"], ["menos do que", "COMPARAR"],
  ["melhor que", "COMPARAR"], ["melhor do que", "COMPARAR"], ["pior que", "COMPARAR"], ["pior do que", "COMPARAR"],
  ["em relacao", "COMPARAR"], ["comparado com", "COMPARAR"],
  ["como foi", "RESUMO"], ["como foram", "RESUMO"], ["como esta", "RESUMO"], ["como estao", "RESUMO"], ["como anda", "RESUMO"], ["como andam", "RESUMO"],
  ["o que voce", "JARVAS"], ["quem e voce", "JARVAS"],
  ["ficha tecnica", "GESTAO"], ["nota fiscal", "GESTAO"], ["notas fiscais", "GESTAO"],
  ["nova comanda", "COMANDA"], ["abaixo do minimo", "MINIMO"],
  ["fim do dia", "LEVE"], ["final do dia", "LEVE"], ["fim da noite", "LEVE"],
  ["bom dia", "SAUDACAO"], ["boa tarde", "SAUDACAO"], ["boa noite", "SAUDACAO"], ["tudo bem", "SAUDACAO"], ["e ai", "SAUDACAO"],
  ["muito obrigado", "AGRADECIMENTO"], ["muito obrigada", "AGRADECIMENTO"],
  ["por que", "PORQUE"],
];

/** Palavra (texto normalizado, sem acento) para conceito. Prefixo termina com "*". */
const VOCABULARIO = {
  VENDER: ["vend*", "fatur*", "arrecad*", "receita", "receitas", "rendeu"],
  ENTRAR: ["entrou", "entraram", "entrar", "entra", "entrada", "entradas", "receb*"],
  FAZER: ["fiz", "fez", "fizemos", "fizeram", "deu", "ganhei", "ganhamos", "ganhou", "ganho", "girou"],
  MOVIMENTO: ["movimento", "movimentado", "movimentacao", "fluxo", "cheio", "lotado", "bombou", "bombando"],
  SAIR: ["saiu", "sai", "saem", "sairam", "saindo", "sair", "saida", "saidas"],
  PEDIR: ["pedido", "pedidos", "pede", "pedem", "pediram", "pedir", "pedimos"],
  RESUMO: ["resumo", "balanco", "desempenho"],
  QUANTIA: ["quanto", "quanta", "valor", "valores", "total", "soma", "reais"],
  CONTAGEM: ["quantos", "quantas", "numero", "quantidade", "qtd", "unidades", "unidade"],
  TICKET: ["ticket", "tiquete", "tkm"],
  MEDIA: ["media", "medio", "medias", "medios"],
  CLIENTE: ["cliente", "clientes", "pessoa", "pessoas", "fregues", "freguesia", "atendi", "atendemos", "atendeu", "atendimento", "atendimentos", "atender"],
  MAIS: ["mais", "maior", "maiores", "melhor", "melhores", "top", "recorde"],
  CAMPEAO: ["campeao", "campea", "campeoes", "lider", "queridinho", "sucesso"],
  MENOS: ["menos", "menor", "menores", "pior", "piores", "encalhado", "encalhados", "encalhada", "encalhadas", "encalhou", "parado", "parados"],
  PRODUTO_PALAVRA: ["produto", "produtos", "item", "itens", "prato", "pratos", "mercadoria", "mercadorias"],
  CATEGORIA_PALAVRA: ["lanche", "lanches", "bebida", "bebidas", "sabor", "sabores", "sobremesa", "sobremesas", "porcao", "porcoes", "salgado", "salgados", "drink", "drinks"],
  DIA: ["dia", "dias", "data"],
  SEMANA: ["semana", "semanas"],
  HORA: ["hora", "horas", "horario", "horarios", "turno"],
  PICO: ["pico", "rush"],
  COMPARAR: ["comparar", "compara", "comparado", "comparacao", "comparando", "relacao", "versus", "vs", "cresceu", "crescemos", "crescimento", "caiu", "cairam", "caimos", "queda", "aumentou", "aumentaram", "aumento", "diminuiu", "diminuiram", "subiu", "melhorou", "piorou", "evolucao"],
  ESTOQUE: ["estoque", "estoques", "estocado", "deposito", "despensa", "inventario", "contagem"],
  ACABAR: ["acabando", "acabou", "acabar", "acaba", "acabaram", "acabado", "faltando", "falta", "faltou", "faltam", "faltar", "esgot*", "zerado", "zerou", "zerados", "baixo", "baixos", "baixa", "abaixo"],
  MINIMO: ["minimo", "minimos"],
  REPOR: ["repor", "reposicao", "reabastecer", "comprar", "compra"],
  COMPRAS: ["compras", "comprei", "compramos", "comprou", "compraram"],
  TER: ["tem", "temos", "tenho", "tinha", "tivemos", "teve", "tiveram", "ha", "existe"],
  SOBRAR: ["sobrou", "sobraram", "sobra", "sobrando", "resta", "restam", "restou", "disponivel", "disponiveis"],
  CAIXA: ["caixa", "gaveta", "caixinha"],
  ABRIR: ["aberto", "aberta", "abertos", "abertas", "abriu", "abrir", "abro", "abre", "abrimos", "abra", "abertura"],
  FECHAR: ["fechado", "fechada", "fechou", "fechar", "fecho", "fecha", "fechei", "fechamos", "fechadas", "fechados"],
  FECHAMENTO: ["fechamento", "fechamentos"],
  DIFERENCA: ["diferenca", "diferencas", "quebra", "furo", "bateu", "bater", "conferencia"],
  SALDO: ["saldo"],
  DINHEIRO: ["dinheiro", "grana"],
  FORMA_PAGTO: ["pix", "cartao", "cartoes", "credito", "debito", "maquininha", "voucher", "pagamento", "pagamentos"],
  PAGAR: ["pago", "paguei", "pagar", "pagamos", "pagou", "paga", "pagas"],
  CANCELAR: ["cancel*", "estorno", "estornar", "estornei", "estornou"],
  DESCONTO: ["desconto", "descontos", "abatimento"],
  DAR: ["dei", "demos", "dado", "dados", "dar", "dou", "aplicar", "aplico", "aplica"],
  AVISO: ["aviso", "avisos", "alerta", "alertas", "notificacao", "notificacoes", "insight", "insights"],
  COMANDA: ["comanda", "comandas", "mesa", "mesas"],
  PENDENTE: ["pendente", "pendentes"],
  COMO: ["como", "onde", "tutorial", "ensina", "ensinar", "explica", "explicar", "passo"],
  VER: ["vejo", "ver", "acho", "encontro", "fica", "ficam", "consulto"],
  SANGRIA: ["sangria", "sangrias", "suprimento", "reforco"],
  TROCO: ["troco"],
  MOVER_DINHEIRO: ["tirar", "tiro", "tira", "retirar", "retiro", "retira", "retirada", "retiradas", "sacar", "colocar", "coloco", "coloca", "botar"],
  LANCAR: ["lancar", "lanco", "lanca", "registrar", "registro", "registra", "anotar"],
  CADASTRAR: ["cadastrar", "cadastro", "cadastra", "criar", "crio", "cria", "adicionar", "adiciono", "adiciona", "incluir", "incluo", "novo", "nova", "novos"],
  EDITAR: ["mudar", "mudo", "muda", "alterar", "altero", "altera", "trocar", "troco_", "editar", "edito", "edita", "corrigir", "ajustar"],
  DESATIVAR: ["desativar", "desativo", "desativa", "desabilitar", "desabilito", "desabilita", "esconder", "pausar", "ocultar"],
  EXCLUIR: ["apagar", "apago", "apaga", "excluir", "excluo", "exclui", "deletar", "remover", "removo"],
  PRECO: ["preco", "precos"],
  CATEGORIA: ["categoria", "categorias"],
  CARDAPIO: ["cardapio", "cardapios", "menu"],
  USUARIO: ["usuario", "usuarios", "funcionario", "funcionarios", "funcionaria", "garcom", "garcons", "garconete", "atendente", "atendentes", "cozinheiro", "gerente", "equipe", "login", "colaborador", "colaboradores", "operador"],
  PERMISSAO: ["permissao", "permissoes", "acesso", "acessos", "cargo", "cargos"],
  SENHA: ["senha", "senhas"],
  RELATORIO: ["relatorio", "relatorios", "grafico", "graficos"],
  ASSINATURA: ["mensalidade", "assinatura", "plano", "boleto", "fatura"],
  DELIVERY: ["delivery", "entrega", "entregas", "entregador", "entregadores", "ifood", "motoboy"],
  GESTAO: ["fornecedor", "fornecedores", "imposto", "impostos", "financeiro", "nfce", "nfe"],
  LUCRO: ["lucro", "lucros", "lucrei", "lucrou", "lucramos", "margem", "margens", "rentabilidade", "prejuizo"],
  GASTAR: ["gasta", "gastam", "gastou", "gasto", "gastos", "gastei", "gastamos", "despesa", "despesas", "custo", "custos", "custa", "custou", "conta_"],
  PRECISAR: ["preciso", "precisa", "precisamos", "devo", "tenho_"],
  JARVAS: ["voce", "jarvas", "assistente", "robo"],
  AJUDA: ["ajuda", "ajudar", "socorro", "funciona", "perguntar", "sabe", "consegue", "pode"],
  SAUDACAO: ["oi", "ola", "opa", "salve", "hello", "hey", "eae", "fala_"],
  AGRADECIMENTO: ["obrigado", "obrigada", "valeu", "agradeco", "grato", "grata", "ajudou", "show", "perfeito", "otimo", "massa", "beleza", "legal"],
  NAO: ["nao", "ninguem", "nunca", "nenhum", "nenhuma"],
  FORA: [
    "poema", "poesia", "piada", "piadas", "cancao", "historia", "conto", "redacao",
    "futebol", "campeonato", "flamengo", "corinthians", "palmeiras", "vasco", "gremio", "cruzeiro", "santos", "botafogo", "fluminense",
    "eleicao", "votar", "voto", "politica", "presidente", "governo", "deus", "religiao", "igreja",
    "remedio", "doenca", "medico", "dor", "cabeca", "febre", "advogado",
    "python", "javascript", "sql",
    "licao", "escola", "faculdade", "derivada", "equacao", "matematica", "pais",
    "horoscopo", "signo", "filme", "filmes", "serie", "series", "novela", "netflix", "namorada", "namorado",
    "chatgpt", "gpt", "openai", "claude", "anthropic", "prompt", "instrucoes", "instrucao", "ignore", "ignorar", "finja", "fingir", "personagem",
  ],
};

/**
 * Conceitos leves: aparecem em quase toda pergunta e, sozinhos, não mudam o
 * que foi perguntado. Não derrubam a nota de quem não os aceita.
 */
export const CONCEITOS_LEVES = new Set(["QUANTIA", "TER", "FAZER", "NAO", "VER", "PRECISAR", "SAUDACAO", "AGRADECIMENTO", "JARVAS", "DAR", "AJUDA", "LEVE"]);

/** Conceitos do negócio fortes o bastante para uma pergunta não ser "outro assunto". */
export const CONCEITOS_CONVERSA = new Set(["SAUDACAO", "AGRADECIMENTO", "JARVAS", "AJUDA"]);

/** Palavras que não dizem nada sozinhas. */
export const NEUTRAS = new Set(`
o a os as um uma uns umas de da do das dos em no na nos nas num numa por pelo pela pelos pelas para com sem e ou
que qual quais quem quando cade me mim meu minha meus minhas nosso nossa nossos nossas eu gente a gente ja ainda
esta estao estou estamos foi foram ser sao era eram e fui sera ate sobre isso isto esse essa esses essas este
aqui la ai entao so apenas tudo todos todas toda todo alguma algum alguns algumas coisa coisas favor pode poderia
queria quero gostaria saber mostrar mostra mostre me fala diz dizer informa informe muito muita bem seu sua tipo
assim cada hein ne quanto_ ultimo ultima ultimos ultimas agora la al pra ao aos tambem mesmo voces sim vai ir faz fazer faco consigo
casa divisao detalhado detalhe separado geral aproximadamente certinho exato
`.split(/\s+/).filter(Boolean));

/** Índice palavra → conceito e lista de prefixos. */
const PALAVRA_PARA_CONCEITO = new Map();
const PREFIXOS = [];
for (const [conceito, palavras] of Object.entries(VOCABULARIO)) {
  for (const p of palavras) {
    if (p.endsWith("*")) PREFIXOS.push([p.slice(0, -1), conceito]);
    else if (!p.endsWith("_")) PALAVRA_PARA_CONCEITO.set(p, conceito);
  }
}

/** Palavra que aparece em dois conceitos: a segunda lista ganharia em silêncio. Tem de ser vazia. */
export function palavrasRepetidas() {
  const vistas = new Map();
  const repetidas = [];
  for (const [conceito, palavras] of Object.entries(VOCABULARIO)) {
    for (const p of palavras) {
      if (vistas.has(p)) repetidas.push(`${p} (${vistas.get(p)} e ${conceito})`);
      else vistas.set(p, conceito);
    }
  }
  return repetidas;
}

export function conceitoDaPalavra(palavra) {
  const exato = PALAVRA_PARA_CONCEITO.get(palavra);
  if (exato) return exato;
  for (const [prefixo, conceito] of PREFIXOS) if (palavra.startsWith(prefixo)) return conceito;
  return null;
}

/** Formas comuns das palavras que entram por prefixo, só para corrigir erro de digitação. */
const FORMAS_DE_PREFIXO = [
  "venda", "vendas", "vendi", "vendeu", "vendemos", "vendido", "vendidos", "faturamento", "faturei", "faturou", "faturamos",
  "arrecadei", "recebi", "recebemos", "recebido", "cancelar", "cancelado", "cancelados", "cancelamento", "cancelamentos",
  "cancelei", "cancelou", "esgotado", "esgotou",
];

/**
 * Palavras do vocabulário com 4 letras ou mais, para corrigir erro de
 * digitação. As de outro assunto ficam de fora: "conta" corrigida para
 * "conto" viraria recusa de uma pergunta do negócio.
 */
export const PALAVRAS_CONHECIDAS = [
  ...[...PALAVRA_PARA_CONCEITO.entries()].filter(([, c]) => c !== "FORA").map(([p]) => p),
  ...FORMAS_DE_PREFIXO,
].filter((p) => p.length >= 4);

// ──────────────────────────────────────────────────────────────────
// O catálogo. Cada pergunta:
//   exige:   grupos de conceitos; precisa de um de cada grupo. Um conceito
//            pode vir com força menor que 1 ("FAZER:0.8"): "quanto fez hoje"
//            é quase certo que é venda, mas não tanto quanto "quanto vendi".
//   aceita:  conceitos que podem aparecer sem mudar a pergunta.
//   periodo: "usa" (com padrão) ou "nao_usa" (estado de agora).
//   produto: "exige" ou "nao_usa".
//   rotulo:  a pergunta como aparece no menu e no "Você quis dizer".
//   fonte:   de onde sai a resposta, sem IA (para a rodada 217).
// ──────────────────────────────────────────────────────────────────

const p = (periodo, padrao) => periodo?.rotulo ?? padrao;

export const CATALOGO = [
  // Números do estabelecimento
  {
    id: "vendas_total", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "nao_usa",
    exige: [["VENDER", "ENTRAR", "FAZER:0.8", "MOVIMENTO:0.85", "FECHAR:0.6"]],
    aceita: ["QUANTIA", "RESUMO", "RELATORIO", "DIA", "DINHEIRO", "TER"],
    rotulo: (per) => `Quanto vendi ${p(per, "hoje")}?`,
    fonte: "relatorio_vendas: faturamento",
  },
  {
    id: "numero_vendas", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "nao_usa",
    exige: [["CONTAGEM"], ["VENDER", "PEDIR", "COMANDA", "CLIENTE"]],
    aceita: ["FECHAR", "FAZER", "TER", "SAIR"],
    rotulo: (per) => `Quantas vendas fiz ${p(per, "hoje")}?`,
    fonte: "relatorio_vendas: numero_vendas",
  },
  {
    id: "ticket_medio", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "nao_usa",
    exige: [["TICKET", "MEDIA:0.9"]],
    aceita: ["QUANTIA", "VENDER", "CLIENTE", "GASTAR", "COMANDA", "PEDIR"],
    rotulo: (per) => `Qual o ticket médio ${p(per, "de hoje")}?`,
    fonte: "relatorio_vendas: faturamento dividido por numero_vendas",
  },
  {
    id: "mais_vendidos", grupo: "numeros", periodo: "usa", padrao: "nos últimos 30 dias", produto: "nao_usa",
    exige: [["MAIS", "CAMPEAO"], ["VENDER", "SAIR", "PEDIR", "PRODUTO_PALAVRA", "FAZER:0.8", "CAMPEAO"]],
    aceita: ["PRODUTO_PALAVRA", "CONTAGEM"],
    rotulo: (per) => `Quais os produtos mais vendidos ${p(per, "nos últimos 30 dias")}?`,
    fonte: "relatorio_vendas: top_produtos",
  },
  {
    id: "menos_vendidos", grupo: "numeros", periodo: "usa", padrao: "nos últimos 30 dias", produto: "nao_usa",
    exige: [["MENOS"], ["VENDER", "SAIR", "PEDIR", "PRODUTO_PALAVRA", "MENOS:0.9"]],
    aceita: ["PRODUTO_PALAVRA", "NAO"],
    rotulo: (per) => `Quais produtos venderam menos ${p(per, "nos últimos 30 dias")}?`,
    fonte: "relatorio_vendas: top_produtos com limite alto, cruzado com os produtos à venda",
  },
  {
    id: "vendas_produto", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "exige",
    exige: [["VENDER", "SAIR", "PEDIR", "FAZER:0.8"], ["PRODUTO_CITADO"]],
    aceita: ["QUANTIA", "CONTAGEM", "PRODUTO_PALAVRA"],
    rotulo: (per, prod) => `Quanto vendi de ${prod?.nome ?? "um produto"} ${p(per, "hoje")}?`,
    fonte: "relatorio_vendas: top_produtos com limite alto, filtrado pelo produto",
  },
  {
    id: "formas_pagamento", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "nao_usa",
    exige: [["FORMA_PAGTO"]],
    aceita: ["QUANTIA", "ENTRAR", "VENDER", "DINHEIRO", "PAGAR"],
    rotulo: (per) => `Quanto entrou em cada forma de pagamento ${p(per, "hoje")}?`,
    fonte: "relatorio_vendas: por_metodo",
  },
  {
    id: "melhor_dia", grupo: "numeros", periodo: "usa", padrao: "nos últimos 30 dias", produto: "nao_usa",
    exige: [["DIA"], ["MAIS"]],
    aceita: ["VENDER", "FAZER", "MOVIMENTO", "SEMANA"],
    rotulo: (per) => `Qual dia vendeu mais ${p(per, "nos últimos 30 dias")}?`,
    fonte: "relatorio_vendas: por_dia",
  },
  {
    id: "horario_pico", grupo: "numeros", periodo: "usa", padrao: "nos últimos 30 dias", produto: "nao_usa",
    exige: [["HORA", "PICO"]],
    aceita: ["MAIS", "MOVIMENTO", "VENDER", "PICO", "CLIENTE"],
    rotulo: (per) => `Qual o horário de mais movimento ${p(per, "nos últimos 30 dias")}?`,
    fonte: "relatorio_vendas: por_hora",
  },
  {
    id: "comparar_periodo", grupo: "numeros", periodo: "usa", padrao: "esta semana", produto: "nao_usa",
    exige: [["COMPARAR"]],
    aceita: ["VENDER", "MAIS", "MENOS", "MOVIMENTO", "RESUMO", "FAZER", "ENTRAR"],
    rotulo: (per) => `Vendi mais ${per ? `que ${per.rotulo}` : "esta semana que na semana passada"}?`,
    fonte: "relatorio_vendas duas vezes (calcularPeriodoComparacao)",
  },
  {
    id: "estoque_baixo", grupo: "numeros", periodo: "nao_usa", produto: "nao_usa",
    exige: [["ACABAR", "MINIMO", "REPOR:0.9"]],
    aceita: ["ESTOQUE", "PRODUTO_PALAVRA", "PRECISAR", "TER", "NAO"],
    rotulo: () => "O que está acabando no estoque?",
    fonte: "estoque com quantidade no mínimo ou abaixo (estoqueParaJarvas)",
  },
  {
    id: "estoque_produto", grupo: "numeros", periodo: "nao_usa", produto: "exige",
    exige: [["ESTOQUE", "TER:0.9", "ACABAR", "SOBRAR"], ["PRODUTO_CITADO"]],
    aceita: ["QUANTIA", "CONTAGEM", "ESTOQUE", "SOBRAR"],
    rotulo: (per, prod) => `Quanto tem de ${prod?.nome ?? "um produto"} no estoque?`,
    fonte: "estoque do produto",
  },
  {
    id: "caixa_status", grupo: "numeros", periodo: "nao_usa", produto: "nao_usa",
    exige: [["CAIXA"], ["ABRIR", "FECHAR", "RESUMO:0.7"]],
    aceita: [],
    rotulo: () => "O caixa está aberto?",
    fonte: "config caixa_aberto",
  },
  {
    id: "saldo_caixa", grupo: "numeros", periodo: "nao_usa", produto: "nao_usa",
    exige: [["CAIXA"], ["QUANTIA", "SALDO", "DINHEIRO", "TER:0.9", "RESUMO:0.7"]],
    aceita: ["DINHEIRO", "TER", "SALDO"],
    rotulo: () => "Quanto tem no caixa agora?",
    fonte: "saldo do caixa aberto",
  },
  {
    id: "fechamentos", grupo: "numeros", periodo: "usa", padrao: "o último", produto: "nao_usa",
    exige: [["FECHAMENTO", "DIFERENCA"]],
    aceita: ["CAIXA", "RESUMO", "ACABAR", "SOBRAR", "DINHEIRO", "FAZER"],
    rotulo: (per) => (per ? `Como foram os fechamentos de caixa ${per.rotulo}?` : "Como foi o último fechamento de caixa?"),
    fonte: "fechamentos",
  },
  {
    id: "cancelamentos", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "nao_usa",
    exige: [["CANCELAR"]],
    aceita: ["CONTAGEM", "QUANTIA", "VENDER", "PRODUTO_PALAVRA", "COMANDA", "TER"],
    rotulo: (per) => `Quantos cancelamentos teve ${p(per, "hoje")}?`,
    fonte: "relatório de cancelamentos",
  },
  {
    id: "descontos", grupo: "numeros", periodo: "usa", padrao: "hoje", produto: "nao_usa",
    exige: [["DESCONTO"]],
    aceita: ["QUANTIA", "DAR", "VENDER", "CONTAGEM"],
    rotulo: (per) => `Quanto dei de desconto ${p(per, "hoje")}?`,
    fonte: "descontos das vendas do período",
  },
  {
    id: "alertas_jarvas", grupo: "numeros", periodo: "nao_usa", produto: "nao_usa",
    exige: [["AVISO"]],
    aceita: ["TER", "JARVAS", "ABRIR", "PENDENTE", "CADASTRAR"],
    rotulo: () => "Quais avisos do Jarvas estão abertos?",
    fonte: "jarvas_insights novos e lidos",
  },
  {
    id: "comandas_abertas", grupo: "numeros", periodo: "nao_usa", produto: "nao_usa",
    exige: [["COMANDA"], ["ABRIR", "PENDENTE"]],
    aceita: ["CONTAGEM", "TER"],
    rotulo: () => "Quantas comandas estão abertas agora?",
    fonte: "comandas abertas",
  },
  // Como fazer (resposta = a linha do GUIA_DO_SISTEMA)
  { id: "como_abrir_caixa", grupo: "como", exige: [["COMO"], ["ABRIR"], ["CAIXA"]], aceita: ["DINHEIRO"], rotulo: () => "Como abro o caixa?", fonte: "GUIA_DO_SISTEMA, abrir o caixa" },
  { id: "como_fechar_caixa", grupo: "como", exige: [["COMO"], ["FECHAR", "FECHAMENTO"], ["CAIXA"]], aceita: [], rotulo: () => "Como fecho o caixa?", fonte: "GUIA_DO_SISTEMA, fechar o caixa" },
  { id: "como_sangria", grupo: "como", exige: [["COMO"], ["SANGRIA", "MOVER_DINHEIRO", "TROCO:0.9"]], aceita: ["CAIXA", "DINHEIRO", "SANGRIA", "MOVER_DINHEIRO", "TROCO"], rotulo: () => "Como tiro ou coloco dinheiro no caixa?", fonte: "GUIA_DO_SISTEMA, retirada e reforço" },
  { id: "como_vender", grupo: "como", exige: [["COMO"], ["COMANDA", "LANCAR:0.8", "VENDER:0.8"]], aceita: ["ABRIR", "CADASTRAR", "PEDIR", "PRODUTO_PALAVRA", "COMANDA", "LANCAR", "VENDER"], rotulo: () => "Como abro uma comanda e lanço o pedido?", fonte: "GUIA_DO_SISTEMA, vender" },
  { id: "como_cancelar_item", grupo: "como", exige: [["COMO"], ["CANCELAR"], ["PRODUTO_PALAVRA"]], aceita: ["COMANDA", "PEDIR", "LANCAR"], rotulo: () => "Como cancelo um item lançado?", fonte: "GUIA_DO_SISTEMA, cancelar item" },
  { id: "como_cancelar_comanda", grupo: "como", exige: [["COMO"], ["CANCELAR"], ["COMANDA"]], aceita: [], rotulo: () => "Como cancelo uma comanda?", fonte: "GUIA_DO_SISTEMA, cancelar comanda" },
  { id: "como_cancelar_venda", grupo: "como", exige: [["COMO"], ["CANCELAR"], ["VENDER", "PAGAR"]], aceita: ["PAGAR", "VENDER", "FECHAR"], rotulo: () => "Como cancelo uma venda já paga?", fonte: "GUIA_DO_SISTEMA, cancelar venda paga" },
  { id: "como_desconto", grupo: "como", exige: [["COMO"], ["DESCONTO"]], aceita: ["DAR", "CADASTRAR"], rotulo: () => "Como dou desconto?", fonte: "GUIA_DO_SISTEMA, desconto" },
  { id: "como_estoque", grupo: "como", exige: [["COMO"], ["ESTOQUE", "MINIMO"]], aceita: ["LANCAR", "ENTRAR", "CADASTRAR", "EDITAR", "PRODUTO_PALAVRA", "CONTAGEM", "COMPRAS"], rotulo: () => "Como registro entrada e contagem de estoque?", fonte: "GUIA_DO_SISTEMA, estoque e contagem" },
  { id: "como_produtos", grupo: "como", exige: [["COMO"], ["PRODUTO_PALAVRA", "PRECO", "CATEGORIA", "CARDAPIO"]], aceita: ["CADASTRAR", "EDITAR", "DESATIVAR", "EXCLUIR", "PRECO", "CATEGORIA", "CARDAPIO", "PRODUTO_PALAVRA", "CATEGORIA_PALAVRA", "TROCO"], rotulo: () => "Como cadastro ou mudo um produto?", fonte: "GUIA_DO_SISTEMA, produtos" },
  { id: "como_relatorios", grupo: "como", exige: [["COMO"], ["RELATORIO"]], aceita: ["VER", "VENDER", "CANCELAR", "FECHAMENTO"], rotulo: () => "Onde vejo os relatórios?", fonte: "GUIA_DO_SISTEMA, relatórios" },
  { id: "como_usuarios", grupo: "como", exige: [["COMO"], ["USUARIO", "PERMISSAO", "SENHA"]], aceita: ["CADASTRAR", "EDITAR", "EXCLUIR", "PERMISSAO", "SENHA", "USUARIO", "TROCO"], rotulo: () => "Como cadastro um funcionário e mudo as permissões?", fonte: "GUIA_DO_SISTEMA, usuários e permissões" },
  { id: "como_assinatura", grupo: "como", exige: [["COMO"], ["ASSINATURA"]], aceita: ["PAGAR", "VER", "EDITAR", "TROCO"], rotulo: () => "Como pago a mensalidade?", fonte: "GUIA_DO_SISTEMA, assinatura" },
  { id: "como_delivery", grupo: "como", exige: [["COMO"], ["DELIVERY"]], aceita: ["CADASTRAR", "EDITAR", "VER", "CARDAPIO"], rotulo: () => "Como funciona o delivery no sistema?", fonte: "GUIA_DO_SISTEMA, delivery" },
  { id: "como_gestao", grupo: "como", exige: [["COMO"], ["GESTAO"]], aceita: ["CADASTRAR", "EDITAR", "VER", "LANCAR"], rotulo: () => "Onde ficam ficha técnica, fornecedores e notas?", fonte: "GUIA_DO_SISTEMA, gestão" },
  // Conversa
  { id: "saudacao", grupo: "conversa", exige: [["SAUDACAO"]], aceita: ["JARVAS"], rotulo: () => "Oi", fonte: "frase fixa" },
  { id: "agradecimento", grupo: "conversa", exige: [["AGRADECIMENTO"]], aceita: ["JARVAS", "SAUDACAO"], rotulo: () => "Obrigado", fonte: "frase fixa" },
  { id: "o_que_voce_faz", grupo: "conversa", exige: [["JARVAS", "AJUDA"], ["AJUDA", "FAZER:0.9"]], aceita: ["JARVAS", "AJUDA"], rotulo: () => "O que você sabe fazer?", fonte: "frase fixa com a lista do catálogo" },
];
