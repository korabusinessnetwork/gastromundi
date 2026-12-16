# TD024, falha ao avançar o pedido aparece na Cozinha do computador

## 1. Escopo
Na Cozinha do computador, quando "Iniciar preparo" ou "Marcar pronto" falha, a tela mostra um aviso
dizendo qual comanda não avançou e pedindo para tentar de novo, como o módulo do celular já faz.

## 2. Fora de escopo
- Distinguir "outra estação já avançou o pedido" de falha de rede: o celular também não distingue, e
  o tempo real move o cartão em seguida.
- Botão "Tentar de novo" no aviso: o próprio botão do cartão continua ali e liberado.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): "corrige o TD024 da cozinha". Item em `docs/09_BACKLOG/tech-debt.md`.
- Princípio nº 1 (estados sempre visíveis, feedback imediato e humano) e consistência entre
  computador e celular. Entrevista pulada: o comportamento do celular define o critério inteiro.
- Texto "Tente de novo" em vez do "Toque de novo" do celular, porque no computador o uso é também
  com mouse. Sem travessão e sem emoji.

## 4. Arquivos afetados
- `src/features/cozinha/desktop/CozinhaView.jsx`
- `src/features/cozinha/desktop/CozinhaView.test.jsx`

## 5. Critérios de aceite
1. Falha em "Iniciar preparo" mostra `role="alert"` com "Não deu para começar o preparo da Comanda N.
   Tente de novo." Prova: teste "iniciar preparo que falha avisa na tela".
2. Falha em "Marcar pronto" mostra "Não deu para marcar como pronto a Comanda N. Tente de novo."
   Prova: teste "marcar pronto que falha avisa na tela".
3. Exceção lançada também vira aviso e o botão volta liberado. Prova: teste "falha que lança exceção".
4. Nova tentativa tira o aviso. Prova: teste "nova tentativa que dá certo tira o aviso".
5. Ação que dá certo não mostra aviso. Prova: teste "ação que dá certo não mostra aviso nenhum".
6. Nada vai mais para o console. Prova: `grep "console\." src/features/cozinha/desktop/CozinhaView.jsx` vazio.

## 6. Edge cases
- Duas estações avançando o mesmo pedido: a segunda vê o aviso, e o tempo real atualiza o cartão.
- Aviso de falha de carga e aviso de ação podem aparecer juntos: são mensagens diferentes.

## 7. Aprovado sem ressalvas
Os 6 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-16)
6 de 6 critérios em sim. Testes novos vistos falhando antes (4 de 5, o quinto é guarda de regressão)
e passando depois. `npm run lint` sem erro; `npm test` 431 arquivos e 6070 testes, verde; build limpo.
