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
  ["pages/mobile/modulos/estoque/EstoqueModulo.jsx", "valor", "quantidade contada"],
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

// Todo `type="number"` fora de comentário, com o arquivo e o value do campo.
function camposDeNumero() {
  const achados = [];
  for (const caminho of arquivos(RAIZ)) {
    const texto = readFileSync(caminho, "utf8");
    const arquivo = relative(RAIZ, caminho).split(sep).join("/");
    const padrao = /type=(?:"number"|'number'|\{\s*["'`]number["'`]\s*\})/g;
    let m;
    while ((m = padrao.exec(texto))) {
      const linha = texto.slice(texto.lastIndexOf("\n", m.index) + 1, m.index).trim();
      if (linha.startsWith("//") || linha.startsWith("*") || linha.startsWith("/*")) continue;
      achados.push([arquivo, valorDaTag(tagEm(texto, m.index))]);
    }
  }
  return achados;
}

describe("campo de dinheiro não é o campo de número do navegador (rodada 330, TD096)", () => {
  const achados = camposDeNumero();
  const chave = ([arquivo, valor]) => `${arquivo} value={${valor}}`;
  const permitidos = new Set(NAO_DINHEIRO.map(chave));

  it("todo type=\"number\" que sobrou é de um campo que não é dinheiro, nomeado na lista", () => {
    const novos = achados.map(chave).filter((c) => !permitidos.has(c));
    expect(novos, "Dinheiro e percentual com casas usam o CampoDinheiro (src/components/shared). Se o campo não é dinheiro, ponha-o na lista NAO_DINHEIRO com o motivo").toEqual([]);
  });

  it("a lista não guarda campo que já não existe (para não virar passe livre)", () => {
    const presentes = new Set(achados.map(chave));
    expect(NAO_DINHEIRO.map(chave).filter((c) => !presentes.has(c))).toEqual([]);
  });

  it("a guarda acha o campo: um type=\"number\" de preço numa tela de mentira seria reprovado", () => {
    const tela = `<input\n  type="number"\n  value={form.preco}\n  onChange={(e) => setF("preco", e.target.value)}\n/>`;
    expect(valorDaTag(tagEm(tela, tela.indexOf("type=")))).toBe("form.preco");
  });
});
