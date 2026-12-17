# Aviso fixo até "Entendi" para fiado e impressão do celular

## 1. Escopo
O aviso do fiado que não entrou na conta do cliente e o do pedido do celular que não saiu na produção
ficam na tela até o caixa tocar em "Entendi". Os demais avisos continuam sumindo sozinhos.

## 2. Fora de escopo
- Mudar o tempo dos avisos comuns (2,5 segundos).
- Guardar o aviso fixo entre recargas da página.

## 3. Origem e decisões que este item honra
- Decisão do dono (2026-12-17), sobre a pendência da rodada 176: "Sua recomendação faça", isto é,
  deixar esses dois avisos na tela até o caixa confirmar. Falha que mexe com dinheiro ou com a cozinha
  não pode sumir em 2,5 segundos sem ninguém ler.
- Princípio nº 1 (estado sempre visível, alvo grande para o toque) e o padrão de aviso já existente.
- Achado na construção: um aviso comum seguido de outro tinha o segundo apagado antes da hora pelo
  relógio do primeiro. Corrigido junto, porque apagaria também o aviso fixo.

## 4. Arquivos afetados
- `src/components/shared/Notification.jsx` e `Notification.css`
- `src/pages/desktop/DesktopLayout.jsx`, `src/components/shared/ImpressaoLancamentosBridge.jsx`
- `src/features/pdv/hooks/usePdv.js`, `src/hooks/useImpressaoLancamentos.js`
- `src/components/shared/Notification.test.jsx` (novo), `src/hooks/useImpressaoLancamentos.test.js`

## 5. Critérios de aceite
1. Aviso comum some em 2,5 segundos. Prova: teste "aviso comum some sozinho".
2. O relógio de um aviso não apaga o seguinte antes da hora. Prova: teste "o relógio de um aviso".
3. Aviso fixo fica até "Entendi". Prova: teste "aviso fixo fica na tela até tocar em Entendi".
4. Aviso comum não tira o fixo da tela, e dois fixos ficam os dois. Prova: os dois testes de mesmo nome.
5. A impressão do celular pede aviso fixo. Prova: `useImpressaoLancamentos.test.js` exige `{ fixo: true }`.
6. O fiado pede aviso fixo. Prova: `usePdv.js` liga `onAviso` a `notify(msg, "err", { fixo: true })`.

## 6. Edge cases
- Vários fixos seguidos: empilham embaixo, cada um com o seu "Entendi".
- O aviso fixo fica atrás de uma janela aberta por cima, como o aviso comum; continua lá quando a
  janela fecha.

## 7. Aprovado sem ressalvas
Os 6 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
6 de 6 critérios em sim. Os 4 testes novos de comportamento foram vistos falhando antes. Foto com o CSS
real conferida: fixos embaixo no centro, botão de 44 pixels de altura.
