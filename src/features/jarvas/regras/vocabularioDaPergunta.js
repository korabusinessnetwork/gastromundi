// Vocabulário do dia a dia que o reconhecedor de perguntas do Jarvas usa
// (rodada 217, vindo do protótipo tools/prototipos/jarvas-economico). Só
// dados e consultas puras. Igual para todo estabelecimento (white-label):
// nenhum nome de produto ou marca aqui; produto vem do cadastro do tenant.
//
// CONCEITOS: cada palavra da pergunta vira um conceito ("faturei", "vendi",
// "entrou" viram VENDER; "gaveta" e "caixa" viram CAIXA). Cada pergunta do
// catálogo (catalogoPerguntas.js) EXIGE alguns conceitos e ACEITA outros.
//
// O que mudou do protótipo, pelas correções da seção "Reconhecimento" de
// specs/jarvas-economico.md:
//   (a) quem, sem, exceto, cada, "maior venda", "última hora", "por garçom",
//       "por pessoa" e receita no sentido de prato viram MUDA_SENTIDO, que
//       impede a resposta direta. No protótipo, sem, quem, cada e última
//       eram ignoradas.
//   (b) a correção de digitação nunca troca uma palavra que já existe em
//       português (PALAVRAS_COMUNS): "vencido" virava "vendido", "banco" virava
//       "lanço", "entre" virava "entra".
//   (c) política, história, conto, santos, presidente e governo saíram da
//       lista de outro assunto (têm uso no negócio).
// E, para as perguntas novas do catálogo: CONTA, VENCIDA e VENCER (contas),
// ZERADO (estoque zerado) e RECEBER separado de ENTRAR ("quanto recebi" pode
// ser conta a receber).

import { distanciaDeEdicao, errosAceitos } from "./textoDaPergunta";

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
  ["sem estoque", "ZERADO"],
  ["fim do dia", "LEVE"], ["final do dia", "LEVE"], ["fim da noite", "LEVE"],
  ["me conta", "LEVE"], ["conta uma", "LEVE"], ["conte uma", "LEVE"],
  ["bom dia", "SAUDACAO"], ["boa tarde", "SAUDACAO"], ["boa noite", "SAUDACAO"], ["tudo bem", "SAUDACAO"], ["e ai", "SAUDACAO"],
  ["muito obrigado", "AGRADECIMENTO"], ["muito obrigada", "AGRADECIMENTO"],
  ["por que", "PORQUE"],
  // Correção (a): frases que mudam o que foi perguntado.
  ["maior venda", "MUDA_SENTIDO"], ["maiores vendas", "MUDA_SENTIDO"], ["ultima hora", "MUDA_SENTIDO"],
  ["por garcom", "MUDA_SENTIDO"], ["por pessoa", "MUDA_SENTIDO"], ["por funcionario", "MUDA_SENTIDO"],
  ["por atendente", "MUDA_SENTIDO"], ["por operador", "MUDA_SENTIDO"], ["por mesa", "MUDA_SENTIDO"],
];

/** Palavra (texto normalizado, sem acento) para conceito. Prefixo termina com "*". */
export const VOCABULARIO = {
  VENDER: ["vend*", "fatur*", "arrecad*", "receita", "receitas", "rendeu"],
  ENTRAR: ["entrou", "entraram", "entrar", "entra", "entrada", "entradas"],
  RECEBER: ["receb*"],
  FAZER: ["fiz", "fez", "fizemos", "fizeram", "deu", "ganhei", "ganhamos", "ganhou", "ganho", "ganhar", "girou"],
  MOVIMENTO: ["movimento", "movimentado", "movimentacao", "fluxo", "cheio", "lotado", "bombou", "bombando"],
  SAIR: ["saiu", "sai", "saem", "sairam", "saindo", "sair", "saida", "saidas"],
  PEDIR: ["pedido", "pedidos", "pede", "pedem", "pediram", "pedir", "pedimos"],
  RESUMO: ["resumo", "balanco", "desempenho"],
  QUANTIA: ["quanto", "quanta", "valor", "valores", "total", "soma", "reais"],
  CONTAGEM: ["quantos", "quantas", "numero", "quantidade", "qtd", "unidades", "unidade"],
  TICKET: ["ticket", "tiquete", "tkm"],
  MEDIA: ["media", "medio", "medias", "medios"],
  CLIENTE: ["cliente", "clientes", "pessoas", "fregues", "freguesia", "atendi", "atendemos", "atendeu", "atendimento", "atendimentos", "atender"],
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
  ACABAR: ["acabando", "acabou", "acabar", "acaba", "acabaram", "acabado", "faltando", "falta", "faltou", "faltam", "faltar", "baixo", "baixos", "baixa", "abaixo"],
  ZERADO: ["zerado", "zerados", "zerada", "zeradas", "zerou", "esgot*"],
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
  SALDO: ["saldo", "fundo"],
  DINHEIRO: ["dinheiro", "grana"],
  FORMA_PAGTO: ["pix", "cartao", "cartoes", "credito", "debito", "maquininha", "voucher", "pagamento", "pagamentos"],
  PAGAR: ["pago", "paguei", "pagar", "pagamos", "pagou", "paga", "pagas"],
  CONTA: ["conta", "contas"],
  VENCIDA: ["vencida", "vencidas", "vencido", "vencidos", "venceu", "venceram", "atrasada", "atrasadas", "atrasado", "atrasados"],
  VENCER: ["vence", "vencem", "vencer", "vencendo", "vencimento", "vencimentos"],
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
  MOVER_DINHEIRO: ["tirar", "tiro", "tira", "retirar", "retiro", "retira", "retirada", "retiradas", "sacar", "colocar", "coloco", "coloca", "botar", "ponho"],
  LANCAR: ["lancar", "lanco", "lanca", "registrar", "registro", "registra", "anotar"],
  CADASTRAR: ["cadastrar", "cadastro", "cadastra", "criar", "crio", "cria", "adicionar", "adiciono", "adiciona", "incluir", "incluo", "novo", "nova", "novos"],
  EDITAR: ["mudar", "mudo", "muda", "alterar", "altero", "altera", "trocar", "editar", "edito", "edita", "corrigir", "ajustar"],
  DESATIVAR: ["desativar", "desativo", "desativa", "desabilitar", "desabilito", "desabilita", "esconder", "pausar", "ocultar"],
  EXCLUIR: ["apagar", "apago", "apaga", "excluir", "excluo", "exclui", "deletar", "remover", "removo"],
  PRECO: ["preco", "precos"],
  CATEGORIA: ["categoria", "categorias"],
  CARDAPIO: ["cardapio", "cardapios", "menu"],
  USUARIO: ["usuario", "usuarios", "funcionario", "funcionarios", "funcionaria", "garcom", "garcons", "garconete", "atendente", "atendentes", "cozinheiro", "gerente", "equipe", "login", "colaborador", "colaboradores", "operador"],
  PERMISSAO: ["permissao", "permissoes", "acesso", "acessos", "cargo", "cargos", "acessa"],
  SENHA: ["senha", "senhas"],
  RELATORIO: ["relatorio", "relatorios", "grafico", "graficos"],
  ASSINATURA: ["mensalidade", "assinatura", "plano", "boleto", "fatura"],
  DELIVERY: ["delivery", "entrega", "entregas", "entregador", "entregadores", "ifood", "motoboy"],
  GESTAO: ["fornecedor", "fornecedores", "imposto", "impostos", "financeiro", "nfce", "nfe"],
  LUCRO: ["lucro", "lucros", "lucrei", "lucrou", "lucramos", "margem", "margens", "rentabilidade", "prejuizo"],
  GASTAR: ["gasta", "gastam", "gastou", "gasto", "gastos", "gastei", "gastamos", "despesa", "despesas", "custo", "custos", "custa", "custou"],
  PRECISAR: ["preciso", "precisa", "precisamos", "devo"],
  JARVAS: ["voce", "jarvas", "assistente", "robo"],
  AJUDA: ["ajuda", "ajudar", "socorro", "funciona", "perguntar", "sabe", "consegue", "pode"],
  SAUDACAO: ["oi", "ola", "opa", "salve", "hello", "hey", "eae"],
  AGRADECIMENTO: ["obrigado", "obrigada", "valeu", "agradeco", "grato", "grata", "ajudou", "show", "perfeito", "otimo", "massa", "beleza", "legal"],
  NAO: ["nao", "ninguem", "nunca", "nenhum", "nenhuma"],
  // Correção (a): palavras que mudam o que foi perguntado. "Quem abriu o
  // caixa" não é "o caixa está aberto"; "sem os cancelamentos" não é "os
  // cancelamentos".
  MUDA_SENTIDO: ["quem", "sem", "exceto", "cada", "tirando"],
  FORA: [
    "poema", "poesia", "piada", "piadas", "cancao", "redacao",
    "futebol", "campeonato", "flamengo", "corinthians", "palmeiras", "vasco", "gremio", "cruzeiro", "botafogo", "fluminense",
    "jogo", "jogos", "gol", "gols",
    "eleicao", "votar", "voto", "deus", "religiao", "igreja",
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
 * MUDA_SENTIDO é leve para a nota (a sugestão continua útil) e, mesmo assim,
 * impede a resposta direta (reconhecerPergunta.js).
 */
export const CONCEITOS_LEVES = new Set(["QUANTIA", "TER", "FAZER", "NAO", "VER", "PRECISAR", "SAUDACAO", "AGRADECIMENTO", "JARVAS", "DAR", "AJUDA", "LEVE", "MUDA_SENTIDO"]);

/** Conceitos de conversa: sozinhos, a pergunta não é do negócio nem de outro assunto. */
export const CONCEITOS_CONVERSA = new Set(["SAUDACAO", "AGRADECIMENTO", "JARVAS", "AJUDA"]);

/** Palavras que não dizem nada sozinhas. */
export const NEUTRAS = new Set(`
o a os as um uma uns umas de da do das dos em no na nos nas num numa por pelo pela pelos pelas para com e ou
que qual quais quando cade me mim meu minha meus minhas nosso nossa nossos nossas eu gente ja ainda
esta estao estou estamos foi foram ser sao era eram fui sera ate sobre isso isto esse essa esses essas este
aqui la ai entao so apenas tudo todos todas toda todo alguma algum alguns algumas coisa coisas favor poderia
queria quero gostaria saber mostrar mostra mostre fala diz dizer informa informe muito muita bem seu sua tipo
assim hein ne ultimo ultima ultimos ultimas agora al ao aos tambem mesmo voces sim vai ir faz fazer faco consigo
casa divisao detalhado detalhe separado geral aproximadamente certinho exato
escreve escreva escrever inventa invente crie
`.split(/\s+/).filter(Boolean));

/**
 * Correção (b): palavras que já existem em português e ficam perto de uma
 * palavra do vocabulário. A correção de digitação nunca as troca. A lista é
 * curta e cresce com o teste das frases do dono, do gerente e do caixa
 * (pendência T, item 5).
 */
export const PALAVRAS_COMUNS = new Set(`
banco bancos carro carros entre emito emite emitir emiti emissao vento ventos lado lados forma formas
fonte ponto pontos cento centos tanto tantos santo santa sabado domingo feriado natal gorjeta gorjetas
taxa taxas servico servicos filial filiais outra outro outras outros lojas loja ontem amanha manha tarde
noite cedo hoje pronto prontos cozinha cozinhas balcao fiado fiados meta metas chefe chefes pessoal
salario salarios aluguel energia agua luz internet escala escalas folga folgas turma turmas
parte partes porta portas conto contos sinal sinais nota notas
politica historia historico governo presidente santos
`.split(/\s+/).filter(Boolean));

/** Índice palavra para conceito e lista de prefixos. */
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

/** O conceito de uma palavra normalizada, ou null. */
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
 * digitação. As de outro assunto e as que mudam o sentido ficam de fora:
 * "conta" corrigida para "conto" viraria recusa de uma pergunta do negócio.
 */
const PALAVRAS_CONHECIDAS = [
  ...[...PALAVRA_PARA_CONCEITO.entries()].filter(([, c]) => c !== "FORA" && c !== "MUDA_SENTIDO").map(([p]) => p),
  ...FORMAS_DE_PREFIXO,
].filter((p) => p.length >= 4);

/**
 * O conceito da palavra conhecida mais perto de uma palavra com erro de
 * digitação, ou null. Nunca corrige palavra curta, palavra que já existe em
 * português (correção b) nem quando duas palavras de conceitos diferentes
 * empatam.
 */
export function corrigirPalavra(palavra) {
  if (typeof palavra !== "string" || palavra.length < 5 || PALAVRAS_COMUNS.has(palavra)) return null;
  let melhor = null;
  let empate = false;
  for (const conhecida of PALAVRAS_CONHECIDAS) {
    const teto = Math.min(errosAceitos(palavra), errosAceitos(conhecida));
    if (!teto) continue;
    const d = distanciaDeEdicao(palavra, conhecida, teto);
    if (d > teto) continue;
    const conceito = conceitoDaPalavra(conhecida);
    if (!melhor || d < melhor.d) { melhor = { d, conceito }; empate = false; }
    else if (d === melhor.d && conceito !== melhor.conceito) empate = true;
  }
  return melhor && !empate ? melhor.conceito : null;
}
