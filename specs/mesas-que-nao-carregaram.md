# Mapa de mesas e reservas avisam quando a carga falha

## 1. Escopo
No PDV, quando a carga das mesas falha, o mapa e a aba de reservas mostram "Não deu para carregar as
mesas.", dizendo que as mesas continuam salvas e que o modo Lista funciona, com "Tentar de novo". A
carga que lança exceção não deixa mais a tela em "Carregando mesas..." para sempre.

## 2. Fora de escopo
- O cadastro de mesas em Configurações, que já tratava o erro (`useMesasAdmin`).
- Recarregar sozinho quando a internet volta.

## 3. Origem e decisões que este item honra
- Item 8 da varredura de 2026-12-16; pedido do dono em 2026-12-17: "Faça o próximo".
- "Ainda não sei" nunca é dito como "não existe" (`memory/patterns.md`): falha de carga não é "Nenhuma
  mesa cadastrada". Entrevista pulada: a varredura e o padrão de `useMesasAdmin` definem o comportamento.

## 4. Arquivos afetados
- `src/features/mesas/hooks/useMesas.js` (`erroCarga`, `recarregarMesas`)
- `src/features/pdv/hooks/usePdv.js`, `src/features/pdv/desktop/index.jsx`
- `src/features/pdv/desktop/FalhaCargaMesas.jsx` e `.css` (novos)
- `src/features/pdv/desktop/MesaMapView.jsx`, `MesaReservasView.jsx`
- Testes: `useMesas.carga.test.js` (novo), `MesaMapView.test.jsx`

## 5. Critérios de aceite
1. Carga boa: mesas e `erroCarga` falso. Prova: teste "carga boa".
2. Erro devolvido e exceção viram `erroCarga`, e o carregando termina. Prova: testes "erro devolvido" e
   "exceção".
3. `recarregarMesas` refaz a carga e tira o erro. Prova: teste "recarregar".
4. Mapa e reservas mostram o aviso, não "Nenhuma mesa cadastrada", e "Tentar de novo" recarrega. Prova:
   testes "o mapa avisa" e "a aba de reservas também avisa".

## 6. Edge cases
- Tentando de novo: o botão mostra "Tentando…" e fica travado até a resposta.
- Falha na recarga mantém as mesas que já estavam na tela (não zera).

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
4 de 4 critérios em sim. Os 6 testes novos foram vistos falhando antes e passando depois.
