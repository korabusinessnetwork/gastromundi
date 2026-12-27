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
  várias linhas, agora com uma pausa curta antes de tentar de novo (ver decisão 6). No ajuste da revisão, a
  planilha de estoque pela função de servidor `importar-dados`, que não passa pela `importar_estoque`,
  também passou a gravar os lotes na ordem do produto (seção "Ajuste da revisão", B-01).
- **TD037, a entrada sem senha só da gestão (decisão do dono de 26/12/2026).** A `entrada_estoque` passa a
  ser só do gerente e do administrador ativos neste estabelecimento, pelo cadastro de agora
  (`gestao_ativa_no_cadastro()`, `20270313`), como as outras funções da gestão; antes bastava o cargo do
  token (`caixa`, `gerente` ou `admin`), e a caixa somava no saldo sem senha e sem trilha. A pessoa com a
  permissão Estoque continua dando entrada pela tela de Estoque, com a senha e a trilha (`ajustar_estoque`).
  No app saiu a `entradaEstoque` do catálogo, a `entradaEstoqueNoBanco` dos dados e o recuo da
  `registrarEntradaNoEstoque` que caía na `entrada_estoque` quando o banco não tinha a `ajustar_estoque`.
  No ajuste da revisão, a nota fiscal também passou a conferir o cadastro logo no começo (a nota sem item
  vinculado do gerente desligado entrava), e as tabelas da nota ganharam as travas da gestão ativa (S-1).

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
3. **`tenant_id` obrigatório falha fechado, e o token sem estabelecimento é recusado com frase.** A
   primeira versão deste item dizia que a mensalidade recusava o token sem estabelecimento; não recusa:
   `assinatura_ativa(NULL)` é verdade (a `20270111` devolve verdade quando não acha a assinatura). Quem
   recusava era o que vinha depois, cada um com uma frase que não dizia o problema: na baixa, o gatilho das
   referências (`20270208`, "Esse item é de outro estabelecimento"); na baixa do subproduto, a coluna
   obrigatória nova (`23502`, "null value in column tenant_id"); na entrada, a conferência do cadastro. No
   ajuste da revisão (B-02), a `baixar_estoque`, a `baixar_estoque_subproduto` e a `entrada_estoque`
   recusam o token sem estabelecimento no primeiro `IF`, antes de qualquer gravação: "Este acesso não tem
   estabelecimento. Saia e entre de novo para mexer no estoque." (`42501`). A coluna obrigatória continua
   como a última barreira: nenhuma chave fica sem dono.
4. **A troca da chave trava a tabela** do jeito da `20270413`: pedido sem espera, com novas tentativas a
   cada 50 ms por até 3 segundos, e desistência sem mudar nada ("rode a migration de novo"). A conferência dos
   dados vem depois da trava, para nenhuma linha gravada no meio escapar dela.
5. **A ordem do produto é a mesma em todos os gravadores de várias linhas do estoque**: a devolução
   (`ORDER BY b.produto_id`), a baixa do delivery (produto e depois subproduto, por id) e agora a nota, a
   planilha pela `importar_estoque` e, desde o ajuste da revisão, a planilha pela função de servidor
   `importar-dados` (lotes de `upsert` na ordem do produto, `emOrdemDoProduto`). A nota só trava o estoque pela `entrada_estoque`, item por item, no laço que agora é ordenado;
   a nota, os itens e o histórico gravados antes não travam o estoque. A planilha travava e gravava no mesmo
   laço da conferência: foi separada em dois passos para a recusa de uma linha ruim continuar vindo antes
   de qualquer gravação, como antes.
6. **A pausa antes da nova tentativa da devolução.** O cenário 202 (bloco 11) mostrou que a nova tentativa
   imediata pegava de volta a linha que acabara de soltar antes que a outra gravação, acordada pela soltura,
   a pegasse: as duas voltavam ao mesmo impasse (duas quedas na mesma devolução numa rodada, e a outra
   gravação derrubada no lugar dela em outra). Com a pausa de 50 ms (100 ms na terceira), a outra gravação
   passa e a devolução entra na segunda tentativa. A primeira versão desta decisão dizia que, depois do
   TD090, nenhum gravador do app travava o estoque fora da ordem do produto; a revisão achou um (B-01): a
   planilha de estoque pela função de servidor `importar-dados` gravava cada lote com um `upsert` na ordem
   da planilha. O ajuste põe os lotes na ordem do produto, mas a função de servidor só vai para produção com
   o ok do dono (seção 7): até lá, a planilha por esse caminho ainda pode cair em impasse com a devolução, e
   a nova tentativa da devolução é a defesa que cobre isso.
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
- `scripts/cenarios-banco/202-estoque-chave-por-loja-e-importacoes-em-ordem.sql` (novo): 52 conferências,
  mais 26 no ajuste da revisão (blocos 12 a 15).
- `supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql` (novo no ajuste da revisão): o voltar atrás,
  numa execução só no SQL Editor.
- `supabase/functions/importar-dados/index.ts` e `src/features/importacao/regras/plano.js` (ajuste da
  revisão): a planilha de estoque da função de servidor grava os lotes na ordem do produto
  (`emOrdemDoProduto`, com teste em `plano.test.js`).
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
- `src/features/estoque/regras/estoqueChavePorLojaSqlGuard.test.js` (nova guarda, 14 testes, mais 16 no
  ajuste da revisão).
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
14. **A nota fiscal do gerente ativo continua somando, com ou sem item vinculado; a do gerente desligado,
    com o token ainda valendo, é recusada inteira, com ou sem item vinculado, antes de gravar a nota, com a
    frase "Só o gerente ou o administrador lança a nota fiscal de entrada."; e ele também não grava, muda
    nem apaga nada direto em `notas_fiscais`, `notas_fiscais_itens` e `estoque_entradas`.** A primeira
    versão deste critério dizia isso, mas só valia para a nota com item vinculado: a sem item entrava (S-1,
    corrigido no ajuste da revisão). Prova: cenário 202, blocos 8 e 13, e cenário 20; guarda.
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
- **Token sem estabelecimento** (ou com o estabelecimento ilegível, que vale como sem): a baixa, a baixa do
  subproduto e a entrada recusam no primeiro `IF`, com "Este acesso não tem estabelecimento. Saia e entre
  de novo para mexer no estoque.", antes de gravar qualquer coisa. A mensalidade não recusa esse token
  (`assinatura_ativa(NULL)` é verdade); se algum outro caminho chegasse à chave, a coluna obrigatória
  recusa a linha sem estabelecimento (`23502`).
- **A nota sem item vinculado do gerente desligado**: recusada inteira, como a com item.
- **O lote da planilha pela função de servidor com o mesmo produto duas vezes**: a ordem do produto mantém
  a da planilha dentro do mesmo produto (a ordenação é estável), como antes.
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
2. **Depois, a migration**, só com o ok do dono, inteira no SQL Editor, **fora do horário de movimento**,
   como a `20270412` (em produção, a última baixa é de 10/08/2026). Ela confere a tabela e desiste sem mudar
   nada se achar linha sem estabelecimento ou chave repetida no mesmo estabelecimento.
   **O que acontece com a baixa que começa durante ela**: do começo da migration até o `COMMIT`, a tabela
   das baixas e as três tabelas da nota ficam só para ela (`ACCESS EXCLUSIVE`). A `baixar_estoque` (ou a do
   subproduto) que começa nesse intervalo já leva o corpo de antes, com `ON CONFLICT (op_id)`, espera a
   tabela e, depois do `COMMIT`, falha ("there is no unique or exclusion constraint matching the ON
   CONFLICT specification"), porque a chave `(op_id)` não existe mais. A venda fica gravada; a baixa daquela
   venda se perde. Não volta sozinha (o app só guarda para tentar de novo o que falhou por falta de
   internet), mas não some calada: o app desfaz o desconto da tela, registra a falha e abre o alerta do
   Jarvas "Estoque não descontado: <produto>", com a quantidade, para o gestor conferir a contagem.
   **Conferência depois de aplicar, só lendo** (troque a hora pela do `COMMIT`; um alerta já aberto do mesmo
   produto recebe a falha nova sem criar outra linha, por isso os abertos também entram):
   ```sql
   SELECT tenant_id, titulo, status, created_at, origem -> 'dados' ->> 'erro' AS erro
     FROM public.jarvas_insights
    WHERE modulo = 'estoque'
      AND origem ->> 'chave' LIKE 'estoque:baixa-falhou:%'
      AND (created_at >= '2027-01-01 03:00:00+00' OR status IN ('novo', 'lido'))
    ORDER BY created_at;
   ```
   **O que acontece com o cancelamento que começa durante ela** (ajuste da revisão da integração,
   27/12/2026): a `cancelar_venda_devolvendo_estoque` cancela a venda e
   chama a `estoque_devolver_da_venda` de antes, que grava as marcas `baixa_cancelada` com `ON CONFLICT
   (op_id)`, espera a tabela e, depois do `COMMIT`, falha do mesmo jeito (`42P10`). A falha da devolução não
   desfaz o cancelamento (20270412): a venda fica cancelada, nada volta ao estoque e a marca não fica, e a
   baixa da fila sem internet que chegar depois com a chave da venda desconta. O app mostra a janela "Venda
   cancelada" mandando conferir os produtos e manda o código do erro para o registro de erros da equipe; não
   há alerta do Jarvas. **Os cancelamentos desse intervalo, só lendo** (troque as horas pelas do começo da
   migration, com uns minutos de folga antes, e do `COMMIT`; também aparece a venda do balcão ou do celular que
   não tinha o que devolver: a baixa que não tirou nada, porque o saldo já estava em zero, a baixa de antes da `20270412`, o
   produto sem linha de estoque e a venda sem produto; a venda sem baixa nenhuma não aparece, porque a marca
   dela entra sem conflito, e a venda do delivery também não aparece por engano, porque a marca dela leva a chave
   `venda:` e a baixa do delivery, `delivery:`; o gestor confere cada uma pela contagem):
   ```sql
   SELECT v.tenant_id, v.id AS venda_id, v.cancelada_em
     FROM public.vendas v
    WHERE v.cancelada
      AND v.cancelada_em BETWEEN '2027-01-01 02:55:00+00' AND '2027-01-01 03:00:00+00'
      AND NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas b
                       WHERE b.tenant_id = v.tenant_id
                         AND b.venda_id = v.id
                         AND b.tipo IN ('devolucao', 'baixa_cancelada'))
    ORDER BY v.cancelada_em;
   ```
   (`cancelada_em` é a hora do começo da transação do cancelamento, que pode ser um pouco antes de ele
   chegar à tabela das baixas: daí a folga.)
   **Por que não há proteção no banco para esse intervalo**: o único jeito de o corpo de antes não falhar
   seria manter um índice único só em `op_id` durante a troca, e isso é a unicidade comum a todos os
   estabelecimentos, o defeito do TD085, e não fica. Uma ponte em duas migrations (primeiro os corpos com
   `ON CONFLICT ON CONSTRAINT estoque_baixas_aplicadas_pkey`, que vale para a chave velha e para a nova,
   depois a troca) evitaria a perda, e foi descartada pelo custo: são duas aplicações em produção, os corpos
   que gravam na tabela das baixas reescritos duas vezes, e a guarda e os cenários do estado do meio, para
   proteger o intervalo da aplicação, que já é fora do horário de movimento (em produção, a última baixa é
   de 10/08/2026). A primeira versão deste item dava outro motivo, que não é verdade: que entre as duas
   aplicações a baixa com a chave de outra loja seria ignorada calada, porque a recusa da rodada 295 sairia
   na primeira parte. Nada obriga a primeira parte a tirar a recusa: ela trocaria só a cláusula do conflito,
   a recusa (o `IF EXISTS` depois do `NOT FOUND`) ficaria, e com a chave `(op_id)` ainda valendo tudo
   funcionaria como hoje. Fica a janela fora do horário de movimento, o alerta, a janela de conferir e as
   duas consultas.
3. **A função de servidor `importar-dados`** (a planilha de estoque em lotes na ordem do produto, B-01) vai
   para produção só com o ok do dono, antes ou depois da migration: ela não depende da migration nem a
   migration dela. Até lá, a planilha por esse caminho (a importação de dados do Console) ainda grava os
   lotes na ordem da planilha e pode cair em impasse com a devolução de um cancelamento ao mesmo tempo; a
   nova tentativa da devolução (decisão 6) é a defesa nesse meio tempo.
4. **Na ordem inversa** nada da tela quebra: o app de antes só chamava a `entrada_estoque` quando o banco não
   tinha a `ajustar_estoque`.
5. **Conferência em produção, só lendo**: a chave primária `(tenant_id, op_id)`, `tenant_id` obrigatório, as
   10 linhas de antes ainda lá, a definição da `entrada_estoque` e da `importar_nota_fiscal` com a
   `gestao_ativa_no_cadastro()`, as três funções com a recusa do token sem estabelecimento, e as nove travas
   `*_so_gestao_ativa` em `pg_policies`.
6. **Para voltar atrás**: `supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql`, só com o ok do dono,
   inteiro no SQL Editor, **numa execução só** (o `BEGIN` e o `COMMIT` são dele: tudo ou nada), também fora
   do horário de movimento. Na ordem: confere que nenhuma chave está em dois estabelecimentos (se estiver,
   desiste sem mudar nada e diz quantas); cria um índice único só em `op_id` ao lado da chave nova, para os
   dois tipos de corpo funcionarem durante a troca; reaplica os corpos de antes (as duas baixas e a
   devolução da `20270412`, a `entrada_estoque` da `20270216`, a `importar_estoque` da `20270211` e a
   `importar_nota_fiscal` da `20261124`) e tira as travas das tabelas da nota; e só então troca a chave de
   volta para `(op_id)`, usando aquele índice. `tenant_id` obrigatório fica. As chaves que estão em dois
   estabelecimentos, se o roteiro desistir por elas, aparecem com:
   ```sql
   SELECT op_id, array_agg(DISTINCT tenant_id) AS estabelecimentos, count(*) AS linhas
     FROM public.estoque_baixas_aplicadas
    GROUP BY op_id
   HAVING count(DISTINCT tenant_id) > 1;
   ```
   A primeira versão deste item (reaplicar as funções da `20270412` e depois trocar a chave) parava a baixa
   de todas as lojas no meio do caminho: entre os dois passos, o corpo de antes (`ON CONFLICT (op_id)`) não
   tinha índice que casasse com a chave nova (A-1, cenário 202, bloco 15).
   Na volta, o intervalo é o mesmo ao contrário: a baixa e o cancelamento que começarem durante o roteiro
   levam o corpo da `20270512` (`ON CONFLICT (tenant_id, op_id)`), esperam e falham depois do `COMMIT`,
   porque a chave `(tenant_id, op_id)` sai na troca do fim. A baixa vira o alerta "Estoque não descontado",
   e o cancelamento fica cancelado sem devolver, sem marca e com a janela de conferir. As duas consultas
   do item 2 servem também aqui, com as horas do roteiro.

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

## Ajuste da revisão (26/12/2026)
A revisão da rodada achou cinco pontos; os cinco foram conferidos no código e são de verdade. Cada um foi
visto falhando antes da correção (cenário ou teste), pelo motivo certo.

- **A-1 (média), o voltar atrás parava a baixa de todas as lojas.** O roteiro de antes (seção 7, item 6, e
  cabeçalho da migration) reaplicava a `20270412` com a chave nova no lugar: o `ON CONFLICT (op_id)` do
  corpo de antes não tinha índice que casasse, e toda baixa falhava até a chave ser trocada. Agora o voltar
  atrás é o roteiro `supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql`, uma execução só no SQL
  Editor, numa transação, na ordem pedida: confere a mesma chave em dois estabelecimentos (desiste com a
  frase e a contagem), cria o índice único só em `op_id` ao lado da chave nova, reaplica os corpos de antes
  (copiados letra por letra das migrations de origem, e a guarda confere a cópia) e tira as travas das
  tabelas da nota, e só então troca a chave, usando aquele índice como a chave primária. Ele não é uma
  migration: fica em `supabase/ops/`, com os outros roteiros manuais, e não entra na montagem do banco.
- **Menor, a baixa que começa durante a migration se perde.** Dito no cabeçalho da migration e na seção 7,
  item 2: aplicar fora do horário de movimento; a baixa daquele intervalo vira o alerta "Estoque não
  descontado" do Jarvas (o app não tenta de novo sozinho, só o que falhou por falta de internet); e a
  conferência só lendo depois de aplicar. A unicidade comum da chave sozinha não foi mantida (é o defeito do
  TD085); a ponte em duas migrations foi pesada e descartada (seção 7, item 2).
- **S-1 (baixa), a nota sem item vinculado do gerente desligado entrava.** A `importar_nota_fiscal` confere
  o cadastro (`gestao_ativa_no_cadastro() IS NOT TRUE`) no primeiro `IF`, antes de gravar a nota, com a
  frase "Só o gerente ou o administrador lança a nota fiscal de entrada." e o código `42501`, que a tela da
  nota já traduz ("seu usuário não pode importar notas"). A gravação direta pela API nas três tabelas da
  nota também fechou, na mesma migration, porque a mudança é pequena e segura: três travas RESTRICTIVE em
  cada tabela (criar, mudar, apagar) com `gestao_ativa_no_cadastro()`, como a `20270331` fez no cardápio;
  as regras de antes não mudam, a leitura não muda, o app não grava nelas direto, e o servidor, as funções
  do dono do banco e a exclusão em cascata não passam pela RLS. O super-admin não ganhou exceção: as regras
  de antes já não o deixavam gravar nelas (são do token de gerente ou administrador).
- **B-01 (baixa), a planilha da função de servidor gravava fora da ordem do produto.** A `importar-dados`
  grava a planilha de estoque em lotes de `upsert` pela chave de servidor, sem passar pela
  `importar_estoque`, e os lotes saíam na ordem da planilha. Agora saem na ordem do produto
  (`emOrdemDoProduto`, em `src/features/importacao/regras/plano.js`, função pura com teste; o plano em si
  continua na ordem da planilha, que é a da prévia). A decisão 6 dizia "nenhum gravador do app"; foi
  corrigida, como a decisão 5 e o `ESTOQUE.md`. A função de servidor só vai para produção com o ok do dono
  (seção 7, item 3).
- **B-02 (baixa), a mensalidade não recusa o token sem estabelecimento.** `assinatura_ativa(NULL)` é
  verdade. A decisão 3 e o caso de borda foram corrigidos, e as três funções recusam o token sem
  estabelecimento no primeiro `IF`, com a frase (decisão 3).
- **Fora do ajuste, de propósito**: `src/test/mockApp.jsx` e `EstoqueView.test.jsx` (rodada 330) continuam
  com o `entradaEstoque` de mentira, como pedido.

### Critérios do ajuste
17. **O voltar atrás é uma execução só, numa transação, e a baixa funciona depois dele.** Com a mesma chave
    em dois estabelecimentos ele desiste, diz quantas são e nada muda (chave, funções e índices como
    estavam); sem ela, a chave volta a ser `(op_id)`, as seis funções voltam ao corpo de antes, as travas
    das tabelas da nota saem, a baixa nova desconta, a repetida não desconta de novo, a baixa gravada antes
    com a chave por estabelecimento continua valendo uma vez só, a recusa da chave de outra loja volta, e o
    cancelamento devolve. Prova: cenário 202, bloco 15, com o roteiro lido do arquivo (a primeira conferência
    do bloco mostra o defeito do roteiro antigo: "42P10 there is no unique or exclusion constraint matching
    the ON CONFLICT specification"); guarda (o `BEGIN` e o `COMMIT` únicos, a ordem dos quatro passos e os
    corpos iguais aos das migrations de origem). Visto falhando antes: o bloco 15 sem o roteiro ("could not
    open file ... VOLTAR_20270512_estoque_chave_por_loja.sql") e 4 testes da guarda.
18. **A janela da migration está dita**: aplicar fora do horário de movimento, o que acontece com a baixa
    que começa durante ela (o alerta "Estoque não descontado") e a conferência só lendo. Prova: guarda (o
    cabeçalho da migration) e seção 7, item 2. Visto falhando antes: o teste da guarda.
19. **A nota fiscal do gerente desligado é recusada inteira, com ou sem item vinculado, e ele não grava
    direto nas tabelas da nota.** Prova: cenário 202, bloco 13 (a nota sem item e a com item recusadas com a
    frase; a gravação direta em `notas_fiscais`, `notas_fiscais_itens` e `estoque_entradas` recusada pela
    RLS; mudar e apagar não alcançam nenhuma linha; a caixa recebe a mesma frase; o gerente ativo continua
    lançando as duas e gravando direto como antes; as nove travas no catálogo); guarda (o cadastro no
    primeiro `IF`, a função com o acesso de quem chama, as nove travas); critério 14. Visto falhando antes:
    "FALHOU: ... a nota sem item vinculado do gerente desligado ... é recusada inteira (antes entrava)"; antes
    da correção, o gerente desligado também gravava e apagava direto.
20. **A planilha de estoque da função de servidor grava os lotes na ordem do produto e não cai em impasse
    com a devolução.** Prova: `plano.test.js` (a ordem pelo número do produto, mesmo com o id em texto;
    estável no mesmo produto; não muda o plano; lista vazia); guarda (a função monta os lotes com
    `emOrdemDoProduto` e não fatia mais o plano na ordem da planilha); cenário 202, bloco 12 (o lote como o
    PostgREST o grava, chegando no meio da devolução: entra inteiro, a venda é cancelada e o contador de
    impasses não sobe). Visto falhando antes: os testes do `plano.test.js` e da guarda; e o bloco 12 com o
    lote na ordem da planilha [Molho, Coca], com "deadlock detected".
21. **O token sem estabelecimento é recusado com a frase na baixa, na baixa do subproduto e na entrada,
    antes de qualquer gravação.** Prova: cenário 202, bloco 14 (também com o estabelecimento ilegível; o
    saldo não muda e nenhuma chave fica gravada); guarda (o primeiro `IF` das três); conferência final da
    migration. Visto falhando antes: a baixa recusada com "Esse item é de outro estabelecimento e não pode
    ser usado aqui.", a do subproduto com "null value in column tenant_id" (`23502`) e a entrada com a frase
    da gestão.

### Resultado do ajuste (26/12/2026)
21 de 21 critérios em sim (os 16 de antes, com o 14 corrigido, e os 5 do ajuste). Vistos falhando antes,
pelo motivo certo: no vitest, 22 testes novos (16 da guarda e 6 do `plano.test.js`), todos vermelhos antes
da correção (a `emOrdemDoProduto` que não existia, os primeiros `IF` sem o estabelecimento e sem o
cadastro, as travas que faltavam, a função de servidor sem a ordem, o roteiro de voltar atrás que não
existia, o cabeçalho sem a janela); no cenário 202, os blocos 13 e 14 contra a migration de antes
("FALHOU: ... a nota sem item vinculado do gerente desligado ...", "FALHOU: ... a baixa com o token sem
estabelecimento ...", com a numeração de antes de o bloco 12 entrar), o bloco 15 sem o roteiro, e o bloco 12 com o lote na ordem da planilha ("deadlock
detected"). A guarda da `20270331` (`cardapioEFiscalSoGestaoAtivaSqlGuard`) acusou as travas novas com o
mesmo final de nome, como fez com a `20270421` e a `20270502`: conferido que elas são de outras tabelas, a
`20270512` entrou na lista das conferidas dela.
Testes novos: 22 no vitest e 26 conferências no cenário 202 (78 no total).
`npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 3893 conferências, 0 falhas, com a
migration aplicando duas vezes. `npm test`: 13846 de 13848 verdes na rodada inteira; as 2 falhas foram a
guarda da `20270331` (corrigida, acima) e um tempo esgotado de 5 segundos no `manuaisRotulosGuard`, arquivo
que esta rodada não toca, que passa inteiro rodado de novo sozinho, no tempo de sempre.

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
  gravador novo de várias linhas do estoque deve travar na ordem do produto. Até a função de servidor
  `importar-dados` ir para produção (com o ok do dono), a planilha por ela é um desses gravadores.
- **A baixa que começar durante a migration (ou durante o voltar atrás) se perde** e vira o alerta "Estoque
  não descontado"; o cancelamento que começar nesse intervalo fica cancelado sem devolver o estoque e sem a
  marca, com a janela mandando conferir e sem alerta do Jarvas. Por isso os dois são aplicados fora do
  horário de movimento, com as duas consultas só lendo depois (seção 7, itens 2 e 6).
- **O voltar atrás copia os corpos de antes**: se outra migration redefinir alguma das seis funções depois
  da `20270512`, o roteiro `supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql` precisa ser refeito com
  o corpo dela (está dito no cabeçalho dele).
- **Abas abertas antes do deploy** ainda têm o recuo para a `entrada_estoque`; ele só disparava com o banco
  sem a `ajustar_estoque`, e depois da migration a caixa recebe a recusa da gestão nesse caminho.
- `src/test/mockApp.jsx` e `src/features/estoque/desktop/EstoqueView.test.jsx` (da rodada 330) ainda têm
  um `entradaEstoque` de mentira no contexto falso; não faz mal (ninguém o chama) e fica para quem mexer
  neles. **Resolvido na integração de 27/12**: os dois mocks saíram no ajuste do código da integração
  (`git grep entradaEstoque src` só acha `AppContext.estoqueComAutorizacao.test.jsx`, que confere que a função
  não existe mais no catálogo).

## Fora do território
Os cenários `20`, `102`, `107`, `172` e `174` são de rodadas antigas, mas provam as funções desta rodada: o
comportamento que eles cobravam (a caixa somando sem senha, a recusa da chave de outra loja, a nota caindo
em impasse) mudou por decisão do dono. Foram ajustados no mínimo, sem mudar o que provam do resto. Nenhum
arquivo das rodadas 330, 331, 332, 334, 335 e 336 foi tocado.
No ajuste da revisão, uma linha fora do território: a `20270512` entrou na lista das migrations conferidas
de `src/lib/cardapioEFiscalSoGestaoAtivaSqlGuard.test.js` (rodada 290), como a `20270421` e a `20270502`
entraram antes. As travas novas das tabelas da nota têm o mesmo final de nome das da `20270331`, e a busca
dessa guarda acha qualquer `DROP POLICY` com esse final; elas são de outras tabelas e não tocam nas da
`20270331`, e a `estoqueChavePorLojaSqlGuard` cobra as delas. O `supabase/ops/README.md` (arquivo
compartilhado) não foi mexido: o roteiro novo está citado na migration, no spec, no `ESTOQUE.md` e no
`schema.sql`; pôr na lista do README fica para quem integra (feito no ajuste da revisão da integração, abaixo).

## Ajuste da revisão da integração, documentos (27/12/2026)
Pontos da revisão final da integração das rodadas 330 a 336 que tocam esta rodada, conferidos no código antes de mexer.
Só documentos e comentários: nenhuma linha de SQL executável mudou na `20270512` nem no roteiro de voltar atrás
(`git diff` só com linhas de comentário nos dois).

- **O cancelamento que começa na janela também quebra** (ponto 11). Conferido no código: a
  `cancelar_venda_devolvendo_estoque` (20270412, seção 4) cancela a venda pela `cancelar_venda_fechada`
  (`cancelada_em = now()`) e só depois chama a `estoque_devolver_da_venda`, dentro de um `BEGIN ... EXCEPTION WHEN
  others` que responde `{"falhou": true, "codigo": SQLSTATE}` sem desfazer o cancelamento. A devolução de antes grava as
  marcas `baixa_cancelada` com `ON CONFLICT (op_id) DO NOTHING` (20270412, antes do laço das tentativas), e a da
  `20270512` com `ON CONFLICT (tenant_id, op_id) DO NOTHING`; a `20270512` e o roteiro de voltar atrás travam a tabela
  das baixas em `ACCESS EXCLUSIVE` e trocam a chave, então o cancelamento que chega à marca durante um deles espera e,
  depois do `COMMIT`, cai em `42P10`, como a baixa. No app, `lerDevolucaoDaVenda` põe os produtos da venda em
  "conferir" quando a resposta traz `falhou`, e o `CaixaProvider` manda o código ao registro de erros da equipe; não
  abre alerta do Jarvas. O cabeçalho da `20270512` (QUANDO APLICAR), o do roteiro (COMO USAR, item 2) e a seção 7
  (itens 2 e 6) dizem isso, e o item 2 tem a consulta só lendo dos cancelamentos do intervalo.
- **O motivo para não fazer a ponte em duas migrations estava errado** (ponto 11). A seção 7, item 2, dizia que entre
  as duas aplicações a baixa com a chave de outra loja seria ignorada calada, porque a recusa da rodada 295 sairia na
  primeira parte. Nada obriga isso: na `20270412`, a recusa é o `IF EXISTS` depois do `NOT FOUND`, separado da
  cláusula do conflito, e a primeira parte da ponte trocaria só a cláusula. O motivo de verdade é o custo (duas
  aplicações, os corpos reescritos duas vezes, a guarda e os cenários do estado do meio) para um intervalo que já é
  fora do horário de movimento. Corrigido na seção 7, item 2.
- **O README de `supabase/ops/`** (ponto 2) ganhou a linha do roteiro de voltar atrás e a regra de que a volta feita
  à mão termina com `SELECT public.vigia_aceitar('volta_<migration>');`. O roteiro já termina com o aceite dele
  (`voltar_20270512_estoque_chave_por_loja`).
- **Corrigido onde o ajuste tornou falso ou incompleto:** os resíduos (a baixa e o cancelamento do intervalo) e a
  seção Fora do território (o README não fica mais para quem integra). O critério 18 continua verdadeiro (fala da
  baixa); o 22 cobre o cancelamento.

### Critérios do ajuste da revisão da integração
22. **A janela da migration e a do voltar atrás dizem o que acontece com o cancelamento que começa nelas, com a
    consulta só lendo que os lista.** Prova: o cabeçalho da `20270512` e o do roteiro citam a `baixa_cancelada`, o
    `42P10` e o spec; a seção 7, item 2, tem a consulta com `b.tipo IN ('devolucao', 'baixa_cancelada')`; o item 6
    manda usar as duas consultas na volta; `estoqueChavePorLojaSqlGuard.test.js` continua verde (o cabeçalho ainda
    diz "fora do horário de movimento" e "Estoque não descontado", o roteiro continua com um `BEGIN` e um `COMMIT`, e
    os corpos copiados continuam iguais aos de origem). Visto antes: as três conferências de texto em "NAO".
23. **O motivo para descartar a ponte é o verdadeiro.** Prova: seção 7, item 2, e a `20270412`
    (`baixar_estoque`: a recusa da rodada 295 vem no `IF NOT FOUND`, depois do `INSERT ... ON CONFLICT (op_id)`).
    Visto antes: o motivo de antes (a recusa da rodada 295 saindo na primeira parte da ponte) no spec.
24. **O README de `supabase/ops/` lista o roteiro de voltar atrás e diz como terminar a volta feita à mão.** Prova:
    `supabase/ops/README.md`, a linha de `VOLTAR_20270512_estoque_chave_por_loja.sql` e a regra do vigia. Visto
    antes: as duas conferências de texto em "NAO".
