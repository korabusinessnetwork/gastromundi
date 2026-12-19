// Fila local de operações offline (Leva 11 — offline-first).
//
// Lógica pura sobre um storage injetável (localStorage no app, Map nos
// testes). Cada operação ganha um `uid` próprio, o que permite drenar a
// fila com segurança mesmo que novas operações entrem durante o envio:
// só as processadas saem, o resto (inclusive o que chegou no meio) fica.

export const CHAVE_FILA_PENDING = "kora.fila.pending.v1";

const uidOp = () =>
  (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function criarFila({ storage, chave = CHAVE_FILA_PENDING }) {
  const ler = () => {
    try {
      const bruto = storage.getItem(chave);
      const ops = bruto ? JSON.parse(bruto) : [];
      return Array.isArray(ops) ? ops : [];
    } catch {
      return []; // storage corrompido/indisponível nunca derruba o app
    }
  };
  const gravar = (ops) => {
    try { storage.setItem(chave, JSON.stringify(ops)); } catch { /* storage cheio/bloqueado — fila vive só em memória */ }
  };

  return {
    listar: ler,
    tamanho: () => ler().length,
    // Devolve o novo tamanho da fila (para o contador da UI).
    enfileirar(op) {
      const ops = ler();
      ops.push({ ...op, uid: uidOp(), enfileiradaEm: new Date().toISOString() });
      gravar(ops);
      return ops.length;
    },
    removerPorUid(uids) {
      gravar(ler().filter((op) => !uids.has(op.uid)));
    },
    // Muda campos de uma op guardada sem tirá-la do lugar (rodada 210: marcar
    // e liberar a venda guardada).
    atualizarPorUid(uid, patch) {
      gravar(ler().map((op) => (op.uid === uid ? { ...op, ...patch } : op)));
    },
    limpar() { gravar([]); },
  };
}

// Drena a fila em ordem (FIFO). `executar(op)` segue o contrato do
// supabase-js: resolve com { error }. Destinos possíveis por op:
//   sucesso        → sai da fila;
//   erro de rede   → para tudo e mantém o restante (a internet caiu de novo);
//   erro definitivo→ sai da fila (repetir não resolve) e volta em `falhas`
//                    para o chamador dar visibilidade;
//   guardar        → (rodada 210) a recusa que só uma pessoa resolve, como a
//                    venda com desconto sem autorização: a op fica na fila,
//                    marcada em `retida`, e as passadas seguintes a pulam até
//                    alguém liberar (`atualizarPorUid(uid, { retida: null })`).
//                    Volta em `guardadas` para o chamador avisar. A recusa
//                    pode dizer de qual venda a op depende (`vendaId`), para
//                    a receita e a nota da venda guardada saírem da guarda
//                    junto com ela (ajuste 1 da revisão).
//
// ISOLAMENTO MULTI-TENANT (hardening): `tenantAtual` (tenant_id do JWT da
// sessão atual). Uma op carimbada com `__tenant` de OUTRO tenant nunca é
// executada na sessão atual — é PULADA e MANTIDA na fila (sem executar, sem
// remover), para ser drenada quando o tenant dono voltar a logar. Sem isso,
// se dois tenants dividem a mesma origem (preview/IP/apex/localhost), as
// escritas enfileiradas por A poderiam ser reenviadas na sessão de B. Op sem
// `__tenant` também fica na fila quando há um tenant logado (D-08).
export async function drenarFila({ fila, executar, isErroDeRede, tenantAtual = undefined }) {
  const ops = fila.listar();
  const processadas = new Set();
  const falhas = [];
  const guardadas = [];
  let enviadas = 0;

  for (const op of ops) {
    // Guardada esperando uma pessoa (rodada 210): não sobe sozinha, nem é
    // reenviada a cada passada.
    if (op.retida) continue;
    // Op de outro estabelecimento, ou sem carimbo (D-08), não sai nesta
    // sessão: o servidor gravaria no estabelecimento de quem está logado.
    // Fica na fila para o dono.
    if (tenantAtual !== undefined && (op.__tenant ?? null) !== (tenantAtual ?? null)) {
      continue;
    }
    const { error } = await executar(op);
    if (!error) {
      processadas.add(op.uid);
      enviadas += 1;
      continue;
    }
    // D-03: pendência que deve insistir (nota fiscal que ainda não saiu)
    // fica na fila sem travar as operações seguintes.
    if (error.manterNaFila) continue;
    if (error.guardarNaFila) {
      fila.atualizarPorUid(op.uid, {
        retida: {
          motivo: error.motivoGuardada ?? null,
          codigo: error.code ?? null,
          em: new Date().toISOString(),
          ...(error.vendaId ? { vendaId: error.vendaId } : {}),
        },
      });
      guardadas.push({ op, error });
      continue;
    }
    if (isErroDeRede(error)) break;
    processadas.add(op.uid);
    falhas.push({ op, error });
  }

  fila.removerPorUid(processadas);
  return { enviadas, falhas, guardadas, restantes: fila.tamanho() };
}
