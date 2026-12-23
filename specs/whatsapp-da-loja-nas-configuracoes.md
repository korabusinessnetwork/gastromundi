# Rodada 275: campo WhatsApp da loja também nas Configurações do celular e do computador

## 1. Escopo
Na rodada 250 o dono ganhou o botão "Falar com a loja no WhatsApp" no cardápio online, e o número dele
(`config_delivery.whatsapp_loja`, migration 20270308, aplicada em produção) só podia ser cadastrado na aba
Entrega do painel do delivery. O dono pediu o mesmo campo também nas Configurações (2026-12-23). O que muda:

- **Configurações do computador, aba Delivery** (`DeliveryTab.jsx`): um cartão novo **WhatsApp da loja**,
  o último da aba, logo acima do Salvar. Mesmo rótulo, mesma ajuda, mesma máscara, mesmo placeholder
  "(11) 91234-5678" e mesma frase de erro da aba Entrega.
- **Configurações do celular, seção Delivery** (`SecaoDelivery.jsx`): o mesmo cartão, no padrão visual da
  seção (`.cfg-card`, `.cfg-input` com o alvo de toque `--tap-min`), com o teclado de telefone
  (`type="tel"`, `inputMode="tel"`), logo acima do Salvar do rodapé.
- **Uma lógica só para o campo, nas três telas**: o gancho `useCampoWhatsappDaLoja`
  (`src/features/delivery/hooks`). A aba Entrega passou a usá-lo, sem mudar o comportamento dela.
- **Nas duas telas de Configurações o número grava pelo botão Salvar**, junto com o horário de abertura
  automática, e só quando a pessoa mudou o número que o campo mostrava.

Por que fica intuitivo:
- **É o mesmo campo nas três telas**: mesmo nome, mesma ajuda, mesma máscara, mesma frase de erro. Quem
  aprendeu numa tela já sabe usar nas outras, e a ajuda responde as duas perguntas do dono ("onde isso
  aparece?" e "como tiro?") sem ele precisar abrir o cardápio.
- **A próxima ação está à vista**: o cartão é o último, logo acima do Salvar, que é quem grava o número.
  O Salvar acende assim que o número muda, e apaga de novo se a pessoa volta ao número que estava.
- **Prevenção antes da mensagem**: a máscara mostra o formato enquanto a pessoa digita, o +55 colado ou
  digitado como o WhatsApp mostra sai sozinho (o digitado desde o ajuste 1, seção 10), e a frase de erro
  aparece ao sair do campo, antes de tocar em Salvar.
- **Um Salvar nunca grava metade**: com o número errado, nada é gravado, nem o horário mexido junto; a
  frase fica embaixo do campo, o cursor vai para ele (no celular a tela rola até lá) e a linha "Nada foi
  salvo: confira o número do WhatsApp da loja." diz, perto do botão, que nada mudou. Gravar o horário e
  deixar o número para trás faria a pessoa ver uma frase de sucesso e achar que o número também foi.
- **A frase de sucesso diz o que foi gravado**: "WhatsApp da loja salvo.", "WhatsApp da loja apagado. O
  botão saiu do cardápio online." (apagar tem efeito para todos os clientes, e a frase diz qual),
  "Configurações salvas." quando foram o horário e o número juntos, ou "Configurações salvas. O WhatsApp da
  loja foi apagado e o botão saiu do cardápio online." quando o horário foi junto com o número apagado
  (ajuste 1, seção 10).
- **Com o banco sem a coluna**, o campo aparece travado e diz por quê, como na aba Entrega, em vez de
  aceitar o número e falhar ao gravar.

## 2. Fora de escopo
- Banco: nenhuma migration, nenhum cenário, `supabase/schema.sql` e `scripts/cenarios-banco/rodar.sh`
  intocados. A coluna, o CHECK e a função pública já estão em produção (rodada 250).
- A vitrine (`src/pages/delivery/*`): o botão do cliente não muda.
- O resto das Configurações e do delivery; a lógica do horário de abertura automática não mudou, só passou
  a ir na gravação quando foi mexida (seção 3).
- `src/test/configDeliveryFalsa.js` (o padrão sem `whatsapp_loja`): fora do território; os testes passam o
  campo na linha inicial.
- Notas de atualização, backlog, pendências e histórico do loop: da integração.

## 3. Origem e decisões que este item honra
- Rodada 275. Pedido do dono (2026-12-23): o campo WhatsApp da loja também nas Configurações do celular e
  na aba Delivery das Configurações do computador.
- Spec da rodada 250 (`specs/whatsapp-da-loja-no-cardapio.md`), seções 6, 10 e 11: o campo compara com o
  número que mostrou e não com a cópia lida ao abrir (achado A-1 da revisão de segurança), o +55 escrito
  sai sempre, o "+55" sozinho fica "55" e é recusado, nada é cortado em silêncio. Desde o ajuste 1 (seção
  10), no campo o "+55" sozinho aparece como "+55" e continua recusado; a regra pura não mudou.
- CLAUDE.md: intuitividade, sem travessão nem emoji em texto de tela, TDD, organização por domínio (a tela
  não fala com o Supabase; o celular não importa de `components/desktop`), CSS separado do JSX com tokens
  `--gm-*`, log de atividade fire-and-forget.
- **Decisões tomadas aqui:**
  - **O gancho `useCampoWhatsappDaLoja`** guarda `{ texto, visto }` (o que está no campo, só os dígitos, e
    o número do banco que o campo mostrou por último), o `erro` e `semWhatsappDaLoja`. Devolve
    `valorNaTela` (a máscara, `mostrarWhatsappDaLoja`), `mudou` (`texto !== visto`) e as ações:
    `carregar(linha, { semWhatsappDaLoja })` na leitura ao abrir; `digitar(valor)` (lê o colado com
    `digitosDoWhatsappDaLoja` e apaga a frase); `conferir()` (valida com `validarWhatsappDaLoja`, põe ou
    tira a frase, e diz se há o que gravar); `acompanhar(linha)` com a linha que o banco devolveu numa
    gravação de qualquer campo (o campo assume o número do banco só quando `texto === visto`, com
    atualização funcional); `gravou(conferido, linha?)` depois de gravar o próprio número (o campo assume a
    linha devolvida, ou o valor mandado quando a tela não tem a linha; o que a pessoa digitou enquanto
    gravava fica no campo, por gravar). As regras puras continuam em `regras/admin.js`. Quando gravar é de
    cada tela: a aba Entrega ao sair do campo, as Configurações no Salvar.
  - **Número inválido no Salvar: nada é gravado**, nem o horário mexido junto (seção 1, por que fica
    intuitivo). A frase fica embaixo do campo, o foco vai para ele e a linha de erro da tela diz "Nada foi
    salvo: confira o número do WhatsApp da loja.". Ela some assim que a pessoa mexe no número.
  - **O Salvar acende com o horário ou com o número mudado.** O horário mexido e incompleto continua
    apagando o Salvar, como antes (a prévia diz o que falta). O número inválido não apaga o Salvar: o toque
    nele mostra a frase e leva ao campo, em vez de um botão apagado sem motivo à vista (o campo pode estar
    fora da tela no celular).
  - **Cada Salvar manda só o que mudou** (C11, rodada 197): o horário vai quando foi mexido e, com o
    agendamento ligado, junto do `aberto` que ele pede para agora; o número vai quando a pessoa o mudou.
    Antes o Salvar só acendia com o horário mexido, então o horário ia sempre; agora o Salvar também acende
    só com o número, e aí o horário e o `aberto` ficam de fora.
  - **A frase de sucesso é uma regra pura**, `mensagemDoSalvarDoDelivery` em `regras/admin.js`, a mesma
    nas duas telas, com teste.
  - **A frase de erro aparece ao sair do campo** (`onBlur` chama `conferir`), como na aba Entrega e no
    telefone do checkout; nas Configurações sair do campo não grava. Enter só sai do campo (no celular a
    tecla diz "concluído", `enterKeyHint="done"`).
  - **Lugar**: nenhuma das duas telas tinha nada de WhatsApp, então o cartão vem por último, logo acima do
    Salvar, que é quem grava o número.
  - **As chaves que gravam na hora** (Publicar produto novo, Desabilitar no cadastro, só no computador)
    também passam a linha devolvida ao gancho (`acompanhar`), como toda gravação da aba Entrega.
  - **Só leitura**: as duas telas só abrem para gerente e administrador (`isGerente` em
    `ConfiguracoesView.jsx`, `gerente: true` em `ConfiguracoesModulo.jsx`), que são também quem grava a
    configuração do delivery pela RLS. O resto dessas telas não tem modo só leitura, então o campo segue a
    tela: quem a vê pode editar. A aba Entrega mantém o `readOnly` dela.
  - **Teclado**: no celular `type="tel"` com `inputMode="tel"` (o teclado de telefone, que tem o "+" para
    quem digita o número como o WhatsApp mostra); no computador, `inputMode="numeric"`, como a aba Entrega.
    O campo só passou a honrar o "+" digitado no ajuste 1 (seção 10): até ali ele sumia na tecla e o 55
    virava DDD.
  - **`DeliveryTab.css` novo**, co-localizado, só com o campo; o resto da aba continua nas classes de
    `ConfiguracoesView.css`, fora do território. No celular, o estilo novo entrou em `SecaoDelivery.css`.
  - **Log de atividade**: a gravação do número registra "WhatsApp da loja atualizado" ou "WhatsApp da loja
    apagado" (`delivery:config`), sem o número, como a aba Entrega; o horário continua com o registro dele.
  - **A aba Entrega não mudou de comportamento**: a validação, a sincronização, o +55 e o banco sem a coluna
    são o mesmo código de antes, agora no gancho; os 16 testes dela passam sem mudança. A única exceção é o
    "+" digitado, corrigido no ajuste 1 nas três telas (seção 10).

## 4. Arquivos afetados
- `src/features/delivery/hooks/useCampoWhatsappDaLoja.js` e `.test.jsx` (novos)
- `src/features/delivery/desktop/AbaEntrega.jsx` (usa o gancho; testes intocados)
- `src/features/delivery/regras/admin.js` (`mensagemDoSalvarDoDelivery`) e
  `src/features/delivery/regras/mensagemDoSalvar.test.js` (novo)
- `src/features/configuracoes/desktop/DeliveryTab.jsx`, `DeliveryTab.css` (novo) e
  `DeliveryTab.whatsappDaLoja.test.jsx` (novo)
- `src/pages/mobile/modulos/configuracoes/SecaoDelivery.jsx`, `SecaoDelivery.css` e
  `SecaoDelivery.whatsappDaLoja.test.jsx` (novo)
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (seção "Falar com a loja no WhatsApp")
- `specs/whatsapp-da-loja-nas-configuracoes.md` (este)

## 5. Critérios de aceite
Os testes de tela estão em `DeliveryTab.whatsappDaLoja.test.jsx` (computador) e
`SecaoDelivery.whatsappDaLoja.test.jsx` (celular), com os mesmos nomes nos dois quando o caso existe nos
dois.

1. O gancho abre com o número do banco na máscara e sem mudança; loja sem número ou sem a linha abre vazio;
   o banco sem a coluna fica avisado. Prova: `useCampoWhatsappDaLoja.test.jsx`, os quatro primeiros testes.
2. Digitar guarda só os dígitos com a máscara; o +55 colado sai; o que passa de 11 dígitos aparece inteiro;
   voltar ao número que estava desfaz a mudança. Prova: `useCampoWhatsappDaLoja.test.jsx`, "digitar guarda
   só os dígitos...", "o número colado com o +55...", "o que passa de 11 dígitos...", "voltar ao número
   que o campo mostrava desfaz a mudança".
3. `conferir` recusa o número que não existe com a frase (que some ao digitar), manda o número mudado em
   dígitos, o vazio como nulo, e diz que não há o que gravar sem mudança. Prova: bloco "conferir antes de
   gravar" do teste do gancho.
4. A linha devolvida por outra gravação põe no campo o número trocado ou apagado em outro aparelho, e
   passar pelo campo depois não tem o que gravar; com mudança pendente, o que a pessoa digitou e a frase
   continuam. Prova: bloco "a linha que o banco devolve numa gravação de outro campo".
5. Depois de gravar, o campo assume o gravado (ou a linha devolvida); o que a pessoa digitou enquanto
   gravava continua, por gravar. Prova: bloco "depois de gravar o próprio número".
6. A aba Entrega continua igual. Prova: `AbaEntrega.whatsappDaLoja.test.jsx` (os 16 testes de antes) e
   `AbaEntrega.faixasEntreAparelhos.test.jsx`, sem mudança nenhuma nesses testes, verdes antes e depois. A
   exceção é o "+" digitado (critério 24), com dois testes novos no ajuste 1.
7. Nas duas telas o campo aparece com o número do banco na máscara, editável, e a ajuda diz onde aparece e
   que vazio esconde o botão; no celular, com o teclado de telefone. Prova: "mostra o número do banco com a
   máscara..." nos dois arquivos.
8. Sem mudança nenhuma o Salvar fica desligado, e liga quando o número muda. Prova: "sem mudança nenhuma o
   Salvar fica desligado, e liga quando o número muda" nos dois.
9. Digitar põe a máscara, e Salvar grava só os dígitos e só o número (corpo com `tenant_id`, `updated_at`
   e `whatsapp_loja`), sem mexer no `aberto`; a frase "WhatsApp da loja salvo." aparece e o Salvar apaga.
   Prova: "digitar vai pondo a máscara, e Salvar grava só os dígitos, e só o número" nos dois.
10. O +55 colado grava o DDD e o número, sem o 55. Prova: "colar o número com o +55..." nos dois.
11. Número que não existe: a frase aparece ao sair do campo, o Salvar não grava nada (nem o horário mexido
    junto), aparece "Nada foi salvo: confira o número do WhatsApp da loja." e o foco vai para o campo;
    corrigido, as duas frases somem e o Salvar grava o horário e o número juntos, com "Configurações
    salvas.". Prova: "número que não existe: a frase aparece ao sair do campo, e Salvar não grava nada, nem
    o horário mexido junto" nos dois.
12. Apagar o número e salvar grava nulo, com "WhatsApp da loja apagado. O botão saiu do cardápio online.".
    Prova: "apagar o número e salvar grava nulo..." nos dois.
13. Salvar o horário sem mexer no campo (mesmo passando por ele) não manda `whatsapp_loja`. Prova: "Salvar o
    horário sem mexer no campo não manda o número" nos dois.
14. O outro aparelho troca o número: Salvar o horário não o desfaz, o campo passa a mostrar o número novo, e
    passar pelo campo e salvar de novo também não regrava o velho. Prova: "o outro aparelho troca o
    número..." nos dois.
15. O outro aparelho apaga o número: o campo fica vazio, e salvar de novo não traz o número de volta.
    Prova: "o outro aparelho apaga o número..." nos dois.
16. No computador, ligar uma chave que grava na hora traz o número do banco sem mandá-lo; quem está no meio
    de uma mudança no campo não a perde, e o Salvar grava o que foi digitado. Prova: "ligar uma chave que
    grava na hora também traz o número do banco, sem mandar o número" e "quem está no meio de uma mudança
    no campo não a perde quando uma chave grava".
17. Com o banco sem a coluna, o campo fica travado com o porquê, e Salvar o horário continua gravando, sem
    `whatsapp_loja`. Prova: "o campo fica travado com o porquê, e Salvar o horário continua gravando" nos
    dois.
18. A frase depois do Salvar diz o que foi gravado. Prova: `mensagemDoSalvar.test.js`.
19. A guarda do invariante pega a regressão: com a tela mandando o número em todo Salvar, os testes 13, 14
    e 15 falham nas duas telas (mutação feita e desfeita durante o build; seção 9).
20. Nenhum texto de tela com travessão ou emoji; o celular não importa de `components/desktop` e as telas
    não falam com o Supabase. Prova: `travessaoGuard.test.js`, `emojiGuard.test.js` e `npm run lint`.
21. Lint, suíte completa e build verdes. Prova: seção 9.

## 6. Edge cases
- **Loja sem a linha de `config_delivery`**: o campo abre vazio; o primeiro Salvar cria a linha pelo upsert,
  como o horário.
- **Outro aparelho troca ou apaga o número com a tela aberta**: a tela mostra o número lido ao abrir até a
  próxima gravação dela (o Salvar, ou uma chave no computador); a linha devolvida traz o número de agora e o
  campo passa a mostrá-lo, a não ser que a pessoa esteja mudando o campo. Sem gravação nenhuma, o campo segue
  com o número lido ao abrir (as telas não acompanham o banco ao vivo, como na aba Entrega), e mesmo assim
  o Salvar não o manda, porque a pessoa não o mudou.
- **Dois aparelhos mudando o número ao mesmo tempo**: vale a última gravação, como nos outros campos.
- **Número errado com o horário mexido**: nada grava; corrigido o número, um Salvar grava os dois.
- **Horário mexido e incompleto com o número mudado**: o Salvar fica apagado pelo horário (a prévia diz o
  que falta), como antes da rodada.
- **A pessoa volta ao número que estava**: sem mudança; se o horário também não mudou, o Salvar apaga.
- **+55 colado, número sem o +, mais de 11 dígitos, "+55" sozinho**: as mesmas regras da rodada 250
  (`digitosDoWhatsappDaLoja` e `mostrarWhatsappDaLoja`), agora nas três telas.
- **+55 digitado tecla por tecla** (ajuste 1, seção 10): o campo mostra "+", "+5" e "+55" crus; com o resto
  do número, o 55 sai como no colado. O "+" sozinho, "+5" ou "+55" não é número: ao sair do campo ou no
  Salvar aparece a frase, e nada grava (o campo não grava vazio por mostrar só o "+").
- **Falha de rede no Salvar**: "Não foi possível salvar. Tente novamente."; é uma instrução só, então nada
  gravou; o campo continua com o número digitado e o Salvar aceso, para tentar de novo.
- **Digitar enquanto salva**: o Salvar fica em "Salvando…", o campo continua editável, e o que foi digitado
  depois fica no campo, por gravar (`gravou`).
- **Banco sem a coluna** (antes da 20270308, já aplicada em produção): o campo trava com o porquê, a
  leitura cai para as colunas de antes, e o horário e as chaves gravam normalmente.
- **Número do banco que não passasse na régua**: impossível com o CHECK `config_delivery_whatsapp_loja_valido`.
  Se existisse, o Salvar do horário mostraria a frase do número, porque o campo é conferido em todo Salvar,
  como em toda saída do campo na aba Entrega.

## 7. Ordem segura de publicação
1. Sem migration: a coluna `whatsapp_loja`, o CHECK e a função pública estão em produção desde 2026-12-23
   (20270308). O deploy do app (merge na `main`, a Vercel publica) basta.
2. Conferência em produção, só lendo: abrir Configurações, Delivery, no computador e no celular, e ver o
   número cadastrado na aba Entrega aparecer no campo, com a máscara. Nada a gravar em produção para conferir.
3. App antigo (aba aberta de antes do deploy): não tem o campo nas Configurações e o Salvar dele manda só o
   horário, como sempre; nada muda para ele.
4. **Integração** (menor 2 da revisão do ajuste 1): a rodada nasceu de `c171b242`, e a `main` andou depois
   (rodada 260: migration 20270314, cenário 144, AcessoDelivery do Console e os guards). O diff
   `origin/main..<ponta da rodada>` por isso parece apagar a rodada 260, mas os commits da rodada mexem só
   nos arquivos do território. Integrar juntando a `main` na branch por merge (regra 6 do método paralelo),
   nunca aplicando esse diff como patch nem com squash contra a `main`. Depois do merge, conferir que a
   20270314 e o cenário 144 continuam na árvore.

## 8. Resíduos
- As duas telas de Configurações continuam com a lógica do horário duplicada (já era assim); a do campo
  saiu para o gancho.
- O banco de mentira sem a coluna (`instalarBancoSemAColuna`) está repetido em três arquivos de teste
  (`AbaEntrega.whatsappDaLoja` e os dois novos). Movê-lo para `src/test/` é da integração (fora do território).
- `src/test/configDeliveryFalsa.js` continua sem `whatsapp_loja` no padrão (fora do território).
- As classes da aba Delivery do computador continuam em `ConfiguracoesView.css`; só o campo novo está em
  `DeliveryTab.css`.
- **Outro DDI digitado ou colado com o "+"** (ajuste 1): o campo só espera o 55. "+51 987 654 321" (um
  celular do Peru) perde o "+" e vira "51987654321", que passa na régua como DDD 51. Já era assim com o
  número colado desde a rodada 250 (`digitosDoWhatsappDaLoja` só reconhece o +55); recusar todo DDI que não
  seja o 55 muda a regra pura da rodada 250 e fica para quando houver loja com WhatsApp de fora do Brasil.
- Notas de atualização (da integração), sugestão de item: "O WhatsApp da loja, o número do botão Falar com
  a loja no WhatsApp do cardápio online, agora também pode ser mudado em Configurações, Delivery, no
  computador e no celular."

## 9. Verificação
- Visto falhando antes, pelo motivo certo: `useCampoWhatsappDaLoja.test.jsx` com "Failed to resolve import
  ./useCampoWhatsappDaLoja" (gancho inexistente); os 22 testes de tela com "Unable to find a label with the
  text of: WhatsApp da loja" (campo inexistente nas duas telas); `mensagemDoSalvar.test.js` com
  "mensagemDoSalvarDoDelivery is not a function". Os testes da aba Entrega passaram antes e depois da troca
  para o gancho (guarda de que o comportamento dela não mudou).
- Mutação (critério 19): trocar, em cada tela, `if (numero.mudou) campos.whatsapp_loja = ...` por mandar o
  número em todo Salvar derrubou 3 testes em cada arquivo ("Salvar o horário sem mexer no campo não manda o
  número", "o outro aparelho troca o número..." e "o outro aparelho apaga o número..."); desfeita em seguida.
- `npm run lint`: limpo.
- `npm test`: 685 arquivos, 11.096 testes, todos verdes.
- `npm run build`: limpo.
- Cenários de banco: sem migration nesta rodada, não rodados.
- 44 testes novos: 18 do gancho, 4 da frase do Salvar, 12 do computador e 10 do celular.

## 10. Ajuste 1 da revisão

A revisão independente pediu um ponto obrigatório e dois menores. Os três conferem no código.

**Obrigatório: o "+" digitado sumia, e o "+55" digitado virava DDD 55.** O spec escolheu `inputMode="tel"`
no celular pelo "+" do teclado, mas o campo é controlado e mostra só a máscara dos dígitos: o "+" saía na
mesma tecla (`digitar("+")` devolvia ""), e quando os 55 chegavam não havia "+" para
`digitosDoWhatsappDaLoja` reconhecer o DDI. Reproduzido antes da correção, tecla por tecla:
"+55 91 98765-4321" deixava "5591987654321" no campo e o Salvar recusava com "Confira o número: DDD e o
número completo", uma frase enganosa para um número completo; "+55 98765-4321" (sem o DDD) mostrava
"(55) 98765-4321" e gravava "55987654321", o caso que a revisão da rodada 250 fechou para o número colado.
No computador acontecia o mesmo com o "+" do teclado físico, na aba Entrega desde a rodada 250.

Correção (a opção recomendada pela revisão, que mantém o teclado com o "+" que o pedido escolheu):
- **O gancho guarda o "+" digitado no começo** (`ddiPendente`) enquanto o que vem depois ainda pode ser o 55
  (nada, "5" ou "55"); o campo mostra "+", "+5" e "+55" crus. Com o resto do número, a regra de
  `digitosDoWhatsappDaLoja` tira o 55, igual ao colado. A leitura (`lerDoCampo`) fica no gancho: é estado de
  digitação, e a regra pura da rodada 250 não mudou.
- **O "+" à espera não é um número:** conta como mudança (o Salvar acende), e `conferir` recusa com a frase
  de sempre. Sem isso, "+" sozinho daria vazio e gravaria nulo, apagando o número de todos os clientes com o
  campo mostrando "+".
- **`acompanhar` e `gravou` respeitam o "+" à espera**: é uma mudança da pessoa em curso, e a linha
  devolvida por outra gravação não a tira.
- **Mudança de comportamento da aba Entrega**, registrada aqui e no DELIVERY.md: digitar o número com o +55
  agora grava o DDD e o número ao sair do campo, e o "+55" digitado sem o DDD é recusado com a frase. Antes
  o primeiro era recusado e o segundo gravava DDD 55. O "+" sozinho ao sair do campo também mostra a frase,
  em vez de apagar o número.
- O "+" só espera o 55. Outro DDI perde o "+" como antes (resíduo na seção 8).

**Menor 1: a frase do Salvar com horário e número apagado juntos.** Era só "Configurações salvas.", sem
dizer que o botão saiu do cardápio de todos os clientes. Agora é "Configurações salvas. O WhatsApp da loja
foi apagado e o botão saiu do cardápio online." (`mensagemDoSalvarDoDelivery`, com teste).

**Menor 2: o diff contra a `main` de agora parece apagar a rodada 260.** Não é defeito do código, é a forma
de integrar: registrado na seção 7, item 4 (merge da `main` na branch, nunca o diff como patch).

### Critérios novos
22. O "+" digitado no começo fica no campo enquanto o resto ainda pode ser o 55 ("+", "+5", "+55"), e conta
    como mudança. Prova: `useCampoWhatsappDaLoja.test.jsx`, "o + digitado no começo fica no campo...".
23. Digitado tecla por tecla, "+55 91 98765-4321" fica "91987654321" com a máscara, e "+55 98765-4321" fica
    "987654321" e é recusado; o "+", "+5" e "+55" sozinhos são recusados com a frase e não apagam o número;
    apagar o "+" deixa o campo vazio; outro DDI não espera; o "+" no meio do número não fica; a linha
    devolvida por outra gravação e a gravação do vazio não tiram o "+" à espera. Prova: o bloco "o +
    digitado, como o WhatsApp mostra o número" do teste do gancho (8 testes).
24. Nas três telas, `user.type` com "+55 91 98765-4321" grava "91987654321", e com "+55 98765-4321" não
    mostra "(55) 98765-4321", mostra a frase e não grava nada. Prova: "digitar o número com o +55..." e
    "digitar o +55 sem o DDD não vira um número de DDD 55..." em `SecaoDelivery.whatsappDaLoja.test.jsx`,
    `DeliveryTab.whatsappDaLoja.test.jsx` e `AbaEntrega.whatsappDaLoja.test.jsx`.
25. Horário e número apagado no mesmo Salvar: "Configurações salvas. O WhatsApp da loja foi apagado e o botão
    saiu do cardápio online.". Prova: `mensagemDoSalvar.test.js`, "os dois de uma vez, com o número apagado".

### Verificação do ajuste
- Visto falhando antes, pelo motivo certo: os 15 testes novos falharam com o código da rodada. No gancho,
  "expected '' to be '+'", "expected '5591987654321' to be '91987654321'" e "expected '55987654321' to be
  '987654321'"; nas telas, o campo com "5591987654321" e com "(55) 98765-4321"; na frase, "expected
  'Configurações salvas.'".
- Os 16 testes de antes da aba Entrega e todos os testes de antes das duas telas de Configurações passam sem
  mudança.
- 15 testes novos: 8 do gancho, 1 da frase do Salvar, 2 do celular, 2 do computador e 2 da aba Entrega.
- `npm run lint`: limpo. `npm test`: 685 arquivos, 11.111 testes, todos verdes. `npm run build`: limpo.
- Cenários de banco: sem migration no ajuste, não rodados.
