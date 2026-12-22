import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { parse } from "@babel/parser";

/**
 * Guard dos manuais (rodada 226): **um manual nunca cita um botão que não
 * existe.** Nos artigos de `src/features/manuais/conteudo/*.js`, o nome de
 * botão, aba ou campo da tela vai entre aspas curvas, “assim”, exatamente como
 * está no código. Este teste confere que cada um desses textos aparece, igual,
 * em algum texto de tela de `src/` (texto JSX, string ou pedaço de template de
 * um `.js` ou `.jsx`), fora dos próprios manuais e fora de teste. Quando um
 * botão muda de nome, o manual que o cita reprova a suíte, em vez de ensinar a
 * equipe a procurar um botão que sumiu.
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
const IGNORAR = [/\.test\.(jsx|js)$/, /[/\\]test[/\\]/];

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

/** Os arquivos de tela: todo .js e .jsx de src/, menos os manuais e os testes. */
function arquivosDeTela() {
  const dosManuais = MANUAIS + sep;
  return arquivos(RAIZ, (caminho) =>
    /\.(jsx|js)$/.test(caminho) && !caminho.startsWith(dosManuais) && !IGNORAR.some((r) => r.test(caminho)),
  ).map((caminho) => {
    const fonte = readFileSync(caminho, "utf8");
    let textos = null;
    return {
      caminho,
      // Filtro rápido no texto cru; a árvore só é lida quando o rótulo aparece.
      cru: juntarEspacos(fonte),
      textos: () => (textos ??= textosDaFonte(fonte)),
    };
  });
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
        for (const rotulo of rotulosCitados(readFileSync(caminho, "utf8"))) {
          const achou = telas.some((tela) => tela.cru.includes(rotulo) && existeNaTela(rotulo, tela.textos()));
          if (!achou) faltando.push(`${caminhoRelativo(caminho)}: “${rotulo}”`);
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
