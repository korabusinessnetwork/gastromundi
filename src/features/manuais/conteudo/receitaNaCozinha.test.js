// Rodada 346: a cozinha lê a Ficha Técnica. O manual da cozinha ensina a achar a
// receita, o da Ficha Técnica avisa a gerência do que a cozinha vê, e nenhum dos
// dois promete o que a tela não faz.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MANUAIS as COZINHA } from "./cozinha";
import { MANUAIS as ESTOQUE } from "./estoque";

const artigo = (lista, id) => lista.find((a) => a.id === id);
const textoDe = (secoes) => secoes.flatMap((s) => [...s.passos, s.dica ?? ""]).join("\n");
const lerDoSrc = (...partes) => readFileSync(join(process.cwd(), "src", ...partes), "utf8");

describe("a receita na cozinha, nos manuais", () => {
  const painel = artigo(COZINHA, "cozinha-painel-de-producao");

  it("o painel de produção tem a seção da receita: onde tocar, o que aparece e o que quer dizer não ter o botão", () => {
    expect(painel.resumo).toMatch(/receita/);
    const titulos = painel.secoes.map((s) => s.titulo);
    expect(titulos.indexOf("Ver a receita do prato")).toBe(titulos.indexOf("Preparar os pedidos") + 1);
    const secao = textoDe(painel.secoes.filter((s) => s.titulo === "Ver a receita do prato"));
    expect(secao).toMatch(/Toque em “Receita”, ao lado do item/);
    expect(secao).toMatch(/quanto rende, os ingredientes com as quantidades e o modo de preparo/);
    expect(secao).toMatch(/As quantidades são da receita inteira, e não do pedido/);
    expect(secao).toMatch(/O combo mostra a receita de cada prato dele/);
    expect(secao).toMatch(/O item sem “Receita” não tem ficha técnica\. Quem monta a ficha é a gerência\./);
    // Um lugar só: os passos de preparar o pedido não repetem.
    expect(textoDe(painel.secoes.filter((s) => s.titulo === "Preparar os pedidos"))).not.toMatch(/receita/i);
    // É a frase da janela.
    expect(lerDoSrc("features", "cozinha", "componentes", "JanelaReceita.jsx")).toContain("As quantidades são da receita inteira.");
  });

  it("no celular, diz em que etapas ela aparece", () => {
    expect(textoDe([painel.secoes.find((s) => s.titulo === "No celular")])).toMatch(/A “Receita” e o aviso de que acabou funcionam igual nos pedidos da “Fila” e em “Em preparo”/);
  });

  it("o manual da Ficha Técnica avisa a gerência: a cozinha lê tudo menos os custos, inclusive o modo de preparo", () => {
    const ficha = textoDe(artigo(ESTOQUE, "estoque-ficha-tecnica").secoes);
    expect(ficha).toMatch(/Quem tem a permissão Cozinha lê esta ficha na tela “Cozinha”, sem os custos/);
    expect(ficha).toMatch(/O que você escrever no modo de preparo aparece para a cozinha\./);
    // A tela da cozinha lê uma vez, ao abrir.
    expect(ficha).toMatch(/A mudança aparece lá quando a tela é aberta de novo\./);
  });
});
