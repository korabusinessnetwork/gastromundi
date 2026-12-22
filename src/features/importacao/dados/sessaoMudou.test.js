// Ajuste da revisão da rodada 235: a importação grava em lotes, e a pessoa pode
// sair no meio. O resto da planilha iria com o login de quem entrou depois, e os
// clientes de um estabelecimento apareceriam no outro.
import { describe, it, expect, vi, beforeEach } from "vitest";

const banco = vi.hoisted(() => ({ gravacoes: [], semAFuncao: false }));
vi.mock("@/lib/supabase", () => {
  const gravar = (oQue) => {
    const pronto = { eq: () => pronto, then: (ok, falha) => { banco.gravacoes.push(oQue); return Promise.resolve({ data: null, error: null }).then(ok, falha); } };
    return pronto;
  };
  return {
    supabase: {
      from: (tabela) => ({
        insert: (linhas) => gravar(`insert ${tabela} ${linhas.length}`),
        update: () => gravar(`update ${tabela}`),
        upsert: (linhas) => gravar(`upsert ${tabela} ${linhas.length}`),
      }),
      rpc: (nome, { p_itens: itens }) => {
        banco.gravacoes.push(`${nome} ${itens.length}`);
        return Promise.resolve({ data: null, error: banco.semAFuncao ? { code: "PGRST202", message: "função ausente" } : null });
      },
    },
  };
});

import { aplicarImportacaoClientes } from "./clientes";
import { aplicarImportacaoProdutos } from "./produtos";
import { aplicarImportacaoEstoque } from "./estoque";
import { TAMANHO_LOTE } from "../regras/plano";

const varios = (quantos, item) => Array.from({ length: quantos }, (_, i) => item(i));
const criar = varios(TAMANHO_LOTE + 5, (i) => ({ nome: `Item ${i}`, telefone: String(i), preco: 1, categoria: "A", ativo: true }));
const atualizar = varios(3, (i) => ({ id: i, nome: `Velho ${i}`, changes: { nome: "Novo" } }));
const definir = varios(TAMANHO_LOTE + 5, (i) => ({ produto_id: i, nome: `P${i}`, quantidade: 1, minimo: 1 }));
/** Continua por `vezes` perguntas; na seguinte, outra pessoa já entrou. */
const continuarPor = (vezes) => { let n = 0; return () => { n += 1; return n <= vezes; }; };

beforeEach(() => { banco.gravacoes = []; banco.semAFuncao = false; });

describe("a importação para quando a sessão muda", () => {
  it("clientes: não grava o lote seguinte, diz quantos entraram e por que parou", async () => {
    const r = await aplicarImportacaoClientes({ criar, atualizar }, null, "ana", continuarPor(1));
    expect(banco.gravacoes).toEqual([`insert clientes ${TAMANHO_LOTE}`]);
    expect(r).toMatchObject({ criados: TAMANHO_LOTE, atualizados: 0, error: { code: "sessao_mudou" } });
    expect(r.error.message).toMatch(/importação parou porque a sessão mudou/i);
  });

  it("produtos: confere também antes de cada atualização", async () => {
    const r = await aplicarImportacaoProdutos({ criar: [], atualizar }, null, continuarPor(2));
    expect(banco.gravacoes).toEqual(["update products", "update products"]);
    expect(r).toMatchObject({ criados: 0, atualizados: 2, error: { code: "sessao_mudou" } });
  });

  it("clientes: a mudança entre os lotes e as atualizações também para", async () => {
    const r = await aplicarImportacaoClientes({ criar: criar.slice(0, 2), atualizar }, null, "ana", continuarPor(1));
    expect(banco.gravacoes).toEqual(["insert clientes 2"]);
    expect(r).toMatchObject({ criados: 2, atualizados: 0, error: { code: "sessao_mudou" } });
  });

  it("estoque: para entre os lotes, e também antes do caminho de reserva", async () => {
    const r = await aplicarImportacaoEstoque({ definir }, null, continuarPor(1));
    expect(banco.gravacoes).toEqual([`importar_estoque ${TAMANHO_LOTE}`]);
    expect(r).toMatchObject({ definidos: TAMANHO_LOTE, error: { code: "sessao_mudou" } });

    banco.gravacoes = [];
    banco.semAFuncao = true;
    const semFuncao = await aplicarImportacaoEstoque({ definir }, null, continuarPor(1));
    expect(banco.gravacoes).toEqual([`importar_estoque ${TAMANHO_LOTE}`]);
    expect(semFuncao).toMatchObject({ definidos: 0, error: { code: "sessao_mudou" } });
  });

  it("sem ninguém sair, importa tudo", async () => {
    const r = await aplicarImportacaoClientes({ criar, atualizar }, null, "ana", () => true);
    expect(r).toEqual({ criados: criar.length, atualizados: 3, error: null });
  });
});
