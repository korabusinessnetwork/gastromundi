// Kora Printer, regras puras: o que a janela e o ícone mostram, a partir do
// que a Ponte (o motor que roda por dentro) responde. Nada aqui toca em
// Electron, rede ou disco, por isso tudo tem teste.

const PALAVRAS_DO_ROTULO = /\b(comanda|mesa|pedido|venda|cupom|delivery|balc[aã]o|senha)\b/i;

/** Rótulo curto de uma impressão, tirado das primeiras linhas do papel. */
export function rotuloDoTrabalho(trabalho) {
  const linhas = (Array.isArray(trabalho?.linhas) ? trabalho.linhas : [])
    .map((l) => String(l ?? "").replace(/\s+/g, " ").trim())
    .filter((l) => l && !/^[-=*_.\s]+$/.test(l));
  const escolhida = linhas.slice(0, 8).find((l) => PALAVRAS_DO_ROTULO.test(l)) ?? linhas[0] ?? "Impressão";
  return escolhida.length > 40 ? `${escolhida.slice(0, 39)}…` : escolhida;
}

/** Situação de uma impressão em palavras do balcão. */
export function situacaoDoTrabalho(trabalho) {
  switch (trabalho?.estado) {
    case "concluido": return { tipo: "ok", texto: "impresso" };
    case "imprimindo": return { tipo: "andamento", texto: "imprimindo" };
    case "falhou": return { tipo: "erro", texto: "não saiu" };
    default: return (Number(trabalho?.tentativas) || 0) > 0
      ? { tipo: "erro", texto: "na fila" }
      : { tipo: "andamento", texto: "na fila" };
  }
}

/** As impressões mais recentes primeiro. */
export function ultimasImpressoes(trabalhos, quantas = 8) {
  return [...(Array.isArray(trabalhos) ? trabalhos : [])]
    .sort((a, b) => String(b?.criadoEm ?? "").localeCompare(String(a?.criadoEm ?? "")))
    .slice(0, quantas)
    .map((t) => ({ id: t.id, criadoEm: t.criadoEm, rotulo: rotuloDoTrabalho(t), situacao: situacaoDoTrabalho(t) }));
}

/** Depois disso, pedido do celular parado vira aviso no Kora Printer (P-05). */
export const PEDIDO_PARADO_MS = 60_000;

/**
 * Estado geral, para o selo do topo, a cor do ícone e o aviso do Windows.
 *
 * @param {{ ponteNoAr: boolean, painel?: object|null, trabalhos?: object[] }} p
 * @returns {{ tipo: "ok"|"problema"|"atencao"|"iniciando", titulo: string, detalhe: string, passos?: string[] }}
 */
export function resumirEstado({ ponteNoAr, painel = null, trabalhos = [], iniciando = false, agora = Date.now() }) {
  if (!ponteNoAr) {
    return iniciando
      ? { tipo: "iniciando", titulo: "Ligando o Kora Printer", detalhe: "Só um instante." }
      : { tipo: "problema", titulo: "O serviço de impressão parou", detalhe: "Ligando de novo sozinho. Se não voltar em um minuto, use Sair do Kora Printer no ícone perto do relógio e abra de novo." };
  }
  const lista = Array.isArray(trabalhos) ? trabalhos : [];
  const comFalha = lista.filter((t) => t?.estado === "falhou" || (t?.estado === "na_fila" && (Number(t?.tentativas) || 0) > 0));
  if (comFalha.length > 0) {
    const esperando = lista.filter((t) => t?.estado === "na_fila" || t?.estado === "falhou").length;
    return {
      tipo: "problema",
      titulo: "A impressora não responde",
      detalhe: `${esperando} ${esperando === 1 ? "impressão esperando" : "impressões esperando"} na fila`,
      passos: [
        "Confira se a impressora está ligada e com papel.",
        "Confira o cabo da impressora.",
        "Toque em Tentar de novo. O que estava na fila sai na ordem.",
      ],
    };
  }
  const estab = painel?.estabelecimento;
  if (!estab?.vinculado) {
    return {
      tipo: "atencao",
      titulo: "Falta ligar ao estabelecimento",
      detalhe: "Abra o sistema KORA neste computador e entre com o seu login. A ligação é automática.",
    };
  }
  // P-05: quem puxa e imprime o pedido do celular é o sistema aberto no
  // navegador do caixa. Parado há mais de um minuto quer dizer que ele não
  // está aberto, e o garçom acha que a cozinha já recebeu.
  const maisAntigo = Date.parse(painel?.pedidoMaisAntigoEm ?? "");
  if (Number.isFinite(maisAntigo) && agora - maisAntigo > PEDIDO_PARADO_MS) {
    const qtd = Math.max(1, Number(painel?.pendentes) || 1);
    return {
      tipo: "atencao",
      titulo: "Pedido do celular esperando o caixa",
      detalhe: `${qtd} ${qtd === 1 ? "pedido do celular ainda não saiu" : "pedidos do celular ainda não saíram"} na impressora`,
      passos: [
        "Abra o sistema KORA neste computador e entre com o seu login.",
        "Os pedidos saem na impressora sozinhos assim que o sistema abrir.",
      ],
    };
  }
  return { tipo: "ok", titulo: "Tudo certo, imprimindo", detalhe: `Ligado a ${estab.nome}` };
}

/** `remota` é mais nova que `atual`? Compara "1.2.10" com "1.2.9" do jeito certo. */
export function temVersaoNova(atual, remota) {
  const partes = (v) => String(v ?? "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const a = partes(atual);
  const b = partes(remota);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((b[i] ?? 0) !== (a[i] ?? 0)) return (b[i] ?? 0) > (a[i] ?? 0);
  }
  return false;
}

/** Trabalhos que "Tentar de novo" manda outra vez (o mesmo id pede reimpressão). */
export function trabalhosParaTentarDeNovo(trabalhos) {
  return (Array.isArray(trabalhos) ? trabalhos : []).filter((t) => t?.estado === "falhou");
}

// Onde a versão nova pode ser baixada: só os Releases do GitHub, por https.
// O link vem de kora.codes, mas o Kora Printer não baixa nem roda instalador
// de nenhum outro lugar, nem se o arquivo de versão vier trocado.
const HOSTS_DA_ATUALIZACAO = ["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"];

/** O link (ou o endereço final, depois dos redirecionamentos) é de confiança? */
export function linkDeAtualizacaoConfiavel(link) {
  try {
    const u = new URL(String(link ?? ""));
    return u.protocol === "https:" && HOSTS_DA_ATUALIZACAO.includes(u.hostname);
  } catch {
    return false;
  }
}

/** Porcentagem do download, de 0 a 100; sem tamanho conhecido, null. */
export function porcentagemBaixada(recebidos, total) {
  const t = Number(total);
  if (!Number.isFinite(t) || t <= 0) return null;
  return Math.max(0, Math.min(100, Math.floor((Number(recebidos) / t) * 100)));
}

/** "1.2.0" e nada mais: o número da versão vira parte de um endereço. */
export function versaoValida(v) {
  return /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(v ?? ""));
}

/**
 * A impressão digital (SHA-256, em hexadecimal) que o GitHub publica para o
 * instalador do link, lida da resposta da API do Release. Sem o arquivo ou
 * sem a digital, null: aí o Kora Printer não instala.
 */
export function digitalDoInstalador(release, link) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const asset = assets.find((a) => a?.browser_download_url === link);
  const m = /^sha256:([0-9a-f]{64})$/i.exec(String(asset?.digest ?? ""));
  return m ? m[1].toLowerCase() : null;
}

// ── Vigia da Ponte (rodada 1.5 da revisão de 2026-12, P-09) ─────────────
// A Ponte só era religada quando o processo terminava. Travada sem
// responder, ficava assim. A janela lê o estado a cada 2 segundos; 15
// leituras seguidas sem resposta (30 segundos) mandam encerrar e religar.
export const LEITURAS_SEM_RESPOSTA_PARA_RELIGAR = 15;

/** Leituras seguidas sem resposta, depois de mais uma leitura. */
export function proximoSilencio(anterior, respondeu) {
  return respondeu ? 0 : (Number(anterior) || 0) + 1;
}

export function precisaReligarPonte(silencio) {
  return silencio >= LEITURAS_SEM_RESPOSTA_PARA_RELIGAR;
}
