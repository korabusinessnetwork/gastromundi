// Rascunho da configuração de impressão que o dono edita na janela do Kora
// Printer. Funções puras: a janela guarda o rascunho, chama estas funções a
// cada mudança e só grava (POST /config-impressao) ao tocar em Salvar.
// O formato salvo é o mesmo do contrato 4c (.full-auto/CONTRATOS.md).

const MAX_AREAS = 20;

function copiar(v) {
  return JSON.parse(JSON.stringify(v ?? null));
}

/** Nome da impressora Windows da área, ou "" sem impressora ou de rede. */
export function nomeDaImpressora(impressora) {
  return impressora?.tipo === "windows" ? String(impressora.nome ?? "") : "";
}

/** Rascunho inicial a partir do que está gravado (ou de nada). */
export function rascunhoDe(registro, layoutPadrao = []) {
  const config = registro?.config ?? {};
  const perfil = config.perfilImpressora ?? {};
  let areas = (Array.isArray(config.pontosImpressao) ? config.pontosImpressao : []).map((p) => ({
    id: String(p.id),
    nome: String(p.nome ?? ""),
    impressora: p.impressora ?? (p.padrao ? perfil.impressora ?? null : null),
    padrao: Boolean(p.padrao),
  }));
  if (areas.length === 0) {
    areas = [{ id: "caixa", nome: "Caixa", impressora: perfil.impressora ?? null, padrao: true }];
  }
  if (!areas.some((a) => a.padrao)) areas[0].padrao = true;
  const layout = Array.isArray(config.layoutComanda) && config.layoutComanda.length > 0 ? config.layoutComanda : layoutPadrao;
  return {
    larguraMm: Number(perfil.larguraMm) >= 80 ? 80 : 58,
    copias: Math.min(5, Math.max(1, Number(perfil.copias) || 1)),
    cortaPapel: perfil.cortaPapel !== false,
    areas,
    categorias: { ...(config.roteamento?.categorias ?? {}) },
    produtos: { ...(config.roteamento?.produtos ?? {}) },
    layout: copiar(layout) ?? [],
  };
}

function idLivre(areas, nome) {
  const base = String(nome).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "area";
  let id = base;
  for (let n = 2; areas.some((a) => a.id === id); n++) id = `${base}-${n}`;
  return id;
}

export function adicionarArea(r, nome = "Nova área") {
  if (r.areas.length >= MAX_AREAS) return r;
  return { ...r, areas: [...r.areas, { id: idLivre(r.areas, nome), nome, impressora: null, padrao: false }] };
}

/** Tira a área e manda o que ia para ela de volta para a principal. */
export function removerArea(r, id) {
  if (r.areas.length <= 1) return r;
  const areas = r.areas.filter((a) => a.id !== id);
  if (!areas.some((a) => a.padrao)) areas[0] = { ...areas[0], padrao: true };
  const semEla = (mapa) => Object.fromEntries(Object.entries(mapa).filter(([, destino]) => destino !== id));
  return { ...r, areas, categorias: semEla(r.categorias), produtos: semEla(r.produtos) };
}

export function mudarArea(r, id, campos) {
  return { ...r, areas: r.areas.map((a) => (a.id === id ? { ...a, ...campos } : a)) };
}

export function tornarPrincipal(r, id) {
  return { ...r, areas: r.areas.map((a) => ({ ...a, padrao: a.id === id })) };
}

/** Área "" quer dizer "a principal" (sem rota própria). */
export function rotearCategoria(r, categoria, areaId) {
  const categorias = { ...r.categorias };
  for (const chave of Object.keys(categorias)) {
    if (chave.trim().toLowerCase() === String(categoria).trim().toLowerCase()) delete categorias[chave];
  }
  if (areaId) categorias[categoria] = areaId;
  return { ...r, categorias };
}

/** Área "" quer dizer "segue a categoria". */
export function rotearProduto(r, produtoId, areaId) {
  const produtos = { ...r.produtos };
  delete produtos[produtoId];
  if (areaId) produtos[produtoId] = areaId;
  return { ...r, produtos };
}

export function areaDaCategoria(r, categoria) {
  const chave = String(categoria).trim().toLowerCase();
  const achada = Object.entries(r.categorias).find(([c]) => c.trim().toLowerCase() === chave);
  return achada ? achada[1] : "";
}

export function mudarBloco(r, id, campos) {
  return { ...r, layout: r.layout.map((b) => (b.id === id ? { ...b, ...campos } : b)) };
}

/**
 * Sobe (-1) ou desce (+1) um bloco do papel, trocando com o vizinho. No topo
 * não sobe, no fim não desce, e id desconhecido devolve o mesmo rascunho.
 */
export function moverBloco(r, id, direcao) {
  const i = r.layout.findIndex((b) => b.id === id);
  const j = i + (direcao < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= r.layout.length) return r;
  const layout = [...r.layout];
  [layout[i], layout[j]] = [layout[j], layout[i]];
  return { ...r, layout };
}

/** O que impede salvar, em português do caixa; null quando pode salvar. */
export function oQueFalta(r) {
  const semNome = r.areas.find((a) => !a.nome.trim());
  if (semNome) return "Dê um nome a cada área.";
  const longo = r.areas.find((a) => a.nome.trim().length > 40);
  if (longo) return `O nome "${longo.nome.slice(0, 20)}..." passou de 40 letras.`;
  const nomes = r.areas.map((a) => a.nome.trim().toLowerCase());
  if (new Set(nomes).size !== nomes.length) return "Duas áreas estão com o mesmo nome.";
  if (!r.areas.some((a) => a.impressora)) return "Escolha a impressora de pelo menos uma área.";
  return null;
}

/** Configuração no formato do contrato 4c, pronta para POST /config-impressao. */
export function paraSalvar(r) {
  const principal = r.areas.find((a) => a.padrao) ?? r.areas[0];
  return {
    perfilImpressora: { larguraMm: r.larguraMm, copias: r.copias, cortaPapel: r.cortaPapel, impressora: principal?.impressora ?? null },
    pontosImpressao: r.areas.map((a) => ({ id: a.id, nome: a.nome.trim(), impressora: a.impressora ?? null, padrao: a.id === principal.id })),
    roteamento: { categorias: { ...r.categorias }, produtos: { ...r.produtos } },
    layoutComanda: copiar(r.layout),
  };
}
