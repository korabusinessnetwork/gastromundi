# Sair e entrar de novo na mesma aba não deixa nenhum dado do anterior na tela

## 1. Escopo
Quem sai do sistema e quem entra em seguida, na mesma aba, passam a ser duas sessões de verdade: o que o
primeiro carregou some na hora da saída, e nada do que ainda estava a caminho para ele chega na tela, na cópia
sem internet, nem nos registros do segundo. Vale para outro estabelecimento e para outro login do mesmo
estabelecimento (o garçom que entra depois do gerente). O que muda:

- **A saída monta o app do zero.** Os provedores que guardam dado do estabelecimento (sem internet,
  configuração, cardápio e estoque, comandas, caixa e a coordenação da carga) e as telas ficam dentro de
  `DadosDoEstabelecimento` (`src/context/AppContext.jsx`), cuja chave muda a cada saída. O React descarta tudo o
  que estava em memória e começa de novo. Provedor novo colocado ali dentro já nasce protegido, sem ninguém
  lembrar de zerar campo por campo.
- **O que mora no dono da sessão é zerado na saída**: equipe, estabelecimento (plano, assinatura, marca) e
  permissões dos cargos. Ele não é remontado, porque é ele que conduz a saída e o login.
- **Um caminho só para toda saída**, `encerrarSessao` (`src/context/SessaoProvider.jsx`): o botão Sair, a
  inatividade, o teto de 8 horas, o Sair em outra aba, a conta desativada e a sessão que a abertura descobre
  morta. E mais uma: outra aba do mesmo endereço entrou em outro estabelecimento.
- **Resposta atrasada não vale para quem entrou.** Cada saída muda o número da sessão, e a carga, a restauração
  da sessão, o status da assinatura, o fuso, a análise do Jarvas e as gravações da equipe conferem o número
  antes de escrever.
- **O que mora fora do React** e guardava dado do estabelecimento também sai ou passa a conferir de quem é: o
  fuso, o estabelecimento do registro de erros, a resposta "a emissão de nota está ligada?", os canais ao vivo,
  a cópia da configuração de impressão, a cópia dos grupos de escolha gravada pelo ciclo do Kora Printer (a
  Ponte) e o próprio ciclo. A lista inteira está na seção 4.
- **Nada do que falta enviar se perde.** A fila sem internet é do aparelho e atravessa a saída. A venda cuja
  gravação cai por rede só depois da saída entra na fila com o estabelecimento de quem a cobrou.

## 2. Fora de escopo
- `src/context/ConfigProvider.jsx`, `src/features/configuracoes`, `src/features/dashboard`,
  `src/features/pdv/desktop`, `src/context/CatalogoProvider.jsx`, `src/features/cardapio`,
  `src/features/cozinha`, o PDV do celular, o delivery, o estoque e o admin: são de outras rodadas em curso. O que
  só pode ser fechado neles está nos resíduos, com a linha.
- A regra da carga de só trocar o que veio preenchido continua: é ela que impede a releitura do mesmo
  estabelecimento, falha ou vazia, de apagar o que está na tela.
- Sem migration, sem mudança de banco, sem custo.
- Notas de atualização, backlog e histórico do loop ficam com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 235, pedido do dono (2026-12-22): limpar os dados do login anterior ao trocar de estabelecimento. O
  CLAUDE.md trata dado de um estabelecimento na tela de outro como inaceitável.
- **Reproduzido antes de corrigir**, com o `AppProvider` de verdade e o Supabase simulado
  (`src/context/AppContext.trocaDeLogin.test.jsx`). Com o código de antes:
  - **Depois do Sair, na tela de login, sobravam 28 campos em memória**: a equipe, o estabelecimento, a
    assinatura e as permissões dos cargos; os meios de pagamento, os métodos próprios, os da maquininha, a taxa de
    serviço e o percentual dela, o endereço e a chave do Kora Printer, os dias do aviso de validade, o limite de
    retirada e o modo do PDV; os produtos, os saldos, os mínimos, os grupos e as categorias dos grupos (as linhas e
    o mapa); as comandas e as marcadas como lançadas; as vendas, os fechamentos, o fundo, o caixa aberto, o início
    da sessão do caixa e as retiradas e os suprimentos.
  - **Com o B, novo e vazio, já logado e a carga dele bem-sucedida, ainda ficavam 14 na tela**: os produtos, os
    nove ajustes de configuração (todos menos a chave do Kora Printer), o fundo, o caixa aberto, o início da sessão
    do caixa e as comandas marcadas como lançadas.
  - **Não sobrava quando a leitura do B dava certo**, porque a carga troca mesmo vindo vazio: comandas, vendas,
    fechamentos, retiradas, saldos, mínimos, grupos, permissões dos cargos e estabelecimento. A equipe também não,
    porque todo estabelecimento tem pelo menos o próprio usuário. Bastava uma dessas leituras falhar para a do A
    ficar: foi o caso do garçom que entra depois do gerente, com o banco recusando as vendas a ele, que ficava com
    as vendas, os fechamentos e as retiradas do gerente em memória.
  - **Resposta atrasada**: a carga do A terminada na tela de login gravava de novo a cópia sem internet dele; com o
    B logado, trocava a tela do B pela do A, a cópia do B, o fuso e o estabelecimento do registro de erros, e
    desligava o "carregando" do B antes da hora. O status "bloqueado" da assinatura do A fechava a tela do B com o
    aviso de mensalidade. O usuário cadastrado pelo A entrava na equipe do B.
  - **Fora do React**: o fuso do A valia para o B, a resposta "não emite nota" do A valia por um minuto para o B
    (vendas sem nota), e a comanda que chegava ao vivo depois da saída, com o servidor ainda sem confirmar, entrava
    na lista vazia da tela de login.
  - **A fila**: a venda do A que caía por rede com o B já logado entrava na fila com o carimbo do B, e subiria no
    caixa dele. O evento "venda finalizada" de uma venda do A, confirmada depois, era gravado no B.
  - **Avisos**: o aviso fixo da impressora do A ("Pedido da Comanda 8 lançado, mas não saiu na produção...")
    continuava na tela de login e para quem entrasse. O "Não conseguimos carregar..." do A sumia no Sair, mas ficava
    em memória e voltaria a aparecer durante a carga do B (lido no código, e coberto pelo mesmo teste).
  - **Já dava certo** e ganhou teste para continuar: a venda, a comanda e a nota da fila não se perdiam nem subiam pelo
    B, a releitura falha não apagava a tela, a abertura com e sem internet, a renovação do token e as mensagens da tela
    de login.
- Quando isso acontecia de verdade: com o domínio próprio ligado, cada endereço forma os logins de um
  estabelecimento só (`emailDoLogin`), então a troca de A para B na mesma aba depende de um endereço dividido
  (preview, desenvolvimento, IP, instalação sem domínio próprio). A troca de cargo no mesmo endereço (o gerente
  sai, o garçom entra) acontece todo dia em todos.
- CLAUDE.md: segurança multi-estabelecimento, organização por domínio (a tela não fala com o banco), sem travessão
  nem emoji no texto de tela, TDD.
- **Decisões tomadas aqui:**
  - **A chave fica entre o dono da sessão e os outros provedores.** Por fora, o login perderia o que faz (é ele que
    espera a carga). Por dentro, algum provedor ficaria de fora. A chave não muda no login: a tela de login espera a
    carga montada, com o que foi digitado.
  - **A saída recusada não remonta.** A conta da plataforma que entra pelo endereço de um estabelecimento (e a do
    estabelecimento no Console) é recusada pela própria tela de login, que mostra o motivo. Ela não chegou a usar
    nada, e remontar ali apagaria a frase. Só conta como "em uso" quem passou da pintura em que entrou.
  - **O login espera a saída anterior terminar no servidor.** O fim da saída apaga o token guardado, e apagaria o de
    quem entrou logo em seguida. A tela de login fica livre na hora; quem clica em Entrar nesse instante vê
    "Verificando..." por no máximo o prazo de rede do app (20 segundos).
  - **Os canais ao vivo ficam pausados entre a saída e o login seguinte** (`pausarTempoReal` e `retomarTempoReal`,
    `src/lib/dados/tempoReal.js`): com o token ainda guardado, os provedores montados do zero abririam de novo os
    canais de quem saiu.
  - **Outra aba que entra em outro estabelecimento também encerra esta.** O token é um só para as abas do mesmo
    endereço, e daí em diante esta leria os dados do outro. Só com outra conta e outro estabelecimento: a renovação
    do token de quem está logado nunca derruba ninguém. Outro login do **mesmo** estabelecimento em outra aba
    continua como a rodada 212 deixou.
  - **A cópia sem internet do estabelecimento sai em toda saída**, e não só no botão (D-19), sempre com a fila vazia,
    como antes. Se a fila ainda não respondeu, a cópia fica: não dá para saber se há venda esperando. E a cópia que
    outra aba já guardou para outro estabelecimento não é apagada.
  - **A marca (cores, nome, logotipo) não é limpa na saída.** Ela é do endereço, não do login, e limpar faria a tela
    de login piscar o visual padrão. O login seguinte repinta com a do estabelecimento dele.
  - **O pedido lançado pelo celular na troca de turno do caixa ainda sai na cozinha.** O vigia da impressão marca o
    que já estava aberto uma vez por estabelecimento enquanto a página estiver aberta (`registroLancamentos.abrir`).
    Se ele começasse do zero junto com a tela, o que o garçom lançou com o caixa na tela de login passaria por
    antigo e não sairia no papel.
  - **O que a remontagem leva junto, de propósito**: os avisos fixos da impressora, as impressões que nem chegaram à
    fila do Kora Printer e a marca "a última tentativa de fechar ficou sem resposta". São do login que saiu, e
    recarregar a página já os levava.

**Por que é intuitivo.** Ninguém vê nada novo. Quem clica em Sair cai na tela de login na hora, sem piscar; quem
entra vê só o que é dele, com o "carregando" de sempre. Não há aviso, botão nem passo a aprender. A única frase
nova aparece num caso raro (alguém clicou em Sair em outra aba no meio deste login) e diz o que aconteceu e o que
fazer: "A sessão foi encerrada em outra aba. Entre de novo."

## 4. O que mora fora do React
| Onde | O que guarda | Situação |
|---|---|---|
| `fusoAtual` (`src/utils/datas.js`) | fuso do estabelecimento | **corrigido**: volta ao padrão na saída, e a leitura atrasada é descartada |
| `_tenantId` (`src/lib/observabilidade.js`) | estabelecimento do registro de erros | **corrigido**: idem |
| `emissaoGuardada` (`src/features/fiscal/dados/fiscal.js`) | "a emissão de nota está ligada?", por um minuto | **corrigido**: esquecida na saída, e a resposta que estava a caminho não fica guardada |
| canais ao vivo (`src/lib/dados/tempoReal.js`) | assinaturas das tabelas | **corrigido**: pausados na saída, retomados no login |
| `kora.cache.config_impressao.v1` (`src/features/impressao/dados/impressao.js`) | layout, endereço e CNPJ do cupom | **corrigido**: o carimbo saía de `session.user`, que não traz o estabelecimento, e era sempre nulo; agora sai do token, e o salvar que termina depois leva o carimbo de quem salvou |
| `kora.copia.gruposDeEscolha.v1` | sabores e tamanhos para o celular sem internet | já levava carimbo; **corrigido** o ciclo da Ponte, que gravava a carga atrasada com o carimbo de quem entrou |
| `registroLancamentos` (`src/features/impressao/regras/lancamentos.js`) | ids dos lançamentos já impressos | só ids, continua do aparelho; ganhou a marca de abertura por estabelecimento |
| `kora.snapshot.bootstrap.v1` | cardápio, comandas e caixa para abrir sem internet | leva carimbo e só é lida pelo mesmo estabelecimento; **corrigida** a gravação atrasada, e agora sai em toda saída |
| `kora.fila.pending.v1` (IndexedDB `kora.offline`) | trabalho sem internet | cada operação leva o carimbo; **corrigido** o carimbo da que entra depois da saída |
| `kora_session` (sessionStorage) | quem está logado nesta aba | sai em toda saída, como antes |
| token do Supabase (`sb-...-auth-token`) | a sessão do servidor | sai na saída, como antes (apagado à mão se o servidor não confirma) |
| `jarvas_ultima_analise:<estabelecimento>` | hora da última análise | já tem o estabelecimento no nome |
| `kora_branding_v1` | marca do endereço | carimbada pelo endereço; fica (decisão acima) |
| `lote` (`src/features/estoque/regras/estoque.js`) | baixas recusadas da venda em curso | abre e fecha na mesma venda; ver resíduos |
| `prontoEmCache`, `reenviosEmAberto`, `sequenciaImpressao` (`src/features/ponte/dados/ponte.js`) | estado do Kora Printer deste computador | do aparelho, fica |
| `gm:impressao:aparelho-imprime`, `kora.aparelho.id`, `kora.delivery.avisos` | este aparelho imprime, id do aparelho, som do delivery | do aparelho, fica |
| `kora_attempts<usuário>` | tentativas de senha | contador por usuário digitado, sem dado de negócio, fica |
| `kora.delivery.dispositivo`, `kora.delivery.entrega`, a cesta do cardápio online | o cliente do cardápio online | não é do login do sistema; por loja, fica |
| `recusasJaRelatadas`, `liberacaoMaisNova`, `contador`, captcha, áudio, versão nova | marcas técnicas | sem dado do estabelecimento, fica |

## 5. Arquivos afetados
- `src/context/AppContext.jsx` (a chave, `DadosDoEstabelecimento`, e as duas referências que atravessam a saída: a
  passada do reenvio em curso e a releitura da fila)
- `src/context/SessaoProvider.jsx` (`encerrarSessao`, `acompanharSessao`, `saidas`, a saída no servidor, a espera do
  login, a outra aba)
- `src/context/OfflineProvider.jsx` (o carimbo de quem usou o provedor, a releitura pelo provedor da tela)
- `src/app/CoordenacaoDaCarga.jsx` (a conferência do número da sessão na carga, na assinatura, no fuso e no Jarvas;
  nada dentro do bloco `if (configData)`)
- `src/app/useDrenoFilaOffline.js` (a passada para na saída; o evento e o alerta só com o login do mesmo
  estabelecimento)
- `src/lib/dados/tempoReal.js` (a pausa)
- `src/features/jarvas/dados/jarvasEngine.js` (`continuar`)
- `src/features/fiscal/dados/fiscal.js`, `src/features/impressao/dados/impressao.js`,
  `src/features/impressao/regras/lancamentos.js`, `src/hooks/useImpressaoLancamentos.js`,
  `src/components/shared/ImpressaoLancamentosBridge.jsx`, `src/hooks/usePonteLocal.js`
- `docs/05_FLUXOS/auth-flow.md` (a saída e onde entra um provedor novo)
- Testes novos: `src/context/AppContext.trocaDeLogin.test.jsx`,
  `src/context/AppContext.trocaDeLogin.telaDeLogin.test.jsx`, com o Supabase simulado de dois estabelecimentos em
  `src/context/bancoDaTrocaDeLogin.js`. Testes acrescentados: `tempoReal.test.js`, `fiscal.test.js`,
  `cacheConfigImpressao.test.js`, `usePonteLocal.test.js`, `useImpressaoLancamentos.test.js`,
  `jarvasThrottle.test.js`, `useDrenoFilaOffline.sessao.test.jsx`.
- Testes ajustados: `cacheConfigImpressao.test.js` (a sessão simulada trazia o estabelecimento em `session.user`, que
  a de verdade não traz, e por isso o defeito passava), `usePonteLocal.test.js` (guardar a cópia agora exige o token
  do estabelecimento, como no app), `AppContext.filaHidratacao.test.jsx` (o dublê da fila ganhou `prontoOffline`).

## 6. Critérios de aceite
As provas sem arquivo indicado são de `src/context/AppContext.trocaDeLogin.test.jsx`.

1. Depois de sair, tudo o que as telas leem volta ao que era antes de alguém entrar, em todos os ganchos do
   `AppContext` (os que existirem amanhã também: o teste lê a lista do módulo). Prova: "ao sair, tudo o que as
   telas leem volta ao que era antes de alguém entrar".
2. O B, novo e vazio, não vê nada do A. Prova: "o B, novo e vazio, não vê nada do A".
3. O garçom que entra depois do gerente não fica com vendas, fechamentos nem retiradas em memória, e recebe o que é
   dele. Prova: "dois logins do mesmo estabelecimento: o garçom não fica com as vendas e o financeiro do gerente".
4. O mesmo usuário que sai e entra vê tudo de novo, vindo da carga. Prova: "o mesmo usuário sai e entra de novo: a
   carga traz tudo, sem depender do que ficou em memória".
5. A carga do A que termina na tela de login, com o B logado ou no meio da carga do B não escreve na tela, na cópia
   sem internet, no fuso, no registro de erros nem no "carregando". Prova: os três testes "a carga do A que
   termina...".
6. O bloqueio de mensalidade do A não fecha a tela do B. Prova: "o bloqueio da mensalidade do A, respondido depois,
   não fecha a tela do B".
7. A análise do Jarvas para na saída, sem gravar nem encerrar aviso com o login de outra pessoa, e não deixa a pausa
   de seis horas. Prova: "a análise do Jarvas pedida pelo A fica sabendo que a pessoa saiu"; `jarvasThrottle.test.js`,
   "a pessoa sai com a análise a caminho".
8. A resposta atrasada da abertura não loga de novo quem saiu, e a sessão encerrada em outra aba no meio do login não
   deixa ninguém entrar pela metade. Prova: "quem sai enquanto a página ainda abre não é logado de novo pela resposta
   atrasada" e "a sessão encerrada em outra aba no meio do login não deixa a pessoa entrar pela metade".
9. O usuário cadastrado pelo A, gravado depois, não entra na equipe do B. Prova: "o cadastro de usuário do A que
   termina depois não entra na equipe do B".
10. Fuso, registro de erros e a resposta da emissão fiscal voltam ao começo. Prova: "fuso, registro de erros e a
    resposta da emissão fiscal voltam ao começo"; `fiscal.test.js`, "a resposta que chega depois de esquecer não fica
    guardada para o próximo".
11. O que chega ao vivo entre a saída e o login não entra na tela limpa, e o ao vivo volta com quem entra. Prova: "com
    a saída ainda a caminho do servidor, o que chega ao vivo do A não entra na tela limpa"; `tempoReal.test.js`, "pausa
    do tempo real na saída".
12. As saídas passam pelo mesmo caminho e deixam o mesmo estado: o botão, o botão sem internet, a inatividade, o teto
    de 8 horas, o Sair em outra aba e a outra aba em outro estabelecimento. Prova: os seis testes de "as quatro saídas
    passam pelo mesmo caminho".
13. Renovar o token não derruba quem está logado, e a cópia da outra aba não é apagada. Prova: "a renovação do token de
    quem está logado não derruba ninguém" e "outra aba que entrou em outro estabelecimento e já guardou a cópia dela não
    a perde".
14. Venda, comanda e nota na fila atravessam a saída e a troca, o B não as envia nem as vê, e o A as envia ao voltar,
    uma vez. Prova: "venda, comanda e nota pendentes ficam na fila, o B não as envia nem as vê, e o A as envia ao
    voltar".
15. A venda que cai por rede depois da saída entra na fila com o estabelecimento de quem a cobrou. Prova: "a venda que
    falha por rede só depois da saída entra na fila com o estabelecimento de quem a cobrou".
16. Sair no meio do envio da fila não perde nem repete a venda, e o evento dela não é gravado no outro. Prova: "sair no
    meio do envio da fila não perde nem repete a venda"; `useDrenoFilaOffline.sessao.test.jsx`, "a saída no meio de uma
    passada".
17. O fim da saída no servidor não apaga o token de quem entrou logo em seguida. Prova: "o fim da saída no servidor não
    apaga o token de quem entrou logo em seguida".
18. Reler o mesmo estabelecimento com erro, ou com cardápio, equipe, configuração e cadastro vazios, não apaga o que
    está na tela. Prova: "reler o mesmo estabelecimento com erro ou com tudo vazio não apaga o que está na tela".
19. Recarregar a página abre logado, com e sem internet, como antes, e o login não remonta nada. Prova: "recarregar a
    página com a sessão de pé abre logado, sem montar o app duas vezes", "recarregar sem internet continua abrindo com a
    cópia deste aparelho" e "o login não monta o app de novo".
20. A tela de login aparece na hora, montada uma vez, sem esperar o servidor; o usuário digitado, o erro de senha e o
    motivo da recusa da conta da plataforma continuam na tela. Prova:
    `AppContext.trocaDeLogin.telaDeLogin.test.jsx`, com a tela de login e a rota protegida de verdade.
21. Os avisos de quem saiu não aparecem para quem entrou, e o pedido que o celular lançou com o caixa na tela de login
    sai na cozinha. Prova: o mesmo arquivo, "o caixa que imprime os pedidos do Palm, na troca de quem está logado";
    `useImpressaoLancamentos.test.js`, "sair e entrar de novo na mesma aba".
22. A cópia da configuração de impressão de um estabelecimento não vale para o outro. Prova:
    `cacheConfigImpressao.test.js`.
23. O ciclo do Kora Printer para na saída: não manda o vínculo nem o cardápio de quem saiu, deixa na Ponte os pedidos
    que faltam, e a carga atrasada dos grupos não vai para a cópia do outro. Prova: `usePonteLocal.test.js`.

## 7. Edge cases
- **Sair sem internet**: a tela volta para o login, o token é apagado à mão, a fila fica com tudo guardado e a cópia do
  estabelecimento fica enquanto houver trabalho a subir.
- **Clicar em Sair e entrar de novo em um segundo**: o login espera a saída anterior terminar no servidor. Sem
  internet, a saída falha logo e o login segue.
- **Login por cima de uma sessão em uso** (não há tela que faça isso hoje): conta como saída da anterior, antes de
  ler o perfil de quem entrou.
- **A passada da fila presa num envio quando a pessoa sai**: ela termina a operação que já tinha ido, com o login de
  quem saiu, e para. O login seguinte não começa outra passada por cima dela; se ela ainda estiver presa quando a carga
  dele terminar, a fila dele sobe no reenvio de cada minuto.
- **Banco local do navegador que não responde**: a fila não é conhecida, e a cópia sem internet não é apagada na saída.
- **Sessão vencida ao abrir a página**: como ninguém usou o app nesta abertura, nada é remontado, e a cópia sem internet
  fica como antes (leva carimbo).
- **Visitante do cardápio online e página pública**: não há sessão em uso, então nada é remontado e o ao vivo não é
  pausado. O Console sai e entra como antes.
- **Primeira abertura depois desta versão, sem internet**: a cópia antiga da configuração de impressão tem o carimbo
  nulo e não vale mais. Até a primeira leitura com internet, o cupom sai com o layout padrão. A versão nova chega com
  internet, então a leitura costuma vir na mesma abertura.

## 8. Ordem segura de publicação
Só o app, sem migration e sem ordem com o banco. A aba que ficou na versão velha continua com o comportamento de
antes até ser atualizada (o aviso de versão nova já existe). Voltar atrás é voltar o deploy: nenhum formato guardado no
aparelho mudou, fora o carimbo da cópia da configuração de impressão, que a versão velha ignora e grava de novo.

## 9. Resíduos
- **`src/context/ConfigProvider.jsx`, linhas 99 a 105** (rodada 234): ligar o recebimento dos pedidos do celular grava o
  ajuste na cópia sem internet depois da resposta do banco, lendo o estabelecimento nessa hora. Se a pessoa sair e
  outro estabelecimento entrar nesse intervalo, o ajuste iria para a cópia do outro. Correção: guardar
  `const daqui = tenantIdRef.current` antes do `await` da linha 90 e só gravar com `daqui && daqui === tenantIdRef.current`.
- **Venda em curso com mais de uma gravação** (`src/features/pdv/hooks/useFinalizarPagamento.js`, depois do
  `await addSale(sale)` da linha 118, arquivo em mudança no PR 316): se a pessoa cobrar, sair e outro estabelecimento
  entrar, no mesmo endereço, antes de a venda ser confirmada, a receita, a nota e as baixas iriam com o login de quem
  entrou. Já era assim. Precisa dos três ao mesmo tempo, e só em endereço dividido entre estabelecimentos. Correção:
  guardar o estabelecimento antes do `await` e, se `tokenLocalDoEstabelecimento` disser que mudou, mandar o resto pela
  fila (`enfileirarOffline`, que agora carimba com quem cobrou). O lote de baixas recusadas (`lote`, em
  `src/features/estoque/regras/estoque.js`) é da mesma família.
- **Outro login do mesmo estabelecimento em outra aba, depois de uma saída sem internet**: esta aba continua com a tela
  de quem estava. A rodada 212 já faz a fila obedecer ao cargo do token.

## Resultado do build (2026-12-22)
- 51 testes novos. Rodados contra o código de antes (uma cópia da `main` com os testes novos): 39 falharam, pelos
  defeitos da seção 3 (os três da pausa do ao vivo e um do Jarvas, porque a função ou o parâmetro não existia; o
  defeito deles está provado no teste com o app inteiro). Os outros 12 descrevem o que já dava certo e não pode mudar.
- A própria rodada pegou um erro no meio do caminho: a primeira versão remontava a tela na recusa da conta da
  plataforma e apagava o motivo. O teste do critério 20 falhou e a marca de "em uso" passou a conferir o número da
  sessão.
- `npm run lint` limpo; `npm test` com 553 arquivos e 8398 testes verdes; `npm run build` limpo. Sem migration.
