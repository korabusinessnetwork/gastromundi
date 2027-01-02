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
// O preço é comparado em centavos como o banco arredonda o numeric(12,2), meio para
// longe do zero sobre o texto decimal (ajuste 4 da integração da rodada 300): o
// preço de três casas tentado (1.005) e o que o banco gravou (1.01) batem. A conta
// em ponto flutuante dava 100 e 101, e o produto gravado não era achado.
//
// Rodada 336 (TD093): o aparelho manda junto com o cadastro uma chave da tentativa
// (`chave_do_cadastro`, um uuid), e o banco a guarda na coluna de mesmo nome, com um
// índice único por estabelecimento (migration 20270514). Com ela, o banco diz qual
// cadastro é desta tentativa: o produto é achado na lista relida pela chave, e o igual
// cadastrado por outro aparelho no mesmo intervalo não é mais tomado pelo da
// tentativa. A mesma tentativa mandada de novo leva a mesma chave, e o banco recusa a
// segunda gravação (23505): uma tentativa nunca vira dois produtos. O app não pode
// escolher o id do produto (o gatilho id_pelo_banco da 20270320 o tira da sequência),
// por isso uma coluna própria, e não o id gerado pelo app.
//
// Sem a coluna no banco (o app novo antes da migration), o cadastro vai sem a chave
// (`criarProduto`, na camada de dados), a lista relida não a traz, e a procura recua
// para a de antes, pelo nome, a categoria e o preço. Também recua o cadastro que foi
// sem a chave (`pendente.chaveDoCadastro` nulo), mesmo com a lista já trazendo a
// coluna: a migration pode ter chegado depois da tentativa.
//
// Usado no produto novo dentro de um grupo de escolha (NovosProdutosInline) e na
// janela do produto do Delivery (ModalProduto).

import { centavosDoPreco } from "./arredondarPreco";
import { novoUuid } from "@/lib/uuid";

/** A coluna de products que guarda a chave da tentativa (migration 20270514). */
export const CHAVE_DO_CADASTRO = "chave_do_cadastro";

/**
 * A chave de uma tentativa de cadastro nova, um uuid v4. Com a reserva de
 * `crypto.getRandomValues` (ajuste da revisão de segurança da rodada 336, A-2): a
 * chave nasce no desenho da tela, e `crypto.randomUUID` não existe no PDV aberto pelo
 * IP da rede local, que não é contexto seguro.
 */
export function novaChaveDoCadastro() {
  return novoUuid();
}

const textoDoErro = (erro) => [erro?.message, erro?.details].filter((t) => typeof t === "string").join(" ");

/**
 * A recusa do banco à chave repetida: esta tentativa já tinha sido gravada (a
 * resposta se perdeu, e o banco terminou de gravar depois da releitura). Outra chave
 * repetida (o id, por exemplo) não conta.
 *
 * @param {object|null|undefined} erro
 */
export function cadastroJaGravado(erro) {
  return erro?.code === "23505" && textoDoErro(erro).includes(CHAVE_DO_CADASTRO);
}

/**
 * O banco ainda sem a coluna da chave: o PostgREST recusa a coluna que não conhece
 * (PGRST204), e o Postgres a que não existe (42703). Nada foi gravado.
 *
 * @param {object|null|undefined} erro
 */
export function colunaDaChaveFalta(erro) {
  return (erro?.code === "PGRST204" || erro?.code === "42703") && textoDoErro(erro).includes(CHAVE_DO_CADASTRO);
}

/** A lista relida traz a coluna da chave (o banco já tem a migration 20270514). */
function listaComAChave(produtos) {
  return (produtos ?? []).some((p) => p != null && Object.prototype.hasOwnProperty.call(p, CHAVE_DO_CADASTRO));
}

/**
 * Os ids da lista de produtos, como texto, para comparar com a lista relida.
 *
 * @param {Array<{ id: string|number }>|null|undefined} produtos
 * @returns {Set<string>}
 */
export function idsDosProdutos(produtos) {
  return new Set((produtos ?? []).map((p) => String(p?.id)));
}

/**
 * As chaves que a procura precisa ler direto no banco (ajuste da revisão da rodada 336,
 * ponto 3): a lista relida não pagina (o PostgREST corta em 1000 linhas), e numa loja
 * com mais produtos o da tentativa, o mais novo, fica de fora dela. Só quando a procura
 * é pela chave (a lista traz a coluna): a do candidato sem produto que a lista não tem,
 * e a do já achado cujo produto não está na lista. Pura.
 *
 * @param {Array<object>|null|undefined} produtos - a lista relida
 * @param {Array<{ chaveDoCadastro?: string|null, produto?: { id: string|number }|null }>} candidatos
 * @returns {string[]}
 */
export function chavesForaDaLista(produtos, candidatos) {
  if (!listaComAChave(produtos)) return [];
  const naLista = new Set(produtos.map((p) => p?.[CHAVE_DO_CADASTRO]).filter(Boolean));
  const ids = idsDosProdutos(produtos);
  const faltam = new Set();
  for (const c of candidatos ?? []) {
    const chave = c?.chaveDoCadastro;
    if (!chave) continue;
    if (c.produto ? !ids.has(String(c.produto.id)) : !naLista.has(chave)) faltam.add(chave);
  }
  return [...faltam];
}

/**
 * A lista relida com os produtos lidos pela chave que ela não tinha (ponto 3 do
 * ajuste da revisão da rodada 336). Pura.
 *
 * @param {Array<object>} produtos
 * @param {Array<object>|null|undefined} lidos
 * @returns {Array<object>}
 */
export function comOsLidosPelaChave(produtos, lidos) {
  const ids = idsDosProdutos(produtos);
  const novos = (lidos ?? []).filter((p) => p != null && !ids.has(String(p.id)));
  return novos.length > 0 ? [...produtos, ...novos] : produtos;
}

const comparavel = (texto) => String(texto ?? "").trim().toLocaleLowerCase("pt-BR");

/**
 * Para cada cadastro sem resposta, o produto que ele gravou. Com a chave da tentativa
 * (`pendente.chaveDoCadastro`) e a lista relida trazendo a coluna, é o produto com a
 * mesma chave, e só ele (rodada 336): o nome, a categoria, o preço e a lista de antes
 * não decidem nada. Sem uma das duas, a procura de antes: um que não
 * estava na lista antes da tentativa, com o mesmo nome e a mesma categoria, e sem
 * chave (o que tem chave não é de uma tentativa que foi sem ela). Cada
 * produto achado serve a um cadastro só (duas linhas com o mesmo nome não ficam
 * com o mesmo produto), e o que outro cadastro já tomou (`tomados`) não serve. Com
 * o preço tentado, o preço também tem de ser o mesmo, em centavos como o banco
 * arredonda. Cada cadastro pode trazer os ids de antes da sua tentativa
 * (`pendente.idsAntes`, ajuste 4 da integração da rodada 300), no lugar dos gerais.
 * Pura.
 *
 * @param {{
 *   idsAntes?: Set<string>,
 *   tomados?: Set<string>,
 *   produtos: Array<{ id: string|number, name?: string, category?: string, price?: number|string }>,
 *   pendentes: Array<{ nome: string, categoria?: string|null, preco?: number|string|null, idsAntes?: Set<string>, chaveDoCadastro?: string|null }>,
 * }} args - `categoria` e `preco` nulos ou ausentes não são conferidos
 * @returns {{ achados: Array<{ pendente: object, produto: object }>, semProduto: Array<object> }}
 */
export function conferirCadastrosSemResposta({ idsAntes, tomados, produtos, pendentes }) {
  const geral = idsAntes ?? new Set();
  const usados = new Set(tomados ?? []);
  const pelaChave = listaComAChave(produtos);
  const achados = [];
  const semProduto = [];
  for (const pendente of pendentes ?? []) {
    if (pelaChave && pendente?.chaveDoCadastro) {
      const produto = produtos.find((p) => p?.[CHAVE_DO_CADASTRO] === pendente.chaveDoCadastro && !usados.has(String(p.id)));
      if (produto) {
        usados.add(String(produto.id));
        achados.push({ pendente, produto });
      } else {
        semProduto.push(pendente);
      }
      continue;
    }
    const antes = pendente?.idsAntes ?? geral;
    const nome = comparavel(pendente?.nome);
    const categoria = pendente?.categoria == null ? null : comparavel(pendente.categoria);
    const preco = pendente?.preco == null ? null : centavosDoPreco(pendente.preco);
    // O produto que tem chave não foi gravado por esta tentativa, que foi sem a chave
    // (ajuste da revisão da rodada 336): a coluna dele estaria nula. Sem a coluna na
    // lista, a propriedade não existe, e nenhum é excluído.
    const produto = nome
      ? (produtos ?? []).find((p) => {
        const id = String(p?.id);
        return !antes.has(id)
          && !usados.has(id)
          && p?.[CHAVE_DO_CADASTRO] == null
          && comparavel(p?.name) === nome
          && (categoria === null || comparavel(p?.category) === categoria)
          && (preco === null || centavosDoPreco(p?.price) === preco);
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
