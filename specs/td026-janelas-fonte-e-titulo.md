# TD026, janelas abertas por cima da tela com a fonte e a cor do título do tema

## 1. Escopo
Conferir as quatro janelas do TD026 num tema claro e corrigir o que ainda estiver errado: fonte
serifada e título que some.

## 2. Fora de escopo
- Outros `#fff` do pagamento: são texto sobre botão colorido, e ficam legíveis em qualquer tema.
- Outras telas não listadas no TD026.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): "corrige o TD026 das janelas". Item em `docs/09_BACKLOG/tech-debt.md`.
- Cor e fonte vêm do tema do estabelecimento (`--gm-*`, decisões 017 e 023). Entrevista pulada: o
  débito define o comportamento.
- Achado na conferência: a fonte serifada já tinha sido resolvida pela rodada 1.4 da revisão (T-03),
  que pôs a fonte do estabelecimento no `body`, de onde as janelas por portal herdam. As fotos num tema
  claro confirmaram fonte certa nas quatro. Sobrava só o título "Desconto / Acréscimo" em `#fff`.

## 4. Arquivos afetados
- `src/features/pdv/desktop/CheckoutView.css`
- `src/features/pdv/desktop/checkout/tituloDasJanelasGuard.test.js` (novo)
- `scripts/screenshots-refatoracao.mjs` (o roteiro procurava "Finalizar Comanda" e "Remover produto",
  textos que mudaram; sem isso as fotos do pagamento não abriam)

## 5. Critérios de aceite
1. O título de "Desconto / Acréscimo" usa cor do tema. Prova: `tituloDasJanelasGuard.test.js`.
2. O título de "Remover item" continua com cor do tema. Prova: o mesmo teste.
3. Num tema claro, as quatro janelas mostram fonte sem serifa e título legível. Prova: fotos do roteiro
   com `TEMA_TENANT` claro (desconto, remover item, editar cliente, mensalidade atrasada, excluir
   unidade).
4. O roteiro de fotos volta a abrir as janelas do pagamento. Prova: captura sem passo não concluído.

## 6. Edge cases
- Tema escuro: `--gm-text` é claro, o título continua igual ao de antes.

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-16)
4 de 4 critérios em sim. A guarda foi vista falhando com o `#fff` e passando com `var(--gm-text)`. `npm run lint` sem erro; `npm test` 432 arquivos e 6074 testes, verde; build limpo.
