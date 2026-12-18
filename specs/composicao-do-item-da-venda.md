# TD038, a composição do item da venda volta do banco

## 1. Escopo
Cancelar uma venda com combo de vários produtos ou com grupo de escolha passa a devolver ao estoque todos
os produtos que a venda tirou, e não só o principal. Na venda que já estava cancelada, a lista de produtos
a conferir passa a trazer todos eles, com o nome. Para isso cada item da venda guarda, numa coluna nova
(`venda_itens.composicao`), a parte do combo que a conta do estoque usa: os outros produtos do combo e as
escolhas, cada um com o produto, a quantidade e o nome. A gravação da venda manda essa composição, a
leitura (a carga do caixa e o tempo real) a devolve como o combo do item, e a conta da devolução
(`estoqueDaVenda`) passa a achar os mesmos produtos da baixa. Nada muda na tela: a janela de cancelar e os
avisos são os mesmos, só que completos.

## 2. Fora de escopo
- Recuperar a composição das vendas gravadas antes da 20270206: ela não ficou em lugar nenhum. Essas
  vendas continuam devolvendo só o principal, como hoje.
- Levar a devolução do estoque para dentro do banco, junto com a baixa (o outro caminho do TD038 e o
  TD037). A devolução continua no app, sem atomicidade.
- Subproduto de combo: não há entrada de subproduto no banco para devolver, e a composição não o guarda.
- Gravar composição na venda do delivery (decisão abaixo).
- A leitura da venda para reimprimir a NFC-e (`src/features/caixa/dados/vendasRepo.js`), que monta a DANFE
  e não usa o combo.
- Aplicar a migration no Supabase e atualizar backlog, notas de atualização e histórico do loop: ficam com
  o dono e com a integração da rodada.

## 3. Origem e decisões
- Rodada 206. Item TD038 de `docs/09_BACKLOG/tech-debt.md`, achado na revisão da rodada 205 e registrado
  como resíduo em `specs/cancelar-venda-com-autorizacao-no-servidor.md`. Pedido do dono no loop:
  "Continue". Desenho escolhido: a correção completa, por migration, segura em qualquer ordem de merge e
  de aplicação.
- Causa confirmada no código: a baixa (`useFinalizarPagamento`) e a devolução (`estoqueDaVendaComNomes`
  no `CaixaProvider`) usam a mesma conta, `estoqueDaVenda`, que lê `item.combo.produtos` e
  `item.combo.escolhas`. O `item.combo` existe só no carrinho; `mapearVendaParaLinhas` não o gravava, e
  `montarVendaLegada` não tinha de onde remontá-lo. O tempo real troca a cópia local pela relida segundos
  depois de gravar, então a venda na tela é quase sempre a relida.
- A composição guarda só o que a conta usa: `{ produtos: [{ id, quantidade, nome }], escolhas:
  [{ produtoId, qtd, nome }] }`, ou nula quando o item não tem nenhum dos dois. Preço, grupo e regra das
  escolhas ficam de fora (o preço do item já está gravado); o nome fica, porque é o que a lista a conferir
  mostra quando o produto saiu do cadastro.
- O banco aceita só objeto e até 16384 bytes no texto do jsonb. O app corta em 8192 bytes do JSON dele
  (`TETO_DA_COMPOSICAO_EM_BYTES`); o texto do jsonb tem um espaço depois de cada dois-pontos e de cada
  vírgula, e o dobro de folga garante que o que o app manda sempre cabe. Composição acima do teto do app
  vira nula: a venda nunca pode ser recusada por causa dela, e o item volta a se comportar como venda
  antiga. Cem escolhas de nome comum ficam em uns 5 mil bytes.
- A função `registrar_venda_completa` da 20270206 é a da 20270110 inteira, com a coluna a mais no INSERT
  dos itens. Assinatura, SECURITY INVOKER, search_path, a marca da venda em gravação (que trava item e
  pagamento novo em venda fechada) e as permissões ficam iguais; a guarda compara o texto.
- Delivery: `registrar_venda_delivery` também insere em `venda_itens`, e fica como está nesta rodada.
  Quando a rodada foi escrita, a venda do delivery não baixava estoque. A revisão do delivery, mesclada na
  main durante a integração (migrations 20270204 e 20270205 do delivery; por isso esta migration passou de
  20270204 para 20270206), faz a venda do delivery baixar o principal, os produtos do combo e as escolhas.
  Ela não grava a composição, então o cancelamento de uma venda do delivery com combo ou escolha devolve só
  o principal (TD039). A correção é a função do delivery gravar a composição a partir da mesma lista do
  estoque que ela já monta.
- Segurança: a coluna nova não abre nada. As regras de `venda_itens` são por linha (caixa, gerente e admin
  do próprio estabelecimento, com a RESTRICTIVE de isolamento por `tenant_atual_id()`), a RESTRICTIVE
  `venda_itens_sem_update` (20270109) recusa qualquer UPDATE de usuário comum, nesta coluna como nas
  outras, e a trava de filha nova recusa item novo em venda fechada. Uma composição forjada pelo caixa
  pela API não dá a ele nada que já não tenha: quem devolve o estoque é o app, pela `entrada_estoque`,
  que o caixa já chama.
- O nome de um produto do combo ou de uma escolha que saiu do cadastro vem da própria composição
  (`nomeDoProdutoNaVenda`). Sem isso, a lista a conferir diria "produto 102".
- O tratador do tempo real não mudou: com a composição na relida, trocar a cópia local por ela ficou
  inofensivo.

## 4. Arquivos afetados
- `supabase/migrations/20270206_composicao_do_item_da_venda.sql` (nova): a coluna, o CHECK em duas
  etapas, o comentário da coluna e `registrar_venda_completa` com a composição; termina no vigia.
- `supabase/schema.sql`: a coluna em `venda_itens`.
- `src/features/caixa/regras/composicaoDoItem.js` (novo): `composicaoDoItem`, `comboDaComposicao`,
  `nomeDoProdutoNaVenda` e `TETO_DA_COMPOSICAO_EM_BYTES`.
- `src/features/caixa/regras/vendas.js`: `mapearVendaParaLinhas` manda `composicao` em cada item;
  `montarVendaLegada` devolve `item.combo` a partir dela, e só quando há composição.
- `src/features/caixa/dados/vendas.js`: os itens são lidos com `composicao`, na carga
  (`listarItensDasVendas`) e no tempo real (`buscarVendaCompleta`), e relidos com as colunas de antes
  quando o banco recusa a coluna (42703 ou PGRST204).
- `src/context/CaixaProvider.jsx`: o nome da lista a conferir pela composição, e os comentários da
  devolução e de `estoqueDaVendaComNomes`, que diziam que a relida pegava só o principal.
- `scripts/cenarios-banco/97-composicao-do-item-da-venda.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a 20270206).
- Testes: `src/features/caixa/regras/composicaoDoItem.test.js` (novo),
  `src/features/caixa/dados/vendas.test.js` (novo), `src/lib/composicaoDoItemDaVendaSqlGuard.test.js`
  (novo), `src/features/caixa/regras/vendas.test.js`, `src/context/AppContext.vendaCancelamento.test.jsx`
  e `src/context/AppContext.offlinePontaAPonta.test.jsx`.
- `specs/cancelar-venda-com-autorizacao-no-servidor.md`: o resíduo do combo aponta para esta rodada.

## 5. Critérios de aceite
1. Cancelar uma venda relida do banco pelo tempo real, com combo de vários produtos e com escolha (e um
   combo flexível, só de escolhas), devolve ao estoque o principal, o outro produto do combo e cada
   escolha, na quantidade vendida. Prova: "devolve ao estoque o principal, o outro produto do combo e as
   escolhas" (`AppContext.vendaCancelamento.test.jsx`), que antes da correção caiu com só `["1", 1]`.
2. A venda da carga do caixa, relida ao abrir o app, também devolve todos, e a carga pede a composição.
   Prova: "a venda da carga do caixa, relida do banco ao abrir o app, também devolve todos os produtos".
3. Na venda que já estava cancelada, a lista a conferir traz todos os produtos, com o nome, e o aviso da
   janela os lista. Prova: "a venda que já estava cancelada pede para conferir todos os produtos, pelo
   nome".
4. Venda antiga, gravada sem a composição, continua devolvendo só o principal. Prova: "venda antiga,
   gravada sem a composição, continua devolvendo só o principal".
5. A gravação manda em cada item só o que a conta do estoque usa, ou nulo; a ida e a volta dão a mesma
   conta do estoque da venda. Prova: os testes de `composicaoDoItem.test.js` e "composição do item na ida
   e na volta (TD038)" em `vendas.test.js`.
6. A composição grande demais para o banco fica nula no app, e a venda segue. Prova: "composição grande
   demais para o banco fica de fora, para a venda nunca ser recusada por causa dela" e, na guarda, "o teto
   do banco cabe com folga o que o app manda".
7. Banco sem a 20270206: a leitura recusada com 42703 ou PGRST204 é refeita sem a coluna nova, e a venda
   chega só com o principal; outro erro volta como erro, sem segunda leitura. Prova: os testes de
   `src/features/caixa/dados/vendas.test.js`.
8. Banco sem a 20270206: a função da 20270110 ignora a chave a mais que o app manda e grava a venda inteira.
   Prova: bloco 3 do cenário 97 (a coluna é tirada e a 20270110 reaplicada numa transação desfeita no fim).
9. A venda feita sem internet leva o combo na fila e grava a composição quando a rede volta. Prova: "a
   venda com combo feita sem internet grava a composição do item quando a rede volta"
   (`AppContext.offlinePontaAPonta.test.jsx`).
10. No banco, a venda gravada pela função guarda a composição como o app mandou e a devolve; sem ela, a
    coluna fica nula. Prova: bloco 1 do cenário 97.
11. Composição que não é objeto, ou maior que 16384 bytes, é recusada, e a venda inteira não entra; a do
    tamanho que o app manda entra. Prova: bloco 2 do cenário 97.
12. Ninguém do app altera a composição gravada por UPDATE direto (nem as outras colunas do item), nem põe
    item novo com composição na venda fechada. Prova: bloco 4 do cenário 97.
13. Outro estabelecimento não lê a composição, e o visitante sem login não lê item de venda. Prova: bloco
    5 do cenário 97.
14. A função da 20270206 é a vigente e é a da 20270110 com só a coluna a mais (assinatura, SECURITY
    INVOKER, search_path, marca da venda em gravação, permissões); a migration não abre regra nem
    permissão, a trava de UPDATE continua, avisa o vigia e entra na reaplicação. Prova:
    `composicaoDoItemDaVendaSqlGuard.test.js`, com as provas da regex.
15. A 20270206 aplica duas vezes. Prova: "a migration 20270206_composicao_do_item_da_venda aplica de novo
    sem erro", no fim do `npm run cenarios-banco`.

Critérios da revisão independente (pontos menores, corrigidos na integração):

16. Quantidade que o JS escreve com expoente (1e21 ou mais, abaixo de 0,000001) ou infinita descarta a
    composição, e o item se comporta como venda antiga; assim o que o app manda cabe sempre no teto do
    banco. Prova: "composicaoDoItem, quantidade fora do que o banco escreve igual" em
    `composicaoDoItem.test.js`.
17. Combo cancelado dentro da comanda e combo flexível dão, depois da ida e da volta pelo JSON do banco, a
    mesma conta do estoque da venda. Prova: "combo cancelado dentro da comanda e combo flexível dão a mesma
    conta do estoque depois de relidos" em `vendas.test.js`.
18. Nenhuma migration posterior altera ou apaga a `registrar_venda_completa` por ALTER FUNCTION ou DROP
    FUNCTION. Prova: os dois testes novos da guarda, com a prova da regex.

## 6. Edge cases
- Ordem segura: o app funciona antes e depois da migration. Antes, a gravação manda a chave a mais e o
  banco a ignora (critério 8), e a leitura cai nas colunas de antes (critério 7); as vendas desse
  intervalo ficam sem composição e, no cancelamento, devolvem só o principal. Depois, toda venda nova
  grava a composição. Por isso o melhor é aplicar a migration logo depois do deploy.
- Vendas antigas, gravadas antes da 20270206: a composição nunca existiu no banco, e não há como
  recuperá-la. No cancelamento volta só o principal, como hoje, e a lista a conferir também só o traz.
- Venda feita sem internet: a fila guarda a venda inteira, com o combo de cada item, e a composição é
  montada na hora de gravar. Reenviada depois da migration, grava a composição, mesmo que tenha sido
  feita antes dela; reenviada antes, fica sem, como as outras vendas desse intervalo.
- Combo flexível (sem produto principal): o item não tem produto, e a composição guarda as escolhas.
- Item cancelado dentro da venda: guarda a composição como os outros, e a conta continua pulando o item
  cancelado, na baixa e na devolução.
- Produto do combo que saiu do cadastro: a devolução usa a quantidade vendida, em unidades, e o nome vem
  da composição.
- Comprovante reimpresso pelo Relatório: a venda relida passa a trazer as escolhas, e o papel volta a
  listar "2x Cheddar" embaixo do item, como no comprovante da hora da venda.
- Venda do delivery: não grava composição. Com a 20270205 do delivery, ela baixa o combo e as escolhas, e
  o cancelamento devolve só o principal; antes da 20270205 ela não baixava nada, e o cancelamento devolve o
  produto de cada linha, que nunca saiu. As duas coisas estão no TD039.

## 7. Aprovado sem ressalvas
Os 18 critérios em sim, lint sem erro, suíte verde, build limpo e os cenários de banco sem falha.

## Resultado do build (2026-12-18)
15 de 15 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no contexto, os três
cancelamentos de venda relida devolveram só `["1", 1]` e a lista a conferir veio só com o principal; a fila
offline gravou o item sem a composição; na leitura, a coluna não era pedida e não havia segunda leitura; na
gravação, o item não tinha `composicao`; a função pura e a guarda não existiam. Testes novos: 40 (11 da
função pura, 3 da ida e volta, 7 da leitura, 4 do cancelamento, 1 da fila offline e 14 da guarda), com dois
testes de `mapearVendaParaLinhas` ajustados para a chave nova; 23 conferências novas no cenário 97.
`npm run lint` sem erro; `npm test` 476 arquivos e 6606 testes, verde; `npm run build` limpo;
`npm run cenarios-banco` 281 conferências, 0 falhas, com a 20270206 aplicando duas vezes. Migration nova:
`20270206_composicao_do_item_da_venda.sql`, ainda não aplicada no Supabase.

## Revisão independente (2026-12-18)
Aprovado, com quatro pontos menores, corrigidos na integração:
1. Quantidade com expoente ou infinita descarta a composição (critério 16). Antes, uma quantidade absurda no
   cadastro do combo podia furar o teto do banco e fazer a venda inteira ser recusada.
2. Teste da ida e volta com combo cancelado dentro da comanda e combo flexível (critério 17). No combo
   flexível, os produtos fixos não baixam estoque na venda (a conta pula item sem id), e a relida dá o
   mesmo; só as escolhas baixam e voltam.
3. A guarda passou a recusar ALTER FUNCTION e DROP FUNCTION posteriores (critério 18).
4. O comentário da migration deixou de prometer que as duas etapas do CHECK evitam a trava da tabela.

Vistos falhando antes, pelo motivo certo: 3 casos de quantidade fora da faixa e o da ida e volta (este pelo
número escrito à mão no teste, que esperava o produto fixo do combo flexível; a conta da relida já batia
com a da venda).

## Pendências do dono
- Aplicar a 20270206 no Supabase logo depois do deploy do app. Enquanto ela não estiver lá, as vendas
  novas são gravadas sem a composição e, no cancelamento, devolvem só o principal, como hoje.
- TD039, venda do delivery no cancelamento: a anterior à 20270205 devolve o que nunca saiu; a posterior,
  com combo ou escolha, devolve só o principal enquanto a função do delivery não gravar a composição.
