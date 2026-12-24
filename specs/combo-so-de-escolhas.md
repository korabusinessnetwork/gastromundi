# Combos: a tela e o banco concordam sobre o combo só de escolhas, e os add-ons sem jargão (rodada 296)

## 1. Escopo
Dois defeitos do QA de 24/12/2026, frente de combos:

- **g11 (média).** A tela de combos (`ModalCombo.jsx`) deixava salvar o combo só com o produto principal,
  ou só com grupos de escolha, e a função `salvar_combo` (20261123) recusava os dois, porque contava só os
  produtos e subprodutos ("Adicione ao menos um produto ou subproduto ao combo."). E as escolhas iam depois,
  numa segunda chamada do navegador (`salvarGrupos`): se ela falhasse, o combo ficava gravado sem as
  escolhas. O que muda:
  - A regra do que um combo precisa ter é uma só, na tela e no banco, com as mesmas frases
    (`src/features/cardapio/regras/composicaoDoCombo.js` e a migration 20270346).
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
  substituir sem principal; combo vazio; só escolhas que não garantem nada; preço zero, vazio ou que não é
  número. As frases moram em `RECUSAS_DO_COMBO`, e a guarda do SQL confere cada uma, byte a byte, como
  `RAISE ... USING ERRCODE = 'P0001'`:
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
- `supabase/migrations/20270346_combo_so_de_escolhas.sql` (nova)
- `scripts/cenarios-banco/171-combo-so-de-escolhas.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (o
  trecho desta rodada: a migration nova na lista de reaplicação)
- `scripts/cenarios-banco/10-salvar-combo.sql` (só a conferência 4, fora do território reservado: ela
  exigia que o combo com o principal 101 e nada mais fosse recusado, que é o defeito; passou a mandar o
  combo vazio de verdade, sem principal, sem item e sem escolha, e a esperar a frase nova)
- `src/features/cardapio/regras/composicaoDoCombo.js` (novo: `RECUSAS_DO_COMBO`, `RECUSA_ABA_ANTIGA`,
  `grupoGaranteEscolha`, `recusaDoCombo`, `resumoDoCombo`)
- `src/features/cardapio/dados/combos.js` (`p_grupos`, `recusaDoCombo`, `salvarCombo` devolvendo
  `{ comboId, escolhasSalvas }` com o recuo, a frase da função ausente, `grupos_escolha(id)` na lista)
- `src/features/cardapio/dados/gruposEscolha.js` (`gruposParaGravar`, usada por `salvarGrupos`)
- `src/features/cardapio/desktop/combos/ModalCombo.jsx` (a regra única e a chamada única)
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
   principal, preço zero, vazio ou NaN, nome em branco e grupos fora do formato são recusados pelo banco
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
  categoria que pode estar vazia no dia; no dia, a vitrine mostra a escolha vazia e o pedido é recusado
  (critério 12). Recusar no cadastro exigiria olhar estoque e pausa, que mudam a toda hora.
- **Máximo 0 com mínimo 2**: sem limite, o mínimo continua valendo (`gruposParaGravar`).
- **Edição que tira todas as escolhas do combo só de escolhas**: recusada como combo vazio, e o combo
  fica com as escolhas de antes (bloco 5).
- **Aba antiga editando um combo só de escolhas que já existe**: recebe a frase de recarregar; nada muda.
- **Corrida de duas abas salvando o mesmo combo**: a última gravação vence inteira (combo, composição e
  escolhas), sem mistura das duas, porque cada uma é uma transação.
- **Preço NaN**: `numeric` aceita `'NaN'`, e `NaN <= 0` é falso no Postgres; a recusa confere `NaN`
  explicitamente.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem ela, a chamada com os grupos
   volta "função não encontrada" e o app cai no caminho de antes (sete parâmetros e as escolhas depois),
   com o combo só com o principal ainda recusado pelo banco antigo, como hoje.
2. Depois, a migration `20270346_combo_so_de_escolhas.sql` no SQL Editor.
3. Abas abertas antes do deploy continuam salvando os combos que salvavam (a função atende os sete
   parâmetros); no combo sem nada fixo, recebem a frase de recarregar. Nada é gravado pela metade.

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
2837 conferências, 0 falhas, com a 20270346 aplicando duas vezes. `npm test`: 698 arquivos e 11349
testes, 11344 passando; das 5 falhas, uma é a guarda do nome das migrations (o número reservado 20270346
não é data, resíduo abaixo) e quatro estouraram os 5 segundos com a máquina em carga 29
(`telasSemUseApp`, `manuaisRotulosGuard`, `ProdutoModal` do delivery e `conteudoParte1`), que passam
rodando sozinhas. Migration nova ainda não aplicada no Supabase.

## Resíduos (registrados, fora desta rodada)
- **Outros produtos de combo sem principal não baixam estoque**, no PDV (`estoqueDaVenda` filtra o item
  pelo id do principal) e no delivery (`delivery_baixas_da_venda`: "outros produtos só quando o item tem
  produto ou principal"). Já era assim antes desta rodada para o combo flexível com produtos fixos; as
  escolhas baixam. É do estoque (rodada 295) e do delivery.
- **`src/types/database.ts`** precisa de `p_grupos?: Json` em `salvar_combo` (é do integrador; o app
  passa o argumento sem depender do tipo).
- **O número 20270346 não é uma data** (dia 46), e a guarda `src/lib/migrationsNomeGuard.test.js` cobra
  data real depois de 20260928. O número foi reservado para esta rodada; a integração renumera.
- **`supabase/schema.sql`**: a nota de `salvar_combo` (oito parâmetros, grupos na transação) é da
  integração.
- **O nome do add-on "Pagamento por TEF"** usa a sigla; a descrição explica. Trocar o nome muda o que o
  Console mostra em outras telas e fica para o dono.
- **A janela entre deploy e migration**: até a migration, o app novo usa o caminho de antes, em que as
  escolhas vão numa segunda chamada (com o aviso e o "salvar de novo" no mesmo combo).
