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
  digitado como o WhatsApp mostra sai sozinho (o digitado desde o ajuste 1, seção 10), o "+" com o código de
  outro país fica à vista em vez de virar DDD (ajuste da revisão, seção 11), e a frase de erro aparece ao
  sair do campo, antes de tocar em Salvar.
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
    o número do banco que o campo mostrou por último), o `erro` e `semWhatsappDaLoja`. Desde os ajustes guarda
    também o `ddi`, o "+" escrito que o campo mostra (seções 10 e 11). Devolve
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
    são o mesmo código de antes, agora no gancho; os 16 testes dela passam sem mudança. As exceções são o
    "+" digitado, corrigido no ajuste 1 nas três telas (seção 10), e o "+" com o código de outro país,
    recusado no ajuste da revisão nas três telas (seção 11).

## 4. Arquivos afetados
- `src/features/delivery/hooks/useCampoWhatsappDaLoja.js` e `.test.jsx` (novos)
- `src/features/delivery/desktop/AbaEntrega.jsx` (usa o gancho; os testes de antes intocados) e
  `AbaEntrega.whatsappDaLoja.test.jsx` (os testes do "+", nos ajustes)
- `src/features/delivery/regras/admin.js` (`mensagemDoSalvarDoDelivery`; `whatsappDeOutroPais` e
  `ERRO_WHATSAPP_DE_OUTRO_PAIS` no ajuste da revisão), `src/features/delivery/regras/mensagemDoSalvar.test.js`
  (novo) e `src/features/delivery/regras/whatsapp.test.js` (o "+" de outro país)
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
   `AbaEntrega.faixasEntreAparelhos.test.jsx`, sem mudança nenhuma nesses testes, verdes antes e depois. As
   exceções são o "+" digitado (critério 24), com dois testes novos no ajuste 1, e o "+" de outro país
   (critério 29), com um teste novo no ajuste da revisão.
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
- **"+" com o código de outro país, digitado ou colado** (ajuste da revisão, seção 11): "+51 987 654 321" (um
  celular do Peru) fica "+51987654321" no campo, sem a máscara, e ao sair do campo ou no Salvar aparece "Use
  um número do Brasil: o DDD e o número, como (11) 91234-5678."; nada grava. Digitado, o "+5" ainda espera o
  55 e o "+51" já é de outro país. O "+" posto na frente de um número do Brasil já no campo ("+(11)
  98765-4321") também é recusado, até a pessoa tirar o "+". Tirar o "+" é decisão da pessoa: os dígitos
  voltam a valer como DDD e número, com a máscara à vista antes de gravar.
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
- **Loja com WhatsApp de fora do Brasil**: o botão não aceita. A régua do campo e o CHECK do banco
  (`config_delivery_whatsapp_loja_valido`) só aceitam número do Brasil desde a rodada 250; aceitar outro país
  é mudança de régua e de banco, fora desta rodada. (Este item dizia, até o ajuste da revisão, que o "+" de
  outro país perdia o "+" e virava DDD, e adiava a recusa "para quando houver loja com WhatsApp de fora do
  Brasil". A justificativa estava invertida: como a régua só aceita número do Brasil, recusar não tira nada
  legítimo, e não recusar gravava um número de DDD que abre a conversa com um desconhecido. Corrigido na
  seção 11.)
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
- **O gancho guarda o "+" digitado no começo** (`ddiPendente`, que no ajuste da revisão virou
  `ddi: "esperando"`, seção 11) enquanto o que vem depois ainda pode ser o 55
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
- O "+" só espera o 55. Outro DDI perdia o "+" como antes; ficou como resíduo e foi recusado no ajuste da
  revisão (seção 11).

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
    apagar o "+" deixa o campo vazio; o "+" no meio do número não fica; a linha devolvida por outra gravação
    e a gravação do vazio não tiram o "+" à espera. Prova: o bloco "o + digitado, como o WhatsApp mostra o
    número" do teste do gancho (8 testes). Este critério dizia também "outro DDI não espera", com "+51"
    virando "51": isso guardava o defeito corrigido no ajuste da revisão, e saiu do teste (seção 11).
24. Nas três telas, `user.type` com "+55 91 98765-4321" grava "91987654321", e com "+55 98765-4321" não
    mostra "(55) 98765-4321", mostra a frase e não grava nada. Prova: "digitar o número com o +55..." e
    "digitar o +55 sem o DDD não vira um número de DDD 55..." em `SecaoDelivery.whatsappDaLoja.test.jsx`,
    `DeliveryTab.whatsappDaLoja.test.jsx` e `AbaEntrega.whatsappDaLoja.test.jsx`.
25. Horário e número apagado no mesmo Salvar: "Configurações salvas. O WhatsApp da loja foi apagado e o botão
    saiu do cardápio online.". Prova: `mensagemDoSalvar.test.js`, "os dois de uma vez, com o número apagado".

### Verificação do ajuste
- Visto falhando antes, pelo motivo certo: 13 dos 15 testes novos falharam com o código da rodada (o gancho
  e o `admin.js` de `eef88743`). No gancho, "expected '' to be '+'", "expected '5591987654321' to be
  '91987654321'" e "expected '55987654321' to be '987654321'"; nas telas, o campo com "5591987654321" e com
  "(55) 98765-4321"; na frase, "expected 'Configurações salvas.'". Os outros dois são guardas e já passavam,
  porque guardam comportamento que já valia: "apagar o + deixa o campo vazio, e outro DDI não fica
  esperando" e "o + no meio do número não fica". (Esta linha dizia que os 15 falharam; corrigida no ajuste
  da revisão, seção 11, reconferindo com aquele código.)
- Os 16 testes de antes da aba Entrega e todos os testes de antes das duas telas de Configurações passam sem
  mudança.
- 15 testes novos: 8 do gancho, 1 da frase do Salvar, 2 do celular, 2 do computador e 2 da aba Entrega.
- `npm run lint`: limpo. `npm test`: 685 arquivos, 11.111 testes, todos verdes. `npm run build`: limpo.
- Cenários de banco: sem migration no ajuste, não rodados.

## 11. Ajuste da revisão

A revisão independente do ajuste 1 pediu dois pontos menores. Os dois conferem no código.

**Menor 1: o "+" com o código de outro país gravava um número de DDD, sem frase.** O gancho só guardava o
"+" enquanto o que vinha depois ainda podia ser o 55; com outro código, `digitosDoWhatsappDaLoja` não tirava
nada e o "+" sumia. Reproduzido antes da correção, colado e tecla por tecla: "+51 987 654 321" (um celular
do Peru) mostrava "(51) 98765-4321" e gravava "51987654321", e "+56 9 1234 5678" (Chile) gravava
"56912345678". O DDD 51 existe (Porto Alegre): o botão de todos os clientes abriria a conversa com um
desconhecido, a mesma classe do "+55" sem o DDD que a rodada 250 fechou. Vem da rodada 250 (o colado), e o
resíduo da seção 8 adiava a recusa com a justificativa invertida (corrigido lá).

Correção:
- **Regra pura nova, `whatsappDeOutroPais(texto)`** em `regras/admin.js`: o "+" escrito na frente e o que
  segue já não pode ser o 55 ("+51...", "+56...", "+1...", "+351..."). O "+" sozinho, "+5" e "+55" ainda
  podem virar o +55; o "+55" com o resto é do Brasil; sem o "+" na frente, nada muda.
  `digitosDoWhatsappDaLoja` não mudou: os dígitos do número de fora ficam como vieram, e quem recusa é a
  pergunta nova.
- **O gancho guarda o "+" de outro país** como guardava o "+" à espera do 55: o estado `ddiPendente` virou
  um campo só, `ddi`, com `"esperando"` ou `"de outro país"`. Nos dois o campo mostra o "+" e os dígitos crus
  ("+51987654321", sem a máscara, que faria o número parecer do Brasil), conta como mudança, `acompanhar` e
  `gravou` não o tiram, e `conferir` recusa: à espera do 55, com a frase de sempre; de outro país, com a
  frase nova. Nada grava, nas três telas, digitado ou colado.
- **A frase: "Use um número do Brasil, sem o + ou com o +55: o DDD e o número, como (11) 91234-5678."**
  (`ERRO_WHATSAPP_DE_OUTRO_PAIS`). Escolhida em vez da frase de sempre ("Confira o número: DDD e o número
  completo..."), que diante de um número inteiro faria a pessoa procurar um dígito faltando. A nova diz o
  que está errado (não é do Brasil) e o que fazer, com o mesmo exemplo da frase de sempre, que é o formato
  do campo. Sem "DDI" nem "código do país", que é jargão.
- **O "+55" continua como estava**: tira o 55, digitado ou colado, nas três telas. Os testes do +55 da rodada
  250 e do ajuste 1 passam sem mudança.
- **Tirar o "+" é decisão da pessoa**: a recusa vem do "+" que está no campo, não de uma marca que fica.
  Sem ele, os dígitos voltam a valer como DDD e número, com a máscara à vista antes de gravar.
- Como a régua (e o CHECK do banco) só aceita número do Brasil, a recusa não tira nada que pudesse ser
  gravado. O "+" posto na frente de um número do Brasil já no campo também é recusado até a pessoa tirá-lo
  (seção 6).
- O teste do gancho "apagar o + deixa o campo vazio, e outro DDI não fica esperando" afirmava que "+51"
  virava "51", o defeito: a segunda metade saiu e o teste ficou "apagar o + deixa o campo vazio" (critério
  23 corrigido).

**Menor 2: a seção 10 dizia que os 15 testes novos do ajuste 1 falharam com o código da rodada.** Reconferido
com o gancho e o `admin.js` de `eef88743`: falham 13 dos 15, e os outros dois ("apagar o + deixa o campo
vazio, e outro DDI não fica esperando" e "o + no meio do número não fica") são guardas, que guardam
comportamento que já valia. A frase da seção 10 foi corrigida.

### Critérios novos
26. `whatsappDeOutroPais` reconhece o "+" com o código de outro país ("+51 987 654 321", "+56 9 1234 5678",
    "+1 (415) 555-0100", "+351 912 345 678", "+51", "+1") e não confunde com o Brasil nem com o "+" que
    ainda pode virar o 55 ("+55 91 98765-4321", "+55 9 8765-4321", "+55", "+5", "+", o número sem o "+",
    o "+" depois de outro número, vazio e nulo); `digitosDoWhatsappDaLoja` não muda; a frase é a da seção
    acima. Prova: `whatsapp.test.js`, bloco "o + com o código de outro país, no campo WhatsApp da loja" (3
    testes).
27. No gancho, o "+" de outro país, colado ("+51 987 654 321" e "+56 9 1234 5678") ou digitado tecla por
    tecla ("+5" ainda espera, "+51" já não), fica à vista com os dígitos crus, conta como mudança, e
    `conferir` devolve `{ ok: false }` com a frase nova, que some quando a pessoa mexe no número; a linha
    devolvida por outra gravação e a gravação do vazio não o tiram do campo. Prova:
    `useCampoWhatsappDaLoja.test.jsx`, bloco "o + com o código de outro país", os quatro primeiros testes.
28. Guarda: tirar o "+" volta à régua de sempre, com os dígitos como DDD e número e a máscara à vista.
    Prova: "tirar o + é decisão da pessoa: sem ele, os dígitos valem como DDD e número, à vista com a
    máscara".
29. Nas três telas, "+51 987 654 321" mostra "+51987654321", a frase aparece e nada grava; nas Configurações
    aparece também "Nada foi salvo: confira o número do WhatsApp da loja.", e na aba Entrega não aparece
    "Configurações salvas.". Digitado no celular e na aba Entrega, colado no computador. Prova: "digitar um
    celular de fora do Brasil com o + não vira um número de DDD..." em
    `SecaoDelivery.whatsappDaLoja.test.jsx` e `AbaEntrega.whatsappDaLoja.test.jsx`, e "colar um celular de
    fora do Brasil com o + não vira um número de DDD..." em `DeliveryTab.whatsappDaLoja.test.jsx`.
30. O "+55" continua tirando o 55, digitado ou colado, nas três telas. Prova: os testes dos critérios 10,
    22, 23 e 24 e os de `whatsapp.test.js` da rodada 250, sem mudança, verdes.

### Verificação do ajuste da revisão
- Visto falhando antes, pelo motivo certo: 10 dos 11 testes novos falharam com o código do ajuste 1
  (`acaa5d66`). Na regra, "whatsappDeOutroPais is not a function" (dois) e a frase nova inexistente
  ("expected undefined"); no gancho, "expected '(51) 98765-4321' to be '+51987654321'", "expected '51' to
  be '+51'" e a frase nova ausente; nas três telas, o campo com "(51) 98765-4321" em vez de "+51987654321".
  O décimo primeiro, "tirar o + é decisão da pessoa...", é guarda e já passava: ele cobra que a correção
  não recuse o número depois de a pessoa tirar o "+".
- 11 testes novos: 3 da regra, 5 do gancho, 1 do celular, 1 do computador e 1 da aba Entrega. Um teste do
  gancho mudou (perdeu a metade que guardava o defeito). Os demais testes de antes passam sem mudança.
- `npm run lint`: limpo. `npm test`: 685 arquivos, 11.122 testes, todos verdes. `npm run build`: limpo.
- Cenários de banco: sem banco (nenhuma migration, nenhum cenário).

## 12. Na integração

Dois menores opcionais da revisão do ajuste, feitos por quem integrou, com teste visto falhando antes:

- O "+" largo (U+FF0B e U+FE62), que alguns teclados e o WhatsApp colam, passa a valer como o "+" comum
  (`comMaisComum` em src/features/delivery/regras/admin.js, usada por `digitosDoWhatsappDaLoja`,
  `whatsappDeOutroPais` e pelo gancho). Sem isso, "＋51 987 654 321" escapava da pergunta do outro país e
  virava DDD 51.
- A frase do número de fora passa a falar do "+", porque ela aparece também quando o número é do Brasil e o
  problema é só o "+" posto na frente: "Use um número do Brasil, sem o + ou com o +55: o DDD e o número, como
  (11) 91234-5678.".
