# Combo de montar sem opção sai de venda, e o combo sem principal baixa os outros produtos (rodada 331)

## 1. Escopo
Duas sobras da rodada 296 (`specs/combo-so-de-escolhas.md`, seção Resíduos), TD087 e TD088.

**TD087.** O combo de montar (nada fixo: sem produto principal, sem outro produto e sem subproduto, só
escolhas) cuja escolha obrigatória ficou sem nenhuma opção à venda continuava no cardápio online e só era
recusado no envio do pedido. Passa a sair de venda, no site e no PDV, pela mesma regra do salvar
(`src/features/cardapio/regras/composicaoDoCombo.js`): sem nada fixo, o combo só vale se alguma escolha
obrigatória (mínimo 1 ou mais) tem ao menos uma opção à venda agora. Chegam a esse estado: as opções
pausadas no site, que acabaram na cozinha, desligadas na escolha ou desativadas no cadastro; a categoria da
escolha sem produto no cardápio (ou de uso interno); o produto que era a única opção excluído do cadastro; e
o combo vazio gravado antes da 20270413 (aplicada em produção em 26/12).
- No banco, `combo_indisponivel` ganha essa condição (migration 20270510), e quem a lê vale sozinho:
  `cardapio_publico` tira o combo da vitrine, `criar_pedido_delivery` recusa pelo nome e
  `delivery_em_falta` lista o combo no pedido agendado.
- Na aba Cardápio do Delivery, o cartão do combo fora do site diz o porquê e o que fazer (frases na seção 11).
- No PDV (salão e balcão, `ProductGrid`), o cartão do combo trava e diz o porquê no lugar do preço: "Combo
  incompleto" quando o motivo é o cadastro, "Sem opção agora" quando é o que está à venda (seção 11).
- No pedido da mesa lançado pela Frente de Caixa, o combo que a grade trava fica de fora, com a frase (seção 11).

**TD088.** O combo sem principal não baixava os outros produtos fixos dele: o PDV
(`estoqueDaVenda`) filtrava os itens pelo id do principal, e o delivery (`delivery_baixas_da_venda`) só
baixava os outros produtos no item com produto ou principal. Os dois passam a baixá-los, junto das escolhas
e dos subprodutos, sem baixar duas vezes o que já baixava. O PDV também passa a baixar os subprodutos do
combo sem principal (mesma causa; o delivery já baixava). O cancelamento continua devolvendo só o que saiu.

## 2. Fora de escopo
- O combo **com** alguma coisa fixa cuja escolha obrigatória fica sem opção, e o produto com escolha
  obrigatória sem opção: continuam na vitrine com a escolha vazia, e o pedido segue recusado pelo laço das
  escolhas, como hoje (resíduo, seção 9).
- O cardápio da mesa (QR na mesa, `itens_do_salao`, 20270501) não usa `combo_indisponivel` (resíduo): a página
  da mesa ainda mostra o combo de montar sem opção. Quando a equipe lança o pedido pela Frente de Caixa, a regra
  da grade vale (ajuste da revisão, seção 11).
- Corrigir vendas antigas: o que não saiu não volta, e nada entra sozinho.
- `src/types/database.ts` (a integração regenera), `supabase/schema.sql` (nota da integração), notas de
  atualização, backlog e histórico do loop.
- Aplicar a migration: só com o ok do dono.

## 3. Decisões
1. **Uma regra, três lugares.** `comboDeMontarSemOpcao(combo, grupos, temOpcaoAgora)` em
   `composicaoDoCombo.js` é a regra do salvar (`recusaDoCombo`) com a disponibilidade de agora no lugar do
   cadastro: sem nada fixo, alguma escolha com `minimo >= 1` e opção à venda. Quem chama diz o que é
   "opção à venda" no seu canal: o banco usa `montar_grupo_escolha_delivery` (as opções que a vitrine
   mostra), o painel do delivery espelha essa função sobre o catálogo e as linhas do delivery, e o PDV usa
   `resolverOpcoes` (as opções que a janela de escolhas mostra). Assim o PDV trava exatamente quando a
   janela abriria com "Nenhuma opção disponível.", e o site, exatamente quando a vitrine mostraria a escolha
   vazia.
2. **Só o combo sem nada fixo.** O combo com principal, outro produto ou subproduto não entra na regra nova
   (o pedido do task: "um combo sem nada fixo é válido se ao menos uma escolha obrigatória garante alguma
   opção disponível"). Estender ao combo com algo fixo mudaria a vitrine de combos que hoje vendem bem com
   uma escolha opcional vazia; fica como resíduo.
3. **`combo_indisponivel` parte da 20270307** (a última definição, conferida com `git grep`) com uma
   condição a mais, um `OR EXISTS` do combo sem nada fixo e sem escolha obrigatória com
   `jsonb_array_length(montar_grupo_escolha_delivery(...) -> 'itens') > 0`. Continua `SECURITY DEFINER`,
   `STABLE`, `search_path` fixo, fail-closed e fechada a PUBLIC, anon e authenticated. Usar a
   `montar_grupo_escolha_delivery` em vez de repetir o filtro garante que a vitrine e a regra não divergem
   (pausada no site, acabou, desligada, desativada, outra loja, categoria interna).
4. **`delivery_baixas_da_venda` parte da 20270306** (a única) sem o `l.principal IS NOT NULL` dos outros
   produtos. A conta continua pura, `IMMUTABLE`, como quem chama, com um total por produto (`GROUP BY id`):
   o produto fixo no combo, escolhido e vendido avulso sai numa baixa só, com a soma, pela chave
   `md5('delivery:' || venda || ':produto:' || id)`. A `registrar_venda_delivery` já mandava `produtos` em
   todo combo, com ou sem principal, e não muda.
5. **A migration redefine só essas duas funções.** `cardapio_publico`, `criar_pedido_delivery` e
   `delivery_em_falta` passam a valer sozinhas por lerem `combo_indisponivel`; a devolução
   (`estoque_devolver_da_venda`, 20270412) acha a baixa pela chave em todo produto da loja e devolve só o
   que saiu, então também não muda.
6. **No PDV, a conta continua uma só.** `estoqueDaVenda` passa os itens não cancelados inteiros para
   `calcularBaixasProdutosCombo` (antes, só os com id), e `subprodutosDaVenda` (nova, no mesmo arquivo) dá
   os subprodutos de todos os itens não cancelados. `useFinalizarPagamento` e `baixasDaVendaDelivery` usam
   as duas; o cancelamento (`CaixaProvider`) usa `estoqueDaVenda`, então devolve pela mesma conta.
7. **Os motivos na aba Cardápio do Delivery** (frases do dia a dia, sem travessão): primeiro o cadastro
   ("Complete este combo em Cadastro Produtos, aba Combos."), depois o que está à venda agora, cada um
   dizendo o que fazer. As frases estão na seção 11 (o ajuste da revisão trocou o "Cadastro de Combos",
   que não existe no menu, e deu ação e opções à frase do sem opção agora) e na seção 12 (a integração de
   27/12 deu a cada motivo a ação dele e separou a categoria de uso interno). Para isso a seção Combos lê
   também `grupos_escolha(minimo, origem, categoria, grupo_escolha_itens(produto_id, ativo))`. Sem as
   escolhas na leitura, o painel não inventa motivo.
8. **No PDV, o cartão trava como o do produto que acabou**: as mesmas classes de "acabou", com o porquê no
   lugar do preço ("Combo incompleto" ou "Sem opção agora", seção 11). Prevenção de erro antes de mensagem
   de erro (CLAUDE.md): o operador vê de longe que o combo não sai, sem abrir uma janela que não deixa
   confirmar.

## 4. Arquivos
- `supabase/migrations/20270510_combo_sem_opcao_e_outros_produtos.sql` (novo): as duas funções, a
  conferência e o vigia.
- `scripts/cenarios-banco/200-combo-sem-opcao-e-outros-produtos.sql` (novo) e
  `scripts/cenarios-banco/rodar.sh` (a 20270510 na lista de reaplicar).
- `scripts/cenarios-banco/171-combo-so-de-escolhas.sql`: bloco 9, a vitrine agora não mostra o combo
  (fora do território, ver seção 10).
- `src/features/cardapio/regras/composicaoDoCombo.js` e o teste: `comboTemAlgoFixo` e
  `comboDeMontarSemOpcao`.
- `src/features/pdv/regras/estoqueDaVenda.js` e o teste: os outros produtos sem filtro de id, e
  `subprodutosDaVenda`.
- `src/features/pdv/hooks/useFinalizarPagamento.js` e o teste: a baixa de subproduto por
  `subprodutosDaVenda`.
- `src/features/delivery/regras/estoqueDoDelivery.js` e o teste.
- `src/features/caixa/regras/composicaoDoItem.js` (comentário) e o teste (ida e volta do combo sem
  principal); `src/features/caixa/regras/vendas.test.js` (a ida e volta do combo flexível com produto
  fixo, que cobrava a conta antiga; fora do território, ver seção 10).
- `src/context/CaixaProvider.jsx` (comentário do trecho do estoque da venda).
- `src/features/delivery/regras/noSiteDoDelivery.js` e o teste; `src/features/delivery/dados/combosDelivery.js`
  e o teste (a leitura das escolhas); `src/features/delivery/desktop/SecaoCombosDelivery.test.jsx`.
- `src/features/pdv/desktop/ProductGrid.jsx` e o teste (fora da lista do território, ver seção 10).
- `src/features/delivery/dados/comboSemOpcaoEOutrosProdutosSqlGuard.test.js` (novo) e
  `src/lib/deliveryBaixaJuntoComAVendaSqlGuard.test.js` (a regra nova; fora do território, ver seção 10).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, `DELIVERY.md` e `ESTOQUE.md`, no trecho desta rodada.
- Ajuste da revisão (seção 11): `composicaoDoCombo.js` (`motivoDoComboDeMontar`),
  `src/features/qrNaMesa/regras/pedidoDaMesa.js` e o teste, `ProductGrid.jsx` e o teste,
  `noSiteDoDelivery.js` e o teste, `SecaoCombosDelivery.test.jsx`, `estoqueDaVenda.js` e o teste
  (`conferirSoOQueSaiu`), `CaixaProvider.jsx` (o cancelamento) e `src/context/AppContext.vendaCancelamento.test.jsx`.

## 5. Critérios de aceite
1. O combo de montar com as opções obrigatórias pausadas no site sai do ar e da vitrine; a sacola aberta
   antes recebe "Monte 200 acabou, tire da sacola para continuar."; com uma opção de volta, o combo volta só
   com ela. Prova: cenário 200, bloco 1 (sem a migration: "FALHOU: 1. as duas bebidas pausadas no site: o
   combo sai do ar (o defeito: continuava no ar)").
2. Acabou na cozinha, desligada na escolha, desativada no cadastro, excluída do cadastro, a mistura delas e
   a escolha obrigatória que virou opcional tiram o combo; só uma pausada, ou a escolha opcional sem opção,
   não. Prova: cenário 200, bloco 2 (sem a migration: "FALHOU: 2. as duas acabaram na cozinha: no ar, na
   vitrine").
3. A escolha pela categoria sem produto, ou de uso interno, ou com tudo acabado, tira o combo; um produto
   novo na categoria o põe de volta; o produto da loja B na mesma categoria não conta para a loja A. Prova:
   cenário 200, bloco 3 (sem a migration: "FALHOU: 3. a categoria que não existe no cardápio não dá opção").
4. O combo vazio gravado antes da 20270413, o só com escolha opcional e o cuja opção aponta para o produto
   de outra loja saem do site, e o pedido do vazio é recusado pelo nome. Prova: cenário 200, bloco 4 (sem a
   migration: "FALHOU: 4. o combo vazio gravado antes da 20270413 sai do site").
5. O combo com principal, ou com outro produto fixo, não muda; o produto fixo pausado ou desativado continua
   tirando o combo; a combo_indisponivel continua fail-closed (outra loja, combo que não existe, nulo).
   Prova: cenário 200, bloco 5; guarda `comboSemOpcaoEOutrosProdutosSqlGuard.test.js` ("o resto é o da
   20270307").
6. No pedido agendado, a opção escolhida pausada aparece sozinha enquanto há outra opção; com todas
   pausadas, o combo também entra na lista do que falta. Prova: cenário 200, bloco 6 (sem a migration:
   "FALHOU: 6. as duas pausadas: o combo também entra na lista do que falta").
7. A entrega de 2 combos sem principal (Batata fixa e Batata escolhida) mais 1 Batata avulsa baixa a
   Batata numa baixa só, de 5, com uma linha pela chave da venda e do produto; o cancelamento autorizado
   devolve as 5, numa devolução só, sem nada a conferir; cancelar de novo é recusado e nada volta duas
   vezes. Prova: cenário 200, bloco 7 (sem a migration: "FALHOU: 7. a entrega baixa a batata numa baixa
   só").
8. A conta do delivery leva os outros produtos, as escolhas e os subprodutos do combo sem principal, e as
   duas funções continuam fechadas ao app, com a mesma volatilidade e o mesmo dono. Prova: cenário 200,
   bloco 8; conferência da migration; guarda nova ("continua pura, como quem chama, e fechada ao app").
9. A migration é a última definição das duas funções, redefine só elas, termina com o vigia e entra na
   lista de reaplicar. Prova: guarda nova (sem a migration, 8 testes falharam) e "a migration
   20270510_combo_sem_opcao_e_outros_produtos aplica de novo sem erro" no `rodar.sh`.
10. No PDV, o combo sem principal baixa os outros produtos fixos e as escolhas; o mesmo produto fixo,
    escolhido e avulso soma numa baixa; o cancelado não baixa; o com principal não muda. Prova:
    `estoqueDaVenda.test.js`, "estoqueDaVenda, combo sem produto principal (rodada 331)" (visto falhando:
    `expected { '105': 2 } to deeply equal { '102': 2, '105': 2 }`).
11. No PDV, os subprodutos do combo sem principal baixam, só os que controlam estoque. Prova:
    `estoqueDaVenda.test.js`, "subprodutosDaVenda (rodada 331)" (visto falhando:
    `subprodutosDaVenda is not a function`), e `useFinalizarPagamento.test.jsx`, "combo sem principal baixa
    os outros produtos fixos, as escolhas e os subprodutos, uma vez cada" (visto falhando: a baixa de
    subproduto chamada 0 vezes).
12. A conta do delivery no app é a mesma: o combo sem principal baixa os outros produtos, as escolhas e os
    subprodutos, sem repetir. Prova: `estoqueDoDelivery.test.js` (visto falhando:
    `expected { '102': 2 } to deeply equal { '102': 4, '106': 4 }`).
13. A venda relida do banco (o cancelamento) dá a mesma conta da baixa no combo sem principal. Prova:
    `composicaoDoItem.test.js`, "combo sem principal, ida e volta (rodada 331)".
14. A regra é a do salvar: algo fixo nunca entra; sem nada fixo, vale com uma escolha obrigatória com opção
    agora; a escolha opcional não basta; o combo vazio está sem opção. Prova: `composicaoDoCombo.test.js`,
    "comboDeMontarSemOpcao" (visto falhando: `comboDeMontarSemOpcao is not a function`).
15. A aba Cardápio do Delivery diz por que o combo de montar está fora: as opções pausadas, acabadas,
    desligadas ou desativadas dão "nenhuma opção das escolhas obrigatórias está à venda agora", com as
    opções e o que fazer; o combo que nem o cadastro garante dá "Complete este combo em Cadastro Produtos,
    aba Combos." (texto do ajuste, critérios 20 e 21); a categoria de uso interno não conta; sem as escolhas
    na leitura, nada é dito; o combo com algo fixo não muda. Prova:
    `noSiteDoDelivery.test.js`, "motivoComboForaDoSite, combo de montar sem opção (rodada 331)" (5 vistos
    falhando), `combosDelivery.test.js` (a leitura das escolhas, visto falhando) e
    `SecaoCombosDelivery.test.jsx` (o cartão mostra a frase e não o aviso geral).
16. No PDV, o combo de montar sem opção trava o cartão, mostra "Sem opção agora" e "Nenhuma opção das
    escolhas está à venda." no lugar do preço e o toque não abre nada; opção desligada e categoria sem
    produto também; só escolha opcional e combo vazio também travam, com "Combo incompleto" (critério 19);
    com uma opção à venda, abre as escolhas; o combo com produto fixo não entra na regra. Prova: `ProductGrid.test.jsx`, "ProductGrid, combo de montar
    sem opção (rodada 331)" (2 vistos falhando: `toBeDisabled`).
17. As frases novas não têm travessão nem emoji. Prova: `noSiteDoDelivery.test.js` ("as frases são do dia a
    dia, sem travessão"), `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

## 6. Edge cases
- **Venda antiga cancelada depois do deploy.** A venda do combo sem principal feita antes desta correção
  não baixou os outros produtos. Cancelada com o app novo, a conta do app os inclui e o banco não acha baixa
  deles. Desde o ajuste da revisão, o cancelamento lê a resposta do banco e não os manda conferir (critério
  22); antes, a janela "Venda cancelada" dizia que podiam não ter voltado. Nada entra sozinho.
- **O mesmo produto fixo, escolhido e avulso.** Uma baixa só por produto e venda, com a soma (PDV e
  delivery); a chave é a mesma, então a fila sem internet não baixa duas vezes, e a devolução acha uma
  linha.
- **Duas escolhas obrigatórias, uma sem opção.** O combo de montar fica no ar (a outra garante alguma
  coisa), como a regra do salvar; o cliente não consegue completar a escolha vazia e o pedido é recusado
  pelo laço das escolhas, como antes. Fica como resíduo (seção 9).
- **Escolha com mínimo 0 e opções, junto de uma obrigatória sem opção.** Conta só a obrigatória: o combo
  sai.
- **Opção do PDV sem `active`.** A janela de escolhas do PDV (`resolverOpcoes`) não confere `active` na
  opção de lista (vem de antes); a trava do cartão usa a mesma função, então o PDV continua coerente com a
  própria janela. O site confere `active`.
- **As escolhas não carregaram no PDV.** Com a carga das escolhas falhando, o combo chega sem grupos, e o
  combo de montar trava, com a faixa de cima dizendo que combos e opções não carregaram e o "Tentar de
  novo". Antes, o toque punha no pedido um combo de montar sem nada dentro. Depois do ajuste da revisão, o
  cartão dizia "Combo incompleto" nesse caso, porque a grade não sabia que a carga falhou; desde a integração
  de 27/12 a grade recebe a carga, e o cartão segue travado com "Não carregou" e "Combos e opções de escolha
  não carregaram.", a frase da faixa, sem afirmar motivo de cadastro (seção 12). Nada errado é vendido, e o
  "Tentar de novo" resolve: enquanto a nova tentativa não volta, a carga fica em "carregando", a faixa some, e o
  cartão segue travado com "Carregando" e "As opções de escolha estão carregando.", também sem "Combo
  incompleto" (revisão final da integração). O celular não vende combo.
- **A vitrine manda no painel.** Com a vitrine lida, "na vitrine" é no ar; fora dela, o motivo vem do
  cadastro de agora. Com o banco antigo, o combo de montar sem opção continua na vitrine, e o painel o
  mostra no ar, como a vitrine.
- **`delivery_em_falta`** passa a listar o combo junto da opção escolhida que acabou ("Monte 200" e "Refri
  200, em Monte 200") quando todas as opções acabaram: as duas informações são verdadeiras e o "Começar
  mesmo assim" continua igual.
- **Outra loja.** A opção que aponta para produto de outra loja, ou o produto da outra loja na mesma
  categoria, não conta (`montar_grupo_escolha_delivery` junta o produto pela loja); `combo_indisponivel`
  com a loja errada é verdadeiro.

## 7. Ordem segura de publicação
Qualquer ordem é segura; recomendado o app primeiro e a migration depois.
1. **App novo com o banco antigo.**
   - PDV: a baixa é só do app, com a chave fixa por venda e produto e uma baixa por produto; passa a baixar
     os outros produtos e os subprodutos do combo sem principal na hora. Nada dobra.
   - Delivery: com o banco depois da 20270306, quem baixa é o banco (`estoque_com_a_venda`), e o app não
     baixa; os outros produtos do combo sem principal continuam de fora até a migration, como hoje. Nada
     dobra e nada que baixava deixa de baixar.
   - Vitrine: o combo de montar sem opção continua no site até a migration, como hoje; o painel segue a
     vitrine.
   - PDV: o cartão do combo de montar sem opção já trava (regra só do app).
2. **App antigo com o banco novo.**
   - Delivery: o banco baixa os outros produtos do combo sem principal; o app antigo não baixa nada do
     delivery desde a 20270306. Nada dobra.
   - PDV: o app antigo baixa como antes (sem os outros produtos do combo sem principal); o banco não
     participa da baixa do PDV. Nada dobra.
   - O painel antigo mostra o aviso geral no combo que saiu da vitrine.
3. **A migration** no SQL Editor, depois do deploy. A conferência do começo recusa o banco sem a 20270302, a
   20270306 e a 20270307; a do fim confere o texto das duas funções, a conta pura nos casos do app, o
   fail-closed e as permissões.
4. **Para voltar atrás**, só com o ok do dono, no SQL Editor, num arquivo só (ajuste da revisão da integração,
   seção 13, critério 29):
   - copiar e rodar só a seção 2 da `20270307_combo_no_delivery.sql`: o `CREATE OR REPLACE FUNCTION
     public.combo_indisponivel(...)`, o `COMMENT ON FUNCTION` e o `REVOKE EXECUTE ... FROM PUBLIC, anon,
     authenticated` logo depois dele;
   - copiar e rodar só a seção 1 da `20270306_delivery_baixa_junto_com_a_venda.sql`: o `CREATE OR REPLACE
     FUNCTION public.delivery_baixas_da_venda(p_linhas jsonb)`, o `COMMENT ON FUNCTION` e o `REVOKE ALL ...
     FROM PUBLIC, anon, authenticated` logo depois dele;
   - terminar com:
     ```sql
     SELECT public.vigia_aceitar('volta_20270510');  -- senão o vigia avisa como mudança feita por fora
     ```
   **Nunca** reaplicar a `20270307` ou a `20270306` inteiras. A `20270307` também troca a `cardapio_publico`,
   cuja definição de agora é a da `20270502`: a vitrine perderia o que a `20270420` e a `20270502` puseram
   nela (o agendamento, os dias fechados e o limite por horário). A `20270306` também recria a
   `registrar_venda_delivery`; hoje ela ainda é a da própria `20270306`, então reaplicá-la inteira não faria
   nada regredir, mas também não se reaplica, porque a volta toca só o que a `20270510` mudou. A `20270307`
   inteira faria a vitrine regredir, e o `vigia_aceitar` do fim dela aceitaria a regressão como referência,
   sem aviso. Com a volta, o combo de montar sem opção volta à vitrine (recusado só no envio) e
   o delivery volta a não baixar os outros produtos do combo sem principal; o PDV continua baixando, porque a
   conta dele é do app.

## 8. Consulta só de leitura para o dono
Os combos que a migration tira do site hoje, por loja (o combo de montar sem escolha obrigatória com opção
à venda agora). Roda no SQL Editor sem gravar nada:

```sql
SELECT c.tenant_id, c.id, c.nome, c.ativo, c.disponivel_delivery
  FROM public.combos c
 WHERE c.item_principal_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.combo_produtos cp WHERE cp.combo_id = c.id)
   AND NOT EXISTS (SELECT 1 FROM public.combo_subprodutos cs WHERE cs.combo_id = c.id)
   AND NOT EXISTS (
     SELECT 1 FROM public.grupos_escolha ge
      WHERE ge.combo_id = c.id AND ge.tenant_id = c.tenant_id AND COALESCE(ge.minimo, 0) >= 1
        AND jsonb_array_length(COALESCE(public.montar_grupo_escolha_delivery(ge.id, c.tenant_id) -> 'itens', '[]'::jsonb)) > 0)
 ORDER BY c.tenant_id, c.nome;
```

## 9. Resíduos
- **Cenário 174, bloco 16** (o cancelamento e a nota fiscal ao mesmo tempo, com pausas de 0,1 s a 1,2 s)
  falhou numa rodada completa dos cenários com a máquina carregada. Com as funções de antes desta rodada,
  rodado sozinho, falhou 3 vezes em 4; com as desta, 1 em 3. Não chama nenhuma das duas funções
  desta migration: é sensível ao tempo, e fica para a rodada do estoque.
- **O combo com algo fixo e o produto com escolha obrigatória sem opção** continuam na vitrine com a
  escolha vazia, recusados no envio pelo laço das escolhas. Estender a regra a eles muda a vitrine de
  combos e produtos que hoje vendem; é decisão do dono.
- **O combo de montar com duas escolhas obrigatórias, uma sem opção**, fica no ar e não fecha pedido (a
  regra do salvar pede uma escolha que garanta; a vitrine precisaria pedir todas). Mesma decisão do item
  acima.
- **Para a integração: o cardápio da mesa (QR na mesa)** monta os combos por conta própria
  (`itens_do_salao`, 20270501) e não usa `combo_indisponivel`: o combo de montar sem opção continua na
  página da mesa, e o cliente consegue mandá-lo. Desde o ajuste da revisão, a Frente de Caixa o deixa de
  fora ao lançar, com a frase (critério 18), mas a mesa ainda o oferece. Ligar a `itens_do_salao` à
  `combo_indisponivel` é uma migration da rodada do QR, fora do território desta.
- **Para a integração: `scripts/cenarios-banco/103-delivery-venda-com-composicao.sql`, linha 28**, diz que
  "o app ignora os produtos de um combo sem principal" e que a ajuda do cenário os conta. Deixou de ser
  verdade com o TD088 (o app e o banco contam); o comentário é de outro cenário, fora do território, e a
  integração deve trocá-lo. **Resolvido na integração de 27/12** (seção 13, critério 30).
- **A grade do PDV não sabe quando a carga das escolhas falhou** (ajuste da revisão): com a carga falhando,
  o combo de montar chega sem grupos e o cartão diz "Combo incompleto" em vez de "Sem opção agora", com a
  faixa de "não carregaram" em cima. Para dizer certo, a grade precisa receber o `cargaOpcoes`
  (`AreaPedido.jsx` e `usePdv.js`, este da rodada 334); fica para a integração. **Resolvido na integração
  de 27/12** (seção 12, critério 25): o `AreaPedido` passa o `cargaOpcoes` à grade (o `usePdv` já o
  devolvia, sem mudança), e o cartão diz a frase da faixa.
- **Outras telas do delivery ainda dizem "Cadastro de Combos"**, que não existe no menu: o texto da seção
  Combos (`SecaoCombosDelivery.jsx`, linhas 67 e 68) e a janela do combo (`ModalComboDelivery.jsx`, linha
  84). São de rodadas anteriores e fora do território do ajuste; a troca para "Cadastro Produtos, aba
  Combos" fica para a integração. **Resolvido na integração de 27/12** (seção 12, critério 24): as duas
  telas e os comentários com o nome velho.
- **Teste instável de antes da rodada** em `pedidoDaMesa.test.js` ("levam o preço do catálogo de agora..."):
  a chave do item (`Date.now() + Math.random()`, em `comAMarca`) perde a parte sorteada na soma com um
  número de 13 dígitos, e duas chaves saem iguais mais ou menos uma vez em quatro mil. Visto uma vez no
  ajuste; rodado de novo, passou. Não é a regra do combo, então não foi mexido. **Resolvido na integração
  de 27/12** (seção 12, critério 28): a chave é gerada no código do app, e passou a ser `novoUuid`.
- **`supabase/schema.sql`**: a nota de `combo_indisponivel` e de `delivery_baixas_da_venda` é da
  integração. **Resolvido na integração de 27/12** (seção 13, critério 31).
- **`src/features/apex/regras/notasDeAtualizacao.js`**: a nota desta rodada é da integração.

## 10. Fora do território (o que e por quê)
- `src/features/pdv/desktop/ProductGrid.jsx` e `ProductGrid.test.jsx`: o pedido manda o PDV do salão e do
  balcão seguir a mesma regra, e o cartão do combo mora aí. Nenhuma outra rodada em paralelo reclama esses
  arquivos.
- `src/lib/deliveryBaixaJuntoComAVendaSqlGuard.test.js`: a guarda da 20270306 cobrava o texto do defeito
  (`WHERE l.principal IS NOT NULL` nos outros produtos) na última definição; passa a cobrar a regra nova.
- `scripts/cenarios-banco/171-combo-so-de-escolhas.sql`, bloco 9: conferia que a vitrine mostrava o combo
  com a escolha obrigatória vazia, o próprio TD087; passa a conferir que o combo não está na vitrine. A
  recusa do pedido pelo nome, no mesmo bloco, continua.
- `src/features/delivery/dados/combosDelivery.js` e o teste: a aba Cardápio precisa das escolhas para dizer
  o motivo; só a leitura muda (o select).
- `src/features/caixa/regras/vendas.test.js`: o teste "combo cancelado dentro da comanda e combo flexível dão
  a mesma conta do estoque depois de relidos" cobrava que o combo flexível baixasse só as escolhas (`{ 101:
  3, 102: 6, 103: 3, 106: 4 }`), o próprio TD088; passa a cobrar o Suco fixo junto (`105: 2`). Visto
  falhando na suíte com a correção, pelo motivo certo.

## 11. Ajuste da revisão
Achados da revisão de segurança (B-01 e A-1, baixa; A-2, baixa) e os menores, conferidos no código antes de
mexer. Todos foram confirmados; nenhum discordou.

### O que mudou
1. **Uma regra para o PDV, o pedido da mesa e o painel.** `motivoDoComboDeMontar(combo, grupos,
   temOpcaoAgora)`, em `composicaoDoCombo.js`, diz "cadastro" (nem o cadastro garante: o vazio de antes da
   20270413, o só com escolhas opcionais, a escolha obrigatória sem opção nenhuma), "agora" (o cadastro
   garante, nada está à venda agora) ou nada. Desde a integração de 27/12, também "categoria", antes de
   "agora", com um quarto argumento que diz o que é a categoria existir no canal (seção 12). É `comboDeMontarSemOpcao` duas vezes, primeiro com
   `grupoGaranteEscolha` (a regra do salvar, sobre os grupos no formato do app), depois com a
   disponibilidade do canal.
2. **B-01, o pedido da mesa.** `montarItensDoPedido` (`pedidoDaMesa.js`) aplica a regra da grade, com
   `resolverOpcoes` sobre os produtos de agora, antes de mandar o combo para o carrinho ou para a janela. O
   combo vazio ia para o carrinho pelo preço cheio, e o só com escolha opcional abria a janela, que deixava
   confirmar sem nada. Agora fica em "fora", como o produto que acabou:
   - "Monte o seu está incompleto. Complete este combo em Cadastro Produtos, aba Combos.";
   - "Monte seu chope está sem opção agora: nenhuma opção das escolhas está à venda."
3. **A-1, o cartão do PDV.** `ProductGrid` distingue os dois casos, como o painel: "Combo incompleto" e
   "Complete este combo em Cadastro Produtos, aba Combos." quando o motivo é o cadastro; "Sem opção agora" e
   "Nenhuma opção das escolhas está à venda." quando é o que está à venda. Os nomes vêm do menu
   (`useSidebar.js`: "Cadastro Produtos") e da aba (`useProdutos.js`: "Combos").
4. **A-2 e o menor da categoria, a aba Cardápio do Delivery.** As frases apontam o caminho do menu, e a do
   sem opção agora diz o que fazer e cita as opções que a regra já tem:
   - o cadastro: "Fora do site: o combo não tem produto nem escolha obrigatória com opções. Complete este
     combo em Cadastro Produtos, aba Combos.";
   - a categoria da escolha obrigatória que não existe mais no cardápio (renomeada; a de uso interno tem
     frase própria desde a integração de 27/12, seção 12), antes das outras porque não volta sozinha: "Fora
     do site: a categoria Sobremesas, da escolha obrigatória, não existe mais no cardápio. Escolha a
     categoria de novo no combo, em Cadastro Produtos, aba Combos." (no plural com duas ou mais);
   - as opções pausadas, acabadas, desativadas ou desligadas: "Fora do site: nenhuma opção das escolhas
     obrigatórias está à venda agora (X-Salada e X-Bacon). Coloque uma opção de volta no cardápio online, ou
     religue uma opção no combo, em Cadastro Produtos, aba Combos." Até três opções das escolhas
     obrigatórias, sem repetir ("e mais 2" no resto); a desligada entra, para ser religada. Esta frase
     saiu na integração de 27/12: a de agora diz a ação de cada motivo (seção 12, critério 27);
   - todas as opções fora do cadastro: "Fora do site: as opções das escolhas obrigatórias saíram do
     cadastro. Escolha outras opções no combo, em Cadastro Produtos, aba Combos."
   A constante `MOTIVO_COMBO_SEM_OPCAO` saiu: a frase agora depende das opções.
5. **O menor do cancelamento.** `conferirSoOQueSaiu` (`estoqueDaVenda.js`), chamada pelo `CaixaProvider`
   depois de `lerDevolucaoDaVenda`, lê a resposta da `estoque_devolver_da_venda` (20270412). O produto da
   conta do app que o banco não achou baixa da venda vai para "não saiu" (o histórico diz "Não voltou porque
   a venda não tinha tirado do estoque") em vez de "conferir" quando: o banco achou outras baixas da venda
   (`baixas_da_venda` > 0, a venda é da versão que baixa pela chave dela; a baixa que falhou não tirou nada,
   e a que ainda está na fila sem internet não desconta, pela marca do cancelamento); ou o produto só vem
   dos outros produtos do combo sem principal, que nenhuma versão de antes da rodada baixava (o delivery, só
   desde a 20270510). A venda antiga, de chave aleatória e sem baixa ligada, continua mandando conferir o
   que pode ter saído; o que o banco achou e não sabe quanto saiu, a venda que o banco já tinha cancelado e o
   cancelamento sem a resposta do banco não mudam.

### Critérios novos
18. O pedido da mesa lançado pela Frente de Caixa deixa de fora, com a frase, o combo vazio e o só com escolha
    opcional (o cadastro) e o combo cuja única opção acabou (agora), sem pô-los no carrinho nem na janela.
    Prova: `pedidoDaMesa.test.js`, "o combo de montar que a grade trava fica de fora, com o porquê: o do
    cadastro e o de agora" (visto falhando: `expected [ [ { id: null, …(7) } ], …(1) ] to deeply equal [
    [], [] ]`, o combo vazio no carrinho). O teste "o combo entra como na grade" ganhou uma opção na escolha
    do combo Casal, que era um combo de montar sem opção.
19. No PDV, o combo vazio e o só com escolha opcional travam com "Combo incompleto" e "Complete este combo em
    Cadastro Produtos, aba Combos.", sem "Sem opção agora" nem o preço; a opção desligada e a categoria sem
    produto continuam com "Sem opção agora". Prova: `ProductGrid.test.jsx`, "só escolha opcional ou combo
    vazio: trava como combo incompleto e diz onde completar" (visto falhando: `Expected element to have text
    content: Combo incompleto`) e "opções desligadas ou categoria sem produto: também trava, sem opção
    agora".
20. A regra diz "cadastro" antes de "agora", e nada para o combo com algo fixo ou com opção à venda. Prova:
    `composicaoDoCombo.test.js`, "motivoDoComboDeMontar, cadastro ou agora" (3 vistos falhando:
    `motivoDoComboDeMontar is not a function`).
21. A aba Cardápio do Delivery aponta "em Cadastro Produtos, aba Combos" em todas as frases do combo de
    montar que mandam mexer no combo (desde a integração de 27/12, a opção só pausada, acabada ou
    desabilitada aponta a ação dela, seção 12), nunca "Cadastro de Combos"; o sem opção agora cita até
    três opções das escolhas obrigatórias, sem repetir, e diz o que fazer; a categoria que não existe mais no cardápio diz isso e que é escolher a
    categoria de novo, antes das outras; as opções todas fora do cadastro pedem outras. Prova:
    `noSiteDoDelivery.test.js`, "motivoComboForaDoSite, combo de montar sem opção (rodada 331)" (8 vistos
    falhando, por exemplo `Received: "Fora do site: nenhuma opção das escolhas obrigatórias está à venda
    agora."` no lugar da frase da categoria Sobremesas), e `SecaoCombosDelivery.test.jsx` (o cartão mostra a
    frase nova).
22. O cancelamento da venda com combo sem principal feita antes da rodada não manda conferir o produto fixo
    que não saiu, com a escolha devolvida e com a venda só do combo (sem baixa nenhuma); a venda antiga de
    chave aleatória continua mandando conferir o principal; o mesmo produto fixo e avulso, sem baixa achada,
    continua a conferir; o que o banco não sabe quanto saiu e o cancelamento sem a resposta do banco não
    mudam. Prova: `estoqueDaVenda.test.js`, "conferirSoOQueSaiu (ajuste da revisão da rodada 331)" (6 vistos
    falhando: `conferirSoOQueSaiu is not a function`), e `AppContext.vendaCancelamento.test.jsx`,
    "cancelarVendaFechada, combo sem principal vendido antes da rodada 331" (2 vistos falhando: `expected {
    financeiroNaoCancelado: false, …(2) } to deeply equal { financeiroNaoCancelado: false, …(1) }`, a lista a
    conferir que sobrava); "venda antiga, gravada sem a composição e sem baixa ligada" continua passando.
23. As frases novas não têm travessão nem emoji, e não citam o "Cadastro de Combos" (desde a integração de
    27/12, as telas da seção Combos e da janela do combo também não, critério 24 da seção 12). Prova:
    `noSiteDoDelivery.test.js` ("as frases são do dia a dia, sem travessão, e apontam o caminho do menu"),
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Território e verificação
Tudo dentro do território do ajuste. Sem migration nem cenário novos: o ajuste é só do app, e a 20270510 não
mudou (sem banco). `npm run lint` limpo; `npm test` com 13.836 testes, dos quais 5 esgotaram os 5 s com a
máquina carregada, em arquivos que o ajuste não tocou (`telasSemUseApp`, `manuaisRotulosGuard`,
`ProdutoModal`, `ModalImportar`, `conteudoParte1`), e passaram rodados sozinhos; `npm run build` limpo.

## 12. Ajuste da revisão da integração (27/12/2026)
A revisão da integração das rodadas 330 a 336 mandou fechar os resíduos desta rodada e três pontos novos. Cada
um foi conferido no código antes de mexer; nenhum discordado.

### O que mudou
1. **"Cadastro de Combos" nas telas do Delivery.** A seção Combos (`SecaoCombosDelivery.jsx`) e a janela do
   combo (`ModalComboDelivery.jsx`) diziam "Cadastro de Combos", que não existe no menu. Agora: "Os combos de
   Cadastro Produtos, aba Combos, entram no site sozinhos. ..." e "Nome, preço e o que vem no combo mudam em
   Cadastro Produtos, aba Combos. Aqui você ajusta como ele aparece no site." Os comentários com o nome velho
   (`SecaoCombosDelivery.jsx`, `ModalComboDelivery.jsx`, `CardComboDelivery.jsx`, `combosDelivery.js` e
   `comboDelivery.js`) também.
2. **O cartão do combo com a carga das escolhas falhada.** O `AreaPedido` passa o `cargaOpcoes` à grade. Com
   a carga em erro e o combo de montar travado por qualquer motivo, o cartão diz "Não carregou" e "Combos e
   opções de escolha não carregaram.", a frase da faixa, e segue travado: o toque venderia o combo vazio. Com
   o "Tentar de novo", a carga fica em "carregando" com os combos da carga falhada, e o cartão diz "Carregando"
   e "As opções de escolha estão carregando.", ainda travado (revisão final da integração). O combo com algo
   fixo não muda (a faixa avisa).
3. **A categoria que não existe mais, no PDV e no pedido da mesa.** `motivoDoComboDeMontar` ganhou o quarto
   argumento `categoriaExiste` e devolve "categoria" quando o motivo seria "agora" e alguma escolha
   obrigatória pela categoria aponta uma categoria que não existe no canal; `categoriasQueSumiram` diz quais.
   No PDV e no pedido da mesa, existir é ter algum produto com ela no catálogo (ligado ou não); no painel do
   delivery, também a de uso interno existe. Frases: no cartão, "Categoria não existe mais" e "A categoria
   Sobremesas não existe mais. Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos."; no
   pedido da mesa, "Monte a sobremesa está sem opção: a categoria Sobremesas, da escolha obrigatória, não
   existe mais. Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos." O painel do delivery
   passou a usar a mesma função.
4. **A frase do sem opção agora no painel do delivery.** Dizia sempre "Coloque uma opção de volta no cardápio
   online, ou religue uma opção no combo", que não serve para o que acabou na cozinha (a ação é o Voltou) nem
   para o desabilitado no PDV (é habilitar). A categoria de uso interno recebia "não existe mais no cardápio",
   o que é falso. Agora a frase diz, para cada motivo que a regra já distingue, a ação certa, na ordem em que a
   vitrine confere, cada produto uma vez e até três por motivo: "A opção X está desligada no combo: religue em
   Cadastro Produtos, aba Combos."; "X está desabilitado no PDV: habilite de novo em Cadastro Produtos."; "X
   acabou na cozinha: volta quando alguém tocar em Voltou."; "X está fora do cardápio online: ligue a chave
   dele de volta nesta aba." (no plural, "As opções ...", "estão desabilitados ... habilite um deles", "acabaram
   ... voltam", "ligue a chave de um deles"). A de uso interno: "Fora do site: a categoria Insumo, da escolha
   obrigatória, é de uso interno e não aparece no site. Escolha outra categoria no combo, em Cadastro
   Produtos, aba Combos." Ela vem depois da que não existe mais e antes das opções.
5. **A chave da linha do pedido da mesa.** `comAMarca` gerava `Date.now() + Math.random()`, que perde a parte
   sorteada na soma (o passo do número perto de 1,7e12 é de 0,000244) e repete a chave uma vez em quatro mil
   para duas linhas montadas no mesmo milissegundo. A chave é gerada no código do app, e passou a ser
   `novoUuid` (`src/lib/uuid.js`). O caso instável era o "levam o preço do catálogo de agora, a observação e a
   marca do pedido", que monta duas linhas do mesmo pedido de uma vez. As outras cópias do mesmo cálculo
   (`usePdv.js`, `usePdvCelular.js`, `useCarrinhoGuardado.js`, `useMobilePage.js`) estão fora do território
   deste ajuste e continuam como estavam.

### Critérios novos
24. A seção Combos e a janela do combo do Delivery apontam "Cadastro Produtos, aba Combos", e nenhum texto das
    duas diz "Cadastro de Combos", para o gerente e para quem não é. Prova: `SecaoCombosDelivery.test.jsx`, "a
    seção e a janela do combo apontam Cadastro Produtos, aba Combos, ..." e "para quem não é gerente, ..."
    (vistos falhando antes: `Received: Os combos do Cadastro de Combos entram no site sozinhos. ...`).
25. Com a carga das escolhas falhada, o combo de montar segue travado, com a frase da faixa e sem "Combo
    incompleto", "Complete este combo" nem "Sem opção agora"; o `AreaPedido` passa a carga à grade. Prova:
    `ProductGrid.test.jsx`, "as escolhas não carregaram: trava sem culpar o cadastro, com a frase da faixa"
    (visto falhando antes: `Received: ... Combo incompletoComplete este combo em Cadastro Produtos, aba
    Combos.`), e `AreaPedido.test.jsx`, "a grade sabe da carga das escolhas, ..." (visto falhando antes:
    `expected undefined to be 'erro'`). Na nova tentativa, com a carga em "carregando", o cartão diz "Carregando"
    e "As opções de escolha estão carregando.": `ProductGrid.test.jsx`, "as escolhas estão carregando de novo:
    trava sem culpar o cadastro" (visto falhando antes com "Combo incompleto").
26. A categoria da escolha obrigatória que não existe mais vem antes de "Sem opção agora", no PDV e no pedido
    da mesa, com a frase de escolher a categoria de novo; a categoria que existe, só com produtos desligados,
    continua "Sem opção agora". Prova: `composicaoDoCombo.test.js`, "a categoria que não existe mais" (2
    vistos falhando antes: `expected 'agora' to be 'categoria'` e `categoriasQueSumiram is not a function`;
    o outro, de que sem o argumento nada muda, passa antes e depois); `ProductGrid.test.jsx`, "a categoria
    da escolha que não existe mais: trava e diz para escolher a categoria de novo" (visto falhando antes:
    `Received: ... Sem opção agoraNenhuma opção das escolhas está à venda.`); `pedidoDaMesa.test.js`, "o combo
    de montar com a categoria que não existe mais fica de fora, ..." (visto falhando antes: `Monte a
    sobremesa está sem opção agora: ...`). O teste "opções desligadas ou categoria ..." do `ProductGrid`
    deixou de usar a categoria que não existe e passou a usar a que só tem produto desligado.
27. O painel do delivery diz a ação de cada motivo do sem opção agora, sem inventar motivo, e a categoria de
    uso interno não é dada como sumida. Prova: `noSiteDoDelivery.test.js`, os testes do bloco "combo de
    montar sem opção (rodada 331)" que mudaram e o novo "cada motivo no plural, na ordem: ..." (7 vistos
    falhando antes, por exemplo `Received:
    "Fora do site: nenhuma opção das escolhas obrigatórias está à venda agora (X-Salada e X-Bacon). Coloque
    uma opção de volta ..."` e, no Insumo, a frase de não existe mais), e `SecaoCombosDelivery.test.jsx`, o do
    combo de montar com a opção pausada (frase nova).
28. As linhas do pedido da mesa têm chaves diferentes mesmo no mesmo milissegundo e com o sorteio que empatava
    a soma de antes. Prova: `pedidoDaMesa.test.js`, "é uma para cada linha, mesmo no mesmo milissegundo ..."
    (visto falhando antes: `expected 1766800000000.5 not to be 1766800000000.5`).

### Território e verificação
Sem migration, sem cenário, sem banco. Documentos: `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o combo de montar no
PDV e no pedido da mesa) e `DELIVERY.md` (as frases do painel).

## 13. Ajuste da revisão da integração, documentos (27/12/2026)
Pontos da revisão final da integração das rodadas 330 a 336 que tocam esta rodada, conferidos no código antes de
mexer. Só documentos e comentários: nenhuma linha de SQL executável da `20270510` mudou (`git diff` só com linhas de
comentário no cabeçalho). Os trechos das frases do combo e os resíduos 6, 7 e 8 da seção 9 são do ajuste do código (seção 12),
em paralelo, e não foram tocados; o resíduo 4 (o cardápio da mesa) continua aberto, na TD106.

- **A volta da 20270510** (ponto 4). Conferido nas migrations: a última definição de `combo_indisponivel` antes desta
  é a da `20270307` (seção 2 dela, depois da `20260907` e da `20270204`), e a de `delivery_baixas_da_venda` é a da
  `20270306` (seção 1 dela, a única). A `20270307` também troca a `cardapio_publico` (seção 3 dela), cuja definição de
  agora é a da `20270502` (depois da `20270420`), e termina com `vigia_aceitar('20270307_combo_no_delivery')`; a
  `20270306` também recria a `registrar_venda_delivery` (seção 2 dela) e termina com
  `vigia_aceitar('20270306_delivery_baixa_junto_com_a_venda')`. Reaplicar uma delas inteira faria o vigia aceitar o
  que ela pôs como a referência nova, e a regressão da vitrine passaria calada. A seção 7, item 4, e o cabeçalho da
  migration (PARA VOLTAR ATRÁS) dizem o que reaplicar, o que nunca reaplicar e o aceite `volta_20270510` no fim.
  Uma nuance, registrada sem mudar a regra: a `registrar_venda_delivery` de agora ainda é a da própria `20270306`
  (nenhuma migration depois a redefine), então reaplicar a `20270306` inteira hoje não a faria regredir; a regra vale
  do mesmo jeito, porque a volta deve tocar só o que a `20270510` mudou, e a `20270307` regride a vitrine hoje.
- **O comentário do cenário 103** (ponto 8, resíduo 5 da seção 9, fechado): as linhas 28 a 30 diziam que o app
  ignora os produtos de um combo sem principal; desde esta rodada (TD088) o app (`estoqueDaVenda`) e o banco
  (`delivery_baixas_da_venda`, 20270510) contam os outros produtos do combo com ou sem principal, como a ajuda do
  cenário. Só o comentário mudou. O cenário 103 foi rodado sozinho, depois do 96 (que cria as ajudas dele), num
  Postgres próprio (porta 55884, desligado e apagado no fim): 17 conferências passaram, nenhuma falhou.
- **O `schema.sql`** (ponto 1, resíduo 9 da seção 9, fechado): ganhou a nota de `combo_indisponivel` e de
  `delivery_baixas_da_venda`, com a 20270510 e a regra de cada uma (TD087 e TD088), ao lado de `produto_acabou` e
  `combo_acabou`.
- **Discordância registrada, fora do território:** a `20270514` (rodada 336) também não tem PARA VOLTAR ATRÁS no
  cabeçalho; a volta dela está só no spec da rodada 336 (seção 7, "Desfazer", que ganhou o aceite do vigia neste
  ajuste). O cabeçalho dela não está no território desta volta. **Resolvido na integração de 27/12**: o cabeçalho
  da 20270514 ganhou o PARA VOLTAR ATRÁS, com o aceite do vigia.

### Critérios do ajuste da revisão da integração
29. **A volta da 20270510 está escrita, no spec e no cabeçalho, sem regressão escondida.** Reaplica só o `CREATE OR
    REPLACE` de `combo_indisponivel` da `20270307` e o de `delivery_baixas_da_venda` da `20270306`, com o `COMMENT` e
    o `REVOKE` de cada um, termina com `SELECT public.vigia_aceitar('volta_20270510');` e proíbe reaplicar as duas
    migrations inteiras, com o motivo. Prova: seção 7, item 4, e o cabeçalho da migration;
    `comboSemOpcaoEOutrosProdutosSqlGuard.test.js` e `vigiaDoBancoSqlGuard.test.js` continuam verdes (o aceite da
    própria migration continua no fim, e a guarda lê o SQL sem os comentários). Visto antes: "PARA VOLTAR ATRÁS" e
    `volta_20270510` não existiam (conferências em "NAO").
30. **O comentário do cenário 103 diz o que vale desde o TD088.** Prova: `scripts/cenarios-banco/103-delivery-venda-
    com-composicao.sql`, linhas 28 a 30; `git diff` só com comentário; o cenário 103, rodado depois do 96, com 17
    conferências e nenhuma falha. Visto antes: a frase "o app ignora os produtos de um combo sem principal".
31. **O `schema.sql` cita a 20270510 nas duas funções.** Prova: as notas de `combo_indisponivel` e de
    `delivery_baixas_da_venda` no índice de funções. Visto antes: nenhuma nota das duas com a 20270510.
