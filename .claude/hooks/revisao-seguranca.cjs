#!/usr/bin/env node
// Gatilho da revisão de segurança (pedido do dono, 2026-12-07): toda vez que a
// mensagem pedir revisão, auditoria ou varredura de segurança, o Claude recebe a
// instrução de usar a skill security-audit (.claude/skills/security-audit, da
// Cloudflare, licença MIT) junto com o security-review de sempre.
const PEDIDO = /(revis[aã]o|revisar|auditoria|auditar|varredura|an[aá]lise|pentest|pen test)[^.\n]{0,40}seguran[cç]a|seguran[cç]a[^.\n]{0,20}(revis|audit)|security[- ](review|audit)|\/security-review/i;

let entrada = "";
process.stdin.on("data", (c) => (entrada += c));
process.stdin.on("end", () => {
  let prompt = "";
  try { prompt = JSON.parse(entrada).prompt || ""; } catch { /* sem entrada, sem gatilho */ }
  if (!PEDIDO.test(prompt)) return;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "UserPromptSubmit",
      additionalContext:
        "Revisão de segurança pedida: use a skill security-audit (.claude/skills/security-audit/SKILL.md) como método. " +
        "Pedido pontual (um PR, um arquivo, uma pergunta) roda no modo guia dela; revisão completa do sistema roda o fluxo de seis fases, " +
        "com a saída em docs/09_BACKLOG/ e não em ~/. As regras do projeto valem por cima: no banco de produção só leitura, " +
        "nada de teste contra produção, sem travessão nem emoji no relatório. A skill security-review continua obrigatória antes do merge.",
    },
  }));
});
