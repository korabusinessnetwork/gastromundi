import { describe, it, expect } from "vitest";
import {
  normalizarNomeComanda,
  acharComandaAberta,
  totalDosItens,
  pedidoJaGravado,
  encaixarPedidoDoPalm,
  resumirComandasAbertas,
  assinaturaComandasAbertas,
} from "./ponteComandas";

const item = (nome, preco = 10, qtd = 1) => ({ name: nome, price: preco, qty: qtd });

// Integração das rodadas 330 a 336 (27/12/2026, resíduo 6 da rodada 335): o
// espelho do pedido do delivery em `pending` (id `dlv_`, autor `delivery`, sem
// garçom) se chama "Delivery <n>" ou "Retirada <n>", e o salão pode ter uma
// comanda digitada com o mesmo nome. A sugestão e o encaixe do pedido do Palm
// achavam o espelho pelo nome: o banco recusa a gravação (20270513), e o pedido
// do garçom ficava preso. O espelho não é comanda do salão, e as buscas o pulam.
const espelho = (extra = {}) => ({
  id: "dlv_7f1c", comanda: "Delivery 12", status: "open", created_by: "delivery", garcom: null,
  created_at: "2026-12-27T20:00:00.000Z", items: [item("Pizza", 50)], ...extra,
});

describe("normalizarNomeComanda", () => {
  it("ignora espaço, caixa e zero à esquerda em comanda numérica", () => {
    expect(normalizarNomeComanda(" 05 ")).toBe("5");
    expect(normalizarNomeComanda("5")).toBe("5");
    expect(normalizarNomeComanda("Mesa  5")).toBe("mesa 5");
    expect(normalizarNomeComanda("MESA 5")).toBe("mesa 5");
  });

  it("preserva zero à esquerda quando o nome tem letra", () => {
    expect(normalizarNomeComanda("A07")).toBe("a07");
  });

  it("devolve vazio para nada", () => {
    expect(normalizarNomeComanda(null)).toBe("");
    expect(normalizarNomeComanda("   ")).toBe("");
  });
});

describe("acharComandaAberta", () => {
  const abertas = [
    { id: "c1", comanda: "5", status: "open", created_at: "2026-07-29T10:00:00.000Z" },
    { id: "c2", comanda: "Mesa 3", status: "open", created_at: "2026-07-29T11:00:00.000Z" },
  ];

  it("acha mesmo com o número digitado diferente", () => {
    expect(acharComandaAberta(abertas, "05")?.id).toBe("c1");
    expect(acharComandaAberta(abertas, " mesa 3 ")?.id).toBe("c2");
  });

  it("não devolve comanda já fechada", () => {
    const fechada = [{ id: "c9", comanda: "5", status: "closed" }];
    expect(acharComandaAberta(fechada, "5")).toBeNull();
  });

  it("devolve null quando não existe ou o nome está vazio", () => {
    expect(acharComandaAberta(abertas, "99")).toBeNull();
    expect(acharComandaAberta(abertas, "")).toBeNull();
    expect(acharComandaAberta(undefined, "5")).toBeNull();
  });

  it("com duplicata, fica com a mais recente", () => {
    const duplicadas = [
      { id: "velha", comanda: "5", status: "open", created_at: "2026-07-29T10:00:00.000Z" },
      { id: "nova", comanda: "5", status: "open", created_at: "2026-07-29T12:00:00.000Z" },
    ];
    expect(acharComandaAberta(duplicadas, "5")?.id).toBe("nova");
  });
});

describe("o espelho do delivery fica fora das buscas do Palm", () => {
  const doSalao = { id: "a1b2", comanda: "Delivery 12", status: "open", created_by: "ana", garcom: "Ana", created_at: "2026-12-27T19:00:00.000Z", items: [] };

  it("acharComandaAberta não devolve o espelho, nem sendo o mais novo; acha a do salão com o mesmo nome", () => {
    expect(acharComandaAberta([espelho()], "Delivery 12")).toBeNull();
    expect(acharComandaAberta([doSalao, espelho()], "delivery 12")?.id).toBe("a1b2");
  });

  it("a sugestão não mostra o espelho, e a assinatura não muda com ele", () => {
    expect(resumirComandasAbertas([espelho(), espelho({ id: "dlv_2", comanda: "Retirada 3" })])).toEqual([]);
    expect(resumirComandasAbertas([espelho(), doSalao])).toEqual([{ comanda: "Delivery 12", mesa: null, apelido: null }]);
    expect(assinaturaComandasAbertas([doSalao, espelho({ comanda: "Retirada 3" })])).toBe(assinaturaComandasAbertas([doSalao]));
  });

  it("o pedido do Palm com o nome do espelho abre comanda nova do salão, sem tocar no espelho", () => {
    const r = encaixarPedidoDoPalm([espelho()], { id: "p9", comanda: "Delivery 12", items: [item("Coca", 8)] });
    expect(r.tipo).toBe("nova");
    expect(r.order.id).toBe("p9");
  });

  it("a comanda do salão aberta pelo login delivery, com id comum, continua achada", () => {
    const doLoginDelivery = { ...doSalao, id: "c-uuid", created_by: "delivery", garcom: "Beto" };
    expect(acharComandaAberta([doLoginDelivery], "Delivery 12")?.id).toBe("c-uuid");
  });
});

describe("totalDosItens", () => {
  it("soma preço vezes quantidade", () => {
    expect(totalDosItens([item("Coca", 8, 2), item("Água", 5)])).toBe(21);
  });

  it("item sem qty conta como 1 e lista vazia dá zero", () => {
    expect(totalDosItens([{ price: 7 }])).toBe(7);
    expect(totalDosItens([])).toBe(0);
    expect(totalDosItens(undefined)).toBe(0);
  });
});

describe("pedidoJaGravado", () => {
  it("acha pelo id da comanda (pedido virou comanda nova)", () => {
    expect(pedidoJaGravado([{ id: "p1" }], "p1")).toBe(true);
  });

  it("acha pelo rastro nos itens (pedido acumulado em comanda existente)", () => {
    const pendentes = [{ id: "c1", items: [{ name: "Coca", palm_pedido_id: "p1" }] }];
    expect(pedidoJaGravado(pendentes, "p1")).toBe(true);
    expect(pedidoJaGravado(pendentes, "p2")).toBe(false);
  });

  it("é falso sem id ou sem comandas", () => {
    expect(pedidoJaGravado([], "p1")).toBe(false);
    expect(pedidoJaGravado([{ id: "c1" }], null)).toBe(false);
  });
});

describe("resumirComandasAbertas", () => {
  it("leva só nome, mesa e apelido, nada de itens, total ou cliente", () => {
    const r = resumirComandasAbertas([
      { id: "c1", comanda: "5", mesa: "3", apelido: "João", status: "open", items: [item("Coca")], total: 10, cliente_id: "x" },
    ]);
    expect(r).toEqual([{ comanda: "5", mesa: "3", apelido: "João" }]);
  });

  it("ignora comanda fechada e comanda sem nome", () => {
    const r = resumirComandasAbertas([
      { comanda: "5", status: "closed" },
      { comanda: "  ", status: "open" },
      { comanda: "7", status: "open" },
    ]);
    expect(r.map((c) => c.comanda)).toEqual(["7"]);
  });

  it("não repete a mesma comanda e ordena em ordem humana", () => {
    const r = resumirComandasAbertas([
      { comanda: "10", status: "open" },
      { comanda: "2", status: "open" },
      { comanda: "02", status: "open" },
    ]);
    expect(r.map((c) => c.comanda)).toEqual(["2", "10"]);
  });

  it("aguenta lista vazia ou ausente", () => {
    expect(resumirComandasAbertas([])).toEqual([]);
    expect(resumirComandasAbertas(undefined)).toEqual([]);
  });
});

describe("assinaturaComandasAbertas", () => {
  it("não muda quando só os itens da comanda mudam", () => {
    const antes = [{ comanda: "5", status: "open", items: [] }];
    const depois = [{ comanda: "5", status: "open", items: [item("Coca")] }];
    expect(assinaturaComandasAbertas(depois)).toBe(assinaturaComandasAbertas(antes));
  });

  it("muda quando abre ou fecha comanda", () => {
    const antes = [{ comanda: "5", status: "open" }];
    const depois = [...antes, { comanda: "6", status: "open" }];
    expect(assinaturaComandasAbertas(depois)).not.toBe(assinaturaComandasAbertas(antes));
  });
});

describe("encaixarPedidoDoPalm", () => {
  const pedido = {
    id: "p1",
    comanda: "05",
    items: [item("Picanha", 60), item("Coca", 8, 2)],
    total: 76,
  };

  it("abre comanda nova quando não existe nenhuma com aquele nome", () => {
    const r = encaixarPedidoDoPalm([], pedido);
    expect(r.tipo).toBe("nova");
    expect(r.order.id).toBe("p1");
    expect(r.order.items.every((i) => i.palm_pedido_id === "p1")).toBe(true);
  });

  it("acumula na comanda aberta em vez de criar uma segunda", () => {
    const pendentes = [
      { id: "c1", comanda: "5", status: "open", items: [item("Cerveja", 12)], total: 12 },
    ];
    const r = encaixarPedidoDoPalm(pendentes, pedido);
    expect(r.tipo).toBe("acumular");
    expect(r.comandaId).toBe("c1");
    expect(r.items.map((i) => i.name)).toEqual(["Cerveja", "Picanha", "Coca"]);
    expect(r.itensNovos.map((i) => i.name)).toEqual(["Picanha", "Coca"]);
    expect(r.itensAnteriores.map((i) => i.name)).toEqual(["Cerveja"]);
    expect(r.total).toBe(12 + 60 + 16);
  });

  it("carimba os itens acumulados com o pedido de origem (trava de duplicata)", () => {
    const pendentes = [{ id: "c1", comanda: "5", status: "open", items: [] }];
    const r = encaixarPedidoDoPalm(pendentes, pedido);
    expect(r.itensNovos.every((i) => i.palm_pedido_id === "p1")).toBe(true);
    expect(pedidoJaGravado([{ id: "c1", items: r.items }], "p1")).toBe(true);
  });

  it("não mexe nos itens que já estavam na comanda", () => {
    const anteriores = [item("Cerveja", 12)];
    const pendentes = [{ id: "c1", comanda: "5", status: "open", items: anteriores }];
    const r = encaixarPedidoDoPalm(pendentes, pedido);
    expect(r.itensAnteriores).toBe(anteriores);
    expect(anteriores).toHaveLength(1);
  });

  it("comanda fechada com o mesmo número não recebe o pedido", () => {
    const pendentes = [{ id: "c1", comanda: "5", status: "closed", items: [] }];
    expect(encaixarPedidoDoPalm(pendentes, pedido).tipo).toBe("nova");
  });
});

// Revisão do ajuste da integração (27/12/2026): o módulo é puro de propósito
// (o cabeçalho diz que a regra vive longe de rede, React e Supabase). O
// `ehComandaDeDelivery` vinha da camada de dados do delivery, que carrega o
// cliente do Supabase; ele mora nas regras puras do delivery.
describe("ponteComandas continua puro", () => {
  // Segue os imports (e os "export ... from") de arquivo em arquivo, a partir
  // do módulo da ponte: nenhum deles pode ser da camada de dados nem o Supabase.
  it("nada do que ele carrega, direto ou por tabela, é da camada de dados ou do Supabase", async () => {
    const { readFileSync, existsSync } = await import("fs");
    const { join, dirname, resolve } = await import("path");
    const SRC = resolve(__dirname, "../../..");
    const achar = (base, caminho) => {
      const alvo = caminho.startsWith("@/") ? join(SRC, caminho.slice(2)) : resolve(base, caminho);
      for (const c of [alvo, `${alvo}.js`, `${alvo}.jsx`, join(alvo, "index.js")]) {
        if (existsSync(c) && !c.endsWith("/")) {
          try { readFileSync(c, "utf8"); return c; } catch { /* pasta */ }
        }
      }
      return null;
    };
    const vistos = new Set();
    const fila = [join(__dirname, "ponteComandas.js")];
    while (fila.length) {
      const arquivo = fila.pop();
      if (vistos.has(arquivo)) continue;
      vistos.add(arquivo);
      const codigo = readFileSync(arquivo, "utf8");
      const caminhos = [...codigo.matchAll(/^(?:import|export)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
      for (const caminho of caminhos) {
        expect(caminho, `${arquivo} importa ${caminho}`).not.toMatch(/\/dados\//);
        expect(caminho, `${arquivo} importa ${caminho}`).not.toMatch(/supabase/);
        if (caminho.startsWith("@/") || caminho.startsWith(".")) {
          const proximo = achar(dirname(arquivo), caminho);
          if (proximo) fila.push(proximo);
        }
      }
    }
    expect(vistos.size).toBeGreaterThan(1);
  });
});
