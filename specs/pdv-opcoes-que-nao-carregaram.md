# PDV avisa quando os combos e as escolhas não carregaram

## 1. Escopo
Quando a carga dos combos ou dos grupos de escolha do PDV falha, uma faixa em cima da grade de produtos
avisa que produtos que pedem sabor ou ponto podem entrar sem a opção, com "Tentar de novo", que refaz a
carga.

## 2. Fora de escopo
- Travar a grade enquanto a primeira carga não termina (o clique muito rápido antes da carga ainda pula o
  seletor; é outra decisão, porque travaria o caixa a cada entrada na tela).
- Saber quais produtos têm escolha sem a carga: a informação vem justamente dela.

## 3. Origem e decisões que este item honra
- Item 7 da varredura de 2026-12-16; pedido do dono em 2026-12-17: "Faça o próximo".
- A carga ficou num gancho próprio (`useOpcoesDeVenda`), para ser testada sem montar o PDV inteiro; o
  `usePdv` só a consome. Entrevista pulada: a varredura define o comportamento.

## 4. Arquivos afetados
- `src/features/pdv/hooks/useOpcoesDeVenda.js` (novo, com teste), `src/features/pdv/hooks/usePdv.js`
- `src/features/pdv/desktop/pdv/AreaPedido.jsx` (com teste novo), `src/features/pdv/desktop/PDVView.css`

## 5. Critérios de aceite
1. Carga boa monta os combos com os grupos e fica "ok". Prova: teste "carga boa".
2. Falha nos combos, nas escolhas ou exceção vira "erro". Prova: teste "falha nos %s".
3. "Tentar de novo" refaz a carga e volta a "ok". Prova: teste "tentar de novo refaz a carga".
4. Com "erro", a faixa aparece em cima da grade e o botão chama a nova carga; sem erro, nada aparece.
   Prova: testes de `AreaPedido.test.jsx`.

## 6. Edge cases
- Combos carregam e escolhas falham (ou o contrário): conta como erro, porque o seletor depende das duas.

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
4 de 4 critérios em sim. Os testes foram vistos falhando antes (gancho inexistente e faixa ausente) e
passando depois. Foto com o CSS real conferida.
