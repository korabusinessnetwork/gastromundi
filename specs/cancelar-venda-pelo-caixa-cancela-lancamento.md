# TD029, venda cancelada pelo caixa cancela o lançamento dela no Financeiro

## 1. Escopo
Quem cancela uma venda fechada é a sessão de quem está no caixa (a senha do gerente só autoriza). Com o
login do caixa, o lançamento da venda (a receita e, no fiado, a conta a receber do cliente) passa a ficar
cancelado no Financeiro junto com a venda, com quem cancelou, quando e o motivo, nas mesmas colunas de
antes. O cancelamento sai de uma função do banco, `cancelar_lancamentos_da_venda(venda, motivo)`, que
confere cargo, estabelecimento, mensalidade e que a venda já foi cancelada, e devolve quantos lançamentos
cancelou. O aviso da janela "Venda cancelada" (rodada 189) continua para quando o banco recusa e para
quando a venda cobrou algo e nenhum lançamento foi cancelado. Nenhum texto de tela muda.

## 2. Fora de escopo
- O lançamento que ainda está na fila sem internet quando a venda é cancelada. A função cancela o que já
  está no banco; o reenvio da fila grava o lançamento depois, como ativo. Nesse caso a função devolve
  zero, a venda cobrou algo, e a janela mostra o aviso de sempre ("o Financeiro não registrou o
  cancelamento"), e o gerente acerta em Financeiro. Impedir o reenvio, ou cancelar o lançamento quando
  ele sobe, é outro item.
- Abrir a tabela `lancamentos` para o caixa. A alternativa que o backlog citava (uma regra de UPDATE do
  caixa só para virar cancelado) daria ao caixa poder de cancelar lançamento de venda que continua
  valendo, e exigiria também regra de leitura; não foi o caminho.
- Mudar `vendas.cancelada_por`, que continua vindo do aparelho como antes.
- Aplicar a migration no Supabase: fica com o dono (produção só em leitura nesta rodada).

## 3. Origem e decisões que este item honra
- Rodada 201. Item TD029 de `docs/09_BACKLOG/tech-debt.md` (varredura de 2026-12-17, revisão do C1),
  pendência deixada pelo ajuste da rodada 189 (`specs/financeiro-receita-do-caixa-e-paginacao.md`,
  "Fora de escopo do ajuste"). Pedido do dono no loop: "Pode fazer".
- Confirmado antes da correção: em `lancamentos` o cargo caixa só tem `lancamentos_insert_venda_caixa`
  (INSERT de origem venda, `20260722_fix_jwt_role_claim_v2.sql`), e `cancelarLancamentosDaVenda`
  (`src/features/caixa/dados/caixa.js`) fazia um UPDATE direto na tabela. No banco montado pelos
  cenários, o caixa da loja A rodando esse UPDATE pega zero linhas sem erro (primeira conferência do
  cenário 93, que continua valendo depois da correção: a tabela segue fechada para ele).
- CLAUDE.md: tela não fala com o Supabase direto (a chamada fica na camada `dados/`), segurança
  multi-tenant (tudo recortado por `tenant_atual_id()`), `SECURITY DEFINER` só quando preciso e sempre
  com `search_path` fixo, `REVOKE` de `PUBLIC` e `anon`, toda migration termina avisando o vigia do
  banco.
- Decisões tomadas aqui:
  - **Função `SECURITY DEFINER`**, e não regra de tabela. Ela roda como dono e passa por cima das regras
    de `lancamentos`, então refaz cada recorte que elas faziam: cargo (caixa, gerente ou admin, pelo
    `app_metadata.gastro_role`, como as regras; o garçom é recusado), estabelecimento (o do login, na
    venda e no lançamento) e mensalidade (`assinatura_ativa` do estabelecimento, como as regras
    RESTRICTIVE de assinatura de 20260720, no padrão da 20270201).
  - **A venda tem de estar cancelada** (`vendas.cancelada`). Com isso a função não dá ao caixa nenhum
    poder novo: ele só desfaz no Financeiro o que já desfez na venda, e venda cancelada não volta a
    valer (gatilho `venda_so_cancelamento`, 20270109). O app chama a função depois de marcar a venda,
    como antes.
  - **Só o lançamento de origem venda daquela venda.** Um lançamento manual que cite a venda não muda.
  - **O que já estava cancelado fica como está**, com quem cancelou e por quê; chamar de novo devolve
    zero. Não acontece pelo app, que recusa cancelar a venda já cancelada antes de chegar aqui.
  - **Quem cancelou vem do login** (o nome do cadastro do funcionário, ou o usuário quando o nome está
    vazio), e a hora é a do banco. Antes vinham do aparelho; nome mandado pelo app pode ser de outro
    funcionário, pelo mesmo motivo da 20270113. O nome é o mesmo que o app mandava, porque o app lê o
    funcionário do mesmo cadastro.
  - **O parâmetro da venda é `text`**, e não `uuid` como o pedido sugeria: `vendas.id` e
    `lancamentos.venda_id` são `text` desde 20260707.
  - **Recusas com código próprio**: 42501 para cargo sem permissão e estabelecimento bloqueado, P0002
    para venda que não existe neste estabelecimento (a de outro estabelecimento cai aqui, sem dizer que
    existe), 55000 para venda que não foi cancelada. O app não mostra a frase do banco: qualquer recusa
    vira o aviso da janela e é reportada (`reportarFalha`).

## 4. Arquivos afetados
- `supabase/migrations/20270202_cancelar_lancamentos_da_venda.sql` (nova)
- `src/features/caixa/dados/caixa.js` (`cancelarLancamentosDaVenda` chama a função do banco)
- `src/context/CaixaProvider.jsx` (lê a contagem em `data` e manda só o motivo)
- `scripts/cenarios-banco/93-cancelar-lancamentos-da-venda.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova)
- Testes: `src/lib/cancelarLancamentosDaVendaSqlGuard.test.js` (novo),
  `src/context/AppContext.vendaCancelamento.test.jsx`

## 5. Critérios de aceite
1. O cancelamento do lançamento sai pela função do banco, com a venda e o motivo, e o app não faz mais
   UPDATE direto em `lancamentos`. Prova: "cancela o lançamento pela função do banco, com o motivo" e "o
   caixa cancela o lançamento da venda cobrada, e não sobra pendência".
2. Com o login do caixa, a função cancela os lançamentos de origem venda da venda cancelada, com quem
   está logado, a hora e o motivo, e devolve quantos cancelou; o direto na tabela continua sem pegar
   nada. Prova: bloco 1 do cenário 93 ("o caixa, direto na tabela, não cancela...", "a função cancela os
   dois lançamentos de venda e devolve quantos cancelou", "o pago e o fiado ficam cancelados, com o nome
   de quem está logado, a hora e o motivo").
3. Só muda o lançamento de origem venda daquela venda e daquele estabelecimento, e o já cancelado guarda
   quem cancelou. Prova: bloco 1 do cenário 93 ("o lançamento manual que cita a venda não é tocado", "o
   lançamento já cancelado antes guarda quem cancelou e por quê", "o lançamento da outra venda da loja e
   o da loja B não mudam") e o bloco 2 ("a segunda chamada não regrava quem cancelou nem o motivo").
4. A função recusa o garçom, a venda de outro estabelecimento, a venda que não existe, a venda que
   continua valendo, o login sem estabelecimento, o estabelecimento bloqueado pela mensalidade e o
   visitante sem login, sem cancelar nada. Prova: bloco 3 do cenário 93.
5. O gerente também cancela pela função. Prova: bloco 2 do cenário 93.
6. Recusa do banco e zero lançamentos cancelados numa venda que cobrou algo continuam virando o aviso da
   janela; zero numa venda que não cobrou nada não é pendência. Prova: "recusa do banco (cargo sem
   permissão ou venda de outro estabelecimento) vira pendência e a janela avisa", "venda cobrada sem
   nenhum lançamento cancelado vira pendência e a janela avisa", "Financeiro que não registra o
   cancelamento vira pendência e é reportado" e "venda que não cobrou nada não tem lançamento, e zero
   linhas não é pendência".
7. A migration roda como dono só com `search_path` fixo, confere cargo, estabelecimento, mensalidade e
   venda cancelada antes de alterar, não cria regra nem permissão de tabela, fecha a função para `PUBLIC`
   e `anon`, aplica duas vezes sem erro e avisa o vigia do banco. Prova: os testes de
   `cancelarLancamentosDaVendaSqlGuard.test.js` (com as provas da regex dos dois lados) e "a migration
   20270202_cancelar_lancamentos_da_venda aplica de novo sem erro" no `npm run cenarios-banco`.

## 6. Edge cases
- Venda cobrada cujo lançamento ainda está na fila sem internet: a função devolve zero e a janela avisa
  (fora de escopo, seção 2).
- Venda com mais de um lançamento de venda (o pago e o fiado): os dois são cancelados, e a contagem é 2.
- Venda sem lançamento nenhum (não cobrou nada): a função devolve zero e não há aviso.
- Login sem estabelecimento: a venda não é encontrada, e nada muda.
- Funcionário sem nome no cadastro: `cancelado_por` fica com o usuário dele.
- Banco sem a migration aplicada (frontend novo contra banco velho): a chamada volta com erro de função
  inexistente, o app trata como recusa e a janela avisa. Para o caixa é o que já acontecia; para o
  gerente e o admin, que antes cancelavam pela tabela, passa a ser aviso também. Por isso a migration vai
  para o Supabase antes do frontend.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro, suíte verde e os cenários de banco sem falha.

## Resultado do build (2026-12-17)
7 de 7 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no contexto, 5 testes (o app
não chamava a função do banco, e a recusa dela não virava pendência porque o UPDATE na tabela respondia
sem erro); na guarda do SQL, 8 testes (a migration não existia); no cenário 93, a primeira conferência
passou e mostrou o defeito no banco (o caixa, direto na tabela, pega zero linhas) e a segunda caiu com
"function public.cancelar_lancamentos_da_venda(unknown, unknown) does not exist". Testes: 9 na guarda
nova, 1 novo no contexto ("recusa do banco ... vira pendência e a janela avisa") e 3 reescritos para a
função do banco; 17 conferências novas no cenário 93. `npm run lint` sem erro; `npm test` 468 arquivos e
6439 testes, verde; `npm run cenarios-banco` 208 conferências, 0 falhas, com a migration nova aplicando
duas vezes. Migration nova: `20270202_cancelar_lancamentos_da_venda.sql`, ainda não aplicada no Supabase.
