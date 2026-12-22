import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { parse } from "@babel/parser";
import MODULOS from "@/constants/modulos";
import { SECOES as SECOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import { MANUAIS as RELATORIOS } from "./relatorios";
import { MANUAIS as FINANCEIRO } from "./financeiro";
import { MANUAIS as EQUIPE } from "./equipe";
import { MANUAIS as CONFIGURACOES } from "./configuracoes";
import { MANUAIS as FISCAL } from "./fiscal";
import { MANUAIS as JARVAS } from "./jarvas";
import { MANUAIS as DELIVERY } from "./delivery";
import { MANUAIS as CELULAR } from "./celular";

/**
 * Os manuais da parte 2 (rodada 228): Relatórios, Financeiro e clientes,
 * Equipe, Configurações e assinatura, Nota fiscal, Jarvas, Delivery e celular.
 *
 * O que mais importa num manual é ser CERTO. Por isso, além do formato do
 * contrato com as rodadas 226 e 227, este teste cobra que todo nome entre
 * aspas curvas (“…”) exista no texto que o código escreve na tela: string,
 * texto JSX ou pedaço de template, lidos da árvore de sintaxe dos arquivos de
 * src/ fora dos manuais e dos testes, como os guardas de travessão e de emoji.
 * Quem renomear um botão quebra este teste e corrige o manual junto.
 */

const POR_ARQUIVO = {
  relatorios: RELATORIOS,
  financeiro: FINANCEIRO,
  equipe: EQUIPE,
  configuracoes: CONFIGURACOES,
  fiscal: FISCAL,
  jarvas: JARVAS,
  delivery: DELIVERY,
  celular: CELULAR,
};

const AREAS_DESTA_FRENTE = Object.keys(POR_ARQUIVO);
const TODOS = Object.values(POR_ARQUIVO).flat();

const RAIZ_SRC = join(__dirname, "..", "..", "..");
const PASTA_MANUAIS = join(RAIZ_SRC, "features", "manuais");
const IGNORAR = [/\.test\.(jsx|js)$/, /[/\\]test[/\\]/];

function arquivosDoCodigo(dir, saida = []) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (caminho === PASTA_MANUAIS) continue;
    if (statSync(caminho).isDirectory()) arquivosDoCodigo(caminho, saida);
    else if (/\.(jsx|js)$/.test(nome) && !IGNORAR.some((r) => r.test(caminho))) saida.push(caminho);
  }
  return saida;
}

/** O texto que o código escreve: string, texto JSX e pedaço de template. */
function textosEscritos(fonte) {
  const ast = parse(fonte, { sourceType: "module", plugins: ["jsx"], errorRecovery: true });
  const saida = [];
  const visitar = (no) => {
    if (!no || typeof no.type !== "string") return;
    if (no.type === "JSXText" || no.type === "StringLiteral") saida.push(no.value);
    else if (no.type === "TemplateElement") saida.push(no.value.cooked ?? no.value.raw);
    for (const chave of Object.keys(no)) {
      if (chave === "loc" || chave === "start" || chave === "end" || chave === "leadingComments" || chave === "trailingComments" || chave === "innerComments") continue;
      const v = no[chave];
      if (Array.isArray(v)) v.forEach(visitar);
      else if (v && typeof v === "object") visitar(v);
    }
  };
  visitar(ast.program);
  return saida;
}

const ARQUIVOS = arquivosDoCodigo(RAIZ_SRC);
const TEXTO_BRUTO = ARQUIVOS.map((c) => readFileSync(c, "utf8")).join("\n");
const TEXTOS_DA_TELA = ARQUIVOS.flatMap((c) => textosEscritos(readFileSync(c, "utf8")));
const ROTAS = readFileSync(join(RAIZ_SRC, "app", "rotas", "estabelecimento.jsx"), "utf8");

/** Todo texto que a pessoa lê num artigo, com o lugar de onde veio. */
function textosDoArtigo(a) {
  const lista = [
    [`${a.id}.titulo`, a.titulo],
    [`${a.id}.resumo`, a.resumo],
  ];
  (a.secoes ?? []).forEach((s, i) => {
    lista.push([`${a.id}.secoes[${i}].titulo`, s.titulo]);
    (s.passos ?? []).forEach((p, j) => lista.push([`${a.id}.secoes[${i}].passos[${j}]`, p]));
    if (s.dica !== undefined) lista.push([`${a.id}.secoes[${i}].dica`, s.dica]);
  });
  return lista;
}

const TEXTOS = TODOS.flatMap(textosDoArtigo);

function citacoes(texto) {
  return [...String(texto).matchAll(/“([^“”]+)”/g)].map((m) => m[1]);
}

const naoVazio = (v) => typeof v === "string" && v.trim().length > 0;

describe("manuais da parte 2, o formato do contrato", () => {
  it("cada arquivo exporta uma lista com artigos só da sua área", () => {
    for (const [area, lista] of Object.entries(POR_ARQUIVO)) {
      expect(Array.isArray(lista), `${area} exporta MANUAIS como lista`).toBe(true);
      expect(lista.length, `${area} tem ao menos um artigo`).toBeGreaterThan(0);
      for (const a of lista) expect(a.area, `${a.id} mora em ${area}.js`).toBe(area);
    }
  });

  it("toda área desta frente tem artigo, e nenhuma área é de outra frente", () => {
    const areas = new Set(TODOS.map((a) => a.area));
    expect([...areas].sort()).toEqual([...AREAS_DESTA_FRENTE].sort());
  });

  it("ids únicos, em kebab-case e com o prefixo da área", () => {
    const ids = TODOS.map((a) => a.id);
    const repetidos = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(repetidos, "id repetido").toEqual([]);
    for (const a of TODOS) {
      expect(a.id, `${a.id} em kebab-case`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(a.id.startsWith(`${a.area}-`), `${a.id} começa com ${a.area}-`).toBe(true);
    }
  });

  it("título e resumo preenchidos, módulo nulo ou um dos MODULOS", () => {
    const modulos = Object.values(MODULOS);
    for (const a of TODOS) {
      expect(naoVazio(a.titulo), `${a.id}.titulo`).toBe(true);
      expect(naoVazio(a.resumo), `${a.id}.resumo`).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(a, "modulo"), `${a.id} escreve a chave modulo`).toBe(true);
      expect(a.modulo === null || modulos.includes(a.modulo), `${a.id}.modulo = ${a.modulo}`).toBe(true);
    }
  });

  it("tela nula ou com rótulo e uma rota que existe no app", () => {
    for (const a of TODOS) {
      expect(Object.prototype.hasOwnProperty.call(a, "tela"), `${a.id} escreve a chave tela`).toBe(true);
      if (a.tela === null) continue;
      expect(naoVazio(a.tela.rotulo), `${a.id}.tela.rotulo`).toBe(true);
      expect(a.tela.rota, `${a.id}.tela.rota`).toMatch(/^\/(app\/[a-z-]+|palm)$/);
      const rotaExiste = a.tela.rota === "/palm"
        ? ROTAS.includes('path: "/palm"')
        : ROTAS.includes(`telaDoApp("${a.tela.rota.slice("/app/".length)}",`);
      expect(rotaExiste, `${a.id}: a rota ${a.tela.rota} existe em src/app/rotas`).toBe(true);
      expect(TEXTOS_DA_TELA.some((t) => t.includes(a.tela.rotulo)), `${a.id}: “${a.tela.rotulo}” é um nome de tela do app`).toBe(true);
    }
  });

  it("ao menos uma seção, cada uma com título e passos não vazios, e dica opcional não vazia", () => {
    for (const a of TODOS) {
      expect(Array.isArray(a.secoes) && a.secoes.length > 0, `${a.id}.secoes`).toBe(true);
      a.secoes.forEach((s, i) => {
        expect(naoVazio(s.titulo), `${a.id}.secoes[${i}].titulo`).toBe(true);
        expect(Array.isArray(s.passos) && s.passos.length > 0, `${a.id}.secoes[${i}].passos`).toBe(true);
        s.passos.forEach((p, j) => expect(naoVazio(p), `${a.id}.secoes[${i}].passos[${j}]`).toBe(true));
        if (s.dica !== undefined) expect(naoVazio(s.dica), `${a.id}.secoes[${i}].dica`).toBe(true);
      });
    }
  });
});

describe("manuais da parte 2, o texto", () => {
  it("todo nome entre “…” existe nos arquivos de src/ fora dos manuais e dos testes", () => {
    const faltando = [];
    for (const [onde, texto] of TEXTOS) {
      for (const nome of citacoes(texto)) if (!TEXTO_BRUTO.includes(nome)) faltando.push(`${onde}: “${nome}”`);
    }
    expect(faltando, "Nome entre aspas que não existe no código").toEqual([]);
  });

  it("e existe no que o código escreve na tela, não só em comentário", () => {
    const faltando = [];
    for (const [onde, texto] of TEXTOS) {
      for (const nome of citacoes(texto)) if (!TEXTOS_DA_TELA.some((t) => t.includes(nome))) faltando.push(`${onde}: “${nome}”`);
    }
    expect(faltando, "Nome entre aspas que a tela não mostra").toEqual([]);
  });

  it("aspas curvas abertas e fechadas, e nenhuma aspa reta", () => {
    for (const [onde, texto] of TEXTOS) {
      expect((texto.match(/“/g) ?? []).length, `${onde}: aspas equilibradas`).toBe((texto.match(/”/g) ?? []).length);
      expect(texto.includes('"'), `${onde}: aspa reta no lugar da curva`).toBe(false);
    }
  });

  it("sem travessão: vírgula", () => {
    const com = TEXTOS.filter(([, t]) => /[—–]/.test(t)).map(([onde]) => onde);
    expect(com).toEqual([]);
  });

  it("sem emoji", () => {
    const com = TEXTOS.filter(([, t]) => /(?![©®™])\p{Extended_Pictographic}/u.test(t)).map(([onde]) => onde);
    expect(com).toEqual([]);
  });

  it("sem preço fixo escrito: o preço muda, o manual aponta a tela", () => {
    const com = TEXTOS.filter(([, t]) => /R\$\s?\d/.test(t)).map(([onde]) => onde);
    expect(com).toEqual([]);
  });
});

describe("a leitura do código que este teste faz", () => {
  it("acha o texto escrito e ignora comentário", () => {
    const textos = textosEscritos('// “Botão de comentário”\nconst a = <b>Abrir Caixa</b>;\nconst b = "Fechar Caixa";\nconst c = `Pagar ${x} agora`;');
    expect(textos.some((t) => t.includes("Abrir Caixa"))).toBe(true);
    expect(textos.some((t) => t.includes("Fechar Caixa"))).toBe(true);
    expect(textos.some((t) => t.includes("Pagar "))).toBe(true);
    expect(textos.some((t) => t.includes("Botão de comentário"))).toBe(false);
  });

  it("não lê os próprios manuais como prova", () => {
    const daPasta = ARQUIVOS.map((c) => relative(RAIZ_SRC, c).split(sep).join("/")).filter((c) => c.startsWith("features/manuais/"));
    expect(daPasta).toEqual([]);
    expect(citacoes("Toque em “Salvar” e depois em “Fechar”.")).toEqual(["Salvar", "Fechar"]);
  });
});

/*
 * Ajuste 1 da revisão da rodada 228. A conferência das aspas só prova que o nome
 * existe em algum lugar do código; ela não pega o passo que promete um caminho
 * que a tela não faz, nem o artigo que a main deixou para trás. Estes testes
 * prendem cada ponto da revisão ao código da tela que o artigo descreve.
 */

function artigo(id) {
  const a = TODOS.find((x) => x.id === id);
  if (!a) throw new Error(`o artigo ${id} não existe`);
  return a;
}

const textoDoArtigo = (a) => textosDoArtigo(a).map(([, t]) => t).join("\n");

function textoDaSecao(id, titulo) {
  const s = artigo(id).secoes.find((x) => x.titulo === titulo);
  if (!s) throw new Error(`o artigo ${id} não tem a seção ${titulo}`);
  return [s.titulo, ...s.passos, s.dica ?? ""].join("\n");
}

const telaDoArquivo = (caminho) => textosEscritos(readFileSync(join(RAIZ_SRC, caminho), "utf8"));

/** O que as telas da main (rodadas 230 a 236) mostram, e que o artigo tem de citar. */
const A_TELA_DA_MAIN_MOSTRA = [
  ["relatorios-falta-configurar", "features/configuracoes/desktop/PrimeirosPassos.jsx", ["Primeiros passos", "Recolher"]],
  ["relatorios-falta-configurar", "features/configuracoes/regras/primeirosPassos.js",
    ["Cadastrar o cardápio", "Dizer como é o atendimento", "Cadastrar a equipe", "Abrir o caixa e fazer a primeira venda"]],
  ["relatorios-falta-configurar", "features/configuracoes/desktop/ParabensPrimeiraVenda.jsx", ["Parabéns pela primeira venda!"]],
  ["configuracoes-formas-de-pagamento", "features/pdv/pix/CadastroChavePix.jsx",
    ["Pix com QR Code", "Cadastrar chave Pix", "Salvar chave Pix", "Testar QR Code", "Trocar chave"]],
  ["celular-vender-no-balcao", "pages/mobile/modulos/pdv/PdvModulo.jsx", ["Recebi o Pix de"]],
  ["celular-vender-no-balcao", "features/pdv/pix/QrPix.jsx", ["Copiar código"]],
  ["celular-sem-internet-ou-caixa-fechado", "pages/MobilePage.jsx", ["Sem internet, lançar pelo Wi-Fi do caixa"]],
];

/** O que a main deixou de ser verdade, e não pode voltar a um artigo. */
const FRASES_VENCIDAS = [
  /abrir o caixa é só no computador/i,
  /caixa do dia já foi fechado/i,
];

/** O começo do aviso, igual em todo artigo que leva a uma tela da Gestão aberta por outra permissão. */
const AVISO_DO_MENU_GESTAO = "O menu “Gestão” aparece para quem tem a permissão Configurações";

describe("manuais da parte 2, o que a revisão achou (ajuste 1 da rodada 228)", () => {
  it("o Caixa não abre o Relatório com a senha do gerente: o manual manda liberar o acesso", () => {
    // A rota do Relatório pede a permissão relatorio, e a janela do cadeado só
    // confere a senha e navega (useSidebar): o PrivateRoute devolve o Caixa.
    expect(ROTAS).toContain('telaDoApp("relatorio", RelatorioPage, "relatorio"');
    const promessa = TEXTOS.filter(([, t]) => citacoes(t).includes("Acessar Relatório")).map(([onde]) => onde);
    expect(promessa, "artigo que manda tocar em Acessar Relatório").toEqual([]);
    for (const [id, titulo] of [["relatorios-abrir-o-relatorio", "Abrir o Relatório"], ["equipe-o-que-cada-cargo-ve", "Caixa"]]) {
      const citados = citacoes(textoDaSecao(id, titulo));
      expect(citados, `${id}, ${titulo}`).toContain("Permissões por cargo");
      expect(citados, `${id}, ${titulo}`).toContain("Acesso deste funcionário");
    }
    expect(textoDaSecao("equipe-senha-de-gerente", "Quando o sistema pede")).not.toMatch(/Relatório/);
  });

  it("o aviso Caixa fechado do celular: o manual cita cada botão que a tela mostra", () => {
    const fonte = readFileSync(join(RAIZ_SRC, "pages", "mobile", "chrome", "Guarda.jsx"), "utf8");
    const bloco = fonte.slice(fonte.indexOf("tipo === 'caixaFechado'"), fonte.indexOf("tipo === 'offline'"));
    const botoes = [...bloco.matchAll(/<span>([^<{]+)<\/span>/g)].map((m) => m[1].trim());
    expect(botoes).toEqual(expect.arrayContaining(["Abrir caixa", "Verificar de novo", "Sair"]));
    const citados = citacoes(textoDaSecao("celular-sem-internet-ou-caixa-fechado", "Caixa fechado"));
    for (const botao of botoes) expect(citados, `o artigo cita “${botao}”`).toContain(botao);
  });

  it("sem internet, o manual não manda tocar na tela cheia que ninguém desenha", () => {
    // A Guarda tem um "Sem internet" de tela cheia, mas nenhuma tela usa esse tipo:
    // o celular mostra o botão do alto da MobilePage.
    if (/<Guarda[^>]*tipo="offline"/.test(TEXTO_BRUTO)) return;
    const citam = TEXTOS.filter(([, t]) => citacoes(t).includes("Lançar pelo Wi-Fi do caixa")).map(([onde]) => onde);
    expect(citam).toEqual([]);
  });

  it("o artigo cita o que a tela da main mostra (rodadas 230 a 236)", () => {
    const faltando = [];
    for (const [id, arquivo, nomes] of A_TELA_DA_MAIN_MOSTRA) {
      const tela = telaDoArquivo(arquivo);
      const citados = citacoes(textoDoArtigo(artigo(id)));
      for (const nome of nomes) {
        expect(tela.some((t) => t.includes(nome)), `${arquivo} mostra “${nome}”`).toBe(true);
        if (!citados.includes(nome)) faltando.push(`${id}: “${nome}”`);
      }
    }
    expect(faltando, "Nome da tela da main que o artigo não cita").toEqual([]);
  });

  it("o que a main deixou de ser verdade não volta, e o Salvar que some com a chave Pix é dito", () => {
    const vencidas = TEXTOS.filter(([, t]) => FRASES_VENCIDAS.some((r) => r.test(t))).map(([onde]) => onde);
    expect(vencidas).toEqual([]);
    expect(citacoes(textoDaSecao("configuracoes-formas-de-pagamento", "Pix com QR Code"))).toContain("Salvar Configurações");
  });

  it("quem leva a uma tela da Gestão aberta por outra permissão avisa que o menu Gestão pede Configurações", () => {
    const porOutraPermissao = SECOES_DA_GESTAO.filter((s) => s.to && s.perm !== "configuracoes");
    expect(porOutraPermissao.map((s) => s.to).sort()).toEqual(["/app/financeiro", "/app/notas-fiscais"]);
    const semAviso = [];
    for (const a of TODOS) {
      const secao = porOutraPermissao.find((s) => s.to === a.tela?.rota);
      if (!secao) continue;
      const texto = textoDoArtigo(a);
      const levaPeloMenu = citacoes(texto).some((c) => c === "Gestão" || c === secao.label);
      if (levaPeloMenu && !texto.includes(AVISO_DO_MENU_GESTAO)) semAviso.push(a.id);
    }
    expect(semAviso).toEqual([]);
  });
});
