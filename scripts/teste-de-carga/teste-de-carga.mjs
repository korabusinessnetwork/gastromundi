// Teste de carga do tempo real (plano de capacidade, docs/01_ARQUITETURA/capacidade-e-custos.md).
//
// Simula estabelecimentos em horário de pico: cada um com vários aparelhos
// ouvindo as comandas ao vivo, e um deles lançando comandas. Mede quanto tempo
// cada comanda leva para aparecer nos outros aparelhos e quantas se perdem.
//
// Feito para um projeto Supabase de teste: ele grava e apaga comandas de
// verdade. Na produção, só no modo CARGA_CONFIRMO_PRODUCAO=1, que aceita um
// estabelecimento só, dura no máximo 5 minutos e lança comandas sem itens (a
// cozinha não mostra comanda vazia). Como rodar: scripts/teste-de-carga/README.md.

import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { estabelecimentoDoToken } from "../../src/lib/tokenSessao.js";

const env = process.env;
const URL = env.CARGA_SUPABASE_URL;
const CHAVE = env.CARGA_SUPABASE_ANON_KEY;
const CONTAS = env.CARGA_CONTAS;
const PRODUCAO = env.CARGA_CONFIRMO_PRODUCAO === "1";
const APARELHOS = PRODUCAO ? Math.min(Number(env.CARGA_APARELHOS ?? 5), 5) : Number(env.CARGA_APARELHOS ?? 5);
const MINUTOS = PRODUCAO ? Math.min(Number(env.CARGA_MINUTOS ?? 5), 5) : Number(env.CARGA_MINUTOS ?? 5);
const POR_MINUTO = Number(env.CARGA_PEDIDOS_POR_MINUTO ?? 2);
const BROADCAST = env.CARGA_BROADCAST === "1";

function parar(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

if (!URL || !CHAVE || !CONTAS) {
  parar("Faltam CARGA_SUPABASE_URL, CARGA_SUPABASE_ANON_KEY e CARGA_CONTAS. Veja scripts/teste-de-carga/README.md.");
}
if (env.CARGA_CONFIRMO_PROJETO_DE_TESTE !== "1" && !PRODUCAO) {
  parar("Este teste grava e apaga comandas. Confirme que o projeto é de teste com CARGA_CONFIRMO_PROJETO_DE_TESTE=1, ou use CARGA_CONFIRMO_PRODUCAO=1 para um estabelecimento real.");
}
// Trava contra o projeto de produção configurado nesta máquina (fora do modo produção).
for (const arquivo of PRODUCAO ? [] : [".env.local", ".env.production", ".env"]) {
  if (!existsSync(arquivo)) continue;
  const producao = /^VITE_SUPABASE_URL=(.+)$/m.exec(readFileSync(arquivo, "utf8"))?.[1]?.trim();
  if (producao && producao.replace(/\/$/, "") === URL.replace(/\/$/, "")) {
    parar(`CARGA_SUPABASE_URL é o mesmo projeto de ${arquivo}. Use um projeto de teste.`);
  }
}

/** Percentil p (0 a 100) de uma lista de números. */
function percentil(valores, p) {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const i = Math.min(ordenados.length - 1, Math.ceil((p / 100) * ordenados.length) - 1);
  return ordenados[Math.max(0, i)];
}

const contas = JSON.parse(readFileSync(CONTAS, "utf8"));
if (PRODUCAO && contas.length !== 1) {
  parar("Na produção o teste roda em um estabelecimento só. Deixe uma conta no arquivo de contas.");
}
const latencias = [];
const enviadas = new Map(); // id -> instante do envio
let esperadas = 0;
let recebidas = 0;
let errosDeEnvio = 0;
const lancadas = [];
const clientes = [];

async function prepararEstabelecimento({ email, senha }) {
  const login = createClient(URL, CHAVE, { auth: { persistSession: false } });
  const { data, error } = await login.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(`Login de ${email} falhou: ${error.message}`);
  const token = data.session.access_token;
  const tenant = estabelecimentoDoToken(token);
  if (!tenant) throw new Error(`A conta ${email} não tem estabelecimento no token.`);

  const aparelhos = [];
  for (let n = 0; n < APARELHOS; n++) {
    const c = createClient(URL, CHAVE, { auth: { persistSession: false }, accessToken: async () => token });
    clientes.push(c);
    await c.realtime.setAuth(token);
    const aoChegar = (registro) => {
      if (!registro?.id || n === 0) return;
      const t0 = enviadas.get(registro.id);
      if (t0 === undefined) return;
      latencias.push(Date.now() - t0);
      recebidas += 1;
    };
    const canal = BROADCAST
      ? c.channel(`gm:${tenant}`, { config: { private: true } })
          .on("broadcast", { event: "pending.INSERT" }, (m) => aoChegar(m.payload?.record ?? m.payload?.new))
      : c.channel(`carga-${tenant}-${n}`)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "pending", filter: `tenant_id=eq.${tenant}` },
            (p) => aoChegar(p.new));
    await new Promise((ok) => canal.subscribe((status) => { if (status === "SUBSCRIBED") ok(); }));
    aparelhos.push(c);
  }
  return { tenant, caixa: aparelhos[0] };
}

async function lancarComanda(caixa) {
  const id = `carga-${randomUUID()}`;
  enviadas.set(id, Date.now());
  esperadas += APARELHOS - 1;
  const { error } = await caixa.from("pending").insert(PRODUCAO
    ? { id, comanda: "TESTE", apelido: "Teste de carga", items: [], total: 0, created_by: "carga" }
    : { id, comanda: "carga", items: [{ name: "Teste de carga", qty: 1, price: 1 }], total: 1, created_by: "carga" });
  if (error) { errosDeEnvio += 1; esperadas -= APARELHOS - 1; return; }
  lancadas.push({ caixa, id });
}

console.log(`Preparando ${contas.length} estabelecimentos com ${APARELHOS} aparelhos cada (${BROADCAST ? "Broadcast" : "modo antigo"})...`);
const estabelecimentos = await Promise.all(contas.map(prepararEstabelecimento));
console.log(`${clientes.length} aparelhos conectados. Lançando ${POR_MINUTO} comandas por minuto em cada um, por ${MINUTOS} minutos.`);

const intervalo = 60000 / POR_MINUTO;
const timers = estabelecimentos.map(({ caixa }, i) =>
  setTimeout(() => {
    lancarComanda(caixa);
    timers[i] = setInterval(() => lancarComanda(caixa), intervalo);
  }, Math.random() * intervalo));

await new Promise((ok) => setTimeout(ok, MINUTOS * 60000));
timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
await new Promise((ok) => setTimeout(ok, 5000)); // tempo para os últimos eventos chegarem

console.log("Apagando as comandas do teste...");
for (const { caixa, id } of lancadas) await caixa.from("pending").delete().eq("id", id);
for (const c of clientes) await c.removeAllChannels();

const perdidas = esperadas - recebidas;
console.log("\nResultado");
console.log(`  Comandas lançadas:            ${lancadas.length} (falharam ao gravar: ${errosDeEnvio})`);
console.log(`  Entregas esperadas:           ${esperadas}`);
console.log(`  Entregas recebidas:           ${recebidas} (perdidas: ${perdidas}, ${esperadas ? ((perdidas / esperadas) * 100).toFixed(2) : 0}%)`);
console.log(`  Tempo até chegar, mediana:    ${percentil(latencias, 50) ?? "sem dado"} ms`);
console.log(`  Tempo até chegar, 95%:        ${percentil(latencias, 95) ?? "sem dado"} ms`);
console.log(`  Tempo até chegar, pior caso:  ${latencias.length ? Math.max(...latencias) : "sem dado"} ms`);
process.exit(0);
