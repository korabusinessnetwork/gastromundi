import { describe, it, expect } from "vitest";
import { tipoLog } from "./apoio";

// Ajuste da revisão da rodada 230: em Relatórios, Logs, a mudança da chave Pix
// aparecia com o código cru "config:chave_pix".
describe("tipoLog", () => {
  it("a mudança da chave Pix aparece como Configurações, e não com o código", () => {
    expect(tipoLog("config:chave_pix").label).toBe("Configurações");
  });

  // Ajuste 2 da revisão da rodada 280: o Relatório aberto pelo cadeado aparecia
  // na coluna Ação com a chave técnica "relatorio:liberado".
  it("o Relatório aberto pelo cadeado aparece como Relatório, e não com o código", () => {
    expect(tipoLog("relatorio:liberado").label).toBe("Relatório");
  });

  it("os tipos de sempre continuam com o rótulo deles, e o desconhecido mostra o que veio", () => {
    expect(tipoLog("venda:cancelar").label).toBe("Venda");
    expect(tipoLog("outro:algo").label).toBe("outro:algo");
    expect(tipoLog(null).label).toBe("—");
  });
});

// Rodada 298 (reteste do QA de 24/12/2026): cada troca de etapa de um pedido do
// delivery aparecia no Histórico de ações com o código cru "delivery:status".
describe("tipoLog do delivery", () => {
  it("a troca de etapa e as outras ações do delivery aparecem como Delivery", () => {
    expect(tipoLog("delivery:status").label).toBe("Delivery");
    expect(tipoLog("delivery:config").label).toBe("Delivery");
    expect(tipoLog("delivery:entregue:estoque_falhou").label).toBe("Delivery");
  });
});
