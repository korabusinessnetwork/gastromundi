// O banco de mentira das comandas abertas e do arquivo delas (rodada 348).
//
// Faz o que o banco de verdade faz com uma comanda que já saiu das abertas: gravar_itens_comanda devolve nulo, sem
// erro, e a mudança de mesa não acha linha nenhuma. A que sai (paga, cancelada, esvaziada) deixa cópia no arquivo,
// como o gatilho arquivar_comanda e a excluir_comanda_conferida (migrations 20270209 e 20270521).
//
// Uso no teste:
//   vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
//   import { banco } from "@/test/bancoDasComandas";

export const SEM_REDE = { message: "TypeError: Failed to fetch" };

const total = (items) => items.filter((i) => !i.cancelado).reduce((s, i) => s + i.price * i.qty, 0);
const copia = (valor) => (valor === undefined ? undefined : structuredClone(valor));

/** O `@>` do Postgres, no que as consultas daqui usam. */
function contem(valor, parte) {
  if (Array.isArray(parte)) return Array.isArray(valor) && parte.every((p) => valor.some((v) => contem(v, p)));
  if (parte && typeof parte === "object") {
    return Boolean(valor) && typeof valor === "object" && !Array.isArray(valor) && Object.entries(parte).every(([k, v]) => contem(valor[k], v));
  }
  return valor === parte;
}

export const banco = {};

/** O estado de partida: com internet, a mensalidade em dia, ninguém logado e nenhuma comanda. */
export function reiniciarBanco(estado = {}) {
  for (const chave of Object.keys(banco)) delete banco[chave];
  Object.assign(banco, {
    online: true, emDia: true, perfil: null, sessao: null, proximoLogin: null,
    comandas: [], arquivo: [], logs: [],
    // O resto que uma tela lê (products, config...), por tabela.
    tabelas: {},
    // O que foi ao banco, na ordem: as funções chamadas, e as gravações em `pending`.
    funcoes: [], gravacoes: [],
    // `antes[função ou "insert"]`: roda uma vez, antes de o banco fazer; `perder[...]`: o banco faz, e a internet cai
    // antes de a resposta chegar.
    // `falhas[...]`: uma vez, o banco responde com este erro. `respostas[função]`: o que ela responde; uma função que
    // devolve undefined deixa o banco responder como sempre.
    antes: {}, perder: {}, falhas: {}, respostas: {}, ouvintes: {},
    // Quantos milésimos cada resposta demora: com zero, elas chegam juntas, e a tela não se desenha no meio.
    atraso: 0,
    // A trava do garçom (GMC09, migration 20270521), para o teste em que ele entra depois do caixa.
    garcomNaoTira: false,
    // O tempo real devolve a quem gravou a linha inteira do banco, a cada mudança em `pending`, até a de pegar a trava:
    // "antes" ou "depois" de a resposta chegar. Nulo: só chega o que o teste manda por `ouvintes`.
    eco: null,
  }, estado);
}
reiniciarBanco();

export const aberta = (id) => banco.comandas.find((c) => c.id === id);

/** A comanda sai das abertas em outro aparelho, com a cópia no arquivo. O tempo real só avisa se `avisar`. */
export function fecharEmOutroAparelho(id, { status, avisar = false } = {}) {
  const comanda = aberta(id);
  if (!comanda) return;
  arquivar(status ? { ...comanda, status } : comanda);
  if (avisar) banco.ouvintes.pending?.({ eventType: "DELETE", old: { id } });
}

function arquivar(comanda, id = comanda.id) {
  banco.comandas = banco.comandas.filter((c) => c.id !== comanda.id);
  banco.arquivo.push({ id, comanda: comanda.comanda, mesa: comanda.mesa ?? null, arquivada_em: new Date().toISOString(), dados: copia(comanda) });
}

const GMC09 = { code: "GMC09", message: "O garçom não tira nem diminui item já lançado. Use a lixeira do item ou “Transferir itens”, com a senha do administrador ou do gerente." };
const ehGarcom = () => banco.garcomNaoTira && banco.perfil?.role === "garcom";
const ativos = (items) => items.filter((i) => !i.cancelado);

// O que uma conta paga ou uma transferência mudou em cada linha fica na comanda (`itens_transferidos`: uid, chave e diferença), e
// a linha leva as chaves em `transferencias`. A que falta na lista de quem grava é a que ele não viu, e entra na conta
// (gravar_itens_comanda e com_as_transferencias, migration 20270521).
const naoViu = (movidas, i) => movidas.filter(({ uid, chave }) => uid === i.uid && !i.transferencias?.includes(chave));
const comOQueNaoViu = (movidas, noBanco) => (i) => {
  const mudou = naoViu(movidas, i).reduce((s, { qtd }) => s + qtd, 0);
  // A lista velha do garçom não diminui nada: fica a maior quantidade.
  const daLa = ehGarcom() ? noBanco.find(({ uid }) => uid === i.uid)?.qty ?? 0 : 0;
  const qty = Math.max((i.qty ?? 1) + mudou, daLa);
  if (i.cancelado || qty === (i.qty ?? 1)) return [i];
  return qty > 0 ? [{ ...i, qty }] : [];
};
const comAsMarcas = (movidas, items) => items.map((i) => {
  const faltam = i.cancelado ? [] : naoViu(movidas, i).map(({ chave }) => chave);
  return faltam.length > 0 ? { ...i, transferencias: [...(i.transferencias ?? []), ...new Set(faltam)] } : i;
});

/** As funções que o banco recusa, antes de fazer qualquer coisa. */
const RECUSAS = {
  // O garçom que conhecia a linha e não a mandou de volta quer tirá-la.
  gravar_itens_comanda: ({ p_id, p_items, p_base_uids }) => ehGarcom()
    && ativos(aberta(p_id)?.items ?? []).some((i) => (p_base_uids ?? []).includes(i.uid) && !p_items.some(({ uid }) => uid === i.uid)),
  excluir_comanda_conferida: ({ p_id }) => ehGarcom() && ativos(aberta(p_id)?.items ?? []).length > 0,
};

// O que a chamada de agora mudou em `pending`, para o eco.
let mudancas = [];
const mudou = (eventType, linha) => { mudancas.push(eventType === "DELETE" ? { eventType, old: { id: linha.id } } : { eventType, new: copia(linha) }); };
async function ecoar(avisos, espera) {
  for (let i = 0; i < espera; i++) await null;
  if (banco.online) for (const aviso of avisos) banco.ouvintes.pending?.(aviso);
}

const FUNCOES = {
  assinatura_atual_ativa: () => banco.emDia,
  gravar_itens_comanda({ p_id, p_items, p_base_uids }) {
    const comanda = banco.emDia ? aberta(p_id) : null;
    banco.gravacoes.push(comanda ? `itens:${p_id}` : `nula:${p_id}`);
    if (!comanda) return null;
    const conhecidos = [...(p_base_uids ?? []), ...p_items.map((i) => i.uid)];
    const movidas = comanda.itens_transferidos ?? [];
    const antes = JSON.stringify(p_items);
    comanda.items = copia(comAsMarcas(movidas, [...p_items.flatMap(comOQueNaoViu(movidas, comanda.items)), ...comanda.items.filter((i) => !conhecidos.includes(i.uid))]));
    comanda.total = total(comanda.items);
    mudou("UPDATE", comanda);
    return { items: copia(comanda.items), total: comanda.total, houve_mescla: JSON.stringify(comanda.items) !== antes };
  },
  excluir_comanda_conferida({ p_id, p_linhas, p_chave }) {
    const comanda = aberta(p_id);
    if (!comanda) return { saiu: false, comanda: null };
    // Já aconteceu, e a resposta se perdeu: o que sobrou não sai agora.
    if (comanda.itens_transferidos?.some(({ chave }) => chave === p_chave)) return { saiu: false, comanda: copia(comanda) };
    // De cada linha fica o que passa do que o aparelho conhecia.
    const sabia = (i) => p_linhas.filter((l) => l.uid === i.uid).reduce((s, l) => s + (l.qty ?? 1), 0);
    const fica = comanda.items.flatMap((i) => (i.qty > sabia(i) ? [{ ...i, qty: i.qty - sabia(i) }] : []));
    if (ativos(fica).length === 0) { arquivar(comanda); mudou("DELETE", comanda); return { saiu: true, comanda: null }; }
    const saiu = comanda.items.flatMap((i) => (sabia(i) > 0 ? [{ ...i, qty: Math.min(i.qty, sabia(i)) }] : []));
    // Nenhum item ativo sai: ninguém pagou nada, e a comanda fica como está.
    if (ativos(saiu).length === 0) return { saiu: false, comanda: copia(comanda) };
    banco.arquivo.push({ id: `${p_id}:sobra`, comanda: comanda.comanda, mesa: comanda.mesa ?? null, arquivada_em: new Date().toISOString(), dados: copia({ ...comanda, items: saiu }) });
    const movidas = saiu.map((i) => ({ uid: i.uid, chave: p_chave, qtd: -i.qty }));
    // Quem pagou foi embora, e leva os dados dele.
    Object.assign(comanda, {
      items: comAsMarcas(movidas, fica), total: total(fica), cliente_id: null, cliente_nome: null, itens_transferidos: [...(comanda.itens_transferidos ?? []), ...movidas],
    });
    mudou("UPDATE", comanda);
    return { saiu: false, comanda: copia(comanda) };
  },
};

const responder = async (nome, fazer) => {
  if (banco.atraso > 0) await new Promise((r) => { setTimeout(r, banco.atraso); });
  if (!banco.online) return { data: null, error: SEM_REDE };
  const antes = banco.antes[nome];
  if (antes) { delete banco.antes[nome]; await antes(); }
  const error = banco.falhas[nome];
  if (error) { delete banco.falhas[nome]; return { data: null, error }; }
  mudancas = [];
  const resposta = fazer();
  if (banco.eco === "antes") await ecoar(mudancas, 0);
  if (banco.eco === "depois") void ecoar(mudancas, 6);
  if (banco.perder[nome]) { delete banco.perder[nome]; banco.online = false; return { data: null, error: SEM_REDE }; }
  return resposta;
};

function consulta(executar) {
  const filtros = [];
  const b = { filtros };
  const filtro = (testa) => { filtros.push(testa); return b; };
  b.select = (colunas) => { b.colunas = colunas; return b; };
  for (const m of ["order", "limit", "not", "or", "range", "is", "gt", "lt"]) b[m] = () => b;
  b.eq = (coluna, valor) => { if (coluna === "id") b.id = valor; return filtro((l) => l[coluna] === valor); };
  b.neq = (coluna, valor) => filtro((l) => l[coluna] !== valor);
  b.in = (coluna, valores) => filtro((l) => valores.includes(l[coluna]));
  b.gte = (coluna, valor) => filtro((l) => l[coluna] === undefined || l[coluna] >= valor);
  b.lte = () => b;
  b.like = (coluna, molde) => filtro((l) => new RegExp(`^${molde.replaceAll("%", ".*")}$`).test(l[coluna]));
  b.contains = (coluna, parte) => filtro((l) => contem(l[coluna], typeof parte === "string" ? JSON.parse(parte) : parte));
  b.maybeSingle = () => { b.umaSo = true; return b; };
  b.single = b.maybeSingle;
  b.then = (ok, falha) => executar(b).then(ok, falha);
  return b;
}
/** Das comandas, só vem o que o `select` pediu: a trava não traz a comanda inteira, nem a leitura traz a trava que ninguém pediu. */
const soAsPedidas = (linha, { colunas }) => (linha ? copia(Object.fromEntries(String(colunas ?? "").split(",").map((c) => [c.trim(), linha[c.trim()] ?? null]))) : null);
const passam = (linhas, { filtros }) => linhas.filter((l) => filtros.every((testa) => testa(l)));

export const supabase = {
  from: (tabela) => ({
    select: (colunas) => {
      const b = consulta((q) => responder(`ler:${tabela}`, () => {
        if (tabela === "users") return { data: q.umaSo ? banco.perfil : [], error: null };
        // A regra da mensalidade esconde a comanda aberta também de quem lê.
        const todas = tabela === "pending" ? (banco.emDia ? banco.comandas : []) : tabela === "comandas_arquivadas"
          ? banco.arquivo.map((a) => ({ ...a, items: a.dados.items, itens_transferidos: a.dados.itens_transferidos ?? null }))
          : banco.tabelas[tabela] ?? [];
        const achadas = passam(todas, q);
        const linhas = tabela === "pending" ? achadas.map((c) => soAsPedidas(c, q)) : copia(achadas);
        return { data: q.umaSo ? linhas[0] ?? null : linhas, error: null };
      }));
      return b.select(colunas);
    },
    insert: (linha) => consulta(() => responder(tabela === "pending" ? "insert" : `insert:${tabela}`, () => {
      if (tabela === "pending") { banco.gravacoes.push(`nova:${linha.comanda}`); banco.comandas.push(copia(linha)); mudou("INSERT", linha); }
      if (tabela === "operator_logs") banco.logs.push(linha);
      return { data: null, error: null };
    })),
    upsert: (linha) => consulta(() => responder("upsert", () => {
      if (tabela === "pending" && !aberta(linha.id)) { banco.gravacoes.push(`nova:${linha.comanda}`); banco.comandas.push(copia(linha)); mudou("INSERT", linha); }
      return { data: null, error: null };
    })),
    update: (campos, opcoes) => consulta((q) => responder("update", () => {
      // Pegar a trava só dá certo se ela está livre, é de quem pede, ou venceu (`adquirirTravaDaComanda`).
      const presa = (c) => campos.editando_por && c.editando_por && c.editando_por !== campos.editando_por
        && Date.parse(c.editando_desde) > Date.now() - 5 * 60_000;
      const alvo = tabela === "pending" && banco.emDia ? passam(banco.comandas, q).filter((c) => !presa(c)) : [];
      for (const linha of alvo) { Object.assign(linha, copia(campos)); mudou("UPDATE", linha); }
      if (tabela === "pending" && !("editando_por" in campos)) banco.gravacoes.push(`mudou:${q.id}:${alvo.length}`);
      const data = q.umaSo ? soAsPedidas(alvo[0], q) : null;
      return { data, error: null, count: opcoes?.count === "exact" ? alvo.length : null };
    })),
    delete: () => consulta((q) => responder("delete", () => {
      const alvo = tabela === "pending" ? passam(banco.comandas, q) : [];
      alvo.forEach((c) => { arquivar(c); mudou("DELETE", c); });
      if (tabela === "pending") banco.gravacoes.push(`apagou:${q.id}:${alvo.length}`);
      return { data: alvo.map(({ id }) => ({ id })), error: null };
    })),
  }),
  rpc: (nome, args) => ({
    then: (ok, falha) => responder(nome, () => {
      banco.funcoes.push(nome);
      const pronta = banco.respostas[nome];
      const resposta = typeof pronta === "function" ? pronta(args) : pronta;
      if (resposta !== undefined) return resposta;
      if (RECUSAS[nome]?.(args)) return { data: null, error: GMC09 };
      return { data: FUNCOES[nome]?.(args) ?? null, error: null };
    }).then(ok, falha),
  }),
  channel: () => {
    const canal = {
      on: (_tipo, { table }, entregar) => { banco.ouvintes[table] = entregar; return canal; },
      subscribe: () => canal,
    };
    return canal;
  },
  removeChannel: () => {},
  auth: {
    getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
    signOut: () => Promise.resolve({ error: null }),
    signInWithPassword: () => Promise.resolve(banco.proximoLogin ?? { data: null, error: { message: "não usado" } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
};
