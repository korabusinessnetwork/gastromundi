import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { parse } from "@babel/parser";
import MODULOS from "@/constants/modulos";
import { TELAS } from "@/features/manuais/regras/telas";
import { PERMISSOES_DA_GESTAO } from "@/features/admin/desktop/apoio";

/**
 * Guard dos manuais (rodada 226): **um manual nunca cita um botão que não
 * existe.** Nos artigos de `src/features/manuais/conteudo/*.js`, o nome de
 * botão, aba ou campo da tela vai entre aspas curvas, “assim”, exatamente como
 * está no código. Este teste confere que cada um desses textos aparece, igual,
 * em algum texto de tela de `src/` (texto JSX, string ou pedaço de template de
 * um `.js` ou `.jsx`), fora dos próprios manuais, fora de teste, fora dos
 * arquivos que DESCREVEM o sistema em vez de desenhar a tela e fora do Console
 * da plataforma, que o estabelecimento não vê (`NAO_SAO_TELA`).
 * Quando um botão muda de nome, o manual que o cita reprova a suíte, em vez de
 * ensinar a equipe a procurar um botão que sumiu.
 *
 * Também confere a rota do botão "Ir para": tem de ser uma das telas
 * declaradas em `src/app/rotas/estabelecimento.jsx`.
 *
 * Travessão e emoji nos textos dos manuais: os guardas do projeto
 * (`travessaoGuard.test.js` e `emojiGuard.test.js`) já leem todo `.js` de
 * `src/` que não é teste, e a pasta de conteúdo está dentro disso. Não há
 * conferência repetida aqui.
 *
 * Lê a árvore de sintaxe, não o texto cru: comentário não conta, nem do lado do
 * manual nem do lado da tela (um botão que só existe num comentário não existe).
 */

const RAIZ = join(__dirname, "..");
const MANUAIS = join(RAIZ, "features", "manuais");
const CONTEUDO = join(MANUAIS, "conteudo");
const ROTAS = join(RAIZ, "app", "rotas", "estabelecimento.jsx");
const IGNORAR = [/\.test\.(jsx|js)$/, /(^|[/\\])test[/\\]/];

const juntarEspacos = (texto) => texto.replace(/\s+/g, " ");
const caminhoRelativo = (caminho) => relative(RAIZ, caminho).split(sep).join("/");

function visitar(no, aoVisitar) {
  if (!no || typeof no !== "object") return;
  if (Array.isArray(no)) { no.forEach((filho) => visitar(filho, aoVisitar)); return; }
  if (typeof no.type !== "string") return;
  aoVisitar(no);
  for (const chave of Object.keys(no)) {
    if (chave === "loc" || chave === "start" || chave === "end" || chave.endsWith("Comments")) continue;
    visitar(no[chave], aoVisitar);
  }
}

const arvore = (fonte) => parse(fonte, { sourceType: "module", plugins: ["jsx"] });

/** Todo texto que chega na tela: texto JSX, string e pedaço de template, com os espaços juntados. */
function textosDaFonte(fonte) {
  const textos = [];
  visitar(arvore(fonte).program, (no) => {
    if (no.type === "JSXText" || no.type === "StringLiteral") textos.push(juntarEspacos(no.value));
    else if (no.type === "TemplateElement") textos.push(juntarEspacos(no.value.cooked ?? no.value.raw));
  });
  return textos;
}

/** Os textos entre aspas curvas que um arquivo de manual cita, sem repetir. */
function rotulosCitados(fonte) {
  const rotulos = new Set();
  for (const texto of textosDaFonte(fonte)) {
    for (const achado of texto.matchAll(/“([^“”]+)”/g)) rotulos.add(achado[1].trim());
  }
  return [...rotulos].filter(Boolean);
}

/** As rotas de tela que um arquivo de manual usa no botão "Ir para". */
function rotasCitadas(fonte) {
  const rotas = new Set();
  visitar(arvore(fonte).program, (no) => {
    const chave = no.key?.name ?? no.key?.value;
    if (no.type === "ObjectProperty" && chave === "rota" && no.value.type === "StringLiteral") rotas.add(no.value.value);
  });
  return [...rotas];
}

const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * O rótulo aparece inteiro num texto de tela: "Salvar" vale em "Salvar
 * alterações", mas não em "Salvaram".
 */
function existeNaTela(rotulo, textos) {
  const inteiro = new RegExp(`(?<![\\p{L}\\p{N}])${escaparRegex(rotulo)}(?![\\p{L}\\p{N}])`, "u");
  return textos.some((texto) => inteiro.test(texto));
}

/** As rotas que o sistema declara para o estabelecimento: /login, /palm, /app e cada /app/<tela>. */
function rotasDoApp(fonteDasRotas) {
  const rotas = new Set();
  for (const [, caminho] of fonteDasRotas.matchAll(/path:\s*"(\/[^"]*)"/g)) rotas.add(caminho);
  for (const [, tela] of fonteDasRotas.matchAll(/telaDoApp\(\s*"([^"]+)"/g)) rotas.add(`/app/${tela}`);
  return rotas;
}

/**
 * O que cada tela protegida pede, lido das rotas: `telaDoApp("x", Pagina,
 * "permissao", MODULOS.Y, ...)` e `path: "/z"` com `<PrivateRoute
 * requiredPermission="...">`.
 */
function exigenciasDasRotas(fonteDasRotas) {
  const telas = {};
  // A permissão é um texto ("x") ou uma constante conhecida, lida pelo valor
  // dela (a Gestão abre pelas permissões das seções, rodada 280).
  const CONSTANTES = { PERMISSOES_DA_GESTAO: [...PERMISSOES_DA_GESTAO] };
  const chamadas = /telaDoApp\(\s*"([^"]+)"\s*,\s*\w+\s*,\s*(?:"([^"]+)"|([A-Z_]+))\s*(?:,\s*MODULOS\.(\w+))?/g;
  for (const [, tela, permissao, constante, modulo] of fonteDasRotas.matchAll(chamadas)) {
    if (constante && !CONSTANTES[constante]) throw new Error(`permissão ${constante} desconhecida em /app/${tela}`);
    telas[`/app/${tela}`] = { permissao: constante ? CONSTANTES[constante] : permissao, modulo: modulo ? MODULOS[modulo] : null };
  }
  const caminhos = /path:\s*"(\/[^"]+)",\s*element:\s*\(\s*<PrivateRoute\s+requiredPermission="([^"]+)"/g;
  for (const [, caminho, permissao] of fonteDasRotas.matchAll(caminhos)) {
    telas[caminho] = { permissao, modulo: null };
  }
  return telas;
}

function arquivos(dir, aceitar, saida = []) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) arquivos(caminho, aceitar, saida);
    else if (aceitar(caminho)) saida.push(caminho);
  }
  return saida;
}

function arquivosDeManual() {
  if (!existsSync(CONTEUDO)) return [];
  return readdirSync(CONTEUDO)
    .filter((nome) => nome.endsWith(".js") && !/\.test\.js$/.test(nome))
    .map((nome) => join(CONTEUDO, nome));
}

/**
 * Arquivos de `src/` que DESCREVEM o sistema em vez de desenhar a tela (ajuste 1
 * da revisão da rodada 226). Um nome de botão escrito num deles não prova que o
 * botão existe: é justamente onde o nome antigo fica depois que o botão muda.
 * Também o Console da plataforma (ajuste 2): é tela, mas não do estabelecimento.
 * Caminho relativo a `src/`; terminado em barra, vale a pasta inteira.
 */
const NAO_SAO_TELA = [
  {
    caminho: "features/apex/regras/notasDeAtualizacao.js",
    porque: "as notas de atualização contam a história do sistema; toda entrega escreve nelas, então o nome " +
      "antigo de um botão que mudou fica registrado ali para sempre",
  },
  {
    caminho: "features/jarvas/regras/respostasProntas.js",
    porque: "as respostas prontas do Jarvas ensinam o caminho em texto, como o manual; um nome citado ali é " +
      "outra descrição, não o botão",
  },
  {
    caminho: "pages/apex/",
    porque: "o site da Kora apresenta o sistema e tem uma demonstração com cópia das telas; a cópia não muda " +
      "quando a tela de verdade muda",
  },
  {
    caminho: "pages/console/",
    porque: "o Console é a área interna da plataforma, que nenhum estabelecimento vê; o manual ensinaria a " +
      "equipe a procurar um nome que ela nunca vai achar (ajuste 2 da revisão)",
  },
  {
    caminho: "features/console/",
    porque: "as telas e janelas do Console, a mesma área interna da plataforma; não são tela do estabelecimento " +
      "(ajuste 2 da revisão)",
  },
];

/** Se o arquivo (caminho relativo a `src/`, com barras) conta como texto de tela. */
function ehArquivoDeTela(caminho) {
  if (!/\.(jsx|js)$/.test(caminho)) return false;
  if (caminho.startsWith("features/manuais/")) return false;
  if (IGNORAR.some((r) => r.test(caminho))) return false;
  return !NAO_SAO_TELA.some(({ caminho: fora }) => (fora.endsWith("/") ? caminho.startsWith(fora) : caminho === fora));
}

/** As telas de uma lista de `{ caminho, fonte }`: só os arquivos de tela, prontos para a busca do rótulo. */
function telasDe(fontes) {
  return fontes
    .filter(({ caminho }) => ehArquivoDeTela(caminho))
    .map(({ caminho, fonte }) => {
      let textos = null;
      return {
        caminho,
        // Filtro rápido no texto cru; a árvore só é lida quando o rótulo aparece.
        cru: juntarEspacos(fonte),
        textos: () => (textos ??= textosDaFonte(fonte)),
      };
    });
}

/** Os rótulos da lista que não aparecem em nenhuma das telas. */
function rotulosSemTela(rotulos, telas) {
  return rotulos.filter((rotulo) => !telas.some((tela) => tela.cru.includes(rotulo) && existeNaTela(rotulo, tela.textos())));
}

/** As telas de verdade: todo arquivo de tela de src/. */
function arquivosDeTela() {
  return telasDe(
    arquivos(RAIZ, (caminho) => ehArquivoDeTela(caminhoRelativo(caminho)))
      .map((caminho) => ({ caminho: caminhoRelativo(caminho), fonte: readFileSync(caminho, "utf8") })),
  );
}

describe("as ferramentas do guard dos manuais", () => {
  it("acham os rótulos entre aspas curvas em qualquer texto do manual, e não em comentário", () => {
    const fonte = `
      // Não conta: “Botão do comentário”
      export const MANUAIS = [{
        titulo: "Abrir o “Caixa”",
        secoes: [{ titulo: "Passos", passos: ["Toque em “Abrir caixa” e em “Salvar”.", \`Depois em “Salvar”.\`] }],
      }];
    `;
    expect(rotulosCitados(fonte).sort()).toEqual(["Abrir caixa", "Caixa", "Salvar"]);
  });

  it("acham a rota do botão Ir para", () => {
    const fonte = `export const MANUAIS = [{ tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" } }, { tela: null }];`;
    expect(rotasCitadas(fonte)).toEqual(["/app/pdv"]);
  });

  it("só aceitam o rótulo inteiro e ignoram a quebra de linha do JSX", () => {
    const tela = textosDaFonte(`
      // “Sumiu” só existe neste comentário
      const a = <button>
        Abrir
        caixa
      </button>;
      const b = <input placeholder="Buscar produto" />;
      const c = \`Salvar alterações\`;
    `);
    expect(existeNaTela("Abrir caixa", tela)).toBe(true);
    expect(existeNaTela("Buscar produto", tela)).toBe(true);
    expect(existeNaTela("Salvar", tela)).toBe(true);
    expect(existeNaTela("Salva", tela)).toBe(false);
    expect(existeNaTela("Sumiu", tela)).toBe(false);
    expect(existeNaTela("abrir caixa", tela)).toBe(false);
  });

  it("não contam como tela os arquivos que descrevem o sistema, nem os manuais e os testes", () => {
    expect(ehArquivoDeTela("features/pdv/desktop/CartPanel.jsx")).toBe(true);
    expect(ehArquivoDeTela("features/jarvas/regras/catalogoPerguntas.js")).toBe(true);
    expect(ehArquivoDeTela("pages/desktop/PDVPage.jsx")).toBe(true);

    expect(ehArquivoDeTela("features/apex/regras/notasDeAtualizacao.js")).toBe(false);
    expect(ehArquivoDeTela("features/jarvas/regras/respostasProntas.js")).toBe(false);
    expect(ehArquivoDeTela("pages/apex/ApexFuncionalidades.jsx")).toBe(false);
    expect(ehArquivoDeTela("pages/apex/demo/DemoPDV.jsx")).toBe(false);
    expect(ehArquivoDeTela("pages/console/AbaEstabelecimentos.jsx")).toBe(false);
    expect(ehArquivoDeTela("features/console/desktop/AlterarPlanoModal.jsx")).toBe(false);
    expect(ehArquivoDeTela("features/manuais/desktop/Manuais.jsx")).toBe(false);
    expect(ehArquivoDeTela("features/pdv/desktop/CartPanel.test.jsx")).toBe(false);
    expect(ehArquivoDeTela("test/mockApp.jsx")).toBe(false);
    expect(ehArquivoDeTela("features/pdv/desktop/CartPanel.css")).toBe(false);
  });

  it("reprovam o rótulo que só aparece nas notas de atualização, no Jarvas, no site ou no Console", () => {
    const telas = telasDe([
      { caminho: "features/apex/regras/notasDeAtualizacao.js", fonte: `export const N = [{ itens: ["O botão Atualizar agora busca a versão nova."] }];` },
      { caminho: "features/jarvas/regras/respostasProntas.js", fonte: `const r = "Toque em Fechar o dia, no topo.";` },
      { caminho: "pages/apex/demo/DemoPDV.jsx", fonte: `const b = <button>Cobrar mesa</button>;` },
      { caminho: "pages/console/AbaEstabelecimentos.jsx", fonte: `const d = <dt>Endereço de entrada</dt>;` },
      { caminho: "features/console/desktop/AlterarPlanoModal.jsx", fonte: `const b = <button>Trocar plano</button>;` },
      { caminho: "features/caixa/desktop/AberturaDeCaixa.jsx", fonte: `const b = <button>Abrir caixa</button>;` },
    ]);
    expect(rotulosSemTela(["Atualizar agora", "Fechar o dia", "Cobrar mesa", "Endereço de entrada", "Trocar plano", "Abrir caixa"], telas))
      .toEqual(["Atualizar agora", "Fechar o dia", "Cobrar mesa", "Endereço de entrada", "Trocar plano"]);
  });

  it("conhecem as rotas de tela do sistema", () => {
    const rotas = rotasDoApp(readFileSync(ROTAS, "utf8"));
    expect(rotas.has("/app/pdv")).toBe(true);
    expect(rotas.has("/app/admin")).toBe(true);
    expect(rotas.has("/app/nao-existe")).toBe(false);
  });
});

describe("os manuais só citam o que existe na tela", () => {
  it("todo rótulo entre aspas curvas de um manual aparece num texto de tela de src/", () => {
    const manuais = arquivosDeManual();
    const faltando = [];
    if (manuais.length > 0) {
      const telas = arquivosDeTela();
      for (const caminho of manuais) {
        for (const rotulo of rotulosSemTela(rotulosCitados(readFileSync(caminho, "utf8")), telas)) {
          faltando.push(`${caminhoRelativo(caminho)}: “${rotulo}”`);
        }
      }
    }
    expect(
      faltando,
      faltando.length
        ? `Manual cita rótulo que não existe em nenhuma tela:\n\n${faltando.join("\n")}\n\n` +
          "Escreva o nome exatamente como está no código (maiúscula, acento e espaço contam), " +
          "ou tire as aspas curvas se não for nome de botão, aba ou campo."
        : undefined,
    ).toEqual([]);
  });

  // Ajuste 1 da revisão: o botão "Ir para" só aparece para quem abre a tela, e
  // o artigo só aparece se o plano tem a tela. Quem decide é o mapa TELAS, que
  // tem de pedir exatamente o que a rota pede.
  it("o mapa das telas dos manuais pede o mesmo que as rotas", () => {
    const dasRotas = exigenciasDasRotas(readFileSync(ROTAS, "utf8"));
    expect(Object.keys(dasRotas).length).toBeGreaterThan(10);
    expect(dasRotas["/app/financeiro"]).toEqual({ permissao: "financeiro", modulo: MODULOS.FINANCEIRO });
    expect(dasRotas["/palm"]).toEqual({ permissao: "palm", modulo: null });
    expect(TELAS).toEqual(dasRotas);
  });

  it("toda rota do botão Ir para é uma tela que o sistema declara", () => {
    const rotas = rotasDoApp(readFileSync(ROTAS, "utf8"));
    const faltando = [];
    for (const caminho of arquivosDeManual()) {
      for (const rota of rotasCitadas(readFileSync(caminho, "utf8"))) {
        if (!rotas.has(rota)) faltando.push(`${caminhoRelativo(caminho)}: ${rota}`);
      }
    }
    expect(faltando, `Rota que não existe em src/app/rotas/estabelecimento.jsx:\n${faltando.join("\n")}`).toEqual([]);
  });
});
