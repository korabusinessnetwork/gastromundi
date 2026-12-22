import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Ajuste 2 da revisão da rodada 240: a conciliação das notas do emissor nas
 * funções do servidor (reenviar-nfce e emitir-nfce), com o banco em memória e
 * o emissor simulado. Nenhuma chamada de rede: o adaptador é um objeto com
 * consultarNfce e emitirNfce de mentira, e as funções do service_role
 * (credenciaisFiscais.ts) são trocadas por dublês. Os tokens são de mentira.
 */

const cofre = vi.hoisted(() => ({
  guardados: [],
  descartados: [],
  cadastro: null,
  emissor: null,
}));

vi.mock("../../../../../supabase/functions/_shared/credenciaisFiscais.ts", () => ({
  lerEnviosDoProvedor: vi.fn(async (_tenant, venda) => cofre.guardados.filter((g) => venda == null || g.vendaId === venda)),
  descartarEnvioDoProvedor: vi.fn(async (_tenant, nota) => {
    cofre.descartados.push(nota);
    cofre.guardados = cofre.guardados.filter((g) => g.notaId !== nota);
  }),
  carregarTokenDoProvedor: vi.fn(async () => cofre.cadastro),
  provedorFiscalDoServidor: vi.fn(() => cofre.emissor),
  guardarEnvioDoProvedor: vi.fn(async () => {}),
}));

import { reenviarPelaBrasilNfe } from "../../../../../supabase/functions/reenviar-nfce/pelaBrasilNfe.ts";
import {
  conciliarNotaDoEmissorAntesDaSefaz,
  emitirPelaBrasilNfe,
} from "../../../../../supabase/functions/emitir-nfce/pelaBrasilNfe.ts";

const TENANT = "11111111-1111-4111-8111-111111111111";
const VENDA = "22222222-2222-4222-8222-222222222222";
const ID_INTERNO = `${TENANT}-${VENDA}`.replace(/-/g, "").replace(/^(.{32})/, "$1-");
const CHAVE = "4".repeat(44);
const TOKEN = "empresa-token-de-mentira-0002";

/** Banco em memória com o pedaço do PostgREST que estas funções usam. */
function bancoSimulado(linhas, { updateFalha = false, selectErro = null } = {}) {
  const tabela = linhas.map((l) => ({ ...l }));
  const updates = [];
  const consulta = (filtros) => tabela.filter((l) => filtros.every((f) => f(l)));
  const builder = () => {
    const filtros = [];
    let acao = "select";
    let patch = null;
    const b = {
      select: () => b,
      eq: (col, val) => { filtros.push((l) => l[col] === val); return b; },
      in: (col, vals) => { filtros.push((l) => vals.includes(l[col])); return b; },
      order: () => b,
      limit: () => b,
      update: (p) => { acao = "update"; patch = p; return b; },
      then: (ok, erro) => {
        let r;
        if (acao === "update") {
          updates.push({ filtros, patch });
          if (updateFalha) r = { data: null, error: { code: "PGRST301", message: "JWT expired" } };
          else {
            for (const l of consulta(filtros)) Object.assign(l, patch);
            r = { data: null, error: null };
          }
        } else if (selectErro) {
          r = { data: null, error: { code: selectErro, message: "erro de leitura" } };
        } else {
          r = { data: consulta(filtros).map((l) => ({ ...l })), error: null };
        }
        return Promise.resolve(r).then(ok, erro);
      },
    };
    return b;
  };
  return {
    cliente: { from: () => builder(), rpc: vi.fn(async () => ({ data: null, error: { code: "teste" } })) },
    tabela,
    updates,
  };
}

function emissorSimulado({ consulta, envio } = {}) {
  return {
    consultarNfce: vi.fn(async () => consulta ?? { Encontrada: true, Nota: { Status: 5 } }),
    emitirNfce: vi.fn(async () => envio ?? { ReturnNF: { Ok: true, ChaveNF: CHAVE, NumeroProtocolo: "1", CodStatusRespostaSefaz: 100 } }),
  };
}

const autorizadaNoEmissor = (numero = 7) => ({
  Encontrada: true, Nota: { Status: 1, Chave: CHAVE, NumeroProtocolo: "135000000000001", Numero: numero, CodStatusResposta: 100 },
});

function guardado(extra = {}) {
  return {
    notaId: "nota-1", vendaId: VENDA, identificadorInterno: ID_INTERNO, numero: 7, serie: 1, tpAmb: 2,
    chave: "5".repeat(44), dhEmi: "2026-12-22T10:00:00.000Z", vNF: 10,
    envio: { ModeloDocumento: 65, TipoAmbiente: 2, Numero: 7, Serie: 1, IdentificadorInterno: ID_INTERNO },
    ...extra,
  };
}

function linhaPendente(extra = {}) {
  return {
    id: "nota-1", tenant_id: TENANT, venda_id: VENDA, chave: "5".repeat(44), numero: 7, serie: 1, status: "pendente",
    provedor: "brasilnfe", tp_amb: 2, tp_emis: 1, dh_emi: "2026-12-22T10:00:00.000Z", v_nf: 10, xml_tipo: null,
    tentativas: 0, created_at: "2026-12-22T10:00:00.000Z",
    ...extra,
  };
}

const config = { tenant_id: TENANT, ambiente: 2, serie: 1, crt: 1, proximo_numero: 8 };
const json = (corpo, status = 200) => ({ corpo, status });

/** reivindicar e atualizar como os da reenviar-nfce/index.ts, sobre o banco simulado. */
function ferramentasDoReenvio(banco) {
  return {
    reivindicar: vi.fn(async (_s, id) => banco.tabela.some((l) => l.id === id && l.status === "pendente")),
    atualizar: vi.fn(async (s, id, patch) => {
      const { error } = await s.from("nfce_emitidas").update(patch).eq("id", id);
      return !error;
    }),
  };
}

beforeEach(() => {
  cofre.guardados = [];
  cofre.descartados = [];
  cofre.cadastro = { provedor: "brasilnfe", situacao: "cadastrada", ambiente: 2, token: TOKEN };
  cofre.emissor = null;
});

describe("reenvio pelo emissor: o envio guardado só sai quando a nota foi gravada", () => {
  it("a gravação do desfecho falha (JWT vencido, PostgREST fora): o envio guardado continua", async () => {
    const banco = bancoSimulado([linhaPendente()], { updateFalha: true });
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco) });
    expect(r.status).toBe(200);
    expect(cofre.descartados).toEqual([]);
    expect(cofre.guardados).toHaveLength(1);
    expect(r.corpo.falhas).toBe(1);
    expect(r.corpo.autorizadas).toBe(0);
  });

  it("a gravação dá certo: a nota fecha e o envio sai", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco) });
    expect(r.corpo.autorizadas).toBe(1);
    expect(cofre.descartados).toEqual(["nota-1"]);
    expect(banco.tabela[0].status).toBe("autorizada");
  });
});

describe("reenvio pelo emissor: envio guardado cuja nota não está mais pendente", () => {
  it("a nota já foi gravada como autorizada e o descarte tinha falhado: confere no emissor e descarta, sem reivindicar", async () => {
    const banco = bancoSimulado([linhaPendente({ status: "autorizada", chave: CHAVE, xml_tipo: "proc" })]);
    cofre.guardados = [guardado({ chave: CHAVE })];
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const f = ferramentasDoReenvio(banco);
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...f });
    expect(f.reivindicar).not.toHaveBeenCalled();
    expect(cofre.emissor.emitirNfce).not.toHaveBeenCalled();
    expect(cofre.descartados).toEqual(["nota-1"]);
    expect(r.corpo.travadas).toBe(0);
  });

  it("a linha foi mudada para rejeitada no app, mas a nota está autorizada no emissor: a linha volta a ser a do emissor e o envio sai", async () => {
    const banco = bancoSimulado([linhaPendente({ status: "rejeitada" })]);
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco) });
    expect(banco.tabela[0].status).toBe("autorizada");
    expect(banco.tabela[0].chave).toBe(CHAVE);
    expect(cofre.descartados).toEqual(["nota-1"]);
    expect(r.corpo.autorizadas).toBe(1);
  });

  it("a nota foi rejeitada e o emissor não tem a nota: só descarta, nunca manda de novo", async () => {
    const banco = bancoSimulado([linhaPendente({ status: "rejeitada" })]);
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado({ consulta: { Encontrada: false } });
    await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco) });
    expect(cofre.emissor.emitirNfce).not.toHaveBeenCalled();
    expect(cofre.descartados).toEqual(["nota-1"]);
    expect(banco.tabela[0].status).toBe("rejeitada");
  });

  it("a linha diz autorizada e o emissor diz que não tem a nota: não mexe em nada (fica para o suporte)", async () => {
    const banco = bancoSimulado([linhaPendente({ status: "autorizada", chave: CHAVE })]);
    cofre.guardados = [guardado({ chave: CHAVE })];
    cofre.emissor = emissorSimulado({ consulta: { Encontrada: false } });
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco) });
    expect(cofre.descartados).toEqual([]);
    expect(banco.tabela[0].status).toBe("autorizada");
    expect(r.corpo.falhas).toBe(1);
  });

  it("ainda em processamento no emissor: o envio continua guardado", async () => {
    const banco = bancoSimulado([linhaPendente({ status: "rejeitada" })]);
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado();
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco) });
    expect(cofre.descartados).toEqual([]);
    expect(r.corpo.aindaPendentes).toBe(1);
  });
});

describe("reenvio com a Sefaz direta: a nota do emissor sem envio guardado também é conferida", () => {
  it("linha pendente do emissor sem envio: consulta pelo IdentificadorInterno e pelo número, e fecha", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco), sefazDireta: true });
    expect(r).not.toBeNull();
    expect(cofre.emissor.consultarNfce).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ IdentificadorInterno: ID_INTERNO, TipoAmbiente: 2 }));
    expect(cofre.emissor.emitirNfce).not.toHaveBeenCalled();
    expect(banco.tabela[0].status).toBe("autorizada");
  });

  it("sem nota do emissor esperando: devolve null e não consulta nada", async () => {
    const banco = bancoSimulado([]);
    cofre.emissor = emissorSimulado();
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco), sefazDireta: true });
    expect(r).toBeNull();
    expect(cofre.emissor.consultarNfce).not.toHaveBeenCalled();
  });
});

describe("Sefaz direta com o banco ainda sem a coluna provedor (função publicada antes da migration)", () => {
  it("a emissão segue pela Sefaz", async () => {
    const banco = bancoSimulado([], { selectErro: "42703" });
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r).toBeNull();
  });

  it("o reenvio não acrescenta nada do emissor", async () => {
    const banco = bancoSimulado([], { selectErro: "42703" });
    const r = await reenviarPelaBrasilNfe({ supabase: banco.cliente, config, limite: 20, ...ferramentasDoReenvio(banco), sefazDireta: true });
    expect(r).toBeNull();
  });

  it("outra falha de leitura na emissão não deixa a Sefaz emitir às cegas", async () => {
    const banco = bancoSimulado([], { selectErro: "08006" });
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r.status).toBe(500);
  });
});

describe("emissão pela Sefaz direta: a venda com nota do emissor pendente sem envio guardado não sai de novo", () => {
  it("a nota ainda está em processamento no emissor: devolve o erro de pendente, nada pela Sefaz", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.emissor = emissorSimulado();
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r).not.toBeNull();
    expect(r.corpo.status).toBe("erro");
    expect(r.corpo.pendenteNoEmissor).toBe(true);
    expect(cofre.emissor.emitirNfce).not.toHaveBeenCalled();
  });

  it("a nota está autorizada no emissor: devolve a nota dele, idempotente", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r.corpo.status).toBe("autorizada");
    expect(r.corpo.chave).toBe(CHAVE);
    expect(r.corpo.idempotente).toBe(true);
  });

  it("o emissor nunca recebeu a nota: a linha vira rejeitada (número para inutilizar) e a Sefaz segue", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.emissor = emissorSimulado({ consulta: { Encontrada: false } });
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r).toBeNull();
    expect(banco.tabela[0].status).toBe("rejeitada");
  });

  it("o servidor do emissor está desligado, mas o estabelecimento tem token: não emite pela Sefaz por cima", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.emissor = null;
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r.corpo.pendenteNoEmissor).toBe(true);
  });

  it("estabelecimento que nunca teve token no emissor: a linha não pode ser nota do emissor, a Sefaz segue", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.cadastro = null;
    cofre.emissor = emissorSimulado();
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r).toBeNull();
    expect(cofre.emissor.consultarNfce).not.toHaveBeenCalled();
  });

  it("venda sem nota do emissor: nem lê o cadastro", async () => {
    const banco = bancoSimulado([linhaPendente({ provedor: null, xml_tipo: "assinado" })]);
    cofre.emissor = emissorSimulado();
    const r = await conciliarNotaDoEmissorAntesDaSefaz({ supabase: banco.cliente, config, vendaId: VENDA, emitCupom: {}, json });
    expect(r).toBeNull();
    expect(cofre.emissor.consultarNfce).not.toHaveBeenCalled();
  });
});

describe("emissão pelo emissor: a recusa de cadastro vale só para reservar número novo", () => {
  const emitir = (banco) => emitirPelaBrasilNfe({
    supabase: banco.cliente, config, venda: { itens: [], pagamentos: [] }, vendaId: VENDA, emitCupom: {},
    enriquecer: async () => ({ itens: [], faltando: [] }), descreverFaltando: () => "", json,
  });

  it("cadastro em outro ambiente e a venda já tem nota autorizada: devolve a própria nota", async () => {
    const banco = bancoSimulado([linhaPendente({ status: "autorizada", chave: CHAVE, protocolo: "1" })]);
    cofre.cadastro = { ...cofre.cadastro, ambiente: 1 };
    cofre.emissor = emissorSimulado();
    const r = await emitir(banco);
    expect(r.corpo.status).toBe("autorizada");
    expect(r.corpo.idempotente).toBe(true);
  });

  it("cadastro em outro ambiente e a venda tem nota pendente com envio guardado: concilia com o token", async () => {
    const banco = bancoSimulado([linhaPendente()]);
    cofre.cadastro = { ...cofre.cadastro, ambiente: 1 };
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    const r = await emitir(banco);
    expect(r.corpo.status).toBe("autorizada");
    expect(cofre.descartados).toEqual(["nota-1"]);
  });

  it("cadastro em outro ambiente e venda sem nota: sem_chave, sem gastar número", async () => {
    const banco = bancoSimulado([]);
    cofre.cadastro = { ...cofre.cadastro, ambiente: 1 };
    cofre.emissor = emissorSimulado();
    const r = await emitir(banco);
    expect(r.corpo.status).toBe("sem_chave");
    expect(r.corpo.motivo).toBe("provedor_outro_ambiente");
    expect(banco.cliente.rpc).not.toHaveBeenCalled();
  });

  it("a gravação da conciliação falha: o envio guardado continua", async () => {
    const banco = bancoSimulado([linhaPendente()], { updateFalha: true });
    cofre.guardados = [guardado()];
    cofre.emissor = emissorSimulado({ consulta: autorizadaNoEmissor() });
    await emitir(banco);
    expect(cofre.descartados).toEqual([]);
  });
});
