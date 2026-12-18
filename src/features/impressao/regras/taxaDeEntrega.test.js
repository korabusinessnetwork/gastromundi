import { describe, it, expect, vi } from "vitest";

// Revisão do delivery de 2026-12-18, item 7: a venda do delivery guarda a
// taxa de ENTREGA no mesmo campo da taxa de serviço (vendas.valor_taxa,
// 20261210). O comprovante reimpresso em Relatórios chamava esse valor de
// "Taxa de Serviço", que no salão é o nome da gorjeta.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { montarComprovantePagamento } from "@/features/impressao/dados/impressao";
import { LAYOUT_COMANDA_PADRAO } from "./layoutComanda";
import { renderizarRecibo } from "./renderizar";
import { formatarComprovanteEscpos } from "./escposFormatador";
import { colunasEscpos } from "./largura";

// A venda como o Relatório a relê do banco (montarVendaLegada).
const vendaDe = (origem) => ({
  id: "v1",
  comanda: "A1",
  origem,
  items: [{ id: 101, name: "X-Burguer", price: 30, qty: 1 }],
  subtotal: 30,
  valorTaxa: 7,
  valorAjuste: 0,
  total: 37,
  pagamentos: [{ metodo: "pix", valor: 37 }],
});

// As duas saídas de verdade: o papel do navegador e o texto da térmica.
const saidas = (origem) => {
  const dados = { ...montarComprovantePagamento({ venda: vendaDe(origem) }), layout: LAYOUT_COMANDA_PADRAO };
  return [renderizarRecibo(dados), formatarComprovanteEscpos(dados, colunasEscpos(80)).join("\n")];
};

describe("rótulo da taxa no comprovante", () => {
  it("venda do delivery escreve Taxa de entrega, no papel e na térmica", () => {
    for (const saida of saidas("delivery")) {
      expect(saida).toContain("Taxa de entrega");
      expect(saida).not.toContain("Taxa de Serviço");
    }
  });

  it("venda do balcão continua com Taxa de Serviço", () => {
    for (const saida of saidas("pdv")) {
      expect(saida).toContain("Taxa de Serviço");
      expect(saida).not.toContain("Taxa de entrega");
    }
  });

  it("venda sem origem (anterior à 20261210) é do balcão", () => {
    expect(montarComprovantePagamento({ venda: vendaDe(undefined) }).taxaDeEntrega).toBe(false);
    expect(montarComprovantePagamento({ venda: vendaDe("delivery") }).taxaDeEntrega).toBe(true);
  });
});
