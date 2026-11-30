// Auditoria de layout por medição (pedido do dono em 29/11: "simulação de
// todas as pages, em diversas resoluções"). Roda dentro da página, depois do
// passo da tela, e devolve problemas que dá para detectar por regra. Não
// substitui olhar a foto: aponta onde olhar.
//
// O que procura:
//   1. a página inteira rolando para o lado;
//   2. elemento saindo da tela sem uma área de rolagem que o contenha;
//   3. dois controles (botão, link, campo) sobrepostos, um escondendo o outro;
//   4. texto cortado no meio sem reticências (cortado de verdade, não por design).

/* global document, window, getComputedStyle */
export function medirLayout() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const problemas = [];

  const descrever = (el) => {
    const classe = (typeof el.className === "string" ? el.className : "").trim().split(/\s+/).filter(Boolean)[0];
    const texto = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.tagName.toLowerCase()}${classe ? "." + classe : ""}${texto ? ` "${texto}"` : ""}`;
  };
  const visivel = (el) => {
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || st.display === "none" || Number(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    // Dentro de um recorte de largura zero (menu lateral recolhido): some.
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if ((ox === "hidden" || ox === "clip") && p.getBoundingClientRect().width <= 1) return false;
    }
    return true;
  };
  // Algum ancestral recorta ou rola no eixo x? Então sair da tela é rolagem, não defeito.
  const contidoNoX = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") return true;
    }
    return false;
  };

  // Fixo na tela (barra de baixo do celular, cabeçalho grudado): cobre o que
  // rola por trás dele, e isso é normal. Defeito é cobrir o fim do conteúdo.
  const fixo = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") return true;
    }
    return false;
  };

  // Janela aberta por cima da tela (modal, gaveta): uma camada posicionada que
  // ocupa boa parte da tela. Cobrir o fundo é o trabalho dela.
  const areaTela = vw * vh;
  const camadaModal = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "absolute") {
        const r = p.getBoundingClientRect();
        if (r.width * r.height >= areaTela * 0.5 || (pos === "fixed" && ehGaveta(p))) return p;
      }
    }
    return null;
  };
  const coberturaDeJanela = (dono, escondido) => {
    const camada = camadaModal(dono);
    return camada != null && !camada.contains(escondido);
  };

  // Parte visível de um elemento: o retângulo dele recortado por toda área
  // que rola ou esconde o transbordo. O que a rolagem tirou de vista não está
  // "coberto", está fora da lista.
  const pontoVisivel = (el, x, y) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.overflowX === "visible" && st.overflowY === "visible") continue;
      const r = p.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
    }
    return true;
  };
  // Gaveta lateral (o painel do assistente): fixa e de altura inteira.
  const ehGaveta = (p) => {
    const r = p.getBoundingClientRect();
    return r.height >= vh * 0.9 && r.width >= 240;
  };

  // 1. página rolando para o lado
  const larguraDoc = document.documentElement.scrollWidth;
  if (larguraDoc > vw + 1) {
    // Quem empurra: os mais externos que passam da borda direita.
    // Sem ancestral que recorte: esses alargam a página, mesmo invisíveis
    // (painel escondido além da borda ainda conta na largura).
    const culpados = [...document.body.querySelectorAll("*")]
      .filter((el) => el.getBoundingClientRect().right > vw + 1 && el.getBoundingClientRect().width > 0 && !contidoNoX(el))
      .filter((el, _i, lista) => !lista.some((o) => o !== el && o.contains(el) && o.getBoundingClientRect().right > vw + 1))
      .slice(0, 3).map(descrever).join("; ");
    problemas.push({ tipo: "rolagem-lateral", detalhe: `a página tem ${larguraDoc}px numa tela de ${vw}px: ${culpados}` });
  }

  const todos = [...document.body.querySelectorAll("*")].filter((el) => el.closest("svg") == null || el.tagName === "svg");

  // 2. elemento saindo da tela
  const fora = [];
  for (const el of todos) {
    if (!visivel(el)) continue;
    const r = el.getBoundingClientRect();
    const passa = r.right - vw;
    if ((passa > 2 || r.left < -2) && !contidoNoX(el)) fora.push({ el, passa: Math.round(Math.max(passa, -r.left)) });
  }
  // só o mais externo de cada galho
  for (const f of fora) {
    if (fora.some((o) => o !== f && o.el.contains(f.el))) continue;
    problemas.push({ tipo: "fora-da-tela", detalhe: `${descrever(f.el)} passa ${f.passa}px da borda` });
  }

  // 3. controles sobrepostos
  // Fora da regra, de propósito: o puxador de recolher o menu fica na borda da
  // barra lateral, e o botão flutuante do assistente fica por cima de tudo no
  // canto (o conteúdo é que precisa poder rolar acima dele).
  const DE_PROPOSITO = ".desktop-layout__recolher, .jarvas-bell";
  // Menu suspenso aberto cobre o que está embaixo por definição (o de
  // categorias do PDV e do Estoque).
  const MENU_SUSPENSO = ".categorias-menu__painel";
  const controles = todos.filter((el) => el.matches("button, a[href], input:not([type=hidden]), select, textarea, [role=button]") && !el.matches(DE_PROPOSITO) && !el.closest(MENU_SUSPENSO) && visivel(el));
  const rects = controles.map((el) => ({ el, r: el.getBoundingClientRect() }));
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // Um inteiro dentro do outro é desenho, não acidente: o olho de mostrar
      // a senha dentro do campo, a lupa ou o "x" de limpar dentro da busca.
      const dentro = (x, y) => x.left >= y.left - 1 && x.right <= y.right + 1 && x.top >= y.top - 1 && x.bottom <= y.bottom + 1;
      if (dentro(a.r, b.r) || dentro(b.r, a.r)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w <= 4 || h <= 4) continue;
      // fora da tela visível não conta (lista longa rolada)
      const cx = Math.max(a.r.left, b.r.left) + w / 2;
      const cy = Math.max(a.r.top, b.r.top) + h / 2;
      if (cx < 0 || cy < 0 || cx > vw || cy > vh) continue;
      // o de cima esconde o de baixo?
      const topo = document.elementFromPoint(cx, cy);
      const dono = topo && (a.el.contains(topo) ? a.el : b.el.contains(topo) ? b.el : null);
      if (!dono) continue; // nenhum dos dois está por cima: um modal cobre os dois, por exemplo
      const escondido = dono === a.el ? b.el : a.el;
      if (!pontoVisivel(escondido, cx, cy)) continue;
      if (fixo(dono) && !fixo(escondido)) continue; // conferido no fim da rolagem, abaixo
      if (coberturaDeJanela(dono, escondido)) continue;
      problemas.push({ tipo: "sobreposicao", detalhe: `${descrever(dono)} cobre ${descrever(escondido)} (${Math.round(w)}x${Math.round(h)}px)` });
    }
  }

  // 3b. o fim do conteúdo escondido atrás de algo fixo: rola tudo até o fim e
  // vê se um controle fixo ainda cobre um controle que não é fixo.
  const rolaveis = [document.scrollingElement, ...todos.filter((el) => {
    const oy = getComputedStyle(el).overflowY;
    return (oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 2;
  })];
  for (const r of rolaveis) if (r) r.scrollTop = r.scrollHeight;
  // Só o fixo de verdade (barra de baixo do celular): cabeçalho grudado no topo
  // cobre o que já rolou para cima, e isso é a rolagem funcionando.
  const fixoDeVerdade = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return true;
    return false;
  };
  const fixos = controles.filter(fixoDeVerdade);
  const soltos = controles.filter((el) => !fixo(el));
  const vistos = new Set();
  for (const f of fixos) {
    const rf = f.getBoundingClientRect();
    for (const c of soltos) {
      const rc = c.getBoundingClientRect();
      const w = Math.min(rf.right, rc.right) - Math.max(rf.left, rc.left);
      const h = Math.min(rf.bottom, rc.bottom) - Math.max(rf.top, rc.top);
      if (w <= 4 || h <= 4) continue;
      const cx = Math.max(rf.left, rc.left) + w / 2, cy = Math.max(rf.top, rc.top) + h / 2;
      if (cx < 0 || cy < 0 || cx > vw || cy > vh) continue;
      const topo = document.elementFromPoint(cx, cy);
      if (!topo || !f.contains(topo)) continue;
      if (coberturaDeJanela(f, c)) continue;
      if (!pontoVisivel(c, cx, cy)) continue;
      const chave = descrever(c);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      problemas.push({ tipo: "coberto-no-fim", detalhe: `${descrever(f)} cobre ${chave} mesmo com tudo rolado até o fim` });
    }
  }

  // 5. controle cortado por um contêiner que esconde o que transborda (o
  // "Cancelar Comanda" cortado pela metade no cabeçalho de 768 px). Só no eixo
  // x: contêiner que rola na vertical corta de propósito.
  for (const el of controles) {
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll") break; // dá para rolar até ele
      if (ox !== "hidden" && ox !== "clip") continue;
      const rp = p.getBoundingClientRect();
      const atravessa = (r.right > rp.right + 2 && r.left < rp.right - 2) || (r.left < rp.left - 2 && r.right > rp.left + 2);
      if (atravessa) {
        problemas.push({ tipo: "controle-cortado", detalhe: `${descrever(el)} cortado por ${descrever(p).slice(0, 60)}` });
      }
      break;
    }
  }

  // 4. texto cortado sem reticências
  for (const el of todos) {
    if (!visivel(el)) continue;
    const rt = el.getBoundingClientRect();
    if (rt.width <= 2 || rt.height <= 2) continue; // texto só para leitor de tela
    const temTexto = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!temTexto) continue;
    const st = getComputedStyle(el);
    const cortaX = (st.overflowX === "hidden" || st.overflowX === "clip") && el.scrollWidth > el.clientWidth + 2 && st.textOverflow !== "ellipsis";
    const cortaY = (st.overflowY === "hidden" || st.overflowY === "clip") && el.scrollHeight > el.clientHeight + 4 && !st.webkitLineClamp?.match(/\d/);
    if (cortaX || cortaY) problemas.push({ tipo: "texto-cortado", detalhe: `${descrever(el)} (${cortaX ? "largura" : "altura"})` });
  }

  return problemas;
}
