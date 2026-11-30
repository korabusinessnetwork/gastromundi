// Configuração de impressão do Kora Printer (contrato .full-auto/CONTRATOS.md,
// seção 4c). Mesmo formato do config_impressao que o sistema guardava no banco
// (perfilImpressora, pontosImpressao, roteamento): importar é copiar, e o
// motor de documentos (gerado/motorImpressao.js) lê os dois do mesmo jeito.
// Aqui só se confere o que a Ponte precisa para não imprimir errado.

const MAX_PONTOS = 20;
const LARGURAS = [58, 80];

function impressoraValida(imp) {
  if (imp === null || imp === undefined) return true;
  if (typeof imp !== "object") return false;
  if (imp.tipo === "windows") return typeof imp.nome === "string" && imp.nome.trim().length > 0 && imp.nome.length <= 200;
  if (imp.tipo === "rede") {
    const porta = imp.porta === undefined || imp.porta === null || imp.porta === "" ? 9100 : Number(imp.porta);
    return typeof imp.host === "string" && imp.host.trim().length > 0 && Number.isInteger(porta) && porta > 0 && porta < 65536;
  }
  return false;
}

/**
 * @returns {{ok: true, config: object} | {ok: false, erro: string}}
 */
export function validarConfigImpressao(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) return { ok: false, erro: "A configuração de impressão veio vazia." };
  const pontos = config.pontosImpressao ?? [];
  if (!Array.isArray(pontos) || pontos.length > MAX_PONTOS) return { ok: false, erro: `Use de 1 a ${MAX_PONTOS} áreas de impressão.` };
  const ids = new Set();
  for (const p of pontos) {
    if (!p || typeof p.id !== "string" || !p.id.trim() || ids.has(p.id)) return { ok: false, erro: "Cada área precisa de um identificador único." };
    ids.add(p.id);
    if (typeof p.nome !== "string" || !p.nome.trim() || p.nome.length > 40) return { ok: false, erro: "Dê um nome curto (até 40 letras) a cada área." };
    if (!impressoraValida(p.impressora)) return { ok: false, erro: `A impressora da área "${p.nome}" está incompleta.` };
  }
  const perfil = config.perfilImpressora ?? {};
  if (typeof perfil !== "object" || Array.isArray(perfil)) return { ok: false, erro: "O perfil da impressora veio num formato inválido." };
  if (perfil.larguraMm !== undefined && !LARGURAS.includes(Number(perfil.larguraMm))) return { ok: false, erro: "A largura do papel tem de ser 58 mm ou 80 mm." };
  if (perfil.copias !== undefined && !(Number.isInteger(Number(perfil.copias)) && Number(perfil.copias) >= 1 && Number(perfil.copias) <= 5)) return { ok: false, erro: "Use de 1 a 5 cópias." };
  if (!impressoraValida(perfil.impressora)) return { ok: false, erro: "A impressora principal está incompleta." };
  if (config.layoutComanda !== undefined && !(Array.isArray(config.layoutComanda) && config.layoutComanda.length <= 40)) {
    return { ok: false, erro: "O layout do papel veio num formato inválido." };
  }
  const rot = config.roteamento ?? {};
  if (typeof rot !== "object" || Array.isArray(rot)) return { ok: false, erro: "O roteamento veio num formato inválido." };
  for (const mapa of [rot.categorias, rot.produtos]) {
    if (mapa === undefined) continue;
    if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return { ok: false, erro: "O roteamento veio num formato inválido." };
    for (const destino of Object.values(mapa)) {
      if (pontos.length > 0 && !ids.has(destino)) return { ok: false, erro: "Algum produto ou categoria aponta para uma área que não existe." };
    }
  }
  return { ok: true, config };
}

/** O que fica gravado em disco. */
export function registroDeConfig(config, origem, agora = new Date()) {
  return { configurado: true, origem, atualizadoEm: agora.toISOString(), config };
}

/** Tem configuração utilizável (ao menos uma área com impressora)? */
export function estaConfigurado(registro) {
  if (!registro?.configurado || !registro.config) return false;
  const pontos = registro.config.pontosImpressao ?? [];
  if (pontos.length === 0) return Boolean(registro.config.perfilImpressora?.impressora);
  return pontos.some((p) => p?.impressora);
}
