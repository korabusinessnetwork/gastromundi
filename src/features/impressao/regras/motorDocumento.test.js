import { describe, it, expect, vi, beforeEach } from "vitest";

const capturados = [];
vi.mock("./drivers", () => ({ imprimirDocumento: vi.fn(async (documento, perfil) => { capturados.push({ documento, perfil }); return { error: null }; }) }));
vi.mock("../dados/impressao", async (original) => {
  const real = await original();
  return { ...real, buscarConfigImpressao: vi.fn() };
});

import { papeisDaComanda, impressoraDaArea, idDaImpressao } from "./motorDocumento";
import { enviarViaProducao } from "./despacho";
import { formatarViaProducaoEscpos } from "./escposFormatador";
import { colunasEscpos } from "./largura";

const CONFIG = {
  perfilImpressora: { driver: "escpos-ponte", larguraMm: 80, cortaPapel: true, copias: 1, impressora: { tipo: "windows", nome: "Caixa" } },
  pontosImpressao: [
    { id: "p1", nome: "Cozinha", impressora: { tipo: "windows", nome: "Bematech Cozinha" }, padrao: true },
    { id: "p2", nome: "Bar", impressora: { tipo: "rede", host: "192.168.0.50", porta: 9100 } },
  ],
  roteamento: { categorias: { Drinks: "p2" }, produtos: { 7: "p2" } },
};
const PEDIDO = {
  id: "c-13", comanda: "13", mesa: "4", garcom: "Ana",
  items: [
    { id: 1, name: "Hambúrguer", qty: 1, category: "Lanches", launched_at: "2026-11-30T15:00:00Z", obs: ["sem cebola"] },
    { id: 2, name: "Caipirinha", qty: 2, category: "Drinks", launched_at: "2026-11-30T15:00:00Z" },
    { id: 7, name: "Porção de fritas", qty: 1, category: "Porções", launched_at: "2026-11-30T15:00:00Z" },
    { id: 9, name: "Item cancelado", qty: 1, category: "Lanches", cancelado: true },
  ],
};

beforeEach(() => { capturados.length = 0; });

describe("motorDocumento", () => {
  it("separa por ponto: categoria e exceção por produto, com a impressora de cada um", () => {
    const papeis = papeisDaComanda(PEDIDO, CONFIG, "acao-1");
    expect(papeis.map((p) => [p.pontoNome, p.impressora?.nome ?? p.impressora?.host])).toEqual([["Cozinha", "Bematech Cozinha"], ["Bar", "192.168.0.50"]]);
    expect(papeis[0].linhas.join("\n")).toContain("Hambúrguer");
    expect(papeis[1].linhas.join("\n")).toContain("Caipirinha");
    expect(papeis[1].linhas.join("\n")).toContain("Porção de fritas");
    expect(papeis.flatMap((p) => p.linhas).join("\n")).not.toContain("Item cancelado");
    expect(papeis[0].id).toBe(idDaImpressao("acao-1", "p1"));
  });

  it("gera exatamente o mesmo papel, impressora e id que o despacho do sistema", async () => {
    await enviarViaProducao(PEDIDO, CONFIG, "acao-1");
    const papeis = papeisDaComanda(PEDIDO, CONFIG, "acao-1");
    expect(capturados).toHaveLength(papeis.length);
    capturados.forEach(({ documento, perfil }, i) => {
      expect(formatarViaProducaoEscpos(documento, colunasEscpos(perfil.larguraMm))).toEqual(papeis[i].linhas);
      expect(perfil.impressora).toEqual(papeis[i].impressora);
      expect(perfil.idImpressao).toBe(papeis[i].id);
    });
  });

  it("comanda sem item de produção ainda gera o papel no ponto padrão", () => {
    const papeis = papeisDaComanda({ comanda: "5", items: [] }, CONFIG, null);
    expect(papeis).toHaveLength(1);
    expect(papeis[0].pontoNome).toBe("Cozinha");
    expect(papeis[0].id).toBeNull();
  });

  it("impressoraDaArea acha pelo id, pelo nome ou pelo padrão", () => {
    expect(impressoraDaArea(CONFIG, "p2").host).toBe("192.168.0.50");
    expect(impressoraDaArea(CONFIG, "bar").host).toBe("192.168.0.50");
    expect(impressoraDaArea(CONFIG, "padrao").nome).toBe("Bematech Cozinha");
    expect(impressoraDaArea(CONFIG, "nao-existe")).toBeNull();
  });
});

import { linhasDoPapel, configParaKoraPrinter } from "./motorDocumento";

describe("papéis com o layout do Kora Printer", () => {
  const documento = { tipo: "comprovante", identidade: { nome: "Casa Coffee Colab" }, comanda: "13", itens: [{ nome: "Latte", qty: 1, preco: 12, total: 12 }], subtotal: 12, total: 12, pagamentos: [{ metodo: "pix", valor: 12 }] };
  it("usa o layout da configuração (bloco escondido não sai)", () => {
    const com = linhasDoPapel(documento, { perfilImpressora: { larguraMm: 80 } }).join("\n");
    expect(com).toContain("Casa Coffee Colab");
    const semNome = linhasDoPapel(documento, { layoutComanda: [{ id: "nome", tipo: "nome", visivel: false }, { id: "itens", tipo: "itens", visivel: true }] }).join("\n");
    expect(semNome).not.toContain("Casa Coffee Colab");
    expect(semNome).toContain("Latte");
  });
  it("imprime os blocos na ordem do layout salvo (ordem escolhida no Kora Printer)", () => {
    const rodapePrimeiro = [
      { id: "rodape", tipo: "rodape", visivel: true, texto: "Volte sempre" },
      { id: "itens", tipo: "itens", visivel: true },
    ];
    const linhas = linhasDoPapel(documento, { layoutComanda: rodapePrimeiro });
    const iRodape = linhas.findIndex((l) => l.includes("Volte sempre"));
    const iItem = linhas.findIndex((l) => l.includes("Latte"));
    expect(iRodape).toBeGreaterThanOrEqual(0);
    expect(iRodape).toBeLessThan(iItem);
    const itensPrimeiro = linhasDoPapel(documento, { layoutComanda: [...rodapePrimeiro].reverse() });
    expect(itensPrimeiro.findIndex((l) => l.includes("Latte"))).toBeLessThan(itensPrimeiro.findIndex((l) => l.includes("Volte sempre")));
  });
  it("a importação leva o layout e limpa a largura", () => {
    const c = configParaKoraPrinter({ perfilImpressora: { larguraMm: 76, impressora: { tipo: "windows", nome: "X" } }, rodapePersonalizado: "Volte sempre" });
    expect(c.perfilImpressora.larguraMm).toBe(58);
    expect(c.layoutComanda.find((b) => b.tipo === "rodape").texto).toBe("Volte sempre");
    expect(configParaKoraPrinter({ perfilImpressora: {} })).toBeNull();
  });
});
