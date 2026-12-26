// Kora Printer, processo principal (Electron).
//
// O que ele faz:
// - roda por dentro o MESMO servidor da Ponte (ponte/servidor.js), escondido,
//   com o Node do próprio Electron: nada de janela preta;
// - fica com um ícone perto do relógio, verde, amarelo ou vermelho;
// - mostra a janela do Kora Printer ao clicar no ícone; fechar a janela só
//   esconde, o programa continua imprimindo;
// - abre junto com o Windows, já escondido;
// - na primeira vez, aposenta a Ponte antiga (que abria o CMD ao ligar o PC):
//   pede a ela para desligar a abertura automática e sair, e limpa tarefa
//   agendada e atalhos que tenham sobrado;
// - avisa quando há versão nova (lida de kora.codes) e se atualiza sozinho
//   com um toque em "Atualizar agora": baixa o instalador dos Releases do
//   GitHub, instala sem perguntar nada e abre de novo.

import { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, Notification, shell } from "electron";
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { instaladorDaVersao, scriptDeRetorno, decidirAoAbrir, ARQUIVO_ANTERIOR, ARQUIVO_OK, ARQUIVO_MARCA, ARQUIVO_VIGIA } from "./lib/retorno.js";
import { resumirEstado, ultimasImpressoes, temVersaoNova, trabalhosParaTentarDeNovo, linkDeAtualizacaoConfiavel, porcentagemBaixada, versaoValida, digitalDoInstalador, proximoSilencio, precisaReligarPonte } from "./lib/estado.js";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PONTE = app.isPackaged ? path.join(process.resourcesPath, "ponte") : path.join(AQUI, "..", "ponte");
const PORTA = Number(process.env.KORA_PONTE_PORTA) || 8123;
const BASE = `http://127.0.0.1:${PORTA}`;
const URL_VERSAO = process.env.KORA_PRINTER_URL_VERSAO || "https://kora.codes/kora-printer/versao.json";
const ARG_OCULTO = "--oculto";
const NO_WINDOWS = process.platform === "win32";
// Só no roteiro de fotos (Linux): grava a janela e sai.
const FOTO = process.env.KORA_PRINTER_FOTO || "";

let janela = null;
let tray = null;
let ponte = null;
let saindo = false;
let ultimoTipo = null;
let ultimoEstado = null;
let impressoras = [];
let versaoNova = null;
// Atualização em andamento: { fase: "baixando" | "instalando" | "erro", progresso, erro }.
let atualizacao = null;
let ponteJaRespondeu = false;
// P-02: celulares pareados, cada um com a própria chave (a lista nunca traz a chave).
let aparelhos = [];
// P-19: site pedindo para imprimir aqui, esperando o dono liberar.
let vinculoPendente = null;
const ligadoDesde = Date.now();

// ── Uma instância só ──────────────────────────────────────────────────
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => mostrarJanela());
}

// ── Falar com a Ponte (do próprio PC, sem Origin: cliente de confiança) ─
async function pedir(metodo, rota, corpo) {
  const ctrl = new AbortController();
  const tempo = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${BASE}${rota}`, {
      method: metodo,
      headers: corpo ? { "Content-Type": "application/json" } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  } finally {
    clearTimeout(tempo);
  }
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const rodar = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { windowsHide: true, timeout: 15000 }, (erro) => resolve(!erro));
});

// ── Pasta de dados: a mesma da Ponte instalada (vínculo e fila migram) ──
async function pastaDeDados() {
  if (!NO_WINDOWS) return path.join(app.getPath("userData"), "dados");
  const { dirInstalacao } = await import(pathToFileURL(path.join(RAIZ_PONTE, "lib", "instalacao.js")).href);
  return path.join(dirInstalacao(), "dados");
}

// ── Aposentar a Ponte antiga ──────────────────────────────────────────
async function aposentarPonteAntiga() {
  const saude = await pedir("GET", "/saude").catch(() => null);
  if (saude?.json?.nome === "KORA Ponte") {
    // Ela mesma desliga a abertura com o Windows e sai, do jeito que sabe.
    await pedir("POST", "/autostart/desligar").catch(() => null);
    await pedir("POST", "/parar").catch(() => null);
    for (let i = 0; i < 20; i++) {
      await esperar(500);
      const ainda = await pedir("GET", "/saude").catch(() => null);
      if (!ainda) break;
    }
  }
  if (!NO_WINDOWS) return;
  // Sobras de versões antigas que não tinham esses comandos.
  await rodar("taskkill", ["/IM", "KoraPonte.exe", "/F"]);
  await rodar("schtasks", ["/Delete", "/TN", "KORA Ponte", "/F"]);
  try {
    const { resolverCaminhosAtalhos } = await import(pathToFileURL(path.join(RAIZ_PONTE, "lib", "instalacao.js")).href);
    const { startup, areaTrabalho } = resolverCaminhosAtalhos();
    for (const atalho of [startup, areaTrabalho]) fs.rmSync(atalho, { force: true });
  } catch {
    // Sem atalho para apagar é o melhor caso.
  }
}

// ── A Ponte por dentro, escondida, religando sozinha se cair ──────────
async function ligarPonte() {
  const dados = await pastaDeDados();
  fs.mkdirSync(dados, { recursive: true });
  ponte = spawn(process.execPath, [path.join(RAIZ_PONTE, "servidor.js"), "--autostart"], {
    cwd: RAIZ_PONTE,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", KORA_DADOS_DIR: dados },
    windowsHide: true,
    stdio: "ignore",
  });
  ponte.on("exit", () => {
    ponte = null;
    if (!saindo) setTimeout(() => { ligarPonte().catch(() => {}); }, 3000);
  });
}

// ── Ícone perto do relógio ────────────────────────────────────────────
function icone(tipo) {
  const nome = tipo === "ok" ? "icone-ok" : tipo === "problema" ? "icone-problema" : "icone-atencao";
  return nativeImage.createFromPath(path.join(AQUI, "icones", `${nome}.png`));
}

function montarTray() {
  tray = new Tray(icone("atencao"));
  tray.setToolTip("Kora Printer");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Abrir Kora Printer", click: () => mostrarJanela() },
    { label: "Imprimir teste", click: () => { mostrarJanela(); janela?.webContents.send("pedir-teste"); } },
    { type: "separator" },
    { label: "Sair do Kora Printer", click: () => sair() },
  ]));
  tray.on("click", () => mostrarJanela());
}

// ── Janela ────────────────────────────────────────────────────────────
function criarJanela(visivel) {
  janela = new BrowserWindow({
    width: 480,
    height: 820,
    minWidth: 420,
    minHeight: 560,
    show: visivel,
    title: "Kora Printer",
    backgroundColor: "#0b0d14",
    autoHideMenuBar: true,
    icon: path.join(AQUI, "icones", "app.png"),
    webPreferences: {
      preload: path.join(AQUI, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  janela.removeMenu();
  janela.loadFile(path.join(AQUI, "janela", "index.html"));
  // Link nunca abre dentro do programa.
  janela.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  janela.webContents.on("will-navigate", (e) => e.preventDefault());
  let avisouQueContinua = false;
  janela.on("close", (e) => {
    if (saindo) return;
    e.preventDefault();
    janela.hide();
    if (!avisouQueContinua && Notification.isSupported()) {
      avisouQueContinua = true;
      new Notification({ title: "Kora Printer continua ligado", body: "Ele segue imprimindo. Para abrir de novo, clique no ícone perto do relógio." }).show();
    }
  });
}

function mostrarJanela() {
  if (!janela) return;
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}

function sair() {
  saindo = true;
  pedir("POST", "/parar").catch(() => null).finally(() => {
    setTimeout(() => { try { ponte?.kill(); } catch { /* já saiu */ } app.quit(); }, 300);
  });
}

// ── Estado: de 2 em 2 segundos ────────────────────────────────────────
let silencioDaPonte = 0;

async function lerEstado() {
  let painel = null;
  let trabalhos = [];
  let configImpressao = null;
  let ponteNoAr = false;
  try {
    const [p, i, c, ap, vp] = await Promise.all([
      pedir("GET", "/painel/estado"), pedir("GET", "/impressao"), pedir("GET", "/config-impressao"),
      pedir("GET", "/aparelhos").catch(() => null), pedir("GET", "/vinculo/pendente").catch(() => null),
    ]);
    ponteNoAr = p.ok;
    painel = p.ok ? p.json : null;
    trabalhos = i.ok ? i.json?.trabalhos ?? [] : [];
    configImpressao = c.ok ? c.json : null;
    aparelhos = ap?.ok ? ap.json?.aparelhos ?? [] : aparelhos;
    avisarPedidoDeVinculo(vp?.ok ? vp.json?.pedido ?? null : null);
  } catch {
    ponteNoAr = false;
  }
  if (ponteNoAr) ponteJaRespondeu = true;
  // Rodada 1.5 da revisão (P-09): Ponte rodando e muda por 30 segundos é
  // Ponte travada. Encerra; o "exit" lá em cima liga de novo. Só depois de ela
  // ter respondido alguma vez, para não atrapalhar a subida.
  silencioDaPonte = proximoSilencio(silencioDaPonte, ponteNoAr);
  if (ponte && ponteJaRespondeu && precisaReligarPonte(silencioDaPonte)) {
    silencioDaPonte = 0;
    try { ponte.kill(); } catch { /* já saiu */ }
  }
  const resumo = resumirEstado({ ponteNoAr, painel, trabalhos, iniciando: !ponteJaRespondeu && Date.now() - ligadoDesde < 20000 });
  ultimoEstado = {
    resumo,
    estabelecimento: painel?.estabelecimento ?? null,
    pedidosCelular: { pendentes: painel?.pendentes ?? 0, endereco: painel?.enderecoPalm ?? null },
    ultimas: ultimasImpressoes(trabalhos),
    trabalhos,
    impressoras,
    areas: configImpressao?.pronto
      ? (configImpressao.config?.pontosImpressao ?? []).map((a) => ({ nome: a.nome, impressora: a.impressora?.nome ?? a.impressora?.host ?? null, padrao: Boolean(a.padrao) }))
      : null,
    versao: app.getVersion(),
    versaoNova,
    atualizacao,
    abrirComWindows: app.getLoginItemSettings().openAtLogin,
    ligadoDesde,
    aparelhos,
    vinculoPendente,
  };
  janela?.webContents.send("estado", { ...ultimoEstado, trabalhos: undefined });
  if (tray) {
    tray.setImage(icone(resumo.tipo));
    tray.setToolTip(`Kora Printer, ${resumo.titulo}`);
  }
  if (resumo.tipo === "problema" && ultimoTipo && ultimoTipo !== "problema" && Notification.isSupported()) {
    const aviso = new Notification({ title: resumo.titulo, body: resumo.detalhe });
    aviso.on("click", () => mostrarJanela());
    aviso.show();
  }
  ultimoTipo = resumo.tipo;
}

/** P-19: abre a janela e avisa quando chega um pedido novo de vínculo. */
function avisarPedidoDeVinculo(pedido) {
  const novo = pedido && pedido.pedidoEm !== vinculoPendente?.pedidoEm;
  vinculoPendente = pedido;
  if (!novo) return;
  mostrarJanela();
  if (Notification.isSupported()) {
    const aviso = new Notification({ title: "Liberar o sistema KORA neste computador?", body: "Confira o endereço na janela do Kora Printer antes de liberar." });
    aviso.on("click", () => mostrarJanela());
    aviso.show();
  }
}

async function lerImpressoras() {
  const r = await pedir("GET", "/impressoras").catch(() => null);
  if (r?.ok) {
    impressoras = (r.json?.impressoras ?? [])
      .map((i) => (typeof i === "string" ? { nome: i, padrao: false } : { nome: i?.nome, padrao: Boolean(i?.padrao) }))
      .filter((i) => i.nome);
  }
}

/** Confere em kora.codes se há versão nova. Devolve false quando não deu para perguntar. */
async function conferirVersao() {
  try {
    const res = await fetch(URL_VERSAO, { cache: "no-store" });
    if (!res.ok) return false;
    const dados = await res.json();
    const link = String(dados?.link ?? "");
    versaoNova = versaoValida(dados?.versao) && temVersaoNova(app.getVersion(), dados?.versao) && linkDeAtualizacaoConfiavel(link)
      ? { versao: String(dados.versao), link }
      : null;
    return true;
  } catch {
    // Sem internet: tenta de novo mais tarde.
    return false;
  }
}

function avisarAtualizacao(estado) {
  atualizacao = estado;
  if (ultimoEstado) ultimoEstado.atualizacao = estado;
  janela?.webContents.send("estado", ultimoEstado ? { ...ultimoEstado, trabalhos: undefined } : null);
}

// Onde o GitHub publica a digital (SHA-256) de cada instalador.
const API_RELEASE = "https://api.github.com/repos/korabusinessnetwork/gastromundi/releases/tags/kora-printer-v";
// Nome fixo: nada que vem da internet entra no caminho do que é executado.
const ARQUIVO_INSTALADOR = "KoraPrinter-Setup-atualizacao.exe";

/** P-12: tempo máximo para baixar o instalador (2 minutos). */
const PRAZO_DOWNLOAD_MS = 120_000;

/**
 * Baixa o instalador da versão nova, instala sem perguntar nada (/S) e o
 * instalador abre o programa de novo (--force-run). Só baixa de https dos
 * Releases do GitHub, conferindo também o endereço final depois dos
 * redirecionamentos, e só instala se a digital SHA-256 do arquivo baixado
 * for a que o GitHub publicou para aquele instalador.
 */
async function atualizarAgora() {
  if (!versaoNova?.link || !linkDeAtualizacaoConfiavel(versaoNova.link)) return { ok: false, erro: "Não há versão nova para instalar." };
  if (atualizacao?.fase === "baixando" || atualizacao?.fase === "instalando") return { ok: true };
  if (!NO_WINDOWS) { await shell.openExternal(versaoNova.link); return { ok: true }; }
  // P-12: download com prazo, e o arquivo pela metade nunca fica para trás.
  let destino = null;
  let arquivo = null;
  try {
    avisarAtualizacao({ fase: "baixando", progresso: 0 });
    if (!versaoValida(versaoNova.versao)) throw new Error("versao");
    const rel = await fetch(`${API_RELEASE}${versaoNova.versao}`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "kora-printer" }, signal: AbortSignal.timeout(30_000) });
    const esperada = rel.ok ? digitalDoInstalador(await rel.json(), versaoNova.link) : null;
    if (!esperada) throw new Error("digital");
    const res = await fetch(versaoNova.link, { redirect: "follow", signal: AbortSignal.timeout(PRAZO_DOWNLOAD_MS) });
    if (!res.ok || !res.body || !linkDeAtualizacaoConfiavel(res.url)) throw new Error("download");
    const total = Number(res.headers.get("content-length")) || 0;
    destino = path.join(app.getPath("temp"), ARQUIVO_INSTALADOR);
    arquivo = fs.createWriteStream(destino);
    const hash = crypto.createHash("sha256");
    let recebidos = 0;
    let ultimaPorcentagem = -1;
    for await (const pedaco of res.body) {
      recebidos += pedaco.length;
      hash.update(pedaco);
      if (!arquivo.write(pedaco)) await new Promise((r) => arquivo.once("drain", r));
      const pct = porcentagemBaixada(recebidos, total);
      if (pct !== ultimaPorcentagem) { ultimaPorcentagem = pct; avisarAtualizacao({ fase: "baixando", progresso: pct }); }
    }
    await new Promise((r, rej) => arquivo.end((e) => (e ? rej(e) : r())));
    if (hash.digest("hex") !== esperada) {
      fs.rmSync(destino, { force: true });
      throw new Error("digital diferente");
    }
    avisarAtualizacao({ fase: "instalando", progresso: 100 });
    // P-12: com o instalador da versão atual guardado, um vigia volta para ela
    // se a nova não abrir. Sem ele, instala como antes.
    const comRetorno = await prepararRetorno(versaoNova.versao).catch(() => false);
    spawn(destino, ["/S", "--force-run"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    if (comRetorno) {
      spawn("cmd.exe", ["/c", path.join(app.getPath("userData"), ARQUIVO_VIGIA)], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    }
    setTimeout(sair, 1500);
    return { ok: true };
  } catch {
    try { arquivo?.destroy(); } catch { /* já fechado */ }
    if (destino) { try { fs.rmSync(destino, { force: true }); } catch { /* nada a apagar */ } }
    avisarAtualizacao({ fase: "erro", erro: "Não deu para baixar a versão nova. Confira a internet e tente de novo." });
    return { ok: false, erro: "Não deu para baixar a versão nova. Confira a internet e tente de novo." };
  }
}

// ── Volta para a versão anterior se a nova não abrir (P-12) ───────────
/**
 * Baixa o instalador da versão que está rodando (conferido pela digital do
 * GitHub), grava a marca da atualização e o vigia. Devolve true quando tudo
 * ficou pronto para voltar; qualquer falha devolve false e a atualização
 * segue sem retorno, como antes.
 */
async function prepararRetorno(versaoNovaTexto) {
  const pasta = app.getPath("userData");
  const atual = app.getVersion();
  const anterior = path.join(pasta, ARQUIVO_ANTERIOR);
  // Só números de versão entram na marca gravada em disco.
  if (!versaoValida(versaoNovaTexto) || !versaoValida(atual)) return false;
  try {
    fs.mkdirSync(pasta, { recursive: true });
    fs.rmSync(path.join(pasta, ARQUIVO_OK), { force: true });
    const rel = await fetch(`${API_RELEASE}${atual}`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "kora-printer" }, signal: AbortSignal.timeout(30_000) });
    const alvo = rel.ok ? instaladorDaVersao(await rel.json(), atual) : null;
    if (!alvo) return false;
    const res = await fetch(alvo.link, { redirect: "follow", signal: AbortSignal.timeout(PRAZO_DOWNLOAD_MS) });
    if (!res.ok || !linkDeAtualizacaoConfiavel(res.url)) return false;
    const corpo = Buffer.from(await res.arrayBuffer());
    if (crypto.createHash("sha256").update(corpo).digest("hex") !== alvo.digital) return false;
    fs.writeFileSync(anterior, corpo);
    fs.writeFileSync(path.join(pasta, ARQUIVO_VIGIA), scriptDeRetorno());
    fs.writeFileSync(path.join(pasta, ARQUIVO_MARCA), JSON.stringify({ anterior: atual, nova: versaoNovaTexto, em: new Date().toISOString() }));
    return true;
  } catch {
    try { fs.rmSync(anterior, { force: true }); } catch { /* nada a apagar */ }
    return false;
  }
}

/** Ao abrir: confirma a versão nova, ou avisa que voltou para a anterior. */
function conferirAtualizacaoAoAbrir() {
  const pasta = app.getPath("userData");
  const arquivoMarca = path.join(pasta, ARQUIVO_MARCA);
  let marca = null;
  try { marca = JSON.parse(fs.readFileSync(arquivoMarca, "utf8")); } catch { return; }
  const decisao = decidirAoAbrir(marca, app.getVersion());
  try {
    if (decisao.acao === "confirmar") fs.writeFileSync(path.join(pasta, ARQUIVO_OK), new Date().toISOString());
    if (decisao.acao === "voltou" && Notification.isSupported()) {
      const aviso = new Notification({ title: "Kora Printer", body: decisao.aviso });
      aviso.on("click", () => mostrarJanela());
      aviso.show();
    }
    fs.rmSync(arquivoMarca, { force: true });
    if (decisao.acao !== "confirmar") fs.rmSync(path.join(pasta, ARQUIVO_OK), { force: true });
    fs.rmSync(path.join(pasta, ARQUIVO_ANTERIOR), { force: true });
  } catch { /* segue: não atrapalha a impressão */ }
}

// ── O que a janela pode pedir ─────────────────────────────────────────
const idNovo = (prefixo) => `${prefixo}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

ipcMain.handle("imprimir-teste", async (_e, nome) => {
  const impressora = String(nome ?? "").trim();
  if (!impressora) return { ok: false, erro: "Escolha a impressora." };
  const agora = new Date().toLocaleString("pt-BR");
  const r = await pedir("POST", "/imprimir", {
    id: idNovo("teste"),
    destino: { tipo: "windows", nome: impressora },
    linhas: ["KORA PRINTER", "TESTE DE IMPRESSAO", "", `Impressora: ${impressora}`, `Data: ${agora}`, "", "Se voce esta lendo isto,", "a impressora esta pronta."],
    cortaPapel: true,
    copias: 1,
  }).catch(() => null);
  return r?.ok ? { ok: true } : { ok: false, erro: r?.json?.erro ?? "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
});

// Reimprimir e tentar de novo mandam só as linhas, sem o QR Code do Pix, de
// propósito (rodada 323): a conta pode já ter sido paga desde que saiu.
ipcMain.handle("reimprimir", async (_e, id) => {
  const t = (ultimoEstado?.trabalhos ?? []).find((x) => x.id === id);
  if (!t) return { ok: false, erro: "Essa impressão não está mais na lista." };
  const r = await pedir("POST", "/imprimir", { id: idNovo("reimp"), destino: t.destino, linhas: t.linhas, cortaPapel: t.cortaPapel, copias: t.copias }).catch(() => null);
  return r?.ok ? { ok: true } : { ok: false, erro: r?.json?.erro ?? "Não deu para reimprimir agora." };
});

ipcMain.handle("tentar-de-novo", async () => {
  const lista = trabalhosParaTentarDeNovo(ultimoEstado?.trabalhos ?? []);
  for (const t of lista) {
    await pedir("POST", "/imprimir", { id: t.id, destino: t.destino, linhas: t.linhas, cortaPapel: t.cortaPapel, copias: t.copias }).catch(() => null);
  }
  await lerImpressoras();
  await lerEstado();
  return { ok: true, reenviadas: lista.length };
});

ipcMain.handle("abrir-com-windows", (_e, ligar) => {
  app.setLoginItemSettings({ openAtLogin: Boolean(ligar), args: [ARG_OCULTO] });
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle("baixar-versao", () => atualizarAgora());

ipcMain.handle("procurar-versao", async () => {
  const perguntou = await conferirVersao();
  await lerEstado().catch(() => {});
  if (!perguntou) return { ok: false, erro: "Sem internet agora. Tente de novo daqui a pouco." };
  return { ok: true, versaoNova };
});

ipcMain.handle("codigo-pareamento", async () => {
  const r = await pedir("POST", "/pareamento/codigo").catch(() => null);
  return r?.ok ? { ok: true, ...r.json } : { ok: false, erro: "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
});

// Rodada 1.5 da revisão (P-08): o firewall do Windows barra o celular em
// silêncio. A liberação existia só no painel da Ponte antiga.
ipcMain.handle("liberar-firewall", async () => {
  try {
    const r = await pedir("POST", "/firewall/liberar");
    return r.json ?? { ok: false, erro: "Não deu para liberar agora." };
  } catch {
    return { ok: false, erro: "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
  }
});

ipcMain.handle("trocar-chave", async () => {
  try {
    const r = await pedir("POST", "/chave/trocar");
    return r.ok ? { ok: true } : { ok: false, erro: r.json?.erro ?? "Não deu para trocar a chave agora." };
  } catch {
    return { ok: false, erro: "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
  }
});

// P-02: desliga um celular só, sem mexer nos outros.
ipcMain.handle("desligar-aparelho", async (_e, id) => {
  if (typeof id !== "string" || !/^ap-[0-9a-f]{8}$/.test(id)) return { ok: false, erro: "Celular não encontrado." };
  const r = await pedir("POST", "/aparelhos/desligar", { id }).catch(() => null);
  if (r?.ok) { aparelhos = r.json?.aparelhos ?? []; await lerEstado().catch(() => {}); return { ok: true }; }
  return { ok: false, erro: r?.json?.erro ?? "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
});

// P-19: o dono libera ou recusa o site que pediu para imprimir aqui.
ipcMain.handle("confirmar-vinculo", async (_e, aceitar) => {
  const r = await pedir("POST", "/vinculo/confirmar", { aceitar: aceitar === true }).catch(() => null);
  vinculoPendente = null;
  await lerEstado().catch(() => {});
  if (r?.ok) return { ok: true, recusado: Boolean(r.json?.recusado) };
  return { ok: false, erro: r?.json?.erro ?? "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
});

ipcMain.handle("editor-impressao", async () => {
  await lerImpressoras().catch(() => {});
  const r = await pedir("GET", "/config-impressao/editor").catch(() => null);
  return r?.ok ? { ok: true, ...r.json, impressoras } : { ok: false, erro: "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." };
});

ipcMain.handle("salvar-impressao", async (_e, config) => {
  const r = await pedir("POST", "/config-impressao", { config }).catch(() => null);
  if (r?.ok) { await lerEstado().catch(() => {}); return { ok: true }; }
  return { ok: false, erro: r?.json?.erro ?? "Não consegui salvar agora. Tente de novo em alguns segundos." };
});

ipcMain.handle("estado-agora", () => (ultimoEstado ? { ...ultimoEstado, trabalhos: undefined } : null));

// ── Início ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  if (NO_WINDOWS) app.setAppUserModelId("codes.kora.printer");
  const oculto = process.argv.includes(ARG_OCULTO);
  // Primeira execução: abre junto com o Windows (o dono pode desligar).
  const marca = path.join(app.getPath("userData"), "primeira-vez.json");
  if (!fs.existsSync(marca)) {
    app.setLoginItemSettings({ openAtLogin: true, args: [ARG_OCULTO] });
    try { fs.mkdirSync(path.dirname(marca), { recursive: true }); fs.writeFileSync(marca, JSON.stringify({ em: new Date().toISOString() })); } catch { /* segue */ }
  }
  // P-12: antes de tudo, para a versão nova confirmar que abriu dentro do prazo do vigia.
  conferirAtualizacaoAoAbrir();
  montarTray();
  criarJanela(!oculto || Boolean(FOTO));
  await aposentarPonteAntiga().catch(() => {});
  await ligarPonte().catch(() => {});
  setInterval(() => { lerEstado().catch(() => {}); }, 2000);
  setInterval(() => { lerImpressoras().catch(() => {}); }, 30000);
  setTimeout(() => { lerImpressoras().catch(() => {}); }, 3000);
  conferirVersao();
  setInterval(conferirVersao, 6 * 60 * 60 * 1000);

  if (FOTO) {
    setTimeout(async () => {
      try {
        if (process.env.KORA_PRINTER_FOTO_CONFIG) {
          await janela.webContents.executeJavaScript("document.getElementById('configurar').click()");
          await new Promise((r) => setTimeout(r, 2000));
          const rolar = Number(process.env.KORA_PRINTER_FOTO_CONFIG) || 0;
          if (rolar) await janela.webContents.executeJavaScript(`document.getElementById('tela-config').scrollTop = ${rolar}`);
          await new Promise((r) => setTimeout(r, 400));
        }
        if (process.env.KORA_PRINTER_FOTO_PAREAR) {
          await janela.webContents.executeJavaScript("document.getElementById('parear').click(); setTimeout(() => document.getElementById('pareamento').scrollIntoView({block:'center'}), 600);");
          await new Promise((r) => setTimeout(r, 1500));
        }
        const img = await janela.webContents.capturePage();
        fs.writeFileSync(FOTO, img.toPNG());
      } finally {
        sair();
      }
    }, Number(process.env.KORA_PRINTER_FOTO_ESPERA) || 9000);
  }
});

app.on("window-all-closed", (e) => e.preventDefault());
app.on("before-quit", () => { saindo = true; });
