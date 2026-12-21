# Protótipo do reconhecimento de perguntas do Jarvas, sem IA

Feito no estudo do Jarvas econômico (2026-12-20, `specs/jarvas-economico.md`), numa worktree descartável.
Não é código do app: não é importado por nada, não passa pelo lint nem pela suíte. Serve de ponto de
partida para a rodada 217, que reescreve o reconhecedor em `src/features/jarvas/regras/` com testes de
verdade. `critica/` tem os roteiros com que o crítico adversarial mediu o protótipo com frases novas.

`medicao/` tem os conjuntos de frases (ajuste, prova e armadilhas) e o roteiro de medição:
`cd tools/prototipos/jarvas-economico/medicao && node medir.mjs prova`. Os roteiros de `critica/` que
montam o pedido do Jarvas leem `supabase/functions/_shared/` da branch em que estiverem (no estudo, era a
branch da rodada 216).
