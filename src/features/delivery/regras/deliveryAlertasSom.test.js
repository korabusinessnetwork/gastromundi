import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Revisão do delivery de 2026-12-18, item 3: o aviso de pedido novo ficava
// mudo sem ninguém saber. Cada aviso criava um AudioContext novo, que o
// navegador cria mudo quando ninguém tocou na página desde que ela carregou
// (recarga sozinha por versão nova), e a preferência vinha desligada.

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import {
  estadoDoSom,
  liberarSom,
  assinarEstadoDoSom,
  esquecerSomParaTeste,
  tocarBipPedido,
  alertarPedidosNovos,
  lerPreferenciaDeAvisos,
  gravarPreferenciaDeAvisos,
  avisosQueSeguem,
  textoDoAvisoNaTela,
} from "./deliveryAlertas";

const norm = (s) => s.replace(/\s/g, " ");

/** AudioContext de mentira: nasce mudo e só toca depois do resume() num gesto. */
function criarAudioFalso({ permitido = { valor: true } } = {}) {
  const criados = [];
  class AudioFalso {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
      this.osciladores = 0;
      this.ouvintes = [];
      criados.push(this);
    }
    addEventListener(evento, fn) {
      if (evento === "statechange") this.ouvintes.push(fn);
    }
    async resume() {
      if (!permitido.valor) return;
      this.state = "running";
      this.ouvintes.forEach((fn) => fn());
    }
    suspender() {
      this.state = "suspended";
      this.ouvintes.forEach((fn) => fn());
    }
    createOscillator() {
      this.osciladores += 1;
      return { type: "", frequency: { value: 0 }, connect: (g) => g, start() {}, stop() {} };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect: (destino) => destino,
      };
    }
  }
  return { AudioFalso, criados, permitido };
}

/** window de mentira que guarda os ouvintes de gesto para o teste disparar. */
function criarJanela(extra = {}) {
  const ouvintes = {};
  return {
    ouvintes,
    janela: {
      ...extra,
      addEventListener: (evento, fn) => { (ouvintes[evento] ??= []).push(fn); },
    },
    gesto: (evento = "pointerdown") => (ouvintes[evento] ?? []).forEach((fn) => fn()),
  };
}

beforeEach(() => esquecerSomParaTeste());
afterEach(() => {
  vi.unstubAllGlobals();
  esquecerSomParaTeste();
});

describe("som do aviso, um contexto de áudio só", () => {
  it("sem a API de áudio o estado é 'indisponivel' e nada lança", async () => {
    vi.stubGlobal("window", criarJanela().janela);
    expect(estadoDoSom()).toBe("indisponivel");
    expect(tocarBipPedido()).toBe(false);
    await expect(liberarSom()).resolves.toBe("indisponivel");
  });

  it("página recém-carregada: som bloqueado, e o bipe não é agendado para tocar fora de hora", () => {
    const { AudioFalso, criados } = criarAudioFalso();
    vi.stubGlobal("window", criarJanela({ AudioContext: AudioFalso }).janela);

    expect(estadoDoSom()).toBe("bloqueado");
    expect(tocarBipPedido()).toBe(false);
    expect(criados[0].osciladores).toBe(0);
  });

  it("depois de liberado, toca, e sempre pelo MESMO contexto", async () => {
    const { AudioFalso, criados } = criarAudioFalso();
    vi.stubGlobal("window", criarJanela({ AudioContext: AudioFalso }).janela);

    await expect(liberarSom()).resolves.toBe("liberado");
    expect(tocarBipPedido()).toBe(true);
    expect(tocarBipPedido()).toBe(true);
    expect(criados).toHaveLength(1);
    expect(criados[0].osciladores).toBe(4);
  });

  it("o primeiro toque em qualquer lugar da página libera o som e avisa quem acompanha", () => {
    const { AudioFalso } = criarAudioFalso();
    const janela = criarJanela({ AudioContext: AudioFalso });
    vi.stubGlobal("window", janela.janela);

    const estados = [];
    const parar = assinarEstadoDoSom((e) => estados.push(e));
    expect(estados).toEqual(["bloqueado"]);

    janela.gesto("pointerdown");
    expect(estadoDoSom()).toBe("liberado");
    expect(estados.at(-1)).toBe("liberado");
    parar();
  });

  it("o sistema suspendeu de novo (tela do celular bloqueou): o próximo toque libera outra vez", () => {
    const { AudioFalso, criados } = criarAudioFalso();
    const janela = criarJanela({ AudioContext: AudioFalso });
    vi.stubGlobal("window", janela.janela);
    const estados = [];
    assinarEstadoDoSom((e) => estados.push(e));

    janela.gesto("keydown");
    criados[0].suspender();
    expect(estados.at(-1)).toBe("bloqueado");

    janela.gesto("touchend");
    expect(estados.at(-1)).toBe("liberado");
  });

  it("navegador que recusa: continua bloqueado, sem lançar", async () => {
    const { AudioFalso, permitido } = criarAudioFalso();
    permitido.valor = false;
    vi.stubGlobal("window", criarJanela({ AudioContext: AudioFalso }).janela);
    await expect(liberarSom()).resolves.toBe("bloqueado");
  });

  it("alertarPedidosNovos diz se o som tocou, para a tela pedir o clique quando não tocou", async () => {
    const { AudioFalso } = criarAudioFalso();
    vi.stubGlobal("window", criarJanela({ AudioContext: AudioFalso }).janela);
    const pedido = [{ id: "a", numero: 1, total: 10 }];

    expect(alertarPedidosNovos(pedido, { notificar: false })).toEqual({ tocou: false });
    await liberarSom();
    expect(alertarPedidosNovos(pedido, { notificar: false })).toEqual({ tocou: true });
    expect(alertarPedidosNovos(pedido, { som: false, notificar: false })).toEqual({ tocou: false });
    expect(alertarPedidosNovos([], {})).toEqual({ tocou: false });
  });
});

describe("clique na notificação do sistema leva ao pedido", () => {
  it("traz a janela, chama aoClicar com o pedido e fecha a notificação", () => {
    const criadas = [];
    class NotificacaoFalsa {
      constructor(titulo, opts) {
        this.titulo = titulo;
        this.opts = opts;
        this.close = vi.fn();
        criadas.push(this);
      }
      static permission = "granted";
    }
    const focus = vi.fn();
    vi.stubGlobal("window", { Notification: NotificacaoFalsa, focus });
    const aoClicar = vi.fn();

    alertarPedidosNovos([{ id: "a", numero: 9, total: 5 }], { som: false, aoClicar });
    criadas[0].onclick();

    expect(focus).toHaveBeenCalled();
    expect(aoClicar).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    expect(criadas[0].close).toHaveBeenCalled();
  });

  it("no aviso-resumo de vários pedidos, o clique leva ao primeiro", () => {
    const criadas = [];
    class NotificacaoFalsa {
      constructor() { criadas.push(this); }
      static permission = "granted";
    }
    vi.stubGlobal("window", { Notification: NotificacaoFalsa });
    const aoClicar = vi.fn();

    alertarPedidosNovos([{ id: "a" }, { id: "b" }], { som: false, aoClicar });
    criadas[0].onclick();
    expect(aoClicar).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
  });
});

describe("preferência de avisos, por aparelho, vale depois de recarregar", () => {
  function armazenamento() {
    const dados = {};
    return {
      getItem: (k) => (k in dados ? dados[k] : null),
      setItem: (k, v) => { dados[k] = String(v); },
    };
  }

  it("vem LIGADA em aparelho novo (nada gravado)", () => {
    vi.stubGlobal("localStorage", armazenamento());
    expect(lerPreferenciaDeAvisos()).toBe(true);
  });

  it("desligar grava e continua desligado na próxima leitura (recarga)", () => {
    vi.stubGlobal("localStorage", armazenamento());
    gravarPreferenciaDeAvisos(false);
    expect(lerPreferenciaDeAvisos()).toBe(false);
    gravarPreferenciaDeAvisos(true);
    expect(lerPreferenciaDeAvisos()).toBe(true);
  });

  it("o '1' gravado pela versão anterior continua ligado", () => {
    const ls = armazenamento();
    ls.setItem("kora.delivery.avisos", "1");
    vi.stubGlobal("localStorage", ls);
    expect(lerPreferenciaDeAvisos()).toBe(true);
  });

  it("navegador sem armazenamento: ligada, e gravar não lança", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("bloqueado"); },
      setItem: () => { throw new Error("bloqueado"); },
    });
    expect(lerPreferenciaDeAvisos()).toBe(true);
    expect(() => gravarPreferenciaDeAvisos(false)).not.toThrow();
  });
});

describe("avisosQueSeguem, o aviso some sozinho quando alguém mexe no pedido", () => {
  const avisados = [
    { id: "a", status: "recebido", numero: 1 },
    { id: "b", status: "em_preparo", numero: 2 },
  ];

  it("fica enquanto o pedido está no status em que chegou, com os dados atuais", () => {
    const r = avisosQueSeguem(avisados, [
      { id: "a", status: "recebido", numero: 1, cliente_nome: "Ana" },
      { id: "b", status: "em_preparo", numero: 2 },
    ]);
    expect(r.map((p) => p.id)).toEqual(["a", "b"]);
    expect(r[0].cliente_nome).toBe("Ana");
  });

  it("sai quando foi aceito, cancelado ou mandado para entrega (aqui ou em outro aparelho)", () => {
    const r = avisosQueSeguem(avisados, [
      { id: "a", status: "em_preparo" },
      { id: "b", status: "cancelado" },
    ]);
    expect(r).toEqual([]);
  });

  it("sai quando o pedido não está mais na lista", () => {
    expect(avisosQueSeguem(avisados, [{ id: "b", status: "em_preparo" }]).map((p) => p.id)).toEqual(["b"]);
  });

  it("compara id como texto e é seguro com entradas estranhas", () => {
    expect(avisosQueSeguem([{ id: 7, status: "recebido" }], [{ id: "7", status: "recebido" }])).toHaveLength(1);
    expect(avisosQueSeguem(null, null)).toEqual([]);
    expect(avisosQueSeguem([null], [null])).toEqual([]);
  });
});

describe("textoDoAvisoNaTela", () => {
  it("um pedido: número, cliente e total, separados por vírgula", () => {
    const t = textoDoAvisoNaTela([{ numero: 1042, cliente_nome: " Ana Souza ", total: 58 }]);
    expect(t.titulo).toBe("Novo pedido de delivery");
    expect(norm(t.detalhe)).toBe("Pedido 1042, Ana Souza, R$ 58,00");
    expect(t.acao).toBe("Ver pedido");
  });

  it("retirada diz retirada", () => {
    expect(textoDoAvisoNaTela([{ numero: 3, tipo_entrega: "retirada", total: 10 }]).titulo).toBe("Novo pedido para retirada");
  });

  it("vários: quantos, sem lista", () => {
    const t = textoDoAvisoNaTela([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(t.titulo).toBe("3 novos pedidos de delivery");
    expect(t.acao).toBe("Ver pedidos");
  });

  it("pula o que falta e nunca escreve travessão", () => {
    const t = textoDoAvisoNaTela([{ numero: 5 }]);
    expect(t.detalhe).toBe("Pedido 5");
    for (const x of [t, textoDoAvisoNaTela([]), textoDoAvisoNaTela(null)]) {
      expect(`${x.titulo}${x.detalhe}${x.acao}`).not.toMatch(/—/);
    }
  });
});
