import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { parse } from "@babel/parser";
import MODULOS from "@/constants/modulos";
import { ROLES, PERMISSION_KEYS, PERMISSION_LABELS, permissaoServeAoCargo, quemPodeTer } from "@/constants/roles";
import { SECOES as SECOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import { RESPOSTA_DIRETA_LIGADA } from "@/features/jarvas/regras/saidaDaPergunta";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";
import { metodoBloqueadoSemRede } from "@/features/pdv/regras/pagamento";
import { HORAS_DE_VALIDADE } from "@/features/comandas/regras/esperasGuardadas";
import { MANUAIS as RELATORIOS } from "./relatorios";
import { MANUAIS as FINANCEIRO } from "./financeiro";
import { MANUAIS as EQUIPE } from "./equipe";
import { MANUAIS as CONFIGURACOES } from "./configuracoes";
import { MANUAIS as FISCAL } from "./fiscal";
import { MANUAIS as JARVAS } from "./jarvas";
import { MANUAIS as DELIVERY } from "./delivery";
import { MANUAIS as CELULAR } from "./celular";
import { MANUAIS as COZINHA } from "./cozinha";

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

const textoDasSecoes = (id, titulos) => titulos.map((titulo) => textoDaSecao(id, titulo)).join("\n");

// Rodada 341: o que é do Administrador (ligar a permissão) saiu para uma seção própria, que o
// Caixa não vê. Os dois lugares continuam dizendo tudo o que diziam.
const ONDE_FALA_DO_CADEADO = [
  ["relatorios-abrir-o-relatorio", ["Abrir o Relatório", "Abrir sem pedir a senha"]],
  ["equipe-o-que-cada-cargo-ve", ["Caixa"]],
];

const telaDoArquivo = (caminho) => textosEscritos(readFileSync(join(RAIZ_SRC, caminho), "utf8"));

/** O que as telas da main (rodadas 230 a 236) mostram, e que o artigo tem de citar. */
const A_TELA_DA_MAIN_MOSTRA = [
  ["relatorios-falta-configurar", "features/configuracoes/desktop/PrimeirosPassos.jsx", ["Primeiros passos", "Recolher"]],
  ["relatorios-falta-configurar", "features/configuracoes/regras/primeirosPassos.js",
    ["Cadastrar o cardápio", "Dizer como é o atendimento", "Cadastrar a equipe", "Abrir o caixa e fazer a primeira venda"]],
  ["relatorios-falta-configurar", "features/configuracoes/desktop/ParabensPrimeiraVenda.jsx", ["Parabéns pela primeira venda!"]],
  ["configuracoes-formas-de-pagamento", "features/pdv/pix/CadastroChavePix.jsx",
    ["Pix com QR Code", "Cadastrar chave Pix", "Salvar chave Pix", "Testar QR Code", "Trocar chave"]],
  ["configuracoes-formas-de-pagamento", "features/pdv/pix/QrNaConta.jsx", ["Imprimir o QR Code do Pix na conta", "Ver como fica"]],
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
const AVISO_DO_MENU_GESTAO = "O menu “Gestão” aparece para quem tem a permissão Configurações, Financeiro ou Relatórios";

describe("manuais da parte 2, o que a revisão achou (ajuste 1 da rodada 228)", () => {
  // Rodada 280 (TD068): o cadeado passou a abrir o Relatório de verdade, com a
  // senha de um gerente ou administrador conferida pelo banco, só naquela visita
  // (RotaDoRelatorio). O manual descreve o cadeado onde fala do Caixa e mantém
  // o caminho de liberar de vez.
  it("o cadeado do Relatório abre a tela só naquela visita, e o manual diz isso", () => {
    expect(ROTAS).toContain('telaDoApp("relatorio", RelatorioPage, "relatorio", MODULOS.RELATORIOS, "Relatórios", RotaDoRelatorio)');
    const citam = TEXTOS.filter(([, t]) => citacoes(t).includes("Acessar Relatório")).map(([onde]) => onde.split(".")[0]);
    expect([...new Set(citam)].sort()).toEqual(["equipe-o-que-cada-cargo-ve", "relatorios-abrir-o-relatorio"]);
    for (const [id, titulo] of ONDE_FALA_DO_CADEADO) {
      const secao = textoDasSecoes(id, titulo);
      const citados = citacoes(secao);
      expect(citados, `${id}, ${titulo}`).toEqual(expect.arrayContaining(["Acesso Restrito", "Acessar Relatório", "Permissões por cargo", "Acesso deste funcionário"]));
      expect(secao, `${id}, ${titulo} diz que vale só na visita`).toMatch(/só até [^.]*sair/);
      expect(secao, `${id}, ${titulo} diz que a senha é de gerente ou administrador`).toMatch(/gerente ou administrador/);
    }
    expect(textoDaSecao("equipe-senha-de-gerente", "Quando o sistema pede")).toMatch(/Relatório pelo cadeado/);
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

  // Rodada 280: a Gestão abre também para Financeiro e Relatórios, e o aviso
  // passou a dizer isso e o que o Gerente vê nela.
  it("quem leva a uma tela da Gestão aberta por outra permissão avisa para quem o menu Gestão aparece", () => {
    const porOutraPermissao = SECOES_DA_GESTAO.filter((s) => s.to && s.perm && s.perm !== "configuracoes");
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

  // Ajuste 1 da revisão da rodada 280: o Gerente passou a abrir a Gestão, e as
  // seções que moram dentro dela e gravam nos cadastros pedem Configurações. O
  // artigo que leva à Gestão para uma dessas seções tem de dizer qual seção
  // (tela.secao), para o rodapé conferir a permissão dela e não oferecer o
  // "Ir para Gestão" que volta à grade sem a seção.
  const SECOES_DENTRO_COM_PERMISSAO = SECOES_DA_GESTAO.filter((s) => s.perm && !s.to);

  it("o artigo que leva à Gestão para uma seção com permissão própria aponta a seção", () => {
    expect(SECOES_DENTRO_COM_PERMISSAO.map((s) => s.id).sort()).toEqual(["compras", "fichas", "fornecedores", "impostos", "notas_fiscais"]);
    const semSecao = [];
    for (const a of TODOS) {
      if (a.tela?.rota !== "/app/admin") continue;
      const citadas = SECOES_DENTRO_COM_PERMISSAO.filter((s) => citacoes(textoDoArtigo(a)).includes(s.label));
      if (citadas.length && !citadas.some((s) => s.id === a.tela.secao)) semSecao.push(a.id);
      if (a.tela.secao) {
        const secao = SECOES_DA_GESTAO.find((s) => s.id === a.tela.secao);
        expect(secao, `${a.id}: a seção ${a.tela.secao} existe na Gestão`).toBeDefined();
        expect(a.tela.rotulo, `${a.id}: o botão leva o nome da seção`).toBe(secao.label);
      }
    }
    expect(semSecao).toEqual([]);
  });

  // Ajuste 2 (segurança A-03): a recusa serve ao Caixa e ao Gerente, e a
  // janela diz ao Gerente, antes de ele digitar, que a senha é de outro gerente.
  it("a senha do cadeado é de outra pessoa: a tela recusa a própria, e o manual diz", () => {
    const hook = lerDoSrc("app", "hooks", "useSidebar.js");
    expect(hook).toContain("Este é o seu usuário. Um gerente ou o administrador com a permissão Relatórios digita o usuário e a senha dele.");
    expect(hook).not.toContain("Peça a outro gerente");
    expect(lerDoSrc("components", "desktop", "sidebar", "ModalSenhaRelatorio.jsx")).toContain("Outro gerente ou o administrador, com a permissão Relatórios, digita o usuário e a senha dele.");
    const secao = textoDaSecao("relatorios-abrir-o-relatorio", "Abrir o Relatório");
    expect(secao).toMatch(/Gerente[^.]*“Relatórios” desligad[^.]*própria senha/);
    expect(citacoes(secao)).toContain("Este é o seu usuário");
  });

  // Rodada 312 (decisão do dono, 2026-12-26): só quem tem a permissão Relatórios
  // libera o Relatório pelo cadeado. Ser gerente ou administrador ativo não basta
  // mais, e a janela diz quando a senha está certa mas falta a permissão.
  it("o cadeado só abre com a senha de quem tem a permissão Relatórios, e o manual diz", () => {
    const recusa = "Esta pessoa não tem a permissão Relatórios";
    expect(lerDoSrc("app", "hooks", "useSidebar.js")).toContain(`${recusa}. Peça a quem tem, ou ao administrador.`);
    expect(lerDoSrc("components", "desktop", "sidebar", "ModalSenhaRelatorio.jsx")).toContain("Um gerente ou administrador com a permissão Relatórios digita o usuário e a senha dele.");
    for (const [id, titulo] of [["relatorios-abrir-o-relatorio", "Abrir o Relatório"], ["equipe-o-que-cada-cargo-ve", "Caixa"]]) {
      expect(textoDaSecao(id, titulo), `${id}, ${titulo}`).toMatch(/gerente ou administrador com a permissão “Relatórios” digita o usuário e a senha dele/);
    }
    const abrir = textoDaSecao("relatorios-abrir-o-relatorio", "Abrir o Relatório");
    expect(citacoes(abrir)).toContain(recusa);
    expect(abrir).toMatch(/senha certa de quem não tem a permissão “Relatórios” não abre/);
    const quando = artigo("equipe-senha-de-gerente").secoes.find((x) => x.titulo === "Quando o sistema pede");
    expect(quando.passos.find((p) => /Relatório pelo cadeado/.test(p))).toMatch(/quem tem a permissão “Relatórios”/);
  });

  it("o artigo que manda a uma dessas seções diz a permissão que ela pede", () => {
    const semPermissao = [];
    for (const a of TODOS) {
      const texto = textoDoArtigo(a);
      for (const s of SECOES_DENTRO_COM_PERMISSAO) {
        if (citacoes(texto).includes(s.label) && !texto.includes(`permissão ${PERMISSION_LABELS[s.perm]}`)) semPermissao.push(`${a.id}: “${s.label}”`);
      }
    }
    expect(semPermissao).toEqual([]);
  });
});

/*
 * Ajuste 2 da revisão da rodada 228 (revisão de segurança, focos burla e app, e
 * os menores da última revisão). A rodada só escreve texto: cada teste prende ao
 * código o que o sistema faz hoje, e cobra que o artigo diga isso, e não o que o
 * sistema deveria fazer.
 */

const lerDoSrc = (...partes) => readFileSync(join(RAIZ_SRC, ...partes), "utf8");
const semComentario = (fonte) => fonte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

/**
 * Os cargos que leem a tabela lancamentos (onde mora o fiado), pelas policies
 * permissivas das migrations, na ordem em que rodam: a última definição de cada
 * policy vale, e a que foi apagada sai. As RESTRICTIVE só estreitam.
 */
function cargosQueLeemLancamentos() {
  const pasta = join(RAIZ_SRC, "..", "supabase", "migrations");
  const vivas = new Map();
  const comandos = /DROP POLICY IF EXISTS "([^"]+)" ON public\.lancamentos|CREATE POLICY "([^"]+)"\s+ON public\.lancamentos\s+(AS RESTRICTIVE\s+)?FOR (\w+)([\s\S]*?);/g;
  for (const nome of readdirSync(pasta).filter((n) => n.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(pasta, nome), "utf8").replace(/--[^\n]*/g, "");
    for (const m of sql.matchAll(comandos)) {
      if (m[1]) vivas.delete(m[1]);
      else vivas.set(m[2], { restritiva: Boolean(m[3]), comando: m[4], corpo: m[5] });
    }
  }
  const cargos = new Set();
  for (const p of vivas.values()) {
    if (p.restritiva || !["ALL", "SELECT"].includes(p.comando)) continue;
    const using = p.corpo.split(/WITH CHECK/)[0];
    for (const cargo of Object.keys(ROLES)) if (using.includes(`'${cargo}'`)) cargos.add(cargo);
  }
  return [...cargos].sort();
}

describe("manuais da parte 2, o que a revisão de segurança achou (ajuste 2 da rodada 228)", () => {
  it("o fiado é da gerência: para os outros cargos a ficha não mostra o que o cliente deve, e o manual diz", () => {
    const leem = cargosQueLeemLancamentos();
    expect(leem).toEqual(["admin", "gerente"]);
    const quem = textoDaSecao("financeiro-receber-o-fiado", "Quem confere o fiado");
    for (const cargo of leem) expect(quem, `cita ${ROLES[cargo].label}`).toContain(ROLES[cargo].label);
    expect(citacoes(quem)).toContain("Sem pendências");
    expect(telaDoArquivo("pages/mobile/modulos/clientes/ClientesModulo.jsx")).toContain("Em dia");
    expect(citacoes(textoDaSecao("financeiro-receber-o-fiado", "No celular"))).toContain("Em dia");
    expect(artigo("financeiro-receber-o-fiado").resumo).toMatch(/Gerente/);
  });

  // Rodada 281 (TD069): até aqui o teste cobrava o contrário, que a espera vivia
  // só na tela e o manual avisava para não recarregar nem sair.
  it("o pedido em espera fica guardado no celular: o manual diz por quanto tempo, e nenhum artigo diz que ele some", () => {
    const hook = semComentario(lerDoSrc("pages", "mobile", "hooks", "useMobilePage.js"));
    expect(hook).toContain("useEsperasGuardadas(currentUser)");
    expect(hook).not.toContain("const [esperas, setEsperas] = useState([]);");
    expect(semComentario(lerDoSrc("features", "comandas", "dados", "esperasGuardadas.js"))).toMatch(/localStorage/);
    const texto = textoDoArtigo(artigo("celular-pedidos-em-espera"));
    expect(texto).toMatch(/fica guardado no celular/i);
    expect(texto).toContain(`${HORAS_DE_VALIDADE} horas`);
    expect(texto).toMatch(/outra pessoa/i);
    expect(citacoes(texto)).toEqual(expect.arrayContaining(["Sair mesmo assim", "Revisar e enviar", "Sem internet, lançar pelo Wi-Fi do caixa"]));
    const doCelular = TEXTOS.filter(([onde]) => onde.startsWith("celular-")).map(([, t]) => t).join("\n");
    expect(doCelular).not.toMatch(/espera (não fica salvo|some)|pedido em espera some/i);
    expect(doCelular).not.toMatch(/não recarregue nem saia/i);
  });

  it("com a resposta direta desligada, o texto digitado mostra o Você quis dizer, e o manual diz isso", () => {
    expect(telaDoArquivo("features/jarvas/desktop/FalaDoJarvas.jsx")).toEqual(expect.arrayContaining([expect.stringContaining("Não era isso?")]));
    const citamNaoEraIsso = TEXTOS.filter(([, t]) => citacoes(t).includes("Não era isso?")).map(([onde]) => onde);
    expect(citamNaoEraIsso.length > 0, `citam “Não era isso?”: ${citamNaoEraIsso.join(", ")}`).toBe(RESPOSTA_DIRETA_LIGADA);
    const escrever = textoDaSecao("jarvas-escrever-a-pergunta", "Escrever");
    expect(citacoes(escrever)).toEqual(expect.arrayContaining(["Você quis dizer:", "Nenhuma destas, perguntar ao Jarvas"]));
    if (!RESPOSTA_DIRETA_LIGADA) expect(escrever).toMatch(/resposta direta[^.]*ainda não está ligada/);
    expect(escrever).not.toMatch(/Se houver mais de uma pergunta parecida/);
  });

  it("as abas do painel do Jarvas são citadas como a tela escreve", () => {
    const linha = lerDoSrc("components", "shared", "JarvasPanel.jsx").split("\n").find((l) => l.includes('["tutoriais",'));
    const abas = [...linha.matchAll(/\["\w+", "([^"]+)"\]/g)].map((m) => m[1]);
    expect(abas).toEqual(["Avisos", "Perguntar ao Jarvas", "Tutoriais"]);
    const citados = citacoes(JARVAS.map(textoDoArtigo).join("\n"));
    for (const aba of abas) expect(citados, `os manuais do Jarvas citam a aba “${aba}”`).toContain(aba);
  });

  // Rodada 280 (TD068): a exclusão virou a função do banco excluir_cliente, que
  // só a gerência ativa chama e que confere o fiado. O manual passou a dizer que
  // só a gerência exclui, e o que a ficha faz enquanto confere o fiado.
  it("excluir cliente: só a gerência, o banco confere, e o manual diz o que a ficha faz", () => {
    expect(lerDoSrc("features", "clientes", "desktop", "ClientesView.jsx")).toContain("podeExcluir={ehGerencia(currentUser)}");
    expect(semComentario(lerDoSrc("features", "clientes", "dados", "clientes.js"))).toContain('supabase.rpc("excluir_cliente", { p_cliente_id: id })');
    expect(lerDoSrc("..", "supabase", "migrations", "20270330_cliente_so_gerencia_exclui.sql")).toContain("IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN");
    expect(telaDoArquivo("features/clientes/desktop/ClienteDetalhe.jsx")).toContain("Entendi");
    const excluir = textoDaSecao("financeiro-cadastrar-cliente", "Excluir");
    expect(citacoes(excluir)).toEqual(expect.arrayContaining(["Excluir", "Sim, excluir", "Entendi"]));
    expect(excluir).toMatch(/Só o Gerente e o Administrador excluem cliente/);
    expect(excluir).toMatch(/travado[^.]*fiado/);
    expect(excluir).toMatch(/não deu para conferir o fiado/i);
    expect(excluir).toMatch(/data de nascimento/);
  });

  it("o documento do cliente: CPF escondido com o Ver da gerência, CNPJ inteiro para todos, e o CPF da nota inteiro", () => {
    expect(lerDoSrc("components", "shared", "DocumentoProtegido.jsx")).toContain("const aberto = ehCnpj || revelado;");
    expect(lerDoSrc("features", "pdv", "desktop", "ModalCpfNota.jsx")).toContain("formatarDocumento(cliente.documento, cliente.documento_tipo)");
    const texto = textoDoArtigo(artigo("financeiro-cadastrar-cliente"));
    expect(texto).not.toMatch(/veem o documento escondido/);
    expect(texto).toMatch(/CNPJ[^.]*inteiro para todos/);
    expect(citacoes(texto)).toEqual(expect.arrayContaining(["Ver", "CPF na nota fiscal"]));
  });

  it("a Maquininha só muda a cobrança com o adicional contratado, e o manual põe a condição", () => {
    expect(pixNaMaquininha({ tefLigado: false, metodosTef: ["pix"] })).toBe(false);
    expect(pixNaMaquininha({ tefLigado: true, metodosTef: ["pix"] })).toBe(true);
    expect(metodoBloqueadoSemRede("credito", { redeOnline: false, tefLigado: false, metodosTef: ["credito"] })).toBe(false);
    const s = artigo("configuracoes-formas-de-pagamento").secoes.find((x) => x.titulo === "Maquininha");
    const semCondicao = [...s.passos, s.dica ?? ""].filter((t) => /QR Code|internet/.test(t) && !/adicional/.test(t));
    expect(semCondicao).toEqual([]);
  });

  it("o botão do celular sem internet depende do endereço guardado, não de a ponte estar ligada agora", () => {
    expect(lerDoSrc("pages", "MobilePage.jsx")).toContain("redeOnline === false && ponteEndereco ?");
    const s = textoDaSecao("celular-sem-internet-ou-caixa-fechado", "Sem internet");
    expect(s).not.toMatch(/só aparece se o computador do caixa estiver/);
    expect(s).toMatch(/endereço/);
  });

  it("o Abrir caixa dos Primeiros passos na Frente de Caixa tem condição, e o manual diz qual", () => {
    expect(lerDoSrc("features", "configuracoes", "desktop", "PrimeirosPassos.jsx")).toContain('proximo?.chave !== "cardapio"');
    const comAbrir = artigo("relatorios-falta-configurar").secoes
      .flatMap((s) => [...s.passos, s.dica ?? ""])
      .filter((t) => citacoes(t).includes("Abrir caixa"));
    expect(comAbrir.length).toBeGreaterThan(0);
    for (const t of comAbrir) {
      expect(citacoes(t), t).toContain("Cadastrar o cardápio");
      expect(t).toMatch(/comanda aberta/);
    }
  });

  it("liberar Relatórios: o manual diz o que mais a permissão abre e sugere liberar só a pessoa", () => {
    const porRelatorio = [...ROTAS.matchAll(/telaDoApp\("([^"]+)", \w+, "relatorio"/g)].map((m) => m[1]).filter((t) => t !== "relatorio").sort();
    expect(porRelatorio).toEqual(["dashboard", "notas-fiscais"]);
    const nomes = { dashboard: "Painel", "notas-fiscais": SECOES_DA_GESTAO.find((s) => s.to === "/app/notas-fiscais").label };
    for (const [id, titulo] of ONDE_FALA_DO_CADEADO) {
      const s = textoDasSecoes(id, titulo);
      for (const tela of porRelatorio) expect(s, `${id}, ${titulo} cita ${nomes[tela]}`).toContain(nomes[tela]);
      expect(s, `${id}, ${titulo} diz do faturamento`).toMatch(/faturamento/);
      expect(s, `${id}, ${titulo} sugere a pessoa`).toMatch(/prefira/i);
    }
  });
});

// Rodada 318 (TD081, decisão do dono de 2026-12-29): a permissão que não serve ao
// cargo não é oferecida. O manual das permissões diz qual é, de quem é, e o que
// fazer para a pessoa cuidar do cardápio.
describe("manuais da equipe, o Cadastro de produtos é da gerência (rodada 318)", () => {
  const rotulo = PERMISSION_LABELS.produtos;

  it("mudar o cargo e a exceção da pessoa: o manual diz que a opção não aparece para o Caixa nem para o Garçom", () => {
    const deFora = Object.keys(ROLES).filter((cargo) => !permissaoServeAoCargo(cargo, "produtos")).map((cargo) => ROLES[cargo].label);
    expect(deFora.sort()).toEqual(["Caixa", "Garçom"]);
    for (const [id, titulo] of [["equipe-permissoes-por-cargo", "Mudar um acesso do cargo"], ["equipe-excecao-por-funcionario", "Abrir a exceção"]]) {
      const frase = textoDaSecao(id, titulo).split("\n").find((t) => citacoes(t).includes(rotulo));
      expect(frase, `${id} cita “${rotulo}”`).toBeTruthy();
      for (const cargo of [...deFora, "Gerente", "Administrador"]) expect(frase, `${id} diz do ${cargo}`).toContain(cargo);
    }
    expect(textoDaSecao("equipe-excecao-por-funcionario", "Abrir a exceção")).toMatch(/mude o cargo/i);
  });

  it("o que cada cargo vê: mudar preço e cardápio não é do Caixa nem do Garçom, que veem o preço onde lançam o pedido", () => {
    for (const titulo of ["Garçom", "Caixa"]) {
      const texto = textoDaSecao("equipe-o-que-cada-cargo-ve", titulo);
      expect(texto, titulo).toMatch(/preço/);
      expect(texto, titulo).toMatch(/[Mm]udar preço e cardápio é do Gerente e do Administrador/);
    }
  });
});

// Rodada 319 (TD113, decisão do dono de 2026-12-30): some das telas de permissão o que
// não funciona para o cargo. O manual diz, cargo por cargo, o que não aparece e o que
// fazer com quem precisa daquilo, pela mesma regra da tela.
describe("manuais da equipe, só é oferecido o que funciona para o cargo (rodada 319)", () => {
  const deAlguns = PERMISSION_KEYS.filter((key) => quemPodeTer(key));
  const linhaQueCita = (id, titulo, rotulo) => textoDaSecao(id, titulo).split("\n").filter((t) => citacoes(t).includes(rotulo));

  it("mudar o cargo e a exceção da pessoa: para cada acesso sem quadrinho, a frase diz quem não tem e quem tem", () => {
    expect(deAlguns).toHaveLength(7);
    for (const [id, titulo] of [["equipe-permissoes-por-cargo", "Mudar um acesso do cargo"], ["equipe-excecao-por-funcionario", "Abrir a exceção"]]) {
      for (const key of deAlguns) {
        const deFora = Object.keys(ROLES).filter((cargo) => !permissaoServeAoCargo(cargo, key)).map((cargo) => ROLES[cargo].label);
        const doLado = Object.keys(ROLES).filter((cargo) => permissaoServeAoCargo(cargo, key)).map((cargo) => ROLES[cargo].label);
        const frases = linhaQueCita(id, titulo, PERMISSION_LABELS[key]).filter((t) => /só (têm|aparecem)/.test(t));
        expect(frases, `${id} explica “${PERMISSION_LABELS[key]}” uma vez`).toHaveLength(1);
        const [so, naoTem] = frases[0].split(". ");
        for (const cargo of doLado) expect(so, `${id}, ${key}: ${cargo} tem`).toContain(cargo);
        for (const cargo of deFora) {
          expect(so, `${id}, ${key}: ${cargo} não tem`).not.toContain(cargo);
          expect(naoTem, `${id}, ${key}: diz que ${cargo} não tem`).toContain(cargo);
        }
      }
    }
  });

  it("transferir itens vem com a Frente de Caixa, e nenhum manual manda procurar um acesso separado", () => {
    expect(textoDaSecao("equipe-permissoes-por-cargo", "Mudar um acesso do cargo")).toMatch(/Passar itens de uma comanda para outra vem junto com a “Frente de Caixa \(PDV\)”/);
    expect(TEXTOS.filter(([, t]) => /Transferir comandas/.test(t))).toEqual([]);
  });

  it("o que cada cargo vê: o garçom e o caixa leem o que não pode ser ligado para eles", () => {
    const NO_TEXTO = { ...PERMISSION_LABELS, pdv: "Frente de Caixa", configuracoes: "Configurações" };
    for (const [cargo, titulo] of [["garcom", "Garçom"], ["caixa", "Caixa"]]) {
      const frase = textoDaSecao("equipe-o-que-cada-cargo-ve", titulo).split("\n").find((t) => /não têm como ser ligad/.test(t));
      expect(frase, titulo).toBeTruthy();
      for (const key of PERMISSION_KEYS) {
        expect(citacoes(frase).includes(NO_TEXTO[key]), `${titulo}: ${NO_TEXTO[key]}`).toBe(!permissaoServeAoCargo(cargo, key));
      }
      expect(frase, titulo).toMatch(/mude o cargo/);
    }
  });

  it("Configurações: só o Gerente pode ganhar o acesso, e o artigo dos Feedbacks diz isso", () => {
    expect(quemPodeTer("configuracoes")).toBe("gerente e administrador");
    expect(textoDaSecao("equipe-criar-usuario", "Onde fica")).toMatch(/só o Gerente pode ganhar esse acesso/);
    const dica = TEXTOS.map(([, t]) => t).find((t) => t.startsWith("A tela abre para quem tem a permissão Configurações, de fábrica o Administrador."));
    expect(dica).toMatch(/Além dele, só o Gerente pode ter essa permissão\./);
  });
});

// Rodada 341 (pedido do dono de 2026-12-30): os manuais abrem para toda a equipe, cada cargo só
// com os dele. O conteúdo diz onde eles ficam, e o que saiu do artigo de um cargo porque é
// trabalho de outro virou a frase que diz a quem chamar.
describe("manuais por cargo, o que o texto diz (rodada 341)", () => {
  it("o que cada cargo vê: onde ficam os manuais, no computador e no celular, e quem lê o quê", () => {
    const secao = textoDaSecao("equipe-o-que-cada-cargo-ve", "Os manuais de cada cargo");
    expect(citacoes(secao)).toEqual(expect.arrayContaining(["Manuais", "Mais"]));
    expect(secao).toMatch(/pé do menu do computador/);
    expect(secao).toMatch(/O Garçom lê só os do Garçom, e o Caixa lê só os do Caixa/);
    // Os dois lugares de que o texto fala existem.
    expect(lerDoSrc("components", "desktop", "Sidebar.jsx")).toContain('to="/app/manuais"');
    expect(lerDoSrc("pages", "mobile", "pagina", "apoio.jsx")).toContain('chave: "manuais"');
  });

  it("a ficha do cliente avisa quem não é da gerência que o fiado e a exclusão não são dele", () => {
    const ficha = textoDaSecao("financeiro-cadastrar-cliente", "O que a ficha mostra");
    expect(citacoes(ficha)).toEqual(expect.arrayContaining(["Saldo de fiado", "Sem pendências", "Em dia"]));
    expect(ficha).toMatch(/mesmo quando o cliente tem conta em aberto/);
    expect(ficha).toMatch(/Excluir cliente também é do Gerente e do Administrador/);
  });

  it("o caixa sabe a quem pedir o cancelamento do delivery, e como dizer o preço da entrega", () => {
    expect(textoDaSecao("delivery-atender-os-pedidos", "Andar com o pedido")).toMatch(/Cancelar é do Gerente e do Administrador: chame um deles/);
    expect(citacoes(textoDaSecao("delivery-atender-os-pedidos", "Dizer ao cliente quanto fica a entrega"))).toEqual(["Delivery", "Ver cardápio do cliente", "Ir para a entrega"]);
  });

  // Ajuste da revisão: sem a seção "Ligar", que é da gerência, o caixa lia "a chave desligada"
  // sem saber que chave é nem de quem ela é.
  it("o caixa sabe que chave é a do agendamento, e de quem ela é, antes de ler o que muda com ela", () => {
    const passos = textoDaSecao("delivery-agendar-com-a-loja-fechada", "O que o cliente vê").split("\n");
    const explica = passos.findIndex((p) => p.includes("Quem liga a chave “Agendar com a loja fechada” é a gerência."));
    expect(explica).toBeGreaterThanOrEqual(0);
    expect(explica).toBeLessThan(passos.findIndex((p) => /com a chave (ligada|desligada)/i.test(p)));
  });

  it("quem lê sobre os manuais de cada cargo não recebe a ordem de ligar acesso, que é do Administrador", () => {
    const secao = textoDaSecao("equipe-o-que-cada-cargo-ve", "Os manuais de cada cargo");
    expect(secao).toMatch(/Quando o Administrador liga o acesso, o manual aparece junto\./);
    expect(secao).not.toMatch(/Ligue o acesso/);
  });

  // Ajuste da revisão: estes três artigos terminam na versão do celular, e estas partes ela não tem.
  // O aviso de pedido novo entrou na integração: no celular o som é ligado por outra faixa.
  it("a parte que a versão do celular não tem diz que é no computador", () => {
    expect(textoDaSecao("delivery-atender-os-pedidos", "Dizer ao cliente quanto fica a entrega")).toMatch(/No computador, no alto da tela “Delivery”, toque em “Ver cardápio do cliente”/);
    const aviso = textoDaSecao("delivery-atender-os-pedidos", "Ouvir o aviso de pedido novo");
    expect(aviso).toMatch(/No computador, na aba “Pedidos”, toque em “Ativar avisos”/);
    expect(aviso).toMatch(/Para o alerta aparecer no computador mesmo com outra janela na frente, toque em “Permitir alerta do sistema”/);
    expect(aviso).toMatch(/No celular, se aparecer “Ativar som dos pedidos”, toque nele/);
    expect(textoDaSecao("delivery-horario-automatico", "Cardápio online sempre em dia")).toMatch(/As duas chaves ficam só no computador\./);
    const cozinha = COZINHA.find((a) => a.id === "cozinha-painel-de-producao").secoes.find((x) => x.titulo === "Imprimir a via de produção");
    expect(cozinha.passos[0]).toMatch(/^No computador, toque no ícone da impressora/);
    // E a versão do celular de cada uma continua sem ela: se ganhar, o manual muda junto.
    expect(lerDoSrc("pages", "mobile", "modulos", "delivery", "DeliveryModulo.jsx")).not.toMatch(/Ver cardápio do cliente|Ativar avisos|Permitir alerta do sistema/);
    expect(lerDoSrc("pages", "mobile", "modulos", "configuracoes", "SecaoDelivery.jsx")).not.toContain("Publicar produto novo automaticamente");
    expect(lerDoSrc("pages", "mobile", "modulos", "cozinha", "CozinhaModulo.jsx")).not.toContain("Imprimir via de produção");
  });
});
