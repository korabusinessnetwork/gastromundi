# Regras de Negócio — Delivery

> **Status:** implementado e em produção. A vitrine pública (`/cardapio`), o
> painel de pedidos, o aceite automático, a confirmação pelo WhatsApp e o pedido
> sem CEP já estão no ar (código em `src/features/delivery/`, migrations
> `*_delivery_*` em `supabase/migrations/`). Este documento continua sendo a fonte
> de verdade da aba de Delivery e deve ser atualizado junto com cada mudança.

## Objetivo
Oferecer uma **vitrine pública de pedidos** (cardápio online) por estabelecimento,
onde o cliente final monta o pedido sem precisar de login, informa o endereço
(CEP ou, sem ele, cidade e bairro), vê a taxa de entrega da faixa que cobre esse
endereço e escolhe a forma de pagamento **na entrega** (ou na retirada). O pedido
entra no fluxo operacional do estabelecimento como uma venda normal.

## Contexto
- **Produto = SaaS multi-estabelecimento white-label** (decisão 017): a vitrine é
  servida no subdomínio do tenant (ex.: `casacoffeecolab.kora.codes/cardapio`) e
  usa **exclusivamente** a identidade do tenant (marca, cor, logo). Nada de marca
  de um cliente hardcodada.
- **Encaixa no sistema de planos (F013):** "Delivery" é um **módulo liberado pelo
  plano**. O comportamento se ajusta automaticamente conforme os módulos do plano
  (ver "Modos de operação").
- **Anon travado (Leva 16):** a superfície pública **não acessa tabela direto**.
  Todo acesso público passa por RPCs `SECURITY DEFINER` com preço/taxa
  **recalculados no servidor**.
- **Custo (bootstrap):** pagamento é **na entrega** (sem gateway/TEF) e o cálculo
  de taxa usa **faixas manuais + ViaCEP (grátis)** — zero custo recorrente.

## Modos de operação (definido pelo plano — F013)
O mesmo motor de dados atende os dois modos; a diferença é **de onde vem o
catálogo** e **para onde o pedido vai**. O modo é **derivado automaticamente dos
módulos que o plano do tenant libera** — não há toggle manual.

| | **Addon** (plano inclui PDV) | **Standalone** (plano só com Delivery) |
|---|---|---|
| Catálogo | **Sincroniza** com os `products`/`combos` existentes; Delivery só adiciona foto, descrição e complementos por cima | O **próprio admin do Delivery** vira o cadastro de produtos (grava no mesmo `products`) |
| Pedido cai em | `pending` → **Cozinha** existente → vira `venda` | `pending` → **mini-painel próprio do Delivery** (mini-KDS) |
| Apresentação | Módulo dentro do sistema | "Estabelecimento" completo, só com a face de Delivery |

> **Regra:** um tenant delivery-only é apenas um tenant cujo plano **não inclui o
> módulo PDV** mas **inclui o módulo Delivery**. Nenhuma tela de PDV é pressuposta
> no modo standalone.

## Superfície pública (segurança — inegociável)
O cliente anônimo **nunca** toca tabela diretamente. Três RPCs `SECURITY DEFINER`,
todas com preço/taxa **revalidados no servidor** (o front nunca envia valor
confiável):

| RPC | Entra | Sai |
|---|---|---|
| `cardapio_publico(slug)` | slug do tenant | categorias, produtos ativos disponíveis p/ delivery (foto, descrição, preço), grupos de complemento **e grupos de escolha do produto** (com a regra de cobrança), combos (com foto, descrição, o que vem neles e grupos de escolha), status aberto/fechado, `recebe_pedidos` (falso quando a assinatura do estabelecimento não está ativa) e, com a loja fechada, `abertura`: quando abre, os horários que dá para agendar (20270420) e, com limite por horário, os que já lotaram (20270502) |
| `calcular_taxa_entrega(slug, cep)` | slug + CEP | bairro (ViaCEP), taxa da faixa, tempo estimado — ou "fora da área de entrega" |
| `criar_pedido_delivery(slug, payload)` | carrinho + endereço + pagamento, e o horário marcado quando o pedido é agendado | nº do pedido + status; **revalida cada preço e a taxa server-side** antes de gravar |
| `delivery_contato_da_loja(slug)` | slug do tenant | só `{"whatsapp": dígitos ou null}`, o número que a loja cadastrou na aba Entrega para o botão **Falar com a loja no WhatsApp** (20270308); slug desconhecido, loja fora da vitrine e loja sem número respondem igual |
| `meus_pedidos_delivery(slug, dispositivo)` | slug + UUID do aparelho (um por loja desde 20270207) | os pedidos DAQUELE aparelho naquela loja (máx. 20), com status e, por item, o que o cliente escolheu (produto ou combo, escolhas, observação; 20270303, com até 200 escolhas detalhadas por pedido), para o **Pedir de novo**; o banco compara pela impressão do aparelho por estabelecimento e nunca guarda o id cru |

- As RPCs são `SECURITY DEFINER`, com `REVOKE FROM PUBLIC/anon` no que for tabela e
  `GRANT EXECUTE` só nas próprias funções.
- Preço, disponibilidade e taxa vêm **sempre** do servidor no momento do pedido;
  qualquer valor vindo do cliente é ignorado (previne adulteração).

## Fluxo do cliente (vitrine — login NÃO obrigatório)
1. **Cardápio** — categorias + cards de produto (foto, descrição, preço).
2. **Produto** — complementos (add-ons) e/ou **"monte seu"** (combo montável).
3. **Sacola** — revisão dos itens, subtotal.
4. **Quem é** — nome e telefone. O telefone é obrigatório (ver Validações).
5. **Como receber** — quando o estabelecimento aceita as duas coisas, o cliente
   escolhe primeiro entre **receber em casa** e **retirar no local**; a escolha
   decide o que a tela pergunta a seguir.
   - *Receber em casa*: **CEP é opcional**. Sabendo o CEP, o ViaCEP preenche
     cidade, bairro e rua; sem ele, o cliente informa **cidade + bairro** e a
     taxa sai da faixa por bairro — que nunca precisou de CEP. O avanço é
     liberado pela TAXA ter sido resolvida, não pelos 8 dígitos.
   - *Retirar no local*: só nome/telefone. A tela mostra o endereço da loja e
     **não há taxa** — o cálculo nem é chamado, para não recusar quem mora fora
     da área e está justamente indo buscar.
6. **Pagamento na entrega (ou na retirada)** — escolhe a forma pro motoboy levar,
   ou para pagar no balcão (ver abaixo).
7. **Confirmação / status** — nº do pedido e acompanhamento.
8. **Acompanhamento sem conta** — o navegador guarda uma identidade anônima
   (`dispositivo_id`, UUID gerado no aparelho) e o pedido nasce carimbado com
   ela. "Meus pedidos", no cabeçalho do cardápio, mostra os pedidos daquele
   aparelho com o status em linguagem de cliente ("Saiu para entrega"). O
   formulário de entrega também volta preenchido na visita seguinte.
   - É **portador de segredo**: quem tiver o UUID vê aqueles pedidos. Por isso
     ele é gerado com `crypto.randomUUID`, a RPC devolve no máximo 20 pedidos e
     **não devolve telefone, complemento do endereço, id do pedido nem o
     próprio aparelho**. Desde a 20270303 devolve também o que a pessoa escolheu
     em cada item, inclusive a observação que ela digitou.
   - Vale só naquele aparelho: trocar de celular ou limpar o navegador apaga o
     histórico dali. A tela diz isso, e oferece "Limpar deste aparelho" para
     quem pediu no celular de outra pessoa: saem o histórico, o endereço
     guardado, a sacola e o que já foi digitado na entrega.
9. **Login (opcional)** — só para salvar endereço/histórico entre aparelhos;
   nunca obrigatório. **Ainda não existe**: conta por telefone exige SMS pago
   (~US$ 0,055/mensagem, sem camada gratuita), o que está adiado por padrão na
   fase de bootstrap. A identidade por aparelho cobre o caso comum sem custo, e
   os pedidos dela poderão ser reivindicados por uma conta futura.

## Pedir de novo (rodada 232, migration 20270303)
Em **Meus pedidos**, cada pedido antigo tem o botão **Pedir de novo**: um toque
refaz a sacola com as mesmas quantidades, escolhas e observações, no cardápio e
nos preços de **hoje**. Nada é enviado: o caminho até confirmar é o de sempre, e
`criar_pedido_delivery` continua validando e cobrando.
- **Pedido antigo** é o entregue, o cancelado, ou o que passou de 6 horas (a loja
  que esquece de avançar a etapa não deixa o cliente sem o botão). No pedido que
  ainda está a caminho o botão não aparece, para ninguém mandar a mesma coisa duas
  vezes.
- **O que saiu do cardápio** é avisado pelo nome no alto da sacola, e o resto
  entra. Se nada do pedido está disponível, a tela diz isso e leva ao cardápio.
- **O item que mudou espera a pessoa conferir** e não entra sozinho: pergunta
  obrigatória nova, escolha que saiu (mesmo a opcional), máximo do grupo menor, a
  mesma opção em duas perguntas, ou escolhas de pedido antigo que não dá para ler.
  A sacola mostra o motivo e o botão **Conferir**, que abre o produto com o que
  sobrou já marcado; **Deixar de fora** tira o item da espera.
- **Opção com outro id não é opção que saiu:** salvar o produto ou o combo grava de
  novo os grupos de lista, e a opção ganha outro id. A página acha a escolha pelo
  nome da pergunta e da opção, no texto que o pedido guardou, e o item entra pronto.
  "Não está mais disponível" é só para o nome que não existe mais; na dúvida, o
  aviso é "As opções deste item mudaram desde o pedido".
- **Sacola que já tem itens:** a página pergunta se junta ou troca. Nada é apagado
  sem a pessoa responder, e o que esperava conferência só sai se ela escolher trocar.
- **Loja fechada, ou sem receber pedidos online:** o botão fica travado, com o
  motivo escrito embaixo.
- **Pedidos de antes da 20270207** guardavam as escolhas como a vitrine mandou. O
  banco devolve normalizado o que tem a forma aceita, e nulo o que não tem; o nulo
  vira item a conferir, nunca item montado sem as escolhas.
- **Pedido com mais de 200 escolhas somadas:** a leitura é pública e sem freio, então o
  banco detalha até 200 escolhas por pedido, dos itens com menos escolhas para os com
  mais. O item que passa volta sem a lista e vira item a conferir, como o de cima.
- **Combo** segue as mesmas regras, pelo `combo_id`. Toda linha de combo da sacola diz o
  que vem nele no cardápio de agora ("Vem no combo: Peixe frito, Suco"), porque o dono
  troca o combo do dia sem trocar o nome. No produto refeito aparece a descrição de hoje.
- **Regras puras:** `src/features/delivery/regras/pedirDeNovo.js` e
  `escolhasPeloNome.js`. A linha da sacola é montada em um lugar só
  (`montarLinhaDaSacola`, em `carrinho.js`), o mesmo que o produto aberto pelo
  cardápio usa.
- **Próximos passos, fora desta rodada:** o último pedido em destaque no topo do
  cardápio e a mudança do momento da avaliação.

## Pagamento na entrega (grátis — sem gateway)
O cliente **seleciona a forma pro motoboy levar**:
- **Dinheiro** — com campo **"troco para quanto"** (calcula o troco a levar).
- **Pix** — na entrega.
- **Cartão** — com flag **"levar maquininha"** (crédito/débito na porta).
- **Desde 20270204:** com cartão, o cliente responde **crédito ou débito**
  (`delivery_pedidos.cartao_tipo`), obrigatório para avançar. É o que o caixa e a
  nota fiscal precisam para fechar certo. Na **retirada no local** não há o
  interruptor da maquininha, e o servidor ignora `levar_maquininha` na retirada.

Nenhuma cobrança online é feita. Alinhado à regra de custo (bootstrap): nenhum
gateway/TEF é necessário.

## Taxa de entrega por distância (faixas manuais — grátis)
- O dono cadastra **faixas de taxa** no painel: **bairro → R$X** e/ou **faixa de
  CEP (início–fim) → R$X**.
- No pedido, ViaCEP (grátis) resolve o **bairro** a partir do CEP; o sistema casa
  com a faixa cadastrada e aplica a taxa.
- Sem correspondência em nenhuma faixa → **"fora da área de entrega"** (bloqueia o
  checkout com mensagem clara — prevenção de erro > mensagem de erro).
- Sem API paga de distância/rota nesta fase (decisão de custo do dono para evoluir).

## Modelo de dados
**Reusa (não duplica):**
- `products`, `combos` / `subprodutos` / `combo_subprodutos` — catálogo e motor do
  "monte seu" + baixa de estoque.
- `clientes` — quando o cliente opta por se identificar.
- `pending` — **o pedido de delivery cai aqui** (tabela com Realtime): aparece na
  Cozinha (addon) ou no mini-painel (standalone) e depois vira `venda` normal.

**Tabelas novas (todas com `tenant_id` desde o nascimento — multi-tenant/RLS):**
- `produto_delivery` — `foto_url`, `descricao`, `disponivel_delivery` (a tabela
  `products` hoje só tem `emoji`, sem foto/descrição). **Fotos no Supabase
  Storage** (bucket `delivery-fotos`): grátis no free tier (1 GB storage + 5 GB
  egress/mês cobrem milhares de aberturas de cardápio). Otimização obrigatória p/
  manter no grátis: **WebP no upload + thumbnail no grid** (foto cheia só ao abrir
  o produto) + `Cache-Control` agressivo. Egress é somado entre todos os tenants
  do projeto → migrar pro Pro (US$ 25/mês, 250 GB egress) só quando o volume real
  pedir (decisão de custo do dono, com número na mão).
- `grupos_complemento` + `complementos` — add-ons por produto (ex.: "Ponto da
  carne", "Adicionais": +bacon R$4), com `min`/`max` de escolha por grupo.
- `grupos_escolha` + `grupo_escolha_itens` — o **outro** modelo de opções, o
  que a aba Produtos cadastra (ver `PDV.md`, "Grupos de escolha"). Desde
  `20261219` a vitrine lê **os dois**: `cardapio_publico` concatena os grupos
  de complemento com os grupos de escolha do produto, e o modal do produto
  mostra tudo junto. Antes disso, quem configurava os extras em Produtos
  abria a vitrine e via o modal **vazio**, sem aviso nenhum.
  - Os dois modelos continuam separados no banco: não há cópia de um para o
    outro, a vitrine só passou a ler os dois. Cadastrar em qualquer uma das
    abas funciona.
  - O grupo de escolha leva a **regra de cobrança** (`somar` / `a mais cara` /
    `média`) para a vitrine, então "escolha 4 sabores" cobra uma pizza e não
    quatro. Grupo de complemento não tem regra e continua somando.
  - Quem cobra é o servidor: `criar_pedido_delivery` valida que cada opção é
    de um grupo daquele produto, cobra o `min`/`max` do grupo e recalcula o
    preço por `preco_grupo_escolha_delivery`. O preço do modal é só exibição.
  - A conta é a **mesma do PDV** — `precoDoGrupo` (`src/lib/combos.js`) é
    importada pela vitrine, e `vitrineGruposEscolhaSqlGuard.test.js` prende o
    SQL e o JS um ao outro.
### Aceite automático (20261220)

`config_delivery.aceite_automatico` (nasce **false**). Ligada, o pedido
**nasce** `em_preparo` em vez de `recebido` — dentro da mesma transação que
o cria, não num `UPDATE` depois. Isso importa: no front, o aceite só valeria
com o painel aberto (e a chave existe justamente para quem não está olhando
a tela), abriria uma janela em que o pedido está "aguardando" já aceito, e
dois painéis abertos disparariam dois updates.

O que **não** muda: loja fechada, pedido mínimo, endereço fora de área e item
indisponível continuam recusando o pedido **antes** de ele existir. Aceitar
sozinho pula o clique de quem ia aceitar mesmo, não a regra. Cancelar continua
válido (`em_preparo` → `cancelado`).

Efeito colateral tratado: o aviso de pedido novo filtrava por `'recebido'`.
Com a chave ligada o pedido nunca passa por lá, então `detectarNovosPedidos`
passou a alertar também o `em_preparo` inédito — senão a chave silenciaria a
cozinha. Quem impede alerta repetido é o id já conhecido, não o status.

### WhatsApp: link, não API (custo zero)

Não há integração paga. `linkWhatsApp` monta um `https://wa.me/<numero>?text=…`
com a mensagem pronta; abrir é um clique e **quem envia é a pessoa**, do
próprio aparelho/WhatsApp Web. Nenhum token, nenhuma conta de negócio,
nenhuma janela de 24h — e nada é enviado sem alguém apertar.

- `mensagemPedidoAceito` — confirmação: número, **itens pedidos** (com
  complementos e observação), total, forma de pagamento e o **endereço de
  volta para o cliente conferir**. É aqui que o item trocado aparece enquanto
  ainda dá para refazer na cozinha.
- `mensagemPedidoEmRota` — "saiu para entrega", com entregador (quando
  atribuído), endereço e quanto separar em dinheiro.
- `mensagemDoStatus` / `linkWhatsAppDoPedido` — escolhem o texto pelo status
  do pedido. É o que deixa **um** botão no cartão servir o pedido inteiro:
  quem aperta não escolhe qual mensagem mandar.
- `config_delivery.whatsapp_no_aceite` abre a aba sozinha ao aceitar **e** ao
  marcar que saiu para entrega. Desligada, o botão do cartão continua ali.

**Limite do modelo gratuito:** exige alguém clicando. Disparo automático (sem
clique) exigiria a API oficial do WhatsApp Cloud, que é paga por conversa e
está adiada por padrão na fase de bootstrap — decisão do dono.

- `config_delivery` — 1 linha por tenant: aberto/fechado, horário de
  funcionamento, pedido mínimo, tempo de preparo, as **faixas de taxa**
  (jsonb: `[{ tipo: 'bairro'|'cep', ...valor, taxa }]`) e `permite_retirada`
  (aceita retirada no balcão — o endereço mostrado ao cliente é o
  `endereco_origem`, o mesmo da taxa por km).
- `delivery_pedidos` + `delivery_pedido_itens` — histórico próprio do delivery
  (cliente, endereço, taxa aplicada, forma de pagamento, troco, flag maquininha,
  `tipo_entrega`: `'entrega' | 'retirada'`, `cidade` e `dispositivo_id`),
  espelhado no `pending` para o
  fluxo operacional. Na retirada o espelho começa com **RETIRADA NO LOCAL** —
  é a primeira palavra que a bancada lê, e é o que evita o pedido sair na
  mochila de um entregador.

> **RLS:** ao criar as tabelas/funções no Supabase, a RLS precisa ser configurada
> no painel. As RPCs públicas são a **única** porta do anon; tabelas ficam fechadas.

## Permissões
| Ação | admin | gerente | operador (caixa/garcom) | cozinha (permissão) | cliente (anon) |
|------|------|---------|----------------------------|---------|----------------|
| Ver cardápio público / pedir | — | — | — | — | ✓ (sem login) |
| Configurar cardápio delivery (foto, descrição, complementos) | ✓ | (parcial) | — | — | — |
| Configurar faixas de taxa / config | ✓ | (parcial) | — | — | — |
| Ver/gerenciar pedidos que chegam | ✓ | ✓ | ✓ (addon) | ✓ | — |
| Mini-painel de pedidos (standalone) | ✓ | ✓ | — | — | — |

## Validações
- Preço e taxa **sempre** recalculados no servidor no momento do pedido.
- Pedido abaixo do **mínimo** configurado é bloqueado no checkout (mensagem clara).
- CEP **não é obrigatório**: o pedido é aceito com cidade + bairro quando a
  faixa por bairro cobre o endereço. CEP em branco é gravado como NULL.
- Endereço fora de qualquer faixa → bloqueia com "fora da área de entrega".
- Estabelecimento **sem nenhuma faixa cadastrada** → motivo próprio
  (`sem_area`), com o recado de que faltam as áreas de entrega. Não é a mesma
  coisa que endereço fora da área: tratar os dois igual fazia todo CEP ser
  recusado com "confira o CEP", e o campo parecia quebrado.
- Pedido de **retirada** em estabelecimento que não habilitou → recusado no
  servidor. O interruptor é do dono, e o payload é do cliente.
- Estabelecimento **fechado** (config/horário) → cardápio visível mas checkout
  desabilitado, com aviso humano.
- Estabelecimento **com a assinatura inativa** (vencida além da carência, ou
  cancelada) → cardápio visível, pedido travado antes da sacola e recusado no
  servidor (`GMV01`), com um recado neutro que não fala de pagamento (C12,
  migration 20270201).
- Complementos respeitam `min`/`max` por grupo antes de permitir avançar.
- **Telefone é obrigatório** e validado nas duas pontas (DDD 11..99 + 8 dígitos
  de fixo ou 9 de celular começando em 9). É o único caminho do estabelecimento
  até o cliente depois que o pedido entra — sem ele o pedido é um bilhete sem
  remetente e o botão de WhatsApp do painel fica inerte. Gravado só com os
  dígitos, como o cadastro de clientes.
- Inputs do cliente (CEP, endereço, observações) validados antes de qualquer
  operação no Supabase.

## Onde a venda do delivery é registrada
- **Mudou em 20261210.** Antes o espelho em `pending` aparecia na lista de
  comandas do PDV e era ELE que o caixa fechava para registrar a venda. Isso
  poluía a tela de quem atende no salão (ninguém vai servir aquela comanda) e
  fazia a venda de delivery nascer indistinguível de uma venda de balcão.
- Agora a venda é fechada pela **própria aba Delivery**, ao marcar o pedido como
  entregue, via `registrar_venda_delivery(pedido_id)` — venda, itens e pagamento
  numa transação só. Ela nasce com `vendas.origem = 'delivery'` e
  `vendas.delivery_pedido_id`, então o faturamento do delivery é separável do
  balcão.
- **Idempotente**: `delivery_pedido_id` é UNIQUE e a RPC devolve a venda que já
  existe. Clique duplo, eco do realtime e operador voltando na tela não rendem
  venda dobrada. Pedido **cancelado não vira venda**.
- A venda vem **antes** da mudança de status: se ela falhar, o pedido continua em
  rota e o operador tenta de novo. O contrário sumiria com o pedido do painel
  levando o dinheiro junto.
- O espelho em `pending` deixou de ser peça financeira e é apagado ao fechar a
  venda. Ele continua existindo para o que sempre foi útil de fato: a comanda que
  a **Cozinha** lê e a impressora imprime. O PDV não o lista mais
  (`comandasDoSalao`), nem na grade de comandas nem no total em aberto do caixa.
- **Desde 20270205 (revisão de 2026-12-18):**
  - Só **caixa, gerente ou admin** confirmam a entrega, e só com o pedido em rota.
  - A **receita** entra no Financeiro pela própria RPC, na mesma transação da
    venda, no dia local do estabelecimento.
  - O **estoque** baixava pelo aparelho que confirmou a entrega, a partir da
    lista que a RPC devolvia só quando a venda nascia. Lacuna: se a venda gravava
    e a resposta se perdia antes das baixas, a tentativa seguinte recebia
    `ja_existia` e o estoque daquela entrega nunca baixava.
  - O pagamento da venda é gravado como `credito` ou `debito` a partir de
    `cartao_tipo`. Pedido antigo com cartão e sem o tipo entra como crédito.
  - O comprovante de venda com origem delivery escreve **Taxa de entrega**.
  - Vendas entregues antes da 20270205 continuam sem baixa e sem receita;
    corrigir o histórico é decisão do dono. Em produção não existe nenhuma
    (conferido em 2026-12-19).
- **Desde 20270212 (TD039):** cada item da venda guarda a composição
  (`venda_itens.composicao`, os outros produtos do combo e as escolhas), no
  formato da venda do balcão e tirada da mesma lista que a baixa do estoque
  usa. Cancelar a venda no caixa devolve os mesmos produtos que a
  entrega baixou (o produto, os outros produtos do combo e as escolhas); o
  subproduto do combo não volta, como na venda do balcão. O nome na composição
  vai cortado em 40 caracteres, e composição acima de 16384 bytes fica nula,
  com a venda entrando do mesmo jeito. Aplicada em produção em 2026-12-19.
- **Desde 20270306:** o **estoque baixa dentro da própria RPC**, na mesma
  transação da venda, pelas mesmas `baixar_estoque` e `baixar_estoque_subproduto`
  do PDV, com a conversão do cadastro e a chave fixa por venda e produto. Venda e
  baixa entram juntas ou não entram, e a lacuna some. A conta é a mesma do app
  (`delivery_baixas_da_venda`, espelho de `estoqueDaVenda`). Baixa recusada não
  desfaz a venda: vai para `falhas` na resposta. Os avisos do Jarvas (venda acima
  do saldo, estoque no mínimo, baixa recusada e o agrupado de 3 recusas ou mais)
  nascem na mesma transação, pela `jarvas_registrar_alerta_estoque`. O aparelho
  (`useAvancarPedidoDelivery`) aplica na tela o saldo confirmado, deixa o evento
  do Jarvas de cada baixa e o rastro das recusadas em `operator_logs`. A lista do
  estoque não volta mais ao aparelho: o app antigo, sem ela, não baixa nada, e
  não há baixa dobrada. Aplicada em produção em 2026-12-23.

## Confirmação no WhatsApp ao aceitar
- Interruptor por estabelecimento (`config_delivery.whatsapp_no_aceite`), **nasce
  desligado**: é uma aba que se abre sozinha, e isso só pode acontecer para quem
  pediu — quem aceita dez pedidos seguidos não quer dez abas.
- Ao aceitar (recebido → em preparo), abre o WhatsApp do cliente com a
  confirmação já escrita (`mensagemPedidoAceito`): número do pedido, prazo, total
  e forma de pagamento. O operador confere e envia. **Grátis** — é o navegador
  abrindo `wa.me`, sem API paga.
- Por que no aceite: o cliente já viu "Pedido enviado!" na tela dele; o que ele
  ainda não sabe é se a loja **viu** e vai fazer.
- Sem telefone utilizável, nada abre (o pedido exige telefone desde 20261208).

## Falar com a loja no WhatsApp (rodada 250, migration 20270308)

Migration aplicada em produção em 2026-12-23, depois do deploy do app.
O caminho contrário da confirmação: o **cliente** chama a loja. Pedido do dono
(2026-12-23).
- **Onde o dono cadastra:** aba Delivery, Entrega, campo **WhatsApp da loja**,
  logo abaixo de "Confirmar no WhatsApp". Máscara de telefone, confere ao sair
  do campo (ou no Enter) e grava só se mudou. Número que não existe não grava:
  a frase "Confira o número: DDD e o número completo, como (11) 91234-5678."
  fica embaixo do campo até a pessoa corrigir. Vazio é válido e esconde o botão.
  Quem cola o número como o WhatsApp mostra, com o +55 na frente, vê e grava só
  o DDD e o número. Nada é cortado em silêncio: sem o +, o que passa de 11
  dígitos aparece inteiro no campo e não grava (ajuste 1 da revisão). Com o +55
  escrito, o 55 sai sempre, então o número colado sem o DDD ("+55 9 8765-4321")
  não vira um número de DDD 55: a frase aparece e nada grava (ajuste da
  revisão). Quem **digita** o número com o "+" na frente, como o WhatsApp
  mostra, tem o mesmo resultado (desde a rodada 275, nas três telas): o "+"
  fica no campo enquanto o que vem depois ainda pode ser o 55, e quando chega o
  resto do número o 55 sai. Antes o "+" sumia na tecla, o 55 virava DDD, e
  "+55 98765-4321" digitado (sem o DDD) gravava um número de DDD 55. O "+"
  sozinho, ou com o 55 sem o resto, não é um número: a frase aparece e nada
  grava, em vez de o campo gravar vazio. O botão só abre número do Brasil: quem
  digita ou cola o número com o "+" e o código de outro país ("+51 987 654 321",
  um celular do Peru) vê o "+" no campo e a frase "Use um número do Brasil: o
  DDD e o número, como (11) 91234-5678."; nada grava, nas três telas (ajuste da
  revisão da rodada 275). Antes o "+" sumia e os dígitos viravam DDD (51 é
  Porto Alegre), e o botão abriria a conversa com um desconhecido.
- **Também nas Configurações (rodada 275):** o mesmo campo, com a mesma
  ajuda, a mesma máscara e a mesma frase de erro, está na aba Delivery das
  Configurações do computador e na seção Delivery das Configurações do celular
  (teclado de telefone, alvo de toque grande), no último cartão, logo acima do
  Salvar. Lá ele grava pelo botão **Salvar**, junto com o horário de abertura
  automática: o Salvar liga quando o horário ou o número mudou, e o número só
  vai na gravação quando a pessoa o mudou. Com o número errado, o Salvar não
  grava nada, nem o horário mexido junto: a frase fica embaixo do campo, o
  cursor volta para ele e aparece "Nada foi salvo: confira o número do WhatsApp
  da loja.". Depois de salvar, a frase diz o que foi gravado ("WhatsApp da loja
  salvo.", "WhatsApp da loja apagado. O botão saiu do cardápio online.",
  "Configurações salvas." com o horário junto, ou "Configurações salvas. O
  WhatsApp da loja foi apagado e o botão saiu do cardápio online." com o
  horário junto e o número apagado). As três telas usam a mesma
  lógica do campo (`useCampoWhatsappDaLoja`, em `features/delivery/hooks`).
- **Com dois aparelhos:** cada gravação da tela (de qualquer campo, ou o Salvar
  das Configurações) traz a configuração como o banco tem agora, e o campo passa
  a mostrar o número de lá (trocado ou apagado no outro aparelho), a não ser que
  a pessoa esteja no meio de uma mudança nele. Só grava o que a pessoa mudou no
  número que viu, então passar pelo campo, ou salvar outra coisa, nunca desfaz a
  troca feita no outro aparelho (ajuste da revisão da rodada 250, e as três telas
  desde a rodada 275).
- **O que fica no banco:** `config_delivery.whatsapp_loja`, só os dígitos (DDD e
  número), ou nulo. O CHECK `config_delivery_whatsapp_loja_valido` cobra a mesma
  régua do telefone do cliente no checkout (`telefone_br_valido` e
  `telefoneValido`): DDD de 11 a 99, fixo com 8 dígitos começando de 2 a 9, ou
  celular com 9 dígitos começando em 9. Grava quem já gravava a configuração do
  delivery (gerente e administrador do próprio estabelecimento, pela RLS da
  20260804 e da 20260807); nenhuma policy nova.
- **Como a vitrine lê:** pela função pública `delivery_contato_da_loja(slug)`,
  que resolve a loja com a mesma regra do cardápio (`delivery_tenant_por_slug`)
  e devolve só `{"whatsapp": "<dígitos>"}` ou `{"whatsapp": null}`. Slug
  desconhecido, loja fora da vitrine (plano sem o delivery), loja sem a
  configuração do delivery e loja sem número respondem igual. Nada além do
  número sai por ela. Como o cardápio, não olha a mensalidade: a loja que não
  está recebendo pedidos pelo cardápio continua com o botão.
- **Onde o cliente vê:** no cardápio, abaixo do cabeçalho, o botão **Falar com a
  loja no WhatsApp**, com a mensagem "Olá! Vim pelo cardápio online e tenho uma
  dúvida."; em Meus pedidos, um em cada pedido (inclusive o cancelado), com
  "Olá! Quero falar sobre o meu pedido <número>.". Abre `wa.me/55<dígitos>` em
  outra aba; quem envia é o cliente. Custo zero, sem API.
- **Sem número, sem botão.** Também sem botão, e sem erro na tela, com o banco
  ainda sem a função (o app sobe antes da migration).
- **Ordem de deploy:** o app antes, a migration depois. Sem a 20270308, a
  leitura da configuração cai para as colunas de antes, o campo (na aba Entrega
  e nas Configurações do computador e do celular) fica travado com "Este campo
  fica disponível assim que a atualização do sistema terminar." e o resto da
  configuração grava como sempre.

## Agendar pedido com a loja fechada (rodada 300, migration 20270420)
O cliente que abre o cardápio à noite deixa o pedido feito para o dia seguinte, em vez de ler "está fechado agora"
e ir embora. Pedido do dono (2026-12-24). Rende mais em marmitaria, padaria e confeitaria.

**Quando abre, para toda loja.** Com a loja fechada e o horário automático preenchido, o selo e o aviso do cardápio
dizem "Abre hoje às 18:00", "Abre amanhã às 11:00" ou "Abre segunda às 11:00". Daqui a uma semana a data vai junto
("Abre terça, 27/04, às 11:00"). Sem horário automático, o texto é o de sempre.

**A chave do dono.** Aba Delivery, Entrega, **Agendar com a loja fechada**. Nasce desligada (`agendar_dias` nulo).
Ligada, o dono escolhe até quando aceita: hoje e amanhã, até 3 dias ou até 7 dias. Só liga com o horário automático
preenchido; sem ele, a tela diz o que falta e leva até lá (o Gerente, que não abre as Configurações, lê que é para pedir
ao administrador). Ligada e depois sem o horário, a tela diz que está parada. O feriado e as férias se marcam nos dias em
que a loja não abre (seção seguinte), e a chave leva até lá.

**Que horários o cliente vê** (`delivery_janelas`, no banco):
- de 30 em 30 minutos, em hora cheia ou meia, dentro das faixas de abertura;
- o primeiro de cada faixa respeita o tempo de preparo a partir da abertura (abre 11:00 com 30 minutos de preparo:
  11:30; com 40 minutos: 12:00); o último é antes de fechar;
- só o que ainda não passou, até o último dia aceito no calendário da loja. A faixa que vira a meia-noite dá horário
  no dia seguinte, escrito "da madrugada";
- com a loja já aberta (ela abriu com o cliente na tela), só o que ainda dá tempo de preparar, com 5 minutos de folga:
  nenhum pedido chega à loja já atrasado;
- tudo no fuso da loja (`config_delivery.fuso`).

A lista sai do banco para o cardápio, e o pedido é conferido na mesma lista: a tela não calcula horário. Horário que
não está nela é recusado (`GMV02`), e nada é gravado.

**A loja abre ou fecha com o cliente na tela.** O que ele marcou para depois continua marcado, mesmo com a loja já
aberta, e só vai para agora se ele tocar em **Quero para agora**. Quem ainda não tinha marcado segue para agora,
avisado. Se o horário deixou de valer, nada é enviado até ele escolher outro. Se a loja parou de agendar enquanto ele
escolhia, a folha diz isso e quando ela abre, e não segue para o pagamento. A sacola não se perde.

**Os botões dizem o próximo passo.** Na folha da entrega, "Escolher o dia e o horário" quando é isso que vem, e "Ir para
o pagamento" com a loja aberta. Na folha do horário, "Seguir com amanhã, 11:30": quem olha outro dia depois de escolher
não vê mais a hora marcada na lista, e o botão continua dizendo qual ela é.

**Quantos agendados uma pessoa deixa em aberto** (`delivery_freio_do_agendado`). Os freios de todo pedido contam
minutos, feitos para a loja aberta, com alguém vendo; à noite, uma pessoa só juntaria centenas de pedidos falsos. O
agendado conta também o que ainda está em aberto naquela loja: **3 por aparelho**, e começar ou cancelar
um libera a vaga. O cliente lê "Você já tem 3 pedidos agendados aqui. Para marcar mais, fale com o estabelecimento.", com
a sacola e o horário como estavam. E **20 em 12 horas por endereço de rede**, com "Já foram agendados muitos
pedidos por esta internet. Tente por outra internet, ou peça quando o estabelecimento abrir."; cancelar não devolve essa vaga. A
impressão do endereço (nunca o endereço) fica guardada essas 12 horas, e não a 1 hora do pedido comum. Não há limite por
loja: com ele, uma pessoa fecharia a agenda para os clientes de verdade. Nem por telefone: a recusa contaria a um estranho que
aquela pessoa tem pedido marcado ali. O pedido para agora não muda.

**Na loja.** O pedido nasce no status `agendado`, também com o aceite automático ligado: **não cria a comanda, não vai
para a cozinha e não imprime**. Fica no grupo **Agendados** (computador e celular), na ordem do horário, com o dia e a
hora grandes.
- Na hora de começar (o horário marcado menos o tempo de preparo), o app avisa com o som e o aviso do pedido novo, em
  qualquer tela. Não há tarefa no servidor: quem avisa é o app aberto. O que ninguém começou fica em destaque,
  "Atrasado", e avisa de novo quando o app abre.
- **Quem é avisado é quem pode começar:** o caixa, o gerente e o administrador da loja com o módulo Delivery. O Caixa
  padrão não abre a tela do Delivery, então o aviso dele traz a lista e o botão **Começar o preparo** ali mesmo, no
  computador e no celular. Com só o garçom ou a cozinha logados, ninguém é avisado, e a chave diz para deixar um
  aparelho com o login do caixa ou da gerência.
- **O aviso do Caixa, ao tocar no X, encolhe para uma faixa no alto**, que empurra a tela para baixo e não cobre botão
  nenhum: quem está cobrando termina a venda, e um toque na faixa traz o aviso de volta. Ela fica até o pedido começar
  ou ser cancelado. O pedido só sai do aviso com prova: se a sessão caiu, se outra aba entrou em outro estabelecimento
  ou se a mensalidade bloqueou, o banco responde vazio sem erro, e a lista fica como estava.
- **A confirmação ao cliente** (Confirmar no WhatsApp, na aba Entrega) vale também aqui. No quadro do computador a
  mensagem abre sozinha ao começar. No aviso do Caixa o recado traz o botão **Avisar o cliente no WhatsApp**, com a
  mesma mensagem (hora marcada, itens e endereço), e fica até a pessoa avisar ou fechar.
- **Começar o preparo** (`comecar_pedido_agendado`) cria a comanda, manda para a cozinha e imprime, como um pedido
  normal, e põe o pedido em preparo. Pode quem aceita pedido hoje (caixa, gerente e administrador), ativo no
  cadastro e com a mensalidade em dia. Dois aparelhos ao mesmo tempo criam uma comanda só. Mais de 15 minutos antes
  da hora, a tela pergunta antes. No quadro do computador o caixa também começa; o resto do cartão continua da gerência.
  É o único caminho: mudar o status direto na API é recusado, também para a gerência, e o id da comanda só é sorteado
  nessa hora (até lá `pending_id` é nulo), para ninguém criar outra comanda no lugar dela.
- **A conexão caiu ao começar:** o banco pode ter começado ou não, e a tela não afirma nenhum dos dois ("A conexão falhou
  e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo."). Quando a lista volta, ela confere
  o pedido e diz se foi para a cozinha, com o WhatsApp do cliente à mão, ou se foi cancelado. O segundo toque também
  conta como começado ali, e não "em outro aparelho".
- **A comanda diz para que hora é**, no nome: "Delivery 261226-001, para 12:30". O nome é o que a via imprime e a
  Cozinha mostra (a observação da comanda não aparece em nenhuma das duas).
- Produto, combo ou escolha que acabou ou saiu do cardápio depois do pedido é avisado pelo nome antes de começar; a
  pessoa decide, e a comanda vai inteira.
- Cancelar é o de sempre. Quem não cancela dali (o Caixa) lê, quando algo acabou, para pedir à gerência em Delivery,
  Pedidos.

**O que não conta o agendado que ainda não começou:** aviso de pedido novo, pedidos em andamento, Fechamento, pagamento
de entregador, relatório, venda e estoque. A avaliação e o Pedir de novo também não aparecem nele.

**Decisões:**
- O preço é o da hora do pedido. O pagamento continua na entrega ou na retirada.
- O número do pedido é do dia **para o qual ele é** (feito dia 24 para o dia 26: `261226-001`): a cozinha chama pelo
  final, e um "003" de anteontem confundiria com o "003" do dia.
- Ao começar, `created_at` vira a hora em que o pedido entrou em preparo; a hora em que o cliente pediu fica em
  `agendado_em`. É por `created_at` que o Fechamento, o relatório e o tempo de entrega contam.
- A mensalidade bloqueada, o pedido mínimo, o que acabou, a taxa e os freios de todo pedido valem igual, e o agendado
  tem os dele por cima.

**Fica para depois:** agendar com a loja aberta ("quero para mais tarde") e a chave nas Configurações do computador e do
celular.

**Ordem de deploy:** o app antes, a migration depois. Sem a 20270420, a chave fica travada com "Esta opção fica
disponível assim que a atualização do sistema terminar." e o cardápio não diz quando abre.

## Dias em que a loja não abre (rodada 321, migration 20270502)
O feriado, a folga e as férias. Em **Configurações, Delivery**, junto do horário automático, no computador e no celular:
**Dias em que a loja não abre**. Os próximos feriados aparecem pelo nome, e um toque marca; **Escolher outra data** marca
um dia ou um período de até 90 dias, até um ano à frente. A lista mostra o que vem pela frente, e o dia que passou sai
sozinho. Tirar pergunta antes. Marcar também pergunta quando é hoje e o delivery está aberto pelo horário automático,
porque ele fecha na hora. O segundo toque de um toque dobrado não responde essa pergunta: a tela não anda enquanto ele
pode estar a caminho, e o Sim só responde quase um segundo depois. Ele também não marca outro feriado: o que foi marcado
sai da grade, os outros andam uma casa, e a grade fica apagada enquanto salva e por mais meio segundo. O mesmo vale
depois de qualquer outro toque do cartão que mude a tela de lugar, como Não marcar e Ver na lista (`useToqueDobrado`). Só
entra data que existe no calendário, com o ano de 1000 em diante, na tela e no banco (o CHECK da coluna).

**O recado aparece onde a pessoa tocou:** embaixo dos feriados, no lugar do formulário da data ou no lugar da linha tirada,
com o motivo quando não foi. Depois de marcar ele diz também quantos pedidos já estão agendados para aqueles dias, com
**Ver os pedidos** e **Ver na lista**, que leva a tela até a linha do dia. O que ele diz do delivery de agora sai do que o
banco devolveu, e não da cópia da tela: "O delivery está fechado agora." só quando o horário automático governa e ele
fechou; no controle manual, "O delivery continua aberto: ele está no controle manual, e quem fecha é você.".

**Os feriados** são calculados no aparelho, sem serviço de fora: os nacionais de data fixa, a Sexta-feira Santa, e também o
Carnaval (a terça), a Páscoa e o Corpus Christi, que muita loja fecha. O da cidade e o do estado não aparecem, e a tela
diz para escolher a data.

**O que o dia marcado faz** (`config_delivery.dias_fechados`):
- o cardápio online não abre nesse dia e diz o próximo dia de verdade: "Abre sábado às 18:00", ou com a data quando é daqui
  a uma semana ou mais ("Abre segunda, 18/01, às 18:00");
- o dia não é oferecido para agendar, e o cliente que estava com a lista na tela é recusado (`GMV02`), sem perder a sacola;
- o painel não abre o delivery sozinho, e diz "Hoje não abre, dia marcado". Dentro do horário em que ele abriria, o painel
  confere o banco a cada 30 segundos: se o dia foi tirado em outro aparelho, volta a dizer que está aberto.

**O que fecha é a abertura daquele dia.** A noite da véspera que passa da meia-noite continua até a hora de fechar, e a
madrugada seguinte, que seria da noite do dia marcado, fica fechada. O dia é o do calendário da loja (`config_delivery.fuso`).

**Só vale com o horário automático ligado e preenchido.** No controle manual, quem abre e fecha é a pessoa, e a tela diz isso,
também na pergunta de tirar o dia, que não promete que a loja volta a abrir.

**Pedido que já estava agendado para o dia** continua marcado: a loja precisa falar com o cliente. A linha do dia diz quantos
são e leva até o primeiro, em Agendados. A conta é a dos pedidos da abertura daquele dia: 00:30 do dia marcado, da noite da
véspera, não entra. A conferência tem três estados na tela: "Conferindo…", o que ela achou (ou "Nenhum pedido agendado para
os dias marcados."), e "Não deu para conferir", com **Conferir de novo**. Se não der de novo, a frase muda para "Ainda não
deu", para o botão não parecer morto.

**Quem grava a configuração do delivery** (`config_delivery` inteira: abrir e fechar, horário, dias fechados, agendamento,
taxas, retirada, WhatsApp e as chaves) é o gerente ou o administrador **ativo agora no cadastro**, e não só no acesso antigo,
que vale por até uma hora depois do desligamento (três regras RESTRICTIVE da 20270502, as mesmas do cardápio e das mesas). Quem
foi desligado lê "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo." nos dias fechados, e o
painel dele, recusado uma vez na abertura automática, para de tentar, sem mostrar erro. O cardápio não depende dele: quem abre
e fecha para o cliente é o banco, pelo horário.

**Por que uma coluna própria**, e não um campo dentro de `horario`: as telas gravam o `horario` inteiro, e a aba aberta na
versão anterior apagaria os dias. Ela também grava `aberto` nesse dia, porque não sabe que é fechado; com o horário
automático ligado esse campo não decide nada, e o cardápio continua fechado.

**A regra mora em dois lugares**, como a do horário: no banco (`delivery_dia_fechado`, usada por `delivery_aberto_agora`,
`delivery_janelas` e `delivery_abertura`) e no app (`deliveryDeveEstarAberto`). Os casos do cenário 191 conferem os dois.

## Quantos pedidos cabem no mesmo horário (rodada 321, migration 20270502)
Dentro da chave Agendar com a loja fechada: **Quantos pedidos você aceita no mesmo horário?** Sem limite, que é como nasce,
ou 1, 2, 3, 5, 10, 15 ou 20 (`agendar_limite`).

- Conta o pedido agendado para aquele horário que não foi cancelado, começado ou não. Cancelar libera a vaga.
- Cheio, o horário continua na lista do cliente, apagado, escrito "lotado" e sem toque. O dia sem nenhum livre diz "Todos os
  horários desse dia estão lotados. Escolha outro dia.", e com tudo cheio o cardápio diz isso e quando a loja abre.
- O banco conta de novo na hora de gravar, dentro da fila da loja: de dois clientes na última vaga, o segundo lê "O horário
  que você escolheu, amanhã, 11:30, acabou de lotar.", com a sacola inteira, e escolhe outro. A recusa é o `GMV02` de sempre,
  com o detalhe `lotado`: a vitrine na versão anterior já sabe pedir outro horário por ela.
- O cardápio diz que lotou, e não quantos pedidos há nem quantos cabem. `abertura.janelas` continua sendo só o que dá para
  marcar, e os cheios vão em `abertura.lotados`.
- Baixar o limite só muda o que ainda dá para marcar. O pedido para agora não tem limite.
- Quem quisesse encher horário com pedido falso encontra o freio do agendado (3 em aberto por aparelho, 20 em 12 horas por
  endereço de rede). Com limite baixo, uma pessoa ainda enche alguns horários; cancelar os falsos libera na hora.

**Ordem de deploy das duas:** o app antes, a migration depois. Sem a 20270502, os dias e o limite dizem "Esta opção fica
disponível assim que a atualização do sistema terminar.", e o resto funciona como antes.

## Impressão da via de produção
- O pedido de delivery espelha em `pending` **com `launched_at` carimbado** — é
  esse carimbo que o vigia de lançamentos (`useImpressaoLancamentos`, no
  computador marcado como o que imprime) usa para achar o que é novo. Sem ele o
  pedido entrava no painel e **não saía papel nenhum**: só imprimia se alguém
  estivesse com a tela da Cozinha aberta e clicasse, pedido a pedido.
- Todos os itens levam o MESMO instante: um pedido de delivery é **um**
  lançamento, e é isso que faz o eco do realtime render um papel, não um por item.
- Reimpressão manual existe na **Cozinha** e, desde 20261210, em cada pedido da
  aba **Delivery** — a via sai sozinha, mas a impressora fica sem papel e a
  bancada precisa de outra cópia.

## Notificação de pedido novo (merchant)
Dois níveis, **ambos grátis** (sem serviço pago):
- **Nível 1 (MVP):** app aberto ou em segundo plano com tela ligada → Realtime (já
  existe) + **som** + `Notification API`. Zero infra nova.
- **Nível 2 (camada seguinte):** navegador/PWA **fechado** → **Web Push** (service
  worker da Leva 11 + chaves VAPID grátis + disparo via Supabase Edge Function,
  free: 500 mil execuções/mês). Android: funciona 100%. iPhone: só com o **PWA
  instalado na tela inicial** (limitação do iOS, sem custo).
- **Desde a revisão de 2026-12-18:** a escuta de pedido novo mora no nível do
  app (`ProvedorPedidosDelivery`), não na aba Pedidos. O aviso aparece em
  qualquer tela do estabelecimento para quem tem acesso ao delivery, com som, e o
  toque leva ao pedido (no celular também). A lista é relida quando o tempo real
  volta e há uma leitura leve de segurança por minuto. Com o som bloqueado pelo
  navegador, aparece o botão **Ativar som dos pedidos**. O quadro mostra os
  pedidos em andamento e os encerrados das últimas 24 horas.

## Endereço e troco (UX)
Sem tabela extra: resolvidos no **desenho da tela de entrega/comanda** — endereço
com CEP+ViaCEP e complemento manual; troco como campo "troco para quanto" quando a
forma é dinheiro (calcula o troco a levar).

## Revisão de 2026-12-18 (migrations 20270204 e 20270205)
- **A vitrine se atualiza sozinha:** o cardápio é relido em segundo plano depois
  de uma recusa do servidor, quando a aba volta a ficar visível e a cada 2
  minutos; **Meus pedidos** relê ao abrir e a cada 45 segundos. A recusa de item
  diz qual item acabou, e a do pedido mínimo escreve o valor com vírgula.
- **Combo montável de verdade:** `cardapio_publico` devolve, por combo, `grupos`
  (mesma forma dos grupos de produto) e `inclui` (o que vem no combo).
  `criar_pedido_delivery` valida mínimo e máximo, cobra o acréscimo pela regra do
  grupo e leva as escolhas para a via da cozinha.
- **Grupo obrigatório sem opção** volta com `itens: []` (a vitrine mostra
  Indisponível no momento), e opção pausada no delivery não é oferecida nem aceita.
  Com mais de uma escolha permitida a opção pode repetir (o cento de 2 sabores
  passa).
- **Bairro** é comparado sem acento, sem maiúscula e com espaços normalizados
  (`texto_comparavel`). Trocar o CEP troca rua, bairro e cidade.
- **Tetos no servidor**, antes de qualquer laço: 100 linhas, 500 unidades por
  item, 100 escolhas por item e 500 porções por opção.
- **Escolhas legíveis:** `delivery_pedido_itens.escolhas_texto` guarda o texto das
  escolhas ("2x Bacon, Borda: Catupiry"); WhatsApp, reimpressão e Ver itens usam
  esse texto e nunca mostram id.
- **Ordem de deploy:** o painel lê `cartao_tipo` e `escolhas_texto`; se o banco
  ainda não tem a 20270204, a leitura é refeita sem as duas colunas, e o painel
  segue funcionando como antes. As quatro migrations (20270204, 20270205, 20270207
  e 20270208) foram aplicadas em produção em 2026-12-18, depois do deploy do app.

## Segurança, teste de intrusão de 2026-12-18 (migrations 20270207 e 20270208)
Teste de intrusão defensivo feito só em banco local. Nenhuma tentativa de injeção
de SQL nem de código na tela funcionou. Os achados confirmados foram corrigidos no
banco, que é onde o atacante chama direto:

- **Pedido anônimo com teto em tudo:** cidade até 120 caracteres; a lista de
  escolhas só aceita a forma esperada (id solto ou objeto com id e qtd). O id da
  opção é canonizado antes de cobrar e de aplicar teto, e o item guarda a lista
  que o servidor cobrou, já normalizada (`[{id, qtd}]`), que é o que a entrega
  baixa do estoque.
- **Aparelho só como impressão:** `delivery_pedidos.dispositivo_hash` guarda
  sha256 de "aparelho:estabelecimento"; `dispositivo_id` fica sempre vazio. O
  funcionário de uma loja não vê nem consegue usar o aparelho do cliente em
  outra. A vitrine usa um id por loja (o id antigo, quando existe, é o valor
  inicial, para o cliente não perder o histórico).
- **Funcionário não reescreve pedido:** nenhum cargo insere nem apaga pedido ou
  item direto; no pedido só mudam status, entregador, valor e pagamento do
  entregador. Entregue exige a venda registrada pelo servidor
  (`registrar_venda_delivery`), e venda ligada a pedido do delivery só nasce por
  ela. Pedido com venda não volta a cancelado.
- **Uma loja não mexe no cadastro de outra:** estoque, ligações de grupo, combo e
  fiscal só aceitam referência ao mesmo estabelecimento. Subgrupo em círculo é
  recusado, e a abertura do cardápio tem saldo de 10000 subgrupos.
- **Freios:** IPv6 conta pelo bloco /64, cabeçalho com lixo cai para o próximo,
  pedido sem aparelho conta num balde comum por origem, e pedido e avaliação são
  atendidos um de cada vez por estabelecimento. Avaliação só para loja com
  delivery, 5 por hora por origem. O bloqueio do login conta por quem digita e,
  com teto maior, pela conta (IPv6 pelo /48).
- **Coordenada e distância** da entrega ficam no pedido (`entrega_lat`,
  `entrega_lng`, `entrega_km`).
- **Tela:** sem login não abre conexão de tempo real; a planilha CSV exportada
  neutraliza fórmula também depois de espaço, quebra de linha e separador.

**Fica para o dono** (registrado no cabeçalho das duas migrations): exigir senha
de gerente para cancelar pedido que já saiu para entrega; o desafio gratuito do
Turnstile contra rodízio de endereços (IPv4 ou blocos /64 de um /56); contar as
opções no saldo do cardápio; e trocar o id antigo do aparelho, a única forma de
invalidar um id que já tenha vazado antes da correção.

## Combos no cardápio online (migration 20270307)
- **Subproduto desativado tira o combo do ar:** `combo_indisponivel` passa a
  conferir `combo_subprodutos`, como já conferia os produtos. Subproduto sumido
  ou com `ativo` falso esconde o combo da vitrine, e o envio recusa pelo nome
  ("Combo X acabou, tire da sacola para continuar").
- **Chave só do site:** `combos.disponivel_delivery` (nasce verdadeiro, então combo
  cadastrado continua indo para o site). Desligada, o combo sai da vitrine e é
  recusado no envio, mas segue `ativo` e à venda no PDV.
- **Foto e descrição do combo:** `combos.foto_url` e `combos.descricao`, enviadas
  por `cardapio_publico` aparadas e nulas quando em branco. Sem descrição, a
  vitrine mostra o que vem no combo. A foto vai para o mesmo bucket das fotos do
  cardápio.
- **Onde o dono mexe:** aba Delivery, seção **Combos**, logo abaixo dos produtos.
  Lista só combos ativos; nome, preço e composição continuam no Cadastro de
  Combos. Gravam gerente e administrador, pela RLS que `combos` já tinha.
- **Ordem de deploy:** a seção Combos lê as três colunas novas. Sem a 20270307 no
  banco, só essa seção mostra o erro de carregar, com Tentar de novo; a vitrine e
  o resto da aba seguem funcionando.

## Exceções
- Falha do ViaCEP → permitir cadastro manual do bairro/endereço; nunca travar o
  pedido por indisponibilidade de terceiro (degradação graciosa).
- Realtime indisponível → o pedido ainda é gravado; a tela de pedidos reconcilia
  ao reconectar.

## Auditoria
- Registrar em `activity_log` (fire-and-forget) a criação de cada pedido de
  delivery e as transições de status (aceito → em preparo → saiu → entregue).
- Nunca logar dados sensíveis do cliente com `console.log`.

## Eventos Disparados
- `delivery.pedido.criado` · `delivery.pedido.aceito` · `delivery.pedido.em_preparo`
- `delivery.pedido.saiu_entrega` · `delivery.pedido.entregue` · `delivery.pedido.cancelado`

## Fases de build (quando o código for liberado)
1. **DB** — tabelas novas + RLS + as 3 RPCs `SECURITY DEFINER` (peça crítica).
2. **Painel do dono** — cadastro de foto/descrição/complementos + faixas de taxa +
   config; no modo standalone, também o cadastro base de produtos.
3. **Vitrine pública** — as 7 telas do fluxo do cliente + integração ViaCEP.
4. **Operação** — pedido → `pending` → Cozinha (addon) **ou** mini-painel
   (standalone) → vira `venda`; testes de ponta a ponta.

## Por que é intuitivo (Princípio nº 1)
- Cliente pede em poucos toques, sem login e sem manual; próxima ação sempre a mais
  visível (cardápio → sacola → entrega → pagar).
- Estados sempre visíveis: aberto/fechado, "fora de área", pedido mínimo,
  carregando/erro/vazio/sucesso com feedback humano.
- Prevenção de erro: checkout desabilitado quando fechado ou fora de área, em vez
  de deixar o cliente errar.
- Alvos grandes e legíveis (uso majoritário em celular).
