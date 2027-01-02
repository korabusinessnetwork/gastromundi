# Regras de Negócio — Cozinha (KDS)

## Objetivo
Apresentar os pedidos à produção em tempo real (Kitchen Display System), na ordem certa, permitindo marcar avanço de preparo e dando visibilidade de tempos e atrasos — substituindo a comanda em papel.

## Contexto
A Cozinha consome os pedidos criados no fluxo de venda (decisão 009): assim que um pedido com itens produzíveis é criado, ele aparece no KDS. É a persona Bea (cozinha) operando sob pressão, muitas vezes em ambiente de baixa luz — por isso o **tema escuro é prioritário** (ver `02_DESIGN_SYSTEM/`).

## Regras Gerais
- O KDS organiza pedidos em **colunas por status** (`em fila / em preparo / pronto`) ou por estação de produção.
- Cada comanda (`OrderTicket`) mostra itens, observações, horário e **tempo decorrido**.
- A cozinha avança o status **de cada rodada** (ver "Rodadas e total a fazer"): iniciar preparo (`em preparo`) e concluir (`pronto`); a situação da comanda é a da rodada menos adiantada, e isso atualiza o Pedido (ver `PEDIDOS.md`).
- **Priorização** por ordem de chegada (FIFO) por padrão; atraso (SLA estourado) destaca a comanda.
- Itens não produzíveis (ex.: refrigerante), os com "Vai para a cozinha preparar" desligado no cadastro (`products.produzivel`, F015), não saem na **via de produção impressa** nem contam na tela da cozinha: ver "O que não vai para a cozinha preparar" logo abaixo.

## Rodadas e total a fazer (rodada 251)
A mesa que pede mais um prato depois de a comanda ficar pronta volta para a fila, só com o prato novo.

- **Cada lançamento é uma rodada**, e cada rodada é um cartão, com a hora em que chegou, só os itens dela, o tempo e
  o atraso dela. Da segunda em diante o cartão diz qual é ("2ª rodada"). A rodada que já estava em preparo ou pronta
  fica onde estava.
- **A hora é a da chegada ao banco**, e não a do aparelho: o pedido lançado sem internet conta de quando subiu.
- **Avançar mexe só na rodada tocada.** Se outra estação avançou antes, a tela diz "Outra tela já mexeu neste pedido"
  e mostra como ele está. Se os itens saíram da comanda, ela diz "Este pedido saiu da comanda" e o cartão some. A frase
  aparece no recado preso no pé da tela, o mesmo do Acabou, com um botão de fechar. O toque errado tem volta, um passo
  por vez: "Voltar para a fila" (o tempo conta de novo da chegada) e "Voltar para o preparo" (o tempo do preparo
  continua de onde estava).
- **Item cancelado sai do cartão.** Cancelada só uma parte, sai primeiro o que ainda está na fila. A rodada sem item
  nenhum some, e o número das outras não muda.
- **O que não vai para a cozinha preparar não é rodada**, nem no banco nem na tela. O chopp lançado depois não vira
  cartão, não conta no número da rodada, no "pedidos na fila" nem na situação da comanda, e a comanda só de bebida não
  aparece na cozinha. A bebida lançada junto com um prato aparece no cartão dele, para quem monta a bandeja, e fica fora
  do Total a fazer. O item do delivery e o produto com escolha não guardam essa resposta do cadastro, então continuam
  aparecendo. Isso vale para o item novo: o que já está numa rodada continua nela, mesmo que alguém regrave a comanda
  com essa resposta trocada. A resposta é dada ao criar os produtos, e ainda não há tela para trocá-la depois
  (resíduo 10 de `specs/cozinha-por-rodada.md`).
- **Item transferido leva a situação dele** para a outra comanda: o que estava pronto chega pronto, e o que faltava
  continua na fila, contando de quando foi pedido. O caixa pode somar numa linha só o que veio de lançamentos
  diferentes, uma parte pronta e outra por fazer. O banco separa de novo, começando pelas unidades menos adiantadas,
  para não esconder num cartão pronto o que falta fazer. Quando não dá para saber de onde veio a unidade (a comanda de
  destino já tinha o produto, ou foi só uma parte dele), o prato pronto pode voltar para a fila. O contrário tem um
  caminho conhecido, quando a internet cai no meio da transferência (resíduo 9 de `specs/cozinha-por-rodada.md`). Sem
  nenhuma origem, é Aguardando, chegando agora, e também quando entram mais de 100 linhas de uma vez.
- **Pelo celular (rodada 342)** quem leva a situação é a própria função do banco, unidade por unidade, e o item não sai de novo
  no papel da cozinha.
- **Quem preparou assina só onde preparou.** O item transferido leva as horas, e não o nome de quem começou ou terminou,
  que fica na comanda de origem.
- **Total a fazer**, no topo: quanto há de cada produto na fila e em preparo, somando todas as comandas, o maior
  primeiro. Fechado é uma linha por produto, os seis maiores no computador e os quatro maiores no celular. "Ver todos"
  ou "Ver escolhas" abre a lista inteira com quantos de cada escolha embaixo ("6 Pizza grande", "4 Calabresa", "2
  Marguerita"). Combo é uma linha própria, nunca somada ao produto principal dele. O salão e o delivery somam juntos.
  A observação digitada fica no cartão e não divide a soma. O produto que o cadastro diz que não vai para a cozinha
  preparar fica fora, como na via de produção.
- **As faixas do topo não escondem a fila.** No computador e no tablet as três colunas têm uma altura mínima, onde cabe
  um cartão com o botão dele. Quando Acabou hoje e Total a fazer não deixam esse espaço, a tela rola.
- **A falha da cozinha não impede a venda**: se a conferência das rodadas falhar no banco, o lançamento é gravado do
  mesmo jeito, e a tela mostra em Aguardando o que nenhuma rodada tem. A situação que o navegador mandar junto não vale,
  então ninguém faz uma comanda nascer pronta provocando a falha. A única coisa que recusaria a gravação é o tempo
  esgotado no banco, e a procura da comanda de origem tem um teto de linhas para não chegar lá.
- As rodadas ficam em `pending.cozinha_rodadas` (`20270311_cozinha_por_rodada.sql`), conferidas por gatilho com os itens
  a cada gravação. Só o banco escreve ali: quem avança é a função `cozinha_mover_rodada`, que confere a permissão
  Cozinha, e o que o navegador mandar direto é jogado fora. `status_cozinha`, `em_preparo_em` e `pronto_em` viraram o
  resumo delas, e a aba aberta com a versão antiga continua avançando por ali.
- A via de produção não mudou. O botão do cartão imprime o que está no cartão.
- Sem a migration no banco, a tela é a de antes: um cartão por comanda.

## Acabou (rodada 231)
Quem está na cozinha tira o prato de todas as telas de venda sem chamar o gerente.

- Tocar no item do pedido abre a escolha: **Acabou, só hoje** (volta sozinho na meia-noite do fuso do
  estabelecimento) ou **Acabou, até eu avisar** (só volta quando alguém tocar em Voltou). O item que leva mais
  de um produto (combo, produto com escolha) pergunta antes qual deles acabou.
- A resposta aparece onde a pessoa está. Na ponta do item, o "Acabou?" vira **Acabou** em destaque (no combo e no
  produto com escolha, com o nome da parte: "Acabou: Batata frita"), e um recado fica preso no pé da tela, acima da
  barra de abas do celular. O recado do que deu certo some sozinho; o da falha fica até alguém fechar ou tentar de
  novo.
- No pedido que veio do delivery, o item guarda só o texto do que o cliente escolheu ("Sabor: Calabresa"), e não a
  escolha. Ali o aviso vale para o item inteiro (no combo, para um dos produtos que já vêm nele), e a janela já abre
  dizendo isso e por onde ir: avisar o gerente ou, se for um sabor, tocar nele num pedido feito na casa. O texto do
  item junta as escolhas, o adicional do próprio delivery e o que o cliente digitou, sem marca que separe um do
  outro, então a frase aparece também quando só há a observação digitada.
- O combo do delivery traz só o id dele, e o que ele leva é lido ao tocar. Por isso a ponta desse item continua com
  "Acabou?" mesmo com uma parte fora da venda; a janela mostra qual já está como acabou. Se a leitura falha, a janela
  diz que não carregou e oferece Tentar de novo.
- A faixa **Acabou hoje**, no topo da cozinha, mostra tudo o que está fora, quem avisou, a hora, até quando, e o
  botão **Voltou**.
- O prato sai na hora do caixa, do celular do garçom e do cardápio online. No caixa e na aba Pedido do celular
  ele continua no lugar, travado, com quem avisou e a hora. No cardápio online ele some, como o produto
  indisponível, e a sacola montada antes recebe "<nome> acabou, tire da sacola para continuar.".
- Combo que leva o prato (o principal ou o que já vem nele) também trava; a opção de escolha que acabou deixa de
  ser oferecida.
- O aviso vale também para quem estava com a janela de escolhas aberta, no caixa, na aba Pedido e no PDV rápido do
  celular: a opção que acabou sai da seleção e libera a vaga dela, a janela diz qual foi, no grupo e junto do botão
  de adicionar, e a escolha obrigatória volta a faltar. Se quem acabou foi o próprio prato, ou um produto que já vem
  no combo, ele não entra no pedido, com quem avisou e a hora.
- **O adicional do delivery não acompanha o aviso.** O adicional ligado a um produto (`complementos.produto_id`)
  continua à venda no cardápio online até alguém desligar em Delivery, como já acontece com o produto desligado no
  cadastro. Estender o Acabou a ele é decisão do dono.
- Sem internet, a página do Wi-Fi do caixa também não vende o que acabou (ver `PONTE.md`).
- É um aviso à parte (`produtos_em_falta`, `20270302_produto_acabou.sql`), separado de `products.active`: a volta
  sozinha nunca religa um produto que o dono desligou, e o espelho do delivery não republica o que ele tirou da
  internet. A gravação é só pelas funções `marcar_produto_acabou` e `desmarcar_produto_acabou`.
- O item já lançado numa comanda continua nela.
- **No celular do garçom, o item que acaba com o pedido aberto trava o lançamento** até a pessoa tocar em Tirar do pedido
  (rodada 316, decisão 068) ou, se o que acabou foi uma escolha, em Montar de novo (rodada 350). Vale para o que está no carrinho, na espera e no pedido da mesa, e também para o item pausado
  ou excluído. No caixa não: ele continua podendo vender o que já está na venda, porque o cliente pode estar com o último
  na mão. Sem o cardápio do banco (sem internet ao abrir, carga que falhou), nada trava.
- O cadastro de produtos (computador) e o Cardápio do celular mostram que o produto está como Acabou, com o Voltou
  para quem tem a permissão Cozinha. Quem não tem lê "Quem tem a permissão Cozinha pode avisar que voltou".

## Receita (rodada 346)
Quem cozinha lê a Ficha Técnica do prato sem sair da fila, só para ler e sem os custos (decisão do dono, 2026-12-30).

- O item que tem ficha técnica mostra **Receita** ao lado, no computador e no celular. Um toque abre a janela com quanto rende, os ingredientes com
  quantidade e unidade, e o modo de preparo. O Acabou continua no próprio item, com a janela dele.
- As quantidades são da receita inteira, com "Rende 4 porções" antes da lista. A tela não multiplica pelo pedido.
- Combo e item com escolha mostram a receita de cada produto, uma embaixo da outra, e dizem quais não têm ficha. Do delivery, a escolha do cliente é só
  texto, e a janela diz que ela está no pedido.
- Item sem ficha não tem o botão. Quando a leitura falha, o botão aparece em todos, e a janela diz o que houve e oferece Tentar de novo.
- As receitas são lidas uma vez, ao abrir a tela, depois da fila. A leitura que falhou se refaz ao tocar em Receita e quando a internet volta. A ficha
  mudada aparece quando a tela é aberta de novo.
- Ingrediente sem a unidade na ficha mostra a do produto ligado a ele. Sem produto, a janela diz "200, sem unidade na ficha".
- **O custo é só da gerência, também no banco.** A Cozinha lê pela função `fichas_da_cozinha` (`20270522`), que monta a resposta por lista do que pode
  sair e exige a permissão Cozinha. As chaves `fichas_tecnicas`, `compras`, `fornecedores`, `impostos` e `cmv_maximo` de `config` só aparecem para o
  gerente e o administrador ativos no cadastro.
- Sem a migration no banco, a tela é a de antes, sem o botão.

## Validações
- Só exibe pedidos em estados de produção (`criado`/`em preparo`); pedidos `entregue`/`cancelado` saem do painel.
- Marcar `pronto` exige que a rodada esteja `em preparo`; o banco recusa pular o passo.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Ver KDS | ✓ | ✓ | ✓ | ✓ | ✓ |
| Iniciar/concluir preparo e voltar um passo | com a permissão | com a permissão | com a permissão | com a permissão | ✓ |
| Reordenar/priorizar | ✓ | ✓ | — | — | ✓ |
| Avisar que acabou e que voltou | com a permissão | com a permissão | com a permissão | com a permissão | ✓ |
| Ler a receita do prato, sem os custos | com a permissão | com a permissão | com a permissão | com a permissão | ✓ |

A permissão Cozinha vem ligada nos quatro cargos e pode ser tirada por cargo ou por pessoa; o banco confere a
permissão efetiva em `cozinha_quem_avisa`.

## Exceções
- Comanda atrasada (acima do SLA) recebe destaque visual e alerta ao gerente/Jarvas.
- Falha de exibição (tela offline) não pode impedir a produção — via de produção impressa (F015) cobre esse caso: botão "Imprimir via de produção" por comanda no próprio KDS.

## Auditoria
- Registrar: horários de chegada, início e conclusão do preparo por rodada e quem executou. Ficam na comanda e, quando
  ela sai, na cópia dela em `comandas_arquivadas`.
- Cada "acabou" e cada "voltou" fica em `produtos_em_falta` com quem foi e a hora, mesmo depois de desfeito.

## Eventos Disparados
- `pedido.em_preparo` · `pedido.pronto` (refletem no Pedido)
- `cozinha.item.atrasado` (SLA por item/pedido)

## Consome
- `pedido.criado` → exibe nova comanda · `pedido.cancelado` → remove do painel.

## Configurações Futuras
- Múltiplas estações (chapa, montagem, bebidas), roteamento de itens por estação, métricas de tempo médio por item, fallback de impressão.

## Casos de Uso
- Nova comanda surge no painel ao ser vendida no PDV.
- Cozinheiro inicia o preparo e, ao terminar, marca como pronto.
- Comanda que passou do tempo é destacada para priorização.

## Critérios de Aceite
- [x] `pedido.criado` exibe comanda no KDS em tempo real
- [x] Avanço de preparo atualiza o Pedido e emite eventos
- [x] Tempo decorrido visível e atraso destacado
- [x] Tema escuro legível em ambiente de cozinha (ver Design System)

## Estado da Implementação

| Fase | Descrição | Status |
|------|-----------|--------|
| 1 | KDS (`src/features/cozinha/desktop/CozinhaView.jsx`) com 3 colunas por status (`aguardando`/`em_preparo`/`pronto`) — cada card mostra comanda/mesa, itens, observações e tempo decorrido, com destaque visual para atrasados (SLA fixo de 15min nesta fase, `SLA_MINUTOS_PADRAO` em `src/features/cozinha/dados/cozinha.js`). Ações `iniciarPreparo`/`marcarPronto` (`src/features/cozinha/dados/cozinha.js`) fazem a transição com guard otimista (evita duas estações avançarem a mesma comanda) e emitem `pedido.em_preparo`/`pedido.pronto` + log de auditoria. Realtime via `usePedidosCozinha` (`src/utils/hooks.js`, mesmo padrão de `useMesas`). **Nota de modelagem:** o "pedido" aqui é a própria comanda em `public.pending` (colunas `status_cozinha`/`em_preparo_em`/`pronto_em`, migração `20260711_cozinha_kds.sql`) — não existe tabela `pedidos`/`pedido_itens` separada como `docs/09_BACKLOG/mvp_operacional.md` descreve (modelo-alvo, não o estado atual; ver ADR-004). | ✅ 2026-07-06 |
| 2 | Múltiplas estações de produção, roteamento de itens por estação, SLA configurável por produto/estabelecimento | Pendente |
| 3 | Métricas de tempo médio por item | Roadmap |
| 231 | Acabou na cozinha: aviso pelo item do pedido, faixa com o Voltou, trava no caixa, no celular e no cardápio online (`src/features/cozinha/componentes/`, `src/features/cardapio/hooks/useAcabou.js`, `20270302_produto_acabou.sql`). Spec em `specs/acabou-na-cozinha.md`. | ✅ 2026-12-22, migration a aplicar |
| 251 | Cozinha por rodada: o que foi lançado depois volta para a fila, avançar e voltar por rodada, total a fazer, e o que não vai para a cozinha preparar fora da fila (`src/features/cozinha/regras/rodadas.js`, `src/features/cozinha/hooks/usePainelDaCozinha.js`, `20270311_cozinha_por_rodada.sql`). Spec em `specs/cozinha-por-rodada.md`. | ✅ 2026-12-22, migration a aplicar |
| 346 | Receita na cozinha, sem os custos, e o custo só da gerência também no banco (`src/features/cozinha/hooks/useReceitasDaCozinha.js`, `20270522_ficha_tecnica_na_cozinha_sem_custo.sql`). Spec em `specs/ficha-tecnica-na-cozinha.md`. | ✅ 2026-12-30, migration aplicada |
| F015 | Via de produção impressa (`src/features/impressao/dados/impressao.js` → `montarViaProducao`, botão por comanda no KDS) — enxuta, sem preço, só itens produzíveis; fallback de impressão para quando a tela está indisponível | ✅ 2026-07-06 |
