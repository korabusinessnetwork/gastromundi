// Rótulos amigáveis dos métodos nativos. Métodos personalizados do
// estabelecimento (custom_*) não entram aqui — são derivados do próprio id.
const ROTULOS_METODO_BASE = {
  dinheiro: "Dinheiro",
  credito: "Crédito",
  debito: "Débito",
  // Venda de delivery entregue antes da 20270205 gravava 'cartao', sem dizer
  // se era crédito ou débito.
  cartao: "Cartão",
  pix: "Pix",
  fiado: "Fiado",
  voucher: "Voucher",
  vale: "Vale",
};

// O maior nome que o cadastro de formas aceita, nas duas telas de Meios de
// Pagamento: nome de verdade nunca é cortado.
const TAMANHO_DO_NOME = 40;

/**
 * O que um mapa por forma de pagamento guarda para uma forma (nome, ícone,
 * valor), ou undefined. O id é texto que o banco aceita sem conferir (TD073):
 * num objeto comum, mapa["constructor"] é uma função, e não "não tem".
 *
 * @template T
 * @param {Record<string, T>|null|undefined} mapa
 * @param {string|null|undefined} metodo
 * @returns {T|undefined}
 */
export function daForma(mapa, metodo) {
  return mapa && metodo != null && Object.hasOwn(mapa, metodo) ? mapa[metodo] : undefined;
}

// O texto do banco pronto para virar nome na tela: numa linha só, sem caractere
// que não aparece, e cortado antes de limpar, porque pode ter centenas de milhares
// de letras.
function nomeLegivel(texto) {
  const limpo = texto.slice(0, 500)
    .replace(/\s+/g, " ")
    .replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800]/gu, "")
    .replace(/ {2,}/g, " ")
    .trim();
  const letras = Array.from(limpo);
  if (letras.length <= TAMANHO_DO_NOME) return limpo;
  return `${letras.slice(0, TAMANHO_DO_NOME - 1).join("").trimEnd()}…`;
}

const semAcentoNemCaixa = (texto) => String(texto).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Rótulo humano de um método de pagamento, para telas e relatórios
 * (Princípio nº1: nada de código interno na tela). Ordem de resolução:
 *   1. rótulo configurado pelo estabelecimento (mapa `rotulos`, ex.: do PDV);
 *   2. método nativo conhecido (Dinheiro, Crédito, Pix…);
 *   3. método PERSONALIZADO (`custom_<nome>_<timestamp>`, criado em
 *      ConfiguracoesView): deriva o nome do próprio id — tira o prefixo e o
 *      timestamp final, troca "_" por espaço e capitaliza ("custom_crédito_
 *      cielo_1783529650712" → "Crédito Cielo");
 *   4. forma que ninguém cadastrou (TD073): o próprio texto, legível e cortado,
 *      ou "Forma sem nome". Se ele se lê como o nome de uma forma que existe
 *      ("Dinheiro", "dinheiro "), diz que não é ela: as duas somam em linhas
 *      separadas, e sem isso a tela mostraria duas linhas iguais.
 * Venda que não diz a forma (null) fica com o marcador "—".
 *
 * @param {string|null|undefined} metodo
 * @param {Record<string,string>} [rotulos] rótulos por id (ex.: customLabels do PDV)
 * @returns {string}
 */
export function rotuloMetodo(metodo, rotulos = {}) {
  if (metodo == null) return "—";
  const id = String(metodo);
  const cadastrado = daForma(rotulos, id) || daForma(ROTULOS_METODO_BASE, id);
  if (cadastrado) return cadastrado;
  if (id.startsWith("custom_")) {
    const nome = nomeLegivel(id.slice("custom_".length, 500).replace(/_\d+$/, "").replace(/_/g, " "));
    if (nome) {
      return nome
        .split(" ")
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(" ");
    }
  }
  const nome = nomeLegivel(id);
  if (!nome) return "Forma sem nome";
  const parecida = [...Object.values(ROTULOS_METODO_BASE), ...Object.values(rotulos ?? {})]
    .some((rotulo) => semAcentoNemCaixa(rotulo) === semAcentoNemCaixa(nome));
  return parecida ? `${nome} (forma não cadastrada)` : nome;
}

export function normalizarPagamentos(sale) {
  if (Array.isArray(sale?.pagamentos)) return sale.pagamentos;
  return [{
    metodo:   sale?.metodo,
    valor:    sale?.total,
    recebido: sale?.recebido,
    troco:    sale?.troco,
  }];
}

// Valor em texto ("10.50") soma como número em vez de emendar texto, e o que não
// é número conta zero: o banco aceitava "NaN" até a 20270411, e o que entrou fica.
const numero = (valor) => {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Quanto a venda recebeu em cada forma de pagamento, com cada texto que veio do
 * banco numa chave só dele: "dinheiro " não soma com "dinheiro".
 *
 * O resultado é um objeto sem protótipo (TD073). Num objeto comum, a forma
 * "constructor" somaria na função que todo objeto do JavaScript já tem, e a
 * "__proto__" sumiria com o valor. `.dinheiro` e Object.entries funcionam igual.
 *
 * @param {object} sale
 * @returns {Record<string, number>}
 */
export function totalPorMetodo(sale) {
  return normalizarPagamentos(sale).reduce((acc, p) => {
    if (p?.metodo != null) acc[p.metodo] = (acc[p.metodo] ?? 0) + numero(p.valor);
    return acc;
  }, Object.create(null));
}

/**
 * O mesmo, somado em várias vendas.
 *
 * @param {object[]|null|undefined} vendas
 * @returns {Record<string, number>}
 */
export function somarPorMetodo(vendas) {
  const soma = Object.create(null);
  for (const venda of vendas ?? []) {
    for (const [metodo, valor] of Object.entries(totalPorMetodo(venda))) soma[metodo] = (soma[metodo] ?? 0) + valor;
  }
  return soma;
}

export function totalTroco(sale) {
  return normalizarPagamentos(sale).reduce((acc, p) => acc + numero(p?.troco), 0);
}
