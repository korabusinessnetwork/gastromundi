import { normalizarPergunta } from "../textoDaPergunta.js";
import { extrairPeriodos } from "../periodoDaPergunta.js";
const agora = new Date(2026, 11, 20, 15, 0);
for (const f of process.argv.slice(2)) { const n = normalizarPergunta(f); console.log(JSON.stringify(f), "=>", JSON.stringify(n), JSON.stringify(extrairPeriodos(n, agora))); }
