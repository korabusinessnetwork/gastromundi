# Regras de Negócio — Cozinha (KDS)

## Objetivo
Apresentar os pedidos à produção em tempo real (Kitchen Display System), na ordem certa, permitindo marcar avanço de preparo e dando visibilidade de tempos e atrasos — substituindo a comanda em papel.

## Contexto
A Cozinha consome os pedidos criados no fluxo de venda (decisão 009): assim que um pedido com itens produzíveis é criado, ele aparece no KDS. É a persona Bea (cozinha) operando sob pressão, muitas vezes em ambiente de baixa luz — por isso o **tema escuro é prioritário** (ver `02_DESIGN_SYSTEM/`).

## Regras Gerais
- O KDS organiza pedidos em **colunas por status** (`em fila / em preparo / pronto`) ou por estação de produção.
- Cada comanda (`OrderTicket`) mostra itens, observações, horário e **tempo decorrido**.
- A cozinha avança o status: iniciar preparo (`em preparo`) e concluir (`pronto`); isso atualiza o Pedido (ver `PEDIDOS.md`).
- **Priorização** por ordem de chegada (FIFO) por padrão; atraso (SLA estourado) destaca a comanda.
- Itens não produzíveis (ex.: refrigerante) podem ser configurados para não entrar no KDS — `products.produzivel` (F015, `20260721_produtos_produzivel.sql`) já existe e é respeitado pela **via de produção impressa**; o KDS em tela ainda mostra todos os itens ativos (filtro visual no painel fica para a Fase 3/roadmap).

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
- O cadastro de produtos (computador) e o Cardápio do celular mostram que o produto está como Acabou, com o Voltou
  para quem tem a permissão Cozinha. Quem não tem lê "Quem tem a permissão Cozinha pode avisar que voltou".

## Validações
- Só exibe pedidos em estados de produção (`criado`/`em preparo`); pedidos `entregue`/`cancelado` saem do painel.
- Marcar `pronto` exige que o pedido esteja `em preparo` (ou config. que permita direto).

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Ver KDS | ✓ | ✓ | ✓ | ✓ | ✓ |
| Iniciar/concluir preparo | ✓ | ✓ | — | — | ✓ |
| Reordenar/priorizar | ✓ | ✓ | — | — | ✓ |
| Avisar que acabou e que voltou | com a permissão | com a permissão | com a permissão | com a permissão | ✓ |

A permissão Cozinha vem ligada nos quatro cargos e pode ser tirada por cargo ou por pessoa; o banco confere a
permissão efetiva em `cozinha_quem_avisa`.

## Exceções
- Comanda atrasada (acima do SLA) recebe destaque visual e alerta ao gerente/Jarvas.
- Falha de exibição (tela offline) não pode impedir a produção — via de produção impressa (F015) cobre esse caso: botão "Imprimir via de produção" por comanda no próprio KDS.

## Auditoria
- Registrar: horários de início e conclusão de preparo por pedido/item e quem executou.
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
| 3 | Métricas de tempo médio por item, itens não produzíveis configuráveis para não entrar no KDS **em tela** (o dado já existe via `products.produzivel`, só falta o filtro visual no painel) | Roadmap |
| 231 | Acabou na cozinha: aviso pelo item do pedido, faixa com o Voltou, trava no caixa, no celular e no cardápio online (`src/features/cozinha/componentes/`, `src/features/cardapio/hooks/useAcabou.js`, `20270302_produto_acabou.sql`). Spec em `specs/acabou-na-cozinha.md`. | ✅ 2026-12-22, migration a aplicar |
| F015 | Via de produção impressa (`src/features/impressao/dados/impressao.js` → `montarViaProducao`, botão por comanda no KDS) — enxuta, sem preço, só itens produzíveis; fallback de impressão para quando a tela está indisponível | ✅ 2026-07-06 |
