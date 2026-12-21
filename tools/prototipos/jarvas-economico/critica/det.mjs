import { reconhecerPergunta } from "../reconhecerPergunta.js";
import { PRODUTOS } from "../medicao/conjuntoDeAjuste.js";
const agora = new Date(2026, 11, 20, 15, 0);
for (const f of process.argv.slice(2)) {
  const r = reconhecerPergunta(f, { produtos: PRODUTOS, agora });
  const l = r.leitura;
  console.log(JSON.stringify(f), r.faixa, r.resposta?.intencao ?? "", JSON.stringify({texto:l.texto, conceitos:[...l.conceitos.entries()], desc:l.desconhecidas, corr:l.correcoes, per:l.periodos?.map(p=>p.tipo)}));
}
