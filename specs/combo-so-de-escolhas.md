# Combos: a tela e o banco concordam sobre o combo só de escolhas, e os add-ons sem jargão (rodada 296)

## 1. Escopo
Dois defeitos do QA de 24/12/2026, frente de combos:

- **g11 (média).** A tela de combos (`ModalCombo.jsx`) deixava salvar o combo só com o produto principal,
  ou só com grupos de escolha, e a função `salvar_combo` (20261123) recusava os dois, porque contava só os
  produtos e subprodutos ("Adicione ao menos um produto ou subproduto ao combo."). E as escolhas iam depois,
  numa segunda chamada do navegador (`salvarGrupos`): se ela falhasse, o combo ficava gravado sem as
  escolhas. O que muda:
  - A regra do que um combo precisa ter é uma só, na tela e no banco, com as mesmas frases
    (`src/features/cardapio/regras/composicaoDoCombo.js` e a migration 20270413).
  - `salvar_combo` ganha o parâmetro `p_grupos` e grava o combo, a composição e as escolhas na mesma
    transação. A tela manda tudo numa chamada só e não escreve mais nas tabelas de escolha por fora.
  - A lista de combos diz o que o combo tem: "Sem produto principal · 2 escolhas" em vez de "Produto
    removido · só o principal" para o combo de montar.
  - A aba aberta antes do deploy continua salvando o que salvava, e no combo sem nada fixo recebe uma
    frase clara para recarregar.
- **g29 (baixa).** As descrições dos dois add-ons, mostradas no Console, traziam "(add-on pago, decisão
  019)". A migration troca as duas por português do dia a dia, e a da nota fiscal passa a dizer o que vale
  hoje (decisão 040): a NFC-e já vem no pacote.

## 2. Fora de escopo
- A baixa dos **outros produtos** de um combo sem principal, no PDV (`estoqueDaVenda`) e no delivery
  (`delivery_baixas_da_venda`): fica como está (resíduo, seção final). As escolhas desse combo baixam.
- O formato devolvido pela vitrine (`cardapio_publico`), por `combo_indisponivel` e pelos combos do
  delivery: nenhuma mudança.
- O PDV, o delivery, o estoque, os tipos gerados (`src/types/database.ts`), `supabase/schema.sql`, as
  notas de atualização, o backlog e o histórico do loop: são de outras rodadas ou da integração.
- Aplicar a migration no Supabase: fica com o dono, depois do deploy.

## 3. Decisões
- **O combo só com o principal vale.** A regra do PDV (`docs/03_REGRAS_DE_NEGOCIO/PDV.md`, grupos de
  escolha) não exigia outro item, e o código inteiro já tratava o principal sozinho: o modo "Substituir
  produto" existe justamente para a promoção do principal com outro preço; o PDV vende o combo pelo
  principal; a vitrine mostra o principal em "inclui"; `combo_indisponivel` e `combo_acabou` conferem o
  principal; a baixa do delivery e a cozinha tratam o principal; e a lista de combos já escrevia "só o
  principal". O banco era o único que recusava.
- **O combo vazio é o que não garante nada ao cliente**: nada fixo (principal, outro produto ou
  subproduto) e nenhuma escolha com mínimo 1 ou mais e alguma opção (a lista com produto, ou a categoria
  preenchida). O combo só com escolhas opcionais, ou com escolha obrigatória sem opção, também é recusado,
  porque seria vendido sem nada. Com algo fixo, os grupos opcionais continuam livres.
- **As mesmas recusas, na mesma ordem, com a mesma frase**, na tela e no banco: nome em branco;
  substituir sem principal; combo vazio; só escolhas que não garantem nada; preço negativo de um item
  (segundo ajuste); preço do combo zero, vazio ou que não é número. O preço dos itens vem antes do preço do
  combo desde o ajuste da revisão do segundo ajuste (critério 24), e a guarda do SQL cobra que a ordem do
  banco é a da tela. As frases moram em `RECUSAS_DO_COMBO`, e a guarda do SQL confere cada uma, byte a
  byte, como `RAISE ... USING ERRCODE = 'P0001'`:
  - "O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma
    escolha para o cliente."
  - "No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente
    sempre levar alguma coisa."
  - "Para substituir um produto, escolha o produto principal.", "Informe o nome do combo." e "Informe o
    preço do combo.", as frases que a tela já usava.
- **Os grupos vão na mesma transação** (`p_grupos jsonb DEFAULT NULL`, o oitavo parâmetro). Com a lista,
  a função troca os grupos do combo inteiros (apaga e insere, com a ordem da tela), como `salvarGrupos`
  fazia; uma opção que falha (de outra loja, por exemplo) desfaz o combo, a composição e as escolhas.
- **A assinatura de sete parâmetros sai** (`DROP FUNCTION IF EXISTS` antes do `CREATE`), como a
  20270218 fez com a importação do Jarvas: com as duas, a chamada sem os grupos ficaria ambígua para o
  PostgREST. A aba antiga chama com os sete nomes e cai na nova, com `p_grupos` nulo.
- **`p_grupos` nulo quer dizer "as escolhas não vêm nesta chamada"**: a função não mexe nelas, porque a
  aba antiga grava as escolhas em seguida, como sempre fez. Sem nada fixo, a aba antiga recebe "Para salvar
  combo só de escolhas, recarregue a página. Se esta frase voltar, espere uns minutos: a atualização do
  sistema ainda está chegando." (`RECUSA_ABA_ANTIGA`), em vez de gravar o combo vazio à espera da segunda
  chamada. Lista vazia (`[]`) é outra coisa: o combo novo sem escolhas.
- **O banco confere o formato** dos grupos (lista de objetos, mínimo e máximo numéricos, opções em lista)
  com a frase que a 20261123 já usava para a composição. A regra de preço desconhecida vira `soma`, como a
  vitrine mostra. O grupo nasce sempre do id do combo que a própria função gravou ou achou; nenhum id de
  grupo, de opção ou de estabelecimento vem de quem chama, e o estabelecimento sai do padrão da tabela.
- **SECURITY INVOKER, como a 20261123**: valem as políticas de `combos`, `combo_produtos`,
  `combo_subprodutos`, `grupos_escolha` e `grupo_escolha_itens` (gerente e admin gravam, cada loja só a
  sua) e o gatilho de mesma loja da 20270208. `REVOKE` de `PUBLIC` e `anon`, `GRANT` a `authenticated`.
- **A regra vale também fora da função** (ajuste da revisão, B-1): o gatilho de restrição adiado
  `combo_nao_fica_vazio`, nas cinco tabelas, confere no fim de cada transação o combo que nasceu, trocou
  de principal ou perdeu uma linha por gravação direta, com as mesmas frases. Detalhes em "Ajuste da
  revisão".
- **App novo com banco antigo**: a chamada com `p_grupos` volta PGRST202 (ou 42883); o app repete sem os
  grupos e grava as escolhas depois, o caminho de antes, guardando o id do combo para o "salvar de novo"
  atualizar o mesmo combo. Se as duas chamadas não acham a função, a tela diz "Não deu para salvar o combo
  agora. Tente de novo em alguns minutos."
- **`gruposParaGravar`** (`dados/gruposEscolha.js`) é a normalização única dos grupos do editor, usada por
  `salvarGrupos` (produto, e o combo no banco antigo) e pela chamada nova do combo: mínimo nunca negativo,
  máximo 0 é sem limite, senão nunca abaixo do mínimo; categoria só na origem categoria, opções só na
  lista, opção sem produto fica de fora, acréscimo zero vira nulo.
- **Add-ons** (g29), por `UPDATE ... WHERE codigo` na migration nova (a semente da 20260718 não é
  editada, para não divergir do que já foi aplicado):
  - `nfe`: "Emite a nota fiscal do consumidor (NFC-e) automaticamente ao finalizar o pagamento. Já vem no
    pacote, sem custo extra." O sistema só emite a NFC-e (modelo 65), e a decisão 040 a pôs no pacote.
  - `tef`: "Liga o PDV à maquininha de cartão, para o valor da venda ir direto para ela."

## 4. Arquivos
- `supabase/migrations/20270413_combo_so_de_escolhas.sql` (nova; nasceu como 20270346, número que não era
  data, e o ajuste a renumerou)
- `scripts/cenarios-banco/171-combo-so-de-escolhas.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (o
  trecho desta rodada: a migration nova na lista de reaplicação)
- `scripts/cenarios-banco/10-salvar-combo.sql` (só a conferência 4, fora do território reservado na
  construção e incluída no território do ajuste; o integrador recebe como fora do território: ela
  exigia que o combo com o principal 101 e nada mais fosse recusado, que é o defeito; passou a mandar o
  combo vazio de verdade, sem principal, sem item e sem escolha, e a esperar a frase nova)
- `src/features/cardapio/regras/composicaoDoCombo.js` (novo: `RECUSAS_DO_COMBO`, `RECUSA_ABA_ANTIGA`,
  `grupoGaranteEscolha`, `recusaDoCombo`, `resumoDoCombo`)
- `src/features/cardapio/dados/combos.js` (`p_grupos`, `recusaDoCombo`, `salvarCombo` devolvendo
  `{ comboId, escolhasSalvas }` com o recuo, a frase da função ausente, `grupos_escolha(id)` na lista; no
  ajuste, `mensagemDeRecusa` só repassa P0001 e P0002)
- `src/features/cardapio/dados/gruposEscolha.js` (`gruposParaGravar`, usada por `salvarGrupos`)
- `src/features/cardapio/desktop/combos/ModalCombo.jsx` (a regra única e a chamada única; no ajuste, o
  preço fixo abre com o preço que está valendo)
- `src/features/cardapio/desktop/CombosView.jsx` (a linha do combo pela `resumoDoCombo`)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o que um combo precisa ter, na seção de grupos de escolha)
- Testes novos: `src/features/cardapio/regras/composicaoDoCombo.test.js`,
  `src/features/cardapio/dados/comboSoDeEscolhasSqlGuard.test.js`,
  `src/features/console/desktop/AddonsModal.descricoes.test.js`. Ampliados:
  `src/features/cardapio/dados/combos.test.js` e `src/features/cardapio/desktop/CombosView.test.jsx`.

## 5. Critérios de aceite
1. O combo só com o principal é salvo, também pela aba de antes do deploy (sete parâmetros). Prova:
   cenário 171, bloco 1 (com a migration fora, caiu em "FALHOU: 1. o combo só com o produto principal é
   aceito, também pela aba de antes do deploy (sete parâmetros)"); tela: "combo novo só com o produto
   principal vai para o banco, com as escolhas vazias".
2. O combo com o principal e só uma escolha grava a escolha na mesma chamada, com as opções na ordem da
   tela, na loja de quem salvou. Prova: cenário 171, bloco 2.
3. O combo só de escolhas é salvo com os grupos de lista e de categoria. Prova: cenário 171, bloco 3; tela:
   "combo só de escolhas grava o combo e as escolhas numa chamada só, sem escrever nas escolhas por fora".
4. O combo vazio, o só com escolhas opcionais, o com escolha obrigatória sem opção, substituir sem
   principal, preço zero, vazio, NaN ou que arredonda para zero centavo (critério 17), nome em branco e
   grupos fora do formato são recusados pelo banco
   com a frase da tela, sem gravar nada. Prova: cenário 171, bloco 4; guarda do SQL ("cada recusa da tela é
   levantada pelo banco com a mesma frase, byte a byte" e "todas as recusas acontecem antes de gravar
   qualquer coisa").
5. A tela recusa os mesmos combos, com as mesmas frases, sem chamar o banco. Prova:
   `composicaoDoCombo.test.js` e, na tela, "combo só com escolhas opcionais é recusado na tela" e "combo
   vazio é recusado na tela com a mesma frase do banco".
6. A janela fechada: uma opção que falha no meio desfaz o combo novo inteiro, e na edição deixa o combo e
   as escolhas como estavam. Prova: cenário 171, bloco 5.
7. A aba de antes do deploy não perde as escolhas: a chamada sem `p_grupos` grava combo e composição e não
   mexe nas escolhas; sem nada fixo, recebe a frase de recarregar. Prova: cenário 171, blocos 4 e 6; guarda
   do SQL ("a aba antiga, sem os grupos, recebe a frase de recarregar no combo sem nada fixo").
8. O app novo com o banco antigo cai no caminho de antes, e o "salvar de novo" atualiza o mesmo combo.
   Prova: `combos.test.js` (PGRST202 e 42883) e, na tela, "banco ainda sem a migration e as escolhas
   falham: avisa, e salvar de novo atualiza o mesmo combo".
9. Quem pode salvar não muda: o garçom não cria nem edita, o gerente da loja B não edita o combo da loja A
   nem cria nada na B com isso, o visitante não executa; uma assinatura só, `SECURITY INVOKER`. Prova:
   cenário 171, bloco 7; guarda do SQL.
10. A vitrine mostra o combo só de escolhas (inclui vazio, as escolhas e o acréscimo) e o só com o
    principal (inclui o principal); `combo_indisponivel` e `combo_acabou` deixam o combo de montar à venda.
    Prova: cenário 171, bloco 8.
11. O pedido do delivery recusa o combo de montar sem a escolha obrigatória e aceita com ela, cobrando o
    acréscimo e gravando as escolhas no item; a venda da entrega baixa as escolhas e o principal, e não o
    que não foi escolhido. Prova: cenário 171, bloco 8.
12. A escolha obrigatória que fica sem opção no dia aparece vazia na vitrine, e o pedido do combo é
    recusado pelo nome. Prova: cenário 171, bloco 9.
13. A lista de combos diz o que o combo tem ("Sem produto principal · 1 escolha", "X-Burguer · só o
    principal"). Prova: `composicaoDoCombo.test.js` (`resumoDoCombo`) e a tela ("a lista diz o que o combo
    só de escolhas tem").
14. As descrições dos add-ons não citam decisão interna, "add-on pago", NF-e nem barra, e a da nota fala da
    NFC-e no pacote. Prova: `AddonsModal.descricoes.test.js` (recalcula o texto final aplicando as
    migrations em ordem) e cenário 171, bloco 10; a conferência da própria migration recusa descrição com o
    texto de antes.
15. A migration aplica duas vezes sem erro e termina avisando o vigia. Prova: `rodar.sh` (reaplicação) e a
    guarda do SQL.

## 6. Edge cases
- **Grupo de categoria sem categoria escolhida**: não garante escolha (categoria em branco). Cenário 171,
  bloco 4.
- **Grupo obrigatório só com opções desligadas** (`ativo` falso): conta como opção no cadastro, como a
  categoria que pode estar vazia no dia (ou que nem existe no cardápio); no dia, a vitrine mostra a
  escolha vazia e o pedido é recusado (critério 12). Recusar no cadastro exigiria olhar estoque e pausa,
  que mudam a toda hora. A vitrine tirar esse combo de montar é pendência do delivery (Resíduos).
- **Máximo 0 com mínimo 2**: sem limite, o mínimo continua valendo (`gruposParaGravar`).
- **Edição que tira todas as escolhas do combo só de escolhas**: recusada como combo vazio, e o combo
  fica com as escolhas de antes (bloco 5).
- **Aba antiga editando um combo só de escolhas que já existe**: recebe a frase de recarregar; nada muda.
- **Corrida de duas abas salvando o mesmo combo**: entre duas telas novas, a última gravação vence inteira
  (combo, composição e escolhas), sem mistura das duas, porque cada uma é uma transação. A aba aberta antes
  do deploy grava em duas transações (o combo, e depois as escolhas); se a tela nova salvar no meio e tirar
  tudo o que é fixo, a segunda chamada da aba antiga (apagar as escolhas) é recusada pelo gatilho adiado e
  o combo fica como a tela nova salvou (critério 18). Antes do ajuste, essa chamada esvaziava o combo.
- **Duas gravações diretas ao mesmo tempo no mesmo combo** (cada uma tirando uma parte): a conferência é
  uma por vez em cada loja, e a segunda enxerga o que a primeira tirou; a que esvaziaria o combo é
  recusada (critério 21, segundo ajuste). Antes do segundo ajuste, as duas passavam.
- **Preço próprio negativo de um item** ("-5" digitado no "preço para este combo"): recusado na tela e no
  banco com "Confira os preços dos itens: nenhum pode ser negativo." (critério 22), também quando ele
  deixa o total calculado zerado ou negativo, porque o preço dos itens é conferido antes do preço do combo
  (critério 24). No banco, zero continua valendo, como a constraint aceita. Na tela, o zero digitado vai
  como sem preço próprio e o item fica com o preço de catálogo (`precoCustomizado`, como a tela sempre
  gravou); é o que o PDV.md diz desde o ajuste da revisão do segundo ajuste. **Resolvido na rodada 330
  (TD089):** o zero digitado passou a gravar o item a R$ 0 neste combo, como o total calculado já contava;
  o vazio continua o preço de catálogo (`specs/campo-de-dinheiro-com-virgula.md`, decisão 9).
- **Preço que arredonda para zero** (0,004): a coluna guarda dois decimais e gravaria R$ 0,00; a tela e o
  banco conferem o preço já arredondado ao centavo (critério 17). Meio centavo vira R$ 0,01 e passa.
- **Preço NaN**: `numeric` aceita `'NaN'`, e `NaN <= 0` é falso no Postgres; a recusa confere `NaN`
  explicitamente.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem ela, a chamada com os grupos
   volta "função não encontrada" e o app cai no caminho de antes (sete parâmetros e as escolhas depois),
   com o combo só com o principal ainda recusado pelo banco antigo, como hoje.
2. Depois, a migration `20270413_combo_so_de_escolhas.sql` no SQL Editor. A conferência do fim dela
   recusa o banco em que quem grava o combo (`authenticated`) não pode tomar a trava do gatilho, e o SQL
   Editor, que roda o script numa transação só, desfaz o resto (critério 25). Em produção, lido em
   24/12/2026 pelo integrador, pode: `authenticated` executa a `pg_advisory_xact_lock(bigint)` e a
   `hashtextextended(text, bigint)`, e a conferência da migration cobre as duas.
3. Abas abertas antes do deploy continuam salvando os combos que salvavam (a função atende os sete
   parâmetros), em duas chamadas como antes: se a segunda (as escolhas) falhar, o combo com algo fixo fica
   salvo sem as escolhas, como já acontecia, e a tela antiga avisa. No combo sem nada fixo, recebem a frase
   de recarregar, e o gatilho adiado não deixa a segunda chamada esvaziar o combo que outra pessoa salvou
   na tela nova. Na tela nova, com a migration aplicada, nada é gravado pela metade.

## Resultado (2026-12-24)
Vistos falhando antes da correção, pelo motivo certo: na tela, 7 testes (a edição sem `p_grupos`, a lista
com "Produto removido · só o principal", as escolhas gravadas por fora, o combo só com escolhas opcionais
aceito, o combo só com o principal sem os grupos, a frase antiga do combo vazio e o recuo do banco antigo);
nos dados, `recusaDoCombo` não existia e `salvarCombo` devolvia só o id; a guarda do SQL sem a migration;
a descrição dos add-ons com "decisão 019", "NF-e/" e a barra; e o cenário 171, com a migration fora, caiu
em "FALHOU: 1. o combo só com o produto principal é aceito, também pela aba de antes do deploy (sete
parâmetros)", com as outras 2794 conferências passando.

Depois da correção: 45 testes novos (16 nas regras, 13 na guarda do SQL, 4 nos add-ons, 6 nos dados e 6
na tela), mais 1 reescrito nos dados (`salvarCombo` devolve `{ comboId, escolhasSalvas }`); 42
conferências no cenário 171. `npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco`
2837 conferências, 0 falhas, com a migration (então 20270346) aplicando duas vezes. `npm test`: 698
arquivos e 11349 testes, 11344 passando; das 5 falhas, uma era a guarda do nome das migrations (o número
reservado 20270346 não era data; o ajuste renumerou para 20270401) e quatro estouraram os 5 segundos com a
máquina em carga 29
(`telasSemUseApp`, `manuaisRotulosGuard`, `ProdutoModal` do delivery e `conteudoParte1`), que passam
rodando sozinhas. Migration nova ainda não aplicada no Supabase.

## Ajuste da revisão (2026-12-24)
A revisão adversarial trouxe 6 pontos menores; a de segurança confirmou 4 (B-1, B-2, A-1 e A-2); o
integrador pediu a renumeração da migration, o A-1 obrigatório e o B-1 corrigido ou registrado com motivo.
Cada ponto foi conferido no código antes de mexer; nenhum foi contestado.

### O que mudou, ponto a ponto
- **Renumeração (extra do integrador e ponto 5).** `git mv` de `20270346_combo_so_de_escolhas.sql` para
  `20270413_combo_so_de_escolhas.sql`, uma data de calendário maior que a última migration (20270412, na integração). O
  nome mudou no `vigia_aceitar`, no trecho desta rodada em `rodar.sh`, na guarda do SQL, neste spec, no
  PDV.md, no cenário 171, na conferência 4 do cenário 10 e nos comentários de `composicaoDoCombo.js`,
  `combos.js`, `gruposEscolha.js`, `ModalCombo.jsx` e `combos.test.js`. O número antigo só aparece
  neste spec, onde conta a história.
- **A-1, editar o combo com principal trocava o preço gravado pelo calculado (obrigatório).** Conferido:
  `ModalCombo.jsx` só preenchia o preço fixo quando `item_principal_id` era nulo, e `precoFinal` caía no
  calculado. Agora, na edição, o campo "Preço fixo do combo" abre com o preço que está valendo, com ou
  sem principal. O preço de um combo que existe só muda se a pessoa mudar esse campo; o "Preço total
  calculado" continua à vista, e apagar o preço fixo volta a usar o calculado. Escolhido preencher sempre,
  e não só quando o gravado difere do calculado: não depende da carga da composição nem de comparar
  centavos, e o preço não muda nem quando o cadastro do produto muda de preço.
- **B-1 e ponto 1, o combo vazio pela API (corrigido).** Conferido: as policies deixam gerente e
  administrador gravar direto nas cinco tabelas, e nada no banco conferia a regra depois da gravação. A
  migration ganhou o gatilho de restrição adiado `combo_nao_fica_vazio` (`DEFERRABLE INITIALLY
  DEFERRED`), em `combos` (ao inserir ou trocar o principal), `combo_produtos` e `combo_subprodutos` (ao
  sair linha ou mudar de combo), `grupos_escolha` (ao sair, mudar de combo, de mínimo, de origem ou de
  categoria) e `grupo_escolha_itens` (ao sair ou mudar de grupo). No fim da transação ele aplica a regra
  de `composicaoDoCombo` ao combo e recusa com as frases de `RECUSAS_DO_COMBO.vazio` e
  `RECUSAS_DO_COMBO.escolhaObrigatoria`. Por ser adiado, a `salvar_combo` pode apagar e regravar a
  composição e as escolhas na mesma chamada. Por não disparar em foto, descrição, chave do site nem
  ativo, o painel do delivery e o liga/desliga não esbarram nele, nem num combo vazio antigo. É `SECURITY
  INVOKER` (lê com a RLS de quem gravou, que só grava na própria loja) e sem `EXECUTE` para o visitante.
  A condição `WHEN (pg_trigger_depth() = 0)` deixa de fora a cascata: excluir o combo inteiro, ou excluir
  do cadastro o produto que era a única opção de uma escolha, continua livre. Barrar a exclusão do produto
  com a frase do combo confundiria quem está no cadastro de produtos; esse caso fica como resíduo, junto
  com a vitrine (abaixo). A parte (a) da sugestão, `combo_indisponivel` tratar o combo vazio como
  indisponível, é do delivery e fica como pendência.
- **B-1, a corrida com a aba antiga (corrigido).** A aba de antes do deploy grava em duas transações. Se a
  tela nova tirar o principal e puser escolhas entre as duas, a segunda chamada da aba antiga (apagar as
  escolhas) agora é recusada pelo gatilho, e o combo fica como a tela nova salvou. O edge case "corrida de
  duas abas" foi corrigido acima: dizia que a última gravação vencia inteira, o que não valia para a aba
  antiga.
- **B-2 e ponto 2, preço que arredonda para zero (corrigido).** Conferido: a tela fazia `Number(...) > 0`,
  o banco `p_preco_total <= 0`, e a coluna é `numeric(12,2)`. Agora a tela confere
  `Math.round(Number(p_preco_total) * 100) > 0` e o banco `round(p_preco_total, 2) <= 0`. Meio centavo
  arredonda para R$ 0,01 nos dois lados e passa.
- **A-2, erro técnico em inglês na tela (corrigido).** Conferido: `mensagemDeRecusa` repassava a mensagem
  crua de qualquer código fora de 42501 e PGRST202/42883. Agora só repassa P0001 e P0002, que são as
  recusas escritas para o operador (da função, do gatilho do combo e do gatilho de mesma loja). A chave
  estrangeira (23503, produto excluído do cadastro com o combo aberto) vira "Um produto deste combo foi
  excluído do cadastro. Tire ele do combo e salve de novo."; o estouro de valor (22003) vira "Um preço
  deste combo passou do limite. Confira os valores e salve de novo."; o resto, "Não deu para salvar o
  combo. Tente de novo.". A frase do 22003 vai além da sugestão, porque "tente de novo" não resolve um
  valor que vai estourar sempre.
- **Ponto 3, PDV.md sem ressalva.** A frase sobre gravar junto passou a dizer que vale com a migration
  aplicada e a página recarregada, e o que acontece antes disso. O PDV.md também ganhou a regra fora da
  função, o preço em centavos e o preço fixo na edição.
- **Ponto 4, fora do território.** `scripts/cenarios-banco/10-salvar-combo.sql` (conferência 4) segue
  listado em Arquivos como fora do território da construção. A guarda `src/lib/salvarComboSqlGuard.test.js`
  continua passando e cobrando o texto da 20261123, que a 20270413 substituiu; `src/lib` não é território
  desta rodada, e a anotação fica como resíduo.
- **Ponto 6, combo de montar sem opção no dia aparece na vitrine.** Conferido em `combo_indisponivel`, que
  só olha o principal e os outros produtos. Registrado como pendência da rodada do delivery (Resíduos),
  com a categoria que nem existe no cardápio contando como opção no cadastro.

### Critérios novos
16. A migration tem nome de data real (20270413), e a guarda do nome das migrations passa. Prova:
    `src/lib/migrationsNomeGuard.test.js` (antes do ajuste caía em "20270346_combo_so_de_escolhas.sql:
    20270346 não é uma data de calendário"); na guarda do SQL, "termina gravando a referência do vigia do
    banco" e "a reaplicação dos cenários de banco inclui a migration"; `rodar.sh` reaplica a 20270413.
17. O preço que arredonda para zero centavo é recusado na tela e no banco, também pela aba antiga, e meio
    centavo vira R$ 0,01. Prova: `composicaoDoCombo.test.js` ("preço que arredonda para zero centavo é
    recusado, como o banco grava"); guarda do SQL ("o preço é conferido já arredondado ao centavo, como a
    coluna guarda"); cenário 171, bloco 4 ("preço que arredonda para zero centavo é recusado, também pela
    aba antiga; meio centavo passa, como na tela" e "e o meio centavo fica gravado como R$ 0,01").
18. O combo não fica vazio por fora da `salvar_combo`: o combo criado direto sem nada, apagar as escolhas,
    mínimo 0, tirar a última opção, apagar a categoria e tirar o principal são recusados no fim da
    gravação, com a frase da tela, também com duas gravações ao mesmo tempo (segundo ajuste, critério
    21); na corrida, a aba antiga não apaga as escolhas da tela nova; continuam
    livres a edição pela função, a aba antiga no combo com algo fixo, os grupos do produto, o liga/desliga
    e a descrição, excluir o combo e excluir do cadastro o produto que era opção. Prova: cenário 171, bloco
    11 (16 conferências); guarda do SQL, "o combo não fica vazio por fora da função" (4 testes); a
    conferência da migration recusa a falta do gatilho adiado em qualquer das cinco tabelas.
19. Editar um combo não muda o preço dele sem a pessoa mudar o preço: a promoção só com o principal (R$ 15)
    e o combo com principal e escolha de bebida (R$ 25) continuam com o preço ao salvar só o nome, e o
    campo do preço fixo mostra o preço que está valendo. Prova: `CombosView.test.jsx`, "editar não muda o
    preço do combo sem a pessoa mudar" (3 testes; antes do ajuste, `salvar_combo` recebia 20 nos dois).
20. Nenhum erro técnico do banco aparece cru na tela ao salvar o combo: só P0001 e P0002 passam como
    vieram; produto excluído, valor estourado e o resto viram frases em português. Prova: `combos.test.js`,
    `mensagemDeRecusa` (4 testes) e `salvarCombo` ("opção excluída do cadastro: a exceção leva a frase em
    português").

### Vistos falhando antes, pelo motivo certo
- `migrationsNomeGuard`: "20270346 não é uma data de calendário".
- 9 testes: os 3 da tela recebiam `p_preco_total` 20 no lugar de 15 e 25, e o campo vinha vazio; os 5 dos
  dados recebiam o texto em inglês do banco ("violates foreign key constraint", "numeric field
  overflow", "duplicate key value"); a regra aceitava 0,004; a guarda não achava `round(p_preco_total, 2)`.
- Os 4 testes da guarda do gatilho, com o trecho do gatilho tirado da migration.
- Cenário 171 num Postgres próprio: com a migration de antes do ajuste aplicada, caiu em "FALHOU: 4. preço
  que arredonda para zero centavo é recusado, também pela aba antiga; meio centavo passa, como na tela";
  com o gatilho sem a regra, caiu em "FALHOU: 11. o combo criado direto na tabela, sem nada, é recusado
  no fim da requisição com a frase da tela". Com a migration do ajuste, as 60 conferências do 171 passam.

### Resultado do ajuste
14 testes novos (1 nas regras, 5 na guarda do SQL, 5 nos dados e 3 na tela) e 18 conferências novas no
cenário 171 (2 no bloco 4 e 16 no bloco 11, que é novo), agora com 60. `npm run lint` sem erro; `npm run
build` limpo; `npm run cenarios-banco` num Postgres próprio (porta 56461, desligado e apagado no fim):
2855 conferências, 0 falhas, com a 20270407 aplicando duas vezes. `npm test`: 698 arquivos e 11363
testes, 11360 passando na suíte cheia com a máquina carregada; as 3 falhas foram tempo esgotado em
arquivos que o ajuste não toca (`LayoutComanda`, `manuaisRotulosGuard` e `telasSemUseApp`), e os três
passam rodando sozinhos (30 testes). `migrationsNomeGuard` passa. Migration ainda não aplicada no
Supabase.

## Segundo ajuste da revisão (2026-12-24)
A revisão independente do ajuste pediu um ponto obrigatório (a corrida de duas gravações ao mesmo tempo
no gatilho `combo_nao_fica_vazio`) e um menor (as frases do A-2 para o preço negativo de um item e para a
quantidade estourada). Os dois foram confirmados no código e num Postgres próprio. O ponto obrigatório foi
corrigido com uma trava diferente da sugerida, pelo motivo e com a prova abaixo. A renumeração da migration
para 20270401, citada no pedido deste ajuste, já tinha sido feita no primeiro ajuste (`git mv` no commit
ba8660f): o arquivo `20270346_combo_so_de_escolhas.sql` não existe mais, e nada mudou nisso aqui.

### O que mudou, ponto a ponto
- **Obrigatório, o combo vazio por duas gravações ao mesmo tempo (corrigido).** Conferido: o gatilho
  adiado conferia o combo no COMMIT sem travar nada. Em READ COMMITTED, quando duas transações tiram cada
  uma uma parte do combo, cada conferência ainda vê a parte que a outra tirou, porque a outra não gravou;
  as duas passam, e o combo fica vazio à venda. Reproduzido num Postgres próprio (porta 56462), com o
  combo só de escolhas G1 e G2 obrigatórias criado pela `salvar_combo` e duas sessões psql ao mesmo
  tempo, como gerente da loja A com `SET LOCAL ROLE authenticated`, cada uma apagando uma escolha: 10 de 30
  combos vazios sem espera, 4 de 20 com `pg_sleep(0.2)` antes do COMMIT. O outro caminho do revisor
  (tirar o principal e, ao mesmo tempo, apagar a única escolha) deu 4 de 20. As sequências de uma
  requisição de cada vez continuavam recusadas, como o revisor disse.

  A correção: o gatilho, logo depois de achar o combo, lê o estabelecimento dele e toma
  `pg_advisory_xact_lock(hashtextextended('combo_nao_fica_vazio:' || v_tenant::text, 0))` antes de
  conferir. É a trava de transação por estabelecimento, o mesmo padrão das outras travas do sistema
  (`delivery_freio`, `caixa_retirada`, `chave_pix`, `taxas_pagamento`). A segunda conferência espera a
  primeira gravar, e as consultas seguintes (cada uma com a foto do banco daquele momento) já enxergam o
  que a primeira tirou. Com a trava, a mesma sonda deu 0 de 30 sem espera, 0 de 20 com 0,2 s e 0 de 40
  no caminho do principal com a escolha. A conferência da própria migration recusa o gatilho sem a trava,
  e a guarda do SQL cobra a linha e a posição dela (depois de achar o combo, antes da primeira consulta da
  regra), e que o gatilho não trava a linha do combo.

  **Por que não a trava da linha do combo** (`PERFORM 1 FROM public.combos c WHERE c.id = v_combo FOR NO
  KEY UPDATE`, a sugestão da revisão). Ela também fecha a corrida (0 de 50 na mesma sonda), mas entra em
  impasse com quem já trava a linha do combo e depois espera uma escolha que a outra requisição apagou.
  Provado com duas conexões, na sonda e no cenário 171 (bloco 12):
  - a aba antiga apaga as escolhas (`salvarGrupos`) enquanto a tela nova salva o mesmo combo: a
    `salvar_combo` trava a linha com o `UPDATE` e espera as escolhas que a aba antiga apagou; a aba
    antiga, no COMMIT, esperaria a linha. O banco acusa "deadlock detected" e derruba a `salvar_combo`
    da tela nova, e a aba antiga também é recusada (combo vazio): as duas perdem, e a pessoa da tela nova
    precisa salvar de novo. Com a trava do estabelecimento, a aba antiga é recusada e a tela nova salva;
  - excluir o combo enquanto outra requisição tira uma escolha dele: o `DELETE` do combo trava a linha e a
    cascata espera a escolha; com a trava da linha, a exclusão cai em impasse. Com a do estabelecimento,
    as duas terminam e o combo sai.

  Quem segura a trava do estabelecimento não espera mais nada até gravar (só lê), então não há ciclo.
  Também foi descartada a trava de transação por combo (a mesma função com o id do combo na chave): ela
  ocupa uma entrada da tabela de travas do Postgres por combo tocado, e um POST de milhares de combos com
  principal tomaria milhares de entradas numa transação só, numa tabela que todas as lojas dividem. A do
  estabelecimento ocupa uma. O custo é esperar alguns milissegundos quando duas gravações de combo da mesma
  loja terminam juntas; a loja B não espera a loja A (cenário 171, bloco 12).

  Limite registrado: a garantia vale em READ COMMITTED, que é o nível de toda requisição do PostgREST (não
  há como pedir outro pela API). Uma sessão direta em REPEATABLE READ conferiria com a foto do começo da
  transação; isso só está ao alcance de quem tem acesso direto ao banco.
- **Menor, as frases do A-2 (corrigido).** Conferido: o campo "preço para este combo" do produto ou
  subproduto é `type=number` com `min=0`, mas aceita "-5" digitado; `precoCustomizado` devolvia -5 e
  `recusaDoCombo` não conferia preço de item; a `salvar_combo` caía na constraint
  `combo_produtos_preco_customizado_check` (23514), e a tela mostrava "Não deu para salvar o combo. Tente
  de novo." a cada clique. E a quantidade 99999999999 dava 22003 ("value is out of range for type
  integer"), com a tela culpando o preço. Agora:
  - a tela (`recusaDoCombo`) e a `salvar_combo`, antes de gravar, recusam o preço próprio negativo de um
    produto ou subproduto do combo com a mesma frase, `RECUSAS_DO_COMBO.precoItem`: "Confira os preços dos
    itens: nenhum pode ser negativo.". Zero continua valendo, como a constraint aceita. Vale também para a
    aba antiga (sete parâmetros). As opções das escolhas já não chegavam negativas
    (`gruposParaGravar` grava acréscimo só quando é maior que zero);
  - a frase do 22003 passou a "Um valor deste combo (preço ou quantidade) passou do limite. Confira os
    valores e salve de novo.";
  - o 23514 não ganhou frase própria em `mensagemDeRecusa`: com a recusa antes, nenhum caminho da tela
    chega mais a ele, e 23514 é qualquer constraint de verificação (modo, nome, mínimo, máximo), então
    uma frase de preço poderia mentir. Ele continua caindo na frase genérica.

### Critérios novos
21. Duas gravações ao mesmo tempo no mesmo combo não o deixam vazio: a conferência da segunda espera a
    primeira gravar e recusa com a frase da tela; a loja B não espera a trava da loja A; a aba antiga que
    apaga as escolhas enquanto a tela nova salva, e a exclusão do combo enquanto outra requisição tira uma
    escolha, terminam sem impasse. Prova: cenário 171, bloco 12 (11 conferências, com duas e três
    conexões por dblink e a pausa forçada no meio do COMMIT; o mesmo bloco mostra que, sem a trava, a
    corrida existe, e que a trava da linha do combo cai em impasse); guarda do SQL, "trava o
    estabelecimento antes de conferir"; a conferência da migration recusa o gatilho sem a trava.
22. O preço próprio negativo de um produto ou subproduto do combo é recusado na tela e no banco, com a mesma
    frase, sem gravar nada; zero passa. Prova: `composicaoDoCombo.test.js` ("preço negativo de um item do
    combo é recusado"), `combos.test.js` ("preço negativo digitado num produto ou subproduto do combo é
    recusado na tela"), guarda do SQL ("cada recusa da tela é levantada pelo banco com a mesma frase") e
    cenário 171, bloco 4.
23. O estouro de valor (22003) diz que pode ser o preço ou a quantidade. Prova: `combos.test.js`
    (`mensagemDeRecusa`, com o "numeric field overflow" e o "out of range for type integer").

### Vistos falhando antes, pelo motivo certo
- 4 testes: a regra e os dados não tinham `RECUSAS_DO_COMBO.precoItem` e aceitavam "-5" (`undefined` e
  `null` no lugar da frase); o 22003 devolvia "Um preço deste combo passou do limite"; a guarda não achava
  a trava no gatilho (posição -1).
- Cenário 171 com a migration de antes deste ajuste: caiu em "FALHOU: 4. preço próprio negativo de um
  produto ou subproduto é recusado com a frase da tela, também pela aba antiga; zero passa" (a recusa
  vinha como "23514 new row for relation "combo_produtos" violates check constraint"); com essa
  conferência fora, caiu em "FALHOU: 12. com a trava, a segunda requisição espera a primeira terminar de
  gravar", e o combo da corrida terminou com 0 escolhas.

### Resultado do segundo ajuste
3 testes novos (1 nas regras, 1 nos dados e 1 na guarda do SQL) e 1 reescrito nos dados (a frase do
22003); a guarda "cada recusa da tela é levantada pelo banco com a mesma frase" passou a cobrir também a
frase nova. 12 conferências novas no cenário 171 (1 no bloco 4 e 11 no bloco 12, que é novo), agora com
72. `npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` num Postgres próprio (porta
56462, desligado e apagado no fim): 2867 conferências, 0 falhas, com a 20270407 aplicando duas vezes.
`npm test`: 698 arquivos e 11366 testes, 11365 passando na suíte cheia com a máquina em carga 20; a falha
foi tempo esgotado em `manuaisRotulosGuard`, que o ajuste não toca e que passa rodando sozinho (9 testes).
Migration ainda não aplicada no Supabase.

Para o integrador: é a primeira função `SECURITY INVOKER` do sistema a chamar `pg_advisory_xact_lock`
(as outras rodam como dono), então quem grava o combo (o papel `authenticated`) executa a trava. A função
é do próprio Postgres e aberta a todos por padrão, e os cenários provam com o papel `authenticated`; antes
de aplicar, vale conferir só lendo em produção:
`SELECT has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE');`
(tem de dar verdadeiro; falso faria toda gravação de combo ser recusada no COMMIT). Lido em produção pelo
integrador em 24/12/2026: verdadeiro. Desde o ajuste seguinte, a conferência da própria migration recusa
aplicar onde isso não vale (critério 25); a leitura prévia continua valendo como aviso antes de abrir o
SQL Editor.

## Ajuste da revisão do segundo ajuste (2026-12-24)
A revisão do segundo ajuste trouxe 3 pontos menores; o integrador pediu os três corrigidos, a mesma ordem
e as mesmas frases na tela e no banco, e o resultado da leitura em produção registrado aqui. Cada ponto
foi conferido no código antes de mexer; nenhum foi contestado. A migration continua 20270401, não
aplicada, editada no lugar.

### O que mudou, ponto a ponto
- **Ponto 1, a frase do PDV.md sobre o preço zero do item (corrigido).** Conferido: `precoCustomizado`
  (`dados/combos.js`) faz `parseFloat(...) || null`, então o "0" digitado no "preço para este combo" vai
  como nulo e o item fica com o preço de catálogo; o teste "zero e texto inválido voltam ao preço de
  catálogo, como a tela sempre gravou" (`combos.test.js`) já fixava isso. O PDV.md prometia "pode ser
  zero, mas nunca negativo", o que só vale chamando a API direto. A frase passou a dizer: pode ficar
  vazio ou zerado, e aí o item fica com o preço de catálogo; negativo é recusado na tela e no banco, com a
  frase que pede para conferir os preços dos itens. O comportamento da tela não mudou (deixar um item a
  R$ 0 pela tela é outra rodada, ver Resíduos). O edge case do preço negativo, que dizia "Zero continua
  valendo" sem dizer onde, foi corrigido: no banco vale, na tela vira o preço de catálogo.
- **Ponto 2, o preço dos itens conferido antes do preço do combo (corrigido).** Conferido com o exemplo
  da revisão: combo novo sem preço fixo, principal de R$ 20 e um subproduto com "preço para este combo"
  -25. O "Preço total calculado" mostra -R$ 5,00, o `precoFinal` vai -5, e a tela (como o banco) dizia
  "Informe o preço do combo.", escondendo o item errado até alguém digitar um preço fixo. Agora
  `recusaDoCombo` e a `salvar_combo` conferem o preço dos itens antes do preço do combo, na mesma ordem e
  com as mesmas frases: nome, substituir sem principal, o que o combo tem, preço dos itens, preço do
  combo (no banco, a quantidade vem depois, e a tela não a confere porque o campo não desce de 1). O teste
  que fixava a ordem antiga foi reescrito. Além da guarda de que o preço dos itens vem antes, entrou uma
  guarda que compara a ordem das recusas na regra da tela com a ordem das frases na função do banco, para
  as duas não voltarem a divergir. O PDV.md ganhou a frase de que a recusa aponta o item quando ele deixa
  o total zerado ou negativo.
- **Ponto 3, quem grava pode tomar a trava (corrigido).** Conferido: o bloco `DO $conf$` não conferia a
  permissão, e num banco em que `authenticated` não pudesse executar a trava a migration aplicaria sem erro.
  Reproduzido num Postgres próprio: com `REVOKE EXECUTE ON FUNCTION pg_catalog.pg_advisory_xact_lock(bigint)
  FROM PUBLIC`, a `salvar_combo` do gerente da loja A cai no fim da requisição com "42501 permission denied
  for function pg_advisory_xact_lock", que a tela traduz como "Seu usuário não pode alterar combos. Peça a
  um gerente ou ao administrador.". A
  conferência da migration agora recusa aplicar nesse banco, com a frase "combo_nao_fica_vazio: quem grava
  o combo (authenticated) não pode tomar a trava do estabelecimento (pg_advisory_xact_lock ou
  hashtextextended), e toda gravação de combo seria recusada.", só para quem aplica no SQL Editor, que
  roda o script numa transação só e desfaz o resto (como a 20260826 registra). Decisão: a conferência
  cobre também `hashtextextended(text, bigint)`, a outra função do Postgres que o gatilho chama com as
  permissões de quem grava para montar a chave da trava; tirar uma ou outra dá a mesma falha, e conferir as
  duas custa uma linha. A leitura do integrador em produção (24/12/2026, só leitura) foi só da trava:
  `has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE')`
  verdadeiro, e para `anon` também (o padrão do Postgres; o visitante não grava combo, as policies
  barram). A de `hashtextextended` não foi lida em produção, e esta sessão não lê produção; a conferência
  da migration cobre na hora de aplicar.

### Critérios novos
24. O preço dos itens é conferido antes do preço do combo, na tela e no banco, na mesma ordem e com a mesma
    frase: o item negativo que deixa o total calculado zerado ou negativo recebe "Confira os preços dos
    itens: nenhum pode ser negativo.", e não "Informe o preço do combo.". Prova:
    `composicaoDoCombo.test.js` ("o preço dos itens é conferido antes do preço do combo, na ordem do
    banco"); `combos.test.js` ("item negativo que deixa o total calculado negativo pede para conferir os
    itens, não o preço do combo"); `CombosView.test.jsx` ("item negativo que deixa o total calculado
    negativo pede para conferir os preços dos itens", o exemplo da revisão na tela); guarda do SQL ("o
    preço dos itens é conferido antes do preço do combo" e "as recusas vêm na mesma ordem na tela e no
    banco"); cenário 171, bloco 4 ("o item negativo que deixa o total zerado ou negativo pede para conferir
    os itens, como na tela, também pela aba antiga").
25. A migration recusa ser aplicada no banco em que quem grava o combo (`authenticated`) não pode executar
    `pg_advisory_xact_lock(bigint)` ou `hashtextextended(text, bigint)`; com as duas liberadas, aplica.
    Prova: cenário 171, bloco 13 (3 conferências: a migration lida do arquivo e aplicada inteira numa
    transação desfeita, sem mudança, com o `REVOKE` de `PUBLIC` da trava e com o da função da chave);
    guarda do SQL ("a conferência da migration recusa aplicar onde quem grava o combo não pode tomar a
    trava"). Em produção, a leitura do integrador deu verdadeiro para a trava.
26. O PDV.md diz o que a tela faz com o preço próprio vazio ou zerado de um item: fica o preço de catálogo;
    negativo é recusado. Prova: `combos.test.js`, "zero e texto inválido voltam ao preço de catálogo, como
    a tela sempre gravou" (já existia; a mudança é só do texto da regra). Mudou na rodada 330 (TD089): o
    zero é o item a R$ 0 e o vazio é o preço de catálogo; o teste virou "zero digitado é o item a R$ 0
    neste combo" e "vazio volta ao preço de catálogo", e o PDV.md foi corrigido junto.

### Vistos falhando antes, pelo motivo certo
- 5 testes novos, antes de qualquer correção: a regra, os dados e a tela recebiam "Informe o preço do
  combo." no lugar da frase dos itens (na tela, com "Preço total calculado -R$ 5,00" à vista); a guarda da
  ordem achava a frase dos itens depois da do preço do combo (posição 3346 contra 2866); a guarda da
  conferência não achava `has_function_privilege` no bloco `DO $conf$`.
- A guarda "as recusas vêm na mesma ordem na tela e no banco" passava antes (as duas na ordem antiga). Com
  a tela corrigida e o banco ainda não, caiu (a tela com o preço dos itens antes, o banco depois), e
  passou com a migration corrigida.
- Cenário 171 com a migration de antes deste ajuste, num Postgres próprio: caiu em "FALHOU: 4. o item
  negativo que deixa o total zerado ou negativo pede para conferir os itens, como na tela, também pela
  aba antiga" (2812 conferências passando até ali, o cenário para na primeira falha). O bloco 13, rodado
  sozinho no mesmo banco, passou na conferência com a trava liberada e caiu nas duas sem ela ("FALHOU: 13.
  sem a trava para quem grava o combo, a migration para, alto, em vez de deixar toda gravação de combo
  falhar" e "FALHOU: 13. e também sem a função que monta a chave da trava"), porque a migration aplicava.
  Com a migration corrigida aplicada, as três passaram.

### Resultado do ajuste da revisão do segundo ajuste
6 testes novos (1 nas regras, 1 nos dados, 1 na tela e 3 na guarda do SQL) e 1 reescrito nas regras (o
teste do preço negativo do item perdeu a conferência da ordem antiga, que foi para o teste novo, virada).
4 conferências novas no cenário 171 (1 no bloco 4 e 3 no bloco 13, que é novo), agora com 76. `npm run
lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` num Postgres próprio (porta 56463,
desligado e apagado no fim): 2871 conferências, 0 falhas, com a 20270407 aplicando duas vezes. `npm test`:
698 arquivos e 11372 testes, todos passando. Migration ainda não aplicada no Supabase.

## Resíduos (registrados, fora desta rodada)
- **Outros produtos de combo sem principal não baixam estoque**, no PDV (`estoqueDaVenda` filtra o item
  pelo id do principal) e no delivery (`delivery_baixas_da_venda`: "outros produtos só quando o item tem
  produto ou principal"). Já era assim antes desta rodada para o combo flexível com produtos fixos; as
  escolhas baixam. É do estoque (rodada 295) e do delivery.
- **`src/types/database.ts`** precisa de `p_grupos?: Json` em `salvar_combo` (é do integrador; o app
  passa o argumento sem depender do tipo).
- **`supabase/schema.sql`**: a nota de `salvar_combo` (oito parâmetros, grupos na transação) é da
  integração.
- **O nome do add-on "Pagamento por TEF"** usa a sigla; a descrição explica. Trocar o nome muda o que o
  Console mostra em outras telas e fica para o dono.
- **A janela entre deploy e migration**: até a migration, o app novo usa o caminho de antes, em que as
  escolhas vão numa segunda chamada (com o aviso e o "salvar de novo" no mesmo combo).
- **Combo de montar que fica sem opção continua na vitrine** (pontos 1, 6 e B-1 (a), pendência da rodada
  do delivery). `combo_indisponivel` só olha o principal e os outros produtos, então o combo sem nada fixo
  cuja escolha obrigatória não tem opção disponível aparece na vitrine e só é recusado no fechamento do
  pedido (bloco 9). Chegam a esse estado: as opções pausadas no dia, a categoria que não existe no
  cardápio, o produto que era a única opção excluído do cadastro (a cascata passa pelo gatilho de
  propósito, bloco 11) e o combo vazio gravado antes da 20270413. A correção é de lógica, não de formato:
  `combo_indisponivel` passar a dar verdadeiro para esse combo, com a regra de `composicaoDoCombo`.
  Consulta só de leitura que acha o combo vazio no banco:

  ```sql
  SELECT c.tenant_id, c.id, c.nome, c.ativo
    FROM public.combos c
   WHERE c.item_principal_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.combo_produtos cp WHERE cp.combo_id = c.id)
     AND NOT EXISTS (SELECT 1 FROM public.combo_subprodutos cs WHERE cs.combo_id = c.id)
     AND NOT EXISTS (
       SELECT 1 FROM public.grupos_escolha ge
        WHERE ge.combo_id = c.id AND ge.minimo >= 1
          AND CASE WHEN ge.origem = 'categoria' THEN COALESCE(ge.categoria, '') ~ '\S'
                   ELSE EXISTS (SELECT 1 FROM public.grupo_escolha_itens gei WHERE gei.grupo_id = ge.id)
              END);
  ```
- **`src/lib/salvarComboSqlGuard.test.js`** segue cobrando o texto da 20261123, que a 20270413 substituiu
  (inclusive a regra antiga "jsonb_array_length(v_subs) + jsonb_array_length(v_prods) = 0"). Passa, mas
  não guarda mais a função em vigor. Numa rodada que possa mexer em `src/lib`, anotar ali que a guarda
  atual é `comboSoDeEscolhasSqlGuard.test.js`.
- **`supabase/schema.sql`** também precisa da nota do gatilho `combo_nao_fica_vazio` nas cinco tabelas
  (integração).
- **Item a R$ 0 pela tela** (ponto 1 da revisão do segundo ajuste). **Resolvido na rodada 330 (TD089)**:
  `precoCustomizado` e o total calculado (`precoDoItemNoCombo`) usam a mesma leitura, o zero grava o item a
  R$ 0 e o vazio grava o preço de catálogo (`specs/campo-de-dinheiro-com-virgula.md`). O texto abaixo é o
  que valia antes. O zero digitado no "preço para este
  combo" vai como sem preço próprio (`precoCustomizado`), e o item fica com o preço de catálogo; ao mesmo
  tempo, o "Preço total calculado" do `ModalCombo` conta esse item como R$ 0 enquanto o modal está aberto.
  O preço do combo gravado é o que a pessoa viu (e a edição abre com ele, critério 19), mas ao reabrir o
  item aparece com o preço de catálogo. Vem de antes desta rodada. Deixar o item a R$ 0 pela tela pede
  outra rodada, mexendo em `precoCustomizado` e no total calculado juntos.

## Ajuste da integração (2026-12-24)
- **Número da migration.** Na integração, a branch já tinha a 20270405 (da main) e a 20270406 (rodada 295). Para a
  ordem de aplicação ficar a mesma da ordem dos números, a migration desta rodada passou de 20270401 para
  **20270407** (`git mv`), com o nome novo no `vigia_aceitar`, no `rodar.sh`, na guarda do SQL, no cenário 171
  (que lê o arquivo), no cenário 10, no PDV.md, nos comentários do código e neste spec. As linhas que contam a
  história dos ajustes continuam com o número da época.
- **A leitura em produção da trava** (ponto menor da revisão do terceiro ajuste): o passo 2 da seção 7 dizia que
  quem grava pode tomar a trava, mas só a `pg_advisory_xact_lock` tinha sido lida. Lida também a
  `hashtextextended(text, bigint)` em 24/12/2026, só leitura: `authenticated` executa as duas.

## Renumeração na integração com a main de 24/12/2026

A `main` ganhou a `20270331` e a `20270411` (já aplicadas em produção) enquanto as rodadas rodavam. A
migration desta rodada virou `20270413_combo_so_de_escolhas.sql` (`git mv`, com o nome novo no
`vigia_aceitar`, no `rodar.sh`, na guarda do SQL, no cenário 171 e nos comentários), depois da
`20270412` do estoque (rodada 295). A `20270331` pôs regras de gestão ativa em `combos`,
`combo_produtos` e `combo_subprodutos`; o cenário 171 roda com elas no mesmo banco.

### Ajustes da junção com a main (2026-12-24)

- **Login do cenário.** A `20270331` da main pôs regras de gestão ativa em `combos`, `combo_produtos`,
  `combo_subprodutos`, `grupos_escolha` e `grupo_escolha_itens`: só grava quem está ativo no cadastro com o
  cargo de gestão. O cenário 171 entrava com o login só de token (`teste.como`) e parou na primeira gravação
  ("new row violates row-level security policy combos_insert_so_gestao_ativa"). O gerente das lojas A e B
  passou a entrar com `teste.como_em_dia`, como a main fez nos cenários 10 e 137; o garçom e o caixa continuam
  com o login só de token, porque o bloco 7 prova a recusa deles. O cadastro dos dois gerentes é gravado com
  COMMIT antes das conexões do bloco 12, então a inserção dentro delas não espera ninguém.
- **Travas na hora de aplicar.** Trocar o gatilho (`DROP TRIGGER`) pede a tabela só para si, e quem chega
  depois espera na fila atrás da migration. Sem pedir as tabelas antes, a migration pegava `combos`, ficava
  esperando um relatório aberto em `combo_produtos`, e o cliente que abria o cardápio online esperava junto,
  sem fim. Agora as cinco tabelas dos gatilhos são pedidas de uma vez, antes do primeiro gatilho, na ordem da
  `20270331` (combos primeiro, a ordem do pedido do site e do salvar combo).
  - **Primeira versão (d671dc5c), errada com duas esperas:** meio segundo de `lock_timeout`, como a
    `20270331`. A revisão da integração provou que a espera vale para cada tabela da lista, e a migration
    segura as primeiras enquanto espera as outras. A `cardapio_publico` abre `grupos_escolha` antes de
    `combos`; com uma leitura segurando `combo_subprodutos` por 0,45 s e outra `combo_produtos` por 0,9 s, o
    cliente que abriu o cardápio esperava `combos` atrás da migration por mais de 1 s e o banco o derrubava
    com "deadlock detected", enquanto a migration terminava normalmente. A afirmação desta seção de que a
    espera curta resolvia o impasse só valia para uma espera.
  - **Agora:** o pedido não espera (`NOWAIT`). Com uma das cinco em uso, a tentativa desfaz o que pegou (a
    subtransação do `BEGIN ... EXCEPTION`) e a migration tenta de novo a cada 50 ms, por até 3 segundos;
    passado o prazo, para com "As tabelas dos combos estão em uso agora. Nada mudou: rode a migration de novo
    em alguns instantes." Ela nunca segura uma tabela enquanto espera outra, então nem o cardápio online nem a
    gravação direta pela API (que segura `combo_produtos` e no COMMIT lê `combos`) ficam presos atrás dela, e
    o `lock_timeout` de quem aplica não é tocado.
  - Prova: guarda `comboSoDeEscolhasSqlGuard.test.js` ("as travas das tabelas na hora de aplicar", quatro
    testes, o da ordem lido da própria `20270331`) e cenário 171, bloco 14: relatório aberto em
    `combo_produtos` (a migration fica tentando, o cliente é atendido na hora, ela desiste no prazo sem trocar
    gatilho e, repetida, passa sem mexer no tempo de espera de quem aplica) e duas leituras escalonadas (o
    cliente é atendido sem impasse, e a migration passa quando elas terminam). O caso das leituras
    escalonadas foi visto falhando com a primeira versão (o cliente recebeu "deadlock detected") e passou em
    quatro rodadas seguidas com a correção.
  - A `20270331` da main, já aplicada em produção, tem o desenho antigo; não roda de novo, e a lição ficou em
    `memory/learnings.md` para a próxima migration.
- A `20270412` (estoque) não ganhou o mesmo pedido: ela trava uma tabela só (`estoque_baixas_aplicadas`), que
  nenhum relatório lê, então não há ordem a seguir nem consulta longa na frente; a orientação de aplicar fora
  do horário de movimento continua.

