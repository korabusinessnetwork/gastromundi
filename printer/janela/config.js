// Tela "Impressoras e áreas" da janela do Kora Printer. O dono escolhe as
// áreas (caixa, cozinha, bar), a impressora de cada uma, o que do cardápio vai
// para cada área, o papel e o que aparece nele. Tudo fica num rascunho e só é
// gravado ao tocar em Salvar. Texto de fora entra por textContent.
import {
  rascunhoDe, adicionarArea, removerArea, mudarArea, tornarPrincipal, rotearCategoria, rotearProduto,
  areaDaCategoria, mudarBloco, moverBloco, oQueFalta, paraSalvar, nomeDaImpressora,
} from "../lib/rascunhoImpressao.js";

const api = window.koraPrinter;
const $ = (id) => document.getElementById(id);
const VALOR_REDE = "__rede__";

let rascunho = null;
let dados = null;
let mexeu = false;

function el(tag, props = {}, filhos = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "texto") e.textContent = v;
    else if (k === "classe") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...filhos);
  return e;
}

function opcao(valor, texto, escolhida) {
  const o = el("option", { value: valor, texto });
  o.selected = escolhida;
  return o;
}

function mudar(novo, redesenhar = true) {
  rascunho = novo;
  mexeu = true;
  if (redesenhar) desenhar();
  else conferir();
}

function conferir() {
  const falta = oQueFalta(rascunho);
  $("config-salvar").disabled = Boolean(falta);
  const msg = $("config-msg");
  msg.textContent = falta ?? (mexeu ? "Toque em Salvar para valer." : "");
  msg.className = "kp-msg";
}

function nomeDaArea(id) {
  return rascunho.areas.find((a) => a.id === id)?.nome || "área";
}

function seletorDeImpressora(area) {
  const atual = nomeDaImpressora(area.impressora);
  const nomes = dados.impressoras.map((i) => i.nome);
  const sel = el("select", { classe: "kp-select", "aria-label": `Impressora da área ${area.nome || "sem nome"}` });
  sel.append(opcao("", "Escolha a impressora", !area.impressora));
  for (const i of dados.impressoras) sel.append(opcao(i.nome, i.padrao ? `${i.nome} (padrão do Windows)` : i.nome, i.nome === atual));
  if (atual && !nomes.includes(atual)) sel.append(opcao(atual, `${atual} (não achada agora)`, true));
  if (area.impressora?.tipo === "rede") sel.append(opcao(VALOR_REDE, `Impressora de rede (${area.impressora.host})`, true));
  sel.addEventListener("change", () => {
    if (sel.value === VALOR_REDE) return;
    mudar(mudarArea(rascunho, area.id, { impressora: sel.value ? { tipo: "windows", nome: sel.value } : null }));
  });
  return sel;
}

function desenharAreas() {
  const caixa = $("config-areas");
  caixa.replaceChildren(...rascunho.areas.map((area) => {
    const nome = el("input", { classe: "kp-input", value: area.nome, maxlength: "40", "aria-label": "Nome da área", placeholder: "Nome, por exemplo Cozinha" });
    nome.addEventListener("input", () => mudar(mudarArea(rascunho, area.id, { nome: nome.value }), false));
    nome.addEventListener("change", () => desenhar());
    const testar = el("button", {
      type: "button", classe: "kp-btn kp-btn--mini", texto: "Testar", disabled: !nomeDaImpressora(area.impressora),
      onclick: async () => {
        testar.disabled = true;
        const r = await api.imprimirTeste(nomeDaImpressora(area.impressora));
        testar.textContent = r.ok ? "Enviado" : "Não saiu";
        testar.disabled = false;
      },
    });
    const acoes = [testar];
    if (!area.padrao) {
      acoes.unshift(el("button", { type: "button", classe: "kp-btn kp-btn--mini", texto: "Tornar principal", onclick: () => mudar(tornarPrincipal(rascunho, area.id)) }));
    }
    if (rascunho.areas.length > 1) {
      acoes.push(el("button", {
        type: "button", classe: "kp-btn kp-btn--mini", texto: "Tirar",
        onclick: () => {
          const principal = rascunho.areas.find((a) => a.padrao && a.id !== area.id)?.nome ?? "a principal";
          if (confirm(`Tirar a área ${area.nome || "sem nome"}? O que ia para ela passa a sair em ${principal}.`)) mudar(removerArea(rascunho, area.id));
        },
      }));
    }
    return el("div", { classe: `kp-area${area.padrao ? " kp-area--principal" : ""}` }, [
      ...(area.padrao ? [el("span", { classe: "kp-area__selo", texto: "Principal" })] : []),
      el("div", { classe: "kp-area__linha" }, [nome]),
      el("div", { classe: "kp-area__linha" }, [seletorDeImpressora(area)]),
      el("div", { classe: "kp-acoes" }, acoes),
    ]);
  }));
}

function seletorDeArea(valor, rotuloVazio, rotulo, aoMudar) {
  const sel = el("select", { classe: "kp-select", "aria-label": rotulo });
  sel.append(opcao("", rotuloVazio, !valor));
  for (const a of rascunho.areas) if (!a.padrao) sel.append(opcao(a.id, a.nome || "sem nome", a.id === valor));
  sel.addEventListener("change", () => aoMudar(sel.value));
  return sel;
}

function desenharCategorias() {
  const principal = rascunho.areas.find((a) => a.padrao)?.nome || "principal";
  const cats = dados.catalogo.categorias;
  $("config-cat-ajuda").textContent = cats.length === 0
    ? "O cardápio ainda não chegou. Abra o sistema KORA neste computador com internet e ele aparece aqui."
    : "Escolha para onde vai o papel de cada categoria do cardápio.";
  $("config-excecoes").hidden = dados.catalogo.produtos.length === 0;
  $("config-categorias").replaceChildren(...cats.map((c) => el("div", { classe: "kp-rota" }, [
    el("span", { classe: "kp-rota__nome", texto: c }),
    seletorDeArea(areaDaCategoria(rascunho, c), principal, `Área da categoria ${c}`, (v) => mudar(rotearCategoria(rascunho, c, v))),
  ])));
}

function desenharProdutos() {
  const busca = $("config-busca").value.trim().toLowerCase();
  const comExcecao = dados.catalogo.produtos.filter((p) => rascunho.produtos[p.id]);
  const achados = busca ? dados.catalogo.produtos.filter((p) => !rascunho.produtos[p.id] && p.nome.toLowerCase().includes(busca)).slice(0, 30) : [];
  const linhas = [...comExcecao, ...achados].map((p) => {
    const segue = p.categoria ? `Segue ${p.categoria}` : "Segue a principal";
    return el("div", { classe: "kp-rota" }, [
      el("span", { classe: "kp-rota__nome" }, [p.nome, el("small", { texto: rascunho.produtos[p.id] ? `vai para ${nomeDaArea(rascunho.produtos[p.id])}` : p.categoria || "sem categoria" })]),
      seletorDeArea(rascunho.produtos[p.id] ?? "", segue, `Área do produto ${p.nome}`, (v) => mudar(rotearProduto(rascunho, p.id, v))),
    ]);
  });
  if (busca && achados.length === 0) linhas.push(el("div", { classe: "kp-vazio", texto: "Nenhum produto com esse nome." }));
  $("config-produtos").replaceChildren(...linhas);
}

function desenharPapel() {
  for (const b of document.querySelectorAll("[data-largura]")) b.setAttribute("aria-checked", String(Number(b.dataset.largura) === rascunho.larguraMm));
  $("config-copias").value = String(rascunho.copias);
  $("config-corte").checked = rascunho.cortaPapel;
}

// A lista mostra TODOS os blocos, linhas divisórias incluídas, na ordem em que
// saem no papel. Subir e Descer trocam o bloco com o vizinho.
function desenharLayout() {
  const blocos = rascunho.layout.filter((b) => dados.blocos[b.tipo]);
  $("config-layout").replaceChildren(...blocos.map((b, i) => {
    const def = dados.blocos[b.tipo];
    const marca = el("input", { type: "checkbox", "aria-label": `Mostrar ${def.rotulo}` });
    marca.checked = b.visivel !== false;
    marca.addEventListener("change", () => mudar(mudarBloco(rascunho, b.id, { visivel: marca.checked })));
    const mover = (direcao) => {
      mudar(moverBloco(rascunho, b.id, direcao));
      // O foco segue o bloco, para dar vários toques seguidos sem procurar o botão.
      const botao = document.querySelector(`[data-bloco="${b.id}"] [data-mover="${direcao}"]`);
      (botao && !botao.disabled ? botao : document.querySelector(`[data-bloco="${b.id}"] [data-mover]:not([disabled])`))?.focus();
    };
    const ordem = el("div", { classe: "kp-bloco__ordem" }, [
      el("button", { type: "button", classe: "kp-btn kp-btn--mini", "data-mover": "-1", "aria-label": `Subir ${def.rotulo}`, title: "Subir", disabled: i === 0, onclick: () => mover(-1), texto: "↑" }),
      el("button", { type: "button", classe: "kp-btn kp-btn--mini", "data-mover": "1", "aria-label": `Descer ${def.rotulo}`, title: "Descer", disabled: i === blocos.length - 1, onclick: () => mover(1), texto: "↓" }),
    ]);
    const filhos = [el("div", { classe: "kp-bloco__linha" }, [el("label", {}, [marca, el("span", { texto: def.rotulo })]), ordem])];
    if (def.temTexto && b.visivel !== false) {
      const campo = el("input", { classe: "kp-input", value: b.texto ?? "", maxlength: "200", placeholder: def.placeholder || "Escreva o texto", "aria-label": `Texto de ${def.rotulo}` });
      campo.addEventListener("input", () => mudar(mudarBloco(rascunho, b.id, { texto: campo.value }), false));
      filhos.push(campo);
    } else if (def.ajuda && b.tipo !== "separador") {
      filhos.push(el("small", { texto: def.ajuda }));
    }
    return el("div", { classe: `kp-bloco${b.tipo === "separador" ? " kp-bloco--separador" : ""}`, "data-bloco": b.id }, filhos);
  }));
}

function desenhar() {
  desenharAreas();
  desenharCategorias();
  desenharProdutos();
  desenharPapel();
  desenharLayout();
  conferir();
}

async function abrir() {
  $("tela-config").hidden = false;
  document.querySelector("main.kp").hidden = true;
  $("config-corpo").hidden = true;
  $("config-carregando").hidden = false;
  $("config-carregando").textContent = "Carregando a configuração...";
  $("config-salvar").disabled = true;
  $("config-msg").textContent = "";
  const r = await api.editorImpressao();
  if (!r?.ok) {
    $("config-carregando").textContent = r?.erro ?? "Não deu para abrir agora. Tente de novo em alguns segundos.";
    return;
  }
  dados = { impressoras: r.impressoras ?? [], catalogo: r.catalogo ?? { categorias: [], produtos: [] }, blocos: r.blocos ?? {} };
  rascunho = rascunhoDe(r.registro, r.layoutPadrao ?? []);
  mexeu = false;
  $("config-busca").value = "";
  $("config-carregando").hidden = true;
  $("config-corpo").hidden = false;
  desenhar();
}

function fechar() {
  $("tela-config").hidden = true;
  document.querySelector("main.kp").hidden = false;
}

$("configurar").addEventListener("click", abrir);
$("config-voltar").addEventListener("click", () => {
  if (mexeu && !confirm("Sair sem salvar? O que você mudou aqui fica de fora.")) return;
  fechar();
});
$("config-nova-area").addEventListener("click", () => {
  mudar(adicionarArea(rascunho, "Nova área"));
  const campos = $("config-areas").querySelectorAll("input");
  const ultimo = campos[campos.length - 1];
  ultimo?.focus();
  ultimo?.select();
});
$("config-busca").addEventListener("input", desenharProdutos);
for (const b of document.querySelectorAll("[data-largura]")) {
  b.addEventListener("click", () => mudar({ ...rascunho, larguraMm: Number(b.dataset.largura) }));
}
$("config-copias").addEventListener("change", (e) => mudar({ ...rascunho, copias: Number(e.target.value) }));
$("config-corte").addEventListener("change", (e) => mudar({ ...rascunho, cortaPapel: e.target.checked }));
$("config-salvar").addEventListener("click", async () => {
  if (oQueFalta(rascunho)) return conferir();
  $("config-salvar").disabled = true;
  $("config-msg").textContent = "Salvando...";
  const r = await api.salvarImpressao(paraSalvar(rascunho));
  $("config-salvar").disabled = false;
  if (!r.ok) {
    $("config-msg").textContent = r.erro;
    $("config-msg").className = "kp-msg kp-msg--erro";
    return;
  }
  mexeu = false;
  fechar();
});
