import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Rodada 300, ajustes 2 e 3 da revisão. O aviso da hora de começar, encolhido no X,
// ficava numa caixa fixa da largura do celular: a parte transparente dos dois
// lados engolia o toque, a seta Voltar parava de responder, e o Caixa só saía da
// tela de cobrar perdendo a venda montada. O encolhido virou uma faixa que empurra a
// tela, e então a Frente de Caixa, com altura própria de janela inteira, passava do
// fim da tela: o Finalizar comanda ficava cortado pela metade. O jsdom não calcula
// empilhamento, toque nem altura, então as regras são cobradas no CSS: a caixa em
// volta dos avisos não recebe toque, o encolhido é uma faixa que não cobre nada, e
// toda tela com a altura da janela desconta a faixa.
const SRC = join(__dirname, "..");
const semComentario = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "");
const css = (caminho) => semComentario(readFileSync(join(SRC, caminho), "utf8"));
const enxuto = (texto) => texto.trim().replace(/\s+/g, " ");

/** As declarações de um CSS, uma por seletor, também as de dentro de @media. */
function declaracoes(texto) {
  return [...semComentario(texto).matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, seletores, corpo]) =>
    seletores.split(/,(?![^(]*\))/).flatMap((seletor) =>
      corpo.split(";").filter((d) => d.includes(":")).map((d) => ({
        seletor: enxuto(seletor), prop: d.slice(0, d.indexOf(":")).trim(), valor: enxuto(d.slice(d.indexOf(":") + 1)),
      }))));
}
/** As declarações da regra cujo seletor é exatamente este. */
const regra = (texto, seletor) => declaracoes(texto).filter((d) => d.seletor === seletor).map((d) => `${d.prop}: ${d.valor};`).join(" ");
const avisos = css("app/AvisoPedidosDelivery.css");
const agendados = css("app/AvisoDeAgendados.css");

describe("os avisos do delivery por cima da tela não engolem o toque", () => {
  it("a caixa fixa em volta deixa o toque passar, e só o que se vê responde", () => {
    expect(regra(avisos, ".aviso-delivery")).toMatch(/position:\s*fixed/);
    expect(regra(avisos, ".aviso-delivery")).toMatch(/pointer-events:\s*none/);
    expect(regra(avisos, ".aviso-delivery > *")).toMatch(/pointer-events:\s*auto/);
  });

  it("o recado que só se lê também deixa passar, como o aviso passageiro do celular", () => {
    expect(regra(agendados, ".aviso-delivery > .aviso-agendados__recados")).toMatch(/pointer-events:\s*none/);
    expect(regra(agendados, ".aviso-agendados__recado--com-acao")).toMatch(/pointer-events:\s*auto/);
  });
});

describe("o aviso encolhido é uma faixa que empurra a tela", () => {
  it("fica no fluxo da página: não é fixo, não flutua e não tem camada", () => {
    const faixa = regra(agendados, ".aviso-agendados__faixa");
    expect(faixa).toMatch(/height:\s*var\(--faixa-agendados\)/);
    expect(faixa).not.toMatch(/position|z-index|transform|margin/);
    expect(regra(agendados, ":root")).toMatch(/--faixa-agendados:\s*calc\(44px \+ env\(safe-area-inset-top, 0px\)\)/);
  });

  // O que é fixo na tela e desce com a faixa. Se mudar de nome ou de medida, ele
  // voltaria a ficar por baixo dela.
  it.each([
    ["pages/MobilePage.css", ".mobile-page__offline-pill", /top:\s*10px/, ".aviso-agendados__faixa ~ .mobile-page .mobile-page__offline-pill", /top:\s*calc\(var\(--faixa-agendados\) \+ 10px\)/],
    ["pages/mobile/chrome/Guarda.css", ".guarda", /top:\s*0/, ".aviso-agendados__faixa ~ .guarda", /top:\s*var\(--faixa-agendados\)/],
  ])("%s, %s: começa abaixo dela", (arquivo, seletor, deAntes, comAFaixa, desconta) => {
    expect(regra(css(arquivo), seletor)).toMatch(deAntes);
    expect(regra(agendados, comAFaixa)).toMatch(desconta);
  });

  it("vem antes da tela, porque o desconto é do irmão que vem depois", () => {
    const provedor = readFileSync(join(SRC, "app/ProvedorPedidosDelivery.jsx"), "utf8");
    expect(provedor.indexOf("<AvisoDeAgendados")).toBeGreaterThan(0);
    expect(provedor.indexOf("<AvisoDeAgendados")).toBeLessThan(provedor.indexOf("{children}"));
  });
});

// ── Toda tela com a altura da janela desconta a faixa ──────────────

/** Onde a faixa nunca aparece: estas superfícies não montam o aviso. */
const SEM_O_AVISO = {
  "pages/delivery/": "o cardápio público, do cliente",
  "pages/mesa/": "a página do QR Code da mesa, do cliente",
  "pages/apex/": "o site da Kora e a demonstração",
  "pages/console/": "o Console da plataforma",
  "features/console/": "o Console da plataforma",
  "pages/pautas/": "as Pautas da Kora",
  "features/pautas/": "as Pautas da Kora",
  "routes/CarregandoApex.css": "a espera do site da Kora",
  "layouts/referencia/": "desenho de referência, nenhuma tela o importa",
  "pages/LoginPage.css": "a entrada, antes de alguém estar logado",
  "app/TelaDeErro.css": "o app estourou, e esta tela fica no lugar dele inteiro",
};

/**
 * Têm a altura da janela e não descontam, com o motivo. As que cobrem a faixa dizem
 * qual regra é a fixa na tela, e isso é conferido.
 */
const EXCECOES = {
  ".assinatura-bloqueada": { motivo: "fica no lugar do app inteiro (PrivateRoute, por fora do provedor do aviso)" },
  ".jarvas-panel": { motivo: "o painel do Jarvas aberto cobre a faixa, de alto a baixo", fixa: ".jarvas-panel" },
  ".desktop-layout__gaveta": { motivo: "o menu aberto na tela estreita cobre a faixa, de alto a baixo", fixa: ".desktop-layout__gaveta" },
  ".aviso-vendas-guardadas": { motivo: "aviso no canto, por cima da faixa", fixa: ".aviso-vendas-guardadas" },
  ".janela-acabou": { motivo: "janela no meio de um fundo que cobre a faixa", fixa: ".janela-acabou__fundo" },
};

/**
 * O que toma a altura da janela: altura ou altura mínima de meia janela para cima, e
 * qualquer medida feita da janela inteira (o `calc(100vh - 280px)` de uma lista, uma
 * variável com 100dvh). Janela de `max-height: 90vh` fica de fora: ela mora num
 * fundo fixo que cobre tudo.
 */
function alturasDeTelaInteira(texto) {
  return declaracoes(texto).filter(({ prop, valor }) => {
    const partes = [...valor.matchAll(/([\d.]+)[dsl]?v(?:h|b|max)\b/g)].map((m) => Number(m[1]));
    return partes.some((n) => n >= (/^(min-)?(height|block-size)$/.test(prop) ? 50 : 95));
  });
}
/** A mesma medida com a faixa descontada. */
function comAFaixa(valor) {
  const FAIXA = "var(--faixa-agendados)";
  return /calc\(/.test(valor)
    ? valor.replace(/calc\(([\d.]+[dsl]?vh) - ([^()]+)\)/, `calc($1 - $2 - ${FAIXA})`)
    : valor.replace(/([\d.]+[dsl]?vh)/, `calc($1 - ${FAIXA})`);
}
const DESCONTOS = declaracoes(agendados)
  .filter((d) => d.seletor.startsWith(".aviso-agendados__faixa ~ "))
  .map((d) => ({ ...d, seletor: d.seletor.replace(/:not\([^)]*\)/g, "") }));
/** O que passaria do fim da tela com a faixa: as alturas sem desconto e fora das exceções. */
const queCortam = (texto) => alturasDeTelaInteira(texto)
  .filter((a) => !(a.seletor in EXCECOES))
  .filter((a) => !DESCONTOS.some((d) => d.seletor.endsWith(` ${a.seletor}`) && d.prop === a.prop && d.valor === comAFaixa(a.valor)))
  .map((a) => `${a.seletor} { ${a.prop}: ${a.valor} }`);

const arquivos = readdirSync(SRC, { recursive: true }).map((f) => f.replaceAll("\\", "/"));
const daLoja = (f) => !Object.keys(SEM_O_AVISO).some((p) => f.startsWith(p)) && f !== "app/AvisoDeAgendados.css";

describe("toda tela com a altura da janela desconta a faixa", () => {
  it("nenhum estilo das telas do estabelecimento passa do fim da tela com ela", () => {
    const folhas = arquivos.filter((f) => f.endsWith(".css") && daLoja(f));
    expect(folhas.length).toBeGreaterThan(100);
    const cortam = folhas.flatMap((f) => queCortam(css(f)).map((c) => `${f}: ${c}`));
    // Reprovou? Desconte em src/app/AvisoDeAgendados.css (há exemplos lá), ou use
    // height: 100% com min-height: 0, que já acompanha a casca. Só vai para a lista de
    // exceções o que cobre a faixa ou nunca aparece com ela.
    expect(cortam).toEqual([]);
  });

  it("a casca do computador, o menu e a do celular continuam na conta", () => {
    for (const [arquivo, seletor] of [["pages/desktop/DesktopLayout.css", ".desktop-layout"], ["components/desktop/Sidebar.css", ".sidebar"], ["pages/MobilePage.css", ".mobile-page"]]) {
      expect(alturasDeTelaInteira(css(arquivo)).map((a) => a.seletor), arquivo).toContain(seletor);
    }
  });

  // A Frente de Caixa também fica abaixo da faixa da mensalidade, que não é fixa nem tem
  // desconto: com a altura da janela, ela cortava o Finalizar comanda (integração da 300).
  it("a Frente de Caixa acompanha a casca: não tem altura de janela nem desconto", () => {
    const pdv = declaracoes(css("features/pdv/desktop/PDVView.css"));
    for (const seletor of [".pdv__raiz", ".pdv__loading", ".pdv__lock"]) {
      const dela = pdv.filter((d) => d.seletor === seletor && /^(min-)?height$/.test(d.prop)).map((d) => `${d.prop}: ${d.valor}`);
      expect(dela, seletor).toEqual(["height: 100%", "min-height: 0"]);
    }
    expect(declaracoes(agendados).filter((d) => d.seletor.includes(".pdv__"))).toEqual([]);
  });

  // O sino do Jarvas mora no canto de baixo. As telas param antes dele, menos as duas em
  // que o botão principal encolhe ao lado: nelas, os dois juntos tirariam 78 px de onde a
  // janela baixa mais precisa (as formas de pagamento sumiam em 960x657).
  it("com o sino na tela, a comanda aberta e a de cobrar usam a altura toda, e o botão principal abre espaço para ele", () => {
    const casca = css("pages/desktop/DesktopLayout.css");
    expect(regra(casca, ".desktop-layout:has(.jarvas-bell) .desktop-layout__principal")).toMatch(/padding-bottom: calc/);
    for (const tela of [".cart-panel", ".checkout-view:not(.checkout-view--concluido)"]) {
      expect(regra(casca, `.desktop-layout:has(.jarvas-bell) .desktop-layout__principal:has(${tela})`), tela).toMatch(/padding-bottom: 0;/);
    }
    expect(regra(css("features/pdv/desktop/CartPanel.css"), "body:has(.jarvas-bell) .cart-panel__btn-finalizar")).toMatch(/width: calc\(100% - 64px\)/);
    expect(regra(css("features/pdv/desktop/CheckoutView.css"), "body:has(.jarvas-bell) .checkout-view__btn-confirmar")).toMatch(/width: calc\(100% - 64px\)/);
  });

  it("nenhuma tela escreve altura de janela no JSX, onde esta guarda não veria", () => {
    const comAltura = arquivos.filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f) && daLoja(f))
      .filter((f) => /\d[dsl]?vh\b/.test(semComentario(readFileSync(join(SRC, f), "utf8")).replace(/\/\/.*$/gm, "")));
    expect(comAltura).toEqual([]);
  });

  it("as exceções existem, e as que dizem cobrir a faixa são fixas na tela", () => {
    const tudo = arquivos.filter((f) => f.endsWith(".css") && daLoja(f)).map(css).join("\n");
    const comAltura = alturasDeTelaInteira(tudo).map((a) => a.seletor);
    for (const [seletor, { fixa }] of Object.entries(EXCECOES)) {
      expect(comAltura, seletor).toContain(seletor);
      if (fixa) expect(regra(tudo, fixa), seletor).toMatch(/position: fixed/);
    }
    for (const superficie of Object.keys(SEM_O_AVISO)) expect(arquivos.some((f) => f.startsWith(superficie)), superficie).toBe(true);
  });

  it.each([
    ["altura inteira", ".tela-nova { height: 100vh; }"],
    ["altura mínima, na unidade do celular", ".tela-nova { min-height: 100dvh; }"],
    ["quase inteira", ".tela-nova { height: 92vh }"],
    ["descontando um cabeçalho", ".lista { overflow: auto; max-height: calc(100vh - 280px); }"],
    ["dentro de uma regra de largura", "@media (max-width: 900px) { .casca .tela-nova { color: red; height: 100svh; } }"],
    ["guardada numa variável", ".tela-nova { --altura: 100dvh; }"],
    ["a de uma tela que hoje desconta, com outra medida", ".mesas-admin__mapa { max-height: calc(100vh - 20px); }"],
  ])("tela nova não escapa: %s", (_nome, texto) => {
    expect(queCortam(texto)).toHaveLength(1);
  });

  it("e não acusa o que não corta: janela com margem, largura e fração pequena", () => {
    expect(queCortam(".janela { max-height: 90vh; width: 100vw; } .lista { max-height: 32vh; } .qr { width: max(200px, 31vh); } .tela { height: 100%; }")).toEqual([]);
  });
});
