// @vitest-environment jsdom
//
// Rodada 317: o "Enviar sem o cliente" solta a venda guardada enquanto a fila pode
// estar drenando, nesta aba ou em outra. A passada lê a fila uma vez, no começo: a
// venda recusada nesta passada e solta no meio dela não está no banco, e a receita
// que vinha logo atrás ia para o banco mesmo assim. O banco a recusa pela chave
// estrangeira da venda (23503), que não é erro de rede, e ela saía da fila de vez:
// a venda subia depois sem a receita no Financeiro. Aqui a fila e o dreno são os
// de verdade; o banco é o dublê das duas gravações.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const filaTeste = vi.hoisted(() => ({ atual: null }));
const banco = vi.hoisted(() => ({}));

vi.mock("@/lib/offline/filaApp", () => ({
  filaOffline: new Proxy({}, { get: (_alvo, metodo) => (...args) => filaTeste.atual[metodo](...args) }),
}));
vi.mock("@/lib/offline/travaEntreAbas", () => ({ comTravaEntreAbas: (_n, tarefa) => tarefa().then(() => true) }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: () => Promise.resolve({ data: true, error: null }) } }));
vi.mock("@/features/estoque/dados/saldos", () => ({}));
vi.mock("@/features/caixa/dados/vendas", () => ({ gravarVendaNormalizada: vi.fn((sale) => banco.gravarVenda(sale)) }));
vi.mock("@/features/comandas/dados/comandas", () => ({}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn(() => Promise.resolve()) }));
vi.mock("@/features/financeiro/dados/financeiro", () => ({ criarLancamento: vi.fn((dados) => banco.gravarLancamento(dados)) }));
vi.mock("@/features/fiscal/dados/fiscal", () => ({ emitirDocumentoFiscal: vi.fn(() => Promise.resolve({ status: "autorizada" })) }));
vi.mock("@/features/estoque/regras/estoque", () => ({ gerarAlertaBaixaFalhou: vi.fn(), iniciarLoteDeBaixas: vi.fn(), fecharLoteDeBaixas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn() }));

import { criarFila } from "@/lib/offline/fila";
import { gravarVendaNormalizada } from "@/features/caixa/dados/vendas";
import { criarLancamento } from "@/features/financeiro/dados/financeiro";
import { emitirDocumentoFiscal } from "@/features/fiscal/dados/fiscal";
import { logAction } from "@/features/auditoria/dados/logger";
import { reportarFalha } from "@/lib/observabilidade";
import { CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";
import { trocarClienteNaFila } from "@/features/caixa/regras/clienteDaVendaGuardada";
import { useDrenoFilaOffline } from "./useDrenoFilaOffline";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const criarStorage = () => {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
};
const ok = { ok: true, jaExistia: false, cabecalhoGravado: true, falhas: [] };
const recusa = (error) => ({ ok: false, jaExistia: false, cabecalhoGravado: false, falhas: [{ etapa: "vendas", error }] });
const GMK03 = { code: "GMK03", message: CLIENTE_EXCLUIDO };

const VENDA = {
  id: "venda-9", comanda: "9", total: 30, subtotal: 30, items: [], cashier: "Carla Caixa", clienteId: "cli-9",
  pagamentos: [{ metodo: "pix", valor: 30 }], at: "2026-12-28T20:15:00.000Z",
};
const enfileirarVenda = () => {
  const fila = filaTeste.atual;
  fila.enfileirar({ tipo: "insert_venda", payload: { id: VENDA.id, data: VENDA }, __tenant: TENANT_DE_TESTE });
  fila.enfileirar({
    tipo: "insert_lancamento", usuario: "carla", __tenant: TENANT_DE_TESTE,
    dados: { id: "receita-9", tipo: "receita", valor: 30, status: "recebido", origem: "venda", venda_id: VENDA.id, cliente_id: "cli-9" },
  });
  fila.enfileirar({ tipo: "emitir_nfce", vendaId: VENDA.id, venda: VENDA, usuario: "carla", __tenant: TENANT_DE_TESTE });
};
const soltarSemCliente = () => {
  const ops = filaTeste.atual.listar();
  const venda = ops.find((op) => op.tipo === "insert_venda");
  filaTeste.atual.atualizarVarios(trocarClienteNaFila(ops, venda.uid, TENANT_DE_TESTE, { quem: { usuario: "carla", nome: "Carla Caixa" } }));
};

const montar = () => renderHook(() => useDrenoFilaOffline({
  cargaOffline: { definirPendencias: vi.fn(), definirMensalidadeBloqueada: vi.fn() },
  currentUser: { username: "carla", role: "caixa" },
  loading: false, pendenciasOffline: 1, products: [], redeOnline: true,
  tenantIdRef: { current: TENANT_DE_TESTE },
}));

beforeEach(() => {
  vi.clearAllMocks();
  banco.vendas = new Map();
  banco.lancamentos = new Map();
  // Como o banco de verdade: o gatilho do cliente (GMK03) vem antes da chave
  // estrangeira da venda (23503), e a linha que já existe volta como já gravada.
  banco.gravarVenda = async (sale) => {
    if (banco.vendas.has(sale.id)) return { ...ok, jaExistia: true };
    if (sale.clienteId === "cli-9") return recusa(GMK03);
    banco.vendas.set(sale.id, sale);
    return ok;
  };
  banco.gravarLancamento = async (dados) => {
    if (banco.lancamentos.has(dados.id)) return { data: { id: dados.id }, error: null };
    if (dados.cliente_id === "cli-9") return { data: null, error: GMK03 };
    if (!banco.vendas.has(dados.venda_id)) return { data: null, error: { code: "23503", message: "violates foreign key constraint \"lancamentos_venda_id_fkey\"" } };
    banco.lancamentos.set(dados.id, dados);
    return { data: { id: dados.id }, error: null };
  };
  filaTeste.atual = criarFila({ storage: criarStorage() });
  window.localStorage.clear();
  guardarTokenDeTeste();
});

describe("useDrenoFilaOffline, a venda solta sem o cliente com a fila drenando", () => {
  it("solta no meio da passada que a recusou, a receita e a nota esperam a venda e sobem com ela na passada seguinte", async () => {
    enfileirarVenda();
    // Outra aba solta a venda assim que a guarda aparece, com esta passada ainda no
    // meio: entre a venda e a receita dela.
    const atualizar = filaTeste.atual.atualizarPorUid;
    let soltou = false;
    filaTeste.atual.atualizarPorUid = (uid, patch) => {
      atualizar(uid, patch);
      if (!soltou && patch.retida?.motivo === "cliente_excluido") { soltou = true; soltarSemCliente(); }
    };

    const { result } = montar();
    await act(async () => {});

    // A receita e a nota não foram ao banco sem a venda, e nada saiu da fila.
    expect(criarLancamento).not.toHaveBeenCalled();
    expect(emitirDocumentoFiscal).not.toHaveBeenCalled();
    expect(filaTeste.atual.listar().map((op) => op.tipo)).toEqual(["insert_venda", "insert_lancamento", "emitir_nfce"]);
    expect(reportarFalha).not.toHaveBeenCalled();

    await act(async () => { await result.current.drenarAgora(); });
    expect(gravarVendaNormalizada).toHaveBeenCalledTimes(2);
    expect(banco.vendas.get("venda-9")).toEqual({ ...VENDA, clienteId: null });
    expect([...banco.lancamentos.values()]).toEqual([expect.objectContaining({ id: "receita-9", venda_id: "venda-9", cliente_id: null, valor: 30 })]);
    expect(emitirDocumentoFiscal).toHaveBeenCalledTimes(1);
    expect(filaTeste.atual.tamanho()).toBe(0);
  });

  // O navegador sem a trava entre abas (Web Locks): as duas abas mandam ao mesmo
  // tempo, e quem garante uma venda só é o id, que não muda.
  it("duas abas enviando ao mesmo tempo gravam uma venda e uma receita só", async () => {
    enfileirarVenda();
    const uma = montar();
    const outra = montar();
    await act(async () => {});
    soltarSemCliente();
    await act(async () => { await Promise.all([uma.result.current.drenarAgora(), outra.result.current.drenarAgora()]); });
    expect([...banco.vendas.values()]).toEqual([{ ...VENDA, clienteId: null }]);
    expect(banco.lancamentos.size).toBe(1);
    expect(filaTeste.atual.tamanho()).toBe(0);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a venda que subiu leva quem a enviou para o Histórico de ações, uma vez, sem dado do cliente", async () => {
    enfileirarVenda();
    const { result } = montar();
    await act(async () => {});
    expect(logAction).not.toHaveBeenCalled();

    soltarSemCliente();
    await act(async () => { await result.current.drenarAgora(); });
    expect(logAction).toHaveBeenCalledTimes(1);
    const [quem, acao, dados] = logAction.mock.calls[0];
    expect([quem, acao]).toEqual(["carla", "venda:enviar_sem_cliente"]);
    expect(dados.msg).toMatch(/^Carla Caixa enviou sem o cliente a venda/);
    expect(JSON.stringify(logAction.mock.calls)).not.toMatch(/cli-9/);
  });

  // O banco grava o registro com o login do navegador: com outro estabelecimento
  // nele, a linha apareceria no histórico do outro.
  it("com outro estabelecimento no navegador quando a resposta chega, o registro não é gravado no dele", async () => {
    enfileirarVenda();
    const { result } = montar();
    await act(async () => {});
    soltarSemCliente();
    const gravar = banco.gravarVenda;
    banco.gravarVenda = async (sale) => {
      const resposta = await gravar(sale);
      guardarTokenDeTeste(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "caixa" }));
      return resposta;
    };
    await act(async () => { await result.current.drenarAgora(); });
    expect(banco.vendas.size).toBe(1);
    expect(logAction).not.toHaveBeenCalled();
    // A receita fica na fila para o próximo login do estabelecimento dela.
    expect(filaTeste.atual.listar().map((op) => op.tipo)).toEqual(["insert_lancamento", "emitir_nfce"]);
  });

  it("a venda que ninguém trocou não gera registro de envio sem o cliente", async () => {
    filaTeste.atual.enfileirar({ tipo: "insert_venda", payload: { id: "venda-1", data: { ...VENDA, id: "venda-1", clienteId: null } }, __tenant: TENANT_DE_TESTE });
    montar();
    await act(async () => {});
    expect(banco.vendas.has("venda-1")).toBe(true);
    expect(logAction).not.toHaveBeenCalled();
  });
});
