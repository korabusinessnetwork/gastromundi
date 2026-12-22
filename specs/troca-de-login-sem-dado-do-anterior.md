# Sair e entrar de novo na mesma aba não deixa nenhum dado do anterior na tela

## 1. Escopo
Quem sai do sistema e quem entra em seguida, na mesma aba, passam a ser duas sessões de verdade: o que o
primeiro carregou some na hora da saída, e nada do que ainda estava a caminho para ele chega na tela, na cópia
sem internet, nem nos registros do segundo (o que ainda falta para isso está na seção 9). Vale para outro
estabelecimento e para outro login do mesmo estabelecimento (o garçom que entra depois do gerente). O que muda:

- **A saída monta o app do zero.** Os provedores que guardam dado do estabelecimento (sem internet,
  configuração, cardápio e estoque, comandas, caixa e a coordenação da carga) e as telas ficam dentro de
  `DadosDoEstabelecimento` (`src/context/AppContext.jsx`), cuja chave muda a cada saída. O React descarta tudo o
  que estava em memória e começa de novo. Provedor novo colocado ali dentro já nasce protegido, sem ninguém
  lembrar de zerar campo por campo.
- **O token sai do alcance de quem recarregar** (ajuste da revisão, seção 11): enquanto o servidor não confirma a
  saída, uma marca no navegador faz a página do sistema que abrir apagar o token e mostrar o login.
- **Quem sai em uma aba sai em todas, na hora** (seção 14): a outra aba da mesma pessoa vai para o login junto, com o
  que estava a caminho na fila. O cardápio público e o site da Kora não mexem no login de ninguém. A saída automática
  não derruba a aba em uso (seção 15).
- **Ninguém trabalhando vira visitante** (seção 15): com o login vencido e a renovação sem resposta, nenhum pedido sai.
  A venda vai para a fila, a fila espera intacta, e a abertura segue pela cópia do aparelho sem apagá-la.
- **O dinheiro de quem saiu não vai com o login de quem entrou** (seção 11): a venda, a receita, a nota, a saída da
  comanda e as baixas conferem de quem é o login antes de cada gravação, e o que falta vai para a fila de quem cobrou.
- **O pedido de quem saiu também não** (segundo ajuste, seção 12): a comanda nova e a mudança de comanda vão para a fila
  de quem lançou. O cadastro de produto, o tipo da categoria e os ajustes de configuração param, com o motivo.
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
- **O que não saiu no papel continua avisado** até alguém ler, para quem entrar no mesmo estabelecimento, e só para
  ele (ajuste 1 da revisão, seção 10).

## 2. Fora de escopo
- `src/features/configuracoes` (fora a aba de importar), `src/features/dashboard`, `src/features/pdv/desktop`,
  `src/features/cardapio`, `src/features/cozinha`, as telas do celular, o delivery, o estoque e o admin: são de outras
  rodadas em curso. O que só pode ser fechado neles está nos resíduos. O `ConfigProvider` e o `CatalogoProvider`
  estavam aqui e foram liberados para o ajuste da revisão.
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
  - **Os canais ao vivo só ficam ligados com alguém em uso nesta aba** (`pausarTempoReal` e `retomarTempoReal`,
    `src/lib/dados/tempoReal.js`): com o token ainda guardado, os provedores montados do zero abririam de novo os
    canais de quem saiu. Até o ajuste da revisão, a página começava com eles ligados (seção 11).
  - **Outra aba que entra em outro estabelecimento também encerra esta.** O token é um só para as abas do mesmo
    endereço, e daí em diante esta leria os dados do outro. Só com outra conta e outro estabelecimento: a renovação
    do token de quem está logado nunca derruba ninguém. Outro login do **mesmo** estabelecimento em outra aba
    continua como a rodada 212 deixou.
  - **A cópia sem internet do estabelecimento sai em toda saída**, e não só no botão (D-19), sempre com a fila vazia,
    como antes. A dos grupos de escolha e a da chave Pix seguem a mesma regra. Se a fila ainda não respondeu, a cópia fica: não dá para saber se há venda esperando. E a cópia que
    outra aba já guardou para outro estabelecimento não é apagada.
  - **A marca (cores, nome, logotipo) não é limpa na saída.** Ela é do endereço, não do login, e limpar faria a tela
    de login piscar o visual padrão. O login seguinte repinta com a do estabelecimento dele.
  - **O pedido lançado pelo celular na troca de turno do caixa ainda sai na cozinha.** O vigia da impressão marca o
    que já estava aberto uma vez por estabelecimento enquanto a página estiver aberta (`registroLancamentos.abrir`).
    Se ele começasse do zero junto com a tela, o que o garçom lançou com o caixa na tela de login passaria por
    antigo e não sairia no papel.
  - **O que a remontagem leva junto, de propósito**: a marca "a última tentativa de fechar ficou sem resposta". É do
    login que saiu, e recarregar a página já a levava. A primeira versão levava também os avisos do que não saiu no
    papel, com o mesmo argumento. Estava errado: a inatividade de 30 minutos acontece sozinha, com o caixa sem
    ninguém, e o dono decidiu em 2026-12-17 que esse aviso não some antes de alguém ler. Corrigido no ajuste 1
    (seção 10).

**Por que é intuitivo.** Ninguém vê nada novo. Quem clica em Sair cai na tela de login na hora, sem piscar; quem
entra vê só o que é dele, com o "carregando" de sempre. Não há aviso, botão nem passo a aprender. As frases novas
aparecem em casos raros e dizem o que aconteceu e o que fazer: a da saída em outra aba no meio deste login ("A sessão
foi encerrada em outra aba. Entre de novo.") e as três do ajuste da revisão, na seção 11.

## 4. O que mora fora do React
| Onde | O que guarda | Situação |
|---|---|---|
| `fusoAtual` (`src/utils/datas.js`) | fuso do estabelecimento | **corrigido**: volta ao padrão na saída, e a leitura atrasada é descartada |
| `_tenantId` (`src/lib/observabilidade.js`) | estabelecimento do registro de erros | **corrigido**: idem |
| `emissaoGuardada` (`src/features/fiscal/dados/fiscal.js`) | "a emissão de nota está ligada?", por um minuto | **corrigido**: esquecida na saída, e a resposta que estava a caminho não fica guardada |
| canais ao vivo (`src/lib/dados/tempoReal.js`) | assinaturas das tabelas, inclusive a do aviso Acabou (rodada 231) | **corrigido**: a página começa com eles desligados, e só ligam com alguém em uso nesta aba |
| `kora.cache.config_impressao.v1` (`src/features/impressao/dados/impressao.js`) | layout, endereço e CNPJ do cupom | **corrigido**: o carimbo saía de `session.user`, que não traz o estabelecimento, e era sempre nulo; agora sai do token guardado neste navegador, mesmo vencido, e o salvar que termina depois leva o carimbo de quem salvou |
| `kora.copia.gruposDeEscolha.v1` | sabores e tamanhos para o celular sem internet | já levava carimbo; **corrigido** o ciclo da Ponte, que gravava a carga atrasada com o carimbo de quem entrou |
| `kora.copia.chavePix.v1` (`src/features/caixa/dados/chavePix.js`, rodada 230) | a chave Pix, para cobrar sem internet | leva carimbo e só é lida pelo mesmo estabelecimento; **corrigido**: sai em toda saída, com a fila vazia, e de novo quando o servidor confirma a saída, se uma leitura atrasada a guardou nesse intervalo. A cobrança Pix não ouve nada ao vivo e não guarda mais nada |
| `registroLancamentos` (`src/features/impressao/regras/lancamentos.js`) | ids dos lançamentos já impressos | só ids, continua do aparelho; ganhou a marca de abertura por estabelecimento |
| `avisosDaImpressao` (`src/features/impressao/regras/avisosGuardados.js`, ajuste 1) | o aviso fixo do pedido que não saiu na cozinha (a comanda e o motivo) | por estabelecimento: atravessa a saída e só aparece para quem entra no mesmo; sai no "Entendi" ou ao recarregar a página |
| `memoriaDaPonte` (`src/features/ponte/regras/memoriaDaPonte.js`, ajuste 1) | o que não saiu no Kora Printer, o que já foi conferido, o ciclo em andamento, os ids dos pedidos já gravados e de quem o Kora Printer disse ser | os dois primeiros por estabelecimento; os outros são do computador, como o Kora Printer |
| `kora.snapshot.bootstrap.v1` | cardápio, comandas e caixa para abrir sem internet | leva carimbo e só é lida pelo mesmo estabelecimento; **corrigida** a gravação atrasada, e agora sai em toda saída |
| `kora.fila.pending.v1` (IndexedDB `kora.offline`) | trabalho sem internet | cada operação leva o carimbo; **corrigido** o carimbo da que entra depois da saída |
| `kora_session` (sessionStorage) | quem está logado nesta aba | sai em toda saída, como antes |
| token do Supabase (`sb-...-auth-token`) | a sessão do servidor | sai quando o servidor confirma a saída (apagado à mão se ele não confirma); **corrigido**: enquanto isso, a marca abaixo o invalida para quem abrir o sistema, e quando ele some as outras abas saem junto (seção 14) |
| `kora.saida.v1` (`src/utils/session.js`, ajuste da revisão) | a marca de que alguém clicou em Sair e o servidor ainda não respondeu | não diz quem nem de onde; tira do sistema, na hora, as outras abas; sai quando o servidor responde ou quando alguém entra. O cardápio público e o site da Kora não a leem |
| `kora.atividade.v1` (`src/utils/session.js`, segundo ajuste depois da integração) | a hora do último uso de cada aba, com a conta de quem está nela | sem dado de negócio; cada aba tira a sua na saída, e a de mais de 30 minutos some na anotação seguinte |
| `kora_aba` (sessionStorage) | o número da última carga da página nesta aba | só serve para a carga seguinte tirar a anotação dela |
| `jarvas_ultima_analise:<estabelecimento>` | hora da última análise | já tem o estabelecimento no nome |
| `kora_branding_v1` | marca do endereço | carimbada pelo endereço; fica (decisão acima) |
| `lote` (`src/features/estoque/regras/estoque.js`) | baixas recusadas da venda em curso | abre e fecha na mesma venda; ver resíduos |
| `prontoEmCache`, `reenviosEmAberto`, `sequenciaImpressao` (`src/features/ponte/dados/ponte.js`) | estado do Kora Printer deste computador | do aparelho, fica |
| `gm:impressao:aparelho-imprime`, `kora.aparelho.id`, `kora.delivery.avisos` | este aparelho imprime, id do aparelho, som do delivery | do aparelho, fica |
| `kora_attempts<usuário>` | tentativas de senha | contador por usuário digitado, sem dado de negócio, fica |
| `kora.delivery.dispositivo:<loja>`, a sacola `kora.delivery.sacola.<loja>` | o id anônimo do aparelho e a sacola do cliente do cardápio online | não é do login do sistema; tem a loja no nome, fica |
| `kora.delivery.entrega` (`CHAVE_ENTREGA`, `src/features/delivery/regras/deliveryDispositivo.js`) | nome, telefone e endereço que o cliente do cardápio online digitou da última vez | **uma chave só para todas as lojas do mesmo endereço**, sem o estabelecimento no nome. Fica: é do cliente e do aparelho dele, preenche o formulário dele mesmo, e o arquivo é da rodada 232 |
| `kora.delivery.dispositivo` (sem a loja) | o id antigo, de antes da chave por loja | só é lido, como valor inicial de cada loja; ninguém grava mais nele, fica |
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
- Ajuste 1: `src/features/impressao/regras/avisosGuardados.js` e `src/features/ponte/regras/memoriaDaPonte.js` (novos),
  `src/components/shared/PonteLocalBridge.jsx`, `src/context/CaixaProvider.jsx`, `src/context/ComandasProvider.jsx`,
  com os testes novos `src/context/AppContext.trocaDeLogin.ponte.test.jsx`, `avisosGuardados.test.js` e
  `memoriaDaPonte.test.js`
- Ajuste da revisão: `src/utils/session.js`, `src/context/SessaoProvider.jsx`, `src/lib/dados/tempoReal.js`,
  `src/context/useRegistrosDaqui.js` (novo, os registros que conferem de quem é a aba, usados pelo caixa, pelas comandas
  e pelo catálogo), `src/context/OfflineProvider.jsx`, `CaixaProvider.jsx`, `ComandasProvider.jsx`,
  `CatalogoProvider.jsx`, `ConfigProvider.jsx` e `gravarConfig.js`, `src/lib/observabilidade.js`,
  `src/features/pdv/hooks/useFinalizarPagamento.js` (o PR 316 mexe no mesmo arquivo: no bloco da nota, ficam as linhas
  dele com as duas conferências de `aindaComQuemPediu` em volta de `emissaoFiscalLigada`),
  `src/features/importacao/dados` e `regras/sessaoMudou.js` (novo),
  `src/features/configuracoes/desktop/ImportarExportarTab.jsx`, `src/features/impressao/dados/impressao.js`,
  `src/hooks/usePonteLocal.js`, `src/features/ponte/regras/memoriaDaPonte.js`. Testes novos: `sessaoMudou.test.js` e
  `ImportarExportarTab.test.jsx`; os outros foram acrescentados nos arquivos que já existiam. Testes ajustados porque o
  ao vivo agora começa desligado: `tempoReal.test.js`, `AppContext.vitrineSemTempoReal.test.jsx`,
  `CatalogoProvider.acabou.test.jsx`, `ProvedorPedidosDelivery.test.jsx` e
  `src/features/delivery/hooks/pedidosAoVivo.test.jsx` (só o preparo do teste, fora do território desta rodada). O dublê
  do contexto, `src/test/mockApp.jsx`, ganhou as duas perguntas.
- Segundo ajuste da revisão: `src/context/ComandasProvider.jsx` (`addPending` e `updatePending`), `CatalogoProvider.jsx`
  (`addProduct` e `setCategoriaGrupo`), `ConfigProvider.jsx`, `CaixaProvider.jsx` e `gravarConfig.js` (todo ajuste de
  configuração), `SessaoProvider.jsx` (`addUser` e a cópia que volta no fim da saída) e `sessaoMudou.js` (novo, a frase de
  quando a gravação não foi feita). Teste novo: `src/context/AppContext.trocaDeLogin.gravacoes.test.jsx`.
  `ConfigProvider.primeirosPassos.test.jsx` ganhou o dublê do `useOffline`, que o provedor passou a ler.
- Ajuste depois da integração (seção 14): `src/context/SessaoProvider.jsx`, `src/context/OfflineProvider.jsx`,
  `src/utils/session.js`, `src/features/sessao/regras/paginaSemLogin.js` e `servidorNaoRespondeu.js` (novos, com teste).
  Teste novo: `src/context/AppContext.trocaDeLogin.outrasAbas.test.jsx`. Testes acrescentados em `session.test.js` e
  `AppContext.loginBloqueio.test.jsx`. Em `bancoDaTrocaDeLogin.js`, a renovação sem internet passou a devolver o erro que a
  biblioteca devolve de verdade.
- Segundo ajuste depois da integração (seção 15): `src/features/sessao/dados/auth.js` (`naoPedirComoVisitante`),
  `src/features/sessao/hooks/useInatividade.js` (novo), `src/utils/session.js`, `src/context/SessaoProvider.jsx` e
  `src/context/OfflineProvider.jsx`. Testes novos: `pedidoSemLogin.test.js` (com o supabase-js de verdade) e
  `useInatividade.test.jsx`. Testes acrescentados em `AppContext.trocaDeLogin.outrasAbas.test.jsx` e `session.test.js`. Em
  `bancoDaTrocaDeLogin.js`, o pedido passou a perguntar a sessão antes de sair, como a biblioteca faz, e a renovação troca o
  token; por isso um teste de `AppContext.trocaDeLogin.test.jsx` renova o login em vez de só dar o aviso.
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
21. Os avisos de quem saiu não aparecem na tela de login nem para quem entrou em outro estabelecimento (no mesmo, ver o
    critério 24), e o pedido que o celular lançou com o caixa na tela de login sai na cozinha. Prova: o mesmo arquivo, "o caixa que imprime os pedidos do Palm, na troca de quem está logado";
    `useImpressaoLancamentos.test.js`, "sair e entrar de novo na mesma aba".
22. A cópia da configuração de impressão de um estabelecimento não vale para o outro. Prova:
    `cacheConfigImpressao.test.js`.
23. O ciclo do Kora Printer para na saída: não manda o vínculo nem o cardápio de quem saiu, deixa na Ponte os pedidos
    que faltam, e a carga atrasada dos grupos não vai para a cópia do outro. Prova: `usePonteLocal.test.js`.

Do ajuste 1 da revisão (o porquê de cada um está na seção 10):

24. O pedido que não saiu na cozinha continua avisado quando alguém volta ao mesmo estabelecimento, depois da
    inatividade ou do Sair, inclusive se a impressão só falhou depois da saída, e não é impresso de novo. Some no
    "Entendi", e não volta no login seguinte. O outro estabelecimento não vê. Prova:
    `AppContext.trocaDeLogin.telaDeLogin.test.jsx`, "o pedido que não saiu na cozinha continua avisado quando o mesmo
    gerente volta depois da inatividade", "o aviso é do estabelecimento: o B não vê, e quem entra no A depois dele vê" e
    "a impressão que falha só depois da saída avisa quem voltar no A, e não o B";
    `ImpressaoLancamentosBridge.test.jsx`; `avisosGuardados.test.js`.
25. O mesmo para "1 impressão não saiu na impressora", do Kora Printer, e o que alguém já foi conferir não volta a avisar.
    Prova: `AppContext.trocaDeLogin.ponte.test.jsx`, "o que não saiu no papel, na troca de quem está logado";
    `memoriaDaPonte.test.js`.
26. Sair com um pedido do celular ainda sendo gravado e entrar de novo grava e imprime o pedido uma vez só, na comanda
    aberta e na comanda nova, mesmo que a confirmação ao Kora Printer se perca. Prova: o mesmo arquivo, "sair com o
    pedido do celular ainda sendo gravado".
27. O pedido do celular que o Kora Printer ainda guarda para o A não é gravado no B, nem enquanto o Kora Printer não
    trocou de dono. Prova: o mesmo arquivo, "o B entra com o pedido do A ainda a caminho: nada do A é gravado no B, nem
    com a Ponte ainda do A".
28. A venda, a comanda nova e a retirada do caixa do A, confirmadas só depois de o B entrar, não deixam evento nem
    atividade no B; se quem entrou foi o A de novo, deixam no A. Prova: `AppContext.trocaDeLogin.test.jsx`, os três testes
    "confirmada só depois de o B entrar não deixa registro no B; com o A de volta, deixa no A".

Do ajuste da revisão (o porquê de cada um está na seção 11):

29. Recarregar a página, fechar a aba e abrir outra, ou recarregar outra aba da mesma pessoa enquanto o servidor não
    confirma a saída mostra o login, sem o token de quem saiu, e o próximo entra normalmente. O pedido de saída continua
    valendo em todos os aparelhos. Prova: "recarregar no meio da saída não devolve a sessão" (cinco testes);
    `session.test.js`, "saída que ainda espera o servidor".
30. A aba parada na tela de login não recebe nada do que é de quem entrou em outra aba (comandas, vendas, estoque e o
    aviso Acabou), nem mostra a quem entrar depois ali. Prova: "a aba parada no login não recebe o que é de quem entrou em
    outra aba, nem mostra a quem entrar depois"; `tempoReal.test.js`, "começa desligado";
    `AppContext.vitrineSemTempoReal.test.jsx`, "o login feito em outra aba não abre canal nenhum nesta".
31. Recarregar logado liga o ao vivo de novo, com internet, sem internet (quando ela volta) e quando a leitura do cadastro
    falhou. O login recusado o deixa desligado. Prova: "recarregar logado liga o ao vivo de novo..." e "o login recusado
    não deixa o ao vivo ligado na tela de login".
32. A saída de quem ainda não chegou a usar o app também limpa o que já tinha chegado ao vivo, e a recusa sem nada
    recebido continua mostrando o motivo. Prova: "sair antes de a pessoa chegar a usar o app também limpa o que chegou ao
    vivo"; critério 20.
33. Sair e o B entrar em qualquer ponto da cobrança do A (a leitura do caixa, a gravação da venda, a da receita, a
    pergunta da nota, a saída da comanda, a baixa do estoque) não grava nada no B, a não ser o evento descrito na seção 9.
    Quando o A volta, venda, receitas, comanda e baixas estão no A uma vez só, e a nota só é pedida com o login do A.
    Prova: "o dinheiro do A não entra no caixa do B", seis testes, com a cobrança de verdade.
34. A retirada do A não é gravada no B nem na fila, e a função devolve o motivo. **Depois da saída ninguém o lê**: a tela
    que pediu já foi desmontada, e quem volta não é avisado (seção 9). Prova: "a retirada do caixa do A não é
    gravada no B, e a tela recebe o motivo" (o teste lê a resposta da função, e não a tela). E quando quem entra é o garçom do mesmo estabelecimento, a venda já paga
    espera na fila em vez de ser recusada com o login dele, e sobe quando o gerente volta. Prova: "o garçom do mesmo
    estabelecimento entra no meio...".
35. A importação de clientes, produtos e estoque para na primeira gravação depois da mudança de sessão, e o resultado traz
    quantos entraram e que parou porque a sessão mudou. **Depois da saída ninguém vê esse resultado**, pelo mesmo motivo do
    critério 34 (seção 9). Sem ninguém sair, importa tudo. Prova: `sessaoMudou.test.js` e
    `ImportarExportarTab.test.jsx`.
36. Sem internet e com o login vencido, o papel sai com a configuração guardada do estabelecimento, e sem token nenhum ela
    não vale. Prova: `cacheConfigImpressao.test.js`, "sem internet e com o login vencido...".
37. O pedido do celular guardado para o A não é gravado no B quando o Kora Printer não diz de quem é nem aceita o vínculo.
    A falha passageira no mesmo estabelecimento não segura pedido, inclusive depois de sair e entrar. Prova:
    `AppContext.trocaDeLogin.ponte.test.jsx`, "o Kora Printer que não diz de quem é".
38. O login em que a leitura do cadastro falhou não deixa o token guardado e fala da internet; a conta desativada continua
    com a frase dela. Prova: "o login que não conseguiu ler o cadastro".
39. A aba do A aberta com o token do B no navegador (sem internet com o token válido ou vencido, e com internet) vai para o
    login, sem os dados do B na tela, sem avisar o servidor e sem apagar o token nem a cópia do B, mesmo com o teto de 8
    horas vencido. O mesmo usuário, sem internet e com o token vencido, continua abrindo. Prova: "abrir a aba com o token
    de outra conta no navegador".
40. Ligar os pedidos do celular no A, confirmado com o B logado, não muda a cópia do B; e a falha do A nesse momento sobe
    com a etiqueta do A. Prova: "ligar o recebimento dos pedidos no A..." e "a falha do A que chega com o B logado...";
    `observabilidade.test.js`, "sobe com a etiqueta de quem é a falha".
41. A cópia da chave Pix sai na saída, e fica enquanto houver trabalho na fila. Prova: "a cópia da chave Pix sai na
    saída...".

Do segundo ajuste da revisão (o porquê de cada um está na seção 12). As provas são de
`src/context/AppContext.trocaDeLogin.gravacoes.test.jsx`, com o lançamento do celular e o do computador de verdade:

42. Sair e o B entrar enquanto o lançamento lê a comanda não grava comanda nem item no B (a atividade é o resíduo da seção
    9). O pedido espera na fila do A e sobe uma vez quando ele volta. Vale para a comanda nova, para a que outro aparelho já
    tinha aberto, e para quando ninguém entra depois. Prova: "o pedido do A não entra nas comandas do B".
43. Com o garçom do mesmo estabelecimento entrando no meio, o pedido do gerente sobe na hora, uma vez, com o nome de quem
    lançou. Sem ninguém sair, o pedido vai direto ao banco, como antes. Prova: os dois testes com esses nomes.
44. A segunda de duas gravações seguidas (tirar da comanda de origem o que foi para outra, por exemplo) não se perde: vai
    para a fila. Prova: "a mudança em duas gravações não perde a segunda...".
45. O resto de uma lista de produtos, o tipo de uma categoria, os meios de pagamento e o fechamento no banco sem a função
    não são gravados no B, e a função devolve o motivo (que, depois da saída, ninguém lê: seção 9). A conta de acesso do funcionário cadastrado no A não é pedida com
    o login do B. Prova: "o cadastro e o ajuste do A não são gravados no B".
46. A leitura da chave Pix que chega com a saída a caminho do servidor não deixa a cópia no navegador, e a cópia que outra
    aba guardou para outro estabelecimento nesse intervalo fica. Prova: "a cópia da chave Pix não volta depois da saída".

## 7. Edge cases
- **Sair sem internet**: a tela volta para o login, o token é apagado à mão, a fila fica com tudo guardado e a cópia do
  estabelecimento fica enquanto houver trabalho a subir. As outras abas do sistema vão para o login junto.
- **Clicar em Sair e entrar de novo em um segundo**: o login espera a saída anterior terminar no servidor. Sem
  internet, a saída falha logo e o login segue.
- **Sair com o pedido sendo lançado**: ele espera na fila e sobe sozinho quando alguém do mesmo estabelecimento está logado
  ("Enviando 1 pedido guardado..."). O outro estabelecimento não o vê nem o envia.
- **Recarregar ou fechar a página no meio da saída**: a página do sistema que abre apaga o token e mostra o login. O pedido de saída
  já tinha ido ao servidor no clique, e vale em todos os aparelhos. Se ele não chegou (o link do provedor caiu), vale o
  mesmo da saída sem internet: some deste navegador, e os outros aparelhos do mesmo usuário continuam logados.
- **Recarregar uma aba com o login de outra conta feito em outra aba**: esta aba vai para a tela de login, com ou sem
  internet, e o login da outra continua de pé. Com internet, antes, ela virava a outra conta calada. Vale também para
  outra conta do mesmo estabelecimento.
- **Login por cima de uma sessão em uso** (não há tela que faça isso hoje): conta como saída da anterior, antes de
  ler o perfil de quem entrou.
- **A passada da fila presa num envio quando a pessoa sai**: ela termina a operação que já tinha ido, com o login de
  quem saiu, e para. O login seguinte não começa outra passada por cima dela; se ela ainda estiver presa quando a carga
  dele terminar, a fila dele sobe no reenvio de cada minuto.
- **Banco local do navegador que não responde**: a fila não é conhecida, e a cópia sem internet não é apagada na saída.
- **Teto de 8 horas vencido ao abrir a página**: a sessão desta aba já não vale na primeira pintura, ninguém chegou a
  usar o app nesta abertura, nada é remontado, e a cópia sem internet fica como antes (leva carimbo).
- **Sessão desta aba ainda de pé, mas só ela**: o login do servidor morreu (com internet, sem token) ou a conta foi
  desativada. A página abre já com a pessoa logada enquanto pergunta ao servidor, então a resposta conta como uma saída
  de verdade: monta os provedores do zero, deixa o ao vivo desligado até o login seguinte e apaga a cópia sem internet, se
  a fila já foi lida e está vazia.
- **Visitante do cardápio online e página pública**: não há sessão em uso, então nada é remontado e o ao vivo nunca liga,
  nem quando alguém entra em outra aba. Desde a seção 14 vale também para quem abre o cardápio com o login do sistema no
  navegador: a página não abre a sessão, não conta a inatividade e não encerra nada. O Console sai e entra como antes.
- **Recarregar com a internet do provedor caída e o login vencido**: o PDV abre com a cópia do aparelho, depois de cerca de
  35 segundos de "Conectando" (o tempo em que a biblioteca do Supabase insiste na renovação, mais as tentativas de leitura).
  Se é o servidor de login que está fora do ar, e não a internet, é igual: o banco não é lido, porque responderia a um
  visitante (seção 15). Quando o login é renovado, a fila sobe e a tela relê o banco sozinha.
- **A internet volta e o login ainda não foi renovado** (até uns dois minutos, porque a biblioteca guarda a falha por 60
  segundos): a venda e o pedido vão para a fila com o carimbo, a fila espera, e o que não tem fila diz que faltou internet.
- **A outra aba congelada pelo navegador**, que não recebe o aviso da saída: ela ainda parece logada, mas a venda e o pedido
  vão para a fila com o carimbo, e o que não tem fila diz que a sessão mudou. Tudo sobe quando alguém entra.
- **Abrir o cardápio público com uma saída pela metade**: nada muda. A marca espera a próxima página do sistema.
- **Primeira abertura depois desta versão, sem internet**: a cópia antiga da configuração de impressão tem o carimbo
  nulo e não vale mais. Até a primeira leitura com internet, o cupom sai com o layout padrão. A versão nova chega com
  internet, então a leitura costuma vir na mesma abertura.

## 8. Ordem segura de publicação
Só o app, sem migration e sem ordem com o banco. A aba que ficou na versão velha continua com o comportamento de
antes até ser atualizada (o aviso de versão nova já existe). Voltar atrás é voltar o deploy: nenhum formato guardado no
aparelho mudou, fora o carimbo da cópia da configuração de impressão, que a versão velha ignora e grava de novo. A marca
de saída é uma chave nova, que a versão velha não lê.

## 9. Resíduos
O que ainda acontece, com a correção. Todos, menos os dez últimos, pedem a mesma coincidência: a pessoa sai enquanto o
banco ainda responde e, para algo chegar ao B, ele entra no mesmo endereço antes da resposta. A lista saiu de uma varredura
por script, no segundo ajuste, das funções do sistema do estabelecimento que gravam depois de esperar uma resposta. Ela lê a
ordem das chamadas no código: ajuda a achar, e não prova que não há outra. O Console, o site e `src/features/admin` ficaram
de fora.

- **Gravações em sequência que o banco recusa.** As opções de escolha do produto e do combo (`salvarGrupos`,
  `src/features/cardapio/dados/gruposEscolha.js`), a ficha, os extras e os grupos do delivery (`ModalProduto`,
  `GrupoEditor`, `NovoGrupoExtrasInline`), a contagem de estoque do celular e a devolução ao estoque no cancelamento de uma
  venda seguem com o login do B, e nada entra nele: o gatilho `referencia_do_mesmo_estabelecimento` (20270208) e as funções
  do estoque recusam o que aponta para produto ou grupo do A, e a configuração do delivery (as faixas de taxa, a abertura
  pelo horário) leva escrito o estabelecimento de quem pediu, que a regra de isolamento confere. O que sobra é o trabalho do
  A pela metade: o produto pode ficar sem as opções, que são apagadas antes de gravar de novo, e o estoque da venda
  cancelada não volta. Correção: perguntar `aindaComQuemPediu()` antes de cada passo e, na devolução, deixar o aviso para o
  mesmo estabelecimento ler (`criarAvisosGuardados`).
- **O funcionário cadastrado na hora da troca fica sem a conta de acesso.** O cadastro está no A, e a conta não é criada em
  lugar nenhum. Quem volta exclui o cadastro e faz de novo. A troca de senha não tem o problema: a função confere o
  estabelecimento do funcionário.
- **O papel da cozinha do pedido lançado no computador** (`src/features/pdv/hooks/usePdv.js`) depois da troca usa as
  impressoras e a chave "Imprimir ao lançar" de quem entrou, ou o padrão de fábrica se ninguém entrou. Ele pode não sair, sem
  aviso: o lançamento é marcado em `registroLancamentos` antes de imprimir, então, quando o pedido sobe da fila, este
  computador o considera impresso. O pedido sobe para o A de qualquer jeito. Correção: marcar e imprimir só com
  `aindaNesteEstabelecimento()`, para o vigia imprimir quando a comanda do A chegar da fila.
- **O evento da receita e o da nota.** `criarLancamento` (`src/features/financeiro/dados/financeiro.js`) e
  `emitirDocumentoFiscal` (`src/features/fiscal/dados/fiscal.js`) registram o evento do Jarvas depois da resposta, dentro
  da própria função: a receita e a nota vão para o lugar certo, e o evento (valor, comanda e quem cobrou) fica com quem
  entrou. O critério 33 deixa isso escrito no teste. Correção: quem registra é quem chama, com `useRegistrosDaqui`.
- **Evento e atividade nas outras telas que esperam o banco.** O lançamento de pedido (`useMobilePage`, `usePdv`), a
  transferência de itens, o cancelamento de comanda, o cadastro de produtos e de categorias, `src/features/pdv/desktop`,
  `src/features/cozinha`, `useAcabou` (rodada 231), delivery, financeiro, mesas e delivery nas Configurações do celular, e
  `src/features/clientes/dados/clientes.js`. No registro de atividades do B aparece, por exemplo, "Itens lançados na Comanda
  55", com o valor e o nome de quem lançou no A. Mesma correção. O alerta de baixas recusadas de uma venda (`lote`, em
  `src/features/estoque/regras/estoque.js`) sai com o login da hora em que a venda termina.
- **A comanda que termina pela fila** não deixa o evento "pedido aberto", como já era no lançamento sem internet.
- **A venda que termina pela fila** não libera a reserva da mesa nem deixa a atividade "comanda finalizada", e o alerta
  de estoque baixo daquela baixa não é criado. O dinheiro, a nota, a comanda e o estoque sobem.
- **Os caminhos de reserva para banco sem as funções** do cancelamento (venda, comanda e item) e do ajuste de estoque não
  conferem entre uma gravação e outra. O banco de produção tem as funções. Os do caixa e o dos itens da comanda passaram a
  conferir no segundo ajuste.
- **A importação parada e a retirada que não foi gravada não avisam quem volta** (e, com elas, o produto, o tipo da
  categoria e o ajuste do critério 45). A função devolve o motivo certo, mas a saída já desmontou a tela que o mostraria, e
  quem entra de novo não fica sabendo que a planilha entrou pela metade ou que a retirada não consta no caixa. Correção
  sugerida: guardar o aviso por estabelecimento fora da tela, com `criarAvisosGuardados`
  (`src/features/impressao/regras/avisosGuardados.js`), como o do pedido que não saiu na cozinha, até alguém tocar em
  "Entendi".
- **Falha registrada fora do caixa, das comandas e do catálogo** (configuração, equipe, delivery, a fila) ainda sobe com a
  etiqueta de quem está na aba na hora.
- **Recarregar a página antes de o servidor confirmar a saída**, com a cópia da chave Pix já guardada de novo pela leitura
  atrasada: ela fica no navegador, com o carimbo do A, e só o A a lê. Sai na próxima saída dele.
- **Duas abas no meio da mesma saída**: se alguém clica em Sair em uma aba, o servidor demora, e outra pessoa entra em
  outra aba do mesmo navegador antes da resposta, o fim da saída apaga o token novo, e quem entrou volta à tela de login.
  Já era assim. Nada fica exposto, e o que ela tiver feito nesse intervalo está no banco ou na fila: é preciso entrar de novo.
- **A aba que passou das 8 horas e saiu sozinha, com outra da mesma conta em uso, entra sem senha se for recarregada.** O
  token continua no navegador, porque é o da outra. É o mesmo que abrir uma aba nova ao lado dela, como sempre foi.
- **A primeira gravação fora do minuto da falha espera a biblioteca tentar renovar** (até uns 25 segundos) antes de ir para a
  fila, com a internet caída e o login vencido. Já era assim. As seguintes vão na hora. Correção sugerida: não esperar mais de
  dois segundos por uma renovação que acabou de falhar.
- **Abrir sem internet com o login ainda valendo** não mostra o aviso da seção 16 quando a internet volta: a tela fica com a
  cópia até alguém recarregar, como sempre foi. As comandas são relidas ao voltar para o app.
- **O cadastro desativado com a página aberta** segue na tela até a próxima renovação do login, de até uma hora (seção 18). O
  banco não aceita nada dele nesse meio tempo, mas alterar uma comanda volta sem erro. Hoje a tela de Usuários exclui a conta.
- **Aberto pela cópia, os relatórios, o Dashboard, o Financeiro e o pagamento de entregador** ainda somam só o que foi vendido
  depois de abrir. O aviso da seção 16 diz para recarregar, e o pagamento é recusado com "Não há dinheiro suficiente na gaveta".
  O caixa, a retirada e o Saldo do dia já pedem para recarregar (seção 17). Correção: a mesma pergunta (`faltamVendas`).
- **A leitura das vendas que cai sozinha por falta de internet, com o resto carregado**, só aparece ao fechar o caixa, na
  retirada e no Saldo do dia (seção 18). Correção: contar como parte que não carregou (`partesQueNaoCarregaram`).
- **Recarregar com vendas ainda por subir** mostra a lista sem elas por alguns segundos, até subirem, como sempre foi.
- **Uma terceira conta trabalhando em outra aba** vai ao login quando a aba de outra pessoa tranca o aparelho (critérios 76 e 77), também sem
  internet.
- **O teto de 8 horas com duas abas da mesma conta sempre em uso** tira uma aba de cada vez, e recarregar a que saiu entra sem
  senha, porque o login é o da outra. O que tranca o aparelho no fim do dia é a falta de uso de 30 minutos, que vale para todas.
- **O aparelho que dormiu além das 8 horas** segue com a pessoa na tela até o cronômetro andar, como sempre foi. O que ela
  fizer é dela, e nada sai como visitante (seção 16).
- **O teto de 8 horas vencido com a internet caída**: a página vai para o login, mas o token continua guardado, porque a
  saída no servidor só é pedida com a sessão renovada. Recarregar com a internet de volta entra sem senha, com 8 horas
  novas, como já acontece ao abrir uma aba nova. Já era assim. Correção sugerida: pedir a saída também nesse caminho.
- **Reabrir sem internet uma aba cujo token já foi apagado** (fechada antes de alguém sair em outra aba e trazida de volta
  pelo navegador, ou recarregada depois da saída automática de outra conta): ela abre com a pessoa e sem cardápio, e um item avulso cobrado ali entra na fila sem carimbo, porque nada
  no navegador diz de qual estabelecimento é. Já era assim. Correção: ir para o login também ali. Ficou de fora porque muda a
  abertura sem internet, em que este ajuste não devia mexer.
- **Aviso fixo do layout do computador** (`src/pages/desktop/DesktopLayout.jsx`, linha 34: o fiado que não entrou na conta,
  por exemplo): some com a tela na saída, inclusive pela inatividade. Já era assim antes desta rodada, porque o layout sai
  quando a rota vira a tela de login. O mesmo guardado por estabelecimento (`criarAvisosGuardados`) resolve.
- **Recarregar a página** continua levando os avisos do que não saiu no papel, como sempre levou.
- **Outro login do mesmo estabelecimento em outra aba**: esta aba continua com a tela de quem estava, até alguém
  recarregar ou ela sair, o que não encerra mais a outra (seção 14). A rodada 212 já faz a fila obedecer ao cargo do token.

## 10. Ajuste 1 da revisão (2026-12-22)
O revisor independente provou dois retrocessos e apontou um registro no estabelecimento errado e dois trechos do spec que
não batiam com o código. Os cinco pontos foram confirmados, e os testes novos falharam antes da correção.

- **O aviso do que não saiu no papel sumia com a remontagem (importante).** O pedido já contava como impresso, então não
  saía de novo, e ninguém ficava sabendo que a cozinha não recebeu. Agora o aviso fixo do vigia mora em
  `avisosDaImpressao`, e o do Kora Printer (o que falhou, a última fila conhecida e o que já foi conferido) em
  `memoriaDaPonte`, os dois por estabelecimento e fora da árvore remontada.
  - **Decisão: mostrar o aviso, e não imprimir de novo sozinho.** Alguém pode já ter levado o pedido à cozinha de outro
    jeito, e um segundo papel vira prato em dobro.
  - **Decisão: na tela de login o aviso não aparece.** Ali não há estabelecimento em uso, e a tela pode ser do próximo.
    Antes da rodada aparecia. Quando alguém do mesmo estabelecimento entra, o do pedido volta na hora, antes de a carga
    terminar, e o do Kora Printer volta no primeiro ciclo dele, em poucos segundos (e, como antes, sai da conta sozinho
    depois de duas horas).
  - **Decisão: vale para qualquer login do mesmo estabelecimento**, e não só para quem saiu: quem está no caixa agora é
    quem pode resolver, e o texto só diz a comanda e o motivo.
- **O pedido do celular era lançado duas vezes** se a pessoa saísse e entrasse com a gravação a caminho. A marca do ciclo
  em andamento e os pedidos já gravados foram para `memoriaDaPonte`.
  - **Decisão: do computador, e não por estabelecimento**, como o revisor deixou em aberto. O Kora Printer é um só, e era
    assim antes da rodada. Por estabelecimento, o ciclo do B começaria com o do A no meio de uma gravação.
  - Montando este teste apareceu um caso que já existia antes da rodada: se o Kora Printer não aceitar o vínculo do B na
    hora, ele ainda guarda os pedidos do A, e o ciclo do B os gravava no B (o caso em que ele nem diz de quem é está na
    seção 11). Agora o ciclo para ali e tenta de novo em 5
    segundos. Quando o vínculo troca, o próprio Kora Printer joga fora o que era do anterior, como sempre fez.
- **O evento da venda confirmada depois da troca ia para o B.** `OfflineProvider`, que já sabia de quem é o trabalho a
  caminho, passou a responder `aindaNesteEstabelecimento()`. O `CaixaProvider` pergunta antes de **todo** evento e toda
  atividade dele, e o `ComandasProvider` antes do "pedido aberto". A revisão pediu só a venda e a comanda; o resto do
  caixa (retirada, abertura, fechamento, cancelamento) tinha a mesma forma, com valor e motivo no texto, e a correção é a
  mesma linha. O evento de quem saiu não é regravado depois: o Jarvas fica sem ele, e a venda está no banco.
- **Spec**: a tabela da seção 4 (`kora.delivery.entrega` é uma chave só para todas as lojas) e a seção 7 (os dois casos de
  sessão morta na abertura).

**Por que é intuitivo.** Não há tela nova. Quem volta da inatividade encontra o mesmo aviso, no mesmo lugar e com o mesmo
"Entendi", em vez de descobrir pela reclamação do cliente que a cozinha não recebeu o pedido.

## 11. Ajuste da revisão (2026-12-22)
Um verificador independente reproduziu dez pontos na branch de integração, com as rodadas 230 a 235 juntas. Todos foram
conferidos no código de agora e confirmados, cada um com um teste que falhou antes da correção.

- **Recarregar no meio da saída devolvia a sessão sem senha (médio).** O token só saía do navegador com a resposta do
  servidor, até 20 segundos depois do clique. Agora a saída deixa uma marca (`kora.saida.v1`), e a página que abre com ela
  apaga o token e mostra o login já na primeira pintura.
  - **Decisão: a marca, e não apagar o token no clique.** Quem avisa o servidor é a biblioteca do Supabase, com o token
    guardado: ela renova o vencido antes de pedir a saída em todos os aparelhos. Sem o token no lugar, a saída de um login
    vencido não valeria nos outros aparelhos.
  - **Decisão: quem marca é o aviso ao servidor (`sairNoServidor`), e não todo `encerrarSessao`.** A saída porque outra aba
    entrou com outra conta não avisa ninguém, e a marca apagaria o login dela na abertura seguinte.
  - **Decisão: a página que abre não tira a marca.** Ela fica até alguém entrar, para o token não voltar a valer se uma
    renovação que já estava a caminho o gravar de novo.
- **A aba parada no login ouvia quem entrava em outra aba (médio).** O ao vivo começava ligado, e o token é um só para
  todas as abas. Agora começa desligado e só liga quando há alguém em uso nesta: na abertura que achou a pessoa, com ou sem
  internet, e no login com o cadastro aceito. O evento que o canal ainda entregue depois de fechado é descartado. O canal
  do Acabou usa a mesma porta e ficou coberto. A cobrança Pix foi conferida: lê a chave a cada cobrança, compara com o
  estabelecimento da tela e não ouve nada ao vivo.
  - Encerrar sem ninguém em uso continua sem montar a tela do zero, para a recusa da conta da plataforma mostrar o motivo.
    A exceção é quando algo já chegou ao vivo. O teste disso mostrou que a conta recusada na mesma pintura em que a equipe
    carregava voltava a ficar logada na tela até o servidor responder; corrigido junto.
- **Venda e retirada do A gravadas no B (médio).** A cobrança lê o caixa antes de gravar, e a troca de login cabia nessa
  espera e em cada uma das seguintes. Agora cada gravação pergunta na hora se o login guardado ainda é o de quem pediu
  (`aindaComQuemPediu()`, em `useOffline`). A venda, a receita, a nota, a saída da comanda e as baixas vão para a fila com
  o carimbo de quem cobrou. Com outro estabelecimento na aba, a liberação da mesa e a atividade não são feitas.
  - **Decisão: a pergunta é mais estreita do que a pedida.** A revisão pediu `aindaNesteEstabelecimento()`. Só com ela, o
    garçom que entra depois do caixa, no mesmo estabelecimento, mandaria a venda já paga com o login dele, o banco
    recusaria, e ela se perderia. `aindaComQuemPediu()` inclui a do estabelecimento e, depois da saída, exige a mesma
    conta. O evento e a atividade continuam com a do estabelecimento (seção 10).
  - **Decisão: a retirada devolve erro, e não vai para a fila.** Movimento de caixa só existe confirmado pelo banco.
  - O teste achou mais um caminho: o plano (se emite nota) era lido depois da venda, quando já podia ser o do B. A nota do
    A se perdia, ou sairia com o certificado do B. Agora o plano é lido antes da primeira espera.
- **A importação continuava depois da saída (médio).** As três recebem `continuar`, conferido antes de cada lote, de cada
  atualização e do caminho de reserva do estoque. O que já entrou ficou no estabelecimento certo, e o mesmo arquivo
  continua de onde parou. A pergunta é a mesma da venda: a importação do administrador não segue com o login de quem
  entrou depois.
- **Sem internet, o papel saía no padrão de fábrica (médio, retrocesso desta rodada).** O carimbo da cópia da configuração
  de impressão vinha do `getSession`, que não devolve sessão com o login vencido e sem internet. Agora sai do token
  guardado, como nas outras cópias.
- **O Kora Printer que não dizia de quem é (baixo).** Sem resposta do `/info` e sem o vínculo confirmado, o ciclo gravava o
  que ele guardasse. Agora vale o último dono confirmado, em `memoriaDaPonte.dono`. Numa página recém aberta em que ele
  nunca respondeu, os pedidos ficam nele até responder: atrasam, não se perdem.
- **Login com a leitura do cadastro caída (baixo).** O token ficava guardado, e recarregar entrava sem senha. Agora passa
  pela mesma saída dos outros casos, e a frase só diz que a conta não existe quando o banco respondeu isso.
- **A aba do A com o token do B (baixo).** A abertura compara a conta do token com a da aba. Diferentes, só esta aba sai.
  - **Decisão: com internet também.** A revisão descreveu o caso sem internet. Com internet, a aba virava a outra conta sem
    ninguém pedir, e a tela de login é a resposta que não surpreende. Vale ainda com o teto de 8 horas vencido: antes, a aba
    velha do A encerrava no servidor a conta do B.
- **Menores.** `setPonteLocalAtiva` só mexe na cópia do estabelecimento em que foi pedido. A falha e a inconsistência do
  caixa, das comandas e do catálogo sobem com a etiqueta de quem são, e os eventos do catálogo passaram pela mesma
  conferência dos outros dois. A cópia da chave Pix sai na saída, com a regra da fila.

**Por que é intuitivo.** Nada muda para quem usa o sistema no dia a dia. Quem clica em Sair e recarrega continua vendo a
tela de login, que é o que esperava. As frases novas dizem o que houve e o que fazer: "Não conseguimos ler o seu cadastro
agora. Confira a internet e tente de novo.", "O movimento não foi registrado, porque a sessão mudou. Entre de novo e
tente outra vez." e, na importação, "a importação parou porque a sessão mudou", seguida de quantos registros entraram e
do que fazer. As duas últimas só aparecem se a tela ainda está de pé (a aba que não ficou sabendo da saída, seção 14): depois
da saída, ninguém as lê (seção 9).

## 12. Segundo ajuste da revisão (2026-12-22)
Outra passada independente achou a mesma causa em mais dois lugares e um ponto menor. Os três foram confirmados no código e
reproduzidos por teste antes da correção.

- **O pedido do A era gravado inteiro no B (importante).** Quem lança procura antes, no banco, uma comanda aberta com o
  mesmo número, e a troca de login cabia nessa leitura: a comanda, a mesa, o apelido e os itens nasciam no B, podiam sair na
  cozinha dele, e o A ficava sem o pedido. Com o A fora e ninguém dentro, o banco recusava e o pedido sumia. Já era assim
  antes da rodada. Agora `addPending` e `updatePending` perguntam `aindaComQuemPediu()` antes de cada gravação, e a resposta
  "não" segue o caminho que já existia para a queda da internet: a fila, com o carimbo de quem lançou.
  - **Decisão: a fila, e não um erro.** O garçom já viu a tela de lançamento sair, e o cliente está esperando. É a mesma
    escolha da venda (seção 11).
  - **Decisão: qualquer login do mesmo estabelecimento envia.** As comandas não dependem do cargo, então o garçom que entra
    depois do gerente manda o pedido dele na hora. O nome de quem lançou vai na comanda.
  - **O cancelamento fica de fora** (`semFila`), como já era: ele exige a senha conferida na hora.
- **A seção 9 dizia menos do que ainda acontecia (importante).** Ela foi refeita a partir de uma varredura. O que estava ao
  alcance deste ajuste foi corrigido em vez de só listado:
  - `addProduct` devolve o motivo e não cadastra (o resto da lista de `NovosProdutosInline`, que mostra os que faltaram).
  - `setCategoriaGrupo` não grava. Depois de excluir ou renomear uma categoria do A, ele apagaria o tipo da categoria de
    mesmo nome no B.
  - Todo ajuste de configuração confere antes de gravar, em `gravarConfig`. Criar ou remover um meio de pagamento grava duas
    chaves em sequência, e a segunda trocava os meios de pagamento do B pelos do A. O fechamento e a abertura do caixa no
    banco sem as funções passaram pela mesma porta.
  - `addUser` devolve o motivo quando a conta logada mudou. A tela de Usuários cria a conta de acesso logo depois, com o
    login da hora. A função do servidor desfaz a conta que não acha o funcionário, mas, se o B tivesse um funcionário com o
    mesmo usuário e ainda sem acesso, a senha digitada no A passaria a valer para ele. Achado na varredura.
  - **O cadastro de cliente ficou como resíduo**, no alto da seção 9 e com a correção escrita, porque
    `src/features/clientes` está fora do território deste ajuste.
- **A cópia da chave Pix voltava ao navegador (menor).** O token de quem saiu fica guardado até o servidor responder, e a
  leitura que chegava nesse intervalo, em Configurações, guardava a cópia de novo. Agora o fim da saída apaga o que voltou.
  - **Decisão: apagar no fim da saída, e não recusar em `guardarCopiaDaChavePix`.** As telas e os dados do Pix eram só para
    conferir neste ajuste, e no dono da saída a correção vale também para as outras cópias. Só sai a cópia com o carimbo de
    quem saiu, para não apagar a que outra aba já guardou.

**Por que é intuitivo.** Não há tela nova nem passo a mais. O garçom que lança e sai na mesma hora não perde o pedido: ele
sobe sozinho quando alguém da casa entra. As frases seguem o modelo da seção 11: o que não foi feito, que a sessão mudou e o
que fazer.

## Resultado do build (2026-12-22)
- 51 testes novos. Rodados contra o código de antes (uma cópia da `main` com os testes novos): 39 falharam, pelos
  defeitos da seção 3 (os três da pausa do ao vivo e um do Jarvas, porque a função ou o parâmetro não existia; o
  defeito deles está provado no teste com o app inteiro). Os outros 12 descrevem o que já dava certo e não pode mudar.
- A própria rodada pegou um erro no meio do caminho: a primeira versão remontava a tela na recusa da conta da
  plataforma e apagava o motivo. O teste do critério 20 falhou e a marca de "em uso" passou a conferir o número da
  sessão.
- `npm run lint` limpo; `npm test` com 553 arquivos e 8398 testes verdes; `npm run build` limpo. Sem migration.
- **Ajuste 1**: 19 testes novos. Contra o código da rodada, 13 falharam, pelos motivos da seção 10; dos outros, cinco são
  dos dois arquivos novos e um descreve o que já dava certo (sem estabelecimento no token, o aviso vale só para aquela
  tela). Contra o código de antes da rodada, os quatro do Kora Printer em que o mesmo estabelecimento volta passam: eram
  mesmo retrocesso. `npm run lint` limpo; `npm test` com 556 arquivos e 8417 testes verdes; `npm run build` limpo. Sem
  migration.
- **Ajuste da revisão**: 48 testes novos. Contra a branch de integração, 38 falharam, pelos motivos da seção 11 (dez deles
  porque a função ou o parâmetro não existia; o defeito está provado no teste com a tela ou com o app inteiro); os outros 10
  descrevem o que já dava certo e não pode mudar. O caso do garçom que entra depois do caixa saiu da releitura do próprio ajuste, e o
  teste dele falhou com a primeira versão. `npm run lint` limpo; `npm test` com 601 arquivos e 9301 testes verdes;
  `npm run build` limpo. Sem migration e sem banco.
- **Segundo ajuste da revisão**: 15 testes novos. Contra o código do ajuste anterior, 12 falharam, pelos motivos da seção
  12: a gravação aparecia no B, a fila ficava vazia, ou o motivo não voltava. Os outros três descrevem o que já dava certo:
  o garçom que entra depois, o lançamento sem ninguém sair e a cópia da outra aba. `npm run lint` limpo; `npm test` com 602
  arquivos e 9316 testes verdes; `npm run build` limpo. Sem migration e sem banco.
- **Ajuste depois da integração**: 39 testes novos. Contra o código da integração, 30 falharam, pelos motivos da seção 14
  (onze deles porque a função não existia; o defeito está provado no teste com o app inteiro); os outros nove descrevem o que
  já dava certo e não pode mudar. O roteiro com abas de verdade deu 14 falhas em 23 conferências no código da integração, e
  nenhuma em 24 depois. `npm run lint` limpo; `npm test` com 611 arquivos e 9597 testes verdes; `npm run build` limpo. Sem
  migration e sem banco.
- **Segundo ajuste depois da integração**: 36 testes novos. Contra o código do ajuste anterior, 14 dos 18 que usam o app
  inteiro falharam, pelos motivos da seção 15 (a fila sem o pedido e com a venda retida, a tela vazia, a aba no login); os
  outros quatro descrevem o que já dava certo. Os demais são das funções novas, e o primeiro de `pedidoSemLogin.test.js` prova
  o defeito na biblioteca de verdade, sem a proteção. A primeira versão da hora de uso ignorava a anotação alguns instantes no
  futuro, e o roteiro 11 pegou as duas abas saindo; ganhou teste. `npm run lint` limpo; `npm test` com 613 arquivos e 9633
  testes verdes; `npm run build` limpo. Sem migration e sem banco.

## 13. Revisão final (integração, 2026-12-22)
Dois pontos da última revisão, corrigidos na integração, com teste visto falhando antes:

1. **Cadastro de cliente.** `cadastrarCliente` guarda a conta do token antes de conferir o telefone e, se ela mudou, não
   grava e devolve o motivo. A renovação do token da mesma pessoa não atrapalha. Prova: os casos "... enquanto o telefone era
   conferido" e "a renovação do token da mesma pessoa" de `clientes.test.js`.
2. **Pedidos em espera do celular.** O segundo pedido da lista procurava a comanda já com o login do B. Se o B tinha uma de
   mesmo número, os itens do A iam para a fila com o id da comanda do B, o reenvio não achava a linha e o pedido sumia sem
   aviso. Agora a busca só é feita com quem pediu ainda no login, no celular e no computador, e o pedido vai para a fila como
   comanda nova. Prova: "pedidos em espera do celular" de `AppContext.trocaDeLogin.gravacoes.test.jsx`.

**Critérios novos:**
47. Quem sai enquanto o telefone do cliente é conferido não grava o cliente em lugar nenhum, e a função diz por quê.
48. Dois pedidos em espera, com a troca no meio do envio, sobem uma vez cada quando o A volta, sem nada do B na fila dele.

## 14. Ajuste da revisão, depois da integração (2026-12-22)
Verificadores independentes reproduziram os pontos abaixo com tudo junto, um deles com abas de verdade no Chrome. Todos foram
conferidos no código e confirmados. A regra deste ajuste: não derrubar nem travar quem está trabalhando, e nunca dizer que a
venda deu certo sem ela estar no banco ou na fila com carimbo.

1. **Abrir uma página derrubava calado o caixa da outra aba (médio, retrocesso da seção 11).** O token é um só para todas as
   abas, e quem o apagava à mão (a página que abre com a marca, a saída que o servidor não confirmou) não avisava ninguém: a
   biblioteca do Supabase só avisa as outras abas quando é ela quem apaga. A aba em uso continuava parecendo logada, e a venda
   e o pedido iam ao banco como visitante, eram recusados e não ficavam em lugar nenhum. São três camadas:
   - **A página aberta a qualquer visitante não mexe no login.** O cardápio público e o site da Kora não leem a marca, não
     apagam o token, não abrem a sessão nem contam a inatividade (`paginaSemLogin`). Um teste compara a lista com as rotas de
     verdade, para uma página nova não ficar de fora.
   - **As outras abas ficam sabendo.** O navegador avisa as outras abas quando o armazenamento muda (`aoSairEmOutraAba`). A
     marca que aparece, ou o token que some sem outro no lugar, encerra a aba pelo mesmo caminho do Sair, com o que está a
     caminho indo para a fila.
   - **Quem não ficou sabendo não grava como visitante.** Se o provedor já viu um token e agora não há nenhum,
     `aindaNesteEstabelecimento` e `aindaComQuemPediu` respondem não. O navegador que nunca deixou ler o token segue como antes.
   - **Decisão: a aba em uso sai junto quando a marca aparece, e a marca não ganhou prazo.** A saída já vale para todos os
     aparelhos: a outra aba ia sair de qualquer jeito, até 20 segundos depois. Saindo na hora, a marca que fica para trás (a
     aba do Sair fechada antes da resposta) não tem ninguém trabalhando debaixo dela. Um prazo curto deixaria o token de quem
     saiu voltar a valer depois dele, que é o defeito que a marca corrigiu.
   - **Decisão: a aba que sai pela marca não apaga o token.** Quem clicou em Sair ainda precisa dele para avisar o servidor
     (seção 11). Ele sai com a resposta, com o próximo login ou com a próxima página do sistema.
2. **A venda ia para uma fila sem dono (baixo, retrocesso da seção 11).** Com a pessoa logada e o Supabase sem responder na
   abertura, o estabelecimento era desconhecido, e a pergunta "ainda é quem pediu?" dizia não sem ninguém ter saído. A venda
   entrava na fila sem carimbo, a tela dizia que deu certo, e ela nunca subia. Agora o carimbo sai do token guardado, desde que
   a conta dele seja a de quem está na aba, e a abertura que falha também guarda o estabelecimento.
   - **Decisão: a conta é conferida antes de esperar a resposta.** A aba com o token de outra conta vai para o login na
     hora, em vez de trabalhar até 25 segundos com o login errado.
3. **Recarregar com o roteador de pé e a internet do provedor caída mandava para o login (médio, já existia).** Com o login
   vencido (uma hora), a renovação falha por rede, e o erro era ignorado. Ali não dá para entrar sem internet, e a venda parava.
   Agora o erro é lido, e a página segue o mesmo caminho da abertura sem internet (o que faltou nesse caminho está na seção
   15). Só vai para o login se o servidor recusou a
   renovação, se não há token guardado, se ele é de outra conta, se há uma saída pela metade ou se o teto de 8 horas venceu.
   - **Decisão: o servidor de login fora do ar conta como falta de resposta** (de 500 para cima), porque ele não recusou nada.
     A revisão citou só o erro de rede e, na lista do que encerra, só a recusa: vale a lista.
   - **Decisão: com o navegador sabendo que está sem internet, nada mudou**, nem sem token guardado (o caso raro que sobra
     está na seção 9).
4. **A aba esquecida encerrava o login de outra conta (baixo, já existia).** O gerente em uma aba, o garçom que entrou em
   outra: a inatividade, o teto ou o Sair da primeira usavam o token guardado, que já era o do garçom. Agora, com contas
   diferentes, só a aba sai: sem marca, sem avisar o servidor, sem apagar o token e sem registrar a saída com o nome do outro.
5. **Entrar com a internet caída dizia "Usuário ou senha incorretos" (baixo, já existia).** Gastava tentativa e bloqueava por
   2 minutos. Agora diz "Não conseguimos falar com o servidor. Confira a internet e tente de novo." e não conta nada
   (`servidorNaoRespondeu`). A recusa que o servidor mandou (status 4xx) conta sempre, mesmo com o navegador se dizendo sem
   internet: quem desliga a rede na hora certa não ganha tentativa, e quem está sem rede não chega a testar senha nenhuma.
6. **Os critérios 34 e 35 prometiam um aviso que ninguém lê (baixo).** Corrigidos, com o 45, e o que falta está na seção 9. Nada
   foi construído.

**Por que é intuitivo.** Quem sai em uma aba vê todas saírem, que é o que espera de "Sair". Quem está trabalhando não é
derrubado por uma página que nem usa o login. E sem internet a tela fala da internet, e não de uma senha que está certa.

**Critérios novos.** As provas são de `src/context/AppContext.trocaDeLogin.outrasAbas.test.jsx`, com duas montagens do app, e
do roteiro com abas de verdade, abaixo.

49. Sair em uma aba leva a outra ao login na hora, antes de o servidor responder, sem um segundo pedido de saída. Prova: "a
    marca da saída tira a outra aba na hora..."; roteiro 1 (0,1 segundo).
50. Quando a saída não é confirmada pelo servidor, a outra aba sai junto, a venda e o pedido dela ficam na fila com o carimbo e
    sobem uma vez no próximo login. Prova: "a saída que o servidor não confirmou..."; roteiro 4, com a cobrança pela tela.
51. A abertura ainda a caminho quando alguém sai em outra aba não loga de novo. Prova: teste com esse nome.
52. Renovar o token, tirar a marca ou mexer em outra chave do navegador não derruba ninguém, e as duas abas vendem direto no
    banco. Prova: "a renovação do token e as outras chaves..."; `session.test.js`, "a saída feita em outra aba"; roteiro 5.
53. A aba que não recebeu o aviso não manda venda nem pedido como visitante: vão para a fila com o carimbo, e o ajuste de
    configuração diz que a sessão mudou. Prova: "a aba que não ficou sabendo...".
54. O navegador que nunca deixou ler o token manda direto ao banco, como antes. Prova: "navegador que nunca deixou ler o
    token...".
55. Abrir o cardápio público com a marca não apaga o token nem a marca, e o caixa continua vendendo. A página do sistema aberta
    com a marca mostra o login e apaga o token. Prova: "o cardápio público aberto com a marca..."; roteiros 2 e 3.
56. O cardápio aberto por quem tem login, esquecido por 30 minutos ou com o teto de 8 horas vencido, não encerra o caixa.
    Prova: "o cardápio esquecido aberto...".
57. Toda página das rotas que é aberta a visitante está em `paginaSemLogin`, e nenhuma do sistema está. Prova:
    `paginaSemLogin.test.js`, com as rotas de verdade.
58. Com a sessão sem resposta na abertura, a venda e o pedido vão ao banco, o ajuste é salvo, e o que cai por rede entra na
    fila com o carimbo. Com a sessão que falha, idem, e a fila sobe. Prova: "a sessão que não responde..." e "a sessão que falha
    ao abrir...".
59. Se outra aba entra em outro estabelecimento enquanto a sessão não responde, a venda do A vai para a fila dele, e não para o
    B. A aba com o token de outra conta vai para o login sem esperar. Prova: os dois testes com esses nomes.
60. Recarregar com o login vencido e a internet do provedor caída abre o PDV com a cópia do aparelho, vende para a fila com o
    carimbo, e a venda sobe sozinha quando a internet volta e o login é renovado. Prova: "com o token vencido, abre com a
    cópia..." e "o servidor de login fora do ar..."; roteiro 6. O intervalo entre a internet voltar e o login ser renovado, que
    estas provas não cobriam, está nos critérios 64 a 67.
61. Vai para o login se o servidor recusou a renovação, se não há token, se ele é de outra conta, se há marca de saída ou se o
    teto venceu. Prova: os cinco testes "vai para o login quando...".
62. O Sair, a inatividade e o teto de 8 horas da aba do gerente não encerram o garçom que entrou em outra aba. Com a própria
    conta, sair continua valendo em todos os aparelhos. Prova: "a aba esquecida não encerra o login de outra conta" (quatro
    testes); roteiro 7.
63. Entrar sem falar com o servidor (rede, prazo, 500 ou 503) diz isso e não conta tentativa, nem aqui nem no servidor. A senha
    errada e o limite do servidor continuam contando, mesmo com o navegador sem internet. Prova: `AppContext.loginBloqueio.test.jsx`,
    "o servidor que não respondeu não é senha errada" (cinco testes); `servidorNaoRespondeu.test.js`; roteiro 8.

**O roteiro com abas de verdade.** O app foi aberto no Chromium do Playwright, em até três abas do mesmo navegador, contra um
servidor falso local (http, com o login, a renovação, a saída e as tabelas) que podia demorar, recusar ou cair. O PDV foi usado
pela tela: comanda, Finalizar, Dinheiro, Receber. Nada saiu da máquina, e o roteiro não foi para o repositório.

| Roteiro | Antes (811a20f9) | Agora |
|---|---|---|
| 1. Sair com o servidor mudo; F5 em seguida | a outra aba ficava logada; o F5 mostrava o login | a outra sai em 0,1 segundo; o F5 mostra o login |
| 2. Sair, fechar a aba antes da resposta, abrir o cardápio | o token sumia, e a venda da outra aba ia como visitante | a outra já saiu; o cardápio não mexe em nada; entrar e dar F5 funciona |
| 3. Marca não vista pela aba em uso, com o cardápio aberto | a venda ia como visitante, sem fila | a venda vai ao banco; abrir o sistema avisa a aba |
| 4. Cobrança a caminho, e a outra aba sai sem confirmação | recusada, sem fila | na fila com carimbo; sobe uma vez no login |
| 5. Renovação do token por 45 segundos, duas abas | as duas vendem | igual |
| 6. Roteador de pé, internet caída, login vencido, F5 | tela de login | abre em 34 segundos, vende, e a venda sobe sozinha |
| 7. Gerente em uma aba, garçom em outra; o gerente sai | o garçom caía | só a aba do gerente sai |
| 8. Entrar com a internet caída | "Usuário ou senha incorretos", com tentativa gasta | fala do servidor, sem contar; a senha errada conta |

## 15. Segundo ajuste da revisão, depois da integração (2026-12-22)
A revisão independente apontou quatro pontos no ajuste da seção 14, com o supabase-js e o Chromium de verdade. Os quatro foram
conferidos no código, reproduzidos com teste visto falhando antes, e confirmados.

**A causa dos três primeiros é uma só.** O supabase-js pergunta a sessão antes de cada pedido. Com o login vencido e a renovação
sem resposta, ela vem vazia, com o erro, e a biblioteca segue com a chave pública: o banco responde a um visitante. E ela guarda
essa falha por 60 segundos, então faz isso com a internet já de volta. Recarregar (seção 14, ponto 3) passou a entrar nesse
intervalo, em que antes a pessoa estava na tela de login.

1. **O pedido da fila se perdia, e a venda paga ficava retida como recusada (crítico).** O reenvio só conferia que havia um
   token guardado, e não que ele valia. A pergunta da mensalidade responde "em dia" a um visitante, a passada seguia, e a recusa,
   que não é de rede, tirava o pedido da fila de vez. Acontecia também na página que ninguém recarregou.
2. **O PDV recusava toda venda por até 60 segundos com a internet de volta (importante)**, sem pôr nada na fila.
3. **O PDV abria vazio e apagava a cópia do aparelho (importante).** A visitante, o banco devolve listas vazias sem erro. A carga
   as tomava por boas, mostrava zero comandas e gravava a cópia assim.
4. **Sem internet, a aba esquecida derrubava a aba em uso (importante).** O ajuste da seção 14 fez a saída não confirmada avisar
   as outras abas, e a inatividade é uma saída como as outras. A frase "já era assim" da seção 9 estava errada para esse caso.

**O que foi feito nos três primeiros: ninguém trabalhando vira visitante** (`naoPedirComoVisitante`,
`src/features/sessao/dados/auth.js`). Com alguém em uso na aba, a sessão que volta vazia com erro faz a pergunta da biblioteca
falhar, e o pedido nem sai do aparelho: vira falha de internet, que o sistema já sabe tratar. A venda e o pedido vão para a fila
com o carimbo, a passada do reenvio para sem descartar nem reter, e a carga segue o caminho da cópia, sem ler o banco nem gravar
por cima. Quando o login é renovado:

- **A fila sobe na passada seguinte**, de até um minuto, e é a própria passada que pede a renovação se ninguém pediu antes.
- **A tela oferece recarregar, depois de a fila subir**, para ganhar o que os outros aparelhos fizeram (seção 16, que trocou a
  releitura automática deste ajuste).

**O que foi feito no quarto.** O clique em Sair continua valendo para todas as abas. A inatividade passou a contar por conta: cada
aba anota no navegador a hora em que foi usada, e só sai quando nenhuma foi usada em 30 minutos (`useInatividade`). O teto de 8
horas é da aba: com outra da mesma conta em uso, só ela sai, sem marca, sem apagar o token e sem levar a cópia do aparelho, também
quando ele é descoberto ao recarregar.

**Decisões.**
- **A proteção fica na pergunta da sessão, e não em quem grava.** A revisão sugeriu conferir a validade do token no reenvio e em
  `aindaNesteEstabelecimento`. O resultado pedido é o mesmo, com três diferenças a favor. Vale para todo pedido, inclusive a carga
  e a releitura das comandas ao voltar para o app, que tinham o mesmo defeito. Não depende do relógio do aparelho: com ele uma
  hora adiantado, todo token parece vencido, e a fila nunca subiria, embora a biblioteca renove a cada pedido e tudo funcione. E o
  reenvio e a carga ficam fora do território deste ajuste.
- **`aindaNesteEstabelecimento` não passou a responder "não" com o login vencido.** A mesma pergunta decide o que não tem fila (o
  ajuste, o produto, a retirada), e lá o "não" diz "a sessão mudou. Entre de novo". Ninguém saiu, e quem obedecesse sem internet
  ficaria preso no login. A venda e o pedido vão para a fila do mesmo jeito, pela falha de internet (critério 66).
- **A passada não é disparada no instante da renovação.** Ela já corre a cada minuto, e o disparo mora em
  `useDrenoFilaOffline.js`, fora do território. A venda sobe em até uns dois minutos depois de a internet voltar.
- **A proteção troca `auth.getSession` do cliente do Supabase.** É a única porta por onde todo pedido passa e que está neste
  território. `pedidoSemLogin.test.js` roda com a biblioteca de verdade: se uma versão nova deixar de fazer a pergunta, ele falha.
  O outro lugar possível é o `fetch` de `src/lib/supabase.js`.
- **O pedido pego no meio da renovação quando alguém sai em outra aba** (que estava na seção 9) ficou resolvido junto: a
  biblioteca desiste da renovação com erro, e a venda vai para a fila em vez de sair como visitante.
- **A cópia do aparelho também fica quando quem segue em outra aba é outra conta do mesmo estabelecimento.** Com a fila vazia, a
  saída da aba do gerente a apagava, e o garçom que recarregasse sem internet abria sem cardápio.

**Por que é intuitivo.** Não há tela nova nem passo a mais. Quem está vendendo continua vendendo quando a internet cai, volta ou
oscila, vê as comandas que existem, e nenhuma aba esquecida em outro canto o tira do trabalho.

**Critérios novos.** Sem outra indicação, as provas são de `src/context/AppContext.trocaDeLogin.outrasAbas.test.jsx`.

64. Com a internet de volta e o login por renovar, a fila fica igual, sem descarte e sem venda retida, nada chega ao banco como
    visitante, e tudo sobe uma vez quando o login é renovado. Vale para a página recarregada e para a que ninguém recarregou.
    Prova: "a fila espera intacta e sobe uma vez..." (duas); roteiro 9.
65. O pedido feito com o login por renovar não sai do aparelho e volta como falha de internet, com o supabase-js de verdade: com a
    internet caída, com o servidor de login fora do ar, dentro dos 60 segundos e quando alguém sai em outra aba no meio. Sem
    ninguém em uso (a tela de login, o cardápio público) e com o login em dia, nada muda. Prova: `pedidoSemLogin.test.js`.
66. A venda e o pedido desse intervalo vão para a fila com o carimbo, na hora, e o que não tem fila fala da internet, e não que a
    sessão mudou. Prova: "a venda e o pedido dessa hora vão para a fila..." (duas); roteiro 9.
67. Com o servidor de login fora do ar e o banco de pé, recarregar abre com as comandas, o cardápio e o caixa da cópia, e a cópia
    continua inteira. Prova: "abre pela cópia e não a apaga"; roteiro 10.
68. Trocado pelo critério 72.
69. A aba esquecida não sai, não avisa e não encerra ninguém enquanto outra da mesma conta foi usada há menos de 30 minutos, com e
    sem internet. Trinta minutos depois do último uso em qualquer aba, tudo é encerrado como sempre. A aba de outra conta não
    segura esta. Prova: os cinco primeiros testes de "a saída automática não derruba a aba em uso"; `useInatividade.test.jsx`;
    `session.test.js`, "o uso do sistema dividido entre as abas"; roteiro 11.
70. O teto de 8 horas com outra aba da mesma conta em uso tira só esta aba, com o token e a cópia do aparelho no lugar, com a
    página aberta ou ao recarregar. Sem outra em uso, e no botão Sair, tudo é encerrado. Prova: os quatro últimos testes do mesmo
    grupo.
71. A cópia do aparelho fica quando a aba do gerente sai e o garçom do mesmo estabelecimento segue em outra. Prova: "só a aba do
    gerente sai, e o garçom que entrou em outra continua" (três).

**O roteiro no navegador.** O provedor do app inteiro, com o supabase-js de verdade, no Chromium do Playwright, contra um servidor
falso local que derruba a conexão ou responde 503 no login. Nada saiu da máquina, e o roteiro não foi para o repositório.

| Roteiro | Antes (0d9161dc) | Agora |
|---|---|---|
| 9. Login vencido, internet caída, F5, venda e pedido; a internet volta 31, 120 ou 145 segundos depois do F5 | medido com 120: o pedido some, a venda fica retida como recusada, e as quatro tentativas seguintes são recusadas; 18 pedidos como visitante | nos três casos, as cinco vendas e os cinco pedidos estão no banco de 72 a 102 segundos depois de a internet voltar, uma vez cada; a comanda de outro aparelho aparece; nenhum pedido como visitante |
| 10. F5 com o servidor de login em 503 e o banco de pé | zero produtos, zero comandas, e a cópia vira zero e caixa fechado | abre com o produto, as duas comandas e o caixa aberto da cópia, que fica inteira; vende para a fila, e tudo sobe quando o servidor volta |
| 11. Sem internet, a aba da cozinha esquecida por mais de 30 minutos e a do caixa em uso | as duas no login | as duas continuam, e o caixa vende para a fila; sem ninguém em nenhuma, as duas saem, com a fila guardada |

## 16. Terceiro ajuste, na integração (2026-12-22)
A revisão independente do segundo ajuste apontou três pontos importantes e dois menores. Os cinco foram confirmados e
reproduzidos com teste visto falhando antes.

1. **A releitura automática apagava da tela o que a pessoa fez enquanto ela corria**, e **também rodava com a fila ainda por
   subir**, porque o fim de qualquer passada a disparava. O caixa deixava de ver uma mesa que precisava cobrar e via aberta uma
   que já tinha pago. **Decisão: a tela não é mais relida sozinha.** Quando o login é renovado e não resta nada a enviar, aparece
   o aviso "A internet voltou. Recarregue para ver as vendas de hoje e o que mudou nos outros aparelhos.", com Recarregar e Agora não
   (`AvisoInternetVoltou`). A pessoa escolhe a hora, e o recarregar é a abertura de sempre, sem trabalho no meio.
2. **A proteção contra o pedido como visitante desligava 8 horas depois do login pelo relógio**, com a pessoa ainda na tela (o
   cronômetro não anda com o aparelho dormindo). Agora ela pergunta quem está na tela, e não a sessão guardada na aba.
3. **A aba fechada contava como em uso por até 30 minutos (menor)**, e o teto de 8 horas deixava o login guardado. A aba tira a
   própria anotação ao fechar.
4. **O relógio do aparelho alguns milissegundos atrás do cronômetro engolia o aviso de inatividade, e o relógio acertado para
   trás parava as anotações (menor).** O aviso ganhou folga de 30 segundos, e a conta não depende mais do sentido do acerto.

**Por que é intuitivo.** O aviso diz o que aconteceu e o que fazer, com um botão para cada escolha. Quem está cobrando termina
primeiro.

72. Renovado o login, a tela não muda sozinha nem volta para o "Conectando": aparece o aviso, só depois de tudo subir (inclusive
    com uma passada que falhou no meio) e também se a renovação chegar com a abertura a caminho. O pedido lançado e a venda feita
    nesse momento ficam na tela. Agora não fecha o aviso. Quem saiu e quem entra depois não o veem. Prova: os quatro testes de
    "quando o login é renovado..." a "quem saiu antes de o login renovar...", em `AppContext.trocaDeLogin.outrasAbas.test.jsx`;
    `AvisoInternetVoltou.test.jsx`.
73. O aparelho que dormiu além das 8 horas, com a fila cheia e o login por renovar, não manda nada como visitante, e a fila fica
    igual. Prova: teste com esse nome, no mesmo arquivo; `pedidoSemLogin.test.js`, "com dois provedores no ar...".
74. Fechar a aba tira a anotação dela, e o aviso de inatividade aparece com o relógio adiantado, atrasado ou acertado uma hora
    para trás. Prova: `useInatividade.test.jsx`, os três últimos testes.

## 17. Ajuste da revisão de segurança (2026-12-22)
Três revisores, com um verificador para cada, olharam as seções 14 a 16 com o app inteiro nos dois commits. Nada crítico nem
alto, e nenhum dado de um estabelecimento visto por outro. Quatro pontos médios e três baixos, todos confirmados e corrigidos com
teste visto falhando antes.

1. **O caixa fecharia com as vendas do dia zeradas (médio).** A cópia do aparelho não tem vendas nem retiradas, e a internet que
   volta não as traz. A janela mostrava "0 vendas hoje", e o banco grava o total que a tela manda. Já acontecia ao abrir sem
   internet com o login ainda valendo. Agora o provedor do caixa sabe que elas faltam (`faltamVendas`), e no lugar de Fechar
   caixa, de Retirar / Colocar Dinheiro e do Saldo do dia aparece "Faltam as vendas de hoje nesta tela", com Recarregar
   (`FaltamVendasModal`). Só uma carga inteira apaga a marca: o navegador que se diz de volta não basta.
   - **Decisão: pedir para recarregar, e não buscar só as vendas.** Fechar o caixa já precisa de internet, e a abertura de sempre
     é o caminho mais testado do sistema. Quem não consegue recarregar também não conseguiria fechar.
2. **O botão Sair não trancava o aparelho quando o login guardado era de outra conta (médio).** O caixa saía, a tela mostrava o
   login, e o F5 entrava como o gerente, que tinha fechado a aba dele sem Sair. Agora a outra conta só é poupada se alguém usou o
   sistema com ela em outra aba nos últimos 30 minutos. Senão, a saída é inteira, e sem registrar a atividade com o nome dela.
3. **Sem internet, a aba esquecida de outra conta derrubava quem estava vendendo (médio).** A marca passou a dizer quando a saída
   foi automática e de quem (`automaticaDe`). A aba de outra conta não sai por ela: segue vendendo para a fila, com o carimbo. Com
   internet o servidor confirma a saída, e todas vão ao login, onde dá para entrar de novo. O botão Sair continua valendo para
   todas, mesmo quando a marca some antes de o aviso chegar.
4. **A venda de quem foi desligado ia para a fila e subia com o login do próximo (baixo).** O token renovado sem estabelecimento
   era lido como token que sumiu. Com a mesma conta, a gravação vai ao banco e é recusada na hora. Com outra conta (o Console
   aberto em outra aba), continua indo para a fila, porque ali ninguém perdeu o acesso.
5. **Uma nota fiscal parada na fila escondia o aviso da internet (baixo).** Ela não está na tela, e recarregar não a perde.
6. **O aviso "Você ainda está aí?" ficava preso em 0:00 (baixo)** quando a pessoa voltava nos últimos segundos. Some no primeiro
   movimento.

**Por que é intuitivo.** Em vez de um total errado que a pessoa teria de desconfiar, a tela diz o que falta e o botão que resolve.

75. Aberto pela cópia, Fechar caixa, Retirar / Colocar Dinheiro e Saldo do dia pedem para recarregar, também depois de o navegador
    se dizer de volta, e voltam ao normal com a carga inteira. Prova: `DesktopLayout.test.jsx`, "sem as vendas de hoje
    carregadas"; `PDVView.janelas.test.jsx`, "Saldo do dia"; `AppContext.trocaDeLogin.outrasAbas.test.jsx`, "o caixa sabe que
    faltam as vendas..."; `FaltamVendasModal.test.jsx`.
76. O Sair, a falta de uso e o teto de 8 horas com o login guardado de outra conta que ninguém está usando apagam o login, e
    recarregar mostra a tela de entrar. Com ela em uso, só esta aba sai (critério 62). Prova: "com a outra conta sem ninguém
    usando, tranca o aparelho" (três) e "só a aba do gerente sai..." (três).
77. A saída automática de outra conta, sem internet, não derruba esta aba, e a venda e o pedido vão para a fila com o carimbo. Com
    a confirmação do servidor, ou com alguém clicando em Sair, ela vai ao login. Prova: "a inatividade de OUTRA conta em outra
    aba" (três); `session.test.js`, "a saída automática de outra conta não conta...".
78. A venda feita com o acesso retirado pelo servidor é recusada e não fica na fila. A feita com o token do Console no navegador
    vai para a fila. Prova: "o acesso que o servidor tirou" (dois testes).
79. A nota parada não esconde o aviso, e o aviso de falta de uso some no primeiro movimento. Prova: "a nota fiscal parada na
    fila..."; `useInatividade.test.jsx`, "quem volta no último instante...".

## 18. Últimos ajustes da revisão de segurança (2026-12-22)
A revisão do ajuste da seção 17 não achou nada crítico nem alto, e nenhum dado perdido no banco. Os casos pedem, quase todos, duas
contas no mesmo navegador. Confirmados e corrigidos com teste visto falhando antes:

1. **A aba que segue depois da saída automática de outra conta ficava sem login para sempre (médio).** Quando a internet voltava, a
   releitura das comandas ia como visitante, porque o login apagado volta vazio e sem erro, e a lista vazia apagava a tela e a
   cópia. Agora nenhum pedido sai sem login enquanto há alguém na tela, com ou sem erro (`naoPedirComoVisitante`), e o indicador
   diz "O login deste aparelho foi encerrado. Com internet, saia e entre de novo para enviar os pedidos.", mesmo com a fila vazia.
2. **Duplicar a guia dava às duas o mesmo número (médio)**, e a esquecida derrubava a que estava em uso. O número agora é da carga
   da página. A carga anterior da mesma aba é esquecida ao abrir: a página que morreu sem se despedir (o celular a descartou, a
   energia caiu) não conta como outra, senão o teto de 8 horas não trancaria o aparelho.
3. **O Sair com o login guardado de outra conta a encerrava em todos os aparelhos dela (baixo).** Agora encerra só neste
   navegador. Com a própria conta, continua valendo para todos.
4. **O acesso retirado com a página aberta (baixo).** O banco recusa a venda e a comanda nova, mas a comanda alterada volta como se
   tivesse dado certo. Quando o login é renovado sem o estabelecimento, o cadastro é lido de novo, e quem foi desativado vai ao
   login. Leitura que falha não derruba ninguém.
5. **O caixa ainda fechava zerado se a carga não rodasse ou não trouxesse as vendas (baixo, já existia).** Agora ele parte de
   "ainda faltam", e só a carga que leu as vendas e as retiradas diz que não.
6. **A janela oferecia recarregar sem internet (baixo).** O botão fica desligado, com o motivo.

80. Depois da saída automática de outra conta sem internet, a volta da internet não mexe nas comandas nem na cópia, e a tela diz
    para entrar de novo, até alguém entrar. Prova: "quando a internet volta, as comandas ficam...", em
    `AppContext.trocaDeLogin.outrasAbas.test.jsx`; `pedidoSemLogin.test.js`, "com o login apagado do navegador...".
81. A guia duplicada é outra aba, e a página que morreu sem se despedir não é. Prova: `session.test.js`, "cada carga da página tem
    o seu número..." e "a página que morreu sem se despedir...".
82. Trancar o aparelho com o login de outra conta pede a saída só deste navegador, e a da própria conta, de todos. Prova: os três
    testes "tranca o aparelho" e "com a própria conta no navegador...".
83. O login renovado sem o estabelecimento, com o cadastro desativado, leva ao login; com ele ativo, ninguém cai. Prova: "a
    renovação que volta sem estabelecimento..."; `AppContext.trocaDeLogin.test.jsx`, "a renovação do token de quem está logado...".
84. Sem o cadastro lido, sem as vendas ou sem as retiradas, o caixa sabe que faltam. Sem internet, a janela não oferece recarregar.
    Prova: "a carga que não rodou..."; `FaltamVendasModal.test.jsx`.
