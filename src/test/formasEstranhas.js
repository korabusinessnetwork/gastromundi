// Textos que o banco aceita como forma de pagamento e que o app nunca manda
// (TD073, rodada 291). `nome` é o que a tela mostra. Os invisíveis e o emoji vão
// escapados: literais, ninguém os veria no código.
const COMPRIDO = "x".repeat(200_000);

export const FORMAS_ESTRANHAS = [
  { caso: "constructor", id: "constructor", nome: "constructor" },
  { caso: "__proto__", id: "__proto__", nome: "__proto__" },
  { caso: "toString", id: "toString", nome: "toString" },
  { caso: "hasOwnProperty", id: "hasOwnProperty", nome: "hasOwnProperty" },
  { caso: "texto vazio", id: "", nome: "Forma sem nome" },
  { caso: "só espaços", id: "   ", nome: "Forma sem nome" },
  { caso: "só caractere invisível", id: "\u200B\u2060\u3164", nome: "Forma sem nome" },
  { caso: "texto muito longo", id: COMPRIDO, nome: `${"x".repeat(39)}…` },
  { caso: "número", id: "123", nome: "123" },
  { caso: "emoji", id: "\u{1F355}", nome: "\u{1F355}" },
  { caso: "maiúscula de uma forma verdadeira", id: "Dinheiro", nome: "Dinheiro (forma não cadastrada)" },
  { caso: "espaço no fim de uma forma verdadeira", id: "dinheiro ", nome: "dinheiro (forma não cadastrada)" },
  { caso: "caractere invisível numa forma verdadeira", id: "dinheiro\u200B", nome: "dinheiro (forma não cadastrada)" },
];

/** Uma venda de agora com R$ 50,00 em dinheiro e R$ 20,00 na forma estranha. */
export const vendaComForma = (metodo, extra = {}) => ({
  id: "v-estranha",
  comanda: "7",
  cashier: "Carla",
  at: new Date().toISOString(),
  total: 70,
  items: [{ uid: "i1", name: "Pizza", price: 70, qty: 1 }],
  pagamentos: [{ metodo: "dinheiro", valor: 50 }, { metodo, valor: 20 }],
  ...extra,
});
