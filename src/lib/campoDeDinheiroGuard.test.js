import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative, sep } from "path";

/**
 * Guarda do campo de dinheiro (rodada 330, TD096).
 *
 * O campo de número do navegador (`type="number"`), com a interface do navegador
 * em inglês, descarta a vírgula sem aviso: "8,50" vira 850 e "1,005" vira 1005,
 * com o gravar ligado. Dinheiro (preço, taxa, valor, troco, desconto em reais,
 * custo) e percentual com casas usam o campo único, `CampoDinheiro`
 * (src/components/shared), que é texto e lê vírgula e ponto.
 *
 * Esta guarda reprova todo `type="number"` novo. Os que ficam são os que NÃO são
 * dinheiro, cada um nomeado abaixo pelo arquivo e pelo `value` do campo, com o
 * motivo. Campo novo de dinheiro usa o `CampoDinheiro`; campo novo que não é
 * dinheiro entra nesta lista, com o motivo.
 *
 * Uma entrada por campo: a guarda conta quantas vezes cada arquivo e `value`
 * aparecem, e o campo a mais com o mesmo `value` de uma entrada é reprovado
 * (ajuste 3 da revisão da rodada 330). Dois campos que não são dinheiro com o
 * mesmo `value` no mesmo arquivo pedem duas entradas.
 *
 * Os campos de quantidade com casas (quilo, litro, fator) sofrem da mesma vírgula
 * descartada; não são dinheiro e ficaram fora desta rodada (spec
 * specs/campo-de-dinheiro-com-virgula.md, resíduos).
 */
const NAO_DINHEIRO = [
  ["features/admin/desktop/ComprasTab.jsx", "it.qtd", "quantidade comprada"],
  ["features/admin/desktop/FichasTecnicasTab.jsx", "form.rendimento", "rendimento da ficha, em porções"],
  ["features/admin/desktop/FichasTecnicasTab.jsx", "ing.qtd", "quantidade do ingrediente"],
  ["features/cardapio/desktop/SubprodutosView.jsx", "form.quantidade", "quantidade em estoque"],
  ["features/cardapio/desktop/SubprodutosView.jsx", "form.minimo", "estoque mínimo"],
  ["features/cardapio/desktop/produtos/ModalCadastroProduto.jsx", "c.fator", "fator de conversão da unidade de compra"],
  ["features/cardapio/desktop/produtos/ModalCadastroProduto.jsx", "form.fator_consumo", "fator de conversão da unidade de consumo"],
  ["features/configuracoes/desktop/GeralTab.jsx", "dias", "dias do histórico"],
  ["features/delivery/desktop/AbaEntrega.jsx", "config.tempo_preparo_min ?? 30", "minutos de preparo"],
  ["features/delivery/desktop/AbaEntrega.jsx", "faixaKmAte", "distância da faixa, em km"],
  ["features/delivery/desktop/GrupoEditor.jsx", "max", "máximo de opções do grupo"],
  ["features/estoque/desktop/EstoqueView.jsx", "rascunhoMinimo[p.id] ?? String(minimo)", "estoque mínimo"],
  ["features/estoque/desktop/EstoqueView.jsx", "rawInput", "quantidade que entra no estoque"],
  ["features/estoque/desktop/EstoqueView.jsx", "rascunhoSaldo[p.id] ?? String(qty)", "saldo do estoque"],
  ["features/estoque/desktop/notasFiscais/NotaManual.jsx", "it.quantidade", "quantidade do item da nota"],
  ["features/estoque/desktop/notasFiscais/VinculaRow.jsx", "item.fator", "fator de conversão da nota"],
  ["features/impressao/desktop/BlocoComanda.jsx", "bloco.tamanho ?? TAMANHO_PADRAO_PX", "tamanho da letra, em px"],
  ["features/mesas/desktop/ModalMesa.jsx", "form.capacidade", "lugares da mesa"],
  ["features/pdv/desktop/CartPanel.jsx", "qtyInputStr", "quantidade a cancelar, inteira"],
  ["features/pdv/desktop/checkout/PopupRemocao.jsx", "remocao.qtySel", "quantidade a remover, inteira"],
  ["pages/mobile/modulos/configuracoes/SecaoGeral.jsx", "dias", "dias do histórico"],
  ["pages/mobile/modulos/configuracoes/SecaoMesas.jsx", "form.capacidade", "lugares da mesa nova"],
  ["pages/mobile/modulos/configuracoes/SecaoMesas.jsx", "editCapacidade", "lugares da mesa"],
  ["pages/mobile/modulos/estoque/EstoqueModulo.jsx", "quantidadeContada", "quantidade contada"],
];

const RAIZ = join(__dirname, "..");
const IGNORAR = [/\.test\.(jsx|js)$/, /[/\\]test[/\\]/];

function arquivos(dir, saida = []) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) arquivos(caminho, saida);
    else if (/\.(jsx|js)$/.test(nome) && !IGNORAR.some((r) => r.test(caminho))) saida.push(caminho);
  }
  return saida;
}

// O fim da expressão entre chaves que começa em `inicio` (logo depois do "{").
function fimDaExpressao(texto, inicio) {
  let fundo = 1;
  for (let i = inicio; i < texto.length; i++) {
    if (texto[i] === "{") fundo++;
    else if (texto[i] === "}" && --fundo === 0) return i;
  }
  return -1;
}

// A tag JSX que contém a posição: do "<" do nome até o ">" que fecha, fora das chaves.
function tagEm(texto, posicao) {
  const inicio = texto.lastIndexOf("<", posicao);
  let fundo = 0;
  for (let i = inicio; i < texto.length; i++) {
    if (texto[i] === "{") fundo++;
    else if (texto[i] === "}") fundo--;
    else if (texto[i] === ">" && fundo === 0) return texto.slice(inicio, i + 1);
  }
  return "";
}

function valorDaTag(tag) {
  const m = /\bvalue=\{/.exec(tag);
  if (!m) return "(sem value)";
  const inicio = m.index + m[0].length;
  return tag.slice(inicio, fimDaExpressao(tag, inicio)).replace(/\s+/g, " ").trim();
}

// Todo `type="number"` fora de comentário de um arquivo, com o value do campo.
function camposDoTexto(texto, arquivo) {
  const achados = [];
  const padrao = /type=(?:"number"|'number'|\{\s*["'`]number["'`]\s*\})/g;
  let m;
  while ((m = padrao.exec(texto))) {
    const linha = texto.slice(texto.lastIndexOf("\n", m.index) + 1, m.index).trim();
    if (linha.startsWith("//") || linha.startsWith("*") || linha.startsWith("/*")) continue;
    achados.push([arquivo, valorDaTag(tagEm(texto, m.index))]);
  }
  return achados;
}

// Todo `type="number"` de src/, com o arquivo e o value do campo.
function camposDeNumero() {
  return arquivos(RAIZ).flatMap((caminho) =>
    camposDoTexto(readFileSync(caminho, "utf8"), relative(RAIZ, caminho).split(sep).join("/")));
}

const chave = ([arquivo, valor]) => `${arquivo} value={${valor}}`;

// Quantas vezes cada chave aparece.
function contagem(chaves) {
  const vezes = new Map();
  for (const c of chaves) vezes.set(c, (vezes.get(c) ?? 0) + 1);
  return vezes;
}

// O que `de` tem a mais que `em`, contando as repetições: cada entrada da lista
// vale por um campo, e não por todos os campos do arquivo com o mesmo value.
function sobra(de, em) {
  const disponiveis = contagem(em);
  const resto = [];
  for (const c of de) {
    const n = disponiveis.get(c) ?? 0;
    if (n > 0) disponiveis.set(c, n - 1);
    else resto.push(c);
  }
  return resto;
}

// Os achados que a lista não cobre (o campo novo, e o campo a mais com o mesmo
// value de uma entrada).
const camposSemNome = (achados, lista) => sobra(achados.map(chave), lista.map(chave));

// As entradas da lista sem campo (o campo que saiu, ou um dos repetidos).
const camposQueSumiram = (achados, lista) => sobra(lista.map(chave), achados.map(chave));

describe("campo de dinheiro não é o campo de número do navegador (rodada 330, TD096)", () => {
  const achados = camposDeNumero();

  it("todo type=\"number\" que sobrou é de um campo que não é dinheiro, nomeado na lista", () => {
    expect(camposSemNome(achados, NAO_DINHEIRO), "Dinheiro e percentual com casas usam o CampoDinheiro (src/components/shared). Se o campo não é dinheiro, ponha-o na lista NAO_DINHEIRO com o motivo, uma entrada por campo").toEqual([]);
  });

  it("a lista não guarda campo que já não existe (para não virar passe livre)", () => {
    expect(camposQueSumiram(achados, NAO_DINHEIRO)).toEqual([]);
  });

  // Ajuste 3 da revisão da rodada 330 (B-1): a lista era um conjunto de chaves
  // (arquivo e value), e nada contava quantos campos cada uma cobria. Um
  // type="number" novo, de dinheiro, com o mesmo value de um campo da lista no
  // mesmo arquivo (o "valor" genérico, por exemplo), passava calado.
  it("cada entrada da lista vale por um campo: um type=\"number\" a mais com o mesmo value é reprovado", () => {
    const arquivo = "features/exemplo/desktop/Tela.jsx";
    const lista = [[arquivo, "valor", "quantidade contada"]];
    const umCampo = `<input type="number" value={valor} onChange={(e) => onValor(e.target.value)} />`;
    const doisCampos = `${umCampo}\n<input type="number" value={valor} onChange={(e) => setPreco(e.target.value)} />`;
    expect(camposSemNome(camposDoTexto(umCampo, arquivo), lista)).toEqual([]);
    expect(camposSemNome(camposDoTexto(doisCampos, arquivo), lista)).toEqual([`${arquivo} value={valor}`]);
    // E a sonda na lista de verdade: um campo a mais com o value de uma entrada dela.
    const [primeiro] = NAO_DINHEIRO;
    expect(camposSemNome([...achados, [primeiro[0], primeiro[1]]], NAO_DINHEIRO)).toEqual([chave(primeiro)]);
  });

  it("duas entradas com o mesmo value pedem dois campos: sobrando só um, a lista é reprovada", () => {
    const arquivo = "features/exemplo/desktop/Tela.jsx";
    const lista = [[arquivo, "dias", "dias do histórico"], [arquivo, "dias", "dias da validade"]];
    const umCampo = `<input type="number" value={dias} />`;
    expect(camposQueSumiram(camposDoTexto(`${umCampo}\n${umCampo}`, arquivo), lista)).toEqual([]);
    expect(camposQueSumiram(camposDoTexto(umCampo, arquivo), lista)).toEqual([`${arquivo} value={dias}`]);
  });

  it("a guarda acha o campo: um type=\"number\" de preço numa tela de mentira seria reprovado", () => {
    const tela = `<input\n  type="number"\n  value={form.preco}\n  onChange={(e) => setF("preco", e.target.value)}\n/>`;
    expect(valorDaTag(tagEm(tela, tela.indexOf("type=")))).toBe("form.preco");
  });
});
