// Mede o reconhecedor num conjunto: node medir.mjs ajuste|prova [--detalhe]
import { reconhecerPergunta } from "../reconhecerPergunta.js";
import { AJUSTE, PRODUTOS } from "./conjuntoDeAjuste.js";
import { PROVA } from "./conjuntoDeProva.js";
import { ARMADILHAS } from "./conjuntoDeArmadilhas.js";

const qual = process.argv[2] ?? "ajuste";
const detalhe = process.argv.includes("--detalhe");
const conjunto = qual === "prova" ? PROVA : qual === "armadilhas" ? ARMADILHAS : AJUSTE;
const agora = new Date(2026, 11, 20, 15, 0); // domingo 20/12/2026, 15h

const periodoOk = (esperado, obtido) => esperado === "*" || (esperado === null ? !obtido : obtido?.tipo === esperado);
const produtoOk = (esperado, obtido) => {
  if (esperado === "*") return true;
  if (esperado === null) return !obtido;
  if (Array.isArray(esperado)) return false; // ambíguo nunca pode virar resposta direta
  return obtido?.id === esperado;
};

const contagem = {};
const somar = (k) => { contagem[k] = (contagem[k] ?? 0) + 1; };
const linhas = [];
const t0 = performance.now();
for (const [frase, intencoes, periodo, produto] of conjunto) {
  const aceitas = Array.isArray(intencoes) ? intencoes : [intencoes];
  const catalogo = aceitas.filter((i) => i !== "ia" && i !== "fora");
  const r = reconhecerPergunta(frase, { produtos: PRODUTOS, agora });
  let resultado;
  if (r.faixa === "responder") {
    const ok = aceitas.includes(r.resposta.intencao) && periodoOk(periodo, r.resposta.periodo) && produtoOk(produto, r.resposta.produto);
    resultado = ok ? "direta_certa" : "direta_ERRADA";
  } else if (r.faixa === "sugerir") {
    const util = r.sugestoes.some((s) => catalogo.includes(s.intencao) && (
      produto === null || produto === "*" || s.produto?.id === produto || (Array.isArray(produto) && produto.includes(s.produto?.id))
    ));
    resultado = util ? "sugestao_util" : catalogo.length ? "sugestao_sem_a_certa" : "sugestao_quando_era_ia";
  } else if (r.faixa === "recusar") {
    resultado = aceitas.includes("fora") ? "recusa_certa" : "recusa_ERRADA";
  } else {
    resultado = aceitas.includes("ia") ? "ia_certa" : aceitas.includes("fora") ? "ia_outro_assunto" : "ia_perdida";
  }
  somar(resultado);
  linhas.push({ resultado, frase, aceitas, r });
}
const ms = performance.now() - t0;

const total = conjunto.length;
const pct = (n) => `${(((n ?? 0) / total) * 100).toFixed(1)}%`;
console.log(`Conjunto: ${qual}, ${total} frases, ${ms.toFixed(0)} ms no total (${(ms / total).toFixed(2)} ms por frase)`);
for (const k of ["direta_certa", "direta_ERRADA", "sugestao_util", "sugestao_sem_a_certa", "sugestao_quando_era_ia", "recusa_certa", "recusa_ERRADA", "ia_certa", "ia_perdida", "ia_outro_assunto"]) {
  console.log(`  ${k.padEnd(24)} ${String(contagem[k] ?? 0).padStart(4)}  ${pct(contagem[k])}`);
}
const semIA = (contagem.direta_certa ?? 0) + (contagem.direta_ERRADA ?? 0) + (contagem.sugestao_util ?? 0) + (contagem.recusa_certa ?? 0) + (contagem.recusa_ERRADA ?? 0);
const paraIA = total - semIA;
console.log(`  resolvidas sem IA (direta, sugestão certa, recusa): ${semIA} (${pct(semIA)})`);
console.log(`  iriam para a IA (oferecer IA ou sugestão sem a certa): ${paraIA} (${pct(paraIA)})`);
const doCatalogo = conjunto.filter(([, i]) => (Array.isArray(i) ? i : [i]).some((x) => x !== "ia" && x !== "fora")).length;
console.log(`  frases que o catálogo cobre: ${doCatalogo}`);

if (detalhe) {
  for (const l of linhas) {
    if (l.resultado === "direta_certa" && !process.argv.includes("--tudo")) continue;
    const r = l.r;
    const o = r.faixa === "responder" ? `${r.resposta.intencao} ${r.resposta.periodo?.tipo ?? "-"} ${r.resposta.produto?.nome ?? ""} (${r.resposta.nota})`
      : r.faixa === "sugerir" ? r.sugestoes.map((s) => `${s.intencao}${s.produto ? `[${s.produto.nome}]` : ""} ${s.nota}`).join(" | ")
      : "";
    const c = [...r.leitura.conceitos.keys()].join(",");
    console.log(`${l.resultado.padEnd(22)} ${JSON.stringify(l.frase)} esperado=${l.aceitas.join("/")} => ${r.faixa} ${o}  {${c}} desc=[${r.leitura.desconhecidas}] per=${r.leitura.periodos.map((p) => p.tipo)}`);
  }
}
