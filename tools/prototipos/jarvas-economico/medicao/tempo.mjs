import { reconhecerPergunta } from "../reconhecerPergunta.js";
import { PRODUTOS } from "./conjuntoDeAjuste.js";
import { PROVA } from "./conjuntoDeProva.js";
const agora = new Date(2026, 11, 20, 15, 0);
const palavras = ["especial", "duplo", "grande", "media", "mini", "light", "zero", "integral", "caseiro", "picante", "gourmet", "kids", "tradicional", "vegano", "fit"];
for (const n of [30, 300, 1000]) {
  const lista = [...PRODUTOS];
  for (let k = lista.length; k < n; k++) lista.push({ id: 1000 + k, name: `${PRODUTOS[k % 30].name} ${palavras[k % 15]} ${Math.floor(k / 30)}` });
  const t0 = performance.now();
  for (const [f] of PROVA) reconhecerPergunta(f, { produtos: lista, agora });
  const ms = (performance.now() - t0) / PROVA.length;
  console.log(`${n} produtos: ${ms.toFixed(2)} ms por pergunta (média de ${PROVA.length})`);
}
