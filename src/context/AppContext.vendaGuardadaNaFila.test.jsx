// @vitest-environment jsdom
//
// Rodada 210 (TD036, quarta parte), decisão do dono: a venda com desconto que
// chega pela fila sem a autorização registrada no banco (a da aba aberta antes
// da atualização) NÃO é descartada no reenvio, porque o dinheiro já foi
// recebido. Ela fica guardada no aparelho, sem subir a cada passada, com um
// aviso no caixa; o gerente digita a senha no aviso, a autorização é gravada
// com o id e o desconto da venda, e a venda sobe.
//
// O banco é o falso em memória do teste de ponta a ponta da fila, com o
// gatilho da 20270213: venda com desconto sem autorização volta GMD01.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent, within, cleanup } from "@testing-library/react";

const banco = vi.hoisted(() => ({
  online: true,
  vendas: new Map(),
  vendaItens: [],
  vendaPagamentos: [],
  comandasApagadas: [],
  saldo: new Map(),
  opsAplicadas: new Set(),
  escritasNegadasPorRede: 0,
  // A próxima baixa chega ao banco e É aplicada, mas a resposta se perde.
  perderRespostaDaProximaBaixa: false,
  // Autorizações de desconto gravadas pela autorizar_desconto, por id de venda.
  autorizacoes: new Map(),
  // Receitas do Financeiro gravadas (ajuste 1 da revisão), e as recusadas.
  lancamentos: [],
  lancamentosRecusados: [],
  // Ajuste 2 da revisão: com o estabelecimento bloqueado pela mensalidade, a
  // regra vendas_assinatura_select esconde as vendas da consulta do gatilho, e
  // a autorizar_desconto recusa pela mensalidade.
  mensalidadeBloqueada: false,
  // A-01 da revisão de segurança: o que o login devolve (o token diz o estabelecimento).
  proximoLogin: null,
}));

const mockSupabase = vi.hoisted(() => {
  const ERRO_DE_REDE = { message: "TypeError: Failed to fetch" };
  const resposta = (fn) => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or"]) {
      builder[m] = () => builder;
    }
    builder.then = (ok, falha) => Promise.resolve()
      .then(() => {
        if (!banco.online) { banco.escritasNegadasPorRede += 1; return { data: null, error: ERRO_DE_REDE }; }
        return fn();
      })
      .then(ok, falha);
    return builder;
  };
  return {
    from: (tabela) => ({
      select: () => {
        const b = resposta(() => ({ data: [], error: null }));
        // Rodada 193 (C9): o app abre logado, e a busca do perfil acha o usuário.
        if (tabela === "users") b.single = () => Promise.resolve({ data: banco.perfil, error: null });
        return b;
      },
      insert: (linhas) => resposta(() => {
        const lista = Array.isArray(linhas) ? linhas : [linhas];
        if (tabela === "vendas") {
          for (const v of lista) {
            if (banco.vendas.has(v.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
            banco.vendas.set(v.id, v);
          }
        }
        // A receita da venda tem chave estrangeira para a venda
        // (lancamentos_venda_id_fkey): sem a venda no banco, 23503.
        if (tabela === "lancamentos") {
          for (const l of lista) {
            if (l.venda_id && !banco.vendas.has(l.venda_id)) {
              banco.lancamentosRecusados.push(l);
              return { data: null, error: { code: "23503", message: "insert or update on table \"lancamentos\" violates foreign key constraint \"lancamentos_venda_id_fkey\"" } };
            }
            banco.lancamentos.push(l);
          }
        }
        if (tabela === "venda_itens") banco.vendaItens.push(...lista);
        if (tabela === "venda_pagamentos") banco.vendaPagamentos.push(...lista);
        return { data: null, error: null };
      }),
      upsert: () => resposta(() => ({ data: null, error: null })),
      update: () => resposta(() => ({ data: [], error: null })),
      delete: () => {
        const b = resposta(() => {
          if (tabela === "pending") banco.comandasApagadas.push(b.__id);
          return { data: null, error: null };
        });
        const eqOriginal = b.eq;
        b.eq = (coluna, valor) => { b.__id = valor; return eqOriginal(coluna, valor); };
        return b;
      },
    }),
    rpc: (nome, args) => {
      const b = { then: (ok, falha) => Promise.resolve().then(() => {
        if (!banco.online) { banco.escritasNegadasPorRede += 1; return { data: null, error: ERRO_DE_REDE }; }
        banco.rpcs?.push({ nome, args });
        // Rodada 0.3: a venda inteira numa transação só, como o banco real.
        if (nome === "registrar_venda_completa") {
          if (banco.recusarProxima) { const e = banco.recusarProxima; banco.recusarProxima = null; return { data: null, error: e }; }
          // O gatilho da 20270213 deixa a venda já gravada seguir para a chave
          // única (ajuste 1 da revisão): o reenvio dela cai no ja_existia. Com a
          // mensalidade bloqueada, o gatilho não enxerga a venda (ajuste 2).
          if (banco.vendas.has(args.p_venda.id) && !banco.mensalidadeBloqueada) return { data: "ja_existia", error: null };
          // O gatilho da 20270213: desconto sem a autorização desta venda.
          const autorizado = banco.autorizacoes.get(args.p_venda.id);
          if (args.p_venda.valor_ajuste < 0 && !(autorizado && -args.p_venda.valor_ajuste <= autorizado.p_valor + 0.01)) {
            return { data: null, error: { code: "GMD01", message: "Desconto sem a autorização de um gerente ou admin. Aplique o desconto de novo, com a senha." } };
          }
          banco.vendas.set(args.p_venda.id, args.p_venda);
          banco.vendaItens.push(...args.p_itens);
          banco.vendaPagamentos.push(...args.p_pagamentos);
          return { data: "gravada", error: null };
        }
        if (nome === "autorizar_desconto") {
          // A ordem da função: a mensalidade e a venda já gravada antes da senha.
          if (banco.mensalidadeBloqueada) {
            return { data: null, error: { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." } };
          }
          if (banco.vendas.has(args.p_venda_id)) {
            return { data: null, error: { code: "22023", message: "Esta venda já foi registrada, e o desconto dela não muda mais." } };
          }
          if (args.p_senha !== "senha-do-gil") {
            return { data: { autorizado: false, recusa: "senha_incorreta", mensagem: "Senha incorreta. Apenas admin ou gerente pode dar desconto." }, error: null };
          }
          banco.autorizacoes.set(args.p_venda_id, args);
          return { data: { autorizado: true, autorizado_por: "Gil Gerente" }, error: null };
        }
        if (nome === "baixar_estoque") {
          if (!banco.opsAplicadas.has(args.p_op_id)) {
            banco.opsAplicadas.add(args.p_op_id);
            banco.saldo.set(args.p_produto_id, (banco.saldo.get(args.p_produto_id) ?? 0) - args.p_qtd);
          }
          if (banco.perderRespostaDaProximaBaixa) {
            banco.perderRespostaDaProximaBaixa = false;
            banco.online = false;
            return { data: null, error: ERRO_DE_REDE };
          }
          return { data: [{ quantidade: banco.saldo.get(args.p_produto_id), minimo: 0 }], error: null };
        }
        return { data: null, error: null };
      }).then(ok, falha) };
      return b;
    },
    channel: () => {
      const ch = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: () => {},
    auth: {
      getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
      signOut: () => Promise.resolve({ error: null }),
      signInWithPassword: () => Promise.resolve(banco.proximoLogin ?? { data: null, error: { message: "nao usado" } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({
  reportarFalha: vi.fn(),
  reportarInconsistencia: vi.fn(),
  setTenantObservabilidade: vi.fn(),
}));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
// A nota fiscal da venda: o reenvio só a pede depois que a venda sobe.
vi.mock("@/features/fiscal/dados/fiscal", async (importOriginal) => ({
  ...(await importOriginal()),
  emitirDocumentoFiscal: vi.fn(() => Promise.resolve({ status: "autorizada" })),
}));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { reportarFalha } from "@/lib/observabilidade";
import { emitirDocumentoFiscal } from "@/features/fiscal/dados/fiscal";
import { buscarBootstrapTenant } from "@/features/tenant/dados/tenant";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, PERFIL_DE_TESTE, TOKEN_DE_TESTE, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";

// A venda da aba antiga: R$ 50,00 com R$ 5,00 de desconto, sem autorização.
const VENDA_COM_DESCONTO = {
  id: "venda-aba-antiga",
  comanda: "12",
  subtotal: 50,
  valorTaxa: 0,
  ajuste: { tipo: "desconto", mode: "fixo", valor: "5" },
  valorAjuste: -5,
  total: 45,
  items: [{ id: 1, name: "Café expresso", price: 25, qty: 2 }],
  pagamentos: [{ metodo: "dinheiro", valor: 45 }],
};
const VENDA_SEM_DESCONTO = {
  id: "venda-comum",
  comanda: "7",
  subtotal: 12,
  valorTaxa: 0,
  valorAjuste: 0,
  total: 12,
  items: [{ id: 4, name: "Pão de queijo", price: 6, qty: 2 }],
  pagamentos: [{ metodo: "pix", valor: 12 }],
};

let onLineOriginal;

/** Liga ou desliga a rede: o navegador avisa e o banco falso passa a recusar ou aceitar. */
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => {
    window.dispatchEvent(new Event(ligada ? "online" : "offline"));
  });
  // A drenagem roda em efeito, com várias idas ao banco em sequência.
  for (let i = 0; i < 5; i++) await act(async () => {});
}

function montar(aoDesenhar) {
  const app = { current: null };
  function Sonda() {
    app.current = useContextoCompleto();
    aoDesenhar?.(app.current);
    return null;
  }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, vendas: new Map(), vendaItens: [], vendaPagamentos: [], comandasApagadas: [],
    saldo: new Map([[1, 50], [4, 40]]), opsAplicadas: new Set(), escritasNegadasPorRede: 0,
    perderRespostaDaProximaBaixa: false, rpcs: [], autorizacoes: new Map(), recusarProxima: null,
    lancamentos: [], lancamentosRecusados: [], mensalidadeBloqueada: false, proximoLogin: null,
    // Rodada 193 (C9): a fila só é reenviada com alguém logado. O caixa entra
    // como no salão: sessão no Auth, token guardado e perfil ativo.
    sessao: { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_DE_TESTE.auth_id } },
    perfil: PERFIL_DE_TESTE,
  });
  window.sessionStorage.clear();
  guardarTokenDeTeste();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
});

afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

const gravacoesDa = (id) => banco.rpcs.filter((c) => c.nome === "registrar_venda_completa" && c.args.p_venda.id === id);
const campoSenha = () => screen.getByLabelText(/Senha do gerente ou admin para autorizar a Comanda 12/);
const botaoAutorizar = () => screen.getByRole("button", { name: "Autorizar e enviar" });

async function digitarSenhaEAutorizar(senha) {
  fireEvent.change(campoSenha(), { target: { value: senha } });
  await act(async () => { fireEvent.click(botaoAutorizar()); });
  for (let i = 0; i < 5; i++) await act(async () => {});
}

describe("venda com desconto sem autorização que chega pela fila (rodada 210)", () => {
  it("fica guardada com aviso, não sobe a cada passada, e sobe quando o gerente autoriza no aviso", async () => {
    const app = montar();
    await act(async () => {});

    // 1. Sem internet, a aba antiga fecha duas comandas: uma com desconto (sem
    // a autorização registrada no banco) e outra sem.
    await rede(false);
    await act(async () => {
      await app.current.addSale(VENDA_COM_DESCONTO);
      await app.current.addSale(VENDA_SEM_DESCONTO);
    });
    expect(app.current.pendenciasOffline).toBe(2);

    // 2. A internet volta: a venda comum sobe; a com desconto é recusada pelo
    // banco e fica GUARDADA, não descartada.
    await rede(true);
    expect([...banco.vendas.keys()]).toEqual(["venda-comum"]);
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(1);
    expect(filaOffline.tamanho()).toBe(1);
    const [guardada] = filaOffline.listar();
    expect(guardada.payload.id).toBe("venda-aba-antiga");
    expect(guardada.retida).toMatchObject({ motivo: "desconto_sem_autorizacao", codigo: "GMD01" });
    expect(app.current.vendasGuardadas).toEqual([expect.objectContaining({ vendaId: "venda-aba-antiga", desconto: 5, total: 45 })]);
    // Caminho previsto da transição, não falha do sistema.
    expect(reportarFalha).not.toHaveBeenCalled();

    // O aviso no caixa diz a comanda, o total e o desconto.
    expect(screen.getByText("Uma venda está guardada neste aparelho")).toBeInTheDocument();
    expect(screen.getByText(/Comanda 12, total R\$\s?45,00, desconto de R\$\s?5,00/)).toBeInTheDocument();

    // 3. A rede pisca: a venda guardada não é reenviada sozinha.
    await rede(false);
    await rede(true);
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(1);
    expect(filaOffline.tamanho()).toBe(1);

    // 4. Senha errada: fica no campo da senha, e a venda continua guardada.
    await digitarSenhaEAutorizar("0000");
    const aviso = screen.getByRole("region", { name: "Vendas guardadas neste aparelho" });
    expect(within(aviso).getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode dar desconto.");
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(1);
    expect(filaOffline.tamanho()).toBe(1);

    // 5. Com a senha do gerente, a autorização é gravada com o id e o desconto
    // exato da venda guardada, e a venda sobe na hora.
    await digitarSenhaEAutorizar("senha-do-gil");
    const autorizacao = banco.rpcs.find((c) => c.nome === "autorizar_desconto" && c.args.p_senha === "senha-do-gil");
    expect(autorizacao.args).toEqual({ p_venda_id: "venda-aba-antiga", p_modo: "fixo", p_valor: 5, p_base: 50, p_senha: "senha-do-gil" });
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(2);
    expect([...banco.vendas.keys()].sort()).toEqual(["venda-aba-antiga", "venda-comum"]);
    expect(banco.vendas.get("venda-aba-antiga")).toMatchObject({ valor_ajuste: -5, total: 45 });
    expect(filaOffline.tamanho()).toBe(0);
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(screen.queryByText("Uma venda está guardada neste aparelho")).toBeNull();
  });

  // Rodada 212 (TD050): antes, outra recusa do banco tirava a venda paga da
  // fila de vez. Agora ela fica guardada com o "Tentar de novo" (decisão do dono;
  // o caminho inteiro está em AppContext.vendaDaFilaNuncaSome.test.jsx).
  it("outra recusa do banco guarda a venda com o Tentar de novo, em vez de tirá-la da fila", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await act(async () => {
      await app.current.addSale({ ...VENDA_SEM_DESCONTO, id: "venda-recusada" });
    });
    // O banco recusa por outro motivo (uma regra que não é a da mensalidade).
    banco.recusarProxima = { code: "42501", message: "new row violates row-level security policy" };
    await rede(true);
    expect(filaOffline.tamanho()).toBe(1);
    expect(filaOffline.listar()[0].retida).toMatchObject({ motivo: "venda_recusada", codigo: "42501" });
    expect(app.current.vendasGuardadas).toEqual([expect.objectContaining({ vendaId: "venda-recusada", motivo: "venda_recusada" })]);
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  // Ajuste 1 da revisão. Sem internet, o finalizarPagamento enfileira a venda e,
  // logo atrás, a receita do Financeiro (ou a conta a receber, no fiado) e a
  // nota fiscal. Antes, no reenvio, a venda ficava guardada e a receita batia na
  // chave estrangeira da venda (23503), que não é erro de rede: saía da fila de
  // vez, e a venda autorizada depois entrava no caixa sem a receita.
  it("a receita e a nota da venda guardada esperam com ela e sobem junto quando o gerente autoriza", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await act(async () => {
      await app.current.addSale(VENDA_COM_DESCONTO);
      app.current.enfileirarOffline({
        tipo: "insert_lancamento",
        dados: { id: "receita-1", tipo: "receita", categoria: "vendas", descricao: "Venda, comanda 12", valor: 45,
          competencia: "2026-12-19", status: "recebido", origem: "venda", venda_id: "venda-aba-antiga", cliente_id: null },
        usuario: "ana",
      });
      app.current.enfileirarOffline({ tipo: "emitir_nfce", vendaId: "venda-aba-antiga", venda: VENDA_COM_DESCONTO, usuario: "ana" });
    });
    expect(app.current.pendenciasOffline).toBe(3);

    // A internet volta: a venda fica guardada, e a receita e a nota esperam com
    // ela, sem ir ao banco e sem sair da fila.
    await rede(true);
    expect(filaOffline.tamanho()).toBe(3);
    expect(banco.lancamentos).toEqual([]);
    expect(banco.lancamentosRecusados).toEqual([]);
    expect(emitirDocumentoFiscal).not.toHaveBeenCalled();
    const presas = filaOffline.listar().filter((op) => op.tipo !== "insert_venda");
    expect(presas.map((op) => op.retida)).toEqual([
      expect.objectContaining({ motivo: "venda_guardada", vendaId: "venda-aba-antiga" }),
      expect.objectContaining({ motivo: "venda_guardada", vendaId: "venda-aba-antiga" }),
    ]);
    expect(reportarFalha).not.toHaveBeenCalled();
    // O aviso mostra a venda, não a receita nem a nota; e nenhuma das três
    // conta como "enviando" no indicador de rede.
    expect(app.current.vendasGuardadas).toHaveLength(1);
    expect(app.current.opsGuardadas).toBe(3);

    // A rede pisca: nada disso é reenviado sozinho.
    await rede(false);
    await rede(true);
    expect(filaOffline.tamanho()).toBe(3);
    expect(banco.lancamentosRecusados).toEqual([]);

    // O gerente autoriza no aviso: a venda sobe, e a receita e a nota atrás dela.
    await digitarSenhaEAutorizar("senha-do-gil");
    expect(banco.vendas.has("venda-aba-antiga")).toBe(true);
    expect(banco.lancamentos).toEqual([expect.objectContaining({ id: "receita-1", venda_id: "venda-aba-antiga", valor: 45 })]);
    expect(emitirDocumentoFiscal).toHaveBeenCalledTimes(1);
    expect(filaOffline.tamanho()).toBe(0);
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(app.current.opsGuardadas).toBe(0);
  });

  it("a receita de uma venda que não está guardada segue normal", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await act(async () => {
      await app.current.addSale(VENDA_SEM_DESCONTO);
      app.current.enfileirarOffline({
        tipo: "insert_lancamento",
        dados: { id: "receita-2", tipo: "receita", categoria: "vendas", valor: 12, competencia: "2026-12-19",
          status: "recebido", origem: "venda", venda_id: "venda-comum", cliente_id: null },
        usuario: "ana",
      });
    });
    await rede(true);
    expect(banco.lancamentos).toEqual([expect.objectContaining({ id: "receita-2", venda_id: "venda-comum" })]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  // Ajuste 1 da revisão: a venda com desconto que já tinha entrado no banco sem
  // autorização (antes da migration, ou pelo recuo) e volta pela fila porque a
  // resposta se perdeu cai no ja_existia. Antes, o gatilho a recusava com GMD01
  // e ela ficava guardada para sempre, com um aviso falso de que não estava no
  // caixa (o caso está no cenário 104, bloco 13).
  it("a venda com desconto que já estava no banco sai da fila no reenvio, sem ficar guardada", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await act(async () => {
      await app.current.addSale(VENDA_COM_DESCONTO);
    });
    // A primeira tentativa chegou ao banco; a resposta é que se perdeu.
    banco.vendas.set("venda-aba-antiga", { id: "venda-aba-antiga", valor_ajuste: -5, total: 45 });
    await rede(true);
    expect(filaOffline.tamanho()).toBe(0);
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(screen.queryByText("Uma venda está guardada neste aparelho")).toBeNull();
    expect(reportarFalha).not.toHaveBeenCalled();
  });
  // Ajuste 2 da revisão: a venda com desconto já gravada sem autorização volta
  // pela fila com o estabelecimento bloqueado pela mensalidade. A regra de
  // leitura das vendas a esconde da consulta do gatilho, e ela fica guardada.
  // Regularizada a mensalidade, a senha do gerente no aviso voltava "Esta venda
  // já foi registrada", e a venda ficava no aviso para sempre, dizendo que não
  // entrou no caixa (o caso está no cenário 104, bloco 14).
  it("a venda guardada que o banco diz já registrada sai da guarda e da fila, sem gravar nada", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await act(async () => {
      await app.current.addSale(VENDA_COM_DESCONTO);
    });
    // A primeira tentativa chegou ao banco (antes da migration); a resposta se perdeu.
    banco.vendas.set("venda-aba-antiga", { id: "venda-aba-antiga", valor_ajuste: -5, total: 45 });
    banco.mensalidadeBloqueada = true;
    await rede(true);
    expect(filaOffline.tamanho()).toBe(1);
    expect(app.current.vendasGuardadas).toEqual([expect.objectContaining({ vendaId: "venda-aba-antiga" })]);

    // A mensalidade é regularizada. A venda guardada não sobe sozinha.
    banco.mensalidadeBloqueada = false;
    await rede(false);
    await rede(true);
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(1);
    expect(filaOffline.tamanho()).toBe(1);

    // No aviso, o banco diz que a venda já está registrada: ela sai da guarda,
    // o reenvio cai no ja_existia e ela sai da fila e do aviso.
    await digitarSenhaEAutorizar("senha-do-gil");
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(2);
    expect(filaOffline.tamanho()).toBe(0);
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(screen.queryByText("Uma venda está guardada neste aparelho")).toBeNull();
    // Nada foi gravado: nem autorização, nem outra venda.
    expect(banco.autorizacoes.size).toBe(0);
    expect(banco.vendas.get("venda-aba-antiga")).toEqual({ id: "venda-aba-antiga", valor_ajuste: -5, total: 45 });
    expect(reportarFalha).not.toHaveBeenCalled();
  });
});



// A-01 da revisão de segurança da rodada 210. Dois estabelecimentos no mesmo
// navegador: o caixa de A sai e alguém de B entra na mesma aba. A lista das
// vendas guardadas era calculada com o estabelecimento da sessão só nas
// releituras da fila (hidratação, fim de cada passada do reenvio, outra aba,
// liberar), e nem o logout nem o login reliam. Enquanto a carga de B rodava (o
// reenvio só roda depois dela), o aviso mostrava a venda de A (comanda, total,
// desconto) e deixava digitar a senha: a autorização ia com o login de B e o id
// da venda de A, e o liberar tirava a venda de A da guarda.
describe("troca de estabelecimento na mesma aba (A-01 da revisão de segurança da rodada 210)", () => {
  const TENANT_B = "66666666-6666-6666-6666-666666666666";
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const tokenDe = (tenant, sub) => `${b64url({ alg: "HS256" })}.${b64url({ sub, app_metadata: { tenant_id: tenant } })}.x`;
  const TOKEN_B = tokenDe(TENANT_B, "auth-b");
  const PERFIL_B = { id: 2, name: "Bia", username: "bia", role: "admin", auth_id: "auth-b", permissions: null };
  const TITULO_DO_AVISO = "Uma venda está guardada neste aparelho";

  /** Segura a próxima carga do estabelecimento até o teste soltar. */
  function segurarProximaCarga() {
    const carga = {};
    buscarBootstrapTenant.mockImplementationOnce(() => new Promise((resolver) => {
      carga.soltar = () => resolver({ data: null, error: null });
    }));
    return carga;
  }

  /**
   * Entra como no salão: o Auth devolve o token do estabelecimento e o perfil
   * é achado. Não espera a carga: devolve a promessa do login dentro de um
   * objeto, senão a função assíncrona esperaria por ela.
   */
  async function entrar(app, perfil, token) {
    banco.perfil = perfil;
    banco.sessao = { access_token: token, user: { id: perfil.auth_id } };
    banco.proximoLogin = { data: { user: { id: perfil.auth_id }, session: { access_token: token } }, error: null };
    window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: token }));
    let login;
    await act(async () => { login = app.current.login(perfil.username, "senha"); });
    for (let i = 0; i < 5; i++) await act(async () => {});
    return { login };
  }

  async function sair(app) {
    await act(async () => { await app.current.logout(); });
    for (let i = 0; i < 3; i++) await act(async () => {});
    expect(app.current.currentUser).toBeNull();
  }

  async function soltar(carga, login) {
    await act(async () => { carga.soltar(); });
    let r;
    await act(async () => { r = await login; });
    expect(r).toEqual({ ok: true });
    for (let i = 0; i < 5; i++) await act(async () => {});
  }

  const opDeA = () => filaOffline.listar().find((op) => op.payload?.id === "venda-aba-antiga");

  /**
   * A guarda a venda com desconto, sai, e B entra com a carga de B ainda
   * rodando. `desenhos` guarda, de cada desenho, quem estava logado e as vendas
   * guardadas que o contexto expunha.
   */
  async function vendaDeAGuardadaEBEntrando() {
    const desenhos = [];
    const app = montar((ctx) => desenhos.push({ usuario: ctx.currentUser?.username ?? null, vendas: ctx.vendasGuardadas }));
    await act(async () => {});
    await rede(false);
    await act(async () => { await app.current.addSale(VENDA_COM_DESCONTO); });
    await rede(true);
    expect(opDeA()).toMatchObject({ __tenant: TENANT_DE_TESTE, retida: expect.objectContaining({ codigo: "GMD01" }) });
    expect(screen.getByText(TITULO_DO_AVISO)).toBeInTheDocument();

    await sair(app);
    const cargaDeB = segurarProximaCarga();
    const { login: loginDeB } = await entrar(app, PERFIL_B, TOKEN_B);
    expect(app.current.currentUser).toMatchObject({ username: "bia" });
    expect(app.current.loading).toBe(true);
    return { app, cargaDeB, loginDeB, desenhos };
  }

  it("o aviso de B não mostra a venda guardada de A, nem durante a carga de B nem depois", async () => {
    const { app, cargaDeB, loginDeB, desenhos } = await vendaDeAGuardadaEBEntrando();

    expect(app.current.vendasGuardadas).toEqual([]);
    expect(screen.queryByText(TITULO_DO_AVISO)).toBeNull();
    expect(screen.queryByText(/Comanda 12/)).toBeNull();
    expect(screen.queryByLabelText(/Senha do gerente ou admin para autorizar a Comanda 12/)).toBeNull();

    await soltar(cargaDeB, loginDeB);
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(screen.queryByText(TITULO_DO_AVISO)).toBeNull();
    // Nem um desenho só, sem ninguém logado ou com B, expôs a venda de A: a
    // lista não depende de ser relida a tempo.
    expect(desenhos.some((d) => d.usuario === "ana" && d.vendas.length === 1)).toBe(true);
    expect(desenhos.filter((d) => d.usuario !== "ana" && d.vendas.length > 0)).toEqual([]);
    // A venda de A continua guardada no aparelho, de A.
    expect(opDeA()).toMatchObject({ __tenant: TENANT_DE_TESTE, retida: expect.objectContaining({ codigo: "GMD01" }) });
  });

  it("liberar pela sessão de B não tira a venda de A da guarda nem chama a autorização com o id dela", async () => {
    const { app, cargaDeB, loginDeB } = await vendaDeAGuardadaEBEntrando();
    const { uid } = opDeA();

    // A ação de liberar com o uid da venda de A (uma referência que tenha
    // sobrado na tela, por exemplo) não mexe na fila de outro estabelecimento.
    await act(async () => { app.current.liberarVendaGuardada(uid); });
    expect(opDeA().retida).toMatchObject({ motivo: "desconto_sem_autorizacao", codigo: "GMD01" });

    await soltar(cargaDeB, loginDeB);
    expect(opDeA().retida).toMatchObject({ motivo: "desconto_sem_autorizacao", codigo: "GMD01" });
    expect(banco.rpcs.filter((c) => c.nome === "autorizar_desconto")).toEqual([]);
    expect(banco.autorizacoes.size).toBe(0);
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(1);
  });

  it("quando A volta a entrar, a venda dele aparece de novo no aviso, guardada como estava, e sobe com a senha", async () => {
    const { app, cargaDeB, loginDeB } = await vendaDeAGuardadaEBEntrando();
    await soltar(cargaDeB, loginDeB);
    await sair(app);

    // A entra de novo: a venda dele está no aviso já durante a carga.
    const cargaDeA = segurarProximaCarga();
    const { login: loginDeA } = await entrar(app, PERFIL_DE_TESTE, TOKEN_DE_TESTE);
    expect(app.current.currentUser).toMatchObject({ username: "ana" });
    expect(app.current.loading).toBe(true);
    expect(app.current.vendasGuardadas).toEqual([expect.objectContaining({ vendaId: "venda-aba-antiga", desconto: 5, total: 45 })]);
    expect(screen.getByText(TITULO_DO_AVISO)).toBeInTheDocument();

    // O reenvio da sessão de A não a manda de novo sozinha.
    await soltar(cargaDeA, loginDeA);
    expect(gravacoesDa("venda-aba-antiga")).toHaveLength(1);
    expect(screen.getByText(/Comanda 12, total R\$\s?45,00, desconto de R\$\s?5,00/)).toBeInTheDocument();

    // O gerente de A autoriza no aviso, e a venda sobe como antes.
    await digitarSenhaEAutorizar("senha-do-gil");
    expect(banco.autorizacoes.get("venda-aba-antiga")).toMatchObject({ p_venda_id: "venda-aba-antiga", p_valor: 5 });
    expect(banco.vendas.has("venda-aba-antiga")).toBe(true);
    expect(filaOffline.tamanho()).toBe(0);
    expect(app.current.vendasGuardadas).toEqual([]);
  });

  it("recarregar a página sem internet, logado no mesmo estabelecimento, mostra a venda guardada dele no aviso", async () => {
    // A venda com desconto de A fica guardada, como no primeiro teste.
    const app = montar();
    await act(async () => {});
    await rede(false);
    await act(async () => { await app.current.addSale(VENDA_COM_DESCONTO); });
    await rede(true);
    expect(opDeA()).toMatchObject({ __tenant: TENANT_DE_TESTE, retida: expect.objectContaining({ codigo: "GMD01" }) });
    cleanup();

    // Recarrega a página sem internet: a sessão volta pelo que ficou guardado
    // no aparelho, sem o Auth responder, e o reenvio não roda. A releitura na
    // troca de login é o único caminho para a venda chegar ao aviso.
    window.sessionStorage.setItem("kora_session", JSON.stringify({ user: PERFIL_DE_TESTE, at: Date.now() }));
    guardarTokenDeTeste();
    banco.online = false;
    banco.sessao = null;
    const depois = montar();
    for (let i = 0; i < 10; i++) await act(async () => {});
    expect(depois.current.currentUser).toMatchObject({ username: "ana" });
    expect(depois.current.vendasGuardadas).toEqual([expect.objectContaining({ vendaId: "venda-aba-antiga", desconto: 5, total: 45 })]);
    expect(screen.getByText(/Comanda 12, total R\$\s?45,00, desconto de R\$\s?5,00/)).toBeInTheDocument();
  });
});
