# Rodada 217: o Jarvas com perguntas prontas no painel, sem IA e sem custo, e a busca antes de perguntar ao Jarvas

## 1. Escopo
Frente do PAINEL do Jarvas econômico (decisão 053, `specs/jarvas-economico.md`). A aba "Perguntar ao Jarvas"
deixa de ser só uma caixa de texto que gasta uma pergunta paga a cada envio:

- **Menu de perguntas prontas no topo da conversa**, por assunto (Vendas, Caixa, Estoque, Contas, Como usar),
  com os botões de período do Painel (Hoje, Ontem, Esta semana, Este mês) quando o assunto usa período.
  Tocou, a resposta aparece na hora, em uma ou duas frases do dia a dia, com o botão da tela de onde o número
  saiu ("Ver no Painel", "Ver em Relatório", "Ver na Frente de Caixa", "Ver no Estoque", "Ver no Financeiro").
  Não chama a IA, não gasta e não tem limite.
- **As respostas saem do retrato do negócio** (`jarvas_retrato_do_negocio`, rodada 221, já em produção): uma
  leitura por abertura do menu ou por troca de período, no fuso do estabelecimento e sem venda cancelada. As
  contas do Painel (`variacao`, `serieDoMes`, `resumoDoMes`, `resumoComandasAbertas`) e o nome das formas de
  pagamento (`rotuloMetodo` com `rotulos_de_pagamento`) são reaproveitados; nenhuma conta do banco é refeita.
  Comandas abertas e avisos usam o que o app já carregou, sem leitura nova.
- **O texto digitado procura antes de perguntar ao Jarvas.** Um reconhecedor sem IA (trazido do protótipo,
  com as correções a até g) decide entre: "Você quis dizer" com até 3 perguntas prontas e, por último,
  "Nenhuma destas, perguntar ao Jarvas"; recusa local de outro assunto, sem gastar, com o link "Era sobre o
  seu negócio? Perguntar ao Jarvas"; frase fixa para cumprimento e agradecimento; e a oferta da IA com
  confirmação. Continuação curta ("e ontem?", "e o mês?") reaplica a última pergunta respondida.
- **A resposta direta ao texto digitado** ("Entendi: <pergunta com as datas>" e "Não era isso?") está pronta
  e **desligada** pela constante `RESPOSTA_DIRETA_LIGADA` (false, com teste). Desligada, o reconhecimento
  seguro vira a primeira opção do "Você quis dizer". Liga depois do teste com 30 a 50 frases do dono, de um
  gerente e de um caixa (pendência T, item 5).
- **Pergunta paga só depois de confirmar**: "Perguntar ao Jarvas? Restam 27 perguntas livres hoje." (ou, sem
  o número, "Perguntar ao Jarvas? Usa uma das perguntas livres de hoje."), com "Sim, perguntar" e "Agora não".
  Quando as livres do dia acabam, só o botão de perguntar trava, com "As 30 perguntas livres de hoje
  acabaram. As perguntas prontas continuam liberadas, e amanhã libera de novo."; o menu e a busca continuam.
  No plano sem pergunta livre nenhuma (limite 0), a trava diz "O plano do estabelecimento não inclui perguntas
  ao Jarvas. As perguntas prontas continuam liberadas.", sem prometer o dia seguinte (ajuste 2).
  Falha que passa sozinha tem "Tentar de novo"; o erro fica fora do histórico; o histórico mandado à IA leva
  só as falas que foram e voltaram da IA (4 falas, a resposta cortada em 800 caracteres), nunca as respostas
  do menu.
- **O Jarvas só para quem pode**: o sino e o painel aparecem para admin ou gerente com a permissão Jarvas
  efetiva (cargo do estabelecimento mais a exceção do funcionário), no estabelecimento cujo plano tem o módulo
  jarvas. Quem não tem não vê o Jarvas, em vez de vê-lo bloqueado. O plano que vale é o do estabelecimento
  da pessoa logada, já carregado (ajustes 1 e 2). Cada pergunta pronta só aparece para quem pode abrir a tela
  dela, e some também quando o retrato diz que o banco não deixou ler.
- **A conversa é da pessoa**: trocar a pessoa logada (ou sair) fecha o painel e limpa a conversa, e a
  resposta que chegar depois é jogada fora. O computador do restaurante é compartilhado.
- **Texto de ajuda novo**: "Os números vêm dos seus dados reais. As perguntas prontas são de graça e não têm
  limite. A pergunta que você escreve e vai ao Jarvas usa uma das perguntas livres do dia." ("de graça" desde o
  ajuste 1; "livres" ficou só para a cota do dia.)
- **O guia das telas** saiu de `conversaJarvas.ts` para `supabase/functions/_shared/guiaDoSistema.js`
  (JavaScript puro, no padrão do `pacoteKora.js`), com o mesmo texto: a tela responde "Como usar" com a
  mesma linha que vai à IA, e o pedido à IA continua byte a byte igual. A frase de IA fora do ar ganhou "As
  perguntas prontas continuam funcionando."
- **O cadastro do cardápio pelo PDF (rodada 218) ligado no painel**: botão "Cadastrar o cardápio pelo PDF"
  para quem passa no mesmo portão da 218 (gerência com Jarvas e Cadastro de produtos, plano com Jarvas e
  cardápio).
- **Contagem de uso** (contrato com a 222, sem esperar e ignorando erro): pergunta pronta tocada conta canal
  `menu` com o id; "Você quis dizer" mostrado conta canal `sugestao` com o id da primeira opção; recusa local
  conta canal `recusa` sem id. Nunca o texto da pessoa.

### Por que a tela é intuitiva
- A próxima ação é sempre um botão visível com a pergunta escrita como o dono fala; o caminho feliz é um
  toque, sem digitar nada.
- Os períodos e os destinos são os do Painel: quem já usa o Painel não aprende nada novo.
- Quem prefere escrever escreve, e a tela mostra o que entendeu ("Você quis dizer") antes de qualquer gasto.
- O que gasta uma pergunta livre é perguntado antes ("Restam 27 perguntas livres hoje"), nunca avisado
  depois; "Agora não" desiste sem custo.
- Estados sempre visíveis: buscando os números (as perguntas que dependem deles esperam, em vez de responder
  errado), não consegui ler (com "Tentar de novo"), vazio humano ("Ainda não teve venda hoje."), sem
  permissão ("Essa informação é da tela Relatórios, que o seu usuário não abre. O administrador libera em
  Configurações, Usuários."), trava do limite em palavras, acima do campo, sem esconder o menu.
- Prevenção antes do erro: a pergunta da tela que a pessoa não abre nem aparece; o "Tentar de novo" só
  aparece quando adianta (não aparece com a IA fora do ar, no limite nem sem acesso).
- Alvos de toque de pelo menos 36px, rótulos sem jargão, nada de travessão nem emoji (os guardas cobram).

## 2. Fora de escopo
- **Banco e função de borda**: nenhuma migration, nenhum cenário de banco. `jarvas_perguntas_restantes` e
  `jarvas_contar_uso_do_painel` são da rodada 222 (em paralelo); até ela entrar, a tela funciona sem o número
  e sem a contagem. `supabase/functions/jarvas-assistente/index.ts`, `guardaEntrada.ts` e `limiteJarvas.ts`
  não mudaram: a tela usa a resposta de hoje (`resposta` e `restantes`, da 221).
- **A resposta direta ao texto digitado ligada** (decisão do dono): fica desligada até o teste das frases.
- **As perguntas que precisam de leitura ou regra nova** e as da classe B: rodada 225 (lista na seção 9).
- **O celular**: o gancho `useConversaDoJarvas` não lê contexto e serve ao celular; a tela do celular é da
  rodada 224.
- **A medição de tempo da `relatorio_vendas` com volume sintético** (seção "Política de limites" do desenho):
  pede cenário de banco, que nesta sessão é território da 222. Fica como resíduo.
- **`src/constants/roles.js`** (só leitura nesta rodada): a descrição da permissão Jarvas ainda fala só do
  cardápio; a 218 combinou que ela volta a falar da conversa quando a 217 ligar (seção 9).
- Delivery, motor de avisos (`jarvasEngine.js`, `jarvas.js`), notas de atualização, backlog, `JARVAS.md`.

## 3. Origem e decisões que este item honra
- **Decisões do dono (2026-12-20, decisão 053)**: perguntas prontas, busca, guia das telas e avisos
  ilimitados e de graça; a IA só para a pergunta que foge do roteiro, e só depois de a pessoa confirmar; o
  sino e o painel só para quem tem a permissão Jarvas (admin e gerente por padrão) e só no plano com o módulo
  jarvas; contagem por estabelecimento e por dia sem o texto da pergunta; a resposta direta ao texto digitado
  não liga nesta rodada.
- **CLAUDE.md**: intuitividade, sem travessão nem emoji, multi-estabelecimento (nada de marca no catálogo; o
  produto vem do cadastro do estabelecimento), organização por domínio (tela não fala com o Supabase; regras
  puras com teste; gancho para o computador e o celular), TDD.
- **Decisões tomadas aqui**:
  - **O portão do painel é próprio** (`acessoAoJarvas.podeVerOJarvas`): gerência, permissão Jarvas `true` e
    módulo jarvas, as três primeiras conferências de `acessoAoCardapio.js` (só leitura). A regra da 218 pede
    também Cadastro de produtos e o módulo do cardápio, e continua sendo o portão do botão da importação
    (`podeCadastrarCardapio` a chama). Caixa com a chave ligada não vê: a descrição da permissão diz que ela
    vale para gerente e administrador, e a função de borda só atende a gerência.
  - **O portão fica no próprio `JarvasPanel`** (testável no componente); `DesktopLayout.jsx` não mudou.
  - **Pergunta com período só responde os períodos do retrato** (hoje, ontem, esta semana, este mês, últimos
    30 dias). "Semana passada", "novembro", "sábado", "2025" e parte do dia ("ontem de manhã") não viram
    "Quanto vendi hoje?": a pergunta sai das opções e o texto vai à oferta da IA.
  - **Cumprimento e agradecimento respondem no aparelho com frase fixa** mesmo com a resposta direta
    desligada: não têm número, não podem estar "errados" do jeito que a pendência T quer medir, e antes
    gastavam uma pergunta paga (o desenho já pedia a frase fixa no aparelho).
  - **"Nenhuma destas" e "Era sobre o seu negócio?" levam à confirmação**, e não direto à IA: um só jeito de
    gastar, sempre confirmado.
  - **A recusa local usa a mesma frase da IA** (`FRASE_FORA_DO_ASSUNTO`), escrita no app e conferida por
    teste; o app não importa `conversaJarvas.ts`, para as instruções da IA não irem no pacote do navegador.
  - **"O que vence esta semana" virou "O que vence nos próximos 7 dias?"**: o retrato conta de hoje até daqui
    a 6 dias, não a semana do calendário.
  - **Entraram do que o app já carrega**: comandas abertas (`useComandas().pending`) e avisos do Jarvas (a
    lista que o painel já busca; só pela busca, porque a aba Avisos já mostra).
  - **Estoque ganhou "O que está zerado?"** e o Caixa, "Quantas comandas estão abertas?", para cada assunto ter
    mais de uma pergunta com o que já existe.
  - **Correção (b) com uma lista curta de palavras comuns** (`PALAVRAS_COMUNS`): "vencido", "banco", "entre",
    "emito" e outras deixam de ser "corrigidas" para palavras do vocabulário.

## 4. Arquivos afetados
Novos:
- `supabase/functions/_shared/guiaDoSistema.js`: título, abertura e os 17 itens do guia com id, e o
  `GUIA_DO_SISTEMA` montado (mesmo texto da 216).
- `src/features/jarvas/regras/`: `catalogoPerguntas.js` (o catálogo único), `vocabularioDaPergunta.js`,
  `textoDaPergunta.js`, `periodoDaPergunta.js`, `periodosDoMenu.js`, `reconhecerPergunta.js`,
  `saidaDaPergunta.js` (com `RESPOSTA_DIRETA_LIGADA`), `respostasProntas.js`, `conversaDoPainel.js`,
  `acessoAoJarvas.js`, `plural.js`, e os testes de cada um, mais `reconhecerPergunta.regressao.test.js` e
  `guiaDoSistema.test.js`.
- `src/features/jarvas/dados/painelDoJarvas.js` e o teste: retrato, perguntas restantes e contagem.
- `src/features/jarvas/hooks/useConversaDoJarvas.js`: o estado do menu, da busca e da pergunta paga.
- `src/features/jarvas/desktop/`: `ConversaDoJarvas.jsx`, `MenuDePerguntas.jsx`, `FalaDoJarvas.jsx`, cada um
  com o `.css`.

Mudados:
- `src/components/shared/JarvasPanel.jsx`, `.css` e `.test.jsx`: portão, aba de conversa nova, botão da
  importação, limpeza ao trocar de pessoa; os testes da 216 foram atualizados (texto de ajuda, a pergunta
  paga atrás da confirmação, a frase nova de fora do ar).
- `src/features/jarvas/dados/jarvasAssistente.js` e o teste: devolve `restantes` e o `status` do erro.
- `supabase/functions/_shared/conversaJarvas.ts`: importa o guia e muda `ERRO_IA_FORA_DO_AR`.
- `src/features/jarvas/regras/conversaJarvas.test.js`: só a frase nova de fora do ar.

## 5. Critérios de aceite
1. O catálogo é um só, como dado: id estável em snake_case de até 60 letras, assunto, tela (permissão do
   `mesclarPermissoes`), módulo, rótulo, sinônimos, fonte e destino; o menu tem as perguntas do retrato
   (vendas, caixa, estoque, contas), as 8 de Como usar e "O que você sabe fazer?"; o cumprimento só pelo
   texto; os outros 5 itens do guia só pela busca. Prova: `catalogoPerguntas.test.js` ("cada id é estável",
   "o menu tem as perguntas do retrato...", "os outros itens do guia...", "toda pergunta de Como usar aponta
   para um item que existe no guia").
2. As respostas saem do retrato e das contas do Painel, em uma ou duas frases, com a comparação do Painel,
   os nomes das formas de pagamento do estabelecimento (somando as de mesmo nome), plural certo e reais no
   formato do app. Prova: `respostasProntas.test.js`, blocos "vendas", "caixa, estoque e contas".
3. Estado vazio humano em cada pergunta, nunca zero seco; bloco `{"sem_permissao": true}` nunca vira zero.
   Prova: `respostasProntas.test.js` ("estado vazio é uma frase", "bloco sem permissão nunca vira zero", "nenhuma
   resposta tem travessão, emoji, NaN, undefined ou item(ns)" nos retratos cheio, vazio e sem permissão);
   `JarvasPanel.test.jsx` ("os botões de período são os do Painel...": "Ontem (19/12) não teve venda.").
4. A pergunta da tela que a pessoa não abre nem aparece no menu, nem no reconhecedor, nem é respondida.
   Prova: `acessoAoJarvas.test.js` ("sem a permissão de Relatórios...", "sem o módulo no plano...", "o retrato
   diz o que o banco deixou ler..."); `reconhecerPergunta.test.js` ("sem as perguntas de vendas...");
   `JarvasPanel.test.jsx` ("sem a permissão de Relatórios, as perguntas de vendas nem aparecem").
5. Menu por assunto com os botões de período do Painel; o período e o dia vêm do retrato, nunca do relógio
   do aparelho; uma leitura do retrato por abertura e por troca de período. Prova: `JarvasPanel.test.jsx`
   ("assuntos no topo e a resposta na hora...", com 1 leitura; "os botões de período...", com 2 leituras);
   `periodoDaPergunta.test.js` ("a virada do ano vem do dia do estabelecimento", "sem o dia do estabelecimento,
   reconhece o período e não inventa data").
6. Reconhecedor com as correções: (a) palavras que mudam o sentido levam a "Você quis dizer"; (b) palavra
   corrigida por digitação nunca dá resposta direta, e palavra que já existe em português não é corrigida; (c)
   recusa local só com todas as palavras conhecidas, sem política, história, conto, santos, presidente e
   governo na lista de outro assunto; (d) continuação curta; (e) lê do catálogo único. Prova:
   `reconhecerPergunta.test.js` (um bloco por correção); `catalogoPerguntas.test.js` (vocabulário).
7. (f) Regressão: as 272 frases do protótipo e as 84 da crítica não dão nenhuma resposta direta errada nem
   recusa errada, e as respostas diretas erradas da crítica dão "Você quis dizer" ou a oferta da IA; a prova
   continua com pelo menos 65 reconhecimentos seguros certos (72 na construção). Prova:
   `reconhecerPergunta.regressao.test.js`.
8. As saídas na tela: "Você quis dizer" com até 3 e "Nenhuma destas, perguntar ao Jarvas" por último;
   recusa local sem gastar com o link de volta; oferta da IA com confirmação. Prova: `JarvasPanel.test.jsx`
   ("Você quis dizer...", "outro assunto é recusado no aparelho...", "mostra quantas perguntas livres
   restam...").
9. A resposta direta nasce desligada e, desligada, o reconhecimento seguro é a primeira opção do "Você quis
   dizer"; ligada, mostra "Entendi" com as outras opções guardadas. Prova: `saidaDaPergunta.test.js`.
10. Pergunta paga só depois de confirmar, com o número quando o banco dá e sem ele quando não dá; "Agora não"
    não gasta; o número que a função devolve vale para a próxima confirmação. Prova: `JarvasPanel.test.jsx`
    (bloco "a pergunta paga só depois de confirmar"); `conversaDoPainel.test.js` ("confirmação antes de
    gastar"); `jarvasAssistente.test.js` ("devolve quantas perguntas livres restam...").
11. Quando as livres acabam (pelo banco ou pela função, 429), só o botão de perguntar trava, com a frase do
    spec; o menu continua. Prova: `JarvasPanel.test.jsx` ("acabaram as livres do dia...", "a função recusou
    pelo limite (429)..."); `conversaDoPainel.test.js` ("trava do limite").
12. "Tentar de novo" na falha que passa sozinha, que manda a mesma pergunta; nada disso com a IA fora do ar
    por configuração; o erro fica fora do histórico; o histórico leva só as falas da IA, sem as respostas do
    menu. Prova: `JarvasPanel.test.jsx` (bloco "a IA fora do ar e a falha que passa sozinha");
    `conversaDoPainel.test.js` ("histórico curto mandado à IA", "Tentar de novo só quando adianta").
13. A conversa fica limpa quando a pessoa logada muda ou sai. Prova: `JarvasPanel.test.jsx` (bloco
    "computador compartilhado"; a mutação que tira a limpeza reprova o teste).
14. O texto de ajuda novo. Prova: `conversaDoPainel.test.js` ("o texto de ajuda diz..."); `JarvasPanel.test.jsx`
    ("diz do que o Jarvas fala e que as perguntas prontas são de graça...", que também confere que o texto
    antigo saiu).
15. O guia das telas mora em `guiaDoSistema.js`, `conversaJarvas.ts` só importa, e o pedido à IA é byte a
    byte o de antes. Prova: `guiaDoSistema.test.js` (hash SHA-256 do guia e das instruções da main
    26f91d0c); `conversaJarvas.test.js` passa sem mudar o esperado, fora a frase de fora do ar;
    `JARVAS_SO_MEDIR=1 node scripts/jarvas-avaliacao.mjs` dá a mesma saída na main e nesta branch (mesmo md5,
    sem rede e sem chave).
16. A frase de fora do ar ganhou "As perguntas prontas continuam funcionando.", sem pedir para tentar de
    novo. Prova: `conversaJarvas.test.js` ("a frase da tela diz que está fora do ar..."); `JarvasPanel.test.jsx`
    ("chave recusada pela API...").
17. O sino e o painel só com o módulo jarvas e a permissão Jarvas efetiva, e só para a gerência. Prova:
    `acessoAoJarvas.test.js` ("quem vê o Jarvas"); `JarvasPanel.test.jsx` (bloco "quem vê o Jarvas"; a mutação
    que tira o portão reprova 3 testes).
18. O botão da importação de cardápio da 218 aparece para quem passa no portão da 218 e abre a conversa do
    cardápio; fechar volta ao painel. Prova: `JarvasPanel.test.jsx` (bloco "cadastro do cardápio pelo PDF").
19. Contagem pelo contrato: menu com id, sugestão com o id da primeira opção, recusa sem id; canal ou id fora
    do formato não chama o banco; função ausente, erro e exceção não sobem. Prova: `painelDoJarvas.test.js`
    (bloco "contarUsoDoPainel"); `JarvasPanel.test.jsx` (as chamadas conferidas nos testes do menu, do "Você
    quis dizer" e da recusa).
20. Retrato e perguntas restantes: o retrato não manda o "agora"; função ausente, falha e formato estranho
    viram estados, nunca exceção na tela. Prova: `painelDoJarvas.test.js` (blocos "lerRetratoDoNegocio" e
    "lerPerguntasRestantes"); `JarvasPanel.test.jsx` ("o retrato que não pôde ser lido não vira zero...").
21. Nenhum texto novo de tela tem travessão ou emoji; lint, suíte e build limpos. Prova: `travessaoGuard` e
    `emojiGuard` na suíte; seção 8.

## 6. Edge cases
- **Retrato ainda chegando**: as perguntas que dependem dele ficam desabilitadas com "Buscando os números…";
  Como usar e Conversa funcionam na hora.
- **Retrato falhou**: "Não consegui ler os números agora." com "Tentar de novo"; nada vira zero.
- **Função do retrato ausente** (banco antigo): "Os números ainda não estão disponíveis por aqui." e a
  resposta manda conferir na tela, com o botão da tela.
- **Banco nega um bloco** (`sem_permissao`): a pergunta some do menu pelo `permissoes` do retrato; se ainda
  assim for respondida, diz qual tela e onde liberar, nunca zero.
- **Opção do "Você quis dizer" que deixou de ser liberada** (o retrato chegou depois, com a tela desligada;
  ajuste 2): tocar nela mostra o que a pessoa tocou e a frase de sem permissão com a tela e onde liberar, sem
  gastar e sem contar uso; as outras opções liberadas continuam, e sem nenhuma sobrando a fala fecha. Fora do
  plano, diz "Essa informação não faz parte do plano do estabelecimento.", sem mandar pedir ao administrador.
- **Contas e a gerência**: o retrato só lê contas para a gerência com Financeiro; o painel já é só da
  gerência, e a recusa do banco vira a frase de sem permissão.
- **Forma de pagamento sem nome no estabelecimento**: o nome sai do id (`rotuloMetodo`); duas com o mesmo nome
  somam; forma sem id fica de fora (nunca o marcador de célula vazia).
- **Horário de pico às 23h**: "das 23h à meia-noite".
- **Estoque com mais de 30 críticos**: o total conta todos e a lista diz "e mais N"; se os 30 que vieram estão
  zerados, "Pelo menos 30 produtos estão zerados".
- **Caixa aberto em outro dia**: "desde 19/12 às 22:05", na hora do estabelecimento (`Intl` com o fuso do
  retrato).
- **Pergunta escrita antes de o retrato chegar**: o reconhecedor trabalha sem data (rótulos sem o dia) e a
  resposta tocada espera os números.
- **Pessoa muda com uma pergunta paga em voo**: a resposta é descartada, sem cair na conversa de quem entrou.
- **Pessoa muda com o retrato em voo** (ajuste 1): a leitura de quem saiu é descartada, mesmo chegando antes de
  quem entrou abrir a conversa; nem os números nem as permissões do retrato dela valem para quem entrou.
- **Texto sem palavra para ler** (só emoji, só pontuação, outra escrita; ajuste 1): o texto aparece na conversa
  com "Não entendi. Escreva a sua pergunta com palavras, em português, ou toque numa pergunta pronta acima.",
  sem gastar e sem contar uso.
- **Virou o dia depois do 429** (ajuste 1): ao abrir a conversa de novo, o número do banco decide e a trava sai;
  sem o número do banco (rodada 222 ainda não aplicada), a trava continua até a pessoa sair. Só destrava a
  leitura que começou depois do último 429 (ajuste 2): a que saiu antes e volta depois traz o número de antes da
  recusa.
- **Função sem a chave da IA** (503, "O assistente não está disponível agora."; ajuste 1): sem "Tentar de novo".
- **Estabelecimento ainda carregando** (ajuste 1): o sino não aparece até o plano ser conhecido; se a leitura do
  estabelecimento falhar, o Jarvas não aparece.
- **Sai alguém de um estabelecimento e entra alguém de outro na mesma aba** (ajuste 2): o `SessaoProvider` não
  zera o estabelecimento no logout e troca a pessoa antes de carregar o dela, então por um instante quem entrou
  chega com o plano de quem saiu. O sino, os avisos e o painel esperam o estabelecimento carregado ser o do token
  da sessão (o mesmo que `tenant_atual_id()` lê); com o plano do estabelecimento novo, decide o módulo dele.
- **Função de borda sem o `restantes`**: a confirmação volta a dizer só que usa uma pergunta livre.
- **Limite no banco zerado na abertura**: "As 30 perguntas livres de hoje acabaram..." já na abertura, e
  "Nenhuma destas" e "Era sobre o seu negócio?" ficam desabilitados.
- **Plano sem pergunta livre nenhuma** (limite 0; ajuste 2): a trava diz que o plano não inclui perguntas ao
  Jarvas e que as perguntas prontas continuam liberadas, sem "amanhã libera". Sem o número do banco, a recusa da
  função ("O plano do estabelecimento não inclui perguntas ao Jarvas.") leva a trava à mesma frase.
- **Plano bloqueado pela mensalidade** (`liberado: false`): o botão de perguntar trava com a frase do banco
  (`motivo`).
- **Continuação** sem pergunta anterior, com pergunta sem período, com período que a pergunta não tem ou com
  frase longa: não é continuação, segue o reconhecimento normal.
- **Produto citado** numa pergunta sem produto ("quanto vendi de coca"): nunca resposta direta; no máximo
  "Você quis dizer: Quanto vendi hoje?", que a pessoa vê que não é por produto.

## 7. Ordem segura de publicação
1. **Deploy do app** (merge na `main`, a Vercel publica). Pode ir antes da 222: sem
   `jarvas_perguntas_restantes` a confirmação vem sem o número; sem `jarvas_contar_uso_do_painel` nada é
   contado e nada aparece na tela. O retrato (221) já está em produção.
   **Aviso ao dono**: com o deploy, o sino some para caixa e garçom e para o estabelecimento cujo plano não tem
   o módulo jarvas (hoje só o avancado tem, pela leitura do desenho). Gerente com a permissão Jarvas desligada
   também deixa de ver.
2. **Migration e deploy da 222** (dono): ligam o número "Restam N" e a contagem do painel, sem mudar o app.
3. **Publicar a função `jarvas-assistente`** (dono, junto com a 222, que é dona do `index.ts`): leva a frase
   nova de fora do ar e o `guiaDoSistema.js` (importado pelo `conversaJarvas.ts`, empacotado junto). O pedido
   à IA é o mesmo; a avaliação com a chave não precisa ser refeita por esta rodada.
4. **Ligar a resposta direta** só depois do teste das frases de fora (pendência T, item 5): trocar
   `RESPOSTA_DIRETA_LIGADA` e ajustar o teste que prova que nasce desligada.

## 8. Resultado do build (2026-12-21)
21 de 21 critérios em sim. Vistos falhando antes, pelo motivo certo: as 12 suítes novas de regras e dados sem
o módulo ("Cannot find module"); o `guiaDoSistema.test.js` sem `guiaDoSistema.js`; o `JarvasPanel.test.jsx`
reescrito com 26 casos, 23 reprovando no painel antigo (texto de ajuda, menu, portão, confirmação; os 3 que
passavam, o texto sem travessão, o sino que some ao sair e o botão ausente sem Cadastro de produtos, o painel
antigo já cumpria); o `jarvasAssistente.test.js` sem o `status` e o `restantes` (9 reprovados); o
`conversaJarvas.test.js` na frase de fora do ar. Mutações conferidas depois: sem a limpeza ao trocar de pessoa, reprova 1; sem o portão do
sino, reprova 3; sem a trava pelo número do banco, reprova 1. Testes novos: 185 (161 nas 12 suítes novas, 21
no painel e 3 na camada de dados do assistente). `npm run lint` sem erro; `npm test` 563 arquivos e 8532
testes, verde; `npm run build` limpo; `JARVAS_SO_MEDIR=1 node scripts/jarvas-avaliacao.mjs` com a mesma
saída da main. Sem migration e sem cenário de banco.

Medida do reconhecedor nas frases do protótipo (só para a regressão; a taxa que vale é a das frases de fora,
correção g): prova com 160 frases, 72 reconhecimentos seguros certos e 0 errados, 28 "Você quis dizer", 4
recusas locais, 4 conversas e 52 ofertas da IA. As ofertas da IA subiram em relação ao protótipo (13) porque
os períodos fora do retrato (semana passada, mês pelo nome, dia da semana) e as perguntas da rodada 225 (menos
vendidos, produto, fechamento) não viram mais resposta, e porque a recusa local agora exige todas as palavras
conhecidas.

## 9. Resíduos
- **Perguntas da classe A que ficaram para a rodada 225**:
  - com dado já carregado no app, cabem sem leitura nova: quanto foi retirado hoje, por quem e por quê
    (`movimentosCaixa`); quanto ainda dá para retirar sem senha (`totalRetiradoSemSenha`); o caixa de ontem
    bateu e quem fechou (fechamentos); qual comanda está aberta há mais tempo (`comandasMaisAntigas`); quanto
    tem de [produto] (saldo carregado, precisa de pergunta com produto no catálogo); tem produto vencendo
    (`produtosVencendo`); quanto cada pessoa do caixa vendeu (vendas de 90 dias, com a janela do retrato);
    quando vence a mensalidade (`resumirPlanoDoTenant`); o que falta configurar
    (`montarPendenciasDeConfiguracao`);
  - precisam de leitura nova: vou bater a meta do mês (`lerMetaMensal`); qual produto dá mais lucro e quais
    pratos estão com o custo alto (fichas técnicas); quem autorizou os cancelamentos (`linhasDeCancelamento`);
    quanto tenho a pagar e a receber no mês (`calcularFluxoCaixa`); quanto os clientes devem no fiado; quem
    faz aniversário este mês.
  - Mais as 10 da classe B do desenho (dia da semana que vende mais, taxa de serviço, vendas de um produto, o
    que não vende, alta e queda, quem cancela demais, desconto e quem autorizou, o que vai faltar, previsão,
    lucro do mês).
- **Períodos fora do retrato vão à IA**: "quanto vendi no sábado" ou "semana passada" poderiam sair do
  `por_dia_do_mes` (dentro do mês) ou de um retrato com `p_agora`, sem IA. Fica para a 225.
- **A descrição da permissão Jarvas** em `src/constants/roles.js` ainda diz só "Cadastrar o cardápio pelo PDF
  com o Jarvas..."; com o painel ligado, ela devia falar também do sino e da conversa. A revisão subiu o ponto a
  obrigatório antes do merge (seção 10): é do integrador, porque o arquivo é só de leitura nesta rodada.
- **A contagem chama a função da 222 a cada toque** enquanto ela não existe (o erro é ignorado). Some com a
  migration da 222.
- **Resposta direta, quando ligada, não conta uso**: nenhum dos três canais do contrato descreve "reconhecido
  e respondido"; quando o dono ligar, decidir se conta como `sugestao` ou se a 222 ganha um canal.
- **A medição de tempo da `relatorio_vendas`** com volume sintético (desenho, "Carga no banco do menu
  ilimitado"): pede cenário de banco, território da 222 nesta sessão. O menu lê o retrato, não a
  `relatorio_vendas`, e o retrato tem os períodos fixos (no máximo um mês e 30 dias).
- **Vocabulário**: palavra nova de tela ou gíria regional cai em "Você quis dizer" ou na oferta da IA; nunca em
  resposta errada. Cresce com o teste das frases do dono, do gerente e do caixa.
- **Dois "X" de fechar** aparecem quando a importação está aberta (o do painel e o da importação): o de cima
  fecha o painel, o de dentro volta ao painel. Se confundir no uso, o painel pode esconder o próprio
  cabeçalho durante a importação.

## 10. Ajuste 1 da revisão (2026-12-21)
Os sete pontos do revisor independente foram conferidos no código; todos procedem.

### O obrigatório fica com o integrador (fora do território)
**A permissão Jarvas agora esconde o Jarvas inteiro, e a descrição dela na tela de Usuários continua falando só
do cardápio.** Confere: `podeVerOJarvas` exige `permissions.jarvas === true` para o sino, os avisos, as perguntas
prontas, a pergunta ao Jarvas e o botão do cardápio, e `PERMISSION_DESCRICOES.jarvas` diz "Cadastrar o cardápio
pelo PDF com o Jarvas. Vale para gerente e administrador que também tenham Cadastro de produtos." Um
administrador que desliga a chave de um gerente para bloquear só o PDF apaga todos os avisos dele sem saber.
`src/constants/roles.js` é só de leitura nesta rodada, e o teste que fixa o texto (`src/constants/roles.test.js`,
"a descrição diz só o que a permissão faz hoje...") também é de fora; este ajuste não mexeu em nenhum dos dois.
**Antes do merge, o integrador troca:**
- em `roles.js`, `PERMISSION_DESCRICOES.jarvas` para "Ver o Jarvas: avisos, perguntas prontas e perguntas ao
  assistente. Com Cadastro de produtos, também cadastra o cardápio pelo PDF. Vale para gerente e administrador."
  (sem travessão; o `travessaoGuard` cobra), e o comentário do cargo gerente ("A conversa do painel passa a usar
  a permissão na rodada 217") para dizer que a permissão já mostra o Jarvas;
- em `roles.test.js`, o `toBe` do teste acima para o texto novo (o `toMatch(/cardápio/)` e o
  `not.toMatch(/Conversar/)` continuam passando).

### Os menores, todos corrigidos
1. **A trava do 429 sai quando o banco libera.** Ao abrir a conversa, quando `jarvas_perguntas_restantes` responde,
   o número dele decide e a trava da função sai (virou o dia ou o limite subiu); se o banco diz 0 ou não
   liberado, a trava continua pela cota. Sem o número do banco, a trava fica: não se adivinha que liberou.
2. **O retrato em voo é descartado quando a pessoa muda.** O bloco que limpa a conversa ao trocar de pessoa
   também avança o contador de leituras, e a conferência que já existia joga fora a leitura antiga.
3. **"Tentar de novo" não aparece sem a chave da IA.** `podeTentarDeNovo` trata "não está disponível agora" (503
   da função sem a `ANTHROPIC_API_KEY`) como configuração, igual a "fora do ar". O 503 do retrato que falhou
   ("Não consegui ler os números... Tente de novo em instantes.") continua oferecendo.
4. **Texto sem palavra para ler não some mais.** O texto aparece na conversa com a frase fixa
   `FRASE_SEM_PALAVRAS`, sem chamar a IA e sem contar uso. Escolhi a frase em vez da oferta da IA porque emoji e
   pontuação não têm pergunta, e a IA responde em português de qualquer jeito: gastar uma pergunta livre ali não
   ajuda ninguém.
5. **O sino espera o estabelecimento carregar.** `podeVerOJarvas(usuario, moduloHabilitado, tenant)` devolve
   falso sem o estabelecimento; o painel passa o `tenant` da sessão. Com isso, a troca da chave da pessoa de
   ":id" para "tenant:id" não fecha mais um painel aberto, porque o painel não abre antes. Se a leitura do
   estabelecimento falhar, o Jarvas não aparece (falha fechada). Só valia na primeira carga da aba: o ajuste 2
   (seção 11) acrescentou o estabelecimento da sessão como quarto argumento, para a troca de pessoa entre dois
   estabelecimentos.
6. **"Livres" ficou só para a cota.** O texto de ajuda diz "As perguntas prontas são de graça e não têm
   limite." A palavra veio do pedido da rodada, então a escolha final é do dono (pendência abaixo); voltar é
   trocar uma frase e os dois testes que a conferem.

### Critérios de aceite do ajuste
22. A trava do 429 sai ao reabrir a conversa quando o banco diz que restam perguntas, e continua quando o banco
    não dá o número. Prova: `JarvasPanel.test.jsx` (bloco "a trava do limite sai quando o banco libera"; a
    mutação que tira a destrava reprova o primeiro teste).
23. O retrato de quem saiu, chegando depois da troca de pessoa, nunca entra no estado de quem entrou, nem com as
    permissões dele. Prova: `useConversaDoJarvas.test.js` ("o retrato de quem saiu...").
24. A falha de configuração da função (503 sem a chave da IA) não oferece "Tentar de novo"; o 503 do retrato
    continua oferecendo. Prova: `conversaDoPainel.test.js` ("sem a chave da IA na função..."), `JarvasPanel.test.jsx`
    ("sem a chave da IA na função (503)...").
25. Texto que não tem palavra para ler aparece na conversa com a frase fixa, sem IA e sem contagem. Prova:
    `conversaDoPainel.test.js` ("texto sem palavras para ler..."), `JarvasPanel.test.jsx` ("texto sem palavras
    para ler...", com emoji, pontuação e cirílico).
26. O sino não aparece enquanto o estabelecimento carrega, e aparece quando ele chega. Prova:
    `acessoAoJarvas.test.js` ("enquanto o estabelecimento não carregou..."), `JarvasPanel.test.jsx` ("enquanto o
    estabelecimento carrega...").
27. O texto de ajuda diz "de graça" para as perguntas prontas e "livres" só para a cota. Prova:
    `conversaDoPainel.test.js` e `JarvasPanel.test.jsx` (os testes do texto de ajuda).
28. A descrição da permissão Jarvas diz o que a chave faz agora. Fica com o integrador (acima); não está provado
    nesta branch.

### Resultado do ajuste
Vistos falhando antes, pelo motivo certo: 11 testes (o 503 e o texto de ajuda em `conversaDoPainel.test.js`, a
frase nova inexistente e a lista sem travessão que a usa; o estabelecimento nulo em `acessoAoJarvas.test.js`; o
retrato de quem saiu, com "ok" no lugar de "parado"; e, no painel, o texto de ajuda, o texto sem palavras, a
destrava do 429, o 503 com "Tentar de novo" e o sino sem estabelecimento). O teste "sem o número do banco, a trava
do 429 continua" já passava e fica como proteção. Testes novos: 9. `npm run lint` sem erro; `npm test` 564
arquivos e 8541 testes, verde; `npm run build` limpo. Sem migration e sem cenário de banco.

### Pendências do dono
- Confirmar "de graça" no texto de ajuda (o pedido usava "livres").
- A descrição da permissão Jarvas é trocada pelo integrador antes do merge; o texto acima é sugestão e pode ser
  ajustado pelo dono.

## 11. Ajuste da revisão (ajuste 2, 2026-12-22)
Quatro pontos: dois menores da última revisão (aprovada com menores) e dois da revisão de segurança, foco app,
confirmados pelo verificador com sonda `renderHook` no commit 566a7bd1. Todos conferidos no código; todos
procedem. Este ajuste partiu de um trabalho parcial que parou no limite de uso (commit a9bda955 da branch
`rodada-217-parcial`, não revisado): cada ponto foi conferido de novo, cada teste foi visto falhando sem a
correção, e o ponto 4 ganhou o caso que faltava (a fala sem nenhuma opção liberada).

1. **O sino só com o estabelecimento da pessoa logada.** Confere: `logout()` limpa a pessoa e o `tenantIdRef`,
   mas não chama `setTenantLocal(null)`, e `login()` troca a pessoa antes de `await carregarRef.current()`. Quem
   entrava de outro estabelecimento na mesma aba chegava, por um instante, com o plano de quem saiu: o sino
   aparecia e os avisos eram pedidos. Correção: `podeVerOJarvas` ganhou o quarto argumento, o estabelecimento da
   sessão, e só libera quando ele é igual ao `tenant.id` carregado. Ele sai do token guardado no navegador
   (`estabelecimentoDaSessao` em `painelDoJarvas.js`, que é `estabelecimentoDoToken(lerTokenAuthLocal())`, o
   mesmo de `copiaDosGruposDeEscolha.js`), porque a sessão não expõe o `tenantIdRef` e o `currentUser` não traz
   `tenant_id`; o `signInWithPassword` grava o token novo antes de o `login()` trocar a pessoa, então ele já é o
   de quem entrou. O `SessaoProvider` não mudou. Serve só para esconder; quem autoriza continua sendo o banco.
2. **A leitura velha não destrava o 429.** O contador `recusasPeloLimite` avança a cada 429; a leitura de
   `jarvas_perguntas_restantes` guarda o valor de quando começou e só tira a trava se ele não mudou. A leitura que
   começa depois do 429 (reabrir a conversa) decide, como no ajuste 1.
3. **Limite 0 não promete o dia seguinte.** `fraseDoLimite(0)` diz "O plano do estabelecimento não inclui
   perguntas ao Jarvas. As perguntas prontas continuam liberadas."; a primeira frase é letra por letra a recusa da
   função de borda (`decidirCotaJarvas` com limite 0), e o teste confere chamando a própria função, sem o app
   importá-la. Sem o número do banco, `recusaDoPlanoSemPerguntas` reconhece essa recusa no 429 e a trava usa o
   limite 0. A trava com `liberado: false` continua com a frase do banco (`motivo`): as portas da 222 (sem
   estabelecimento, sem o módulo, mensalidade) não prometem nada para amanhã, e na mensalidade bloqueada não dá
   para afirmar que as perguntas prontas seguem liberadas.
4. **A opção do "Você quis dizer" que deixou de ser liberada responde.** `escolherSugestao` confere a
   visibilidade antes de fechar a fala. Se a opção saiu das visíveis, a conversa mostra o que a pessoa tocou e a
   frase do motivo (`motivoDaPerguntaFechada` em `acessoAoJarvas.js`, a mesma conta de `perguntasVisiveis`, e
   `fraseDaPerguntaFechada` em `respostasProntas.js`): sem a permissão, a frase do bloco sem permissão ("Essa
   informação é da tela Relatórios, que o seu usuário não abre. O administrador libera em Configurações,
   Usuários."); fora do plano, "Essa informação não faz parte do plano do estabelecimento.". Não gasta nem conta
   uso. As outras opções liberadas continuam na fala; sem nenhuma sobrando, a fala fecha como depois de qualquer
   escolha, para não ficar um "Nenhuma destas, perguntar ao Jarvas" sozinho, sem dizer de quais.

### Por que continua intuitivo
- O sino nunca aparece com o plano de outro estabelecimento: aparece quando o da pessoa chega.
- Tocar numa opção sempre responde alguma coisa, dizendo qual tela e quem libera, como o resto do painel.
- A trava e o balão da recusa dizem a mesma coisa, e nenhum promete o que não vai acontecer.

### Critérios de aceite do ajuste 2
29. O sino, os avisos e o painel só aparecem com o estabelecimento carregado igual ao do token da sessão; na
    troca de pessoa entre dois estabelecimentos na mesma aba, esperam o novo e seguem o plano dele. Prova:
    `acessoAoJarvas.test.js` ("só com o estabelecimento da pessoa logada..."); `JarvasPanel.test.jsx` ("quem sai e
    quem entra são de estabelecimentos diferentes...", que confere também que os avisos não são pedidos, e "quem
    entra no outro estabelecimento, com o Jarvas no plano dele..."). Sem a conferência, os três reprovam.
30. A leitura das perguntas restantes que começou antes do último 429 não destrava; a que começa depois decide.
    Prova: `useConversaDoJarvas.test.js` ("não destrava o botão de perguntar..."). Sem o contador, reprova.
31. Limite 0 mostra que o plano não inclui perguntas ao Jarvas, sem "amanhã libera", com o número do banco e, sem
    ele, pela recusa da função; a frase da trava começa pela frase da função. Prova: `conversaDoPainel.test.js`
    ("plano sem pergunta livre nenhuma (limite 0)...", "reconhece a recusa da função de borda..."),
    `JarvasPanel.test.jsx` ("plano sem pergunta livre nenhuma (limite 0 no banco)...", "sem o número do banco, a
    recusa da função..."). Sem a frase do limite 0, os quatro reprovam; só sem o reconhecimento da recusa,
    reprova o último.
32. A opção do "Você quis dizer" que deixou de ser liberada responde com o motivo, sem gastar e sem contar uso;
    as outras continuam e, sem nenhuma, a fala fecha. Prova: `useConversaDoJarvas.test.js` (bloco "a opção do Você
    quis dizer que deixou de ser liberada", com "quanto vendi no caixa hoje", que oferece Relatórios e Frente de
    Caixa, e "quanto vendi hoje", que oferece só Relatórios); `acessoAoJarvas.test.js` ("por que uma pergunta
    deixou de ser liberada", com a prova de que é a mesma conta de `perguntasVisiveis`); `respostasProntas.test.js`
    ("a pergunta que deixou de ser liberada diz por quê").
33. Nenhum texto novo tem travessão ou emoji; lint, suíte e build limpos. Prova: os testes de frases acima,
    `travessaoGuard` e `emojiGuard` na suíte; resultado abaixo.

### Resultado do ajuste 2
Testes novos: 18 (4 no painel, 3 no gancho, 5 em `acessoAoJarvas.test.js`, 2 em `conversaDoPainel.test.js` e 4
em `respostasProntas.test.js`). Vistos falhando antes, pelo motivo certo, desfazendo uma correção por vez: sem a
conferência do estabelecimento, os 3 do critério 29 (o sino aparece); sem o contador, o do critério 30 (a trava
sai com a leitura velha); sem a frase do limite 0, os 4 do critério 31 (e só sem o reconhecimento da recusa, o do
painel sem o número); sem a conferência em `escolherSugestao`, os 2 do gancho (a fala fecha sem responder); a fala
sem nenhuma opção liberada reprovou no trabalho parcial (ficava aberta, só com "Nenhuma destas"). Com as regras
de 566a7bd1, os 11 testes de regras novos reprovam (as três funções novas não existem, e a frase do limite 0 é a
genérica). `npm run lint` sem erro; `npm test` 564 arquivos e 8559 testes, verde; `npm run build` limpo. Sem
migration e sem cenário de banco.

### Resíduos do ajuste 2
- O token fica guardado um só para todas as abas do navegador (o do último login). Se outra aba entrar em outro
  estabelecimento, o sino desta aba some no próximo desenho, porque o estabelecimento carregado deixa de ser o do
  token: falha fechada, a mesma escolha da fila offline (`tokenLocalDoEstabelecimento`).
- A descrição da permissão Jarvas em `src/constants/roles.js` continua com o integrador (seção 10).

## Integração da rodada (2026-12-22)
- **Junção.** A 217 (rodada-217-ajuste2) e a 222 (rodada-222-ajuste4) foram juntadas numa branch só: o painel desta
  rodada aparece só nos planos com o módulo jarvas, e é a migration da 222 que dá o módulo ao Completo. Depois a branch
  recebeu a main, sem conflito (a main trouxe a correção da grade de produtos da comanda e a do Financeiro da avaliação).
- **A descrição da permissão Jarvas** (o obrigatório que estava fora do território) junta o que a 217 e a 222 pediram:
  "Ver o Jarvas: os avisos, as perguntas prontas e as perguntas ao assistente. Com Cadastro de produtos, também
  cadastra o cardápio pelo PDF. Vale para gerente e administrador." Teste em `roles.test.js` visto falhando antes; o
  comentário do cargo gerente diz que, desde a 217, a permissão mostra o Jarvas inteiro.
- **O sino em cima do "Finalizar comanda".** Foto do dono: o sino do Jarvas, fixo no canto de baixo à direita, cobria
  a ponta do botão de finalizar da comanda. A regra que abria espaço só valia em tela baixa (até 820 px de altura).
  Agora vale sempre que o sino está na tela (`body:has(.jarvas-bell)` em `CartPanel.css`): o botão fica 64 px mais
  estreito, sem o valor (que já está no total logo acima). Sem o sino, a largura é a toda. Conferido num navegador a
  900 px de altura, sem sobreposição.
- **Menor da revisão:** a seção 11 diz agora "os 2 do gancho".
- **O tropeço da suíte** (o temporizador do realce do cartão de produto) foi corrigido na main pelo PR #322.

## Aba Tutoriais (pedido do dono, 2026-12-22)
- **Pedido:** foto do painel com o assunto "Como usar" junto de Vendas, Caixa, Estoque e Contas, e "cria uma aba
  tutoriais, pra não ficar assim".
- **O que mudou:**
  - O painel ganha a terceira aba, "Tutoriais", ao lado de "Avisos" e "Perguntar ao Jarvas".
  - Ela lista as perguntas do assunto `como_usar` que a pessoa pode ver (`ASSUNTO_DOS_TUTORIAIS` no catálogo, pela
    mesma regra de permissão e de plano do menu): as 8 que estavam no menu, as 5 que só a busca achava e "O que você
    sabe fazer?".
  - Tocar na pergunta abre o passo a passo logo abaixo, com o mesmo texto da resposta na conversa (`montarResposta`,
    o guia das telas). Tocar de novo fecha. Abrir conta como pergunta pronta (canal `menu`, com o código); fechar não
    conta. Não chama a IA.
  - O menu da conversa fica sem o "Como usar". O texto digitado ("como abro o caixa?") continua respondido na conversa.
    A frase do que o Jarvas sabe fazer continua citando como usar o sistema.
  - As abas ficam com a largura do nome, numa linha só (antes, "Perguntar ao Jarvas" quebrava em duas e deixava as
    três altas).
- **Por que é intuitivo:** cada item é a pergunta como o dono faria, a resposta aparece no próprio lugar, sem trocar
  de tela, e a seta mostra o que está aberto. A conversa fica com o que tem número.
- **Prova:** `JarvasPanel.test.jsx`, "a aba Tutoriais mostra o passo a passo das telas, sem IA e sem gastar" e "os
  tutoriais respeitam a permissão de cada tela", vistos falhando antes; o teste do menu confere que "Como usar" não
  aparece mais nele; `useConversaDoJarvas.test.js` confere os quatro assuntos do menu. Conferido num navegador: as
  três abas com 38 px de altura, numa linha.
- **O guia das telas não mudou**, então o pedido à IA continua igual. Ele ainda diz que a gerência pergunta na aba
  "Perguntar ao Jarvas", o que segue certo.
