# Rodada 333: a chave das baixas é de cada estabelecimento, as importações gravam em ordem, e a entrada sem senha é só da gestão

## 1. Escopo
Três itens do estoque do backlog (`docs/09_BACKLOG/tech-debt.md`), numa migration só
(`supabase/migrations/20270512_estoque_chave_por_loja_e_importacoes_em_ordem.sql`), partindo das definições
mais novas de cada função: a `20270412` (aplicada em produção em 26/12) para a `baixar_estoque`, a
`baixar_estoque_subproduto` e a `estoque_devolver_da_venda`; a `20270216` para a `entrada_estoque`; a
`20261124` para a `importar_nota_fiscal`; a `20270211` para a `importar_estoque`.

- **TD085, a chave por estabelecimento (decisão do dono de 26/12/2026).** A chave de
  `estoque_baixas_aplicadas` passa de `op_id` para `(tenant_id, op_id)`, e `tenant_id` passa a ser
  obrigatório. Todo `ON CONFLICT` e toda procura pela chave seguem: a `baixar_estoque`, a
  `baixar_estoque_subproduto`, a `entrada_estoque` e a `estoque_devolver_da_venda` (as quatro funções que
  gravam na tabela) gravam com `ON CONFLICT (tenant_id, op_id)`, e a gravação do que saiu e a devolução
  desfeita do produto sem linha filtram pelo estabelecimento. Antes de mudar, a migration confere a tabela e
  **desiste sem mudar nada, com a frase do problema**, se houver linha sem estabelecimento ou a mesma chave
  duas vezes no mesmo estabelecimento. A recusa da rodada 295 para a baixa que chega com a chave de outro
  estabelecimento (`23505`, "a identificação dela já é usada por outro estabelecimento") **deixa de existir**:
  a chave de outra loja não conflita mais, e o caso ficou impossível. A mesma operação repetida no mesmo
  estabelecimento continua valendo uma vez só.
- **TD090, as importações na ordem do produto.** A `importar_nota_fiscal` e a `importar_estoque` travavam
  as linhas do estoque na ordem dos itens da nota e da planilha, e a devolução do cancelamento trava na ordem
  do produto: com as duas ao mesmo tempo, o banco derrubava uma por impasse (a nota ou a planilha inteira era
  desfeita, com o erro na tela). Agora as duas importações gravam na ordem do produto e, no mesmo produto, na
  ordem da nota ou da planilha. A planilha confere todas as linhas antes de gravar a primeira, com as mesmas
  recusas e frases. A nova tentativa da devolução (até três vezes) fica para qualquer outro gravador de
  várias linhas, agora com uma pausa curta antes de tentar de novo (ver decisão 6).
- **TD037, a entrada sem senha só da gestão (decisão do dono de 26/12/2026).** A `entrada_estoque` passa a
  ser só do gerente e do administrador ativos neste estabelecimento, pelo cadastro de agora
  (`gestao_ativa_no_cadastro()`, `20270313`), como as outras funções da gestão; antes bastava o cargo do
  token (`caixa`, `gerente` ou `admin`), e a caixa somava no saldo sem senha e sem trilha. A pessoa com a
  permissão Estoque continua dando entrada pela tela de Estoque, com a senha e a trilha (`ajustar_estoque`).
  No app saiu a `entradaEstoque` do catálogo, a `entradaEstoqueNoBanco` dos dados e o recuo da
  `registrarEntradaNoEstoque` que caía na `entrada_estoque` quando o banco não tinha a `ajustar_estoque`.

## 2. Fora de escopo
- **O zerar pela `baixar_estoque`** continua aberto (decisão do dono): a caixa ainda zera ou reduz qualquer
  saldo com uma baixa positiva enorme, sem senha e sem trilha. Fica nos resíduos, com o texto atualizado em
  `ESTOQUE.md`.
- A `cancelar_venda_devolvendo_estoque` e a `cancelar_venda_fechada` não mudam (não tocam na chave).
- A baixa do delivery (`registrar_venda_delivery`, `20270306`) não muda: já baixa produto e depois
  subproduto, cada um em ordem de id, a mesma ordem da devolução.
- As telas de estoque com dinheiro (rodada 330), o `CaixaProvider` e o `estoqueDaVenda` (rodada 331) não
  foram tocados. Nenhuma tela muda de texto: a entrada da tela já era a da senha.
- O recuo do ajuste do saldo (`updateEstoque` sem a `ajustar_estoque`, upsert direto) fica como estava:
  não é a `entrada_estoque`, e o banco já o recusa desde a `20270211`.
- `src/types/database.ts` (a integração regenera).

## 3. Origem e decisões que este item honra
1. **Os números de produção que a tarefa trouxe** (26/12/2026, só leitura, sem teste contra produção):
   `estoque_baixas_aplicadas` tem 10 linhas, nenhuma com `tenant_id` nulo, nenhuma chave repetida no mesmo
   estabelecimento, e nenhuma chave estrangeira aponta para ela. A troca da chave passa nesses dados; a
   conferência da migration existe para a base que mudar até a aplicação.
2. **A recusa da rodada 295 sai, não fica como letra morta.** Com a chave `(tenant_id, op_id)`, o
   `ON CONFLICT` só acha a linha do mesmo estabelecimento; o ramo que procurava a chave em outro
   estabelecimento nunca mais seria verdade, e foi tirado das duas baixas. A guarda nova cobra que a frase
   não volte.
3. **`tenant_id` obrigatório falha fechado.** A baixa e a entrada sem estabelecimento no token já eram
   recusadas antes, pela mensalidade (`assinatura_ativa(NULL)` não é verdade); se algum caminho chegasse à
   chave sem estabelecimento, agora o banco recusa a linha (`23502`) em vez de guardar uma chave sem dono.
4. **A troca da chave trava a tabela** do jeito da `20270413`: pedido sem espera, com novas tentativas a
   cada 50 ms por até 3 segundos, e desistência sem mudar nada ("rode a migration de novo"). A conferência dos
   dados vem depois da trava, para nenhuma linha gravada no meio escapar dela.
5. **A ordem do produto é a mesma em todos os gravadores de várias linhas do estoque**: a devolução
   (`ORDER BY b.produto_id`), a baixa do delivery (produto e depois subproduto, por id) e agora a nota e a
   planilha. A nota só trava o estoque pela `entrada_estoque`, item por item, no laço que agora é ordenado;
   a nota, os itens e o histórico gravados antes não travam o estoque. A planilha travava e gravava no mesmo
   laço da conferência: foi separada em dois passos para a recusa de uma linha ruim continuar vindo antes
   de qualquer gravação, como antes.
6. **A pausa antes da nova tentativa da devolução.** O cenário 202 (bloco 11) mostrou que a nova tentativa
   imediata pegava de volta a linha que acabara de soltar antes que a outra gravação, acordada pela soltura,
   a pegasse: as duas voltavam ao mesmo impasse (duas quedas na mesma devolução numa rodada, e a outra
   gravação derrubada no lugar dela em outra). Com a pausa de 50 ms (100 ms na terceira), a outra gravação
   passa e a devolução entra na segunda tentativa. Depois do TD090 nenhum gravador do app trava o estoque fora
   da ordem do produto; a nova tentativa é defesa.
7. **A entrada sem senha confere o cadastro primeiro**, antes da mensalidade, do valor e do produto, e sem
   gravar nada (nem a chave), como a `excluir_cliente` da `20270330`. A frase diz o caminho: "Só o gerente ou
   o administrador dá esta entrada no estoque. Para dar entrada com a senha, use a tela de Estoque."
8. **Quem ainda chama a `entrada_estoque`** (conferido com `git grep` antes de fechar): no banco, só a
   `importar_nota_fiscal`, que já era só da gerência (a regra de `notas_fiscais` é do token de gerente ou
   admin, `20240108`; a tela da nota fica no Admin). No app, só o recuo da `registrarEntradaNoEstoque`, que
   saiu. A fila sem internet, o bot, o Android, o PDV, o delivery e o cancelamento não a chamam. Nenhum
   caminho de tela do caixa depende dela: a caixa com a permissão Estoque dá entrada pela
   `ajustar_estoque`, com a senha, como já fazia.
9. **Regras do projeto**: sem travessão e sem emoji no que a tela mostra, nesta spec e no commit; testes
   vistos falhando antes pelo motivo certo; isolamento por estabelecimento em toda gravação nova.

## 4. Arquivos afetados
- `supabase/migrations/20270512_estoque_chave_por_loja_e_importacoes_em_ordem.sql` (nova): conferência de
  dependências, trava e conferência da tabela, `tenant_id NOT NULL`, chave `(tenant_id, op_id)`, as seis
  funções, permissões, comentários, conferência final e `vigia_aceitar`.
- `scripts/cenarios-banco/202-estoque-chave-por-loja-e-importacoes-em-ordem.sql` (novo): 52 conferências.
- `scripts/cenarios-banco/rodar.sh`: a `20270512` no fim da lista de reaplicação (depois da 20261124, da
  20270211, da 20270216 e da 20270412, que trazem de volta os corpos de antes).
- Cenários que provavam o comportamento de antes destas funções, ajustados ao novo: `20-importar-nota.sql`
  (o gerente da nota passa a ter cadastro ativo), `102-estoque-com-autorizacao.sql` (bloco 12: a caixa é
  recusada na entrada sem senha e o gerente dá a entrada; bloco 16: a entrada com infinito pelo gerente),
  `107-estoque-de-subproduto-e-mensalidade.sql` (bloco 9: a entrada pela mensalidade, pelo gerente),
  `172-gestao-ativa-cardapio-e-fiscal.sql` (o caixa em dia não dá mais a entrada sem senha) e
  `174-estoque-devolve-o-que-saiu.sql` (bloco 3: a mercadoria entra pelo gerente; bloco 15: a baixa com a
  chave que outra loja usou desconta em vez de ser recusada; bloco 16: o texto, a nota não cai mais em
  impasse).
- `src/context/CatalogoProvider.jsx`: sai a `entradaEstoque` e o recuo da `registrarEntradaNoEstoque`.
- `src/features/estoque/dados/saldos.js`: sai a `entradaEstoqueNoBanco`.
- `src/features/estoque/regras/estoque.js`: um comentário que citava a `entradaEstoque`.
- `src/features/estoque/regras/estoqueChavePorLojaSqlGuard.test.js` (nova guarda, 14 testes).
- `src/context/AppContext.estoqueComAutorizacao.test.jsx`, `src/context/AppContext.estoqueIdempotencia.test.jsx`,
  `src/context/AppContext.redesenho.test.jsx` e `src/context/CatalogoProvider.aoVoltar.test.jsx`: os testes da
  entrada pelo caminho novo.
- `supabase/schema.sql` e `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`: o trecho desta rodada.

## 5. Critérios de aceite
1. **A baixa de A com a chave que a loja B usou antes desconta em A**, cada loja com a sua linha, e o
   cancelamento de A devolve. Prova: cenário 202, bloco 1 (visto falhando antes: "FALHOU: 1. a baixa da Coca
   de A, com a mesma chave, desconta em A").
2. **O mesmo na baixa do subproduto e com a chave que outra loja usou numa entrada.** Prova: cenário 202,
   blocos 2 e 3 (vistos falhando antes); cenário 174, bloco 15, reescrito.
3. **A marca da baixa atrasada entra em A mesmo com a loja B usando a mesma chave**, e a baixa que chega
   depois do cancelamento não desconta nem é recusada. Prova: cenário 202, bloco 4 (visto falhando antes).
4. **A mesma operação repetida no mesmo estabelecimento continua idempotente** (baixa, subproduto e
   entrada), e a baixa com a chave de uma entrada já aplicada não desconta. Prova: cenário 202, bloco 5.
5. **A chave da tabela é `(tenant_id, op_id)`, o estabelecimento é obrigatório e não sobra índice único só
   na chave.** Prova: cenário 202, bloco 6 (visto falhando antes); a conferência final da migration; a guarda
   `estoqueChavePorLojaSqlGuard`.
6. **A migration confere antes e desiste sem mudar nada**, com a frase do problema, com linha sem
   estabelecimento ou chave repetida no mesmo estabelecimento; sem nenhuma das duas, troca a chave e as
   linhas ficam. Prova: cenário 202, bloco 7, com a migration lida do arquivo e aplicada inteira sobre a
   tabela no formato de produção de antes dela.
7. **Todo `ON CONFLICT` e toda procura pela chave seguem o estabelecimento.** Prova: guarda (as quatro
   funções gravam com `ON CONFLICT (tenant_id, op_id)`, nenhuma com `ON CONFLICT (op_id)`, e todo `UPDATE` e
   `DELETE` da tabela filtra `tenant_id`; a frase da recusa antiga não volta); conferência final da migration.
8. **A nota fiscal e a devolução do cancelamento ao mesmo tempo não dão impasse.** Duas conexões de verdade:
   a devolução trava a Coca e espera o Molho (outra sessão segura a devolução do Molho por 1 s); a nota
   [Molho, Coca] chega no meio. Prova: cenário 202, bloco 9: a nota entra inteira, a venda é cancelada
   devolvendo os dois, os saldos fecham, e o contador de impasses do Postgres não sobe. Visto falhando antes:
   "FALHOU: 9. a nota fiscal entra inteira..." com "deadlock detected" na nota.
9. **A planilha de estoque e a devolução ao mesmo tempo também não**, e a trilha guarda o saldo de antes já
   com a devolução. Prova: cenário 202, bloco 10 (visto falhando antes, com "deadlock detected" na
   planilha).
10. **A devolução que cai por impasse com outro gravador ainda tenta de novo e devolve**, com exatamente um
    impasse. Prova: cenário 202, bloco 11 (antes da pausa: duas quedas na mesma devolução numa rodada, e o
    gravador derrubado no lugar dela em outra; rodado cinco vezes seguidas depois, sempre verde).
11. **As duas importações gravam na ordem do produto, e a planilha confere tudo antes de gravar.** Prova:
    guarda (a ordenação no laço da nota; na planilha, as recusas antes da ordenação, e a trava, a gravação e
    a trilha depois); cenário 20 e cenário 102 (as recusas da planilha, com as mesmas frases).
12. **A entrada sem senha é só do gerente e do administrador ativos neste estabelecimento**: a caixa (mesmo
    com a permissão Estoque), o garçom, o gerente desligado com o token valendo, o token sem cadastro e o
    gerente de outra loja com o token desta são recusados, sem gravar a chave. Prova: cenário 202, bloco 8
    (visto falhando antes: "FALHOU: 8. a caixa, mesmo com a permissão Estoque, não soma no saldo sem senha");
    cenários 102 e 172; guarda (o cadastro conferido no primeiro `IF`, sem o cargo do token).
13. **A caixa com a permissão Estoque continua dando entrada pela tela, com a senha e a trilha.** Prova:
    cenário 202, bloco 8 (liberação com a senha do gerente e `ajustar_estoque` no modo entrada, com
    `ajustado_por` e `autorizado_por` na trilha).
14. **A nota fiscal do gerente ativo continua somando; a do gerente desligado é recusada inteira.** Prova:
    cenário 202, bloco 8, e cenário 20.
15. **O app não chama mais a `entrada_estoque` por nenhum caminho.** Prova: guarda (nenhum arquivo de `src`
    fora dos testes chama `.rpc("entrada_estoque")`); `AppContext.estoqueComAutorizacao.test.jsx` (o banco
    sem a `ajustar_estoque` não cai na `entrada_estoque`, desfaz a soma e registra a falha; o catálogo não
    tem mais a `entradaEstoque`) e `AppContext.estoqueIdempotencia.test.jsx` (a entrada vai pela
    `ajustar_estoque` com o quanto entrou e uma chave por entrada; sem ela, nada de upsert nem de
    `entrada_estoque`). Vistos falhando antes: 3 testes (a `entrada_estoque` chamada, a `entradaEstoque` no
    catálogo, a entrada que dava certo pelo recuo).
16. **A migration aplica duas vezes** e entra na lista de reaplicação. Prova: `rodar.sh`.

## 6. Edge cases
- **Chave igual em duas lojas**: cada uma com a sua linha, o seu `saiu` e a sua devolução; o cancelamento de
  uma não lê a linha da outra (a leitura das baixas já filtrava o estabelecimento).
- **A marca `baixa_cancelada` com a chave que outra loja gravou**: entra na loja que cancelou (antes não
  entrava, e a baixa atrasada era recusada com aviso).
- **Chave de entrada reaproveitada como baixa na mesma loja**: não desconta (a chave é a mesma), como antes.
- **Token sem estabelecimento**: a mensalidade recusa antes; se algum caminho chegasse à chave, o banco
  recusa a linha sem estabelecimento.
- **O mesmo produto em dois itens da nota**: soma os dois, na ordem da nota. **Na planilha**: vale a última
  linha, como antes, com uma linha de trilha por linha da planilha.
- **Planilha com uma linha ruim no fim**: recusada antes de gravar qualquer linha, com a mesma frase.
- **A tabela em uso na hora da migration**: novas tentativas por até 3 segundos, e desistência sem mudar
  nada, com a frase para rodar de novo.
- **Banco sem a `ajustar_estoque`** (não é o caso de produção): a entrada da tela falha, desfaz a soma e
  registra a falha, em vez de somar sem senha.

## 7. Ordem segura de publicação
1. **O app desta rodada primeiro.** Ele não chama a `entrada_estoque` por nenhum caminho; contra o banco de
   agora, nada muda para quem usa (produção tem a `ajustar_estoque` desde a `20270211`).
2. **Depois, a migration**, só com o ok do dono, inteira no SQL Editor. Ela confere a tabela e desiste sem
   mudar nada se achar linha sem estabelecimento ou chave repetida no mesmo estabelecimento.
3. **Na ordem inversa** nada da tela quebra: o app de antes só chamava a `entrada_estoque` quando o banco não
   tinha a `ajustar_estoque`.
4. **Conferência em produção, só lendo**: a chave primária `(tenant_id, op_id)`, `tenant_id` obrigatório, as
   10 linhas de antes ainda lá, e a definição da `entrada_estoque` com a `gestao_ativa_no_cadastro()`.
5. **Para voltar atrás**: reaplicar as funções da `20270412`, a `entrada_estoque` da `20270216`, a
   `importar_estoque` da `20270211` e a `importar_nota_fiscal` da `20261124`, e trocar a chave primária de
   volta para `(op_id)` (só passa sem a mesma chave em dois estabelecimentos).

## Resultado do build (2026-12-26)
16 de 16 critérios em sim. Vistos falhando antes, pelo motivo certo: o cenário 202 contra o banco sem a
migration falhou nos blocos 1 a 4, 6, 7, 8, 9 e 10 (as baixas recusadas pela chave de outra loja, a chave
antiga, a caixa somando sem senha, a nota e a planilha derrubadas por "deadlock detected"); a guarda nova
com o arquivo da migration fora falhou em 13 dos 14 testes; no vitest, os 3 testes da entrada falharam
(a `entrada_estoque` chamada pelo recuo, a `entradaEstoque` no catálogo). O bloco 11 falhou duas vezes
antes da pausa da nova tentativa (decisão 6).
Testes novos: 17 no vitest (14 da guarda e 3 da entrada), mais 3 da entrada reescritos para o caminho da
senha; e 52 conferências no cenário 202.
`npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 3867 conferências, 0 falhas, com a
migration nova aplicando duas vezes (uma rodada anterior, com a máquina carregada por outras sessões, teve
só a conferência de tempo do cenário 95, "responde bem abaixo do limite de 5 s", fora do que esta rodada
mexe). `npm test`: 13816 de 13826 verdes; as 10 falhas foram todas tempo esgotado de 5 segundos com a
máquina carregada (carga 24), em 9 arquivos que não tocam no que esta rodada mudou, e os 9 passam inteiros
(222 testes) rodados de novo com mais tempo.

## Resíduos
- **O zerar pela `baixar_estoque` continua aberto (TD037 e TD048 item 4, por decisão do dono).** Pela API,
  quem pode baixar (a caixa, mesmo sem a permissão Estoque) ainda zera ou reduz qualquer saldo, de produto
  ou de subproduto, com uma baixa positiva de qualquer tamanho, sem senha e sem trilha (o saldo para em zero,
  não fica negativo), e a baixa não limita as casas decimais. A entrada sem senha fechou nesta rodada; o
  zerar não.
- **A recusa com aviso da rodada 295 deixou de existir**: a baixa com a chave que outra loja usou agora
  desconta na própria loja. O alerta "baixa recusada" do Jarvas não vai mais aparecer por esse motivo.
- **A nova tentativa da devolução segue limitada a três**: um gravador futuro que trave o estoque fora da
  ordem do produto ainda pode, no pior caso, fazer a devolução falhar e a janela mandar conferir. Todo
  gravador novo de várias linhas do estoque deve travar na ordem do produto.
- **Abas abertas antes do deploy** ainda têm o recuo para a `entrada_estoque`; ele só disparava com o banco
  sem a `ajustar_estoque`, e depois da migration a caixa recebe a recusa da gestão nesse caminho.
- `src/test/mockApp.jsx` e `src/features/estoque/desktop/EstoqueView.test.jsx` (da rodada 330) ainda têm
  um `entradaEstoque` de mentira no contexto falso; não faz mal (ninguém o chama) e fica para quem mexer
  neles.

## Fora do território
Os cenários `20`, `102`, `107`, `172` e `174` são de rodadas antigas, mas provam as funções desta rodada: o
comportamento que eles cobravam (a caixa somando sem senha, a recusa da chave de outra loja, a nota caindo
em impasse) mudou por decisão do dono. Foram ajustados no mínimo, sem mudar o que provam do resto. Nenhum
arquivo das rodadas 330, 331, 332, 334, 335 e 336 foi tocado.
