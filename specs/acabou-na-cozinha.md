# Rodada 231: botão Acabou na cozinha, tira o prato de todas as telas de venda

## 1. Escopo
Hoje tirar um produto da venda é só de gerente e admin, no cadastro, longe da cozinha e sem volta sozinha.
O que muda:

- **Na cozinha (computador e celular)**, cada item do pedido vira um alvo de toque, com "Acabou?" na ponta.
  Tocar abre a escolha com dois botões grandes: **Acabou, só hoje** (volta sozinho amanhã) e **Acabou, até eu
  avisar** (só volta quando alguém tocar em Voltou). Antes dos botões, a frase diz de onde o prato sai. O item
  que leva mais de um produto (combo, produto com escolha) pergunta primeiro "O que acabou?".
- **A faixa Acabou hoje**, no topo da cozinha, mostra tudo o que está fora, quem avisou, a hora (com a data
  quando foi em outro dia), até quando, e o botão **Voltou**, num toque só.
- **No caixa do computador e na aba Pedido do celular**, o produto continua no lugar, travado, com "Acabou" e
  "Bea avisou às 19:40" onde fica o preço. O combo que leva o produto trava dizendo o que falta ("Acabou:
  Batata frita"). A opção de escolha que acabou deixa de ser oferecida.
- **No cardápio online** o produto, a opção e o combo somem, como o indisponível já some, e o pedido com a
  sacola montada antes é recusado com os recados que já existiam.
- **O servidor corta também**: `cardapio_publico`, `montar_grupo_escolha_delivery` e `criar_pedido_delivery`.
- **Os outros aparelhos recebem na hora**, pelo tempo real que já existe, com a linha do aviso e nada mais.
- **No cadastro de produtos** (lista e janela de edição) e no **Cardápio do celular** (onde fica o Pausar), o
  produto aparece como Acabou, com quem avisou, até quando, e o Voltou para quem tem a permissão Cozinha.
- Qualquer pessoa com a permissão Cozinha avisa e desfaz, e fica registrado quem foi e quando, nas duas pontas.

## 2. Fora de escopo
- A tela Cozinha não volta ao menu do computador (saiu a pedido do dono). O botão está na tela que abre pelo
  endereço e na do celular.
- A marca nas comandas abertas que têm o item, e a sugestão de outros pratos com o mesmo ingrediente (próximos
  passos, seção Resíduos). O item já lançado continua na comanda.
- `src/pages/mobile/modulos/pdv/PdvModulo.jsx` (PDV rápido, da rodada 230): ali o produto que acabou sai da
  lista pela regra central, sem o cartão travado.
- A aba Cardápio do Delivery (arquivos do PR 286) não mostra o aviso.
- Aplicar a migration no Supabase, backlog, notas de atualização e histórico do loop: ficam com o dono e com a
  integração.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-22, aprovado. Decisões dele: permissão Cozinha efetiva para marcar e desmarcar;
  só hoje e até eu avisar; não reutilizar `products.active`; gravação só por função; a Cozinha fora do menu.
- CLAUDE.md: tela não fala com o Supabase (`src/features/cardapio/dados/acabou.js`), regras puras com teste
  (`src/features/cardapio/regras/acabou.js`), tabela nova com RLS e a RESTRICTIVE de isolamento, `SECURITY
  DEFINER` com `search_path` fixo, migration idempotente que termina avisando o vigia, sem travessão nem emoji.
- **Decisões tomadas aqui:**
  - **Tabela própria (`produtos_em_falta`), e não coluna em `products`.** Em `products` a gerência grava direto
    pela RLS, e o "quem avisou" poderia ser escrito pelo navegador; o tempo real teria de levar o produto
    inteiro a cada troca de preço; e não haveria histórico. Na tabela, ninguém grava direto, a lista de
    produtos do app não muda (a tela publicada antes da migration lê o catálogo como sempre) e cada "acabou" e
    cada "voltou" fica guardado com o autor.
  - **Só hoje guarda a hora da volta.** A função calcula a meia-noite do dia seguinte no fuso do
    estabelecimento (`config_delivery.fuso` por `fuso_valido`, o mesmo do número do pedido) e grava em
    `volta_em`; quem lê compara com a hora de agora. É a mesma resposta de comparar as datas no fuso, sem
    procurar o fuso em cada produto do cardápio, sem tarefa agendada, e com a mesma conta no banco e no app.
  - **Um lugar só de decisão.** O `CatalogoProvider` põe o aviso que vale no próprio produto
    (`produto.acabou`), e `produtoVendavel` continua sendo a pergunta de quem põe item num pedido. A pergunta
    "aparece na grade?" ganhou nome próprio, `produtoNoCardapio` (ligado e de categoria de cardápio).
  - **Combo e opção no caixa seguem a regra que o cardápio online já tem para o produto desligado**
    (`combo_indisponivel`): o principal e o que já vem no combo derrubam o combo; a escolha do cliente só some
    da lista. O PDV não aplica essa regra ao produto desligado pelo dono hoje, e isso não mudou (Resíduos).
  - **No banco, o combo tem função própria (`combo_acabou`)** em vez de mexer em `combo_indisponivel`, que está
    fora do território e é redefinida pelo PR 286.
  - **A exclusão da linha é ignorada no tempo real.** Ela só acontece quando o produto sai do cadastro, e o
    catálogo dos outros aparelhos só relê ao voltar para o app: tirar o aviso ali devolveria à venda um produto
    que não existe mais.
  - **O canal ao vivo só abre depois da primeira leitura boa da tabela.** Sem a migration, a leitura responde
    que a tabela não existe, o app segue como hoje e não abre canal nenhum.
  - **Avisar de novo do mesmo jeito não muda nada** (continua quem avisou primeiro). Trocar o prazo fecha o
    aviso e abre outro, e os dois ficam no histórico.
  - **O Voltou não pede confirmação**: não apaga nada e se refaz tocando no item de novo.

**Por que é intuitivo.** A pergunta "Acabou?" está escrita em cada item, e a janela repete a pergunta com o nome
do prato. São dois botões, e cada um diz quando o prato volta. A frase do efeito vem antes do toque e a
confirmação depois ("Batata frita saiu da venda no caixa, no celular e no cardápio online."). Quem vende não
procura o prato que sumiu: ele está no lugar, com quem avisou e a hora. E em toda tela onde o aviso aparece, o
caminho de volta está ao lado.

## 4. Arquivos afetados
- `supabase/migrations/20270302_produto_acabou.sql` (nova), `supabase/schema.sql` (o trecho da tabela, das
  funções, da RLS e do tempo real) e `supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql` (a tabela nova na lista das
  que saem da publicação antiga)
- `scripts/cenarios-banco/131-acabou-na-cozinha.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
- `src/features/cardapio/dados/acabou.js` (novo), `dados/combos.js` (`buscarComposicaoDoCombo`),
  `dados/gruposEscolha.js` (`resolverOpcoes`)
- `src/features/cardapio/regras/acabou.js` (novo) e `regras/categoriasProduto.js`
- `src/features/cardapio/hooks/useAcabou.js` (novo) e `src/context/CatalogoProvider.jsx`
- `src/features/cozinha/hooks/useAvisosDaCozinha.js` e `useProdutosDoItem.js` (novos),
  `src/features/cozinha/componentes/` (novo: `AvisosDaCozinha`, `FaixaAcabou`, `JanelaAcabou`, cada um com seu
  `.css`; ficam fora de `desktop/` porque o celular usa as mesmas peças)
- `src/features/cozinha/desktop/CozinhaView.jsx` e `.css`,
  `src/pages/mobile/modulos/cozinha/CozinhaModulo.jsx` e `.css`
- `src/features/pdv/desktop/ProductGrid.jsx` e `.css`; `src/pages/mobile/hooks/useMobilePage.js`,
  `src/pages/mobile/tabs/pedido/PedidoTab.jsx` e `.css`
- `src/features/cardapio/hooks/useProdutos.js`, `desktop/ProdutosView.jsx` e `.css`,
  `desktop/produtos/AvisoAcabou.jsx` e `.css` (novos), `desktop/produtos/ModalCadastroProduto.jsx`;
  `src/pages/mobile/modulos/cardapio/CardapioModulo.jsx` e `.css`
- `docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`
- Testes novos: `src/lib/produtoAcabouSqlGuard.test.js`, `src/features/cardapio/regras/acabou.test.js`,
  `src/context/CatalogoProvider.acabou.test.jsx`, `src/features/cozinha/componentes/acabouNaCozinha.test.jsx`,
  `src/pages/mobile/tabs/pedido/PedidoTab.test.jsx`, `src/features/pdv/hooks/usePdvCelular.acabou.test.jsx`.
  Ampliados: os de `categoriasProduto`, `gruposEscolha`, `ProductGrid`, `useMobilePage`, `ProdutosView` e
  `CardapioModulo`; e `src/lib/segurancaReferenciasELoginSqlGuard.test.js`, que exige de toda tabela que aponta
  para `products` a trava de mesmo estabelecimento (a tabela nova entrou na lista das travadas).

### As linhas que mudaram nas funções grandes do cardápio online (para o integrador)
Cada função é a última definição, copiada inteira, mais só estas linhas. A guarda compara com a definição
anterior que estiver no repositório e reprova qualquer outra diferença.

| Função | De onde veio | Linha nova | Onde |
|---|---|---|---|
| `montar_grupo_escolha_delivery` | 20270204 | `AND NOT public.produto_acabou(pr.id, p_tenant)` | logo depois do `AND pr.active` da consulta por categoria |
| `montar_grupo_escolha_delivery` | 20270204 | `AND NOT public.produto_acabou(pr.id, p_tenant)` | logo depois do `AND pr.active` da consulta por lista |
| `cardapio_publico` | 20270207 | `AND NOT public.produto_acabou(p.id, v_tenant)` | logo depois do `AND p.active` dos produtos |
| `cardapio_publico` | 20270207 | `AND NOT public.combo_acabou(cb.id, v_tenant)` | logo depois do `AND NOT public.combo_indisponivel(cb.id, v_tenant)` |
| `criar_pedido_delivery` | 20270207 | `OR public.combo_acabou(v_combo.id, v_tenant)` | logo depois do `IF public.combo_indisponivel(v_combo.id, v_tenant)` |
| `criar_pedido_delivery` | 20270207 | `OR public.produto_acabou(v_prod.id, v_tenant)` | logo depois do `IF NOT v_prod.active` |
| `criar_pedido_delivery` | 20270207 | `AND NOT public.produto_acabou(pr.id, v_tenant)` | depois do `AND pr.active` da conferência das opções de lista |
| `criar_pedido_delivery` | 20270207 | `AND NOT public.produto_acabou(pr.id, v_tenant)` | depois do `AND pr.active` da conferência das opções de categoria |

**Junção com o PR 286** (migration 20270222, que redefine `cardapio_publico` com `foto_url` e `descricao` do
combo): se ele entrar na `main` antes, trocar o corpo de `cardapio_publico` na 20270302 pelo da 20270222 mais as
duas linhas da tabela. Sem isso a suíte reprova em "é a definição anterior mais as linhas do Acabou, e nada
mais". Se a 20270222 for aplicada em produção depois da 20270302, ela apaga as duas linhas: nesse caso, reaplicar
a 20270302 logo em seguida (é idempotente).

## 5. Critérios de aceite
1. Garçom, caixa, gerente e admin, com a permissão Cozinha, avisam que acabou; o aviso guarda quem foi e a hora,
   e nada do produto muda (preço, `active`, `produto_delivery`). Prova: bloco 1 do cenário 131; "chama a função
   do banco com o produto e o prazo..." em `CatalogoProvider.acabou.test.jsx`.
2. O banco confere a permissão efetiva: a do funcionário por cima da do cargo, a do cargo no estabelecimento por
   cima do padrão. Desligado, sem cadastro, de outra loja, cargo desconhecido, loja bloqueada pela mensalidade e
   visitante são recusados, com frase. Prova: bloco 2 do cenário 131; "quem pode avisar" na guarda.
3. Ninguém grava, reescreve nem apaga o aviso direto na tabela, nem a admin. Prova: bloco 3 do cenário 131; "o
   app só lê" na guarda.
4. Só hoje vale até a meia-noite no fuso do estabelecimento e volta sozinho, sem tarefa agendada; até eu avisar
   não vence. Prova: bloco 4 do cenário 131 (loja em Manaus e loja sem fuso); "só hoje volta sozinho na virada do
   dia, com a tela aberta e sem buscar nada"; "avisoVale" nas regras.
5. Avisar de novo não duplica, trocar o prazo deixa um aviso valendo, e o Voltou de outra pessoa desfaz, tudo no
   histórico. Prova: bloco 5 do cenário 131.
6. Uma loja não marca, não desfaz e não lê o aviso da outra. Prova: bloco 6 do cenário 131.
7. O cardápio online esconde o produto, a opção (lista e categoria) e o combo que leva o produto; com o Voltou
   fica idêntico ao de antes. Prova: bloco 7 do cenário 131.
8. A sacola montada antes é recusada com os recados que já existiam; o que não acabou passa com o preço de
   sempre; o item já lançado continua na comanda. Prova: bloco 8 do cenário 131.
9. A volta (sozinha ou pelo Voltou) não religa o produto que o dono desligou nem republica o que ele tirou da
   internet, com o espelho ligado. Prova: bloco 9 do cenário 131; "não toca em products..." na guarda.
10. O aviso e o Voltou chegam aos outros aparelhos na hora, num canal próprio, filtrado pelo estabelecimento,
    sem mexer nos outros; o aviso que chega no meio de uma leitura não se perde. Prova: bloco 10 do cenário 131;
    "o aviso de outro aparelho chega na hora...", "o canal do aviso é só dele..." e "aviso que chega no meio de
    uma leitura não se perde..." em `CatalogoProvider.acabou.test.jsx`.
11. Sem a migration, o catálogo e a cozinha são os de antes: os produtos vendem, nenhum canal novo abre, o item
    não vira botão. Falha na leitura tenta de novo sozinha e não apaga o que estava na tela. Prova: "banco ainda
    sem a migration, falha e internet" no contexto; "com o banco ainda sem a migration..." na cozinha.
12. Na cozinha, no computador e no celular, tocar no item abre a escolha com o efeito escrito, as duas opções
    avisam com o prazo certo e confirmam; cancelar e Esc não avisam; a recusa aparece na janela; o combo pergunta
    o que acabou, inclusive o que veio do delivery; a faixa mostra tudo e o Voltou devolve num toque. Prova: os
    14 casos de `acabouNaCozinha.test.jsx`, rodados nas duas telas.
13. No caixa e na aba Pedido do celular, o produto aparece travado com Acabou, quem avisou e a hora, e não entra
    no pedido, nem pelo Enter do leitor; o combo que o leva trava dizendo o que falta; o desligado pelo dono
    continua fora. Prova: "produto que a cozinha avisou que acabou" em `ProductGrid.test.jsx`;
    `PedidoTab.test.jsx`; "prato que a cozinha avisou que acabou..." em `useMobilePage.test.jsx`.
14. A opção de escolha que acabou deixa de ser oferecida, e o PDV rápido do celular não oferece nem aceita o
    produto. Prova: "resolverOpcoes, produto que acabou"; `usePdvCelular.acabou.test.jsx`.
15. O cadastro (lista e janela) e o Cardápio do celular mostram o aviso, com o Voltou para quem tem a permissão
    Cozinha e a explicação para quem não tem; o Pausar continua sendo a chave do gerente. Prova: os blocos da
    rodada 231 em `ProdutosView.test.jsx` e `CardapioModulo.test.jsx`.
16. A migration aplica duas vezes sem erro, e as funções grandes só ganharam as linhas da tabela da seção 4.
    Prova: "a migration 20270302_produto_acabou aplica de novo sem erro"; "é a definição anterior mais as linhas
    do Acabou, e nada mais" na guarda, nas três funções.

## 6. Edge cases
- **Item no carrinho quando o aviso chega** (ainda não lançado): continua no carrinho e pode ser lançado, como já
  acontece com o produto que o gerente desliga. A cozinha recebe o pedido e fala com o salão.
- **Marcado perto da meia-noite numa casa que fecha de madrugada**: só hoje volta à meia-noite do
  estabelecimento, mesmo com a casa aberta. Para esse caso existe o "até eu avisar".
- **Sem internet**: avisar e desfazer pedem conexão, com a frase que diz isso (o aviso não chegaria às outras
  telas). O que já estava marcado continua travado. Quem abre o app sem internet vende como antes, porque os
  avisos não vão na cópia guardada.
- **Dois aparelhos ao mesmo tempo**: a linha do produto fica travada durante a gravação e há um índice único de
  aviso aberto por produto; o segundo recebe o aviso do primeiro.
- **Produto que o dono desligou com o aviso aberto**: o Voltou avisa que ele continua fora porque está desligado
  no cadastro.
- **Item que não é um produto do cadastro** (produto excluído, combo de montar que veio do delivery): a janela
  diz para tocar no produto em outro pedido ou avisar o gerente.
- **Grupo de escolha obrigatório com todas as opções acabadas**: no cardápio online o produto fica indisponível,
  como já era; no caixa e no celular o seletor diz "Nenhuma opção disponível" e não deixa confirmar.
- **Relógio do aparelho errado**: a tela dele pode mostrar a volta antes ou depois; no cardápio online quem
  decide é o relógio do banco.

## 7. Ordem segura de publicação
1. Deploy do app. Ele funciona sem a migration: nada muda na tela.
2. Aplicar `20270302_produto_acabou.sql` no SQL Editor. Se o PR 286 já estiver aplicado, a versão a aplicar tem de
   ser a da junção (seção 4).
3. Conferir só lendo: `SELECT count(*) FROM public.produtos_em_falta;` e o cardápio online de uma loja aberto
   como antes.
4. Os aparelhos que já estavam com a versão nova aberta passam a mostrar o botão ao voltar para o app ou ao
   recarregar. A aba com a versão antiga continua vendendo como hoje, inclusive o prato que acabou: vale pedir
   para atualizar os aparelhos do salão. O cardápio online respeita o aviso na hora, porque quem corta é o banco.

Para voltar atrás sem mexer no app: reaplicar as três funções da 20270204 e da 20270207 e apagar a tabela; a tela
percebe que a tabela não existe e volta a ser a de antes ao recarregar.

## Resultado do build (2026-12-22)
16 de 16 critérios em sim. Vistos falhando antes, pelo motivo certo: no cenário 131, sem a migration, a primeira
chamada caiu em "function public.marcar_produto_acabou(integer, boolean) does not exist"; com a migration e cada
função grande na definição anterior, uma de cada vez, caíram "7. a batata que acabou sai da vitrine e o prato
fica", "7. a opção de lista que acabou sai das escolhas" e "8. o produto que acabou é recusado com o nome". No
app, as regras não carregavam; no contexto, 16 dos 17 testes (o que passava é o da vitrine sem login); na cozinha,
26 dos 28 (os 2 que passavam são o do banco sem a migration, que descreve o que continua); na grade, na aba
Pedido, nas opções, no cadastro e no Cardápio do celular, os testes novos do aviso. A guarda acusa quatro mutantes
da migration (sem o `OFFSET 0`, sem uma linha do Acabou, sem a RESTRICTIVE, sem o cadastro ativo).

Testes novos: 108, e 60 conferências no cenário 131. `npm run lint` sem erro; `npm test` 557 arquivos e 8455
testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1871 conferências, 0 falhas, com a migration nova
aplicando duas vezes. Medido no banco dos cenários, num cardápio de 600 produtos com 100 grupos de 60 opções e 20
avisos, o cardápio online foi de cerca de 0,11 s para 0,17 s. As telas foram conferidas por imagem, no
computador e em 380 px, com dados de demonstração. Migration ainda não aplicada no Supabase.

## Resíduos (registrados, fora deste item)
- **Próximos passos do dono**: marcar nas comandas abertas quem tem o item que acabou, avisar no carrinho ainda não
  lançado, e sugerir outros pratos com o mesmo ingrediente.
- **PDV rápido do celular** (`PdvModulo.jsx`): o produto some em vez de aparecer travado. Depois da rodada 230,
  trocar o filtro por `produtoNoCardapio` e travar o cartão, como na aba Pedido.
- **Leitor de código de barras por câmera** (`FEATURE_BARCODE_SCANNER`, desligado hoje): o código do que acabou
  responde "Código não encontrado". A busca com Enter, que é o caminho em uso, mostra o cartão com o aviso.
- **Aba Cardápio do Delivery** (PR 286): o item continua com a chave ligada, sem dizer que acabou.
- **Produto desligado pelo dono no caixa**: a opção de lista e o combo que o levam continuam sendo oferecidos no
  computador (no cardápio online não). Já era assim; não foi mexido.
- **`vendas` não está na lista da etapa 2 do Broadcast** (`supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql`): entrou
  na publicação pela 20270107 e ficou de fora do script. Vale incluir quando a etapa 2 for rodar.
