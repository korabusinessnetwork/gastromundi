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
    dígitos (`validarWhatsappDaLoja` e `sanitizarConfig`). O campo não corta nada (ajuste 1 da revisão,
    seção 10): quem cola o número com o +55 na frente, como o WhatsApp mostra, vê e grava só o DDD e o
    número (`digitosDoWhatsappDaLoja`); com o + escrito, o 55 sai qualquer que seja o tamanho do resto, e o
    que sobra sem DDD é recusado (ajuste da revisão, seção 11); sem o +, o que passa de 11 dígitos aparece
    inteiro no campo (`mostrarWhatsappDaLoja`) e a validação recusa.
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
  - **O campo compara com o número que mostrou, não com a última linha do banco** (ajuste da revisão, seção
    11): cada gravação da aba põe no campo o número que o banco devolveu, se a pessoa não está no meio de uma
    mudança nele, e sair do campo só grava o que a pessoa mudou no número que viu.
  - **`rodar.sh`**: a rodada não mexe nele (ajuste 1 da revisão, seção 10). A inclusão de
    `20270308_delivery_whatsapp_da_loja` na lista de reaplicação fica com a integração; o cenário 138 já
    reaplica a migration duas vezes no próprio bloco 7.

## 4. Arquivos afetados
- `supabase/migrations/20270308_delivery_whatsapp_da_loja.sql` (nova)
- `scripts/cenarios-banco/138-delivery-whatsapp-da-loja.sql` (novo); o `rodar.sh` não muda nesta rodada
  (a reaplicação da 20270308 fica com a integração)
- `src/lib/deliveryWhatsappDaLojaSqlGuard.test.js` (novo)
- `src/features/delivery/regras/whatsapp.js` e `whatsapp.test.js` (novos: `linkWhatsApp`,
  `MENSAGEM_DUVIDA_DO_CARDAPIO`, `mensagemParaALoja`, `linkFalarComALoja`)
- `src/features/delivery/regras/admin.js` (`validarWhatsappDaLoja`, `ERRO_WHATSAPP_DA_LOJA`,
  `whatsapp_loja` em `sanitizarConfig`, e no ajuste 1 `digitosDoWhatsappDaLoja` e `mostrarWhatsappDaLoja`) e `src/features/delivery/deliveryAdmin.test.js` (o objeto padrão de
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
13. A migration aplica duas vezes, mantém o número gravado e um CHECK só. Prova: cenário 138, bloco 7 (a
    reaplicação pelo `rodar.sh` entra na integração).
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
- **Outro aparelho muda o número com a aba aberta** (corrigido no ajuste da revisão, seção 11): a aba mostra
  o número lido ao abrir até a próxima gravação dela, de qualquer campo. A linha que o banco devolve traz o
  número como está agora, e o campo passa a mostrá-lo, trocado ou apagado no outro aparelho, a não ser que a
  pessoa esteja no meio de uma mudança no campo. Passar pelo campo sem mudar não grava, antes e depois dessa
  gravação, então não desfaz a mudança do outro aparelho nem traz de volta o número apagado lá. Sem nenhuma
  gravação da aba, o campo segue com o número lido ao abrir (a aba não acompanha o banco ao vivo), e mesmo
  assim passar por ele não grava.
- **Mudança pendente no campo quando outro campo grava**: quem digitou um número incompleto (com a frase de
  erro à vista) e liga outra opção da aba não perde o que digitou: o campo e a frase continuam, e ao completar
  e sair do campo grava o número digitado, que é o que a pessoa escolheu por último.
- **Número colado com +55** (ajuste 1 da revisão): com o + na frente, como o WhatsApp mostra
  ("+55 91 98765-4321"), o DDI sai e o campo mostra e grava "(91) 98765-4321". Sem o + ("5591987654321",
  o formato do link wa.me), nada sai: o campo mostra os 13 dígitos inteiros e, ao sair dele, a frase de erro;
  nada grava. Antes do ajuste, a máscara cortava em 11 e, com DDD de 91 a 99, o número cortado passava na
  régua e gravava outro número.
- **Número colado com +55 e sem o DDD** (ajuste da revisão, seção 11): "+55 9 8765-4321" vira "987654321",
  o campo mostra "(98) 7654-321" e, ao sair, a frase de erro; nada grava. "+55" sozinho fica "55" no campo,
  com a frase, em vez de o campo ficar vazio e o número salvo ser apagado ao sair.
- **Dígito a mais digitado no fim**: o campo deixa de mostrar a máscara e mostra os 12 dígitos, e a frase
  aparece ao sair; nada grava. Digitar nunca tira o 55, então o dono do DDD 55 não tem o número
  reinterpretado.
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
  seção); a seção nova a descreve. Na integração, acrescentar a linha `delivery_contato_da_loja(p_slug)`, com
  a resposta `{"whatsapp": "<dígitos>"}` ou `{"whatsapp": null}` (achado menor da revisão, seção 10).
- `scripts/cenarios-banco/rodar.sh`: na integração, acrescentar `20270308_delivery_whatsapp_da_loja` ao fim da
  lista de reaplicação (achado menor da revisão, seção 10; a branch da rodada não mexe no arquivo).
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
- Depois do ajuste 1 (seção 10): lint limpo; 660 arquivos, 10.432 testes verdes; build limpo; cenários
  (`CENARIOS_PG_DIR=/var/lib/postgresql/gm-cen-r250-aj1`, porta 55504) com 2.312 conferências, 0 falhas. A
  conferência a menos é a reaplicação da 20270308 pelo `rodar.sh`, que saiu da branch e volta na integração;
  o bloco 7 do cenário 138 continua reaplicando a migration duas vezes.
- Depois do ajuste da revisão (seção 11): lint limpo; 660 arquivos, 10.439 testes verdes (7 novos: 5 de
  componente e 2 de regra); build limpo. Sem banco: o ajuste não mexe na migration nem no cenário 138.
- Visto falhando antes, pelo motivo certo: os testes de `whatsapp.test.js` (módulo inexistente), os 9 de
  `AbaEntrega.whatsappDaLoja.test.jsx` (campo inexistente, leitura sem a queda), os de
  `BotaoFalarComALoja.test.jsx` e `CardapioPage.whatsappDaLoja.test.jsx` (componente inexistente, função não
  chamada), 13 dos 14 do guarda (migration inexistente) e o cenário 138 no banco sem a migration (coluna
  inexistente).

## 10. Ajuste 1 da revisão
O revisor independente pediu um ponto obrigatório e apontou dois menores. Os três foram conferidos no código.

**Obrigatório, o campo cortava o número em silêncio (confirmado).** O `onChange` do campo fazia
`apenasDigitosTelefone(...).slice(0, 11)`. Colar "+55 91 98765-4321", como o próprio WhatsApp mostra o
número, deixava "55919876543" no campo, mostrado como "(55) 91987-6543". Esse número tem DDD 55 e é um
celular começando em 9, então passava na validação da tela, no CHECK do banco e na régua do checkout, e
gravava: o botão de todos os clientes abriria `wa.me/5555919876543`, a conversa de um desconhecido, que
passaria a receber mensagens com o número do pedido. Acontece com DDD de 91 a 99 (com os outros DDDs o
número cortado não passa na régua). Reproduzido no teste de componente antes da correção: o campo mostrou
"(55) 91987-6543". As frases das seções 3 e 6 deste spec diziam o contrário e foram corrigidas.

Correção, o caminho (b) do revisor, com uma condição a mais:
- `digitosDoWhatsappDaLoja` (regra pura, `regras/admin.js`) tira o DDI do Brasil **só quando ele vem escrito
  com o "+" na frente** e sobram 10 ou 11 dígitos: "+55 91 98765-4321" vira "91987654321", e "+55 51
  3333-4444" vira "5133334444". (A condição dos 10 ou 11 dígitos caiu no ajuste da revisão, seção 11: com o
  "+" escrito, o 55 sai sempre.) Digitar no campo nunca produz o "+", porque o campo só mostra a máscara;
  então isso só acontece com o número colado ou preenchido pelo navegador.
- **Sem o "+", nada sai, nem de 12 ou 13 dígitos.** Tirar o 55 de qualquer número de 12 dígitos começando em
  55 reinterpretaria em silêncio o dono do DDD 55 (Santa Maria e região) que digita um dígito a mais: "(55)
  99823-4567" mais um "8" viraria "(99) 8234-5678", um fixo que passa na régua, e gravaria outro número de
  novo. Com a regra do "+", quem
  digita nunca tem o número reinterpretado, e quem cola do jeito que o WhatsApp mostra não precisa corrigir
  nada (prevenção de erro antes da mensagem de erro).
- **Nada é cortado.** O que passa de 11 dígitos fica inteiro no estado, e `mostrarWhatsappDaLoja` mostra
  todos os dígitos sem a máscara (a máscara corta em 11 e esconderia o que vai ser conferido). Ao sair do
  campo, a validação, que continua a mesma régua do CHECK, recusa com a mesma frase de sempre, e nada grava.
  "5591987654321" (o formato do link wa.me, sem o "+") cai aqui: a pessoa vê os 13 dígitos e a frase com o
  exemplo "(11) 91234-5678", e tira o 55.
- `validarWhatsappDaLoja` não mudou: continua conferindo os dígitos que recebe com a régua do CHECK, e o
  guarda que compara as duas réguas número a número continua valendo sem exceção.
- Diferença consciente do checkout: o telefone do checkout também guarda todos os dígitos, mas mostra com a
  máscara, que esconde o que passa de 11. Aqui o campo mostra tudo, porque o número é de todos os clientes
  da loja e um erro nele é silencioso para o dono.

**Menor, `rodar.sh` fora do território (confirmado, corrigido).** A linha da reaplicação voltou a ser a da
base da rodada (`86346fc2`). A inclusão de `20270308_delivery_whatsapp_da_loja` fica com a integração
(seção 8). O cenário 138 já reaplica a migration duas vezes no bloco 7.

**Menor, tabela "Superfície pública" do `DELIVERY.md` (confirmado, registrado).** O território desta rodada
só permite a seção nova sobre o botão; a linha `delivery_contato_da_loja(p_slug)`, com a resposta
`{"whatsapp": ...}`, fica para a integração (seção 8). A seção nova do `DELIVERY.md` ganhou a frase sobre o
+55 colado e o que passa de 11 dígitos.

Critérios de aceite novos:

27. Colar "+55 91 98765-4321" no campo mostra "(91) 98765-4321" e grava "91987654321", nunca
    "55919876543", sem frase de erro. Prova: `AbaEntrega.whatsappDaLoja.test.jsx`, "colar o número como o
    WhatsApp mostra, com o +55, grava o DDD e o número, sem o 55" (visto falhando antes: o campo mostrou
    "(55) 91987-6543").
28. Colar "5591987654321" (sem o "+") mostra os 13 dígitos inteiros; ao sair, a frase de erro aparece, nada
    grava e não aparece "Configurações salvas.". Prova: "o que passa de 11 dígitos não é cortado em
    silêncio: aparece inteiro, a frase aparece e nada grava" (visto falhando antes: o campo mostrou "(55)
    91987-6543").
29. O DDI só sai com o "+" na frente do número, e aí sai qualquer que seja o tamanho do resto (mudou no
    ajuste da revisão, seção 11, critério 36); o DDD 55 digitado, o número sem o "+" e o "+" colado depois
    de outro número ficam como vieram. Prova: `whatsapp.test.js`, "o que a pessoa digita ou cola no campo
    WhatsApp da loja", os quatro primeiros testes (vistos falhando antes: função inexistente), e "o + sem
    número completo tira o 55 do mesmo jeito, e a validação recusa o que sobra".
30. O campo mostra com a máscara até 11 dígitos e, passou disso, todos os dígitos. Prova: `whatsapp.test.js`,
    "o campo mostra com a máscara até 11 dígitos, e passou disso mostra tudo, sem esconder nada".
31. A branch da rodada não mexe em `scripts/cenarios-banco/rodar.sh`. Prova: `git diff 86346fc2 --
    scripts/cenarios-banco/rodar.sh` vazio.

## 11. Ajuste da revisão
A revisão de segurança (foco app, achado A-1, média) e a segunda revisão (um ponto menor) pediram dois
ajustes. Os dois foram conferidos no código antes de mexer e reproduzidos em teste.

**Médio, o campo desfazia a troca feita em outro aparelho (confirmado).** `mostrarSalvo` punha na tela a
linha que o banco devolvia em toda gravação da aba (a volta de `atualizarConfigDelivery` lê com
`COLUNAS_CONFIG`, que inclui `whatsapp_loja`), mas não tocava no texto do campo, preenchido só na leitura
inicial e depois de gravar o próprio campo. E `salvarWhatsapp` comparava o campo com
`ultimoSalvo.current.whatsapp_loja`, a última linha do banco. Com a aba aberta em "11987654321" e outro
aparelho gravando "21999998888", a próxima gravação da aba (ligar a retirada no local) deixava o campo em
"(11) 98765-4321" com o banco em "21999998888"; aí, só de clicar no campo e sair, o campo diferia da última
linha e a aba gravava "11987654321" por cima. Com o outro aparelho apagando o número, o mesmo caminho
regravava o número, e o botão voltava ao cardápio de todos. A seção 6 prometia o contrário.

Correção, em `AbaEntrega.jsx`:
- O campo guarda dois valores: o `texto` (o que está no campo, só os dígitos) e o `visto` (o número do banco
  que o campo mostrou por último: o lido ao abrir, o que ele mesmo gravou, ou o que outra gravação trouxe).
- `mostrarSalvo`, usada por toda gravação da aba (campos e faixas), põe no campo o `whatsapp_loja` da linha
  devolvida quando `texto` é igual a `visto`, isto é, quando a pessoa não está no meio de uma mudança nele.
  Com mudança pendente (por exemplo, um número incompleto com a frase de erro à vista), o campo e a frase
  continuam como estão. A atualização é funcional (`setWhatsapp((w) => ...)`), para não decidir com uma
  cópia velha do campo quando a gravação volta depois de a pessoa ter digitado.
- `salvarWhatsapp` só grava quando o número do campo difere do `visto`. A diferença criada por gravação de
  outro campo (ou de outro aparelho) não conta, porque a pessoa não a fez.
- Depois de gravar, o campo assume o número gravado; se a pessoa digitou mais enquanto a gravação ia e
  voltava, o que ela digitou fica no campo, por gravar.
- Limite que continua: sem nenhuma gravação da aba, o campo segue com o número lido ao abrir (a aba não
  acompanha o banco ao vivo, como nenhum outro campo dela). Passar por ele continua sem gravar.

**Menor, o +55 escrito só saía com 10 ou 11 dígitos depois dele (confirmado).** Com o "+55" escrito na frente,
o 55 é com certeza o código do país, mas `digitosDoWhatsappDaLoja` só o tirava quando sobravam 10 ou 11
dígitos. "+55 9 8765-4321" (sem o DDD) virava "55987654321" e "+55 91 2345-678" virava "55912345678": os
dois passam na validação, no CHECK e na régua do checkout, e gravavam um número de DDD 55, com o botão
abrindo a conversa de um desconhecido. Reproduzido no teste de componente antes da correção: o campo mostrou
"(55) 98765-4321".

Correção, em `regras/admin.js`: com o "+55" escrito, o 55 sai sempre, qualquer que seja o tamanho do resto,
e a validação, que não mudou, recusa o que sobrar com a frase de sempre; nada grava. "+55 9 8765-4321" vira
"987654321" ("(98) 7654-321" no campo), "+55 91 2345-678" vira "912345678".

Uma decisão a mais, registrada: **o "+55" sozinho continua "55"**. Tirar o 55 ali deixaria o campo vazio, e
vazio é válido e apaga o número ao sair do campo: colar só o "+55" por engano tiraria o botão do cardápio de
todos os clientes com um "Configurações salvas.". Mantido o 55, a pessoa vê "(55" e a frase de erro, e nada
grava (prevenção de erro antes da mensagem de erro). O pedido dizia "qualquer que seja o tamanho"; este é o
único tamanho em que tirar o 55 mudaria o efeito de recusar para apagar, por isso a exceção.

Critérios de aceite novos:

32. Outro aparelho troca o número com a aba aberta: a próxima gravação da aba, de outro campo, põe o número
    novo no campo e não manda `whatsapp_loja`; passar pelo campo depois não grava, e o banco fica com o
    número do outro aparelho. Prova: `AbaEntrega.whatsappDaLoja.test.jsx`, "o outro aparelho troca o número:
    a próxima gravação da aba traz o número novo, e passar pelo campo não grava" (visto falhando antes: o
    campo ficou em "(11) 98765-4321").
33. Outro aparelho apaga o número: a próxima gravação da aba esvazia o campo, e passar por ele não regrava o
    número. Prova: "o outro aparelho apaga o número: o campo fica vazio, e passar por ele não traz o número
    de volta" (visto falhando antes: o campo ficou em "(11) 98765-4321").
34. Controle: sem outro aparelho, a gravação da aba deixa o campo como estava e passar por ele não grava.
    Prova: "controle: sem outro aparelho, a gravação da aba deixa o campo como estava e passar por ele não
    grava" (passa antes e depois: é a guarda de que a correção não muda o caso comum).
35. Quem está no meio de uma mudança no campo não a perde quando outro campo grava: o número incompleto e a
    frase continuam, e ao completar e sair grava o número digitado. Prova: "quem está no meio de uma mudança
    no campo não a perde: a gravação de outro campo não apaga o que foi digitado" (passa antes e depois: é a
    guarda de que a sincronização não atropela quem está editando).
36. Com o "+55" escrito, o 55 sai qualquer que seja o tamanho do resto, e a validação recusa o que sobra sem
    DDD. Prova: `whatsapp.test.js`, "o + sem número completo tira o 55 do mesmo jeito, e a validação recusa
    o que sobra" (visto falhando antes: "55987654321" no lugar de "987654321").
37. Colar "+55 9 8765-4321" no campo mostra "(98) 7654-321", nunca "(55) 98765-4321"; ao sair, a frase de
    erro aparece, nada grava e não aparece "Configurações salvas.". Prova: `AbaEntrega.whatsappDaLoja.test.jsx`,
    "colar o +55 sem o DDD não vira um número de DDD 55: a frase aparece e nada grava" (visto falhando antes:
    o campo mostrou "(55) 98765-4321").
38. O "+55" sozinho fica "55" e é recusado, em vez de virar campo vazio e apagar o número. Prova:
    `whatsapp.test.js`, "o +55 sozinho não apaga o número: o 55 fica e a validação recusa, em vez de o campo
    ficar vazio" (passa antes e depois: é a guarda da exceção).
