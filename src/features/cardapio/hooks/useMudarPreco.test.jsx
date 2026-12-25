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

// O produto como está no banco: o UPDATE só pega a linha se o preço for o esperado.
let noBanco;
let recusar; // a regra do banco recusa em silêncio
let recarregarProdutos;
let presente;
const instalar = () => sb.current.setTableHandler("products", ({ method, args }) => {
  const pedido = sb.current.calls.slice(sb.current.calls.findLastIndex((c) => c.table === "products" && c.method === method));
  if (method === "select") return { data: noBanco && { ...noBanco }, error: null };
  const esperado = pedido.find((c) => c.method === "eq" && c.args[0] === "price").args[1];
  if (recusar || !noBanco || noBanco.price !== esperado) return { data: [], error: null };
  Object.assign(noBanco, args[0]);
  return { data: [{ id: 5 }], error: null };
});
const montar = (usuario = GERENTE) => {
  setAppMock({ currentUser: usuario, recarregarProdutos, aindaComQuemPediu: () => presente });
  return renderHook(() => useMudarPreco()).result;
};
const mudar = async (hook, para, produto = PRATO) => { let r; await act(async () => { r = await hook.current.mudarPreco(produto, para); }); return r; };

beforeEach(() => {
  sb.current.reset();
  logAction.mockClear();
  noBanco = { id: 5, price: 14 };
  recusar = false;
  presente = true;
  recarregarProdutos = vi.fn(async () => ({ error: null }));
  instalar();
});

describe("useMudarPreco", () => {
  it("muda só o preço, guarda no registro de atividades e atualiza os produtos deste aparelho", async () => {
    const hook = montar();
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
    const r = await mudar(montar(), 19.9);
    expect(r).toMatchObject({ ok: false, precoAgora: 16, telaEmDia: true });
    expect(r.mensagem).toBe("O preço não mudou. Ele já tinha sido trocado em outro lugar, de R$ 14,00 para R$ 16,00. Confira e escolha de novo.");
    expect(noBanco.price).toBe(16);
    expect(recarregarProdutos).toHaveBeenCalledTimes(1);
    expect(logAction).not.toHaveBeenCalled();
  });

  it("a gravação entrou e só a resposta se perdeu: tocar de novo confirma, com um registro só", async () => {
    const hook = montar();
    sb.current.setTableHandler("products", () => { noBanco.price = 19.9; return { data: null, error: { message: "tempo esgotado" } }; });
    const primeira = await mudar(hook, 19.9);
    expect(primeira.ok).toBe(false);
    expect(primeira.mensagem).toMatch(/não deu para confirmar se o preço mudou/i);
    expect(logAction).not.toHaveBeenCalled();
    instalar();
    expect(await mudar(hook, 19.9)).toMatchObject({ ok: true, precoAgora: 19.9 });
    expect(logAction).toHaveBeenCalledTimes(1);
  });

  it("sem resposta, e a pessoa escolhe outro valor: diz que a primeira mudança tinha entrado, e a registra", async () => {
    const hook = montar();
    sb.current.setTableHandler("products", () => { noBanco.price = 19.9; return { data: null, error: { message: "tempo esgotado" } }; });
    await mudar(hook, 19.9);
    instalar();
    const r = await mudar(hook, 21);
    expect(r).toMatchObject({ ok: false, precoAgora: 19.9 });
    expect(r.mensagem).toMatch(/a mudança que você pediu antes já tinha entrado, de R\$ 14,00 para R\$ 19,90/i);
    expect(logAction.mock.calls.map((c) => c[2].msg)).toEqual(["Preço de Misto quente mudou de R$ 14,00 para R$ 19,90"]);
  });

  it("outra pessoa já tinha posto este mesmo preço: está certo, mas o registro não é daqui", async () => {
    noBanco.price = 19.9;
    expect(await mudar(montar(), 19.9)).toMatchObject({ ok: true });
    expect(logAction).not.toHaveBeenCalled();
  });

  it("quem foi rebaixado com a tela aberta: o banco recusa, a tela diz, e nada é relido", async () => {
    recusar = true;
    const r = await mudar(montar(), 19.9);
    expect(r).toMatchObject({ ok: false });
    expect(r.mensagem).toMatch(/seu acesso pode ter mudado/i);
    // Sem sessão, a releitura voltaria vazia e apagaria o cardápio da tela.
    expect(recarregarProdutos).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("produto excluído, ou login vencido: não afirma nenhum dos dois e não relê", async () => {
    noBanco = null;
    const r = await mudar(montar(), 19.9);
    expect(r.mensagem).toMatch(/pode ter sido excluído, ou o seu acesso mudou/i);
    expect(recarregarProdutos).not.toHaveBeenCalled();
  });

  it("não deu para ver por que não gravou: diz só isso", async () => {
    recusar = true;
    const hook = montar();
    sb.current.setTableHandler("products", ({ method }) => (method === "select" ? { data: null, error: { message: "caiu" } } : { data: [], error: null }));
    expect((await mudar(hook, 19.9)).mensagem).toMatch(/não deu para ver o motivo/i);
  });

  it("gravou, mas a lista de produtos não se atualizou: avisa quem chamou", async () => {
    recarregarProdutos = vi.fn(async () => ({ error: { message: "caiu" } }));
    expect(await mudar(montar(), 19.9)).toEqual({ ok: true, precoAgora: 19.9, telaEmDia: false });
    recarregarProdutos = vi.fn(() => Promise.reject(new Error("rede")));
    noBanco.price = 14;
    expect(await mudar(montar(), 19.9)).toMatchObject({ ok: true, telaEmDia: false });
  });

  it("quem pediu já saiu: não começa a gravar, e no meio do caminho não registra nem relê com o login de outro", async () => {
    presente = false;
    expect((await mudar(montar(), 19.9)).ok).toBe(false);
    expect(sb.current.calls.filter((c) => c.method === "update")).toEqual([]);

    presente = true;
    const hook = montar();
    sb.current.setTableHandler("products", () => { presente = false; return { data: [{ id: 5 }], error: null }; });
    await mudar(hook, 19.9);
    expect(logAction).not.toHaveBeenCalled();
    expect(recarregarProdutos).not.toHaveBeenCalled();
  });

  it.each([
    ["gerente", { produtos: true }, true], ["admin", { produtos: true }, true],
    ["gerente", { produtos: false }, false], ["caixa", { produtos: true }, false], ["garcom", { produtos: true }, false],
  ])("%s com %o: pode mudar é %s", async (role, permissions, pode) => {
    const hook = montar({ ...GERENTE, role, permissions });
    expect(hook.current.podeMudar).toBe(pode);
    if (!pode) {
      expect((await mudar(hook, 19.9)).ok).toBe(false);
      expect(noBanco.price).toBe(14);
    }
  });
});
