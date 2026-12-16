# TD022, excluir unidade de medida limpa só o campo do tipo dela

## 1. Escopo
Excluir uma unidade de medida passa a limpar, nos produtos, só o campo que corresponde ao tipo da
unidade: a de estoque limpa só a unidade de estoque, a de consumo só a de consumo, a de compra só a
entrada da lista de compra. A contagem "N produtos ficarão sem essa unidade", no computador e no
celular, segue a mesma regra.

## 2. Fora de escopo
- Impedir cadastrar a mesma abreviação em mais de um tipo. Continua permitido, e é o caso normal ("un").
- Os campos do produto continuam guardando a abreviação, não o id da unidade. Trocar isso é mudança de
  modelo de dados.
- `supabase/tests/excluir_unidade_medida_cenarios.sql` (roteiro manual antigo, anterior a
  `scripts/cenarios-banco/`): continua aplicando a migration de 20261125 sobre uma base mínima sem o
  vigia do banco. A prova atual é `scripts/cenarios-banco/30-excluir-unidade.sql`.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): corrigir o TD022. Item em `docs/09_BACKLOG/tech-debt.md`.
- Decisão do dono: excluir só limpa o campo do produto correspondente ao tipo da unidade excluída, e a
  contagem da tela considera o tipo.
- Decisão tomada aqui, não coberta pela do dono: a unidade de **consumo** segue a mesma regra (limpa só
  `unidade_consumo`). O banco tem três tipos (`estoque`, `compra`, `consumo`), e o formulário de produto
  já oferece em cada campo só as unidades do tipo dele (`useProdutos.js`).
- Mantido da versão de 20261125 (tarefa 1.3): `SECURITY INVOKER` (o pedido mencionava `SECURITY
  DEFINER`, mas a função atual é INVOKER e o isolamento por estabelecimento vem justamente de rodar com
  as policies de quem chama), `search_path = public`, a assinatura, a transação única com o DELETE
  conferido por último, as duas recusas (P0002 e 42501) com as mesmas frases e as permissões.

## 4. Arquivos afetados
- `supabase/migrations/20270129_excluir_unidade_por_tipo.sql` (novo)
- `src/features/estoque/dados/unidadesMedida.js` (`contarProdutosComUnidade` e `contarUsoDaUnidade` recebem o tipo)
- `src/features/configuracoes/desktop/UnidadesMedidaTab.jsx` e `src/pages/mobile/modulos/configuracoes/SecaoUnidades.jsx` (passam o tipo)
- `src/lib/excluirUnidadeMedidaSqlGuard.test.js` (lê a migration nova)
- `src/features/estoque/dados/unidadesMedida.test.js`, `src/features/configuracoes/desktop/UnidadesMedidaTab.test.jsx`
- `scripts/cenarios-banco/30-excluir-unidade.sql` e `scripts/cenarios-banco/rodar.sh` (reaplica a migration nova)

## 5. Critérios de aceite
1. Excluir "un" de compra tira "un" só da lista de compra; o estoque e o consumo "un" do produto ficam.
   Prova: cenário de banco 8, e cenário 4 com "cx".
2. Excluir "un" de consumo limpa só o consumo; excluir "un" de estoque limpa só o estoque. Prova:
   cenários de banco 9 e 10.
3. A função não tem UPDATE em produtos fora do ramo de um tipo, e nenhum ramo limpa o campo de outro
   tipo. Prova: guarda "cada tipo limpa só o próprio campo", com a regex provada nos dois lados (pega a
   versão antiga e um ramo trocado).
4. A contagem da confirmação considera o tipo. Prova: testes de `contarProdutosComUnidade` e o teste da
   aba "unidade de compra não conta produto que usa a mesma abreviação no estoque".
5. Recusas, permissões, isolamento por estabelecimento e tudo ou nada continuam. Prova: cenários de banco
   1, 2, 5, 6 e 7, e as guardas mantidas.
6. A migration aplica duas vezes sem erro e avisa o vigia do banco. Prova: reaplicação no fim de
   `rodar.sh` e guarda "avisa o vigia do banco".

## 6. Edge cases
- Produto com a mesma abreviação em vários campos: só o do tipo excluído muda (cenários 8 a 10).
- Lista de compra com outras unidades: as outras ficam (cenários 4 e 8).
- Tipo fora dos três (não acontece, o banco tem CHECK): a função não mexe em produto nenhum e a contagem dá zero.

## 7. Aprovado sem ressalvas
Os 6 critérios em sim, lint sem erro, suíte verde e cenários de banco verdes.

## Resultado da review (2026-12-16)
6 de 6 critérios em sim. Os testes novos de contagem e da aba, e o cenário de banco 4, foram vistos
falhando contra o código antigo antes da correção; a guarda da SQL falhou antes por não achar a
migration nova. Cenários de banco: 143 conferências, 0 falhas (Postgres 16 local). `npm run lint` sem
erro; `npm test` 433 arquivos e 6091 testes, verde.
