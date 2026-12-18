import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSupabase = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));

import { planejarImportacaoEstoque, paraLinhasExportEstoque, aplicarImportacaoEstoque, MINIMO_PADRAO } from "./estoque";
import { TAMANHO_LOTE } from "../regras/plano";

const PRODUTOS = [
  { id: 1, name: "X-Salada" },
  { id: 2, name: "Suco de Laranja 300ml" },
];

describe("planejarImportacaoEstoque (casamento por nome do cardápio)", () => {
  it("produto do cardápio sem linha de estoque: define com mínimo padrão", () => {
    const plano = planejarImportacaoEstoque(
      [{ linha: 2, produto: "x-salada", quantidade: 30, minimo: null }],
      PRODUTOS,
      []
    );
    expect(plano.definir).toEqual([
      { produto_id: 1, nome: "X-Salada", quantidade: 30, minimo: MINIMO_PADRAO },
    ]);
    expect(plano.naoEncontrados).toEqual([]);
  });

  it("mínimo vazio mantém o mínimo atual do banco", () => {
    const plano = planejarImportacaoEstoque(
      [{ linha: 2, produto: "X-Salada", quantidade: 30, minimo: null }],
      PRODUTOS,
      [{ produto_id: 1, quantidade: 5, minimo: 3 }]
    );
    expect(plano.definir[0]).toMatchObject({ quantidade: 30, minimo: 3 });
  });

  it("linha idêntica ao banco cai em iguais (rodar 2x não regrava)", () => {
    const plano = planejarImportacaoEstoque(
      [{ linha: 2, produto: "X-Salada", quantidade: 30, minimo: 10 }],
      PRODUTOS,
      [{ produto_id: 1, quantidade: 30, minimo: 10 }]
    );
    expect(plano.definir).toEqual([]);
    expect(plano.iguais).toHaveLength(1);
  });

  it("produto fora do cardápio vira erro apontado por linha, sem derrubar os demais", () => {
    const plano = planejarImportacaoEstoque(
      [
        { linha: 2, produto: "Não Existe", quantidade: 5, minimo: null },
        { linha: 3, produto: "Suco de Laranja 300ml", quantidade: 24, minimo: null },
      ],
      PRODUTOS,
      []
    );
    expect(plano.naoEncontrados).toEqual([
      { linha: 2, mensagem: '"Não Existe" não está no cardápio, importe/cadastre os produtos antes do estoque.' },
    ]);
    expect(plano.definir).toHaveLength(1);
    expect(plano.definir[0].produto_id).toBe(2);
  });
});

describe("paraLinhasExportEstoque", () => {
  it("achata o join do Supabase no shape do CSV e ignora órfãos", () => {
    expect(
      paraLinhasExportEstoque([
        { produto_id: 1, quantidade: "30", minimo: "10", products: { name: "X-Salada" } },
        { produto_id: 99, quantidade: 1, minimo: 1, products: null },
      ])
    ).toEqual([{ produto: "X-Salada", quantidade: 30, minimo: 10 }]);
  });
});

/**
 * TD036, terceira parte (rodada 209): a planilha de estoque (Configurações,
 * Importar, só a admin) gravava saldo e mínimo por upsert direto em
 * public.estoque, que o banco passa a recusar ao usuário comum. Agora vai pela
 * função importar_estoque, que confere a admin e deixa a trilha.
 */
describe("aplicarImportacaoEstoque, pela função do banco", () => {
  const upsert = vi.fn(() => Promise.resolve({ error: null }));

  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase.from.mockReturnValue({ upsert });
  });

  const plano = (n) => ({
    definir: Array.from({ length: n }, (_, i) => ({ produto_id: i + 1, nome: `P${i + 1}`, quantidade: 10 + i, minimo: 3 })),
  });

  it("manda cada lote para a importar_estoque, só com produto, quantidade e mínimo", async () => {
    mockSupabase.rpc.mockImplementation((_, { p_itens }) => Promise.resolve({ data: { importados: p_itens.length }, error: null }));
    const progresso = vi.fn();

    const r = await aplicarImportacaoEstoque(plano(TAMANHO_LOTE + 1), progresso);

    expect(r).toEqual({ definidos: TAMANHO_LOTE + 1, error: null });
    const chamadas = mockSupabase.rpc.mock.calls;
    expect(chamadas).toHaveLength(2);
    expect(chamadas[0][0]).toBe("importar_estoque");
    expect(chamadas[0][1].p_itens).toHaveLength(TAMANHO_LOTE);
    expect(chamadas[1][1].p_itens).toEqual([{ produto_id: TAMANHO_LOTE + 1, quantidade: 10 + TAMANHO_LOTE, minimo: 3 }]);
    expect(upsert).not.toHaveBeenCalled();
    expect(progresso).toHaveBeenLastCalledWith(TAMANHO_LOTE + 1, TAMANHO_LOTE + 1);
  });

  it("para no primeiro lote recusado, com o que já entrou", async () => {
    const recusa = { code: "22023", message: "Um produto da planilha não é deste estabelecimento. Atualize a tela e importe de novo." };
    mockSupabase.rpc
      .mockResolvedValueOnce({ data: { importados: TAMANHO_LOTE }, error: null })
      .mockResolvedValueOnce({ data: null, error: recusa });

    const r = await aplicarImportacaoEstoque(plano(TAMANHO_LOTE + 5));

    expect(r).toEqual({ definidos: TAMANHO_LOTE, error: recusa });
  });

  it("banco ainda sem a função: grava pelo caminho de antes", async () => {
    mockSupabase.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.importar_estoque" } });

    const r = await aplicarImportacaoEstoque(plano(2));

    expect(r).toEqual({ definidos: 2, error: null });
    expect(mockSupabase.rpc).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][0]).toEqual([
      expect.objectContaining({ produto_id: 1, quantidade: 10, minimo: 3 }),
      expect.objectContaining({ produto_id: 2, quantidade: 11, minimo: 3 }),
    ]);
  });
});
