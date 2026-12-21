import { reconhecerPergunta } from "../reconhecerPergunta.js";
import { AJUSTE, PRODUTOS } from "./conjuntoDeAjuste.js";
import { PROVA } from "./conjuntoDeProva.js";
import { ARMADILHAS } from "./conjuntoDeArmadilhas.js";
const agora = new Date(2026, 11, 20, 15, 0);
const todos = [...AJUSTE, ...PROVA, ...ARMADILHAS];
const periodoOk = (e, o) => e === "*" || (e === null ? !o : o?.tipo === e);
const produtoOk = (e, o) => e === "*" || (e === null ? !o : Array.isArray(e) ? false : o?.id === e);
console.log(`frases: ${todos.length}`);
console.log("limiar folga | diretas certas | diretas ERRADAS");
for (const folga of [0, 0.1, 0.2]) for (const limiar of [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0]) {
  let certa = 0, errada = 0; const erros = [];
  for (const [frase, i, per, prod] of todos) {
    const aceitas = Array.isArray(i) ? i : [i];
    const r = reconhecerPergunta(frase, { produtos: PRODUTOS, agora, limiarResponder: limiar, folgaResponder: folga });
    if (r.faixa !== "responder") continue;
    const ok = aceitas.includes(r.resposta.intencao) && periodoOk(per, r.resposta.periodo) && produtoOk(prod, r.resposta.produto);
    if (ok) certa++; else { errada++; erros.push(frase); }
  }
  console.log(`${limiar.toFixed(2)}  ${folga.toFixed(1)}   | ${String(certa).padStart(4)} | ${String(errada).padStart(4)}  ${erros.slice(0, 4).map((e) => JSON.stringify(e)).join(" ")}`);
}
