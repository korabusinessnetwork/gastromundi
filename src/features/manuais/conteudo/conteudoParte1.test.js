import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, sep } from "path";
import { parse } from "@babel/parser";
import MODULOS from "@/constants/modulos";
import { PERMISSION_LABELS, permissaoServeAoCargo } from "@/constants/roles";
import { SECOES as SECOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import { MANUAIS as CAIXA } from "./caixa";
import { MANUAIS as VENDAS } from "./vendas";
import { MANUAIS as CARDAPIO } from "./cardapio";
import { MANUAIS as ESTOQUE } from "./estoque";
import { MANUAIS as COZINHA } from "./cozinha";

/**
 * Conteúdo dos manuais, parte 1 (rodada 227): caixa, vendas, cardápio,
 * estoque e cozinha.
 *
 * O que mais importa num manual é ser certo. Cada nome de botão, aba ou campo
 * entre aspas curvas tem de existir, igual, no código das telas; quem renomear
 * um botão quebra este teste e corrige o manual junto. A busca lê a árvore de
 * sintaxe dos arquivos de src/, como os guardas do projeto, sem os comentários,
 * e deixa de fora os próprios manuais, os testes, o site e o Console da Kora
 * (as notas de atualização citam botões, mas não são tela).
 *
 * Limite: o teste prova que o nome existe, e não que a tela ainda funciona como
 * o artigo diz. Mudou o comportamento de uma tela, releia o artigo dela;
 * ACOES_PRINCIPAIS guarda o mínimo que cada artigo de tela mudada tem de citar.
 */

const POR_ARQUIVO = {
  caixa: CAIXA,
  vendas: VENDAS,
  cardapio: CARDAPIO,
  estoque: ESTOQUE,
  cozinha: COZINHA,
};
const AREAS_DESTA_FRENTE = Object.keys(POR_ARQUIVO);
const TODOS = Object.values(POR_ARQUIVO).flat();
const VALORES_MODULO = new Set(Object.values(MODULOS));

const RAIZ_SRC = join(__dirname, "../../..");
const PASTA_MANUAIS = join(RAIZ_SRC, "features", "manuais");
// Pastas e arquivos que descrevem o sistema em vez de desenhar a tela: um nome
// escrito neles não prova que o botão existe (a mesma ideia do guarda da 226).
const FORA_DA_BUSCA = [
  join(RAIZ_SRC, "features", "apex"),
  join(RAIZ_SRC, "features", "console"),
  join(RAIZ_SRC, "pages", "apex"),
  join(RAIZ_SRC, "test"),
  PASTA_MANUAIS,
];
const ARQUIVOS_FORA = [join(RAIZ_SRC, "features", "jarvas", "regras", "respostasProntas.js")];

const juntarEspacos = (texto) => texto.replace(/\s+/g, " ");

function visitar(no, aoVisitar) {
  if (!no || typeof no !== "object") return;
  if (Array.isArray(no)) {
    no.forEach((filho) => visitar(filho, aoVisitar));
    return;
  }
  if (typeof no.type !== "string") return;
  aoVisitar(no);
  for (const chave of Object.keys(no)) {
    if (chave === "loc" || chave.endsWith("Comments")) continue;
    visitar(no[chave], aoVisitar);
  }
}

/**
 * Todo texto que chega na tela, sem comentário: texto JSX, string e pedaço de
 * template, com os espaços juntados. Lê a árvore de sintaxe, e não o texto cru
 * (ajuste 1 da revisão): um botão renomeado cujo nome antigo sobreviva num
 * comentário não pode continuar valendo. Um corte por expressão regular não
 * serve, porque "image/*" dentro de uma string abriria um comentário falso.
 */
function textosDaFonte(fonte) {
  const textos = [];
  visitar(parse(fonte, { sourceType: "module", plugins: ["jsx"] }).program, (no) => {
    if (no.type === "JSXText" || no.type === "StringLiteral") textos.push(juntarEspacos(no.value));
    else if (no.type === "TemplateElement") textos.push(juntarEspacos(no.value.cooked ?? no.value.raw));
  });
  return textos;
}

function lerTelas(dir = RAIZ_SRC, saida = []) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (FORA_DA_BUSCA.some((fora) => caminho === fora || caminho.startsWith(fora + sep))) continue;
      lerTelas(caminho, saida);
    } else if (/\.jsx?$/.test(nome) && !/\.test\./.test(nome) && !ARQUIVOS_FORA.includes(caminho)) {
      saida.push(...textosDaFonte(readFileSync(caminho, "utf8")));
    }
  }
  return saida;
}

// Cada texto numa linha: o nome não casa por cima da divisa entre dois textos.
let telasLidas = null;
const textoDasTelas = () => (telasLidas ??= lerTelas().join("\n"));

// O nome inteiro, sem letra nem número colado antes ou depois: "Retirar"
// dentro de "Retirada" não conta.
function apareceInteiro(texto, nome) {
  const escapado = nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapado}(?![\\p{L}\\p{N}])`, "u").test(texto);
}

/** Todo texto que a pessoa lê no artigo. */
function textosDoArtigo(artigo) {
  const textos = [artigo.titulo, artigo.resumo];
  if (artigo.tela) textos.push(artigo.tela.rotulo);
  for (const secao of artigo.secoes) {
    textos.push(secao.titulo, ...secao.passos);
    if (secao.dica !== undefined) textos.push(secao.dica);
  }
  return textos;
}

function nomesCitados(artigo) {
  return textosDoArtigo(artigo).flatMap((texto) => [...texto.matchAll(/“([^”]+)”/g)].map((m) => m[1]));
}

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;

/**
 * O que cada artigo não pode deixar de citar (ajuste 1 da revisão). A conferência
 * dos nomes prova que o botão existe, não que o artigo ensina a usá-lo: quando as
 * rodadas 230 a 236 mudaram o pagamento, o cardápio, a cozinha, a nota de entrada
 * e o caixa fechado, todos os nomes antigos continuaram existindo e o teste ficou
 * verde com o artigo ensinando errado. Esta lista guarda a ação principal de cada
 * tela que mudou; quem mexer na tela relê o artigo e acerta a lista junto.
 */
const ACOES_PRINCIPAIS = {
  "caixa-abrir": ["Abrir Caixa", "Abrir caixa", "Primeiros passos"],
  "caixa-fechar": ["Fechar Caixa", "Confirmar Fechamento", "Delivery", "Faltam as vendas de hoje nesta tela"],
  "caixa-sem-internet": [
    "Faltam as vendas de hoje nesta tela", "Recarregar", "Tentar de novo", "Enviar sem o cliente", "Sim, enviar", "Enviar com este cliente", "Voltar",
    "Um pedido não entrou na comanda", "Lançar de novo", "Descartar", "Sim, descartar",
  ],
  "vendas-receber": ["Receber", "Recebi o Pix de", "Copiar código", "Mostrar QR Code de"],
  "vendas-buscar-produto": ["Acabou", "Fora da venda"],
  "cardapio-tirar-do-cardapio": ["Desabilitado", "Acabou", "Voltou"],
  "cozinha-painel-de-producao": [
    "Iniciar Preparo", "Marcar Pronto", "Acabou?", "Acabou, só hoje", "Acabou, até eu avisar", "Acabou hoje", "Voltou",
  ],
  "estoque-importar-nota-xml": ["Confirmar Importação", "O que mudou de preço nesta nota", "Atualizar o custo"],
  "estoque-ficha-tecnica": ["Nova Ficha", "Última compra em"],
};

describe("as ferramentas do teste", () => {
  it("o texto das telas deixa o comentário de fora e junta os espaços", () => {
    const fonte = `
      // “Botão do comentário” só no comentário de linha
      /* Botão do bloco */
      export const ACEITA = "image/*";
      export function Tela({ valor }) {
        return (
          <div>
            {/* Botão do JSX */}
            <button title="Dica do botão">Salvar
              tudo</button>
            {\`Recebi o Pix de \${valor}\`}
          </div>
        );
      }
      export const FIM = "Depois do asterisco";
    `;
    const textos = textosDaFonte(fonte).join("\n");
    for (const naTela of ["Salvar tudo", "Dica do botão", "Recebi o Pix de", "image/*", "Depois do asterisco"]) {
      expect(apareceInteiro(textos, naTela), naTela).toBe(true);
    }
    for (const soEmComentario of ["Botão do comentário", "Botão do bloco", "Botão do JSX"]) {
      expect(apareceInteiro(textos, soEmComentario), soEmComentario).toBe(false);
    }
  });
});

describe("formato dos manuais da parte 1", () => {
  it("tem artigos de todas as áreas desta frente", () => {
    for (const area of AREAS_DESTA_FRENTE) {
      expect(POR_ARQUIVO[area].length, area).toBeGreaterThan(0);
    }
    expect(TODOS.length).toBeGreaterThanOrEqual(30);
  });

  it("cada arquivo só tem artigos da própria área, com o id prefixado por ela", () => {
    for (const [area, artigos] of Object.entries(POR_ARQUIVO)) {
      for (const artigo of artigos) {
        expect(artigo.area, artigo.id).toBe(area);
        expect(artigo.id.startsWith(`${area}-`), artigo.id).toBe(true);
      }
    }
  });

  it("os ids são únicos e em kebab-case", () => {
    const ids = TODOS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("título e resumo preenchidos, módulo nulo ou um código de MODULOS", () => {
    for (const artigo of TODOS) {
      expect(typeof artigo.titulo === "string" && artigo.titulo.trim().length > 0, artigo.id).toBe(true);
      expect(typeof artigo.resumo === "string" && artigo.resumo.trim().length > 0, artigo.id).toBe(true);
      expect(artigo.modulo === null || VALORES_MODULO.has(artigo.modulo), artigo.id).toBe(true);
    }
  });

  it("a tela é nula ou tem rótulo e uma rota que existe no app do estabelecimento", () => {
    const rotas = readFileSync(join(RAIZ_SRC, "app", "rotas", "estabelecimento.jsx"), "utf8");
    for (const artigo of TODOS) {
      if (artigo.tela === null) continue;
      // secao: a seção da Gestão que o botão abre (integração das rodadas 226 a 228).
      const chaves = artigo.tela.rota === "/app/admin" ? ["rota", "rotulo", "secao"] : ["rota", "rotulo"];
      expect(Object.keys(artigo.tela).sort(), artigo.id).toEqual(chaves);
      expect(artigo.tela.rotulo.trim().length, artigo.id).toBeGreaterThan(0);
      const rota = artigo.tela.rota.match(/^\/app\/([a-z-]+)$/);
      expect(rota, artigo.id).not.toBeNull();
      expect(rotas.includes(`telaDoApp("${rota[1]}",`), artigo.id).toBe(true);
    }
  });

  it("toda seção tem título e passos não vazios, e a dica, quando existe, é texto", () => {
    for (const artigo of TODOS) {
      expect(Array.isArray(artigo.secoes) && artigo.secoes.length > 0, artigo.id).toBe(true);
      for (const secao of artigo.secoes) {
        expect(secao.titulo.trim().length, artigo.id).toBeGreaterThan(0);
        expect(secao.passos.length, `${artigo.id}: ${secao.titulo}`).toBeGreaterThan(0);
        for (const passo of secao.passos) {
          expect(typeof passo === "string" && passo.trim().length > 0, `${artigo.id}: ${secao.titulo}`).toBe(true);
        }
        if (secao.dica !== undefined) {
          expect(typeof secao.dica === "string" && secao.dica.trim().length > 0, `${artigo.id}: ${secao.titulo}`).toBe(true);
        }
      }
    }
  });
});

describe("texto dos manuais da parte 1", () => {
  it("cada nome entre aspas curvas existe, igual, no código das telas", () => {
    const telas = textoDasTelas();
    const citados = [...new Set(TODOS.flatMap(nomesCitados))];
    expect(citados.length).toBeGreaterThanOrEqual(150);
    const ausentes = citados.filter((nome) => !apareceInteiro(telas, nome));
    expect(ausentes).toEqual([]);
  });

  it("cada artigo cita a ação principal da tela dele", () => {
    const porId = Object.fromEntries(TODOS.map((a) => [a.id, a]));
    const faltando = Object.entries(ACOES_PRINCIPAIS).flatMap(([id, nomes]) => {
      expect(porId[id], id).toBeDefined();
      const citados = new Set(nomesCitados(porId[id]));
      return nomes.filter((nome) => !citados.has(nome)).map((nome) => `${id}: ${nome}`);
    });
    expect(faltando).toEqual([]);
  });

  it("o rótulo da tela de cada artigo também existe no código das telas", () => {
    const telas = textoDasTelas();
    const ausentes = TODOS.filter((a) => a.tela && !apareceInteiro(telas, a.tela.rotulo)).map((a) => a.id);
    expect(ausentes).toEqual([]);
  });

  it("as aspas curvas abrem e fecham", () => {
    for (const artigo of TODOS) {
      for (const texto of textosDoArtigo(artigo)) {
        const abre = (texto.match(/“/g) ?? []).length;
        const fecha = (texto.match(/”/g) ?? []).length;
        expect(abre, `${artigo.id}: ${texto}`).toBe(fecha);
        expect(texto, artigo.id).not.toMatch(/"/);
      }
    }
  });

  it("sem travessão, sem emoji e sem marca de estabelecimento", () => {
    for (const artigo of TODOS) {
      for (const texto of textosDoArtigo(artigo)) {
        expect(texto, artigo.id).not.toMatch(/[—–]/);
        expect(texto, artigo.id).not.toMatch(EMOJI);
        expect(texto, artigo.id).not.toMatch(/GastroMundi|Kora/i);
      }
    }
  });
});

/*
 * Ajuste 2 da revisão da rodada 280: o Gerente passou a abrir a Gestão (com
 * Financeiro ou Relatórios), e as seções de dentro dela que gravam nos
 * cadastros pedem Configurações, de fábrica só o Administrador. O artigo que
 * manda o Gerente tocar numa dessas seções sem dizer a permissão deixa ele
 * procurando um botão que não aparece. A mesma conferência da parte 2
 * (conteudoParte2.test.js, ajuste 1), aqui para caixa, vendas, cardápio,
 * estoque e cozinha.
 */
describe("manuais da parte 1, as seções da Gestão com permissão própria", () => {
  const SECOES_DENTRO_COM_PERMISSAO = SECOES_DA_GESTAO.filter((s) => s.perm && !s.to);

  it("o artigo que manda a uma dessas seções diz a permissão que ela pede", () => {
    expect(SECOES_DENTRO_COM_PERMISSAO.map((s) => s.id).sort()).toEqual(["compras", "fichas", "fornecedores", "impostos", "notas_fiscais"]);
    const semPermissao = [];
    for (const a of TODOS) {
      const citados = nomesCitados(a);
      const texto = textosDoArtigo(a).join("\n");
      for (const s of SECOES_DENTRO_COM_PERMISSAO) {
        if (citados.includes(s.label) && !texto.includes(`permissão ${PERMISSION_LABELS[s.perm]}`)) semPermissao.push(`${a.id}: “${s.label}”`);
      }
    }
    expect(semPermissao).toEqual([]);
  });
});

// Rodada 318 (TD081): o Cadastro de produtos é do gerente e do administrador, e o
// administrador não o libera mais para os outros cargos. O manual diz de quem é, e
// por onde o caixa e o garçom veem o preço e avisam que o prato voltou.
describe("manuais do cardápio, de quem é o Cadastro de produtos (rodada 318)", () => {
  const secao = (id, titulo) => {
    const s = CARDAPIO.find((a) => a.id === id).secoes.find((x) => x.titulo === titulo);
    return [...s.passos, s.dica ?? ""].join("\n");
  };

  it("quem cadastra: a gerência, e o caixa e o garçom veem o preço onde lançam o pedido", () => {
    for (const cargo of ["caixa", "garcom"]) expect(permissaoServeAoCargo(cargo, "produtos"), cargo).toBe(false);
    const texto = secao("cardapio-cadastrar-produto", "Cadastrar");
    expect(texto).toMatch(/A tela “Cadastro Produtos” é do gerente e do administrador/);
    expect(texto).toMatch(/caixa e o garçom veem o preço na Frente de Caixa e na aba “Pedido” do celular/);
  });

  it("o Voltou do caixa e do garçom é na Cozinha", () => {
    const texto = secao("cardapio-tirar-do-cardapio", "Quando o selo mostra “Acabou”");
    expect(texto).toMatch(/caixa e o garçom avisam que voltou pela “Cozinha”/);
  });

  // Ajuste 1 da revisão: a Cozinha não está no menu do computador (pedido do dono,
  // conferido em permissoesQueOCargoUsa.test.jsx). Quem só usa o computador lia
  // "no celular, em Mais" e ficava sem saber por onde.
  it("no computador, o manual diz que a Cozinha não fica no menu e quem toca em Voltou", () => {
    const texto = secao("cardapio-tirar-do-cardapio", "Quando o selo mostra “Acabou”");
    expect(texto).toMatch(/No computador, a “Cozinha” não fica no menu/);
    expect(texto).toMatch(/quem toca em “Voltou” é a gerência, nesta tela, ou quem está com a “Cozinha” aberta/);
  });
});
