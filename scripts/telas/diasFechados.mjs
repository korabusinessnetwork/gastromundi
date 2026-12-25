#!/usr/bin/env node
// Os dias em que a loja não abre, medidos no Chromium (rodada 321).
//
// O teste de componente roda num navegador sem altura de tela: sabe que o recado existe,
// e não se a pessoa o vê. Aqui o app inteiro abre contra o Supabase falso, nas larguras em
// que o defeito foi medido, e cada conferência é de POSIÇÃO: a peça inteira dentro da
// janela, e sem nada por cima (o cabeçalho, o Salvar do rodapé do celular, a barra das
// abas). O toque dobrado também só existe aqui: ele depende de quem está debaixo do dedo
// no segundo toque. A gravação demora de propósito, e menos que o intervalo entre os toques:
// se demora mais, o segundo cai no botão ainda apagado, e o defeito se esconde.
//
// Uso:
//   node scripts/telas/diasFechados.mjs              confere tudo e sai com erro se falhar
//   FOTOS=<pasta> node scripts/telas/diasFechados.mjs   guarda uma foto de cada passo
//   SO=<regex> node scripts/telas/diasFechados.mjs      só os casos com esse nome, como
//                                                    "390x844 toque dobrado"
//
// Requer o pacote `playwright` com Chromium disponível na máquina, como o fluxos-criticos.

/* global document, getComputedStyle, innerHeight */

import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { instalarSupabaseFalso, sessaoNoNavegador, URL_FALSA } from "./supabaseFalso.mjs";

const RAIZ = resolve(import.meta.dirname, "../..");
const LOJA = "11111111-1111-1111-1111-111111111111";
const AREA_SEGURA = 34;
const JANELAS = [[1366, 657], [960, 657], [390, 844]];
// 20:00 de Natal, com a loja aberta pelo horário automático.
const NATAL_A_NOITE = "2026-12-25T23:00:00.000Z";
const NOITE = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
const MODULOS = ["pdv", "mesas_comandas", "produtos", "estoque", "delivery", "financeiro", "relatorios", "clientes"];
const CLARO = { bg: "#f6f7f9", card: "#ffffff", surface: "#eef0f3", border: "#d5dae1", text: "#16181d", muted: "#5b6472", faint: "#c3cad4" };
const agendado = (id, em) => ({
  id, numero: `2701-${id}`, status: "agendado", agendado_para: em, comecar_em: em, cliente_nome: "Ana", cliente_telefone: "51999990000",
  endereco: "Rua X, 10", subtotal: 25, taxa_entrega: 0, total: 25, forma_pagamento: "pix", created_at: NATAL_A_NOITE, updated_at: NATAL_A_NOITE,
});
// Dois pedidos na quarta, 06/01/2027, dentro do período que os casos marcam.
const PEDIDOS = [agendado("a", "2027-01-06T22:30:00.000Z"), agendado("b", "2027-01-06T23:00:00.000Z")];

const falhas = [];
let passou = 0;
function conferir(ok, descricao, detalhe = "") {
  if (ok) passou += 1;
  else falhas.push(`${descricao}${detalhe ? `: ${detalhe}` : ""}`);
  console.log(`${ok ? "ok    " : "FALHOU"} ${descricao}${ok || !detalhe ? "" : `: ${detalhe}`}`);
}

process.env.VITE_SUPABASE_URL = URL_FALSA;
process.env.VITE_SUPABASE_ANON_KEY = "chave-anon-falsa";
const { createServer } = await import(join(RAIZ, "node_modules/vite/dist/node/index.js"));
const servidor = await createServer({
  root: RAIZ, configFile: join(RAIZ, "vite.config.js"), logLevel: "error", clearScreen: false,
  server: { port: 0, host: "127.0.0.1", allowedHosts: true, fs: { strict: false } },
  ...(process.env.CACHE_DO_VITE ? { cacheDir: process.env.CACHE_DO_VITE } : {}),
});
await servidor.listen();
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const { chromium } = createRequire(import.meta.url)("playwright");
const navegador = await chromium.launch();

const json = (route, corpo, status = 200) => route.fulfill({
  status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(corpo),
});

/** Abre as Configurações do delivery, com um config_delivery que guarda o que a tela grava. */
async function abrir([width, height], { linha = {}, tema = {}, agora = NATAL_A_NOITE, caminho } = {}) {
  const celular = width < 700;
  const contexto = await navegador.newContext({ viewport: { width, height }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", isMobile: celular, hasTouch: celular });
  await contexto.clock.setFixedTime(new Date(agora));
  await instalarSupabaseFalso(contexto, origem);
  const banco = {
    linha: { tenant_id: LOJA, aberto: true, horario: NOITE, dias_fechados: [], agendar_dias: 7, agendar_limite: null, pedido_minimo: 0, tempo_preparo_min: 30, faixas_taxa: [], whatsapp_loja: null, ...linha },
    pedidos: PEDIDOS, gravacoes: [], recusar: null, pedidosFalham: false, atraso: 0,
  };
  const loja = { id: LOJA, nome: "Loja Demo", plano_codigo: "completo", tema, slug: "loja", created_at: "2026-01-01T00:00:00.000Z" };
  const umaOuLista = (route, um) => json(route, (route.request().headers().accept ?? "").includes("vnd.pgrst.object") ? um : [um]);
  await contexto.route(/\/rest\/v1\/tenants/, (route) => umaOuLista(route, loja));
  await contexto.route(/\/rest\/v1\/planos_modulos/, (route) => json(route, MODULOS.map((m) => ({ modulo_codigo: m }))));
  await contexto.route(/\/rest\/v1\/(tenant_addons|assinaturas)/, (route) => json(route, []));
  await contexto.route(/\/rest\/v1\/rpc\/assinatura_atual_ativa/, (route) => (route.request().method() === "OPTIONS" ? route.fallback() : json(route, true)));
  await contexto.route(/\/rest\/v1\/config_delivery/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fallback();
    if (banco.atraso) await new Promise((pronto) => { setTimeout(pronto, banco.atraso); });
    if (req.method() === "GET") return umaOuLista(route, banco.linha);
    const corpo = JSON.parse(req.postData() || "{}");
    if (banco.recusar) return json(route, { code: banco.recusar, message: "new row violates row-level security policy" }, 403);
    banco.gravacoes.push(corpo);
    banco.linha = { ...banco.linha, ...corpo };
    return umaOuLista(route, banco.linha);
  });
  await contexto.route(/\/rest\/v1\/delivery_pedidos/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return banco.pedidosFalham ? json(route, { message: "fora do ar" }, 500) : json(route, banco.pedidos);
  });

  // A sessão do roteiro não diz de que loja é, e a leitura dos agendados exige essa prova.
  const { chave, valor } = sessaoNoNavegador("dono");
  const sessao = JSON.parse(valor);
  const [cabeca, corpo, assinatura] = sessao.access_token.split(".");
  const token = { ...JSON.parse(Buffer.from(corpo, "base64url")), app_metadata: { tenant_id: LOJA, gastro_role: "admin" } };
  sessao.access_token = [cabeca, Buffer.from(JSON.stringify(token)).toString("base64url"), assinatura].join(".");
  await contexto.addInitScript(([k, v]) => { globalThis.localStorage.setItem(k, v); }, [chave, JSON.stringify(sessao)]);

  const page = await contexto.newPage();
  // O aparelho com a barra de gestos embaixo: o Salvar sobe, e a folga tem de subir junto.
  if (celular) await (await contexto.newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: AREA_SEGURA } });
  page.on("pageerror", (e) => conferir(false, "erro na página", e.message));
  await page.goto(origem + (caminho ?? (celular ? "/palm" : "/app/configuracoes")));
  if (!celular && !caminho) await page.locator(".configuracoes-view__abas").getByRole("button", { name: "Delivery" }).click({ timeout: 60000 });
  if (celular && !caminho) {
    await page.getByRole("tab", { name: /Mais$/ }).last().click({ timeout: 60000 });
    await page.getByRole("button", { name: /^Configurações/ }).first().click();
    await page.getByRole("button", { name: /^Delivery/ }).first().click();
  }
  const cartao = page.getByRole("region", { name: "Dias em que a loja não abre" });
  if (!caminho) {
    await cartao.waitFor({ timeout: 60000 }).catch(async (e) => {
      await foto(page, `nao-abriu-${width}x${height}`);
      throw e;
    });
  }
  return { page, contexto, banco, cartao, celular, tocar: (alvo) => (celular ? alvo.tap() : alvo.click()) };
}

/**
 * A pessoa vê a peça inteira? Dentro da janela, e em cada canto e no meio dela quem está
 * por cima é ela mesma, e não o cabeçalho nem o Salvar do rodapé.
 */
async function aVista(alvo) {
  if ((await alvo.count()) === 0) return "não está na tela";
  return alvo.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const onde = `de ${Math.round(r.top)} a ${Math.round(r.bottom)}, numa janela de ${innerHeight}`;
    if (r.top < 0 || r.bottom > innerHeight || r.height === 0) return `fora da janela, ${onde}`;
    for (const y of [r.top + 3, (r.top + r.bottom) / 2, r.bottom - 3]) {
      for (const x of [r.left + 6, (r.left + r.right) / 2]) {
        const quem = document.elementFromPoint(x, y);
        if (!quem || !(el.contains(quem) || quem.contains(el))) return `coberta por ${quem?.className || quem?.tagName}, ${onde}`;
      }
    }
    return "";
  });
}
const foto = (page, nome) => (process.env.FOTOS ? page.screenshot({ path: join(process.env.FOTOS, `${nome}.png`) }) : null);
const assentar = (page) => page.waitForTimeout(1300);
/** Passa o tempo de um toque dobrado: o próximo toque já é outro gesto, e a grade responde. */
const outroGesto = (page) => page.waitForTimeout(500);
const recado = (cartao) => cartao.locator(".dias-fechados__recado, .dias-fechados__resposta");

/** Preenche o período de 04 a 15/01/2027 na data à mão, rolando como a pessoa rola. */
async function escolherPeriodo({ cartao, tocar }) {
  await tocar(cartao.getByRole("button", { name: "Escolher outra data" }));
  await cartao.getByLabel("Primeiro dia").fill("2027-01-04");
  await cartao.getByLabel(/Último dia/).fill("2027-01-15");
  return cartao.getByRole("button", { name: /^Marcar de segunda/ });
}

const CASOS = {
  "a data à mão, com pedido já agendado": async (tela, em) => {
    const { page, cartao, tocar } = tela;
    await tocar(await escolherPeriodo(tela));
    await assentar(page);
    await foto(page, `data-${em}`);
    const caixa = recado(cartao).filter({ hasText: "Marcado: de segunda" });
    let nao = await aVista(caixa);
    conferir(!nao, `${em}, o recado de que marcou está à vista`, nao);
    nao = await aVista(cartao.getByText(/2 pedidos já estão agendados para esses dias/).last());
    conferir(!nao, `${em}, e quantos pedidos já estão agendados, também`, nao);
    nao = await aVista(cartao.getByRole("button", { name: "Ver os pedidos" }).last());
    conferir(!nao, `${em}, com o caminho até eles`, nao);
    const verNaLista = cartao.getByRole("button", { name: "Ver na lista" });
    if (await verNaLista.count()) await tocar(verNaLista);
    await page.waitForTimeout(300);
    await foto(page, `data-lista-${em}`);
    nao = await aVista(cartao.getByRole("listitem").filter({ hasText: "de segunda, 04/01/2027" }));
    conferir(!nao, `${em}, e a tela leva até a linha do dia`, nao);
  },
  "a gravação recusada": async (tela, em) => {
    const { page, cartao, banco, tocar } = tela;
    const marcar = await escolherPeriodo(tela);
    banco.recusar = "42501";
    await tocar(marcar);
    await assentar(page);
    await foto(page, `recusa-${em}`);
    const nao = await aVista(cartao.getByText(/Nada foi gravado|Não foi possível salvar/));
    conferir(!nao, `${em}, o motivo da recusa está à vista`, nao);
  },
  "o feriado": async (tela, em) => {
    const { page, cartao, tocar } = tela;
    await tocar(cartao.getByRole("button", { name: /^Marcar / }).last());
    await assentar(page);
    await foto(page, `feriado-${em}`);
    const nao = await aVista(recado(cartao).filter({ hasText: "Marcado:" }));
    conferir(!nao, `${em}, marcado pelo último feriado da grade, o recado está à vista`, nao);
  },
  "tirar um dia": async (tela, em) => {
    const { page, cartao, tocar } = tela;
    const primeira = cartao.getByRole("listitem").first();
    await tocar(primeira.getByRole("button", { name: /^Tirar/ }));
    await tocar(cartao.getByRole("button", { name: "Sim, tirar" }));
    await assentar(page);
    await foto(page, `tirar-${em}`);
    const nao = await aVista(recado(cartao).filter({ hasText: "Tirado da lista" }));
    conferir(!nao, `${em}, tirado o primeiro de uma lista de doze, o recado está à vista`, nao);
  },
  "a pergunta de hoje": async (tela, em) => {
    const { page, cartao, tocar } = tela;
    await tocar(cartao.getByRole("button", { name: /^Marcar Natal/ }));
    await assentar(page);
    await foto(page, `pergunta-${em}`);
    for (const nome of ["Sim, marcar e fechar", "Não marcar"]) {
      const nao = await aVista(cartao.getByRole("button", { name: nome }));
      conferir(!nao, `${em}, o botão ${nome} está inteiro à vista`, nao);
    }
  },
};
const LINHAS = {
  "tirar um dia": { dias_fechados: Array.from({ length: 12 }, (_, i) => { const d = `2027-02-${String(i * 2 + 1).padStart(2, "0")}`; return { de: d, ate: d }; }) },
};

/**
 * Rola até o meio do botão ficar na altura pedida, e devolve o ponto do dedo, ou null se
 * ali outra peça está por cima.
 */
async function porNaAltura(alvo, y) {
  await alvo.evaluate((el, meio) => {
    let pai = el.parentElement;
    while (pai && !(pai.scrollHeight > pai.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(pai).overflowY))) pai = pai.parentElement;
    const r = el.getBoundingClientRect();
    (pai ?? document.scrollingElement).scrollTop += r.top + r.height / 2 - meio;
  }, y);
  const r = await alvo.boundingBox();
  const ponto = [r.x + r.width / 2, r.y + r.height / 2];
  const livre = await alvo.evaluate((el, [px, py]) => el.contains(document.elementFromPoint(px, py)), ponto);
  return livre ? ponto : null;
}
const dedo = ({ page, celular }, ponto) => (celular ? page.touchscreen.tap(...ponto) : page.mouse.click(...ponto));

/**
 * O segundo toque no mesmo lugar, com o botão a várias alturas da janela: na borda de
 * baixo é onde a tela anda e o Sim vinha parar debaixo do dedo.
 */
async function toqueDobrado(janela, em) {
  const tela = await abrir(janela);
  const { page, cartao, banco } = tela;
  const alvos = {
    "no feriado": cartao.getByRole("button", { name: /^Marcar Natal/ }),
    "na data à mão": cartao.getByRole("button", { name: "Marcar hoje, 25/12" }),
  };
  await cartao.getByRole("button", { name: "Escolher outra data" }).click();
  await cartao.getByLabel("Primeiro dia").fill("2026-12-25");
  await outroGesto(page);
  for (const [onde, alvo] of Object.entries(alvos)) {
    let tentativas = 0;
    for (const espera of [0, 90, 250, 420]) {
      for (let y = 60; y < janela[1] - 20; y += 45) {
        const ponto = await porNaAltura(alvo, y);
        if (!ponto) continue;
        tentativas += 1;
        await dedo(tela, ponto);
        await page.waitForTimeout(espera);
        await dedo(tela, ponto);
        await assentar(page);
        const perguntando = await cartao.getByText(/vai fechar na hora/).count();
        const coberto = perguntando ? await aVista(cartao.locator(".dias-fechados__pergunta--agora")) : "";
        if (banco.gravacoes.length || !perguntando || coberto) {
          const oQue = banco.gravacoes.length ? `gravou ${JSON.stringify(banco.gravacoes.at(-1).dias_fechados)}` : coberto || "fechou a pergunta";
          await foto(page, `toque-dobrado-${em}`);
          await tela.contexto.close();
          return conferir(false, `${em}, toque dobrado ${onde}, a ${Math.round(ponto[1])}px com ${espera}ms`, oQue);
        }
        await cartao.getByRole("button", { name: "Não marcar" }).first().click();
        await outroGesto(page);
      }
    }
    conferir(tentativas > 20, `${em}, toque dobrado ${onde}: nada foi gravado, e a pergunta ficou inteira à vista, em ${tentativas} toques`);
  }
  return tela.contexto.close();
}

const UM_DIA = { dias_fechados: [{ de: "2026-12-31", ate: "2026-12-31" }] };
const feriado = (nome) => (c) => c.getByRole("button", { name: new RegExp(`^Marcar ${nome}`) });
const perguntarDeHoje = async ({ cartao, tocar, page }) => {
  await tocar(feriado("Natal")(cartao));
  await page.waitForTimeout(1000);
};
const abrirData = async ({ cartao, tocar }) => {
  await tocar(cartao.getByRole("button", { name: "Escolher outra data" }));
  await cartao.getByLabel("Primeiro dia").fill("2027-01-04");
};
/**
 * Os toques do cartão que mudam a grade de feriados de lugar, com o que cada um pede para
 * gravar: a pessoa tocou duas vezes no mesmo ponto, e o que aparece ali na segunda não
 * pode gravar por ela. `antes` prepara a tela, e o que ele grava não conta.
 */
const GESTOS = {
  "num feriado que não pergunta": { alvo: feriado("Ano Novo"), pede: ["2027-01-01"], tempos: [[40, 200], [120, 300], [120, 400]] },
  "num feriado que não pergunta, com um dia na lista": { linha: UM_DIA, alvo: feriado("Ano Novo"), pede: ["2026-12-31", "2027-01-01"], tempos: [[40, 200], [120, 300], [120, 400]] },
  "em Sim, marcar e fechar": { antes: perguntarDeHoje, alvo: (c) => c.getByRole("button", { name: "Sim, marcar e fechar" }), pede: ["2026-12-25"] },
  "em Não marcar": { antes: perguntarDeHoje, alvo: (c) => c.getByRole("button", { name: "Não marcar" }) },
  "em Tirar": { linha: UM_DIA, alvo: (c) => c.getByRole("button", { name: /^Tirar/ }) },
  "em Deixar marcado": {
    linha: UM_DIA, antes: ({ cartao, tocar }) => tocar(cartao.getByRole("button", { name: /^Tirar/ })), alvo: (c) => c.getByRole("button", { name: "Deixar marcado" }),
  },
  "em Sim, tirar": {
    linha: UM_DIA, antes: ({ cartao, tocar }) => tocar(cartao.getByRole("button", { name: /^Tirar/ })), alvo: (c) => c.getByRole("button", { name: "Sim, tirar" }), pede: [],
  },
  "em Ver na lista": {
    antes: async ({ cartao, tocar }) => { await tocar(feriado("Ano Novo")(cartao)); await cartao.getByText(/^Nenhum pedido agendado para esse dia/).waitFor(); },
    alvo: (c) => c.getByRole("button", { name: "Ver na lista" }),
  },
  "em Desistir": { antes: abrirData, alvo: (c) => c.getByRole("button", { name: "Desistir" }) },
  "em Marcar, na data à mão": { antes: abrirData, alvo: (c) => c.getByRole("button", { name: "Marcar segunda, 04/01/2027" }), pede: ["2027-01-04"] },
};
async function toqueDobradoNaGrade(janela, em) {
  const tela = await abrir(janela);
  const { page, cartao, banco, celular } = tela;
  const deNovo = async (linha) => {
    banco.linha = { ...banco.linha, aberto: true, dias_fechados: [], ...linha };
    if (celular) await page.getByRole("button", { name: /^Voltar/ }).first().click();
    else await page.locator(".configuracoes-view__abas").getByRole("button", { name: "Geral" }).click();
    if (celular) await page.getByRole("button", { name: /^Delivery/ }).first().click();
    else await page.locator(".configuracoes-view__abas").getByRole("button", { name: "Delivery" }).click();
    await cartao.waitFor();
  };
  for (const [onde, { linha, antes, alvo, pede, tempos = [[40, 200]] }] of Object.entries(GESTOS)) {
    let tentativas = 0;
    const aMais = [];
    for (const [atraso, espera] of tempos) {
      for (const parte of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        await deNovo(linha);
        await antes?.(tela);
        await page.waitForTimeout(500);
        const ponto = await porNaAltura(alvo(cartao), Math.round(janela[1] * parte));
        if (!ponto) continue;
        const [gravadas, lista] = [banco.gravacoes.length, JSON.stringify(banco.linha.dias_fechados)];
        banco.atraso = atraso;
        tentativas += 1;
        await dedo(tela, ponto);
        await page.waitForTimeout(espera);
        await dedo(tela, ponto);
        await page.waitForTimeout(700);
        banco.atraso = 0;
        const [depois, quis] = [JSON.stringify(banco.linha.dias_fechados), pede ? JSON.stringify(pede.map((d) => ({ de: d, ate: d }))) : lista];
        if (depois === quis && banco.gravacoes.length === gravadas + (pede ? 1 : 0)) continue;
        aMais.push(`a ${Math.round(ponto[1])}px, ${atraso}ms de rede e ${espera}ms entre os toques, ficou ${depois.replace(/"|de:|ate:/g, "")}`);
        if (aMais.length === 1) await foto(page, `toque-dobrado-${onde}-${em}`);
      }
    }
    conferir(tentativas > 0 && !aMais.length, `${em}, toque dobrado ${onde}: gravou só o que o primeiro toque pediu, em ${tentativas} tentativas`, `${aMais.length} de ${tentativas}, a primeira ${aMais[0]}`);
  }
  return tela.contexto.close();
}

/** O contraste entre o texto e o fundo de verdade atrás dele, pela conta da WCAG. */
const contraste = (alvo) => alvo.evaluate((el) => {
  const numeros = (cor) => {
    const tela = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    tela.fillStyle = cor;
    tela.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = tela.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const camadas = [];
  for (let e = el; e; e = e.parentElement) camadas.push(numeros(getComputedStyle(e).backgroundColor));
  let fundo = [255, 255, 255];
  for (const [r, g, b, a] of camadas.reverse()) fundo = [r, g, b].map((v, i) => v * a + fundo[i] * (1 - a));
  const luz = (cor) => cor.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [a, b] = [luz(numeros(getComputedStyle(el).color)), luz(fundo)].sort((x, y) => y - x);
  return { razao: Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10, cor: getComputedStyle(el).color, sublinhado: getComputedStyle(el).textDecorationLine };
});
async function linkNoTema(nome, tema) {
  const { page, contexto } = await abrir([1366, 657], { tema, caminho: "/app/delivery" });
  await page.getByRole("button", { name: "Entrega e taxas" }).click({ timeout: 60000 });
  const link = page.getByRole("link", { name: "Marcar os dias" });
  await link.waitFor();
  await link.scrollIntoViewIfNeeded();
  await foto(page, `link-${nome}`);
  const { razao, cor, sublinhado } = await contraste(link);
  conferir(razao >= 4.5 && cor !== "rgb(0, 0, 238)" && sublinhado === "none", `o link Marcar os dias, no tema ${nome}, se lê com as cores da tela`, `contraste ${razao}, cor ${cor}`);
  await contexto.close();
}

const quais = process.env.SO ? new RegExp(process.env.SO) : /./;
try {
  for (const janela of JANELAS) {
    const em = janela.join("x");
    for (const [nome, caso] of Object.entries(CASOS)) {
      if (!quais.test(`${em} ${nome}`)) continue;
      const tela = await abrir(janela, { linha: LINHAS[nome] });
      await caso(tela, em).catch((e) => conferir(false, `${em}, ${nome}`, e.message.split("\n")[0]));
      await tela.contexto.close();
    }
    if (quais.test(`${em} toque dobrado na pergunta`)) await toqueDobrado(janela, em);
    if (quais.test(`${em} toque dobrado na grade`)) await toqueDobradoNaGrade(janela, em);
  }
  if (quais.test("link")) {
    await linkNoTema("escuro", {});
    await linkNoTema("claro", CLARO);
  }
} finally {
  await navegador.close();
  await servidor.close();
}
console.log(`\n${passou} conferências passaram, ${falhas.length} falharam.`);
process.exit(falhas.length ? 1 : 0);
