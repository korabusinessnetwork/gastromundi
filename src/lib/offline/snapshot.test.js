import { describe, it, expect } from "vitest";
import { salvarSnapshot, lerSnapshot, CHAVE_SNAPSHOT, limparCopiaAoSair, atualizarSnapshot } from "./snapshot";

// Storage mínimo compatível com localStorage para os testes.
const criarStorage = () => {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
};

describe("salvarSnapshot / lerSnapshot", () => {
  it("faz round-trip e carimba salvoEm", () => {
    const s = criarStorage();
    expect(salvarSnapshot(s, { produtos: [{ id: 1 }] })).toBe(true);
    const lido = lerSnapshot(s);
    expect(lido.produtos).toEqual([{ id: 1 }]);
    expect(lido.salvoEm).toBeTruthy();
    expect(lido.__tenant).toBeNull();
  });

  it("retorna null quando não há snapshot ou JSON corrompido", () => {
    const s = criarStorage();
    expect(lerSnapshot(s)).toBeNull();
    s.setItem(CHAVE_SNAPSHOT, "{não é json");
    expect(lerSnapshot(s)).toBeNull();
  });

  it("nunca lança com storage quebrado (grava/lê viram false/null)", () => {
    const quebrado = {
      getItem: () => { throw new Error("boom"); },
      setItem: () => { throw new Error("boom"); },
    };
    expect(salvarSnapshot(quebrado, { a: 1 })).toBe(false);
    expect(lerSnapshot(quebrado)).toBeNull();
  });

  it("carimba o tenant e só devolve o snapshot para o MESMO tenant", () => {
    const s = criarStorage();
    salvarSnapshot(s, { produtos: [{ id: 1 }] }, "T1");
    // Tenant certo: hidrata.
    expect(lerSnapshot(s, "T1").produtos).toEqual([{ id: 1 }]);
    // Outro tenant: DESCARTA (fail-closed, sem vazar dados de outro estabelecimento).
    expect(lerSnapshot(s, "T2")).toBeNull();
  });

  it("sem tenantId na leitura (undefined) não valida, retrocompat/uso puro", () => {
    const s = criarStorage();
    salvarSnapshot(s, { produtos: [] }, "T1");
    expect(lerSnapshot(s)).not.toBeNull();
  });

  it("snapshot legado sem __tenant só bate com tenant null/undefined", () => {
    const s = criarStorage();
    // Simula um snapshot gravado antes do carimbo (sem __tenant).
    s.setItem(CHAVE_SNAPSHOT, JSON.stringify({ produtos: [], salvoEm: "x" }));
    expect(lerSnapshot(s, "T1")).toBeNull(); // tenant real não bate com null
    expect(lerSnapshot(s, null)).not.toBeNull(); // sessão sem tenant lê legado
    expect(lerSnapshot(s)).not.toBeNull(); // uso puro
  });
});

// D-19: ao sair, a cópia offline do estabelecimento não fica no computador,
// a não ser que ainda haja trabalho na fila para subir.
describe("limparCopiaAoSair", () => {
  const storage = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  };

  it("fila vazia: apaga a cópia", () => {
    const s = storage();
    salvarSnapshot(s, { products: [] }, "t1");
    expect(limparCopiaAoSair(s, 0)).toBe(true);
    expect(s.getItem(CHAVE_SNAPSHOT)).toBeNull();
  });

  it("fila com pendências: mantém a cópia", () => {
    const s = storage();
    salvarSnapshot(s, { products: [] }, "t1");
    expect(limparCopiaAoSair(s, 2)).toBe(false);
    expect(s.getItem(CHAVE_SNAPSHOT)).not.toBeNull();
  });
});

// Rodada 196 (C10): a cópia das comandas acompanha o dia; o resto da cópia
// (cardápio, estoque, caixa) fica como a última carga deixou.
describe("atualizarSnapshot", () => {
  it("troca só a parte pedida e mantém o resto e o carimbo", () => {
    const s = criarStorage();
    salvarSnapshot(s, { products: [{ id: 1 }], pending: [{ id: "c12" }], config: { fundoAtual: 200 } }, "t1");

    expect(atualizarSnapshot(s, "t1", { pending: [{ id: "c12" }, { id: "c20" }] })).toBe(true);

    const lido = lerSnapshot(s, "t1");
    expect(lido.pending.map((c) => c.id)).toEqual(["c12", "c20"]);
    expect(lido.products).toEqual([{ id: 1 }]);
    expect(lido.config).toEqual({ fundoAtual: 200 });
    expect(lido.__tenant).toBe("t1");
  });

  it("a parte pode vir da cópia atual, para trocar um pedaço de dentro sem apagar o resto", () => {
    // O caixa mora dentro de `config`, junto com meios de pagamento e Ponte:
    // trocar `config` inteiro apagaria o que a carga e a chave da Ponte gravaram.
    const s = criarStorage();
    salvarSnapshot(s, { products: [], config: { caixaAberto: false, ponteLocalAtiva: true } }, "t1");

    const gravou = atualizarSnapshot(s, "t1", (atual) => ({ config: { ...atual.config, caixaAberto: true } }));

    expect(gravou).toBe(true);
    expect(lerSnapshot(s, "t1").config).toEqual({ caixaAberto: true, ponteLocalAtiva: true });
  });

  it("parte calculada que falha não grava nem lança", () => {
    const s = criarStorage();
    salvarSnapshot(s, { config: { caixaAberto: false } }, "t1");

    expect(atualizarSnapshot(s, "t1", () => { throw new Error("boom"); })).toBe(false);
    expect(lerSnapshot(s, "t1").config).toEqual({ caixaAberto: false });
  });

  it("não grava na cópia de outro estabelecimento", () => {
    const s = criarStorage();
    salvarSnapshot(s, { products: [], pending: [{ id: "de-t2" }] }, "t2");

    expect(atualizarSnapshot(s, "t1", { pending: [{ id: "de-t1" }] })).toBe(false);

    expect(lerSnapshot(s, "t2").pending).toEqual([{ id: "de-t2" }]);
  });

  it("sem estabelecimento conhecido não grava, nem na cópia antiga sem carimbo", () => {
    const s = criarStorage();
    salvarSnapshot(s, { products: [], pending: [] }, null);

    expect(atualizarSnapshot(s, null, { pending: [{ id: "x" }] })).toBe(false);
    expect(atualizarSnapshot(s, undefined, { pending: [{ id: "x" }] })).toBe(false);
    expect(lerSnapshot(s, null).pending).toEqual([]);
  });

  it("sem cópia nenhuma não cria uma pela metade", () => {
    const s = criarStorage();

    expect(atualizarSnapshot(s, "t1", { pending: [{ id: "c12" }] })).toBe(false);
    expect(s.getItem(CHAVE_SNAPSHOT)).toBeNull();
  });

  it("storage cheio ou bloqueado não lança", () => {
    const quebrado = {
      getItem: () => { throw new Error("bloqueado"); },
      setItem: () => { throw new Error("cheio"); },
    };
    expect(atualizarSnapshot(quebrado, "t1", { pending: [] })).toBe(false);

    const cheio = criarStorage();
    salvarSnapshot(cheio, { pending: [] }, "t1");
    cheio.setItem = () => { throw new Error("cheio"); };
    expect(atualizarSnapshot(cheio, "t1", { pending: [{ id: "c12" }] })).toBe(false);
  });
});
