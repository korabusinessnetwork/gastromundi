// Janela do Kora Printer. Recebe o estado do processo principal e desenha.
// Todo texto que vem de fora entra por textContent, nunca como HTML.
const api = window.koraPrinter;
const $ = (id) => document.getElementById(id);

let impressoraEscolhida = null;

function tempoLigado(desde) {
  const min = Math.max(0, Math.floor((Date.now() - desde) / 60000));
  if (min < 1) return "acabou de ligar";
  if (min < 60) return `ligado há ${min} min`;
  const h = Math.floor(min / 60);
  return `ligado há ${h} h ${min % 60} min`;
}

function hora(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function mensagem(el, texto, tipo) {
  el.textContent = texto ?? "";
  el.className = `kp-msg${tipo ? ` kp-msg--${tipo}` : ""}`;
}

// Aviso de versão nova: o botão instala sozinho; enquanto baixa, mostra o
// andamento; ao instalar, o programa fecha e abre de novo já atualizado.
function desenharAtualizacao(versaoNova, atualizacao) {
  $("versao-nova").hidden = !versaoNova;
  if (!versaoNova) return;
  const fase = atualizacao?.fase;
  const botao = $("versao-nova-baixar");
  const barra = $("versao-nova-barra");
  botao.hidden = fase === "baixando" || fase === "instalando";
  barra.hidden = fase !== "baixando";
  if (fase === "baixando") {
    const pct = atualizacao.progresso;
    $("versao-nova-texto").textContent = pct == null ? "Baixando a versão nova…" : `Baixando a versão nova… ${pct}%`;
    barra.style.setProperty("--progresso", `${pct ?? 30}%`);
  } else if (fase === "instalando") {
    $("versao-nova-texto").textContent = "Instalando. O Kora Printer fecha e abre de novo sozinho em instantes.";
  } else if (fase === "erro") {
    $("versao-nova-texto").textContent = atualizacao.erro;
    botao.textContent = "Tentar de novo";
  } else {
    $("versao-nova-texto").textContent = `Versão nova disponível (${versaoNova.versao})`;
    botao.textContent = "Atualizar agora";
  }
}

function desenhar(e) {

  const r = e.resumo;
  $("selo").className = `kp-selo kp-selo--${r.tipo}`;
  $("selo-titulo").textContent = r.titulo;
  $("selo-detalhe").textContent = r.tipo === "ok" && e.estabelecimento?.vinculado
    ? `${e.estabelecimento.nome}, ${tempoLigado(e.ligadoDesde)}`
    : r.detalhe;

  desenharAtualizacao(e.versaoNova, e.atualizacao);

  $("problema").hidden = !r.passos;
  if (r.passos) {
    const ol = $("problema-passos");
    ol.replaceChildren(...r.passos.map((p) => { const li = document.createElement("li"); li.textContent = p; return li; }));
  }

  const estab = e.estabelecimento;
  $("estab-nome").textContent = estab?.vinculado ? estab.nome : "Ainda não ligado";
  $("estab-sub").textContent = estab?.vinculado
    ? "Ligado sozinho quando o caixa entrou no sistema neste computador."
    : "Abra o sistema KORA neste computador e entre com o seu login.";

  desenharImpressoras(e.impressoras ?? []);
  desenharAreas(e.areas);

  const palm = e.pedidosCelular ?? {};
  $("palm-nome").textContent = palm.pendentes > 0
    ? `${palm.pendentes} ${palm.pendentes === 1 ? "pedido esperando" : "pedidos esperando"} o caixa`
    : "Pronto para receber";
  $("palm-sub").textContent = "O app Kora Garçom acha este computador sozinho no Wi-Fi e continua tirando pedido quando a internet cai.";

  desenharAparelhos(e.aparelhos ?? []);
  desenharPedidoDeVinculo(e.vinculoPendente ?? null);
  desenharUltimas(e.ultimas ?? []);

  $("abrir-windows").checked = Boolean(e.abrirComWindows);
  $("versao").textContent = `Versão ${e.versao}`;
}

function dia(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// P-02: cada celular ligado aparece com o botão de desligar só ele.
function desenharAparelhos(lista) {
  const caixa = $("aparelhos");
  const assinatura = lista.map((a) => a.id).join("|");
  if (caixa.dataset.ids === assinatura) return;
  caixa.dataset.ids = assinatura;
  caixa.hidden = lista.length === 0;
  caixa.replaceChildren(...lista.map((a) => {
    const item = document.createElement("div");
    item.className = "kp-item";
    const n = document.createElement("span"); n.className = "kp-item__rotulo"; n.textContent = a.nome; n.title = a.nome;
    const d = document.createElement("span"); d.className = "kp-item__sit"; d.textContent = `desde ${dia(a.criadoEm)}`;
    const b = document.createElement("button");
    b.type = "button"; b.className = "kp-btn kp-btn--mini"; b.textContent = "Desligar";
    b.addEventListener("click", async () => {
      if (!confirm(`Desligar o celular "${a.nome}"? Ele para de mandar pedidos e só volta com um código novo.`)) return;
      b.disabled = true;
      const r = await api.desligarAparelho(a.id);
      b.disabled = false;
      mensagem($("aparelhos-msg"), r?.ok ? `O celular "${a.nome}" foi desligado.` : r?.erro ?? "Não deu para desligar agora.", r?.ok ? "ok" : "erro");
    });
    item.append(n, d, b);
    return item;
  }));
}

// P-19: um site pediu para imprimir aqui e espera o dono liberar.
function desenharPedidoDeVinculo(pedido) {
  $("vinculo-pedido").hidden = !pedido;
  if (!pedido) return;
  $("vinculo-origem").textContent = pedido.origem;
  $("vinculo-nome").textContent = pedido.nome || "um estabelecimento";
}

async function responderVinculo(aceitar) {
  $("vinculo-liberar").disabled = true;
  $("vinculo-recusar").disabled = true;
  const r = await api.confirmarVinculo(aceitar);
  $("vinculo-liberar").disabled = false;
  $("vinculo-recusar").disabled = false;
  if (!r?.ok) mensagem($("vinculo-msg"), r?.erro ?? "Não deu para responder agora.", "erro");
}

function desenharAreas(areas) {
  const lista = $("areas-lista");
  if (!areas || areas.length === 0) {
    $("areas-nome").textContent = "Impressoras ainda não escolhidas";
    $("configurar").textContent = "Escolher impressoras e áreas";
    lista.replaceChildren();
    return;
  }
  $("areas-nome").textContent = areas.length === 1 ? "1 área de impressão" : `${areas.length} áreas de impressão`;
  $("configurar").textContent = "Mudar impressoras e áreas";
  lista.replaceChildren(...areas.map((a) => {
    const item = document.createElement("div");
    item.className = "kp-lista-areas__item";
    const nome = document.createElement("b");
    nome.textContent = a.padrao ? `${a.nome} (principal)` : a.nome;
    const imp = document.createElement("span");
    imp.textContent = a.impressora ?? "sem impressora";
    item.append(nome, imp);
    return item;
  }));
}

function desenharImpressoras(lista) {
  const sel = $("impressora");
  const nomes = lista.map((i) => i.nome).join("|");
  if (sel.dataset.nomes === nomes) return;
  sel.dataset.nomes = nomes;
  if (lista.length === 0) {
    const op = document.createElement("option");
    op.textContent = "Nenhuma impressora encontrada no Windows";
    op.value = "";
    sel.replaceChildren(op);
    sel.disabled = true;
    $("teste").disabled = true;
    return;
  }
  sel.disabled = false;
  $("teste").disabled = false;
  const padrao = lista.find((i) => i.padrao)?.nome ?? lista[0].nome;
  sel.replaceChildren(...lista.map((i) => {
    const op = document.createElement("option");
    op.value = i.nome;
    op.textContent = i.padrao ? `${i.nome} (padrão do Windows)` : i.nome;
    return op;
  }));
  sel.value = lista.some((i) => i.nome === impressoraEscolhida) ? impressoraEscolhida : padrao;
}

function desenharUltimas(lista) {
  const caixa = $("ultimas");
  if (lista.length === 0) {
    const vazio = document.createElement("div");
    vazio.className = "kp-vazio";
    vazio.textContent = "Nada impresso ainda hoje.";
    caixa.replaceChildren(vazio);
    return;
  }
  caixa.replaceChildren(...lista.map((t) => {
    const item = document.createElement("div");
    item.className = "kp-item";
    const h = document.createElement("span"); h.className = "kp-item__hora"; h.textContent = hora(t.criadoEm);
    const o = document.createElement("span"); o.className = "kp-item__rotulo"; o.textContent = t.rotulo; o.title = t.rotulo;
    const s = document.createElement("span"); s.className = `kp-item__sit kp-item__sit--${t.situacao.tipo}`;
    s.textContent = t.situacao.tipo === "ok" ? `✓ ${t.situacao.texto}` : t.situacao.texto;
    item.append(h, o, s);
    if (t.situacao.tipo !== "andamento") {
      const b = document.createElement("button");
      b.type = "button"; b.className = "kp-btn kp-btn--mini"; b.textContent = "Reimprimir";
      b.addEventListener("click", async () => {
        b.disabled = true;
        const r = await api.reimprimir(t.id);
        b.textContent = r.ok ? "Enviado" : "Tentar de novo";
        b.disabled = false;
      });
      item.append(b);
    }
    return item;
  }));
}

async function imprimirTeste() {
  const nome = $("impressora").value;
  const msg = $("teste-msg");
  if (!nome) return mensagem(msg, "Nenhuma impressora encontrada no Windows.", "erro");
  $("teste").disabled = true;
  mensagem(msg, "Mandando o teste para a impressora...");
  const r = await api.imprimirTeste(nome);
  $("teste").disabled = false;
  mensagem(msg, r.ok ? `Teste enviado para ${nome}. Confira se o papel saiu.` : r.erro, r.ok ? "ok" : "erro");
}

$("impressora").addEventListener("change", (e) => { impressoraEscolhida = e.target.value; });
$("teste").addEventListener("click", imprimirTeste);
$("tentar").addEventListener("click", async () => {
  $("tentar").disabled = true;
  const r = await api.tentarDeNovo();
  $("tentar").disabled = false;
  mensagem($("tentar-msg"), r.reenviadas > 0 ? `${r.reenviadas} ${r.reenviadas === 1 ? "impressão voltou" : "impressões voltaram"} para a fila.` : "A fila tenta de novo sozinha a cada poucos segundos.", "ok");
});
$("versao-nova-baixar").addEventListener("click", async () => {
  const r = await api.baixarVersao();
  if (r && !r.ok) $("versao-nova-texto").textContent = r.erro;
});

$("procurar-versao").addEventListener("click", async () => {
  const botao = $("procurar-versao");
  botao.disabled = true;
  mensagem($("procurar-msg"), "Procurando…");
  const r = await api.procurarVersao();
  botao.disabled = false;
  if (!r?.ok) mensagem($("procurar-msg"), r?.erro ?? "Não deu para procurar agora.", "erro");
  else if (r.versaoNova) mensagem($("procurar-msg"), `Versão ${r.versaoNova.versao} disponível, veja o aviso no topo.`, "ok");
  else mensagem($("procurar-msg"), "Você já está na versão mais nova.", "ok");
});

// Código para ligar o celular do garçom: 6 dígitos, vale 5 minutos.
let relogioPareamento = null;
$("parear").addEventListener("click", async () => {
  const r = await api.codigoPareamento();
  if (!r?.ok) { mensagem($("palm-sub"), r?.erro ?? "O Kora Printer ainda está ligando. Tente de novo em alguns segundos.", "erro"); return; }
  $("pareamento").hidden = false;
  $("pareamento-codigo").textContent = `${r.codigo.slice(0, 3)} ${r.codigo.slice(3)}`;
  $("pareamento-nome").textContent = r.nome || "este estabelecimento";
  $("parear").textContent = "Gerar outro código";
  clearInterval(relogioPareamento);
  const fim = new Date(r.expiraEm).getTime();
  const tique = () => {
    const s = Math.max(0, Math.round((fim - Date.now()) / 1000));
    if (s === 0) {
      $("pareamento-codigo").textContent = "";
      $("pareamento-tempo").textContent = "O código venceu. Toque em Gerar outro código.";
      clearInterval(relogioPareamento);
      return;
    }
    $("pareamento-tempo").textContent = `Vale por mais ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}. Serve para um celular.`;
  };
  tique();
  relogioPareamento = setInterval(tique, 1000);
});
// P-08 da revisão: liberar o firewall do Windows para o celular do garçom.
$("liberar-firewall").addEventListener("click", async () => {
  const botao = $("liberar-firewall");
  botao.disabled = true;
  mensagem($("liberar-firewall-msg"), "Liberando…");
  const r = await api.liberarFirewall();
  botao.disabled = false;
  if (r?.ok) mensagem($("liberar-firewall-msg"), "Pronto. O celular do garçom já consegue achar o Kora Printer.", "ok");
  else mensagem($("liberar-firewall-msg"), r?.erro ?? "O Windows não deixou liberar. Tente de novo e clique em Sim quando ele perguntar.", "erro");
});

// P-02 da revisão: trocar a chave desliga todos os celulares de uma vez.
$("trocar-chave").addEventListener("click", async () => {
  if (!confirm("Desligar todos os celulares dos garçons? Cada um vai precisar de um código novo para voltar a mandar pedidos.")) return;
  const botao = $("trocar-chave");
  botao.disabled = true;
  const r = await api.trocarChave();
  botao.disabled = false;
  if (r?.ok) mensagem($("trocar-chave-msg"), "Pronto. Todos os celulares foram desligados. Use Ligar celular do garçom para religar cada um.", "ok");
  else mensagem($("trocar-chave-msg"), r?.erro ?? "Não deu para desligar agora.", "erro");
});
$("vinculo-liberar").addEventListener("click", () => responderVinculo(true));
$("vinculo-recusar").addEventListener("click", () => responderVinculo(false));
$("abrir-windows").addEventListener("change", async (e) => { e.target.checked = await api.abrirComWindows(e.target.checked); });

api.aoMudarEstado(desenhar);
api.aoPedirTeste(() => { $("teste").focus(); imprimirTeste(); });
api.estadoAgora().then((e) => { if (e) desenhar(e); });
