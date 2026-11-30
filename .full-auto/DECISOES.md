# Decisões tomadas no lugar do Matheus

| Data | Decisão | Por quê |
|---|---|---|
| 2026-11-30 | Ordem: impressão no Kora Printer e APK em paralelo com o site; site por último na integração | O site tem a decisão de gateway, que é do dono; o resto não depende dela |
| 2026-11-30 | O Kora Printer monta o papel com as MESMAS regras de impressão do sistema, empacotadas no build (esbuild) | Reescrever 5 mil linhas de layout duplicaria e divergiria; empacotar mantém um código só |
| 2026-11-30 | A configuração atual (no banco) é entregue ao Kora Printer na primeira vez que o sistema o encontra | Ninguém precisa refazer pontos e layout ao migrar |
| 2026-11-30 | Sem Kora Printer, o cupom continua saindo pelo navegador | O sistema não pode parar de imprimir para quem ainda não instalou |
| 2026-11-30 | APK: descoberta por anúncio UDP na rede; pareamento uma vez por código de 6 dígitos; o anúncio nunca leva o token | Cliente no mesmo Wi-Fi não pode pegar o acesso só por escutar a rede |
| 2026-11-30 | APK nativo simples (Java + WebView), sem Capacitor | Menos peças; a descoberta UDP é nativa de qualquer jeito |
| 2026-11-30 | /ciclo aplicado por frente (especificar, construir, revisar contra o critério, corrigir), não por microtarefa | Custo: CLAUDE.md pede economia de turnos e subagentes |
