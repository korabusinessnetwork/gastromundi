import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, sep } from "path";
import MODULOS from "@/constants/modulos";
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
 * um botão quebra este teste e corrige o manual junto. A busca lê os arquivos
 * de src/ com readFileSync, como os guardas do projeto, e deixa de fora os
 * próprios manuais, os testes, o site e o Console da Kora (as notas de
 * atualização citam botões, mas não são tela).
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
const FORA_DA_BUSCA = [join(RAIZ_SRC, "features", "apex"), join(RAIZ_SRC, "features", "console"), PASTA_MANUAIS];

function textoDasTelas(dir = RAIZ_SRC, saida = []) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (FORA_DA_BUSCA.some((fora) => caminho === fora || caminho.startsWith(fora + sep))) continue;
      textoDasTelas(caminho, saida);
    } else if (/\.(jsx?|tsx?)$/.test(nome) && !/\.test\./.test(nome)) {
      saida.push(readFileSync(caminho, "utf8"));
    }
  }
  return saida;
}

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
      expect(Object.keys(artigo.tela).sort(), artigo.id).toEqual(["rota", "rotulo"]);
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
    const telas = textoDasTelas().join("\n");
    const citados = [...new Set(TODOS.flatMap(nomesCitados))];
    expect(citados.length).toBeGreaterThanOrEqual(150);
    const ausentes = citados.filter((nome) => !apareceInteiro(telas, nome));
    expect(ausentes).toEqual([]);
  });

  it("o rótulo da tela de cada artigo também existe no código das telas", () => {
    const telas = textoDasTelas().join("\n");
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
