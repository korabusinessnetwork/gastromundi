// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);
const { sb } = vi.hoisted(() => ({ sb: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  sb.current = createMockSupabase();
  return { supabase: sb.current };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import "@/lib/supabase";
import { setAppMock } from "@/test/mockApp";
import { logAction } from "@/features/auditoria/dados/logger";
import { useMudarPreco } from "./useMudarPreco";

const GERENTE = { id: 2, name: "Gina", username: "gina", role: "gerente", permissions: { produtos: true } };
const PRATO = { id: 5, name: "Misto quente", price: 14, category: "Lanches", unidades_compra: [{ unidade: "CX" }] };

// O que o supabase-js devolve quando a resposta não chega: sem código nenhum.
const SEM_RESPOSTA = { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" };

// O produto como está no banco: o UPDATE só pega a linha se o preço for o esperado.
let noBanco;
let recusar; // a regra do banco recusa em silêncio
let recarregarProdutos;
let presente;
// A função do provedor de quem está logado: nasce de novo a cada saída (rodada 235).
let aindaComQuemPediu;
const instalar = () => sb.current.setTableHandler("products", ({ method, args }) => {
  const pedido = sb.current.calls.slice(sb.current.calls.findLastIndex((c) => c.table === "products" && c.method === method));
  if (method === "select") return { data: noBanco && { ...noBanco }, error: null };
  const esperado = pedido.find((c) => c.method === "eq" && c.args[0] === "price").args[1];
  if (recusar || !noBanco || noBanco.price !== esperado) return { data: [], error: null };
  Object.assign(noBanco, args[0]);
  return { data: [{ id: 5 }], error: null };
});
const montar = async (usuario = GERENTE, extra = {}) => {
  setAppMock({ currentUser: usuario, recarregarProdutos, aindaComQuemPediu, ...extra });
  let janela;
  await act(async () => { janela = renderHook(() => useMudarPreco()); });
  return { get current() { return janela.result.current; }, fechar: () => act(async () => { janela.unmount(); }) };
};

/** A resposta da gravação se perde, tenha ela entrado ou não, e com ela as próximas leituras. */
const cairInternet = ({ entrou, leituras = 0 }) => {
  let faltam = leituras;
  sb.current.setTableHandler("products", ({ method, args }) => {
    if (method === "update") {
      if (entrou && noBanco.price === 14) noBanco.price = args[0].price;
      if (!faltam) instalar();
    } else {
      faltam -= 1;
      if (faltam <= 0) instalar();
    }
    return { data: null, error: SEM_RESPOSTA };
  });
};
const lidas = () => sb.current.calls.filter((c) => c.table === "products" && c.method === "select" && c.args[0] === "id, price").length;
const registros = () => logAction.mock.calls.map((c) => c[2].msg);
const mudar = async (hook, para, produto = PRATO) => { let r; await act(async () => { r = await hook.current.mudarPreco(produto, para); }); return r; };

beforeEach(() => {
  sb.current.reset();
  logAction.mockClear();
  noBanco = { id: 5, price: 14 };
  recusar = false;
  presente = true;
  aindaComQuemPediu = () => presente;
  recarregarProdutos = vi.fn(async () => ({ error: null }));
  instalar();
});

describe("useMudarPreco", () => {
  it("muda só o preço, guarda no registro de atividades e atualiza os produtos deste aparelho", async () => {
    const hook = await montar();
    expect(await mudar(hook, 19.9)).toEqual({ ok: true, precoAgora: 19.9, telaEmDia: true });
    const gravado = sb.current.calls.filter((c) => c.method === "update");
    expect(gravado.map((c) => c.args)).toEqual([[{ price: 19.9 }]]);
    expect(logAction).toHaveBeenCalledExactlyOnceWith("gina", "produto:editar", {
      msg: "Preço de Misto quente mudou de R$ 14,00 para R$ 19,90", name: "Gina", role: "gerente",
    });
    expect(recarregarProdutos).toHaveBeenCalledTimes(1);
  });

  it("não grava por cima do preço que outro aparelho mudou, e diz qual é agora", async () => {
    noBanco.price = 16;
    const r = await mudar(await montar(), 19.9);
    expect(r).toMatchObject({ ok: false, precoAgora: 16, telaEmDia: true });
    expect(r.mensagem).toBe("O preço já tinha sido trocado em outro lugar, de R$ 14,00 para R$ 16,00, e o que você escolheu não entrou.");
    expect(noBanco.price).toBe(16);
    expect(recarregarProdutos).toHaveBeenCalledTimes(1);
    expect(logAction).not.toHaveBeenCalled();
  });

  it("outra pessoa já tinha posto este mesmo preço: está certo, mas o registro não é daqui", async () => {
    noBanco.price = 19.9;
    expect(await mudar(await montar(), 19.9)).toMatchObject({ ok: true });
    expect(logAction).not.toHaveBeenCalled();
  });

  it("quem foi rebaixado com a tela aberta: o banco recusa, a tela diz, e nada é relido", async () => {
    recusar = true;
    const r = await mudar(await montar(), 19.9);
    expect(r).toMatchObject({ ok: false });
    expect(r.mensagem).toMatch(/seu acesso pode ter mudado/i);
    // Sem sessão, a releitura voltaria vazia e apagaria o cardápio da tela.
    expect(recarregarProdutos).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("produto excluído, ou login vencido: não afirma nenhum dos dois e não relê", async () => {
    noBanco = null;
    const r = await mudar(await montar(), 19.9);
    expect(r.mensagem).toMatch(/pode ter sido excluído, ou o seu acesso mudou/i);
    expect(recarregarProdutos).not.toHaveBeenCalled();
  });

  it("não deu para ver por que não gravou: diz só isso", async () => {
    recusar = true;
    const hook = await montar();
    sb.current.setTableHandler("products", ({ method }) => (method === "select" ? { data: null, error: { message: "caiu" } } : { data: [], error: null }));
    expect((await mudar(hook, 19.9)).mensagem).toMatch(/não deu para ver o motivo/i);
  });

  it("gravou, mas a lista de produtos não se atualizou: avisa quem chamou", async () => {
    recarregarProdutos = vi.fn(async () => ({ error: { message: "caiu" } }));
    expect(await mudar(await montar(), 19.9)).toEqual({ ok: true, precoAgora: 19.9, telaEmDia: false });
    recarregarProdutos = vi.fn(() => Promise.reject(new Error("rede")));
    noBanco.price = 14;
    expect(await mudar(await montar(), 19.9)).toMatchObject({ ok: true, telaEmDia: false });
  });

  it("quem pediu já saiu: não começa a gravar, e no meio do caminho não registra nem relê com o login de outro", async () => {
    presente = false;
    expect((await mudar(await montar(), 19.9)).ok).toBe(false);
    expect(sb.current.calls.filter((c) => c.method === "update")).toEqual([]);

    presente = true;
    const hook = await montar();
    sb.current.setTableHandler("products", () => { presente = false; return { data: [{ id: 5 }], error: null }; });
    await mudar(hook, 19.9);
    expect(logAction).not.toHaveBeenCalled();
    expect(recarregarProdutos).not.toHaveBeenCalled();
  });

  describe("a resposta da gravação se perdeu", () => {
    const NAO_CONFIRMOU = "Não deu para confirmar se o preço mudou. Confira a internet e toque de novo.";
    // Diz o que se sabe: o preço que está valendo, o de antes e que a resposta se perdeu.
    const COM_RESSALVA = "Preço de Misto quente está em R$ 19,90. A tela mostrava R$ 14,00 quando esta mudança foi pedida, e a resposta do banco se perdeu";

    it("ela tinha entrado: lê o preço na hora, registra, atualiza os produtos e dá como mudado", async () => {
      cairInternet({ entrou: true });
      expect(await mudar(await montar(), 19.9)).toEqual({ ok: true, precoAgora: 19.9, telaEmDia: true });
      // Com ressalva: outra pessoa podia já ter posto o mesmo valor, que é o sugerido a todos.
      expect(registros()).toEqual([COM_RESSALVA]);
      expect(recarregarProdutos).toHaveBeenCalledTimes(1);
    });

    it("ela tinha entrado, mas os produtos não se atualizaram: avisa quem chamou", async () => {
      cairInternet({ entrou: true });
      recarregarProdutos = vi.fn(async () => ({ error: SEM_RESPOSTA }));
      expect(await mudar(await montar(), 19.9)).toEqual({ ok: true, precoAgora: 19.9, telaEmDia: false });
    });

    it("os produtos não se atualizaram: tenta de novo ao fechar e ao abrir a janela, até conseguir", async () => {
      cairInternet({ entrou: true, leituras: 1 });
      recarregarProdutos = vi.fn(async () => ({ error: SEM_RESPOSTA }));
      const antes = await montar();
      await mudar(antes, 19.9);
      await antes.fechar();
      expect(registros()).toEqual([COM_RESSALVA]);
      expect(recarregarProdutos).toHaveBeenCalledTimes(1);
      const meio = await montar();
      expect(recarregarProdutos).toHaveBeenCalledTimes(2);
      recarregarProdutos.mockImplementation(async () => ({ error: null }));
      await meio.fechar();
      expect(recarregarProdutos).toHaveBeenCalledTimes(3);
      await montar();
      expect(recarregarProdutos).toHaveBeenCalledTimes(3);
      expect(registros()).toHaveLength(1);
    });

    it("a releitura de antes chega depois da mudança nova, e a da mudança falha: continua faltando reler", async () => {
      cairInternet({ entrou: true, leituras: 1 });
      recarregarProdutos = vi.fn(async () => ({ error: SEM_RESPOSTA }));
      const antes = await montar();
      await mudar(antes, 19.9);
      await antes.fechar(); // resolve a dúvida, e a releitura falha
      let daAbertura;
      recarregarProdutos.mockImplementationOnce(() => new Promise((r) => { daAbertura = r; }));
      const janela = await montar();
      let daMudanca;
      recarregarProdutos.mockImplementationOnce(() => new Promise((r) => { daMudanca = r; }));
      let mudou;
      await act(async () => { mudou = janela.current.mudarPreco({ ...PRATO, price: 19.9 }, 21); });
      await act(async () => { daAbertura({ error: null }); });
      await act(async () => { daMudanca({ error: SEM_RESPOSTA }); await mudou; });
      expect(recarregarProdutos).toHaveBeenCalledTimes(3);
      recarregarProdutos.mockImplementation(async () => ({ error: null }));
      await janela.fechar();
      expect(recarregarProdutos).toHaveBeenCalledTimes(4);
    });

    it("ela não tinha entrado: diz que não mudou, e o mesmo preço posto depois por outra pessoa não sai com este nome", async () => {
      const hook = await montar();
      cairInternet({ entrou: false });
      const r = await mudar(hook, 19.9);
      expect(r).toEqual({ ok: false, mensagem: "O preço não mudou. A internet falhou no meio do caminho: tente de novo." });
      expect(registros()).toEqual([]);

      noBanco.price = 19.9;
      expect(await mudar(hook, 19.9)).toMatchObject({ ok: true });
      await hook.fechar();
      await montar();
      expect(registros()).toEqual([]);
    });

    it("sem conseguir ler também, continua em dúvida, e tocar de novo resolve com um registro só, sem afirmar demais", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      expect(await mudar(hook, 19.9)).toEqual({ ok: false, mensagem: NAO_CONFIRMOU });
      expect(registros()).toEqual([]);
      expect(await mudar(hook, 19.9)).toEqual({ ok: true, precoAgora: 19.9, telaEmDia: true });
      expect(registros()).toEqual([COM_RESSALVA]);
      expect(await mudar(hook, 19.9)).toMatchObject({ ok: true });
      expect(registros()).toHaveLength(1);
    });

    it("produto que não aparece na leitura não prova nada: continua em dúvida, e a lista não é relida", async () => {
      const hook = await montar();
      sb.current.setTableHandler("products", ({ method }) => (method === "update" ? { data: null, error: SEM_RESPOSTA } : { data: null, error: null }));
      expect(await mudar(hook, 19.9)).toEqual({ ok: false, mensagem: NAO_CONFIRMOU });
      expect(recarregarProdutos).not.toHaveBeenCalled();
    });

    it("ao fechar a janela, confere sozinho: registra e atualiza os produtos, que podem estar com o preço de antes", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(hook, 19.9);
      expect(recarregarProdutos).not.toHaveBeenCalled();
      await hook.fechar();
      expect(registros()).toEqual([COM_RESSALVA]);
      expect(recarregarProdutos).toHaveBeenCalledTimes(1);
    });

    it("fechar e abrir a janela sem internet não esquece: ao abrir, confere, registra e atualiza os produtos", async () => {
      const antes = await montar();
      cairInternet({ entrou: true, leituras: 2 });
      await mudar(antes, 19.9);
      await antes.fechar();
      const depois = await montar();
      expect(registros()).toEqual([COM_RESSALVA]);
      expect(recarregarProdutos).toHaveBeenCalledTimes(1);
      expect(await mudar(depois, 19.9)).toMatchObject({ ok: true });
      expect(registros()).toHaveLength(1);
    });

    it("ainda sem internet ao abrir de novo, a dúvida espera o próximo toque", async () => {
      const antes = await montar();
      cairInternet({ entrou: true, leituras: 3 });
      await mudar(antes, 19.9);
      await antes.fechar();
      const depois = await montar();
      expect(registros()).toEqual([]);
      expect(recarregarProdutos).not.toHaveBeenCalled();
      expect(await mudar(depois, 19.9)).toMatchObject({ ok: true, precoAgora: 19.9 });
      expect(registros()).toEqual([COM_RESSALVA]);
    });

    it("a janela aberta de novo descobre que não tinha entrado, e esquece", async () => {
      const antes = await montar();
      cairInternet({ entrou: false, leituras: 2 });
      await mudar(antes, 19.9);
      await antes.fechar();
      const depois = await montar();
      noBanco.price = 19.9;
      expect(await mudar(depois, 19.9)).toMatchObject({ ok: true });
      expect(registros()).toEqual([]);
    });

    it("sem dúvida nenhuma, abrir e fechar a janela não lê nada", async () => {
      await (await montar()).fechar();
      expect(lidas()).toBe(0);
      expect(recarregarProdutos).not.toHaveBeenCalled();
    });

    it("escolheu outro valor: diz que o de antes tinha entrado, e registra só ele", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(hook, 19.9);
      const r = await mudar(hook, 21);
      expect(r).toEqual({
        ok: false, precoAgora: 19.9, telaEmDia: true,
        mensagem: "O preço já está em R$ 19,90, que você pediu antes, e o que você escolheu agora não entrou.",
      });
      expect(registros()).toEqual([COM_RESSALVA]);
    });

    it("duas respostas perdidas com valores diferentes: vale o que o banco diz que entrou", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(hook, 19.9);
      cairInternet({ entrou: true, leituras: 1 });
      expect((await mudar(hook, 21)).mensagem).toBe(NAO_CONFIRMOU);
      expect(await mudar(hook, 19.9)).toMatchObject({ ok: true, precoAgora: 19.9 });
      expect(registros()).toEqual([COM_RESSALVA]);
    });

    it("o mesmo valor pedido duas vezes sem resposta fica com um registro só", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(hook, 19.9);
      cairInternet({ entrou: false, leituras: 1 });
      await mudar(hook, 19.9);
      await hook.fechar();
      expect(registros()).toEqual([COM_RESSALVA]);
    });

    it("a segunda resposta também se perdeu, e a leitura mostra que a primeira tinha entrado: um registro só", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(hook, 19.9);
      cairInternet({ entrou: false });
      expect(await mudar(hook, 19.9)).toMatchObject({ ok: true });
      expect(registros()).toEqual([COM_RESSALVA]);
    });

    it("fechar e abrir no mesmo instante: as duas janelas conferem, e só uma registra", async () => {
      const antes = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(antes, 19.9);
      const jaLidas = lidas();
      await Promise.all([antes.fechar(), montar()]);
      expect(lidas()).toBe(jaLidas + 2);
      expect(registros()).toEqual([COM_RESSALVA]);
    });

    it("os produtos se atualizaram sozinhos e a pessoa mudou de novo: as duas mudanças ficam no registro", async () => {
      const hook = await montar();
      cairInternet({ entrou: true, leituras: 1 });
      await mudar(hook, 19.9);
      expect(await mudar(hook, 25, { ...PRATO, price: 19.9 })).toMatchObject({ ok: true });
      expect(registros()).toEqual([COM_RESSALVA, "Preço de Misto quente mudou de R$ 19,90 para R$ 25,00"]);
    });

    it("na mesma falha, outra pessoa pôs outro preço: diz qual é, sem registrar", async () => {
      const hook = await montar();
      cairInternet({ entrou: false });
      noBanco.price = 16;
      expect(await mudar(hook, 19.9)).toEqual({
        ok: false, precoAgora: 16, telaEmDia: true,
        mensagem: "O preço já tinha sido trocado em outro lugar, de R$ 14,00 para R$ 16,00, e o que você escolheu não entrou.",
      });
      expect(registros()).toEqual([]);
    });

    it("quem pediu saiu enquanto o preço era lido: nada é registrado nem relido com o login de outro", async () => {
      const hook = await montar();
      sb.current.setTableHandler("products", ({ method }) => {
        if (method === "update") return { data: null, error: SEM_RESPOSTA };
        presente = false;
        return { data: { id: 5, price: 19.9 }, error: null };
      });
      await mudar(hook, 19.9);
      expect(registros()).toEqual([]);
      expect(recarregarProdutos).not.toHaveBeenCalled();
    });

    it.each([
      ["saiu e entrou de novo", GERENTE, () => { aindaComQuemPediu = () => presente; }, {}],
      ["outra pessoa", { ...GERENTE, id: 3, name: "Rui", username: "rui" }, () => {}, {}],
      ["outro estabelecimento", GERENTE, () => {}, { tenant: { id: "t2" } }],
    ])("%s: a dúvida de antes não vai junto", async (_, quem, trocar, extra) => {
      const antes = await montar();
      cairInternet({ entrou: true, leituras: 2 });
      await mudar(antes, 19.9);
      await antes.fechar();
      const jaLidas = lidas();
      trocar();
      const depois = await montar(quem, extra);
      expect(lidas()).toBe(jaLidas);
      expect(await mudar(depois, 19.9)).toMatchObject({ ok: true });
      expect(registros()).toEqual([]);
    });
  });

  describe("o banco recusou, com o código dele", () => {
    it.each([
      ["42501", "permission denied", "O preço não mudou. Seu acesso pode ter mudado: saia do sistema e entre de novo."],
      ["PGRST301", "JWT expired", "O preço não mudou. Seu acesso pode ter mudado: saia do sistema e entre de novo."],
      ["22003", "numeric field overflow", "O preço não mudou. O sistema não aceitou este valor: confira o preço digitado e tente de novo."],
      ["57014", "canceling statement due to statement timeout", "O preço não mudou. O sistema não conseguiu gravar agora: espere um pouco e tente de novo."],
      ["PGRST003", "Timed out acquiring connection", "O preço não mudou. O sistema não conseguiu gravar agora: espere um pouco e tente de novo."],
    ])("%s: diz que não mudou e o que fazer, e não deixa dúvida para depois", async (code, message, frase) => {
      const hook = await montar();
      sb.current.setTableHandler("products", () => ({ data: null, error: { code, message } }));
      expect(await mudar(hook, 19.9)).toEqual({ ok: false, mensagem: frase });
      expect(frase).not.toMatch(/internet/i);
      instalar();
      noBanco.price = 19.9;
      await hook.fechar();
      await mudar(await montar(), 19.9);
      expect(registros()).toEqual([]);
    });
  });

  it.each([
    ["gerente", { produtos: true }, true], ["admin", { produtos: true }, true],
    ["gerente", { produtos: false }, false], ["caixa", { produtos: true }, false], ["garcom", { produtos: true }, false],
  ])("%s com %o: pode mudar é %s", async (role, permissions, pode) => {
    const hook = await montar({ ...GERENTE, role, permissions });
    expect(hook.current.podeMudar).toBe(pode);
    if (!pode) {
      expect((await mudar(hook, 19.9)).ok).toBe(false);
      expect(noBanco.price).toBe(14);
    }
  });
});
