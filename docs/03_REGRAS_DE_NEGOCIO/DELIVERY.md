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
- **Os preços de hoje são os de agora (rodada 292):** a vitrine relê o cardápio a
  cada 2 minutos, e isso não basta para o aviso "Pedido refeito com os preços de
  hoje". Cada toque que monta a sacola (o botão, e a resposta **Juntar** ou
  **Trocar**) lê o cardápio no banco antes, com o botão dizendo "Conferindo os
  preços de hoje…" e sem aceitar outro toque. O botão que espera continua com o
  foco (fica marcado como indisponível, não desligado), e o Voltar da pergunta
  espera também, apagado. Um pedido de cada vez: enquanto um confere, o **Pedir
  de novo** dos outros pedidos da lista espera. A leitura entra também na página,
  porque é o cardápio dela que dá o preço da sacola; se uma releitura de segundo
  plano que saiu depois já chegou, vale a mais nova, para a sacola e a página, e
  uma leitura que falha não anula a outra que ainda está no ar. Sem internet ou
  com erro, a tela diz isso ("Você está sem internet, e a sacola não mudou...", ou
  "Não conseguimos conferir os preços de hoje, e a sacola não mudou...") e nada é
  montado com o preço velho. Se a loja fechou desde que a página abriu, o botão
  trava com o motivo, que é anunciado ao leitor de tela e recebe o foco. Fechar
  Meus pedidos no meio da leitura desiste do toque.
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

## Desabilitar no cadastro e o cardápio online (migration 20261213, texto revisto na rodada 292)
- O cardápio online só mostra produto **à venda no PDV**: `cardapio_publico` e
  `criar_pedido_delivery` exigem `products.active`, além de `produto_delivery.disponivel`.
  Por isso desabilitar em Cadastro Produtos **sempre** tira o produto do cardápio
  online, com a opção abaixo ligada ou desligada.
- A opção **Desabilitar no cadastro tira do cardápio online** (Configurações,
  Delivery; `config_delivery.espelhar_desabilitado`, desligada por padrão) muda só a
  **chave do produto no Delivery** (`produto_delivery.disponivel`), pelo gatilho
  `products_espelha_delivery`:
  - **Ligada:** desabilitar no cadastro desliga também a chave; reabilitar liga a
    chave, mesmo que ela estivesse desligada antes de desabilitar (o gatilho grava
    `disponivel = active`), e o produto volta ao cardápio online. Só mexe em
    produto que já está no Delivery. O texto da opção diz isso na tela.
  - **Desligada:** a chave fica como estava; ao reabilitar, o produto volta ao
    cardápio online se a chave estiver ligada.
  - Nos dois casos, tirar do delivery **nunca** tira do balcão.
- Até a rodada 292 o texto do estado desligado dizia "as duas listas são
  independentes" e "tirar do balcão não tira do delivery", o que não era verdade
  para o cliente (g10 do QA de 24/12/2026). O comportamento não mudou, só os textos.
  O texto de cada estado é também a descrição da chave para o leitor de tela
  (`aria-describedby`), porque o título sozinho, com a chave desligada, sugere que
  desabilitar não tira do site.
- **O recado do toque fica junto da chave** (rodada 300). Depois de tocar nesta opção
  ou em "Publicar produto novo automaticamente", o recado do que mudou (ou "Não foi
  possível salvar essa opção. Nada mudou.") aparece no próprio cartão da chave, à
  vista sem rolar a aba, e o leitor de tela o anuncia. Antes ele nascia no pé da aba,
  embaixo do cartão do WhatsApp da loja, fora da tela num computador comum.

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
| Configurar cardápio delivery (foto, descrição, complementos) | ✓ | (parcial) | não; com a permissão de produtos, o caixa abre as abas Cardápio e Complementos só para ver, e a tela diz "Só a gerência muda o cardápio online" e "Só a gerência muda os complementos" (rodada 298 e reteste 3 dela) | — | — |
| Configurar faixas de taxa / config | ✓ | (parcial) | não; com a permissão de produtos, o caixa abre a aba Entrega e taxas só para ver, e a tela diz "Só a gerência muda a entrega e as taxas" (reteste 3 da rodada 298) | — | — |
| Ver/gerenciar pedidos que chegam | ✓ | ✓ | caixa ✓ (aceita, escolhe o entregador, manda sair, confirma); garçom não lê (rodada 291) | não lê o pedido do delivery: a cozinha vê só o espelho dele na produção (o banco só deixa caixa, gerente e admin lerem `delivery_pedidos`) | — |
| Escolher o entregador e o valor da corrida | ✓ | ✓ | caixa ✓ enquanto o pedido anda; no pedido entregue ou com a corrida paga, só a gerência (integração da rodada 291); garçom não. Só na entrega: a retirada não tem entregador para ninguém, e o banco recusa (rodada 298, migration 20270430) | — | — |
| Ver o item Delivery no menu do computador e o cartão no "Mais" do celular | ✓ | ✓ | caixa ✓ (a mesma regra de quem vê os pedidos ou configura, sem depender da permissão de produtos); garçom não (integração da rodada 291) | — | — |
| Cancelar pedido | ✓ | ✓ | não, na tela; o banco aceita o caixa pela API (pendência do dono, ajuste da rodada 291) | — | — |
| Abrir e fechar a loja pelo topo do Delivery | ✓ com a permissão de produtos | ✓ com a permissão de produtos | — | — | — |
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
- **Como o app reconhece o espelho** (`ehComandaDeDelivery`, ajuste da integração da
  rodada 298, segurança S-1 da rodada 299). O espelho é a linha que a RPC pública
  `criar_pedido_delivery` grava, e só ela: `created_by = 'delivery'`, nenhum garçom
  (`garcom` nulo) e o id `'dlv_' || uuid` (todas as versões da RPC, desde a 20260804). As
  três coisas juntas. O carimbo sozinho não basta: a comanda do salão grava em
  `created_by` o **login** de quem abriu, e o funcionário com o login `delivery` tinha as
  comandas dele tomadas por espelho (sumiam do celular, do Fechar Caixa, do Saldo do dia
  e do menu). A comanda do salão sempre grava o nome de quem abriu em `garcom`, mas o
  banco aceita nome vazio no cadastro (`users.name` é `NOT NULL` sem conferência de
  vazio), então o id fecha a regra: o app abre a comanda do salão com `crypto.randomUUID`,
  ninguém o digita, e nenhuma gravação do app muda `id`, `garcom` ou `created_by` de uma
  comanda aberta (`COLUNAS_ESCRITA_PENDING`; a ponte local grava `created_by` igual ao
  garçom do Palm, ou `palm-local`). O nome da comanda ("Delivery n", "Retirada n") não
  entra na regra porque é digitado à mão no salão. A regra é pura e não lê nada a mais
  (o vínculo `delivery_pedidos.pending_id`, da 20260904, pediria uma leitura).
- **Só o servidor cria o espelho e muda a lista de itens dele; o app não troca o garçom, o
  autor, o id nem a lista de itens** (rodada 335, TD092, migration 20270513; decisão do dono em
  26/12/2026). Até ali as três marcas valiam para o que o app grava, mas o banco não conferia
  nenhuma: pela API, qualquer login do estabelecimento gravava uma comanda com as três (a
  cozinha preparava, e ela sumia do salão e do Fechar Caixa), punha garçom num espelho (ele
  aparecia no salão para cobrar) ou acrescentava item a um espelho (a cozinha preparava, e
  ninguém cobrava, porque o pedido do delivery é cobrado pelo valor dele). Agora o gatilho
  `pending_delivery_so_pelo_servidor` recusa, para quem grava pelo app (o login do
  estabelecimento e o visitante), pela gravação direta e pelas funções que gravam como quem
  chama (a `gravar_itens_comanda`): a comanda nova com o id começando por `dlv_` (também
  pelo reenvio da fila sem internet e pelo "gravar ou trocar" da API); trocar o garçom, o
  autor ou o id de uma comanda `dlv_`; **qualquer mudança na lista de itens de uma comanda
  `dlv_`** (acrescentar, tirar, trocar uma linha, mexer no uid, dividir, juntar ou reordenar
  linhas); e dar o id `dlv_` a uma comanda do salão. A lista é comparada como JSON, em que o
  número vale pelo valor: regravar a lista igual passa, também com o preço 25.90 que o servidor
  grava escrito 25.9, como o app devolve. Nas duas primeiras voltas o banco conferia linha a
  linha o que era acrescentado, e cada volta deixava um jeito de a cozinha ler item novo sem
  nada acrescentado (o uid trocado, tirado ou repetido, o uid `#1` que colide com a posição de
  uma linha sem uid, a linha dividida, a quantidade trocada entre duas linhas iguais): a
  cozinha conhece o item pelo uid, e a linha sem uid pela posição, e preparava de novo. Como
  nenhum caminho do app muda a lista de um espelho (o salão, o caixa e a transferência só
  listam as comandas do salão, o painel do delivery não grava em `pending`, a cozinha grava
  a coluna `status_cozinha` e as rodadas, e cancelar é das funções do banco), a regra passou
  a ser a lista inteira, que fecha a família de uma vez (terceiro ajuste da revisão). Pela
  API, tirar quantidade ou item do espelho também é recusado, com a mesma frase, "A comanda
  do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.". As
  funções do servidor continuam gravando o espelho: `criar_pedido_delivery` e
  `comecar_pedido_agendado`, pela `delivery_lancar_comanda`, também quando o caixa começa o
  agendado com o login dele, e cancelar item com a senha da gerência pela
  `cancelar_itens_comanda`, que roda como dono; a cozinha, o caixa e a gestão continuam
  mexendo no espelho pelas colunas de sempre (situação, preparo pela coluna `status_cozinha` e
  pela função da cozinha, observação, a trava de edição), porque o gatilho só olha o id, o
  garçom, o autor e os itens; e cancelar o pedido continua tirando o espelho. **O banco não
  recusa o autor `delivery` sozinho:** a comanda do salão
  aberta por quem já tinha esse login é gravada e aparece no salão e no Fechar Caixa, mas o QR
  Code da mesa não a mostra ao cliente (`comandas_da_mesa`), o pedido feito pelo QR Code não é
  lançado nela (`comandasParaOPedido`, no app) e pedir a conta por ela é recusado
  (`registrar_pedido_de_conta`), porque essas três regras, de outras rodadas, reconhecem o
  delivery só pelo autor (resíduo do spec). Em produção, em 26/12/2026, nenhum usuário tinha
  esse login (conferido só lendo, na revisão da rodada), e ele passa a ser reservado. Um
  espelho que já tenha garçom fica como está, e só o servidor o corrige.
- **O login `delivery` é reservado** (rodada 335, TD092). A tela de usuários não cria
  funcionário com ele, sem diferença de maiúscula e de espaço, e diz "O usuário delivery é
  reservado para os pedidos do delivery. Escolha outro nome de usuário."; a função
  `manage-user` recusa criar a conta de acesso com ele, e o banco (gatilho
  `users_login_delivery_reservado`) recusa criar o cadastro com ele ou trocar o login de
  alguém para ele, com a mesma frase. O primeiro administrador de um estabelecimento novo
  também não nasce com ele: o Console recusa com a mesma frase, embaixo do campo e na função
  `provisionar-estabelecimento`, e o cadastro pelo site, em que o login sai do primeiro nome
  do dono depois do pagamento, dá `admin` no lugar. Quem já tinha o login `delivery` antes
  da regra continua entrando e é editado normalmente (nome, cargo, ativo, senha). Pelo app
  o login não muda depois de criado (rodada 297, `PDV.md`), e o banco recusa qualquer troca
  de login para `delivery`; para outro login, cria-se outro usuário.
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
- **Desde 20270510 (rodada 331, TD088):** o combo sem principal baixa também os
  outros produtos fixos dele (`delivery_baixas_da_venda` deixou de exigir produto
  ou principal no item para baixá-los), como no PDV. A conta continua um total por
  produto, com a chave da venda e do produto, e o cancelamento devolve só o que
  saiu. Com o app novo e o banco sem a 20270510, o delivery baixa como antes (os
  outros produtos do combo sem principal ficam de fora até a migration); nenhuma
  ordem de publicação baixa duas vezes.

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
- **Quem é avisado é quem pode começar:** o caixa, o gerente e o administrador da loja com o módulo Delivery, no
  computador e no celular. Pela regra única do delivery (rodada 291 do QA), os três abrem a tela do Delivery, e o
  aviso é o do pedido novo: "Hora de começar um pedido agendado" (ou "Pedido agendado atrasado"), com o número, o
  cliente e para quando, e o botão **Ver pedido**, que abre Delivery, Pedidos no computador e o Delivery no celular,
  onde o pedido está no grupo Agendados com o botão **Começar o preparo**. Com só o garçom ou a cozinha logados,
  ninguém é avisado, e a chave diz para deixar um aparelho com o login do caixa ou da gerência. O aviso com a lista e
  o Começar o preparo ali mesmo foi feito na rodada 300 para o Caixa que não abria o Delivery; com a regra única,
  nenhum cargo o recebia, e ele saiu na rodada 335 (TD094). Quem começa o agendado é exatamente quem lê os pedidos, e
  um teste por cargo confere que nenhum deles ficou sem o aviso.
- **O X do aviso encolhe o agendado para uma faixa no alto**, "1 pedido agendado para começar", que empurra a tela
  para baixo e não cobre botão nenhum, nem o aviso de pedido novo, que abre abaixo dela: quem está cobrando termina a
  venda, e um toque na faixa traz o aviso de volta. Com só agendados no aviso, o X diz **Deixar para depois** (no
  nome e na dica do mouse); com um pedido de sempre junto, diz "Fechar aviso",
  fecha o pedido de sempre e encolhe o agendado. Ela fica, também ao trocar de tela, até o pedido começar ou ser
  cancelado, aqui ou em outro aparelho, ou até a pessoa sair. O agendado seguinte que chega à hora abre o aviso de
  novo, e a faixa fica, contando os dois. **Na tela do Delivery a faixa não aparece**, porque o pedido está ali, no
  grupo Agendados: no computador, em todas as abas (a tela inteira, e não só a aba Pedidos), e no celular, no módulo
  Delivery. Por aba, ela entraria no Cardápio e sairia em Pedidos, e a tela inteira desceria e subiria debaixo do
  mouse a cada troca. O X dado numa aba de configuração (o aviso aparece nelas, porque o quadro não está à vista)
  não põe a faixa ali: o pedido está a um toque, na aba Pedidos. Ao sair da tela do Delivery sem começar, a faixa
  volta. O pedido novo que não é agendado continua só saindo da frente no X. (Até o reteste 3 da rodada 298, o X
  tirava o agendado da frente até recarregar a página; até o ajuste da revisão dele, a faixa saía só com a aba
  Pedidos na tela.)
- **O aviso e a faixa seguem a lista do quadro de pedidos**, relida pelo tempo real e pela leitura de segurança de
  sempre. Ela não confere a sessão antes de aceitar a resposta vazia, como o aviso só dos agendados conferia (rodada
  236; ele saiu na rodada 335): se a sessão caiu, o pedido sai do aviso e da faixa até a próxima leitura boa, junto com o resto do quadro.
- **A confirmação ao cliente** (Confirmar no WhatsApp, na aba Entrega) vale também aqui. No quadro do computador a
  mensagem abre sozinha ao começar, para quem começar, o caixa também. No celular ela não abre: o recado diz que o
  pedido foi para a cozinha.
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
- **Combo de montar sem opção sai do ar (rodada 331, TD087, migration
  20270510):** `combo_indisponivel` tira da vitrine o combo sem nada fixo (sem
  principal, sem outro produto e sem subproduto) cuja escolha obrigatória não tem
  nenhuma opção à venda agora, pelas mesmas opções que a vitrine mostra
  (`montar_grupo_escolha_delivery`: a pausada no site, a que acabou, a desligada,
  a desativada, a de outra loja e a categoria sem produto ou de uso interno não
  contam). O combo vazio gravado antes da 20270413 e o só com escolha opcional
  também saem. Quem lê `combo_indisponivel` vale sozinho: `cardapio_publico` tira
  da vitrine, `criar_pedido_delivery` recusa pelo nome ("Monte seu lanche acabou,
  tire da sacola para continuar.") e `delivery_em_falta` lista o combo no pedido
  agendado, junto da opção escolhida que acabou. A regra é a mesma do salvar
  (`composicaoDoCombo.js`) e a do PDV, que trava o cartão do combo. O combo com
  algo fixo não muda.

## Central do delivery para o caixa (rodada 291, QA de 24/12/2026)
- **Uma regra só decide quem vê e quem mexe** (`regras/acessoAoDelivery.js`), a do
  banco: ler o pedido (`delivery_pedidos_select_caixa_up`, 20260814), mudar a etapa
  (`delivery_pedidos_update_caixa_up`, 20270207) e registrar a venda da entrega
  (`registrar_venda_delivery`, 20270306) aceitam **caixa, gerente e admin**. Com o
  módulo Delivery no plano:
  - **caixa, gerente e admin** veem a aba Pedidos e o aviso de pedido novo, aceitam,
    escolhem o entregador e o valor da corrida, mandam sair (ou marcam pronto para
    retirar) e confirmam a entrega (ou a retirada). Escolher o entregador é de quem
    manda sair (ajuste da rodada 291): o banco aceita o caixa mudando `entregador_id` e
    `valor_entregador` (`delivery_pedido_so_operacao`, 20270207), e sem isso a corrida
    ficava sem entregador no pagamento e o WhatsApp de saída ia sem o nome. Sem
    entregador cadastrado, o caixa lê "Nenhum entregador cadastrado. Peça a um gerente
    para cadastrar." (o cadastro é da gerência);
  - **cancelar** fica com gerente e admin **na tela**. O banco aceita o caixa cancelando
    pela API (`delivery_pedidos_update_caixa_up` deixa o caixa gravar
    `status = 'cancelado'` num pedido sem venda valendo; o gatilho barra cancelar pedido
    com venda). Se a regra deve valer pela API também, é uma recusa ao caixa no
    `cancelado` dentro de `delivery_status_transicao_check`, com migration e cenário:
    **pendência do dono**;
  - as abas **Cardápio, Complementos, Entregadores e Entrega e taxas** seguem com a
    permissão de produtos; o **Fechamento** pede a permissão de produtos e um dos três
    cargos (ele lê pedidos e vendas);
  - **abrir e fechar a loja** pelo botão do topo (e o selo do horário automático) pede a
    gerência **e** a permissão de produtos, porque grava `config_delivery.aberto`
    (segurança S-1 do ajuste da rodada 291). A rota passou a abrir para quem vê os
    pedidos, e o gerente ou administrador com a permissão de produtos desligada na
    matriz entrava e abria ou fechava a loja. A reconciliação do horário automático
    segue com a gerência, porque só cumpre o horário que o dono já configurou;
  - o **garçom** não lê pedido do delivery, então não vê a lista nem botão que o banco
    recusaria (com a permissão de produtos, abre só a configuração).
  A rota `/app/delivery` (`RotaDoDelivery`), a central do app
  (`ProvedorPedidosDelivery`), as abas e o cartão do computador e o módulo do celular
  usam a mesma regra. **Ainda não usam**: o cartão Delivery do Mais do celular, que
  segue a permissão de caixa (`perm: "pdv"`, lida pelo filtro de `MobilePage.jsx`) e
  bate com a regra só nos cargos de fábrica (`podeVerNoMais` é a regra inteira, pronta
  para o filtro), e o item Delivery do menu lateral do computador, que segue a
  permissão de produtos (`useSidebar.js`). Os dois são ligados à regra na integração.
- **Retirada fala de retirada.** O status no banco é o mesmo (`saiu_entrega` e
  `entregue`), mas na retirada o botão do preparo é "Pronto para retirar", a coluna (e o
  chip do celular) é "Pronto para retirar", o último passo é "Confirmar retirada" e o fim
  é "Retirado". O WhatsApp dessa etapa é `mensagemPedidoProntoParaRetirar`: pronto para
  retirar, "Retire em" com o endereço da loja (o pedido de retirada leva o
  `endereco_origem`; sem ele, a linha não vai), "Pagamento na retirada" e "Separamos
  troco para".
- **Fechamento sem a venda cancelada no caixa.** Cada pedido entregue é cruzado com a
  venda dele (`vendas.delivery_pedido_id`, `vendas.cancelada`). A venda cancelada sai do
  Vendido, dos Entregues, do Ticket médio, das Taxas de entrega, das formas de pagamento
  e do dinheiro em mãos, e aparece à parte em "Venda cancelada no caixa", com o número do
  pedido, o motivo e o valor. O pedido continua **entregue**. Sem conseguir ler as
  vendas, o Fechamento mostra o erro com Tentar de novo, em vez de somar o que foi
  desfeito. As vendas canceladas são lidas só para os pedidos entregues que o
  Fechamento leu, pelos ids, em lotes de até 100 e em ordem (ajuste da rodada 291): a
  leitura de toda venda cancelada do delivery desde sempre passava do teto de linhas do
  PostgREST numa loja com histórico, e a venda que ficasse de fora voltava a contar.
- **O painel diz o que está no site.** O painel lê a vitrine pela própria
  `cardapio_publico(slug)` (pública, já liberada para o app) e só usa os ids. O
  cabeçalho conta o que a vitrine mostra (produtos e combos). Com a chave ligada e o
  item fora da vitrine, o cartão diz por quê, com as condições do banco
  (`regras/noSiteDoDelivery.js`): produto desabilitado no PDV, que acabou, sem preço ou
  de categoria interna; combo com produto desabilitado, fora do delivery ou que acabou,
  ou com subproduto desativado ou excluído ("Fora do site: Molho está desativado.").
  O combo de montar sem opção (rodada 331, o ajuste da revisão e a integração das
  rodadas 330 a 336) diz o porquê e o que fazer; o que se resolve no combo aponta o
  caminho do menu (Cadastro Produtos, aba Combos):
  - nem o cadastro garante alguma coisa (o vazio de antes da 20270413, o só com escolha
    opcional, a escolha sem opção nenhuma): "Fora do site: o combo não tem produto nem
    escolha obrigatória com opções. Complete este combo em Cadastro Produtos, aba
    Combos.";
  - a categoria da escolha obrigatória não existe mais no cardápio (foi renomeada):
    "Fora do site: a categoria Sobremesas, da escolha obrigatória, não existe mais no
    cardápio. Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos."
    Vem antes das outras, porque não volta sozinha. É a mesma regra do PDV e do pedido
    da mesa (`motivoDoComboDeMontar`, com cada canal dizendo o que é a categoria
    existir);
  - a categoria é de uso interno (Insumo, Produção): ela existe, mas não vai para o
    site: "Fora do site: a categoria Insumo, da escolha obrigatória, é de uso interno e
    não aparece no site. Escolha outra categoria no combo, em Cadastro Produtos, aba
    Combos." Antes dizia que ela não existia mais, o que era falso;
  - as opções existem, mas nenhuma está à venda: "Fora do site: nenhuma opção das
    escolhas obrigatórias está à venda agora.", e uma frase por motivo, com até três
    opções cada ("e mais 2" no resto), cada produto uma vez, na ordem em que a vitrine
    confere, com a ação certa para ele:
    - desligada na escolha: "A opção X-Salada está desligada no combo: religue em
      Cadastro Produtos, aba Combos.";
    - desabilitado no PDV: "X-Bacon está desabilitado no PDV: habilite de novo em
      Cadastro Produtos.";
    - acabou na cozinha: "X-Egg acabou na cozinha: volta quando alguém tocar em
      Voltou.";
    - com a chave do delivery desligada: "X-Tudo está fora do cardápio online: ligue a
      chave dele de volta nesta aba."
    Antes a frase dizia sempre "Coloque uma opção de volta no cardápio online, ou
    religue uma opção no combo", que não servia para o que acabou nem para o
    desabilitado;
  - todas as opções saíram do cadastro: "Fora do site: as opções das escolhas
    obrigatórias saíram do cadastro. Escolha outras opções no combo, em Cadastro
    Produtos, aba Combos."
  Para isso a seção Combos lê também as escolhas do combo (`grupos_escolha` com as
  opções).
  A vitrine manda: na vitrine é no ar; fora dela é fora, com o motivo ou um aviso geral.
  Sem conseguir ler a vitrine, o painel decide pelo cadastro. Sem migration.
  Ajuste da rodada 291:
  - **loja que nunca salvou o delivery** (sem linha em `config_delivery`, a
    `cardapio_publico` devolve NULL): o cabeçalho diz "O cardápio online ainda não está
    no ar: toque em Abrir delivery ou preencha a aba Entrega e taxas." (para quem não
    abre a loja, "peça a um gerente para abrir o delivery"), e cada cartão ligado diz o
    mesmo, em vez de mandar conferir o cadastro e a cozinha. Gravar a configuração pelo
    botão do topo ou pela aba Entrega e taxas relê a vitrine (segurança A-1);
  - **enquanto a vitrine é relida** depois de uma mudança, o cabeçalho diz "Conferindo o
    cardápio online…" e o item recém ligado não ganha o aviso geral pela vitrine de
    antes da gravação; o motivo pelo cadastro de agora continua aparecendo, e o aviso
    geral só vem se a releitura confirmar que o item ficou fora.
- **Registro da troca de etapa legível e sem duplicata.** `operator_logs` recebe
  `delivery:status` com `msg` ("Pedido 261224-011: Saiu para entrega para Entregue",
  com os nomes da retirada na retirada), `name` e `role` de quem mudou, além de
  `pedido_id`, `numero`, `de` e `para`. A troca só vale se o pedido ainda está na etapa
  que a tela viu (`UPDATE ... WHERE status = de`): com duas abas, a segunda não grava de
  novo; se o pedido já está na etapa pedida é sucesso sem registro, e se está noutra a
  tela recebe "Este pedido mudou em outro aparelho".
  O **Começar o preparo** do pedido agendado (`comecarPedidoAgendado`) grava o mesmo
  registro, na mesma forma: "Pedido 261225-005: Agendado para Em preparo" (igual na
  retirada, que não muda esses dois nomes), com o nome e o cargo de quem tocou, `de`
  "agendado" e `para` "em_preparo". O quadro do computador e o celular passam a pessoa
  inteira (o aviso só dos agendados também passava, até sair na rodada 335), como o
  cancelar já fazia (reteste 3 pela tela da
  rodada 298: antes ia só o login, e o Histórico de ações mostrava o código cru, sem
  frase nem cargo). Quando outro aparelho já tinha começado, não há registro novo.

## Sem sobra do reteste (rodada 298, reteste do QA de 24/12/2026)
- **Retirada não tem entregador nem corrida.** O cliente busca no balcão, então o cartão
  da retirada não mostra o bloco Entregador para ninguém, em nenhuma etapa, nem o
  entregador que um dado antigo tenha gravado. A regra única
  (`mudarEntregadorDoPedido`, que usa `pedidoTemEntregador`) recusa a troca na retirada
  para qualquer cargo, e o **Pagamento dos entregadores** (`calcularFechamento` e
  `idsAPagarDoEntregador`) ignora a retirada, inclusive a antiga com entregador: ela não
  entra em Entregues, Em rota, Total, A pagar nem no valor pago, e não é marcada como paga
  junto. A retirada antiga cuja corrida já foi paga também sai do valor pago e do Total da
  tela, mas a saída do caixa feita naquele pagamento (a sangria "Pagamento entregador ...")
  fica no caixa como foi registrada: num período com esse caso, o pago da tela fica menor que o
  dinheiro que saiu (resíduo da rodada 298; a outra saída, continuar contando só a corrida
  antiga já paga, é decisão do dono). O
  banco recusa também (migration 20270430, que troca só o corpo de
  `delivery_pedido_so_operacao`): o login do app que põe ou troca entregador ou valor da
  corrida num pedido de retirada lê "Pedido de retirada não tem entregador: o cliente
  busca no balcão." É regra do dado, não do cargo, e vale para caixa, gerente e admin.
  Tirar (os dois nulos) continua valendo, e a retirada antiga com entregador anda de
  etapa, chega a entregue e é marcada como paga normalmente, porque o gatilho só recusa
  quando o entregador ou o valor da corrida mudam e um deles fica preenchido; mudar a
  etapa, marcar como paga e tirar os dois passam. O servidor (fora do app) segue passando direto. A migration não pede a tabela
  `delivery_pedidos` (CREATE OR REPLACE FUNCTION, sem LOCK TABLE; cenário 175).
- **Confirmação de cancelar que cabe no cartão.** Com "Aceitar e preparar" ao lado,
  "Cancelar mesmo" e "Voltar" passavam da borda (no reteste, 23 px na coluna de 340 px;
  a coluna encolhe até 240 px). A linha das ações quebra, e a confirmação ocupa uma linha
  própria, embaixo de "Aceitar e preparar": cada botão com a largura do próprio texto e o que
  sobra dividido entre os dois, e o texto podendo quebrar se a fonte for maior. Conferido no
  navegador nas colunas de 340 a 240 px, o máximo e o mínimo da coluna do quadro.
- **Cardápio só para ver, para quem não é da gerência.** Quem tem a permissão de produtos
  sem ser gerente ou admin abre a aba Cardápio, mas só a gestão grava o cardápio online
  (o banco recusa o resto, 20270331). A aba diz "Só a gerência muda o cardápio online.
  Aqui você confere o cardápio do delivery." (ela lista também o que está fora do site), a
  chave continua travada e o texto ao passar o mouse diz de quem é a decisão ("Está no
  cardápio online. Só a gerência tira do ar."), sem "Clique". Na seção de combos, a
  explicação passa a ser "Só a gerência tira um combo do site ou muda a foto e a
  descrição." Nenhum texto da aba convida a clicar quem não tem o botão: o produto sem
  descrição diz só "Sem descrição." (a gerência segue lendo "clique em editar para
  caprichar"), e o cardápio vazio diz "A gerência ainda não pôs produtos no cardápio
  online." no lugar de mandar tocar em "Novo produto" ou em importar.
- **Entrega e taxas e Complementos só para ver, para quem não é da gerência** (reteste 3
  pela tela da rodada 298). A mesma regra da aba Cardápio (`ehGerencia`; o banco só aceita
  a gestão gravando `config_delivery` e os complementos). No alto de cada aba: "Só a
  gerência muda a entrega e as taxas. Aqui você confere a entrega e as taxas do delivery."
  e "Só a gerência muda os complementos. Aqui você confere os complementos do delivery."
  (também com um grupo aberto). Cada chave travada diz "Só a gerência muda esta chave." ao
  passar o mouse, cada campo "Só a gerência muda este campo." e os botões de escolha (o
  prazo do agendamento, Opcional e Obrigatório) "Só a gerência muda esta escolha.". O que
  manda agir some ou diz quem faz:
  - na Entrega e taxas, "Vai fechar em um feriado? Desligue esta chave antes" não aparece;
    o horário vazio diz "A chave só liga com o horário de funcionamento preenchido e a
    abertura automática ligada." e "A gerência precisa preencher o horário em
    Configurações, Delivery.", sem o atalho "Preencher o horário" (a aba Delivery das
    Configurações só aparece para a gerência, e o atalho levava o caixa à aba Geral); "Deixe vazio para esconder o botão."
    vira "Sem número, o botão não aparece."; a retirada sem endereço, o preparo que não
    cabe no horário e o ponto de partida que falta dizem "A gerência precisa ..."; a
    explicação da taxa descreve como ela é cobrada ("A taxa é por distância ..." ou "A
    taxa é por bairro ou por faixa de CEP ...") em vez de mandar marcar e criar anéis; o
    aceite automático diz "A gerência continua podendo cancelar um pedido." (cancelar é
    da gerência); e a confirmação no WhatsApp não sugere deixar a chave desligada;
  - em Complementos, a explicação é "Cada grupo (ex.: “Adicionais”, “Molhos”) aparece nos
    produtos marcados nele. Toque num card para ver o grupo." e, sem grupo nenhum, "A
    gerência ainda não criou grupos de complementos." no lugar de mandar criar o primeiro.
  Para a gerência, as duas abas continuam como antes.
- **No Relatório, a aba Delivery e o Histórico de ações** seguem as regras de
  RELATORIOS.md: o pedido entregue com a venda cancelada no caixa sai de toda a aba
  Delivery, pela mesma separação do Fechamento (`separarVendaCancelada`), e o registro
  `delivery:status` aparece como "Delivery", com um filtro próprio.
- **A janela do produto do delivery não repete o produto nem mostra o texto do banco**
  (ajuste da integração da rodada 298 e ajuste 2 da integração dela). O Salvar grava em
  etapas: o cadastro do produto (no produto novo e no modo só delivery), a foto (enviada
  ou copiada da galeria) e a camada do delivery (`produto_delivery`, um upsert por
  produto, que repetir não duplica). Cada falha tem uma frase do dia a dia
  (`fraseDoSalvarDoProduto`), nunca o texto do banco ou do navegador:
  - o cadastro usa a mesma frase do Cadastro de Produtos (`fraseDaGravacaoDoProduto`,
    rodada 300): na recusa de acesso, "Nada foi gravado. Seu acesso pode ter mudado: saia
    do sistema e entre de novo."; na mensalidade, a frase da mensalidade;
  - o produto novo sem resposta do banco pode ter sido gravado (o banco gera o id). A
    janela guarda quais produtos estavam na lista deste aparelho antes do cadastro, e o
    Salvar seguinte relê a lista: se ela tem um produto que não estava nela antes, com o
    mesmo nome, a mesma categoria e o mesmo preço tentados, ele é o cadastro que ficou sem
    resposta, e o Salvar segue como edição dele, sem cadastrar de novo (a mesma regra do
    produto novo dentro de um grupo de escolha, `conferirCadastrosSemResposta`), e o
    registro de ações guarda a criação, com a nota de que ele foi achado na lista relida.
    Um produto de outro preço, ou que já estava na lista, não conta. Desde a rodada 330
    (TD096), o preço é o campo de dinheiro do sistema (`CampoDinheiro`, lido por
    `lerValorDigitado`, em `src/lib/dinheiroDigitado.js`): aceita a vírgula ou o ponto nos
    centavos ("32,50" é R$ 32,50) e recusa, com a frase junto do campo, o que não dá para
    gravar como foi escrito: a terceira casa ("Use no máximo dois números depois da
    vírgula. Exemplo: 8,50"; 32,995 não é arredondado calado), o valor acima de
    R$ 9.999.999.999,99 ("Valor grande demais: o maior que o sistema guarda é
    R$ 9.999.999.999,99."), o negativo e o que não é número. Com o campo recusando, o
    Salvar não grava e diz "Confira o preço digitado: o aviso está junto do campo.";
    "Preço deve ser maior que zero." fica para o preço zero (0 ou 0,00) e para o campo
    vazio. O preço tentado é o que vai para o banco, já com duas casas. A frase da janela
    para o preço grande demais ("O preço é grande demais: o maior que o sistema guarda é
    R$ 9.999.999.999,99. Confira o preço digitado.", ajuste 4 da integração da rodada 298)
    ficou só de reserva: o campo recusa primeiro. A lista de antes do cadastro é a
    deste aparelho, e não o banco: os produtos não chegam em tempo real, e um produto de
    mesmo nome, categoria e preço que outro aparelho cadastre enquanto este está sem
    resposta seria tomado pelo da tentativa (resíduo,
    `specs/delivery-sem-sobra-do-reteste.md`). Desde a rodada 336 (TD093, migration
    20270514), o cadastro leva a chave da tentativa da janela (`chave_do_cadastro`), a
    mesma em todo Salvar, e o produto sem resposta é achado na lista relida pela chave, e
    não pelo nome: o produto igual de outro aparelho não é tomado, nem tem a camada do
    delivery regravada, e o da tentativa é achado mesmo com o nome, a categoria ou o preço
    mudados no intervalo (o nome da janela é gravado nele, como na edição). Se o banco
    termina de gravar a tentativa depois da releitura, o Salvar seguinte manda a mesma
    chave, o banco recusa a repetida, e a frase diz "O cadastro deste produto já tinha
    sido gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem
    repetir."; o toque seguinte o acha pela chave. A lista relida não traz mais de 1000
    produtos: o da tentativa que ficou fora dela é lido direto no banco, pela chave
    (ajuste da revisão da rodada 336; antes, na loja com mais produtos, a frase da chave
    repetida voltava a cada Salvar). A janela só gera a chave quando é de produto novo,
    e a gera também no PDV aberto pelo endereço da rede local, onde o navegador não tem
    `crypto.randomUUID` (antes, ali, a janela quebrava ao abrir). Sem a coluna no banco
    (antes da migration), o cadastro vai sem a chave e a procura é a de antes, pelo
    nome, só entre os produtos sem chave
    (`specs/produto-cadastrado-sem-resposta-pelo-id.md`). Sem a lista relida, ou sem a
    leitura pela chave, o Salvar não cadastra
    nada: sem internet, a frase é a de baixo; com a releitura recusada, "Não deu para
    conferir se o cadastro foi gravado." e a frase da recusa (do acesso ou da
    mensalidade); com outra falha, "Toque em Salvar de novo: se ele já foi gravado, o
    Salvar termina o mesmo produto.", as duas seguidas de onde ele aparece se a janela
    for fechada. A frase manda deixar a janela
    aberta: "Sem internet, não deu para saber se o cadastro foi gravado. Deixe a janela
    aberta e toque em Salvar quando a internet voltar: se ele já foi gravado, o Salvar
    termina o mesmo produto." e diz onde ele aparece se a janela for fechada. No
    integrado: "Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de
    cadastrar de novo." (o produto gravado sem a camada do delivery entra na conta de
    "Escolher e importar (N)", ou já no cardápio, com "Publicar produto novo
    automaticamente" ligado). No modo só delivery: "Fechada a janela, ele pode ficar
    gravado sem aparecer no cardápio do delivery." (ele só aparece no Cardápio do delivery
    com "Publicar produto novo automaticamente" ligado, porque a publicação automática
    olha só essa chave, e não o módulo);
  - a foto ou a foto da galeria que falha não segura o resto: a camada do delivery é
    gravada com a foto que já estava (nenhuma, no produto novo), os extras também, e a
    frase fala só da foto: "O produto entrou no cardápio do delivery, mas a foto não foi
    enviada. Confira a internet e toque em Salvar de novo." (na edição, "O resto foi
    salvo, mas ..."). A janela fica com a foto escolhida, para o Salvar seguinte tentar
    de novo;
  - os extras que o Salvar gravou passam a ser a base do Salvar seguinte (segundo ajuste
    da revisão da rodada 300): com a janela aberta depois de um Salvar que terminou com
    erro (a foto ou um extra que falhou), o que a pessoa muda nos extras antes de salvar
    de novo é gravado, e o extra que falhou é tentado de novo;
  - a camada do delivery que falha diz o que já ficou gravado: "O produto foi cadastrado,
    mas ainda não entrou no cardápio do delivery. Toque em Salvar de novo." (com a foto
    também falhando, "... mas a foto não foi enviada e ele ainda não entrou ..."); na
    edição do modo só delivery, "O nome e o preço foram salvos, mas ..."; e com a foto
    nova já enviada (o arquivo do produto é trocado no mesmo lugar, que o site usa), nunca
    "Nada foi gravado": no integrado, "A foto nova foi enviada, mas a descrição não foi
    salva. Toque em Salvar de novo."; no só delivery, "O nome e o preço foram salvos e a
    foto nova foi enviada, mas a descrição não.";
  - o produto novo cadastrado vira edição dele: o Salvar seguinte não cria outro, e só
    regrava nome, preço e categoria se a pessoa os mudou;
  - o Salvar que falhou relê a lista de produtos e o cardápio do delivery ao fechar a
    janela. Com a janela fechada antes de salvar de novo, no modo só delivery e com a
    publicação automática desligada, o produto gravado sem a camada do delivery fica fora
    do Delivery (resíduo, `specs/delivery-sem-sobra-do-reteste.md`).

## Exceções
- Falha do ViaCEP → permitir cadastro manual do bairro/endereço; nunca travar o
  pedido por indisponibilidade de terceiro (degradação graciosa).
- Realtime indisponível → o pedido ainda é gravado; a tela de pedidos reconcilia
  ao reconectar.

## Auditoria
- Registrar em `activity_log` (fire-and-forget) a criação de cada pedido de
  delivery e as transições de status (aceito → em preparo → saiu → entregue).
  Uma linha por troca real, com frase, nome e cargo (rodada 291).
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
