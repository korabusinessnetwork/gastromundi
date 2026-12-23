# Rodada 250: botão Falar com a loja no WhatsApp no cardápio online e no Meus pedidos

## 1. Escopo
Até aqui o WhatsApp do delivery só ia da loja para o cliente (o botão no cartão do pedido do painel e a
confirmação ao aceitar, `config_delivery.whatsapp_no_aceite`). O cliente não tinha como chamar a loja: o
cardápio online não mostrava contato nenhum, e o sistema nem guardava o número de WhatsApp da loja. O dono
escolheu fazer o botão "Falar com a loja no WhatsApp" (2026-12-23). O que muda:

- **No painel**, aba Delivery, Entrega: campo **WhatsApp da loja**, logo abaixo do quadro "Confirmar no
  WhatsApp". Máscara de telefone como o resto do sistema, placeholder "(11) 91234-5678", ajuda dizendo que o
  número aparece no cardápio online como o botão Falar com a loja no WhatsApp e que vazio esconde o botão.
  Confere ao sair do campo (ou no Enter) e grava só se mudou, só os dígitos. Número que não existe não grava:
  "Confira o número: DDD e o número completo, como (11) 91234-5678." fica embaixo do campo até a pessoa
  corrigir.
- **No banco** (migration `20270308_delivery_whatsapp_da_loja.sql`): coluna `config_delivery.whatsapp_loja
  text NULL`, cobrada pelo CHECK `config_delivery_whatsapp_loja_valido` (nula, ou a mesma régua do telefone do
  cliente no checkout), e a função pública nova `delivery_contato_da_loja(p_slug text) RETURNS jsonb`, que
  resolve a loja pelo slug com a regra da vitrine e devolve só `{"whatsapp": "<dígitos>"}` ou
  `{"whatsapp": null}`.
- **Na vitrine**: o botão **Falar com a loja no WhatsApp** (ícone `LuMessageCircle`, o mesmo do painel),
  abaixo do cabeçalho do cardápio, com a mensagem "Olá! Vim pelo cardápio online e tenho uma dúvida."; e um em
  cada pedido de Meus pedidos, com "Olá! Quero falar sobre o meu pedido <número>.". Abre
  `https://wa.me/55<dígitos>?text=<mensagem>` em outra aba. Sem número cadastrado, ou com o banco ainda sem a
  função, o botão não aparece e nada quebra.

Por que a tela é intuitiva:
- **Para o dono**, o campo mora junto do outro assunto de WhatsApp (a confirmação ao aceitar), com o mesmo
  ícone, e a ajuda responde as duas perguntas que ele teria ("onde isso aparece?" e "como tiro?") sem ele
  precisar abrir o cardápio para descobrir. A máscara mostra o formato enquanto ele digita, e o exemplo no
  placeholder e na frase de erro é o mesmo. Grava sozinho ao sair do campo, como o pedido mínimo e o tempo de
  preparo ao lado, sem botão Salvar a mais. Com o banco ainda sem a atualização, o campo aparece travado e
  diz por quê, em vez de aceitar o número e falhar ao gravar (prevenção de erro antes da mensagem de erro).
- **Para o cliente**, o botão diz o que faz em palavras ("Falar com a loja no WhatsApp"), não é só um ícone,
  e a conversa já abre com a mensagem escrita: ele só confere e envia. No pedido, a mensagem leva o número,
  então a loja sabe de qual pedido se trata sem perguntar. O botão é contornado na cor da marca, sem fundo
  cheio, para não competir com o pedido, que é a ação principal da página, e tem 46px de altura, alvo do
  polegar. Sem número, o botão não existe: botão que não leva a lugar nenhum é pior que botão nenhum.

## 2. Fora de escopo
- `cardapio_publico`, `criar_pedido_delivery`, `registrar_venda_delivery` e qualquer outra função existente
  do banco: nenhuma foi redefinida. A `cardapio_publico` acabou de ser redefinida pela 20270307 (combo no
  delivery) e outra frente mexe nela; por isso o número sai por uma função à parte.
- O combo no delivery (`CardapioLista.jsx`, `ModalComboDelivery`, `SecaoCombosDelivery`) e o fiscal.
- A tabela "Superfície pública" do `DELIVERY.md`: a rodada só acrescentou uma seção nova sobre o botão.
- O campo no celular (Configurações, Delivery, `src/pages/mobile/modulos/configuracoes/SecaoDelivery.jsx`) e
  na aba Delivery das Configurações do computador (`DeliveryTab.jsx`): fora do território desta rodada. Os
  dois continuam lendo e gravando a configuração normalmente, com e sem a migration (a leitura cai para as
  colunas de antes; seção 3). Fica como resíduo.
- Envio automático de mensagem (API oficial do WhatsApp, paga por conversa): adiado por padrão na fase de
  bootstrap, decisão do dono. O botão é o link wa.me, custo zero.
- Aplicar a migration no Supabase, `rodar.sh` além da linha da reaplicação, `supabase/schema.sql`, notas de
  atualização, backlog, pendências e histórico do loop: ficam com o dono e com a integração.

## 3. Origem e decisões que este item honra
- Rodada 250. Pedido do dono (2026-12-23): "O link para envio no whats é só quando solicitarmos ou a pessoa
  pode clicar para solicitar informações no whats tb", e depois "Fazer o botão".
- CLAUDE.md: intuitividade, sem travessão nem emoji em texto de tela, ícone de `react-icons/lu`, tela não
  fala com o Supabase (a leitura mora em `src/features/delivery/dados`), regra pura com teste
  (`src/features/delivery/regras`), segurança multi-estabelecimento, custo zero, migration idempotente que
  confere ao vivo e termina avisando o vigia.
- Restrições da sessão: produção só em leitura, sem teste contra produção, sem custo pago, sem redefinir
  função existente do banco.
- **Decisões tomadas aqui:**
  - **A régua do CHECK é escrita no próprio CHECK** (`'^(1[1-9]|[2-9][0-9])([2-9][0-9]{7}|9[0-9]{8})$'`), e
    não uma chamada de `telefone_br_valido`. Dois motivos: a função é fechada ao app (REVOKE de PUBLIC na
    20261208), e um CHECK que chama função é conferido com a permissão de quem grava, então o gerente
    receberia "permissão negada" ao salvar; e redefinir a função mais tarde não revalidaria as linhas já
    gravadas. A igualdade das duas réguas é provada três vezes: na conferência ao vivo da migration (todo DDD
    de 00 a 99, todo primeiro dígito, cinco tamanhos), no cenário 138 (gravando de verdade) e no guarda de SQL
    (contra `telefoneValido` e contra a validação da tela).
  - **"Só dígitos" quer dizer só dígitos**: máscara, espaço e +55 são recusados pelo CHECK. O app grava só os
    dígitos (`validarWhatsappDaLoja` e `sanitizarConfig`). O campo aceita no máximo 11 dígitos, como o
    telefone do checkout; quem cola "+55 11 ..." vê "(55) 11..." na máscara e corrige.
  - **`sanitizarConfig` não troca número inválido por nulo**: isso apagaria o número salvo sem ninguém pedir.
    Vazio vira nulo; o resto vai em dígitos, a tela recusa antes e o CHECK depois.
  - **A função pública usa a mesma regra de quem aparece na vitrine que a `cardapio_publico`**:
    `delivery_tenant_por_slug` (o gate do plano) e a linha de `config_delivery` da loja. Como a
    `cardapio_publico`, ela **não olha a mensalidade**: a loja que não está recebendo pedidos pelo cardápio
    (rodada 198) continua com o cardápio no ar, e o cliente que já pediu continua podendo falar com ela.
  - **Respostas iguais**: slug desconhecido, loja fora da vitrine (plano sem o delivery), loja sem a
    configuração do delivery e loja sem número devolvem o mesmo `{"whatsapp": null}`, byte a byte (cenário
    138, bloco 2).
  - **Banco sem a coluna (o app sobe antes)**: `carregarConfigDelivery` pede a coluna nova; com a recusa de
    coluna inexistente (42703 do Postgres ou PGRST204 do PostgREST) refaz a leitura com as colunas de antes e
    avisa com `semWhatsappDaLoja: true`. `atualizarConfigDelivery` faz o mesmo na volta da gravação (a
    gravação recusada não gravou nada, é uma instrução só); quem mandou o próprio `whatsapp_loja` recebe a
    recusa como veio. Todas as telas que leem esta configuração (aba Entrega, aba Pedidos, Configurações do
    computador e do celular, módulo do celular) passam pela mesma função, então nenhuma quebra no intervalo.
    É o molde de `lerComColunasNovas` (`dados/deliveryPedidos.js`), adaptado: aqui a tela precisa saber que a
    coluna falta, para travar o campo.
  - **Banco sem a função**: `lerWhatsappDaLoja` devolve null para qualquer erro (PGRST202, 42883, rede), e a
    vitrine não mostra erro: o botão é conveniência.
  - **`linkWhatsApp` mudou de lugar**: a parte pura saiu de `dados/deliveryPedidos.js` para
    `regras/whatsapp.js`, junto com `mensagemParaALoja` e `linkFalarComALoja`. `deliveryPedidos.js`
    reexporta a mesma função, e o teste prova que é a mesma (`linkWhatsAppDoPainel` igual a `linkWhatsApp`);
    ninguém que a usa mudou.
  - **`linkFalarComALoja` só monta link para número que existe** (`telefoneValido`), mesmo o banco já
    garantindo: um valor estranho vindo de fora não vira um link quebrado.
  - **Um componente próprio**, `src/pages/delivery/BotaoFalarComALoja.jsx` com `.css`, usado no cardápio e em
    cada pedido; a prop `onde` só muda o encaixe (abaixo do cabeçalho, ou na largura do cartão). Em Meus
    pedidos o nome acessível diz o pedido ("Falar com a loja no WhatsApp sobre o pedido 261223-004"), para
    quem usa leitor de tela não ouvir a mesma frase repetida; o texto visível é o mesmo.
  - **O botão aparece também no pedido cancelado**: é justamente quando o cliente quer saber o porquê.
  - **Onde fica no cardápio**: logo abaixo do cabeçalho e dos avisos de loja fechada ou sem pedidos, antes
    da lista. O cabeçalho fixo não tem espaço para um rótulo desse tamanho no celular ao lado de "Meus
    pedidos", e um botão só com ícone seria menos claro.
  - **O número é lido uma vez por página**, não a cada atualização do cardápio (de 2 em 2 minutos): mudar o
    WhatsApp da loja é raro, e cada leitura é uma chamada pública a mais.
  - **A aba Entrega ganhou `AbaEntrega.css`** (só a largura e a altura mínima do campo); as outras classes
    da aba continuam em `DeliveryView.css`. `salvar` passou a devolver se gravou, para o campo assumir o
    valor gravado.
  - **`rodar.sh`**: a migration entrou na lista de reaplicação (a linha desta rodada). O cenário 138 também
    reaplica a migration duas vezes no próprio bloco 7.

## 4. Arquivos afetados
- `supabase/migrations/20270308_delivery_whatsapp_da_loja.sql` (nova)
- `scripts/cenarios-banco/138-delivery-whatsapp-da-loja.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (só
  a reaplicação da 20270308)
- `src/lib/deliveryWhatsappDaLojaSqlGuard.test.js` (novo)
- `src/features/delivery/regras/whatsapp.js` e `whatsapp.test.js` (novos: `linkWhatsApp`,
  `MENSAGEM_DUVIDA_DO_CARDAPIO`, `mensagemParaALoja`, `linkFalarComALoja`)
- `src/features/delivery/regras/admin.js` (`validarWhatsappDaLoja`, `ERRO_WHATSAPP_DA_LOJA`,
  `whatsapp_loja` em `sanitizarConfig`) e `src/features/delivery/deliveryAdmin.test.js` (o objeto padrão de
  `sanitizarConfig` ganhou `whatsapp_loja: null`)
- `src/features/delivery/dados/admin.js` (coluna nova na leitura e na volta da gravação, com a queda para as
  colunas de antes)
- `src/features/delivery/dados/contatoDaLoja.js` (novo: `lerWhatsappDaLoja`)
- `src/features/delivery/dados/deliveryPedidos.js` (reexporta `linkWhatsApp` das regras)
- `src/features/delivery/desktop/AbaEntrega.jsx`, `AbaEntrega.css` (novo) e
  `AbaEntrega.whatsappDaLoja.test.jsx` (novo)
- `src/pages/delivery/BotaoFalarComALoja.jsx`, `.css` e `.test.jsx` (novos)
- `src/pages/delivery/CardapioPage.jsx` (lê o número e mostra o botão; passa o número ao Meus pedidos) e
  `CardapioPage.whatsappDaLoja.test.jsx` (novo)
- `src/pages/delivery/MeusPedidos.jsx` (prop `whatsappDaLoja`, botão em cada pedido)
- `src/types/database.ts` (a coluna e a função)
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (seção nova "Falar com a loja no WhatsApp")
- `specs/whatsapp-da-loja-no-cardapio.md` (este)

## 5. Critérios de aceite
1. A coluna `config_delivery.whatsapp_loja` existe, é texto, aceita nulo e não tem valor padrão. Prova:
   conferência ao vivo da migration; guarda "whatsapp_loja nasce texto, pode ser nula e sem valor padrão".
2. O CHECK recusa número inválido (curto, com máscara, com +55, vazio, com espaço, DDD 10, celular sem o 9,
   fixo começando em 1 ou com DDD 01) e aceita fixo, celular e nulo. Prova: cenário 138, bloco 3 ("o CHECK
   recusa ..." e "o CHECK aceita ..."), visto falhando no banco sem a migration (o cenário nem montou: "column
   whatsapp_loja does not exist").
3. A régua do CHECK é a do telefone do cliente no checkout, para todo DDD, primeiro dígito e tamanho. Prova:
   cenário 138, "3. para todo DDD, primeiro dígito e tamanho, o CHECK aceita exatamente o que o checkout
   aceita"; conferência ao vivo contra `telefone_br_valido`; guarda "a régua do CHECK é a do telefone do
   cliente no checkout, número a número" (contra `telefoneValido` e `validarWhatsappDaLoja`).
4. O visitante lê o número da loja A pelo slug, e a resposta tem só o número; o slug da B dá o da B. Prova:
   cenário 138, bloco 1.
5. Loja fora da vitrine, slug desconhecido, loja sem configuração e loja sem número respondem
   `{"whatsapp": null}`, idênticos. Prova: cenário 138, bloco 2; conferência ao vivo da migration.
6. O visitante não lê a tabela da configuração: o número só sai pela função. Prova: cenário 138, "1. o
   visitante não lê a tabela da configuração".
7. A função é SECURITY DEFINER com `search_path = public`, STABLE, retorna jsonb, fechada a PUBLIC e aberta a
   anon e authenticated, e `delivery_tenant_por_slug` continua fechada ao app. Prova: cenário 138, bloco 0;
   conferência ao vivo; guarda "é SECURITY DEFINER com search_path fixo..." e "fechada a PUBLIC...".
8. A função lê só `whatsapp_loja` da linha da loja do slug, pelo helper da vitrine, e devolve uma chave só.
   Prova: guarda "resolve a loja pelo helper da vitrine..." e "devolve só o número...".
9. O gerente e o administrador da loja gravam o número pelo caminho da aba Entrega (upsert só com o campo),
   sem mexer no resto da configuração; com máscara, nem eles. Prova: cenário 138, bloco 4.
10. O caixa não grava o número. Prova: cenário 138, "4. o caixa da A não grava o WhatsApp da loja".
11. O funcionário de B não grava nem enxerga o número de A (update acha zero linhas, upsert recusado pela
    RLS). Prova: cenário 138, bloco 5.
12. O visitante não grava nada. Prova: cenário 138, bloco 6.
13. A migration aplica duas vezes, mantém o número gravado e um CHECK só. Prova: cenário 138, bloco 7, e a
    reaplicação do `rodar.sh`.
14. A migration não redefine função existente nem mexe em policy, e termina avisando o vigia. Prova: guarda
    "não redefine nenhuma função que já existe" e "termina aceitando a referência do vigia"; guarda do vigia.
15. O campo da aba Entrega mostra o número salvo com máscara e a ajuda diz onde aparece e que vazio esconde o
    botão. Prova: `AbaEntrega.whatsappDaLoja.test.jsx`, "mostra o número salvo com a máscara...".
16. Digitar põe a máscara; sair do campo (ou Enter) grava só os dígitos, e só esse campo. Prova: "digitar vai
    pondo a máscara, e sair do campo grava só os dígitos, e só ele" e "Enter também grava".
17. Número que não existe não grava, e a frase aparece embaixo do campo até a correção. Prova: "número que
    não existe não grava..."; `whatsapp.test.js`, "número que não existe é recusado antes de gravar...".
18. Apagar o número grava nulo; passar pelo campo sem mudar não grava; quem não pode mexer vê sem editar.
    Prova: os três testes de mesmo nome em `AbaEntrega.whatsappDaLoja.test.jsx`.
19. Com o banco sem a coluna, a leitura cai para as colunas de antes, a aba abre, o campo fica travado com o
    porquê, e o resto da configuração grava. Prova: os dois testes de "banco ainda sem a migration 20270308".
20. O link é `https://wa.me/55<dígitos>?text=<mensagem codificada>`, com a mensagem do cardápio ou a do
    pedido com o número; sem número, ou com um que não existe, não há link. Prova: `whatsapp.test.js`, "o
    link para falar com a loja" e "a mensagem para a loja".
21. `linkWhatsApp` continua o mesmo para o painel. Prova: `whatsapp.test.js`, "é a mesma função nos dois
    lugares" e "continua como era"; `deliveryPedidos.test.js` inteiro verde.
22. O botão é um link com o texto "Falar com a loja no WhatsApp", abre em outra aba com `noopener
    noreferrer`, e não aparece sem número. Prova: `BotaoFalarComALoja.test.jsx`.
23. No cardápio, com número o botão aparece com a mensagem do cardápio e a função é chamada uma vez com o slug
    da vitrine; sem número, com PGRST202 e com 42883, não aparece, sem erro na tela. Prova:
    `CardapioPage.whatsappDaLoja.test.jsx`, os quatro primeiros testes (vistos falhando antes do botão: o
    link não existia e a função não era chamada).
24. Em Meus pedidos, cada pedido tem o seu botão com o número dele na mensagem, inclusive o cancelado; sem
    número, nenhum. Prova: `BotaoFalarComALoja.test.jsx`, "Meus pedidos", e os dois últimos testes de
    `CardapioPage.whatsappDaLoja.test.jsx`.
25. Nenhum texto de tela com travessão ou emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js`
    verdes.
26. Lint, suíte completa, build e cenários de banco verdes. Prova: seção 9.

## 6. Edge cases
- **Loja sem a linha de `config_delivery`** (nunca salvou o delivery): a vitrine nem abre (a
  `cardapio_publico` devolve nulo), e a função responde `{"whatsapp": null}`. Na aba Entrega, o primeiro
  número salvo cria a linha pelo upsert, como qualquer outro campo.
- **Loja que perde o delivery no plano**: sai da vitrine e a função passa a devolver nulo, mesmo com o
  número gravado (cenário 138, bloco 2).
- **Loja com a mensalidade vencida**: continua com o cardápio e com o botão (decisão da seção 3).
- **Slug com espaço ou maiúscula**: acha a mesma loja, como no cardápio (cenário 138, bloco 1).
- **Dois aparelhos mudando o número ao mesmo tempo**: vale a última gravação, como nos outros campos da
  configuração; cada gravação manda só o próprio campo, então não desfaz o resto.
- **Outro aparelho muda o número com a aba aberta**: a aba mostra o número lido ao abrir até a próxima
  gravação dela; passar pelo campo sem mudar não grava, então não desfaz a mudança do outro aparelho.
- **Número colado com +55**: a máscara corta em 11 dígitos e mostra "(55) 11...", e a pessoa vê o erro; não
  é reinterpretado em silêncio.
- **Valor estranho vindo do banco** (só possível sem o CHECK): `linkFalarComALoja` não monta link e o botão
  não aparece.
- **Prévia do dono** (`?loja=`): o botão aparece como para o cliente, com o número da loja da prévia.
- **Mensagem com acento e pontuação**: vai codificada com `encodeURIComponent` (teste "a mensagem vai
  codificada").

## 7. Ordem segura de publicação
1. Deploy do app (merge na `main`, a Vercel publica). Com o banco antigo: a leitura da configuração cai para
   as colunas de antes, o campo da aba Entrega fica travado com "Este campo fica disponível assim que a
   atualização do sistema terminar.", o resto da configuração grava, e a vitrine não mostra o botão
   (PGRST202, sem erro na tela).
2. Aplicar `20270308_delivery_whatsapp_da_loja.sql` no Supabase. Ela é idempotente e confere ao vivo; se
   algo não bater, aborta inteira e nada fica pela metade.
3. Conferência em produção só lendo: a coluna e o CHECK em `information_schema` e `pg_constraint`, a função
   em `pg_proc` (`prosecdef`, `proconfig`) e as permissões com `has_function_privilege`, e
   `SELECT public.delivery_contato_da_loja('slug-que-nao-existe')` devolvendo `{"whatsapp": null}`.
4. App antigo (aba aberta de antes) com o banco novo: não pede a coluna nem chama a função; nada muda para
   ele.

## 8. Resíduos
- O campo não existe no celular (Configurações, Delivery) nem na aba Delivery das Configurações do
  computador: só na aba Entrega do painel. Fora do território desta rodada; as duas telas continuam
  funcionando.
- A tabela "Superfície pública" do `DELIVERY.md` não lista a função nova (a rodada só podia acrescentar uma
  seção); a seção nova a descreve.
- `supabase/schema.sql` não tem a coluna nem a função: é da integração.
- `src/test/configDeliveryFalsa.js` (fora do território) não tem `whatsapp_loja` no padrão; os testes novos
  passam o campo na linha inicial.
- A mensagem do botão é fixa ("Olá! Vim pelo cardápio online..."); deixar a loja escrever a própria é uma
  evolução possível, se o dono pedir.

## 9. Verificação
- `npm run lint`: limpo.
- `npm test`: 660 arquivos, 10.425 testes, todos verdes.
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres local descartável, `CENARIOS_PG_DIR=/var/lib/postgresql/gm-cen-r250-a`,
  porta 55503): 2.313 conferências passaram, 0 falharam, com as 44 do cenário 138 e "a migration
  20270308_delivery_whatsapp_da_loja aplica de novo sem erro".
- Visto falhando antes, pelo motivo certo: os testes de `whatsapp.test.js` (módulo inexistente), os 9 de
  `AbaEntrega.whatsappDaLoja.test.jsx` (campo inexistente, leitura sem a queda), os de
  `BotaoFalarComALoja.test.jsx` e `CardapioPage.whatsappDaLoja.test.jsx` (componente inexistente, função não
  chamada), 13 dos 14 do guarda (migration inexistente) e o cenário 138 no banco sem a migration (coluna
  inexistente).
