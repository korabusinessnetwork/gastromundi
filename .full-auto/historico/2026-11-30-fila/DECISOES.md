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
| 2026-11-30 | O layout do papel também foi para o Kora Printer: o sistema manda o documento (cupom, pré-nota, comprovante) e o Kora Printer monta com o layout dele | O dono pediu "dito isso o layout também"; assim o layout vale para todos os papéis |
| 2026-11-30 | Configurações, Impressão: as abas de impressora, layout e áreas viraram um quadro com a situação do Kora Printer; sem ele, o papel sai pelo navegador | O dono pediu que a impressora deixe de ser configurada pelo navegador |
| 2026-11-30 | O id do documento é a própria chave da ação, e o Kora Printer calcula os mesmos ids do caminho antigo | Um papel nunca sai duas vezes se a tentativa mudar de caminho |

## T06
- O editor roda como módulo na própria janela (file://, testado no Electron 33) e importa printer/lib/rascunhoImpressao.js, que é puro e testado. A ordem dos blocos do layout fica fixa nesta rodada (só ligar, desligar e escrever os textos); arrastar para reordenar fica para depois.
- O teste do despacho passou a simular a Ponte: um Kora Printer ligado na máquina de quem roda o teste mudava o caminho da impressão.
- Site com migration não aplicada: minha trilha (sem migration) vai para a main; o site fica na branch até o dono autorizar a migration 20261224 e a publicação da função.
