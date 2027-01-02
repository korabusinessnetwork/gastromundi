# Rodada 228: manuais de Relatórios, Financeiro e clientes, Equipe, Configurações e assinatura, Nota fiscal, Jarvas, Delivery e celular

## 1. Escopo
Pedido do dono (2026-12-22): uma página de Manuais na Gestão, em estilo blog, com o passo a passo de cada tela
do sistema escrito em texto, sem PDF. A rodada 226 faz a página; a 227 escreve os manuais de caixa, vendas,
cardápio, estoque e cozinha. Esta rodada escreve **só os dados** dos manuais das outras oito áreas:

- `relatorios` (Relatórios e Painel), `financeiro` (Financeiro e clientes), `equipe` (Equipe e permissões),
  `configuracoes` (Configurações e assinatura), `fiscal` (Nota fiscal), `jarvas`, `delivery` e `celular`
  (No celular).
- 58 artigos, um por tarefa que a pessoa faz, cada um com seções curtas e passos numerados, e dica quando há
  atalho ou erro comum. 572 nomes de botão, aba e campo entre aspas curvas na construção (636 depois do ajuste
  2), todos iguais ao texto da tela.
- Um teste que confere o formato do contrato e que cada nome entre aspas existe no texto que o código escreve.

Formato (contrato com as rodadas 226 e 227, igual nas três): cada arquivo exporta
`export const MANUAIS = [...]`, com artigos `{ id, area, titulo, resumo, modulo, tela, secoes }`. O `id` é
kebab-case e começa com a área; `modulo` é `null` ou um valor de `MODULOS`; `tela` é `null` ou
`{ rotulo, rota }` com uma rota real de `src/app/rotas/estabelecimento.jsx`; `secoes` é
`[{ titulo, passos: [...], dica? }]`.

## 2. Fora de escopo
- A página de Manuais, o carregamento dos arquivos, a busca e o guarda das aspas da rodada 226
  (`src/features/manuais/` fora de `conteudo/`, `src/features/admin/`, `src/lib/`).
- Os manuais de caixa, vendas, cardápio, estoque e cozinha (rodada 227). O cadastro do cardápio pelo PDF é só
  citado no manual do Jarvas, apontando para Cardápio.
- Qualquer mudança no delivery: o código do delivery foi só lido para escrever o manual.
- Notas de atualização, backlog, `docs/`, `memory/`, `.full-auto/` e `specs/_loop.md` (integração).
- Corrigir as divergências que a leitura das telas encontrou (seção Resíduos): o manual descreve o que o sistema
  faz hoje, e a correção é decisão do dono.
- Migration e cenário de banco: a rodada não tem nenhum.

## 3. Origem e decisões
- Rodada 228, frente de conteúdo, parte 2. Território: arquivos novos em `src/features/manuais/conteudo/` e
  este spec.
- **Ser certo vem antes de tudo.** Cada tela foi lida antes de escrever, e cada nome entre aspas é um pedaço de
  texto fixo que aparece no código como está. Rótulo que o código monta com variável (por exemplo o botão de
  pagar a assinatura, que mostra o valor e a forma, o "Cobrar" com o total do PDV rápido, a contagem de dias
  restantes e o "Importar" com a quantidade) não vai entre aspas: o passo descreve em palavras.
- **Quem pode fazer segue o servidor quando a tela e o servidor divergem.** A aba Usuários mostra "Novo Usuário",
  "Editar" e "Excluir" ao gerente, mas a função `manage-user` só aceita administrador (`PAPEIS_ADMIN`). O manual
  diz que criar usuário, trocar senha e excluir é do Administrador. Do mesmo jeito: cancelar nota é de gerente
  e administrador (`cancelar-nfce`, `PAPEIS_GERENCIA`), inutilizar numeração é só do administrador
  (`inutilizar-nfce`, `PAPEIS_ADMIN`), cancelar a assinatura e a renovação automática é só do administrador
  (`assinatura-recarga`), e pagar a assinatura é de gerente e administrador.
- **Quando o servidor deixa mais do que a tela, o manual diz o que a tela faz** (ajuste 2), sem prometer que o
  banco garante. Exemplo: o botão de excluir cliente só aparece para a gerência, mas a RLS de `clientes` deixa
  qualquer cargo operacional atualizar; o manual diz "o botão aparece só para o Gerente e o Administrador" e "a
  tela não deixa excluir", e não "só a gerência exclui".
- **Os acessos de fábrica vêm de `src/constants/roles.js`**: Garçom (celular e cozinha), Caixa (frente de caixa,
  celular, transferir, cozinha, clientes), Gerente (mais relatórios, produtos, estoque, financeiro e Jarvas, sem
  Configurações) e Administrador (tudo). O manual diz "de fábrica" porque o administrador muda isso em
  Permissões por cargo.
- **Módulo nulo nos artigos fiscais.** A nota fiscal é um adicional do plano (`nfe`), e as rotas fiscais abrem
  pela permissão, sem módulo. Marcar `fiscal_integracoes` poderia esconder o manual de quem tem o adicional.
- **Tela nula no celular, no Jarvas e em Reportar algo.** O manual é lido no computador, e "ir para a tela"
  abriria a tela do celular no computador; o painel do Jarvas e o botão Reportar algo abrem de qualquer tela e
  não têm rota própria.
- **Rota sem `?aba=`.** A tela de Configurações aceita `?aba=`, mas o contrato pede a rota da tela; o passo diz
  a aba.
- **Clientes mora na área `financeiro`** ("Financeiro e clientes"), com `modulo: "clientes"`. A abertura
  automática do delivery, que fica em Configurações, aba Delivery, mora na área `delivery` com a tela
  Configurações. O Radar de oportunidades mora em `configuracoes` e é citado no celular.
- **Fiado: só receber.** Pela leitura do código, a cobrança hoje não oferece Fiado entre as formas de
  pagamento (o id `fiado` não está no catálogo, e a forma criada na tela nasce como `custom_...`). O manual
  ensina a ver e a receber o fiado que já está na ficha do cliente e não ensina a vender fiado (Resíduos).
  Desde o ajuste 2, diz também que ver e receber o fiado é da gerência: a ficha lê `lancamentos`, que a RLS
  só abre a gerente e admin, e para os outros cargos ela diz “Sem pendências”.
- **Sem preço escrito.** Nenhum valor em reais no texto; os períodos da assinatura são descritos como "com
  desconto nos mais longos", e a tela mostra o preço. O teste cobra.
- **O teste confere as aspas em duas camadas**: (1) o nome aparece no texto dos arquivos `.js` e `.jsx` de
  `src/`, fora de `src/features/manuais` e dos testes, que é o que o guarda da 226 vai cobrar; (2) o nome aparece
  no que o código escreve na tela (string, texto JSX ou pedaço de template, lidos da árvore de sintaxe com
  `@babel/parser`, como os guardas de travessão e de emoji), o que deixa de fora o nome que só existe em
  comentário.

## 4. Arquivos
Novos (todos dentro do território):
- `src/features/manuais/conteudo/relatorios.js` (10 artigos)
- `src/features/manuais/conteudo/financeiro.js` (6 artigos)
- `src/features/manuais/conteudo/equipe.js` (5 artigos)
- `src/features/manuais/conteudo/configuracoes.js` (10 artigos)
- `src/features/manuais/conteudo/fiscal.js` (7 artigos)
- `src/features/manuais/conteudo/jarvas.js` (4 artigos)
- `src/features/manuais/conteudo/delivery.js` (8 artigos)
- `src/features/manuais/conteudo/celular.js` (8 artigos)
- `src/features/manuais/conteudo/conteudoParte2.test.js`
- `specs/manuais-gestao-equipe.md`

Nenhum arquivo existente foi alterado.

### Artigos e de onde saíram os nomes
Relatórios (`relatorios.js`):
- `relatorios-painel-resumo-do-dia`: DashboardView, regras/painel (PERIODOS), menu lateral (useSidebar).
- `relatorios-meta-do-mes`: MetaDoMes, useDashboard (só o administrador define).
- `relatorios-precisa-da-sua-atencao`: PrecisaAtencao, CmvAcimaModal.
- `relatorios-falta-configurar`: FaltaConfigurar, AvisoFaltaConfigurar, CabecalhoPdv, regras/pendencias; no
  ajuste 1, contra a main: DashboardView, PrimeirosPassos, PassoDaVez, AvisoPrimeirosPassos,
  ParabensPrimeiraVenda, regras/primeirosPassos (os quatro passos), modoPdv (ATENDIMENTOS) e o PDVView.
- `relatorios-abrir-o-relatorio`: RelatorioView, apoio (PERIODOS), regras/relatorio (ABAS_BASE, 90 dias),
  ModalSenhaRelatorio, ExportBar, AbaCancelamentos; no ajuste 1, useSidebar (handleAuthRelatorio), a rota do
  Relatório e o PrivateRoute; no ajuste 2, as telas que as rotas abrem pela permissão relatorio (Painel,
  Relatório e Notas Emitidas) e os papéis que fecham abas dentro do Relatório (RelatorioView, isAdmin).
- `relatorios-conferir-as-vendas`: AbaVendas, KpiCard, BotaoReimprimirComprovante.
- `relatorios-desempenho`: DesempenhoReport (PERIODOS e COMPARACOES).
- `relatorios-cancelamentos-e-fechamentos`: AbaCancelamentos, AbaFechamentos, FechamentoDetalheModal.
- `relatorios-historico-e-acessos`: AbaLogs, AbaCredenciais, RelatorioView (quem vê).
- `relatorios-delivery-e-frente-de-caixa`: DeliveryReport.

Financeiro e clientes (`financeiro.js`):
- `financeiro-lancar-uma-conta`: FinanceiroView, NovoLancamentoModal, seções da Gestão (admin/apoio SECOES),
  useFinalizarPagamento (receita automática da venda).
- `financeiro-marcar-conta-como-paga`: LancamentosList.
- `financeiro-fluxo-de-caixa-e-lucro`: PeriodoSelector, lib/periodos (atalhos), ResumoCards, FinanceiroModulo.
- `financeiro-cadastrar-cliente`: ClientesView, ClienteEdicao, ClienteDetalhe, CampoDocumento,
  DocumentoProtegido; no ajuste 2, ModalCpfNota (o documento do cliente vinculado, inteiro) e a RLS de `clientes`.
- `financeiro-receber-o-fiado`: ClienteDetalhe, ClientesModulo (celular); no ajuste 2, `buscarHistoricoCliente`
  (lê `lancamentos`) e a RLS `lancamentos_all_gerencia` (20260722_fix_jwt_role_claim_v2.sql).
- `financeiro-encontrar-clientes-e-aniversariantes`: ClientesView (filtros).

Equipe e permissões (`equipe.js`):
- `equipe-criar-usuario`: UsuariosTab, configuracoes/apoio (ROLES), função manage-user (só administrador).
- `equipe-o-que-cada-cargo-ve`: constants/roles (acessos de fábrica), UsuariosTab (guia de cargos),
  ModalUpgradePlano; no ajuste 2, as rotas pela permissão relatorio e a RLS de `lancamentos` (o fiado).
- `equipe-permissoes-por-cargo`: UsuariosTab (matriz, toggleCargoPerm), constants/roles (PERMISSION_LABELS).
- `equipe-excecao-por-funcionario`: UsuariosTab (Acesso deste funcionário).
- `equipe-senha-de-gerente`: guia do sistema (desconto, cancelamentos, retirada, estoque), ModalSenhaRelatorio,
  UsuariosTab, GeralTab.

Configurações e assinatura (`configuracoes.js`):
- `configuracoes-jeito-de-trabalhar`: ConfiguracoesView, configuracoes/apoio (ABAS_CONFIG), GeralTab.
- `configuracoes-nome-e-logo`: IdentidadeTab.
- `configuracoes-impressora`: ConfiguracaoImpressao, ImpressaoNoKoraPrinter, PonteLocalConfig.
- `configuracoes-formas-de-pagamento`: MeiosPagamentoTab, MetodoPagamentoCard; no ajuste 1, contra a main:
  CadastroChavePix, TesteQrPix, TrocasDaChavePix, regras/chavePix (TIPOS_CHAVE_PIX) e pixNaMaquininha; no
  ajuste 2, regras/pagamento (`metodoBloqueadoSemRede`), useFinalizarPagamento (`exigeTef`) e constants/addons.
- `configuracoes-situacao-da-assinatura`: MinhaAssinaturaTab.
- `configuracoes-pagar-a-assinatura`: RecargaAssinatura, função assinatura-recarga (quem pode).
- `configuracoes-cancelar-a-assinatura`: RecargaAssinatura.
- `configuracoes-reportar-algo`: BotaoFeedback, Sidebar.
- `configuracoes-feedbacks`: FeedbacksView.
- `configuracoes-radar-de-oportunidades`: CategoriasGrupoTab, PainelTab (celular).

Nota fiscal (`fiscal.js`):
- `fiscal-configurar-a-nota-fiscal`: PainelFiscal, CertificadoDigital, TutorialFiscal,
  regras/preenchimentoFiscal (passos e situação).
- `fiscal-o-que-fica-com-o-contador`: PainelFiscal, ImpostosAdmin, PrecisaAtencao.
- `fiscal-impostos-dos-produtos`: ImpostosAdmin, ModalFiscal.
- `fiscal-trocar-o-certificado`: CertificadoDigital, PrecisaAtencao.
- `fiscal-notas-emitidas`: HistoricoNfce, BotaoReimprimirNfce, ReenviarPendentesNfce.
- `fiscal-cancelar-uma-nota`: CancelarNfce, função cancelar-nfce (quem pode), Sidebar (Comandas fechadas).
- `fiscal-inutilizar-numeracao`: InutilizarNumeracao, função inutilizar-nfce (quem pode).

Jarvas (`jarvas.js`):
- `jarvas-ver-os-avisos`: JarvasPanel, regras/acessoAoJarvas.
- `jarvas-perguntas-prontas`: ConversaDoJarvas, MenuDePerguntas, regras/catalogoPerguntas, useConversaDoJarvas
  (Como usar mora na aba Tutoriais).
- `jarvas-escrever-a-pergunta`: ConversaDoJarvas, FalaDoJarvas, regras/conversaDoPainel; no ajuste 2,
  regras/saidaDaPergunta (`RESPOSTA_DIRETA_LIGADA`, `decidirSaida`) e useConversaDoJarvas (`enviarTexto`).
- `jarvas-tutoriais`: TutoriaisDoJarvas, regras/catalogoPerguntas.

Delivery (`delivery.js`, só leitura do código do delivery):
- `delivery-abrir-e-fechar`: DeliveryView.
- `delivery-horario-automatico`: DeliveryTab (Configurações).
- `delivery-atender-os-pedidos`: AbaPedidos, CardPedido, BotaoReimprimirPedido, dados/deliveryPedidos
  (status e botões).
- `delivery-fechamento`: AbaFechamento.
- `delivery-montar-o-cardapio`: AbaCardapio, CardProduto, ModalProduto, ModalImportar.
- `delivery-complementos`: AbaComplementos, GrupoEditor, SeletorProdutoComplemento.
- `delivery-entregadores`: AbaEntregadores, EquipeEntregadores, EntregadorLinha, FechamentoEntregadores.
- `delivery-entrega-e-taxas`: AbaEntrega.

No celular (`celular.js`):
- `celular-usar-no-celular`: InicioApp, BottomNav, PedidoTab, constants/roles.
- `celular-lancar-um-pedido`: PedidoTab, CarrinhoSheet, LancarSheet, MobilePage (textos do botão).
- `celular-pedidos-em-espera`: LancarSheet, BarraEsperas, EsperasSheet; no ajuste 2, useMobilePage (as esperas
  num `useState`, sem nada que as salve) e o botão sem internet da MobilePage (`window.location.href`).
- `celular-comandas`: ComandasTab, DetalheComandaSheet, useMobilePage (selecionarComanda).
- `celular-painel-do-garcom`: PainelTab, MobilePage.
- `celular-aba-mais`: MaisTab, pagina/apoio (MODULOS_MAIS), modulos/registro.
- `celular-vender-no-balcao`: PdvModulo; no ajuste 1, contra a main: useCobrancaPix, QrPix e o aviso Caixa
  fechado da MobilePage.
- `celular-sem-internet-ou-caixa-fechado`: Guarda, PonteLocalConfig; no ajuste 1, contra a main: MobilePage (o
  aviso Caixa fechado e o botão do alto sem internet), regras/primeirosPassos (podeAbrirOCaixa, nuncaFoiAberto),
  useJanelaAbrirCaixa e AberturaCaixaModal; no ajuste 2, ConfigProvider (`ponte_endereco`), usePonteLocal (quem
  grava o endereço) e PonteLocalBridge.

## 5. Critérios de aceite
1. Cada arquivo exporta `MANUAIS` como lista, com artigos só da sua área, e as oito áreas desta frente têm
   artigo. Prova: teste "cada arquivo exporta uma lista com artigos só da sua área" e "toda área desta frente
   tem artigo, e nenhuma área é de outra frente".
2. Os ids são únicos, em kebab-case e começam com a área. Prova: teste "ids únicos, em kebab-case e com o
   prefixo da área".
3. Título e resumo preenchidos; `modulo` escrito, nulo ou um dos `MODULOS`. Prova: teste "título e resumo
   preenchidos, módulo nulo ou um dos MODULOS".
4. `tela` escrita, nula ou com rótulo que é nome de tela do app e rota que existe em
   `src/app/rotas/estabelecimento.jsx`. Prova: teste "tela nula ou com rótulo e uma rota que existe no app".
5. Toda seção tem título e passos não vazios; a dica, quando existe, não é vazia. Prova: teste "ao menos uma
   seção, cada uma com título e passos não vazios, e dica opcional não vazia".
6. Todo nome entre aspas curvas existe em `src/`, fora dos manuais e dos testes. Prova: teste "todo nome entre
   “…” existe nos arquivos de src/ fora dos manuais e dos testes". **Visto falhando antes**: com o passo
   inventado “Exportar Painel Inteiro” no artigo da meta do mês, os dois testes das aspas caíram apontando
   `relatorios-meta-do-mes.secoes[0].passos[1]`; com o passo removido, voltaram a passar.
7. Todo nome entre aspas existe no que o código escreve na tela, e não só em comentário. Prova: teste "e existe
   no que o código escreve na tela, não só em comentário". **Visto falhando antes**: com a citação
   “Cozinha removida do menu a pedido do dono”, que só existe num comentário do menu lateral, a camada 1 passou
   e a camada 2 caiu; removida, voltou a passar.
8. Aspas curvas equilibradas e nenhuma aspa reta no texto. Prova: teste "aspas curvas abertas e fechadas, e
   nenhuma aspa reta".
9. Nenhum travessão, nenhum emoji e nenhum preço escrito. Prova: testes "sem travessão: vírgula", "sem emoji"
   e "sem preço fixo escrito"; e os guardas do projeto (`src/lib/travessaoGuard.test.js` e
   `src/lib/emojiGuard.test.js`), que leem os arquivos novos, passam.
10. A leitura do código que o teste faz acha string, texto JSX e template, ignora comentário e não usa os
    próprios manuais como prova. Prova: testes "acha o texto escrito e ignora comentário" e "não lê os próprios
    manuais como prova".
11. Lint, suíte completa e build limpos. Prova: seção Resultado.
12. TDD: o teste foi escrito antes dos arquivos de conteúdo e caiu por falta deles ("Failed to resolve import
    ./relatorios"); depois, com o conteúdo, passou.

## 6. Edge cases
- **Botão renomeado na tela**: o nome some do código e o teste das aspas cai apontando o artigo e o passo.
- **Nome que só existe em comentário**: passa na conferência de texto bruto (a da 226) e cai na segunda camada.
- **Rótulo montado com variável**: não vai entre aspas; o passo descreve em palavras ("o botão de pagar, que
  mostra o valor e a forma").
- **Rótulo curto e comum** ("Salvar", "De", "Todos"): existe em muitos lugares e sempre passa; o passo diz em
  que tela e em que quadro ele está.
- **Tela que depende do cargo ou do plano**: o artigo diz quem vê, de fábrica, e o `modulo` deixa a página da 226
  esconder ou marcar o artigo fora do plano.
- **Tela que só existe no computador ou só no celular**: o artigo diz ("Ele fica só no computador", "O botão fica
  no computador"; o PDV rápido e as abas Pedido, Comandas, Painel e Mais são do celular). Abrir o caixa deixou de
  ser só do computador na main: o aviso Caixa fechado do celular leva à Frente de Caixa com a janela aberta.
- **A main muda uma tela depois de o artigo ser escrito**: o teste das aspas continua passando quando o nome
  continua no código, mesmo com o caminho diferente. Os artigos das telas que a main mudou têm, desde o ajuste 1,
  um teste que lê o arquivo da tela e cobra que o artigo cite cada nome dela.
- **O arquivo de teste dentro de `conteudo/`**: o carregamento da 226 precisa ignorar `*.test.js` ao juntar os
  arquivos da pasta (é o que o contrato da 226 já prevê).
- **Junção com a 227**: áreas diferentes, ids com o prefixo da área e arquivos com nomes diferentes; não há
  colisão de id nem de arquivo.
- **Sem a página da 226**: ninguém importa os arquivos de conteúdo; eles não entram no app, e a suíte e o build
  ficam verdes.
- **A tela esconde, o banco não garante** (ajuste 2): o manual diz o que a pessoa vê e o que a tela deixa fazer
  ("o botão aparece só para", "a tela não deixa"), e não promete a regra como se o banco a cobrasse.
- **O dado que a RLS não entrega aparece como vazio** (ajuste 2): a leitura sem permissão volta sem linha e sem
  erro, e a tela mostra o estado vazio (“Sem pendências”, “Em dia”). O manual avisa quem vê o vazio por falta de
  acesso, para ninguém tomar o vazio por verdade.
- **Comportamento que depende de um adicional do plano** (ajuste 2): a frase diz a condição junto ("com o
  adicional de maquininha integrada contratado"), porque a tela de configuração mostra o quadro para todos.

## 7. Ordem segura de publicação
Sem migration e sem mudança de banco. Os arquivos são só dados.
1. Pode subir antes, junto ou depois da 226: sem a página, nada no app muda; com ela, os artigos aparecem.
2. Na integração, rodar a suíte com a 226 junta: o guarda das aspas da 226 lê estes mesmos arquivos e deve
   passar, porque a camada 1 deste teste é a mesma conferência.
3. A nota de atualização fica com o integrador.

## Ajuste 1 da revisão (2026-12-22)
A revisão independente pediu dois pontos obrigatórios e um menor. Os três foram confirmados no código.

1. **O Caixa não abre o Relatório com a senha do gerente.** Confirmado: o cadeado confere a senha e só navega, e
   a rota devolve o Caixa (Resíduos). Os três trechos (`relatorios-abrir-o-relatorio`, seção Abrir o Relatório;
   `equipe-o-que-cada-cargo-ve`, seção Caixa; `equipe-senha-de-gerente`, seção Quando o sistema pede) deixaram de
   prometer esse caminho. Os dois primeiros dizem que, de fábrica, o Caixa não abre o Relatório e que o
   Administrador liga Relatórios em “Permissões por cargo” ou em “Acesso deste funcionário”; o terceiro tirou o
   Relatório da lista do que pede senha. O artigo do Relatório ganhou uma dica que avisa que a janela do cadeado
   ainda pede a senha, mas não abre a tela.
2. **Os artigos estavam escritos sobre a base 5b113d4f, e a main já tem as rodadas 230 a 236.** A `origin/main`
   entrou na branch por merge, sem conflito. Os quatro artigos foram reescritos contra as telas da main, e cada
   nome novo entre aspas foi conferido no arquivo da tela:
   - `celular-sem-internet-ou-caixa-fechado`: o aviso Caixa fechado (Guarda e MobilePage) com “Abrir caixa” para
     quem pode (`podeAbrirOCaixa`: Frente de Caixa e cargo Caixa, Gerente ou Administrador), que leva à “Frente de
     Caixa” com a janela de abrir e o “Fundo de Caixa” (useJanelaAbrirCaixa, AberturaCaixaModal), “Verificar de
     novo” e “Sair”; sem internet, sem o botão de abrir. A seção Sem internet passou a citar o botão do alto
     “Sem internet, lançar pelo Wi-Fi do caixa” (MobilePage), porque a tela cheia que o artigo citava não é
     desenhada (Resíduos).
   - `celular-vender-no-balcao`: a dica não diz mais que abrir o caixa é só no computador; a seção nova Receber em
     Pix com QR Code descreve o QR Code com o valor exato, “Copiar código” (QrPix) e o botão “Recebi o Pix de” mais
     o valor no lugar do “Confirmar pagamento” (PdvModulo, useCobrancaPix), e que sem chave ou com o Pix na
     maquininha a cobrança segue sem QR Code.
   - `relatorios-falta-configurar`: virou "Seguir os Primeiros passos e resolver o que falta configurar". A seção
     nova descreve o quadro “Primeiros passos” do Painel e da Frente de Caixa (DashboardView, PDVView,
     CabecalhoPdv, AvisoPrimeirosPassos, PrimeirosPassos, PassoDaVez), os quatro passos de
     `montarPrimeirosPassos`, o atendimento escolhido ali (“Salão, com mesa”, “Balcão, sem mesa”), “Pular”,
     “Recolher”, “Abrir caixa” e “Parabéns pela primeira venda!” (ParabensPrimeiraVenda). O Falta configurar
     ficou para depois da primeira venda, como na tela.
   - `configuracoes-formas-de-pagamento`: a seção nova Pix com QR Code descreve “Cadastrar chave Pix”, o tipo da
     chave, “Nome de quem recebe”, “Cidade”, o QR Code de teste, “Salvar chave Pix”, o resumo com “Testar QR
     Code”, “Trocar chave” e “Remover”, e “Quem mexeu na chave” (CadastroChavePix, TesteQrPix,
     TrocasDaChavePix). A dica diz que o “Salvar Configurações” some enquanto a chave é editada; a seção
     Maquininha diz que o Pix marcado nela tira o QR Code da cobrança (pixNaMaquininha), e desde o ajuste 2 diz
     que isso só vale com o adicional de maquininha integrada contratado.
3. **Menor: Notas Emitidas sem o aviso do menu Gestão.** Corrigido em `fiscal-notas-emitidas` e em
   `fiscal-cancelar-uma-nota`, e também em `financeiro-marcar-conta-como-paga`, que o teste novo achou com o
   mesmo problema. A frase é a mesma nos quatro artigos: "O menu “Gestão” aparece para quem tem a permissão
   Configurações, que o Gerente não tem de fábrica." A segunda parte sugerida não entrou (Resíduos, Os manuais
   moram na Gestão).

Telas da main conferidas sem mudança nos artigos: GeralTab (o “Toque para confirmar” do atendimento ainda não
confirmado não muda o passo), UsuariosTab (a confirmação “Mudar o seu cargo?” só vale para o próprio
administrador), AdminView (os nomes das seções não mudaram), ImpostosAdmin (só a leitura conferida), PedidoTab do
celular (o cartão “Acabou” da rodada 231 se explica sozinho), a etiqueta Configurações do Histórico de ações (os
filtros não mudaram) e as telas públicas do delivery (os artigos descrevem a tela do estabelecimento).

### Critérios novos
13. O manual não promete abrir o Relatório com a senha de outra pessoa: nenhum artigo cita “Acessar Relatório”,
    as seções do Relatório e do Caixa citam “Permissões por cargo” e “Acesso deste funcionário”, a lista do que
    pede senha de gerente não cita o Relatório, e a rota do Relatório continua pedindo a permissão relatorio.
    Prova: teste "o Caixa não abre o Relatório com a senha do gerente". **Visto falhando antes**: caiu em
    `relatorios-abrir-o-relatorio.secoes[0].passos[2]`.
14. O artigo cita cada botão do aviso Caixa fechado do celular, lidos do bloco do Guarda. Prova: teste "o aviso
    Caixa fechado do celular". **Visto falhando antes**: "o artigo cita “Abrir caixa”".
15. Enquanto nenhuma tela desenha a Guarda `offline`, nenhum artigo cita “Lançar pelo Wi-Fi do caixa”. Prova:
    teste "sem internet, o manual não manda tocar na tela cheia que ninguém desenha". **Visto falhando antes**: caiu
    em `celular-sem-internet-ou-caixa-fechado.secoes[0].passos[1]`.
16. Cada nome das telas da main na tabela do teste existe no arquivo da tela e é citado pelo artigo. Prova: teste
    "o artigo cita o que a tela da main mostra". **Visto falhando antes**: 15 nomes faltando nos quatro artigos.
17. As frases que a main venceu ("abrir o caixa é só no computador", "o caixa do dia já foi fechado") não voltam, e
    a seção Pix com QR Code cita o “Salvar Configurações” que some. Prova: teste "o que a main deixou de ser verdade
    não volta". **Visto falhando antes**: `celular-vender-no-balcao.secoes[0].dica` e
    `celular-sem-internet-ou-caixa-fechado.secoes[1].passos[0]`.
18. Todo artigo que leva pelo menu Gestão a uma tela da Gestão aberta por outra permissão (as seções com `to` e
    `perm` diferente de configuracoes em `SECOES`, hoje Financeiro e Notas Emitidas) traz o aviso do menu Gestão.
    Prova: teste "quem leva a uma tela da Gestão aberta por outra permissão avisa". **Visto falhando antes**:
    `financeiro-marcar-conta-como-paga`, `fiscal-notas-emitidas` e `fiscal-cancelar-uma-nota`.

## Ajuste da revisão (ajuste 2, 2026-12-22)
A revisão de segurança (focos burla e app, com verificadores) confirmou dois pontos médios e três baixos, e a
última revisão aprovou com quatro menores. Todos foram conferidos no código antes de mexer, e nenhum foi
contestado. A rodada só escreve texto: o manual passou a dizer o que o sistema faz hoje, e as falhas do sistema
ficaram nos Resíduos para o integrador levar ao backlog. Nenhum comportamento mudou.

1. **(A-01, média) O fiado é da gerência.** Confirmado: a ficha lê o fiado em `lancamentos`
   (`buscarHistoricoCliente`), e a única policy permissiva de leitura, `lancamentos_all_gerencia`, só abre a
   `gerente` e `admin`. Para o Caixa, que tem Clientes de fábrica, a leitura volta vazia, sem erro, e a ficha diz
   “Sem pendências” (no celular, “Em dia”). `financeiro-receber-o-fiado` ganhou a seção "Quem confere o fiado"
   (conferir e receber é do Gerente e do Administrador; para os outros cargos a ficha não mostra o que o cliente
   deve), o resumo diz para quem a ficha mostra o fiado, e a seção No celular diz do “Em dia”. Em
   `equipe-o-que-cada-cargo-ve`, o Caixa "vê os clientes, mas não o fiado deles".
2. **(A-02, média) O pedido em espera vive só na tela.** Confirmado: `esperas` é um `useState` de
   `useMobilePage`, e nada o salva (nem `localStorage`, nem servidor). `celular-pedidos-em-espera` não diz mais
   "fica guardado no aparelho": diz que o pedido fica separado nesta tela e avisa que ele some ao recarregar a
   página, sair do sistema, fechar o navegador ou tocar em “Sem internet, lançar pelo Wi-Fi do caixa” (que troca
   a página com `window.location.href`), com "não recarregue nem saia: envie primeiro". A dica da seção Sem
   internet do celular diz que o pedido em espera fica para trás ao tocar no botão.
3. **(A-03, baixa) Jarvas sem resposta direta.** Confirmado: `RESPOSTA_DIRETA_LIGADA = false`, e `decidirSaida`
   devolve sempre o "Você quis dizer" quando acha uma pergunta pronta, mesmo com uma só. A seção Escrever não cita
   mais “Não era isso?” nem "a resposta vem na hora" ao texto: diz que o Jarvas mostra “Você quis dizer:” com até
   três perguntas parecidas, que tocar numa responde na hora, “Nenhuma destas, perguntar ao Jarvas”, a oferta da
   pergunta livre quando nada parece e a recusa de outro assunto com “Era sobre o seu negócio? Perguntar ao
   Jarvas”. A dica diz que a resposta direta ainda não está ligada. A aba “Tutoriais” já estava citada como a tela
   escreve (`JarvasPanel`: “Avisos”, “Perguntar ao Jarvas”, “Tutoriais”) e não mudou.
4. **(B-1, baixa) Excluir cliente é regra da tela.** Confirmado: `ClientesView` passa
   `podeExcluir={ehGerencia(currentUser)}`, `ClienteDetalhe` troca o “Sim, excluir” por “Entendi” com saldo
   devedor, e a exclusão é um `update` em `clientes` que a RLS `clientes_update_operacional` aceita de caixa,
   gerente e admin, e do garçom só com a permissão Clientes (`pode_ver_clientes`, desde a 20270117). A seção Excluir diz que o botão aparece só para o Gerente e o Administrador e que, com
   fiado em aberto, a tela não deixa excluir e só oferece “Entendi”.
5. **(B-2, baixa) O documento do cliente.** Confirmado: `DocumentoProtegido` tem `aberto = ehCnpj || revelado`, e
   `ModalCpfNota` já abre com `formatarDocumento(cliente.documento, ...)`. A dica diz que o CPF aparece escondido
   na ficha e na lista, que a gerência vê inteiro pelo “Ver”, que o CNPJ aparece inteiro para todos e que a
   janela “CPF na nota fiscal” já vem com o documento do cliente vinculado, inteiro, para quem cobra.
6. **(menor) Maquininha com condição.** Confirmado: `pixNaMaquininha` exige `addonHabilitado("tef")` e o Pix
   marcado, e `metodoBloqueadoSemRede` e `exigeTef` também exigem o adicional. A dica e o passo de internet da
   seção Maquininha dizem "com o adicional de maquininha integrada contratado", e a dica diz que sem ele marcar o
   Pix não muda a cobrança. O passo de internet entrou junto porque a mesma condição o tornava falso.
7. **(menor) O botão sem internet.** Confirmado: aparece com `redeOnline === false && ponteEndereco`, e
   `ponteEndereco` é a configuração `ponte_endereco`, gravada por `usePonteLocal` quando um computador com a chave
   ligada acha a ponte, e que não se apaga quando a chave é desligada. A dica diz isso, diz que o botão não
   confere se o computador está ligado agora e o que conferir se a página não abrir.
8. **(menor) O “Abrir caixa” dos Primeiros passos.** Confirmado: `atalhoDoCaixa` exige
   `comandas || proximo?.chave !== "cardapio"`. O passo diz que na Frente de Caixa com o caixa fechado o quadro tem
   “Abrir caixa”, menos quando o próximo passo ainda é “Cadastrar o cardápio” e não há comanda aberta.
9. **(menor, lente de segurança) O que a permissão Relatórios abre.** Confirmado nas rotas: `dashboard`,
   `relatorio` e `notas-fiscais` abrem pela permissão `relatorio`; dentro do Relatório, Desempenho, Histórico de
   ações e Acessos continuam só para gerente e administrador. As seções Abrir o Relatório e Caixa dizem que a
   permissão abre todas as vendas, os cancelamentos e os fechamentos de caixa, o “Painel” com o faturamento e a
   tela Notas Emitidas, e sugerem “Acesso deste funcionário” em vez do cargo inteiro quando a ideia é um
   funcionário só.

Depois da mudança, todo “…” continua existindo no texto de tela (as duas camadas de `conteudoParte2.test.js`),
e o guarda da 226 (`src/lib/manuaisRotulosGuard.test.js`, lido da branch `rodada-226-ajuste2` e rodado numa
cópia desta árvore, fora do repositório) passou com 9 de 9. Rodado direto sobre a branch da 226, que nasceu
de 5b113d4f, ele cai em 16 nomes das telas das rodadas 230 a 236, que aquela base não tem: a junção resolve
isso ao trazer a main, e nenhum dos 16 vem deste ajuste. Para provar que o guarda lê estes arquivos, um
“Entendi Inventado” na cópia fez o guarda cair.

### Critérios novos (ajuste 2)
19. O fiado: as policies permissivas de leitura de `lancamentos`, lidas das migrations na ordem, só abrem a
    `admin` e `gerente`; a seção "Quem confere o fiado" cita os dois cargos pelo nome da tela e cita
    “Sem pendências”; a seção No celular cita “Em dia”; o resumo fala do Gerente. Prova: teste "o fiado é da
    gerência". **Visto falhando antes**: "o artigo financeiro-receber-o-fiado não tem a seção Quem confere o
    fiado" (a leitura das policies já dava `["admin", "gerente"]`).
20. O pedido em espera: `esperas` continua num `useState`, nada no hook, na MobilePage nem nas regras usa
    `localStorage`, `sessionStorage` ou `indexedDB` fora de comentário, e o artigo não diz "guardado no aparelho",
    fala em recarregar e cita o botão sem internet. Prova: teste "o pedido em espera vive só na tela". **Visto
    falhando antes**: "not to match /guardad[oa]s? no aparelho/i".
21. O Jarvas: o artigo cita “Não era isso?” se e só se `RESPOSTA_DIRETA_LIGADA`; a seção Escrever cita
    “Você quis dizer:” e “Nenhuma destas, perguntar ao Jarvas” e diz que a resposta direta ainda não está ligada.
    Prova: teste "com a resposta direta desligada". **Visto falhando antes**: "citam “Não era isso?”:
    jarvas-escrever-a-pergunta.secoes[0].passos[1]". Se a constante for ligada, o teste cai até o manual mudar.
22. As abas do painel do Jarvas, lidas do `JarvasPanel`, são citadas pelos manuais do Jarvas. Prova: teste "as
    abas do painel do Jarvas são citadas como a tela escreve". Este passou desde o início: o artigo já estava
    certo, e o teste fica de guarda.
23. Excluir cliente: `ClientesView` passa `podeExcluir={ehGerencia(currentUser)}`, a tela tem “Entendi”, e a seção
    Excluir cita “Excluir”, “Sim, excluir” e “Entendi”, diz "só para o Gerente e o Administrador" e não diz "não
    pode ser excluído". Prova: teste "excluir cliente". **Visto falhando antes**: faltava “Entendi” nas citações.
24. O documento: `DocumentoProtegido` abre o CNPJ, `ModalCpfNota` preenche o documento inteiro, e o artigo não diz
    "veem o documento escondido", diz "CNPJ ... inteiro para todos" e cita “Ver” e “CPF na nota fiscal”. Prova:
    teste "o documento do cliente". **Visto falhando antes**: "not to match /veem o documento escondido/".
25. A Maquininha: sem o adicional, `pixNaMaquininha` e `metodoBloqueadoSemRede` devolvem falso; todo passo ou dica
    da seção Maquininha que fala de QR Code ou de internet fala do adicional. Prova: teste "a Maquininha só muda a
    cobrança com o adicional contratado". **Visto falhando antes**: duas frases sem a condição.
26. O botão sem internet: a MobilePage mostra o botão com `redeOnline === false && ponteEndereco ?`, e a seção
    Sem internet fala do endereço e não diz "só aparece se o computador do caixa estiver". Prova: teste "o botão do
    celular sem internet depende do endereço guardado". **Visto falhando antes**: a frase antiga ainda estava lá.
27. Os Primeiros passos: `PrimeirosPassos` tem `proximo?.chave !== "cardapio"`, e todo passo do artigo que cita
    “Abrir caixa” cita “Cadastrar o cardápio” e fala de comanda aberta. Prova: teste "o Abrir caixa dos Primeiros
    passos na Frente de Caixa tem condição". **Visto falhando antes**: o passo citava só “Frente de Caixa” e
    “Abrir caixa”.
28. A permissão Relatórios: as rotas pela permissão `relatorio`, além do Relatório, são `dashboard` e
    `notas-fiscais`; as seções Abrir o Relatório e Caixa citam o Painel e Notas Emitidas (o nome vem de `SECOES`
    da Gestão), falam do faturamento e dizem "prefira". Prova: teste "liberar Relatórios". **Visto falhando
    antes**: "relatorios-abrir-o-relatorio, Abrir o Relatório cita Painel".

## Resultado (2026-12-22)
- `npm run lint`: limpo.
- `npm test`: 567 arquivos, 8638 testes, todos passando (inclui os 14 de `conteudoParte2.test.js`).
- `npm run build`: limpo.
- Cenários de banco: sem migration, não se aplica.

Ajuste 1, com a `origin/main` (rodadas 230 a 236) junta por merge:
- `npm run lint`: limpo.
- `npm test`: 631 arquivos, 9961 testes, todos passando (inclui os 20 de `conteudoParte2.test.js`, 6 novos).
- `npm run build`: limpo.
- Cenários de banco: sem migration, não se aplica.

Ajuste 2 (revisão de segurança e menores da última revisão):
- `npm run lint`: limpo.
- `npm test`: 631 arquivos, 9971 testes, todos passando (inclui os 30 de `conteudoParte2.test.js`, 10 novos).
- `npm run build`: limpo.
- Guarda da 226 (`manuaisRotulosGuard.test.js`), rodado numa cópia desta árvore fora do repositório: 9 de 9.
- Cenários de banco: sem banco, sem migration.

## Resíduos e pendências (decisão do dono, fora desta rodada)
- **Fiado sem forma de pagamento.** Pela leitura do código, a cobrança do computador e do celular só oferece as
  formas do catálogo (dinheiro, crédito, débito e Pix) e as personalizadas, que nascem com id `custom_...`; o
  fiado só é tratado quando o id é exatamente `fiado`, e nenhuma tela cria esse id (no celular, um `fiado`
  gravado antes na configuração do estabelecimento ainda apareceria). A ficha do cliente continua mostrando e
  recebendo o fiado que já existe. O manual não ensina a vender fiado. Decidir se o fiado volta como forma de
  pagamento.
- **Usuários: a tela oferece ao gerente o que o servidor recusa.** A aba Usuários mostra "Novo Usuário",
  "Editar" e "Excluir" para gerente e administrador, mas criar, trocar senha e excluir passam pela função
  `manage-user`, que só aceita administrador. O guia de cargos da mesma aba diz que o gerente "Gerencia
  usuários". Só aparece quando o administrador libera Configurações ao gerente. O manual segue o servidor.
- **O gerente não tem caminho no menu para o Financeiro e para Notas Emitidas.** As duas telas ficam dentro da
  Gestão, e o menu Gestão pede a permissão Configurações, que o gerente não tem de fábrica; as rotas abrem pela
  permissão Financeiro e Relatórios, que ele tem. Hoje o gerente chega lá pelos atalhos do Jarvas ou pelo
  endereço (o botão de ir para a tela não serve a ele: a página de Manuais da rodada 226 mora na própria Gestão).
  O manual diz "Abra o menu Gestão" e, desde o ajuste 1, todo artigo que leva ao Financeiro ou a Notas Emitidas
  avisa que o menu pede Configurações, que o Gerente não tem de fábrica.
- **Texto da aba Acessos.** A aba diz "Acesso restrito a administradores" para quem não pode, mas a regra deixa o
  gerente ver. O manual segue a regra (gerente e administrador).
- **Rótulos crus nas categorias do lançamento financeiro.** A lista de categorias do Novo Lançamento mostra os
  códigos (`salarios` sem acento, em minúscula). O manual não cita as categorias.
- **O cadeado do Relatório confere a senha e não abre a tela (achado da revisão, ajuste 1).** Para quem tem a
  Frente de Caixa e não tem Relatórios, como o Caixa de fábrica, o item “Relatório” do menu aparece com cadeado e
  abre a janela “Acesso Restrito”. `handleAuthRelatorio` (`src/app/hooks/useSidebar.js`) confere o usuário e a
  senha de um gerente (`verificar_senha_admin`) e só faz `navigate("/app/relatorio", { state: { ts } })`. A rota é
  `telaDoApp("relatorio", RelatorioPage, "relatorio", ...)`, o `PrivateRoute` confere
  `currentUser.permissions.relatorio`, e nada lê o `state` nem concede acesso depois da senha: o Caixa volta para a
  rota inicial dele, a Frente de Caixa, sem explicação. O manual não promete mais esse caminho e ensina a liberar
  Relatórios em Permissões por cargo ou em Acesso deste funcionário. Consertar o fluxo (dar o acesso de verdade
  depois da senha, ou tirar o cadeado) é decisão do dono e fica fora do território desta rodada.
- **A tela cheia Sem internet do celular não é desenhada.** `Guarda` tem o tipo `offline` ("Sem internet", "Lançar
  pelo Wi-Fi do caixa"), mas nenhuma tela usa esse tipo, nem na base da rodada nem na main; o que aparece é o botão
  “Sem internet, lançar pelo Wi-Fi do caixa” no alto da MobilePage. O manual do celular citava a tela cheia e, no
  ajuste 1, passou a citar o botão. Apagar o ramo morto é faxina de código, fora desta rodada.
- **O Caixa fechado próprio do PDV rápido do celular não chega à tela.** `PdvModulo` tem um aviso Caixa fechado
  que manda "abrir o caixa no PDV do computador", mas a MobilePage, que desenha o PDV rápido, troca a tela inteira
  pelo aviso Caixa fechado dela antes (as duas leem o `caixaAberto` do mesmo `useCaixa`). O texto do aviso morto
  ficou para trás da main; o manual descreve o aviso que aparece.
- **Os manuais moram na Gestão (rodada 226).** Quem lê os manuais já tem a permissão Configurações. Por isso o
  aviso do menu Gestão não ganhou a segunda parte que a revisão sugeriu ("sem ela, a tela abre pelo botão de ir
  para a tela deste manual"): quem não tem Configurações não chega à página de Manuais, e a frase ensinaria um
  caminho que essa pessoa não tem. O aviso fica escrito para o administrador, que é quem libera o acesso.
- **O Caixa vê o cliente e não vê o fiado (ajuste 2, A-01).** O Caixa tem Clientes de fábrica, mas a ficha lê o
  fiado em `lancamentos`, que a RLS `lancamentos_all_gerencia` só abre a gerente e admin. A leitura volta vazia,
  sem erro, e a ficha afirma “Sem pendências” (no celular, “Em dia”) para um cliente que deve. O manual avisa;
  o sistema continua afirmando um dado que não leu. Decidir se o Caixa passa a ver (e receber) o fiado, ou se a
  ficha passa a dizer que o fiado é da gerência em vez de mostrar o vazio.
- **O pedido em espera não sobrevive a nada (ajuste 2, A-02).** As esperas vivem num `useState` de
  `useMobilePage`: recarregar, sair, fechar o navegador ou tocar no botão sem internet joga fora os pedidos que o
  garçom anotou e o cliente acha que foram feitos. O manual avisa. Decidir se as esperas passam a ser salvas no
  aparelho, ou se a tela passa a pedir confirmação antes de sair com espera.
- **A resposta direta do Jarvas está desligada (ajuste 2, A-03).** É decisão do dono, à espera do teste com
  frases de gente de fora (pendência T item 5). Ao ligar, o teste do critério 21 cai até o manual mudar.
- **Excluir cliente é só da tela (ajuste 2, B-1).** O botão some para quem não é da gerência e a tela recusa
  com fiado em aberto, mas a exclusão é um `update` direto em `clientes`, que a RLS
  `clientes_update_operacional` aceita de caixa, gerente e admin (e do garçom com a permissão Clientes), sem conferir o fiado. Decidir se a
  exclusão vira uma função no banco com a regra dentro.
- **O documento do cliente aparece inteiro em dois lugares (ajuste 2, B-2).** O CNPJ aparece inteiro para todos
  de propósito (`DocumentoProtegido`, documento de empresa). A janela “CPF na nota fiscal” já abre com o CPF do
  cliente vinculado inteiro para quem está cobrando, qualquer cargo, e sem o registro de acesso que o “Ver” da
  ficha grava. Decidir se o CPF da nota passa a vir mascarado.
- **O quadro Maquininha (TEF) fala para todos como se o adicional estivesse contratado (ajuste 2).** A ajuda da
  tela diz, sem condição, que as formas marcadas "precisam de internet na hora de cobrar"; sem o adicional de
  maquininha integrada, a marcação não muda nada na cobrança. O manual põe a condição; o texto da tela é
  correção de tela, fora desta rodada.
- **O botão sem internet do celular segue um endereço velho (ajuste 2).** `ponte_endereco` fica gravado mesmo
  depois que a chave “Receber pedidos do celular do garçom neste computador” é desligada, e o botão continua
  aparecendo e levando a uma página que pode não responder. Decidir se desligar a chave apaga o endereço.
- **Uma permissão só para o Painel, o Relatório e Notas Emitidas (ajuste 2, lente de segurança).** Liberar
  Relatórios para o Caixa abre também o faturamento do Painel e a tela de notas. O manual avisa e sugere liberar
  a pessoa em vez do cargo; separar as permissões é decisão de produto.

## Integração (2026-12-23)
- Juntada às rodadas 226 e 227 numa branch só, com a main (rodadas 230 a 236), sem conflito nos arquivos desta rodada.
- Menores da última revisão feitos na integração:
  - o "Verificar de novo" do celular recarrega a página e apaga o pedido em espera, e o artigo avisa;
  - o fiado fala dos cargos que abrem Clientes (o Garçom não abre, de fábrica);
  - sem o adicional de maquininha integrada, marcar uma forma não muda nada e todas cobram sem internet;
  - a permissão "Relatórios" abre também o cartão "Relatórios" da aba "Mais" do celular, e "Notas Emitidas" ficou
    entre aspas curvas como os outros nomes;
  - a frase da RLS de clientes acima.
- Ficaram como estão: o teste do fiado lê só CREATE POLICY literal (uma policy criada por EXECUTE passaria
  despercebida), registrado aqui.
- Para o backlog (integrador): a exclusão de cliente com fiado enquanto o histórico ainda carrega ou falha
  (`exclusaoBloqueadaPorFiado` começa falso) e os resíduos de sistema da seção de resíduos.
