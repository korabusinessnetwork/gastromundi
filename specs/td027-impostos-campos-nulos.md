# TD027, janela de Impostos com campos nulos vindos do banco

## 1. Escopo
O formulário da janela fiscal de um produto troca os `null` que o banco devolve pelos vazios padrão,
para a janela abrir sem aviso de campo controlado e o salvar funcionar com campos em branco.

## 2. Fora de escopo
- Mostrar alíquota salva com vírgula (o banco devolve número, e o campo mostra com ponto).
- Os `value ?? ""` dos campos (`FInp`, `FPct`, `FSel`, observação): ficam, são inofensivos.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): "corrige o TD027 da janela de impostos". Item em
  `docs/09_BACKLOG/tech-debt.md`.
- Achado na conferência: o aviso no console já tinha sido abafado campo a campo com `?? ""`, mas a
  causa ficou, e era pior que o aviso. O primeiro salvamento grava `null` nos campos de texto vazios
  (CEST, CFOP, observação). Ao reabrir, o formulário espalhava esses `null` por cima dos vazios, e o
  salvar chamava `.trim()` em `null`: a tela mostrava "Erro ao salvar configuração fiscal." e nada era
  gravado. Corrigido na causa, como regra única de montar o formulário. Entrevista pulada: o
  comportamento certo é o do produto sem dado salvo.

## 4. Arquivos afetados
- `src/features/fiscal/desktop/impostos/apoio.jsx` (`formularioFiscal`)
- `src/features/fiscal/desktop/impostos/ModalFiscal.jsx`
- `src/features/fiscal/desktop/impostos/ModalFiscal.test.jsx` (novo)

## 5. Critérios de aceite
1. Produto com dado fiscal salvo com campos nulos salva de novo sem erro, gravando os vazios como nulos.
   Prova: teste "salva de novo sem erro".
2. A janela abre sem aviso de campo controlado no console. Prova: teste "abre sem aviso".
3. Produto sem dado salvo abre com os vazios padrão. Prova: teste "produto sem dado fiscal salvo".

## 6. Edge cases
- Campo que vem do banco e não é do formulário (`item_id`) fica de fora; o salvar usa o `item.id`.
- `0` e `"0"` vindos do banco são mantidos (só `null` e ausente viram o vazio padrão).

## 7. Aprovado sem ressalvas
Os 3 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-16)
3 de 3 critérios em sim. O teste do critério 1 foi visto falhando antes (o salvar nem chegava a gravar)
e passando depois. `npm run lint` sem erro; `npm test` 433 arquivos e 6077 testes, verde; build limpo.
