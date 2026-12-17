# Cancelamento de venda avisa o que ficou pendente

## 1. Escopo
Ao cancelar uma venda fechada, a janela "Venda cancelada" mostra tudo o que ficou pendente (nota fiscal
a cancelar, nota que não deu para conferir, cancelamento que o Financeiro não registrou, produtos que não
voltaram ao estoque) e espera o "Entendi". A tela da NFC-e diz que não deu para conferir quando a
consulta falha, com "Tentar de novo".

## 2. Fora de escopo
- Refazer sozinho o que falhou (devolver estoque, cancelar o lançamento): fica com a pessoa, pelo aviso.
- Mudar a regra do cancelamento em si ou o prazo da SEFAZ.

## 3. Origem e decisões que este item honra
- Item 4 da varredura de 2026-12-16, recomendado como próximo; pedido do dono em 2026-12-17: "Faça o
  próximo". Entrevista pulada: a varredura define o comportamento.
- R-07: cancelar a venda não cancela a nota; quem cancela precisa ser avisado dentro do prazo.
- "Ainda não sei" nunca é dito como "não existe" (`memory/patterns.md`).
- Cancelar continua sendo marcar, nunca apagar (TD009 etapa 3); a venda cancelada não é desfeita.

## 4. Arquivos afetados
- `src/features/fiscal/dados/fiscal.js` (`vendaTemNotaAutorizada` devolve null no erro)
- `src/context/CaixaProvider.jsx` (`cancelarVendaFechada` devolve `pendencias` e reporta o Financeiro)
- `src/features/caixa/regras/avisosDoCancelamento.js` (novo, com teste)
- `src/app/hooks/useSidebar.js`, `src/components/desktop/sidebar/ConfirmarCancelamentoVenda.jsx`
- `src/features/fiscal/desktop/CancelarNfce.jsx`
- Testes: `AppContext.vendaCancelamento.test.jsx`, `Sidebar.test.jsx`, `CancelarNfce.test.jsx`

## 5. Critérios de aceite
1. Consulta da nota que falha devolve null ("não sei"). Prova: teste "consulta da nota que falha".
2. Financeiro que não registra vira pendência e é reportado. Prova: teste "Financeiro que não registra".
3. Produto que não volta ao estoque vira pendência. Prova: teste "produto que não volta ao estoque".
4. A janela mostra cada pendência e espera o "Entendi"; sem pendência, fecha sozinha. Prova: testes de
   `Sidebar.test.jsx` e de `avisosDoCancelamento.test.js`.
5. A tela da NFC-e não diz "sem nota" quando a consulta falha, e "Tentar de novo" refaz a consulta.
   Prova: teste "não diz que a venda não tem nota".

## 6. Edge cases
- Várias pendências juntas: um aviso por pendência, na mesma janela.
- Produto sem nome na lista de não devolvidos aparece como "produto <id>".

## 7. Aprovado sem ressalvas
Os 5 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
5 de 5 critérios em sim. Os testes de comportamento novo foram vistos falhando antes (4 no contexto,
3 na janela, 1 na NFC-e) e passando depois.
