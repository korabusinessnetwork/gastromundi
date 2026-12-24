// A chave da baixa de estoque de uma venda (rodada 295, migration 20270412).
//
// Cada baixa leva uma chave (op_id) que o banco guarda em
// estoque_baixas_aplicadas para não descontar duas vezes no reenvio da fila.
// Até a rodada 295 a chave da baixa da venda do balcão e do celular era
// aleatória, e nada ligava a baixa à venda: no cancelamento, o app devolvia a
// quantidade vendida sem saber quanto a baixa de fato tirou do saldo, e a
// venda feita com saldo zero devolvia uma unidade que nunca tinha saído.
//
// Agora a chave é fixa por venda e produto, o md5 de
// "venda:<id da venda>:produto:<id do produto>" no formato de uuid, como o
// delivery já fazia no banco ("delivery:..." desde a 20270306). O banco refaz a
// mesma conta (md5(...)::uuid) para achar as baixas da venda que está sendo
// cancelada e devolver só o que cada uma tirou. A fila sem internet guarda a
// chave junto com a baixa e reenvia a mesma.

// Deslocamentos e constantes do md5 (RFC 1321).
const DESLOCAMENTOS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const CONSTANTES = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

const hexLittleEndian = (n) => [0, 8, 16, 24].map((s) => ((n >>> s) & 0xff).toString(16).padStart(2, "0")).join("");

/**
 * md5 do texto lido em UTF-8, em hexadecimal minúsculo, como o `md5()` do
 * Postgres. Não é para segurança: é só a mesma conta dos dois lados.
 *
 * @param {string} texto
 * @returns {string}
 */
export function md5Hex(texto) {
  const bytes = new TextEncoder().encode(String(texto));
  const tamanho = bytes.length;
  const blocos = ((tamanho + 8) >>> 6) + 1;
  const palavras = new Uint32Array(blocos * 16);
  for (let i = 0; i < tamanho; i += 1) palavras[i >> 2] |= bytes[i] << ((i % 4) * 8);
  palavras[tamanho >> 2] |= 0x80 << ((tamanho % 4) * 8);
  const bits = tamanho * 8;
  palavras[blocos * 16 - 2] = bits >>> 0;
  palavras[blocos * 16 - 1] = Math.floor(bits / 2 ** 32);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let bloco = 0; bloco < blocos; bloco += 1) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i += 1) {
      let f;
      let g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const soma = (a + f + CONSTANTES[i] + palavras[bloco * 16 + g]) >>> 0;
      const proximoD = c;
      a = d;
      d = proximoD;
      c = b;
      b = (b + ((soma << DESLOCAMENTOS[i]) | (soma >>> (32 - DESLOCAMENTOS[i])))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map(hexLittleEndian).join("");
}

const PRODUTO_INTEIRO = /^[0-9]{1,18}$/;

/**
 * A chave da baixa de um produto numa venda: md5("venda:<venda>:produto:<produto>")
 * no formato de uuid, a mesma que `md5(...)::uuid` dá no banco. Sem venda, ou
 * com produto que não é um id inteiro, `null`: quem chama usa uma chave nova,
 * como antes, e a baixa fica sem ligação com a venda.
 *
 * @param {string|null|undefined} vendaId
 * @param {string|number|null|undefined} produtoId
 * @returns {string|null}
 */
export function chaveDaBaixaDaVenda(vendaId, produtoId) {
  if (typeof vendaId !== "string" || vendaId === "") return null;
  if (produtoId === null || produtoId === undefined) return null;
  const produto = String(produtoId);
  if (!PRODUTO_INTEIRO.test(produto)) return null;
  const hex = md5Hex(`venda:${vendaId}:produto:${produto}`);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
