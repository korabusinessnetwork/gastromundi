// O produto novo cujo cadastro ficou sem resposta do banco (ajuste 3 da
// integração das rodadas 298, 299 e 300). O banco gera o id, e a resposta que se
// perdeu pode ter levado junto um cadastro que foi gravado: cadastrar de novo
// repetiria o produto. Quem cadastra guarda os ids da lista antes da tentativa;
// depois da falha, relê a lista e procura aqui um produto que não estava nela,
// com o mesmo nome e a mesma categoria. Achando, é o produto gravado sem
// resposta, e a tela segue com ele, sem um segundo cadastro. Um produto de mesmo
// nome que já existia antes da tentativa não conta.
//
// "Antes" é a lista que este aparelho tinha na hora da tentativa, e não o banco:
// os produtos não chegam em tempo real (CatalogoProvider), e um produto de mesmo
// nome cadastrado por outro aparelho depois da carga não está nela. Por isso o
// preço tentado também é conferido (segundo ajuste da revisão da rodada 300): o
// produto do outro aparelho só seria tomado pelo da tentativa com o mesmo nome, a
// mesma categoria e o mesmo preço.
//
// Usado no produto novo dentro de um grupo de escolha (NovosProdutosInline) e na
// janela do produto do Delivery (ModalProduto).

/**
 * Os ids da lista de produtos, como texto, para comparar com a lista relida.
 *
 * @param {Array<{ id: string|number }>|null|undefined} produtos
 * @returns {Set<string>}
 */
export function idsDosProdutos(produtos) {
  return new Set((produtos ?? []).map((p) => String(p?.id)));
}

const comparavel = (texto) => String(texto ?? "").trim().toLocaleLowerCase("pt-BR");
// O preço em centavos: o banco pode devolver "32.50", e a tela mandou 32.5.
const centavos = (valor) => Math.round(Number(valor) * 100);

/**
 * Para cada cadastro sem resposta, o produto que ele pode ter gravado: um que não
 * estava na lista antes da tentativa, com o mesmo nome e a mesma categoria. Cada
 * produto achado serve a um cadastro só (duas linhas com o mesmo nome não ficam
 * com o mesmo produto). Com o preço tentado, o preço também tem de ser o mesmo.
 * Pura.
 *
 * @param {{
 *   idsAntes: Set<string>,
 *   produtos: Array<{ id: string|number, name?: string, category?: string, price?: number|string }>,
 *   pendentes: Array<{ nome: string, categoria?: string|null, preco?: number|null }>,
 * }} args - `categoria` e `preco` nulos ou ausentes não são conferidos
 * @returns {{ achados: Array<{ pendente: object, produto: object }>, semProduto: Array<object> }}
 */
export function conferirCadastrosSemResposta({ idsAntes, produtos, pendentes }) {
  const antes = idsAntes ?? new Set();
  const usados = new Set();
  const achados = [];
  const semProduto = [];
  for (const pendente of pendentes ?? []) {
    const nome = comparavel(pendente?.nome);
    const categoria = pendente?.categoria == null ? null : comparavel(pendente.categoria);
    const preco = pendente?.preco == null ? null : centavos(pendente.preco);
    const produto = nome
      ? (produtos ?? []).find((p) => {
        const id = String(p?.id);
        return !antes.has(id)
          && !usados.has(id)
          && comparavel(p?.name) === nome
          && (categoria === null || comparavel(p?.category) === categoria)
          && (preco === null || centavos(p?.price) === preco);
      })
      : undefined;
    if (produto) {
      usados.add(String(produto.id));
      achados.push({ pendente, produto });
    } else {
      semProduto.push(pendente);
    }
  }
  return { achados, semProduto };
}
