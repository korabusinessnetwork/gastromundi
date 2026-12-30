# TD116, os Manuais: abertos para toda a equipe, cada cargo só com os dele (rodada 341)

## 1. Escopo
Pedido do dono em 2026-12-30, nas palavras dele: "Abre os manuais pra toda a equipe"; "Os manuais devem ser por cargo"; "O garçom não pode ver
manuais de caixa"; "E vice e versa".

Até aqui os Manuais (rodadas 226 a 228) só abriam dentro da Gestão, que o garçom não abre e o caixa só abre com Relatórios, e quem abria via todos.

1. **Cada pessoa vê só os manuais do cargo dela**: na lista, na busca, na contagem do que a busca achou, no tempo de leitura e no artigo aberto.
   Um manual de caixa nunca aparece para o garçom, e um do garçom nunca aparece para o caixa, nem com todos os acessos ligados.
2. **No computador**, um item "Manuais" no pé do menu, na mesma linha do "Reportar algo", para todos os cargos, no endereço próprio
   `/app/manuais`. O cartão "Manuais" da Gestão leva ao mesmo endereço.
3. **No celular**, um cartão "Manuais" na aba "Mais", com a mesma lista, a mesma busca e o mesmo artigo.
4. **A tabela completa** dos 93 artigos está na seção 4, para o dono conferir.

**Isto é filtro de tela, e não segurança.** O texto dos manuais vem no pacote do app, igual para todo mundo, e não é segredo: quem abrir as
ferramentas do navegador consegue ler todos. O que o filtro faz é não ensinar a uma pessoa o trabalho de outra. Conferido: nenhum artigo traz
senha, chave, endereço interno, telefone, nome de cliente ou de estabelecimento.

## 2. Fora de escopo
- O banco, as migrations e as funções de borda. Nada foi lido nem gravado em produção.
- As outras partes da TD116: transferir itens e mudar a mesa pelo Palm, e a Ficha Técnica para quem cozinha.
- `conteudo/celular.js`, `vendas.js` e `caixa.js`, da rodada 340. O que precisa mudar neles está na seção 11, com o texto pronto.
- O código do delivery. Só o texto do manual dele mudou.
- Notas de atualização, `docs/`, backlog e `memory/` (textos prontos na seção 11).

## 3. Decisões
- **Um mapa só**, `src/features/manuais/regras/cargosDoManual.js`: cada artigo diz quem lê e com que acesso, e, quando preciso, quem lê uma
  seção. Tudo o que a tela mostra sai de `manuaisDaPessoa`, então não há um segundo lugar para esquecer.
- **A falha é fechada.** Artigo novo sem cargo definido só aparece para o administrador, e reprova a suíte. Cargo desconhecido ou ausente não vê
  nenhum. Seção do mapa que mudou de nome no artigo também reprova: com o nome trocado, ela apareceria para quem não deve.
- **Na dúvida entre "dos dois" e "de um", é de um.** De fábrica, só dois artigos são dos dois: o painel da cozinha, que é tela dos dois, e o
  Reportar algo. Os dois de Clientes também servem ao garçom, só quando o estabelecimento liga Clientes para ele.
- **A permissão da pessoa vale para o caixa e o garçom.** O manual do Estoque aparece para o caixa quando o Estoque é ligado, e some quando é
  desligado: a lista não ensina tela que a pessoa não tem. Nada do que eles têm de fábrica some. Para o gerente e o administrador, que treinam a
  equipe, a permissão não esconde nada, e o fim do artigo diz quando a tela não está ligada para eles.
- **O caixa de fábrica vê o manual de abrir o Relatório**, porque o Relatório está no menu dele com um cadeado. O fim do artigo diz como abrir, em vez
  de mandar pedir uma permissão. Os outros manuais dos Relatórios pedem a permissão.
- **O gerente (decisão nossa, para o dono confirmar):** vê os dele, os do caixa e os do garçom, e não vê os nove que são só do administrador. Lê os
  artigos inteiros: a seção que é do administrador já diz "só o Administrador", e ele precisa saber a quem pedir.
- **Seção de outro cargo dentro de um artigo.** Conferidos, um por um, os 33 artigos que o caixa pode ver e os 11 do garçom. Nove seções inteiras ensinavam o
  trabalho de outro cargo e não aparecem (lista no fim da seção 4). Onde a seção escondida dizia algo que o caixa precisa, a frase foi para
  uma seção que ele vê: a quem pedir para cancelar o pedido do delivery, como dizer o preço da entrega, e que a ficha do cliente não mostra o fiado
  a ele. Frase que só diz de quem é a ação ficou.
- **Um item só no menu, sem o menu crescer.** Em 1366 por 768 o menu do administrador já ocupa a tela toda. Os Manuais e o "Reportar algo"
  dividem a linha que era de um. Medido: a altura do menu é a mesma de antes em 1366x768, 1366x650, 1024x768 e 1920x1080, para o administrador, o caixa e o garçom.
- **O garçom vê primeiro o assunto dele.** "No celular" é o último assunto da lista geral; para ele vem na frente.
- **Uma página só.** A Gestão deixou de desenhar a própria cópia. O "Ir para" de uma seção dela (Ficha Técnica, Fornecedores) leva à Gestão já
  aberta na seção.
- **As peças da tela foram para `src/features/manuais/componentes/`** (`git mv`), porque agora servem ao computador e ao celular. O celular não
  importa nada de `components/desktop`, e o lint confere.
- **Quem não tem nenhuma tela continua como estava**: lê que ainda não tem acesso, e o item não aparece. A rota usa a conferência de sempre
  (`PrivateRoute`), então o login, a assinatura bloqueada e a falta de tela se comportam como em qualquer endereço.
- **Quem entra depois de alguém que saiu com os manuais abertos vai para a tela inicial do cargo.** O login devolvia a pessoa ao último endereço, e
  os outros endereços a mandavam para casa por falta de permissão. Este não pede permissão, e ela cairia nos manuais. Quem só abre uma aba nova
  em `/app/manuais`, já com a sessão, vai para lá.

## 4. A tabela, para o dono conferir
"sim" é de fábrica; entre parênteses, o acesso que a pessoa precisa ter, que o cargo já tem de fábrica. "com X ligado" só aparece quando o
estabelecimento liga o acesso X para o cargo ou para a pessoa. O plano continua valendo antes: sem Delivery no plano, nenhum manual dele aparece.

De fábrica: garçom 9, caixa 25, gerente 84, administrador 93. Com tudo o que o cargo pode ter ligado: garçom 11, caixa 33.

| Artigo | Título | Garçom | Caixa | Gerente | Administrador | Porquê |
|---|---|---|---|---|---|---|
| `caixa-abrir` | Abrir o caixa | não | sim (Frente de Caixa) | sim | sim |  |
| `caixa-fechar` | Fechar o caixa e conferir a gaveta | não | sim (Frente de Caixa) | sim | sim |  |
| `caixa-retirada-e-reforco` | Retirar dinheiro (sangria) e colocar troco (suprimento) | não | sim (Frente de Caixa) | sim | sim |  |
| `caixa-saldo-do-dia` | Ver o saldo do dia | não | sim (Frente de Caixa) | sim | sim | Pede a senha de um gerente, e quem usa é o caixa. |
| `caixa-sem-internet` | O caixa sem internet | não | sim (Frente de Caixa) | sim | sim | O sem internet do garçom é outro, o do celular. |
| `vendas-abrir-comanda` | Abrir uma comanda ou mesa e lançar o pedido | não | sim (Frente de Caixa) | sim | sim | Ensina a abrir pela Frente de Caixa. O do garçom é o do Palm. |
| `vendas-buscar-produto` | Achar o produto pela busca ou pelo botão Categorias | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-cliente-na-comanda` | Pôr o cliente na comanda | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-transferir` | Transferir itens ou a comanda inteira | não | sim (Frente de Caixa) | sim | sim | O garçom não transfere pelo Palm (TD116). |
| `vendas-reimprimir` | Reimprimir a comanda da cozinha, a conta e o comprovante | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-receber` | Finalizar a comanda e receber | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-desconto-acrescimo` | Dar desconto ou cobrar acréscimo | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-cancelar-item` | Cancelar um item da comanda | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-cancelar-comanda` | Cancelar uma comanda | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-cancelar-venda-paga` | Cancelar uma venda já paga | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-cpf-na-nota` | Pôr o CPF na nota fiscal | não | sim (Frente de Caixa) | sim | sim |  |
| `vendas-balcao` | Vender no balcão, sem mesa | não | sim (Frente de Caixa) | sim | sim | Sem a seção "Ligar o atendimento de balcão" para o caixa: é nas Configurações. |
| `cardapio-cadastrar-produto` | Cadastrar e editar um produto | não | não | sim | sim |  |
| `cardapio-categorias` | Organizar as categorias | não | não | sim | sim |  |
| `cardapio-tirar-do-cardapio` | Tirar um produto do cardápio sem apagar | não | não | sim | sim | O caixa e o garçom avisam que voltou pela Cozinha, no manual dela. |
| `cardapio-insumo-e-producao` | Cadastrar insumo e item de produção | não | não | sim | sim |  |
| `cardapio-subprodutos` | Cadastrar subprodutos (acompanhamentos) | não | não | sim | sim |  |
| `cardapio-combos` | Montar combos | não | não | sim | sim |  |
| `cardapio-grupos-de-escolha` | Criar escolhas e adicionais no produto | não | não | sim | sim |  |
| `cardapio-importar-pdf` | Cadastrar o cardápio pelo PDF com o Jarvas | não | não | sim | sim |  |
| `estoque-dar-entrada` | Dar entrada de mercadoria no estoque | não | com Estoque ligado | sim | sim | Sem a seção "Mercadoria com nota do fornecedor" para o caixa: é da Gestão. |
| `estoque-contar-e-corrigir` | Contar o estoque e corrigir o saldo | não | com Estoque ligado | sim | sim |  |
| `estoque-minimo-e-aviso` | Estoque mínimo e o aviso de estoque baixo | não | com Estoque ligado | sim | sim | O banco deixa o caixa com Estoque mudar o mínimo. |
| `estoque-importar-nota-xml` | Importar a nota de entrada (XML) do fornecedor | não | não | sim | sim |  |
| `estoque-ficha-tecnica` | Montar a ficha técnica de um prato | não | não | sim | sim | A Ficha Técnica para quem cozinha é outra pergunta da TD116. |
| `estoque-fornecedores` | Cadastrar fornecedores | não | não | sim | sim |  |
| `estoque-compras` | Registrar as compras | não | não | sim | sim |  |
| `cozinha-painel-de-producao` | Usar o painel de produção da cozinha | sim (Cozinha) | sim (Cozinha) | sim | sim | A tela é dos dois, de fábrica, e o trabalho é o mesmo. |
| `relatorios-painel-resumo-do-dia` | Ver o resumo do dia no Painel | não | com Relatórios ligado | sim | sim | O Painel abre com a permissão Relatórios. |
| `relatorios-meta-do-mes` | Definir a meta de faturamento do mês | não | não | não | sim | Só o Administrador define e troca a meta. |
| `relatorios-precisa-da-sua-atencao` | Entender o quadro Precisa da sua atenção | não | não | sim | sim | Resolver o que o quadro mostra é da gerência. |
| `relatorios-falta-configurar` | Seguir os Primeiros passos e resolver o que falta configurar | não | não | sim | sim | Só a gerência vê os quadros. |
| `relatorios-abrir-o-relatorio` | Abrir o Relatório, escolher o período e exportar | não | sim (Frente de Caixa ou Relatórios) | sim | sim | O caixa de fábrica tem o Relatório no menu com um cadeado. Sem a seção "Abrir sem pedir a senha": quem liga a permissão é o administrador. |
| `relatorios-conferir-as-vendas` | Conferir as vendas e reimprimir um comprovante | não | com Relatórios ligado | sim | sim |  |
| `relatorios-desempenho` | Comparar o desempenho entre períodos | não | não | sim | sim | A aba é fechada para o caixa. |
| `relatorios-cancelamentos-e-fechamentos` | Conferir cancelamentos e fechamentos de caixa | não | com Relatórios ligado | sim | sim |  |
| `relatorios-historico-e-acessos` | Ver o histórico de ações e os acessos da equipe | não | não | sim | sim | As duas abas são fechadas para o caixa. |
| `relatorios-delivery-e-frente-de-caixa` | Comparar o delivery com a frente de caixa | não | com Relatórios ligado | sim | sim |  |
| `financeiro-lancar-uma-conta` | Lançar uma conta a pagar ou a receber | não | não | sim | sim |  |
| `financeiro-marcar-conta-como-paga` | Marcar uma conta como paga ou recebida | não | não | sim | sim |  |
| `financeiro-fluxo-de-caixa-e-lucro` | Acompanhar o fluxo de caixa e o lucro | não | não | sim | sim |  |
| `financeiro-cadastrar-cliente` | Cadastrar e editar um cliente | com Clientes ligado | sim (Clientes) | sim | sim | A tela Clientes pode ser dos dois. Sem "Excluir" para os dois, e sem "Na hora de cobrar" para o garçom. |
| `financeiro-receber-o-fiado` | Receber o fiado de um cliente | não | não | sim | sim | Só a gerência vê e recebe fiado. O aviso para o caixa está no manual do cadastro. |
| `financeiro-encontrar-clientes-e-aniversariantes` | Encontrar clientes e os aniversariantes do mês | com Clientes ligado | sim (Clientes) | sim | sim | A tela Clientes pode ser dos dois. |
| `equipe-criar-usuario` | Criar um usuário para um funcionário | não | não | não | sim | Só o Administrador cria, edita e exclui. |
| `equipe-o-que-cada-cargo-ve` | O que cada cargo vê no sistema | não | não | sim | sim | Fala dos quatro cargos: é de quem cuida da equipe. |
| `equipe-permissoes-por-cargo` | Mudar o que um cargo acessa | não | não | não | sim | Só o Administrador muda. |
| `equipe-excecao-por-funcionario` | Dar ou tirar um acesso de um funcionário só | não | não | não | sim | Só o Administrador muda. |
| `equipe-senha-de-gerente` | A senha de gerente: quando o sistema pede e como trocar | não | não | sim | sim | O Gerente autoriza com a senha dele. Trocar a senha dos outros é só do Administrador, e o texto diz. |
| `configuracoes-jeito-de-trabalhar` | Ajustar o jeito de trabalhar do estabelecimento | não | não | sim | sim |  |
| `configuracoes-nome-e-logo` | Colocar o nome e o logo do estabelecimento | não | não | não | sim | A aba é só do Administrador. |
| `configuracoes-impressora` | Configurar a impressora | não | não | não | sim | A aba é só do Administrador. |
| `configuracoes-formas-de-pagamento` | Escolher as formas de pagamento do caixa | não | não | sim | sim | O Gerente cuida das taxas e do QR Code na conta. |
| `configuracoes-situacao-da-assinatura` | Ver a situação da assinatura | não | não | sim | sim |  |
| `configuracoes-pagar-a-assinatura` | Pagar a assinatura e escolher o período | não | não | sim | sim | A aba é da gerência. |
| `configuracoes-cancelar-a-assinatura` | Cancelar a assinatura | não | não | não | sim | Só o Administrador vê o cancelamento. |
| `configuracoes-reportar-algo` | Reportar um problema ou dar uma ideia | sim | sim | sim | sim | O botão é de qualquer pessoa. |
| `configuracoes-feedbacks` | Ler os relatos da equipe e as avaliações dos clientes | não | não | sim | sim |  |
| `configuracoes-radar-de-oportunidades` | Ligar o Radar de oportunidades do garçom | não | não | sim | sim |  |
| `configuracoes-qr-code-na-mesa` | Pôr QR Code nas mesas | não | não | sim | sim |  |
| `fiscal-configurar-a-nota-fiscal` | Configurar a emissão de nota fiscal | não | não | sim | sim |  |
| `fiscal-o-que-fica-com-o-contador` | O que fica com você e o que fica com o contador | não | não | sim | sim |  |
| `fiscal-impostos-dos-produtos` | Preencher os impostos de cada produto | não | não | sim | sim |  |
| `fiscal-trocar-o-certificado` | Trocar o certificado digital antes de vencer | não | não | não | sim | Só o Administrador troca o certificado. |
| `fiscal-notas-emitidas` | Consultar e reimprimir as notas emitidas | não | com Relatórios ligado | sim | sim | A tela abre com a permissão Relatórios. |
| `fiscal-cancelar-uma-nota` | Cancelar uma nota fiscal | não | não | sim | sim | Cancelar nota é da gerência. |
| `fiscal-inutilizar-numeracao` | Inutilizar uma faixa de numeração | não | não | não | sim | Só o Administrador inutiliza. |
| `jarvas-ver-os-avisos` | Ver os avisos do Jarvas | não | não | sim | sim |  |
| `jarvas-perguntas-prontas` | Perguntar ao Jarvas com as perguntas prontas | não | não | sim | sim |  |
| `jarvas-escrever-a-pergunta` | Escrever a sua pergunta para o Jarvas | não | não | sim | sim |  |
| `jarvas-tutoriais` | Ver o passo a passo das telas na aba Tutoriais | não | não | sim | sim |  |
| `delivery-abrir-e-fechar` | Abrir e fechar o delivery | não | não | sim | sim | Abrir e fechar a loja é da gerência. |
| `delivery-horario-automatico` | Abrir e fechar o delivery no horário certo | não | não | sim | sim |  |
| `delivery-atender-os-pedidos` | Atender os pedidos do delivery | não | sim | sim | sim | A aba Pedidos é do caixa pelo cargo. Sem a seção "Cancelar um pedido", que é da gerência. |
| `delivery-agendar-com-a-loja-fechada` | Receber pedidos agendados com a loja fechada | não | sim | sim | sim | O caixa vê "O que o cliente vê" e "Na hora de preparar". As três de configurar são da gerência. |
| `delivery-fechamento` | Conferir o fechamento do delivery | não | não | sim | sim |  |
| `delivery-montar-o-cardapio` | Montar o cardápio do delivery | não | não | sim | sim |  |
| `delivery-complementos` | Criar complementos e adicionais | não | não | sim | sim |  |
| `delivery-entregadores` | Cadastrar e pagar os entregadores | não | não | sim | sim |  |
| `delivery-entrega-e-taxas` | Definir a entrega e as taxas | não | não | sim | sim | Como o caixa responde quanto fica a entrega passou para o manual de atender os pedidos. |
| `celular-usar-no-celular` | Usar o sistema no celular | sim (Palm) | não | sim | sim | O caixa tem o Palm de fábrica, e o dono disse que os do garçom não são dele. |
| `celular-lancar-um-pedido` | Lançar um pedido pelo celular | sim (Palm) | não | sim | sim | Idem. |
| `celular-pedidos-em-espera` | Guardar pedidos em espera e enviar todos juntos | sim (Palm) | não | sim | sim | Idem. |
| `celular-comandas` | Ver as comandas e acrescentar itens pelo celular | sim (Palm) | não | sim | sim | Idem. |
| `celular-painel-do-garcom` | Acompanhar o próprio movimento no Painel do celular | sim (Palm) | não | sim | sim | Idem. |
| `celular-aba-mais` | Abrir as outras telas pela aba Mais | sim (Palm) | não | sim | sim | Idem. |
| `celular-vender-no-balcao` | Vender no balcão pelo celular | não | sim (Frente de Caixa e Palm) | sim | sim | É a Frente de Caixa no celular. O garçom não cobra. |
| `celular-sem-internet-ou-caixa-fechado` | Quando o celular fica sem internet ou o caixa está fechado | sim (Palm) | não | sim | sim | Idem. Um passo ensina a abrir o caixa: texto novo na seção 11. |

**As seções que não aparecem dentro de um artigo que a pessoa vê** (o gerente e o administrador veem todas):

| Artigo | Seção | Quem não vê | Por quê |
|---|---|---|---|
| Vender no balcão, sem mesa | Ligar o atendimento de balcão | caixa | É nas Configurações, da gerência |
| Dar entrada de mercadoria no estoque | Mercadoria com nota do fornecedor | caixa | É na Gestão, com a permissão Configurações |
| Abrir o Relatório, escolher o período e exportar | Abrir sem pedir a senha | caixa | Ligar a permissão é do administrador |
| Atender os pedidos do delivery | Cancelar um pedido | caixa | Cancelar é da gerência |
| Receber pedidos agendados com a loja fechada | Ligar; Limitar quantos pedidos cabem em cada horário; Marcar os dias em que a loja não abre | caixa | São a configuração do delivery |
| Cadastrar e editar um cliente | Excluir | caixa e garçom | Excluir cliente é da gerência |
| Cadastrar e editar um cliente | Na hora de cobrar | garçom | Quem cobra é o caixa |

## 5. O que mudou no texto dos manuais
- **Cadastrar e editar um cliente** (era "Cadastrar, editar e excluir"): o CPF escondido, o fiado e de quem é a exclusão viraram a seção "O que a ficha
  mostra"; o CPF na nota e o cliente excluído durante a venda viraram "Na hora de cobrar". "Excluir" ficou só com o passo a passo de excluir.
- **Abrir o Relatório:** os dois passos de ligar a permissão viraram a seção "Abrir sem pedir a senha". O texto é o mesmo.
- **Atender os pedidos do delivery:** "Precisa cancelar? Cancelar é do Gerente e do Administrador: chame um deles." e a seção "Dizer ao cliente quanto fica a
  entrega", que estava só numa dica de um manual da gerência.
- **Painel da cozinha:** para tirar um prato por muito tempo, "fale com a gerência".
- **O que cada cargo vê no sistema:** seção nova "Os manuais de cada cargo", com onde ficam e quem lê o quê. As frases que dizem que o gerente vê
  "Manuais" no menu Gestão continuam certas, porque o cartão continua lá.

## 6. Arquivos
Novos:
- `src/features/manuais/regras/cargosDoManual.js` e `cargosDoManual.test.js`
- `src/features/manuais/desktop/PaginaDosManuais.jsx`, `PaginaDosManuais.css` e `RotaDosManuais.jsx`
- `src/pages/mobile/modulos/manuais/ManuaisModulo.jsx` e `ManuaisModulo.css`
- `src/features/manuais/manuaisPorCargo.test.jsx` (o app inteiro), `src/components/desktop/Sidebar.manuais.test.jsx` e
  `src/pages/mobile/pagina/apoio.manuais.test.js`
- `specs/manuais-por-cargo.md`

Mudaram de lugar, de `desktop/` para `componentes/`: `Manuais`, `IndiceDosManuais`, `ArtigoDoManual`, `CartaoDoManual`, `SecaoDoArtigo`,
`TextoComRotulos` e `BotaoVoltar`, com o CSS e o teste. Desses, mudaram por dentro os três primeiros e o comentário do `BotaoVoltar`.

Alterados:
- `src/features/manuais/regras/catalogo.js`, `telas.js` e os testes deles
- `src/features/manuais/conteudo/financeiro.js`, `relatorios.js`, `delivery.js`, `cozinha.js`, `equipe.js`, `estoque.js` (só um comentário) e
  `conteudoParte2.test.js`
- `src/features/admin/desktop/AdminView.jsx`, `apoio.jsx` e `AdminView.test.jsx`
- `src/components/desktop/Sidebar.jsx` e `Sidebar.css`, `src/app/hooks/useSidebar.js`, `src/app/rotas/estabelecimento.jsx` e
  `index.test.jsx` (a lista de telas ganhou a dos manuais)
- `src/pages/mobile/modulos/registro.js`, `src/pages/mobile/pagina/apoio.jsx`, `src/pages/mobile/tabs/mais/MaisTab.jsx` e `MaisTab.test.jsx`
- `src/pages/MobilePage.jsx`, uma linha: passa ao módulo aberto como abrir outro

**Fora da lista do território** (aviso ao integrador; nenhum está no território da rodada 340):
- `src/pages/LoginPage.jsx`, uma linha, e o teste: sem ela o endereço dos manuais vira a tela inicial de quem entra depois (item 6 do pedido).
- `src/pages/mobile/pagina/TelaModulo.jsx`, uma linha: repassa ao módulo como abrir outro, para o "Ir para" abrir a versão do celular.
- `src/components/shared/BotaoFeedback.jsx`, uma linha: sem ela o "Reportar algo" dizia "você estava em /app/manuais".

**Testes de antes que mudaram**, com o motivo: em `conteudoParte2.test.js`, dois leem também a seção nova do Relatório, onde o texto foi parar, e um
deixa de fora o cartão Manuais da Gestão, que virou atalho sem permissão; em `Manuais.test.jsx`, os artigos de mentira ganharam o id de um de verdade,
porque é pelo id que o mapa decide, e os dois testes do "Voltar à Gestão" saíram com o botão; em `AdminView.test.jsx`, os dois que abriam os
manuais dentro da Gestão agora provam o endereço e a seção aberta pelo manual. Nenhuma conferência foi afrouxada.

## 7. Critérios de aceite
"Visto falhando" quer dizer rodado contra o comportamento de antes, com a falha pelo motivo do critério.

1. O garçom de fábrica vê exatamente os 9 dele, e o caixa exatamente os 25 dele. Prova: `cargosDoManual.test.js`, "os manuais de cada cargo", com as
   listas escritas à mão. Visto falhando.
2. Com todos os acessos ligados no banco, o garçom não vê nenhum manual da Frente de Caixa, do Estoque nem dos Relatórios, e o caixa não vê nenhum do
   garçom. Prova: a mesma, "nem com todas as permissões ligadas". Visto falhando.
3. O administrador vê todos, e o gerente vê todos menos os nove só do administrador. Prova: a mesma. Visto falhando no gerente.
4. A busca e a contagem só contam o que a pessoa vê: "sangria" não acha nada para o garçom. Prova: a mesma e `Manuais.test.jsx`, "a busca do garçom...".
   Visto falhando.
5. O acesso ligado traz os manuais da tela, e o desligado leva só os dela. Prova: `cargosDoManual.test.js`, "a permissão da pessoa", acesso por acesso. Visto
   falhando.
6. O gerente e o administrador não perdem manual por permissão desligada. Prova: a mesma. Já passava: segura a regra.
7. A seção de outro cargo não aparece, a busca não a acha e o tempo de leitura não a conta; o resto do artigo fica. Prova: a mesma, "a seção que ensina...",
   com a lista completa das seções escondidas de cada cargo, e `Manuais.test.jsx`. Visto falhando.
8. Artigo sem cargo definido só aparece para o administrador e reprova a suíte; cargo desconhecido, ausente ou com nome de método não vê nenhum; seção
   do mapa que não existe no artigo reprova. Prova: a mesma, "a falha é fechada". Visto falhando.
9. No computador, os quatro cargos têm um item "Manuais", no pé, que abre `/app/manuais` com os dele, e abrir o endereço direto dá o mesmo.
   Prova: `manuaisPorCargo.test.jsx`, "no computador", e `Sidebar.manuais.test.jsx`. Visto falhando.
10. O item passa pela pergunta de quem tem pedido não lançado na Frente de Caixa. Prova: `Sidebar.manuais.test.jsx`, "passa pela pergunta...". Visto falhando.
11. O menu não cresceu. Prova: a medida no navegador, antes e depois, em quatro tamanhos e três cargos, com todas as alturas iguais.
12. O cartão da Gestão leva ao mesmo endereço, e o "Ir para" de uma seção da Gestão a abre; seção que a pessoa não vê, ou que não existe, abre a grade.
    Prova: `AdminView.test.jsx` e `manuaisPorCargo.test.jsx`. Visto falhando.
13. No celular, os quatro cargos têm o cartão "Manuais", com ícone próprio, e abrem os deles sem sair do Palm; "Voltar aos manuais" volta à lista, e "Voltar"
    volta ao "Mais". Prova: `manuaisPorCargo.test.jsx`, "no celular", `apoio.manuais.test.js` e `MaisTab.test.jsx`. Visto falhando.
14. No celular, "Ir para" abre a versão do celular, já no começo dela, e a tela que só existe no computador abre lá. Prova: a mesma, em três telas, e a
    medida da rolagem no navegador (2.470 px no fim do artigo, 0 na tela aberta). Visto falhando.
15. Não é a tela inicial de ninguém. Prova: a mesma, "não é a tela inicial", nos quatro cargos, no computador e no celular; e "quem entra depois não cai nos
    manuais de quem saiu", com `LoginPage.test.jsx`. Visto falhando no login.
16. Quem não tem nenhuma tela, a assinatura bloqueada, a conta da plataforma e quem não entrou ficam como estavam, sem voltas. Prova: a mesma, quatro testes.
17. O endereço dos manuais é o único do app que pede só o login, e só abre a página dos manuais. Prova: a mesma, "é o único endereço...", que lê as
    rotas de verdade. Visto falhando.
18. O cargo mudado com um manual aberto troca a lista e fecha o artigo que deixou de ser da pessoa; o artigo dos dois continua aberto com as seções do
    cargo novo. Prova: `Manuais.test.jsx`, "a pessoa muda com a página aberta", e `manuaisPorCargo.test.jsx`, relendo o cadastro. Visto falhando.
19. Funciona sem internet. Prova: `manuaisPorCargo.test.jsx`, "funciona sem internet", e o pacote: os arquivos dos manuais estão na lista que o app guarda no
    aparelho.
20. Todo manual que o caixa e o garçom recebem termina no botão que abre a tela, ou, no Relatório do caixa de fábrica, em como abri-lo com a senha de um
    gerente. Prova: `Manuais.test.jsx`, "todo manual que o caixa e o garçom recebem...". Visto falhando.
21. Os textos dizem onde ficam os manuais e a quem pedir o que não é do cargo. Prova: `conteudoParte2.test.js`, três testes, e os guardas de rótulo, travessão
    e emoji. Escritos junto com o texto.
22. As telas cabem em 360 px, sem rolagem para o lado, e em 1366 por 768. Prova: as imagens conferidas na rodada (índice, artigo, fim do artigo, "Mais", a tela
    aberta pelo manual, e o menu).

## 8. Casos-limite
- **O caixa sem Frente de Caixa por exceção**, que só cuida do delivery: vê os do delivery, os de Clientes e os dos dois que estiverem ligados.
- **O caixa sem Palm:** perde só "Vender no balcão pelo celular", que ele não teria como abrir.
- **O garçom sem Palm:** fica com o painel da cozinha e o Reportar algo.
- **O garçom promovido a caixa** troca de lista na hora em que o cadastro é relido. Um manual não segura o cargo antigo na tela.
- **O caixa que era do Relatório pelo cadeado e ganha a permissão:** os outros manuais dos Relatórios aparecem.
- **Menu estreito:** no menu de 200 px (monitor de 1024) o item fica só com o nome, para caber na linha. Em janela de 768 a 1023 px os dois botões
  podem quebrar em duas linhas, como qualquer texto do menu.
- **Recarregar a Gestão aberta por um manual** volta à mesma seção, porque o endereço guarda qual era. Pelo menu ela abre na grade.
- **Aba com a versão antiga aberta:** continua com os manuais dentro da Gestão até recarregar.
- **Cargo gravado no banco que o sistema não conhece:** não vê o item, o cartão nem a página, e o endereço o leva para a tela inicial dele.

## 9. Ordem segura de publicação
Sem migration e sem ordem com o banco. É só o app.
1. Aplicar os textos da seção 11 nos arquivos da rodada 340, depois que ela entrar, e rodar a suíte: o teste do mapa acusa artigo novo sem cargo e seção que
   mudou de nome.
2. Mesclar e publicar.
3. Conferir com um login de garçom e um de caixa: o item no pé do menu, o cartão no "Mais", e a busca por "sangria" e por "radar".

**Para voltar atrás**, desfazer o commit. Nada fica gravado em lugar nenhum.

## 10. Resíduos
- **Com o caixa fechado, o Palm troca a tela inteira pelo aviso "Caixa fechado"**, e o garçom não chega ao "Mais". Ele lê os manuais no computador, ou quando o
  caixa abrir. Levar o cartão para o aviso mexe na tela da rodada 340: fica para o dono decidir.
- **"Reportar algo" mora no assunto "Configurações e assinatura"**, que é o título que o garçom e o caixa leem em cima dele. Mudar o assunto muda o id do artigo.
- **O gerente** (seção 3) espera a confirmação do dono, e também os dois manuais de Clientes para o garçom que tem Clientes ligado.
- **A tabela é nossa leitura de cada texto.** Trocar um artigo de cargo é uma linha no mapa e uma no teste.
- **O arquivo principal do app está com 3,79 MB**, e o app só guarda no aparelho arquivo de até 4,19 MB (`vite.config.js`). Não é desta rodada, que quase não o mudou, mas
  passar do limite tiraria o sistema inteiro do modo sem internet. Vale uma rodada para dividir o arquivo antes disso.

## 11. Textos para o integrador
**`conteudo/celular.js`** (rodada 340), no artigo `celular-sem-internet-ou-caixa-fechado`, que é do garçom. Um passo ensina a abrir o caixa, e isso já está no manual
do caixa ("Abrir o caixa", seção "Abrir pelo celular").
- Resumo, no fim: trocar "ele para e mostra o que fazer: abrir o caixa, verificar de novo ou sair." por "ele para e mostra o que fazer: verificar de novo ou sair."
- Seção "Caixa fechado", segundo passo: trocar "Quem pode abrir o caixa vê o botão “Abrir caixa”. Ele leva à “Frente de Caixa” já com a janela de abrir: informe o
  “Fundo de Caixa”, o dinheiro que já está na gaveta, e confirme." por "O botão “Abrir caixa” só aparece para quem abre o caixa: o Caixa, o Gerente ou o
  Administrador."
- Mesma seção, dica: trocar o começo, "Abrir o caixa é do Caixa, do Gerente e do Administrador, com acesso à Frente de Caixa. Sem internet, o aviso não oferece “Abrir
  caixa”: quando ela voltar, toque em “Verificar de novo”.", por "Sem internet, espere ela voltar para tocar em “Verificar de novo”.". O resto da dica fica.

No artigo `celular-aba-mais`, também do garçom:
- Fim do primeiro passo: depois de "“Relatórios” e “Clientes”.", acrescentar "O cartão “Manuais”, com o passo a passo das telas que você usa, aparece para todos."
- Dica, que fala do Financeiro e dos Relatórios: trocar por "Se uma tela que você usa não aparece aqui, fale com a gerência: ela pode não estar ligada para você."

No comentário do alto do arquivo, trocar "Tela nula de propósito: os manuais são lidos no computador, e o botão de ir para a tela abriria a tela do celular no
computador." por "Tela nula de propósito: no computador, o botão de ir para a tela abriria a tela do celular."

**`conteudo/vendas.js`** (rodada 340), no artigo `vendas-balcao`: o resumo promete a parte que o caixa não vê. Trocar por "Como fazer a venda rápida, sem pedir a
mesa e cobrando na hora."

Os textos foram postos nos dois arquivos, os testes dos manuais e os guardas rodaram verdes com eles, e os arquivos voltaram ao que eram.

**Se a rodada 340 criou artigo ou seção nova** nesses três arquivos: o artigo precisa de uma linha em `cargosDoManual.js` e na lista do teste; a seção nova segue o
artigo, e só entra no mapa se ensinar o trabalho de outro cargo.

**Guia do Jarvas** (`supabase/functions/_shared/guiaDoSistema.js`): a linha da Gestão continua certa, porque o gerente continua vendo o cartão. Para o Jarvas saber
responder onde ficam os manuais, na próxima vez que a função for publicada por outro motivo, acrescentar: `Manuais: no pé do menu do computador e, no
celular, no cartão "Manuais" da aba "Mais". Cada cargo lê os dele; o gerente lê também os do caixa e os do garçom.` As perguntas prontas não falam dos manuais.

**Notas de atualização:** "Os Manuais agora são para toda a equipe: no pé do menu do computador e, no celular, na aba Mais. Cada pessoa vê só os do cargo dela: o garçom
vê os do garçom, o caixa vê os do caixa, e o gerente vê também os dos dois para treinar a equipe."

**Backlog:** na TD116, a parte dos Manuais está feita. Ficam a transferência e a mesa pelo Palm, e a Ficha Técnica para quem cozinha.

## 12. Segurança
Revisão com as skills `security-review` e `security-audit` (modo guia), sobre o diff desta rodada. Nenhum achado.
- **Ninguém ganha dado nenhum.** A página dos manuais só mostra texto que já vem no pacote: não consulta o banco, não lê nem grava nada, e o que a RLS entrega a
  cada cargo não mudou.
- **O endereço que pede só o login** passa pela mesma conferência das outras telas: sem login vai para a entrada, com a assinatura bloqueada mostra o aviso, e quem
  não tem tela continua sem. Um teste lê as rotas de verdade e reprova qualquer outro endereço do app que nasça sem permissão, e confere que este só tem a página
  dos manuais dentro.
- **O garçom que abre os manuais no computador vê o menu lateral**, como já via na Cozinha. Os botões do caixa continuam só para os cargos do caixa.
- **A seção que o manual manda a Gestão abrir** é procurada entre as que a pessoa vê, com a permissão dela. Ela vem do estado da navegação, e não do endereço: um
  link de fora não a escolhe.
- **O destino depois do login** continua sendo só um endereço do próprio app, e a mudança só tira um caso.
- **O filtro é de tela, e não segura segredo** (seção 1). O conteúdo foi conferido: sem senha, chave, endereço interno, telefone nem nome de cliente.
- Não toca em RLS, credencial, arquivo, log nem dado de outro estabelecimento. Todo texto é desenhado pelo React, sem HTML cru.

## 13. Por que é intuitivo
A pessoa abre os manuais e encontra o trabalho dela, e só ele: nove artigos para o garçom, e não noventa e três. Não precisa saber em que área a tela mora nem escolher um
filtro. O item tem o mesmo nome e o mesmo ícone no computador, no celular e na Gestão, e fica no pé, junto do "Reportar algo", onde quem está com dúvida já olha. No
celular ele é mais um cartão no lugar de sempre, com o mesmo Voltar das outras telas. O manual que não é da pessoa não aparece trancado nem com aviso: simplesmente não está
ali. E cada um termina num botão grande que abre a tela que ele ensinou.

**Resultado:** 22 de 22 critérios em sim. 89 testes novos, e 4 antigos saíram com o comportamento que provavam. 21 versões estragadas do código, e as 21 reprovadas pelos testes. Lint sem
erro, suíte inteira verde com 15.031 testes, build limpo, sem migration e sem cenário de banco.
