# TD116, os Manuais: abertos para toda a equipe, cada cargo só com os dele (rodada 341)

## 1. Escopo
Pedido do dono em 2026-12-30, nas palavras dele: "Abre os manuais pra toda a equipe"; "Os manuais devem ser por cargo"; "O garçom não pode ver
manuais de caixa"; "E vice e versa".

Até aqui os Manuais (rodadas 226 a 228) só abriam dentro da Gestão, que o garçom não abre e o caixa só abre com Relatórios, e quem abria via todos.

1. **Cada pessoa vê só os manuais do cargo dela**: na lista, na busca, na contagem do que a busca achou, no tempo de leitura e no artigo aberto.
   Um manual de caixa nunca aparece para o garçom, e um do garçom nunca aparece para o caixa, nem com todos os acessos ligados.
2. **No computador**, um item "Manuais" no pé do menu, na mesma linha do "Reportar algo", para todos os cargos, no endereço próprio
   `/app/manuais`. O cartão "Manuais" da Gestão leva ao mesmo endereço.
3. **No celular**, um cartão "Manuais" na aba "Mais", com a mesma lista, a mesma busca e o mesmo artigo. O fim do artigo diz quando o passo a passo é na
   tela do computador (ajuste da revisão, seções 14 e 15).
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
- **No celular, o fim do artigo depende do que a versão do celular faz** (ajuste da revisão). Um segundo mapa, `regras/fimNoCelular.js`, diz isso artigo por
  artigo, e a dúvida é sempre "no computador". A medida é o título: a versão do celular faz, do começo ao fim, o que ele promete? A tabela está na seção 14.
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
  dividem a linha que era de um. Medido: a altura do menu é a mesma de antes em 1366x768, 1366x650, 1024x768 e 1920x1080, para o administrador, o caixa e o garçom,
  e desde o ajuste da revisão também de 768 a 1023 px, onde os dois ficam só com o nome.
- **O garçom vê primeiro o assunto dele.** "No celular" é o último assunto da lista geral; para ele vem na frente.
- **Uma página só.** A Gestão deixou de desenhar a própria cópia. O "Ir para" de uma seção dela (Ficha Técnica, Fornecedores) leva à Gestão já
  aberta na seção, e a seção é conferida a cada desenho: quem perde a permissão cai na grade.
- **As peças da tela foram para `src/features/manuais/componentes/`** (`git mv`), porque agora servem ao computador e ao celular. O celular não
  importa nada de `components/desktop`, e o lint confere.
- **Quem não tem nenhuma tela continua como estava**: lê que ainda não tem acesso, e o item não aparece. A rota usa a conferência de sempre
  (`PrivateRoute`), então o login, a assinatura bloqueada e a falta de tela se comportam como em qualquer endereço.
- **Quem entra depois de alguém que saiu com os manuais abertos vai para a tela inicial do cargo.** O login devolvia a pessoa ao último endereço, e
  os outros endereços a mandavam para casa por falta de permissão. Este não pede permissão, e ela cairia nos manuais. Quem só abre uma aba nova
  em `/app/manuais`, já com a sessão, vai para lá. O endereço é comparado com a regra do roteador, que também abre com a barra no fim e com maiúscula.

## 4. A tabela, para o dono conferir
"sim" é de fábrica; entre parênteses, o acesso que a pessoa precisa ter, que o cargo já tem de fábrica. "com X ligado" só aparece quando o
estabelecimento liga o acesso X para o cargo ou para a pessoa. O plano continua valendo antes: sem Delivery no plano, nenhum manual dele aparece.

De fábrica: garçom 10, caixa 25, gerente 85, administrador 94. Com tudo o que o cargo pode ter ligado: garçom 12, caixa 33. (Desde a rodada 342, com o manual de transferir itens
pelo celular; antes, 9, 25, 84 e 93, e 11 e 33. As outras contas deste spec são as da rodada 341.)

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
| `vendas-transferir` | Transferir itens ou a comanda inteira | não | sim (Frente de Caixa) | sim | sim | O garçom tem o dele, `celular-transferir-itens` (rodada 342). |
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
| `celular-transferir-itens` | Transferir itens para outra comanda | sim (Palm) | não | sim | sim | Rodada 342: o garçom transfere pelo celular, com a senha de um gerente ou administrador. O do caixa é `vendas-transferir`. |
| `celular-painel-do-garcom` | Acompanhar o próprio movimento no Painel do celular | sim (Palm) | não | sim | sim | Idem. |
| `celular-aba-mais` | Abrir as outras telas pela aba Mais | sim (Palm) | não | sim | sim | Idem. |
| `celular-vender-no-balcao` | Vender no balcão pelo celular | não | sim (Frente de Caixa e Palm) | sim | sim | É a Frente de Caixa no celular. O garçom não cobra. |
| `celular-sem-internet-ou-caixa-fechado` | Quando o celular fica sem internet ou o caixa está fechado | sim (Palm) | não | sim | sim | Idem. Um passo ensina a abrir o caixa: texto novo na seção 11. |

**As seções que não aparecem dentro de um artigo que a pessoa vê** (o gerente e o administrador veem todas). As que o caixa e o garçom veem estão escritas à mão, uma
por uma, em `cargosDoManual.test.js`: seção nova ou com outro nome reprova até alguém dizer de quem ela é.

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
  "Manuais" no menu Gestão continuam certas, porque o cartão continua lá. No ajuste, "Ligue o acesso" virou "Quando o Administrador liga o acesso": quem lê é o gerente.
- **Receber pedidos agendados** (ajuste): "Quem liga a chave “Agendar com a loja fechada” é a gerência." abre "O que o cliente vê". Sem a seção "Ligar", o caixa lia "a chave
  desligada" sem saber que chave é.
- **Três partes que a versão do celular não tem** (ajuste) dizem que são no computador: o preço da entrega pelo cardápio do cliente, a via de produção da cozinha e as duas
  chaves do cardápio online. Os três artigos terminam na versão do celular.

## 6. Arquivos
Novos:
- `src/features/manuais/regras/cargosDoManual.js` e `cargosDoManual.test.js`
- `src/features/manuais/desktop/PaginaDosManuais.jsx`, `PaginaDosManuais.css` e `RotaDosManuais.jsx`
- `src/pages/mobile/modulos/manuais/ManuaisModulo.jsx` e `ManuaisModulo.css`
- `src/features/manuais/manuaisPorCargo.test.jsx` (o app inteiro), `src/components/desktop/Sidebar.manuais.test.jsx` e
  `src/pages/mobile/pagina/apoio.manuais.test.js`
- `specs/manuais-por-cargo.md`
- No ajuste: `src/features/manuais/regras/fimNoCelular.js` e o teste, `src/pages/mobile/modulos/manuais/versaoDoCelular.js` e o teste, e
  `src/components/shared/BotaoFeedback.test.jsx`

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
- `src/components/shared/BotaoFeedback.jsx`, uma linha: sem ela o "Reportar algo" dizia "você estava em /app/manuais". No ajuste, o nome da tela passou a sair da regra
  do roteador, para o endereço com a barra no fim ou com maiúscula também ter nome.

**Testes de antes que mudaram**, com o motivo: em `conteudoParte2.test.js`, dois leem também a seção nova do Relatório, onde o texto foi parar, e um
deixa de fora o cartão Manuais da Gestão, que virou atalho sem permissão; em `Manuais.test.jsx`, os artigos de mentira ganharam o id de um de verdade,
porque é pelo id que o mapa decide, e os dois testes do "Voltar à Gestão" saíram com o botão; em `AdminView.test.jsx`, os dois que abriam os
manuais dentro da Gestão agora provam o endereço e a seção aberta pelo manual. Nenhuma conferência foi afrouxada.

## 7. Critérios de aceite
"Visto falhando" quer dizer rodado contra o comportamento de antes, com a falha pelo motivo do critério.

1. O garçom de fábrica vê exatamente os 10 dele (9 até a rodada 342), e o caixa exatamente os 25 dele. Prova: `cargosDoManual.test.js`, "os manuais de cada cargo", com as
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
11. O menu não cresceu. Prova: a medida no navegador, antes e depois, em quatro tamanhos e três cargos, com todas as alturas iguais. No ajuste, também em 768x1024, 800x600,
    900x700 e 1023x700: o pé do menu, que tinha duas linhas (100 px na tela baixa, 108 na alta), voltou a uma (54,5 e 62,5), a mesma altura das outras larguras.
12. O cartão da Gestão leva ao mesmo endereço, e o "Ir para" de uma seção da Gestão a abre; seção que a pessoa não vê, ou que não existe, abre a grade.
    Prova: `AdminView.test.jsx` e `manuaisPorCargo.test.jsx`. Visto falhando.
13. No celular, os quatro cargos têm o cartão "Manuais", com ícone próprio, e abrem os deles sem sair do Palm; "Voltar aos manuais" volta à lista, e "Voltar"
    volta ao "Mais". Prova: `manuaisPorCargo.test.jsx`, "no celular", `apoio.manuais.test.js` e `MaisTab.test.jsx`. Visto falhando.
14. No celular, "Ir para" abre a versão do celular, já no começo dela, quando ela faz o que o manual ensina (critério 23). Quando não faz, e quando a tela só existe no
    computador, abre a do computador. Prova: a mesma, e a medida da rolagem no navegador (2.470 px no fim do artigo, 0 na tela aberta). Visto falhando.
15. Não é a tela inicial de ninguém. Prova: a mesma, "não é a tela inicial", nos quatro cargos, no computador e no celular; e "quem entra depois não cai nos
    manuais de quem saiu", com `LoginPage.test.jsx`. Visto falhando no login.
16. Quem não tem nenhuma tela, a assinatura bloqueada, a conta da plataforma e quem não entrou ficam como estavam, sem voltas. Prova: a mesma, quatro testes.
17. O endereço dos manuais é o único do app que pede só o login, e só abre a página dos manuais. Prova: a mesma, "é o único endereço...", que lê as
    rotas de verdade. Visto falhando.
18. O cargo mudado com um manual aberto troca a lista e fecha o artigo que deixou de ser da pessoa; o artigo dos dois continua aberto com as seções do
    cargo novo. Prova: `Manuais.test.jsx`, "a pessoa muda com a página aberta", e `manuaisPorCargo.test.jsx`, relendo o cadastro. Visto falhando.
19. Funciona sem internet. Prova: `manuaisPorCargo.test.jsx`, "funciona sem internet", e o pacote: os arquivos dos manuais estão na lista que o app guarda no
    aparelho.
20. Todo manual com tela que o caixa e o garçom recebem termina no botão que abre a tela, ou, no Relatório do caixa de fábrica, em como abri-lo com a senha de um
    gerente. Prova: `Manuais.test.jsx`, "todo manual que o caixa e o garçom recebem...". Visto falhando. Os sem tela terminam sem botão, porque ensinam o próprio
    celular ou o pé do menu; o de vender no balcão ganhou o dele no celular (critério 23).
21. Os textos dizem onde ficam os manuais e a quem pedir o que não é do cargo. Prova: `conteudoParte2.test.js`, três testes, e os guardas de rótulo, travessão
    e emoji. Escritos junto com o texto.
22. As telas cabem em 360 px, sem rolagem para o lado, e em 1366 por 768. Prova: as imagens conferidas na rodada (índice, artigo, fim do artigo, "Mais", a tela
    aberta pelo manual, e o menu).

**Critérios do ajuste da revisão** (a prova sem arquivo é `manuaisPorCargo.test.jsx`, que abre o app inteiro):

23. No celular, "Fechar o caixa e conferir a gaveta" não termina no PDV rápido: o botão abre a Frente de Caixa do computador, onde está o "Fechar Caixa". "Vender no balcão pelo
    celular" termina no PDV rápido, sem sair do Palm. Dos 25 manuais de fábrica do caixa, nenhum dos 17 da Frente de Caixa termina no PDV rápido, e o mesmo vale para o
    Financeiro e o Cardápio do gerente. Prova: "no celular", com os 360 px, e `fimNoCelular.test.js`, com as listas escritas à mão. Visto falhando.
24. Antes do toque, o fim diz "Este passo a passo é feito na tela do computador." no lugar do convite, e o botão leva o aviso "melhor no computador", com o ícone e as palavras
    dos cartões do Mais. Vale também para a tela que só existe no computador (Painel, Notas Emitidas, seções da Gestão). O leitor de tela lê o aviso junto do botão. Prova:
    "no celular". Visto falhando.
25. Artigo que ninguém classificou é tratado como feito no computador, e reprova a suíte; a tela que ganhar uma versão do celular também. Prova: `fimNoCelular.test.js`, "na dúvida, é
    no computador", e `versaoDoCelular.test.js`. Visto falhando com um artigo tirado do mapa.
26. No computador nada muda: o mesmo convite, sem aviso, e o manual de vender pelo celular sem botão. Prova: "no computador nada muda". Já passava: segura a regra.
27. O pedido que a pessoa montava no Palm continua no carrinho quando ela volta da tela do computador. Prova: "o pedido que o caixa montava...". Já passava: segura a regra.
28. Com um manual aberto, tocar em "Manuais" no menu volta à lista, no alto dela e sem a busca; "Voltar aos manuais" continua devolvendo a busca. Prova: "com um manual aberto, tocar
    em Manuais...", e a medida no navegador (3.041 px no fim do artigo, 0 na lista). Visto falhando, a rolagem também.
29. A Gestão recarregada numa seção que a pessoa já não vê mostra a grade depois da releitura do cadastro, e quem tem a permissão não vê a grade piscar, mesmo quando a aba ainda não
    sabia dela. Prova: "a Gestão recarregada numa seção", que olha tudo o que a tela desenhou no caminho, e `AdminView.test.jsx`, "a permissão que cai com a seção aberta...". Visto falhando.
30. Quem entra depois de alguém que saiu em `/app/manuais/` ou `/app/Manuais` também vai para a tela inicial, e o "Reportar algo" diz "Manuais" nos dois. Prova: `LoginPage.test.jsx` e
    `BotaoFeedback.test.jsx`. Visto falhando.
31. Seção nova ou com outro nome num artigo do caixa ou do garçom reprova até alguém dizer de quem ela é. Prova: `cargosDoManual.test.js`, "cada seção que o ... lê foi escolhida para
    ele". Visto falhando com uma seção nova e com uma renomeada em `delivery.js`: nas duas, só este teste reprova.
32. O caixa sabe que chave é a do agendamento e de quem ela é; o gerente não lê a ordem de ligar acesso; as três partes que a versão do celular não tem dizem que são no computador.
    Prova: `conteudoParte2.test.js`, três testes. Visto falhando.
33. O fim do artigo cabe em 360 px nos dois casos, sem rolagem para o lado, e o pé do menu cabe em uma linha em 900 por 700 e em 1366 por 768. Prova: as imagens conferidas no ajuste.

## 8. Casos-limite
- **O caixa sem Frente de Caixa por exceção**, que só cuida do delivery: vê os do delivery, os de Clientes e os dos dois que estiverem ligados.
- **O caixa sem Palm:** perde só "Vender no balcão pelo celular", que ele não teria como abrir.
- **O garçom sem Palm:** fica com o painel da cozinha e o Reportar algo.
- **O garçom promovido a caixa** troca de lista na hora em que o cadastro é relido. Um manual não segura o cargo antigo na tela.
- **O caixa que era do Relatório pelo cadeado e ganha a permissão:** os outros manuais dos Relatórios aparecem.
- **Menu estreito:** no menu de 200 px (monitor de 1024) o item fica só com o nome, para caber na linha. No de 180 px (janela de 768 a 1023 px) o "Reportar algo" também fica
  só com o nome, e os dois continuam numa linha. Se um dia o texto não couber, por exemplo com a letra do aparelho maior, eles quebram em duas, como qualquer texto do menu.
- **Recarregar a Gestão aberta por um manual** volta à mesma seção, porque o endereço guarda qual era, se a pessoa ainda a vê. Pelo menu ela abre na grade.
- **O mesmo artigo termina em telas diferentes para dois cargos:** o do pedido agendado, no celular, termina no Delivery do celular para o caixa, que só lê a hora de
  preparar, e no do computador para a gerência, que lê também como ligar.
- **Gerente sem a Frente de Caixa, no celular:** "Vender no balcão pelo celular" fica sem botão, como já era, porque a tela que ele ensina não existe no computador.
- **Aba com a versão antiga aberta:** continua com os manuais dentro da Gestão até recarregar.
- **Cargo gravado no banco que o sistema não conhece:** não vê o item, o cartão nem a página, e o endereço o leva para a tela inicial dele.

## 9. Ordem segura de publicação
Sem migration e sem ordem com o banco. É só o app.
1. Aplicar os textos da seção 11 nos arquivos da rodada 340, depois que ela entrar, com a linha do teste que vai junto, e rodar a suíte: o teste do mapa acusa artigo novo sem cargo e seção que
   mudou de nome.
2. Mesclar e publicar.
3. Conferir com um login de garçom e um de caixa: o item no pé do menu, o cartão no "Mais", e a busca por "sangria" e por "radar".

**Para voltar atrás**, desfazer o commit. Nada fica gravado em lugar nenhum.

## 10. Resíduos
- **Com o caixa fechado, o Palm troca a tela inteira pelo aviso "Caixa fechado"**, e o garçom não chega ao "Mais". Ele lê os manuais no computador, ou quando o
  caixa abrir. Levar o cartão para o aviso mexe na tela da rodada 340: fica para o dono decidir.
- **"Reportar algo" mora no assunto "Configurações e assinatura"**, que é o título que o garçom e o caixa leem em cima dele. Mudar o assunto muda o id do artigo.
- **A tela do computador aberta no celular não tem no menu um caminho de volta ao Palm.** Volta-se pelo Voltar do aparelho, ou abrindo o sistema de novo, que no celular cai no Palm.
  Já era assim nos itens "Melhor no computador" das Configurações, e o conserto é no menu do computador, fora desta rodada. O pedido montado não se perde: fica guardado no
  aparelho (critério 27). O que veio do pedido da mesa não fica guardado, e volta pelo aviso da mesa, como em qualquer recarregar.
- **Partes pequenas que a versão do celular não tem** em artigos que terminam nela: mudar o nome de uma forma de pagamento, reimprimir, escolher o entregador e
  ligar os avisos do computador no Delivery. A tabela da seção 14 as diz.
- **O nome da tela no "Reportar algo"** falta para o Relatório, o Painel e a Gestão, e o relato sai com o endereço ("/app/relatorio"): a lista tem "/app/relatorios", que não existe. É
  de antes desta rodada.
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
computador." por "Tela nula de propósito: no computador, o botão de ir para a tela abriria a tela do celular. No celular, a tela do fim está em regras/fimNoCelular.js."

**Junto com esses textos, em `regras/cargosDoManual.test.js`**, no teste "a busca do garçom não acha nada do caixa, nem o contrário", trocar a linha
`for (const termo of ["sangria", "troco", "maquininha", "suprimento"]) expect(achados(comTudo("garcom"), termo), termo).toEqual([]);` por
`for (const termo of ["sangria", "troco", "maquininha", "suprimento", "fundo de caixa"]) expect(achados(comTudo("garcom"), termo), termo).toEqual([]);`.
Provado no ajuste, com a linha nova: sem os textos o teste reprova em "fundo de caixa", e com eles passa. Por isso ela não entrou agora.

**`conteudo/vendas.js`** (rodada 340), no artigo `vendas-balcao`: o resumo promete a parte que o caixa não vê. Trocar por "Como fazer a venda rápida, sem pedir a
mesa e cobrando na hora." E, no fim da seção "Fazer a venda", que não tem dica, acrescentar:
`dica: "Se a comanda pedir a mesa, o estabelecimento está no atendimento com mesa. Quem muda isso é a gerência.",`. Sem a seção "Ligar o atendimento de balcão", o caixa lê que a
comanda abre direto, e isso só vale no atendimento de balcão (o de fábrica é o salão, com mesa).

Os textos foram postos nos dois arquivos, os testes dos manuais e os guardas rodaram verdes com eles, também no ajuste, e os arquivos voltaram ao que eram.

**Se a rodada 340 criou artigo ou seção nova** nesses três arquivos: o artigo precisa de uma linha em `cargosDoManual.js` e na lista do teste; a seção nova segue o
artigo, só entra no mapa se ensinar o trabalho de outro cargo, e, se o caixa ou o garçom a leem, o título entra na lista de `cargosDoManual.test.js` (critério 31). O artigo novo
que leva a uma tela com versão do celular precisa também de uma linha em `fimNoCelular.js`. Conferido em 2026-12-30: a rodada 340 mudou passos e dicas, e não criou artigo nem seção.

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
- **Ajuste da revisão, visto de novo com as duas skills:** nenhum achado. A tela do computador aberta pelo celular passa pela rota de sempre, que confere o login, a assinatura, o plano
  e a permissão, e o botão só aparece para quem a abre. O endereço vem do texto do manual, e nunca da pessoa. A Gestão ficou mais fechada: a seção sai da tela quando a permissão cai. O
  destino depois do login continua sendo um endereço do próprio app, e a comparação nova só tira casos. O "Reportar algo" manda o nome da tela, como antes.
- Não toca em RLS, credencial, arquivo, log nem dado de outro estabelecimento. Todo texto é desenhado pelo React, sem HTML cru.

## 13. Por que é intuitivo
A pessoa abre os manuais e encontra o trabalho dela, e só ele: nove artigos para o garçom, e não noventa e três. Não precisa saber em que área a tela mora nem escolher um
filtro. O item tem o mesmo nome e o mesmo ícone no computador, no celular e na Gestão, e fica no pé, junto do "Reportar algo", onde quem está com dúvida já olha. No
celular ele é mais um cartão no lugar de sempre, com o mesmo Voltar das outras telas. O manual que não é da pessoa não aparece trancado nem com aviso: simplesmente não está
ali. E o fim de cada manual com tela diz a verdade: o botão grande abre a tela em que os passos funcionam. No celular, quando ela é a do computador, a frase diz isso antes do
toque, com as mesmas palavras e o mesmo ícone que os cartões do Mais usam para a tela sem versão do celular (hoje nenhum cartão está nesse caso) e que as Configurações do celular já usam. No menu, tocar em "Manuais" sempre mostra a lista.

## 14. O fim de cada manual, no celular
Todo artigo cuja tela tem versão do celular, com o que ela faz, lido na tela e no texto. A pergunta é uma só: ela faz, do começo ao fim, o que o título do manual promete? Na dúvida, é no
computador. A tela que só existe no computador (Painel, Notas Emitidas, Feedbacks, Configuração Fiscal e as seções da Gestão) não está aqui: termina sempre lá, com o mesmo aviso. No
computador, nada disto vale: cada manual termina na tela dele, como antes.

| Artigo | Título | Onde termina, no celular | O que a versão do celular faz |
|---|---|---|---|
| `caixa-abrir` | Abrir o caixa | computador | O PDV rápido não abre o caixa. Quem lê já está com ele aberto: fechado, o Palm mostra só o aviso com o botão de abrir. |
| `caixa-fechar` | Fechar o caixa e conferir a gaveta | computador | Não fecha o caixa. |
| `caixa-retirada-e-reforco` | Retirar dinheiro (sangria) e colocar troco (suprimento) | computador | Não retira nem coloca dinheiro. |
| `caixa-saldo-do-dia` | Ver o saldo do dia | computador | Não mostra o saldo do dia. |
| `caixa-sem-internet` | O caixa sem internet | computador | Fechar, retirar, dar desconto e as vendas de hoje que faltam são da tela do computador. |
| `vendas-abrir-comanda` | Abrir uma comanda ou mesa e lançar o pedido | computador | Não tem comanda nem mesa. |
| `vendas-buscar-produto` | Achar o produto pela busca ou pelo botão Categorias | computador | Tem a busca, mas não o botão Categorias, o código nem os combos ao lado do produto, e o manual parte da comanda aberta. |
| `vendas-cliente-na-comanda` | Pôr o cliente na comanda | computador | Não tem cliente na venda. |
| `vendas-transferir` | Transferir itens ou a comanda inteira | computador | Não tem comanda. |
| `vendas-reimprimir` | Reimprimir a comanda da cozinha, a conta e o comprovante | computador | Imprime só a venda dele, e não a comanda da cozinha nem a conta de uma comanda. |
| `vendas-receber` | Finalizar a comanda e receber | computador | Cobra a venda dele, sem comanda, sem dividir a conta e sem a taxa de serviço. |
| `vendas-desconto-acrescimo` | Dar desconto ou cobrar acréscimo | computador | Não tem desconto nem acréscimo. |
| `vendas-cancelar-item` | Cancelar um item da comanda | computador | Não cancela item lançado. |
| `vendas-cancelar-comanda` | Cancelar uma comanda | computador | Não tem comanda. |
| `vendas-cancelar-venda-paga` | Cancelar uma venda já paga | computador | Não mostra nem cancela venda paga. |
| `vendas-cpf-na-nota` | Pôr o CPF na nota fiscal | computador | Não pergunta o CPF: a nota da venda dele sai sem identificar o cliente. |
| `vendas-balcao` | Vender no balcão, sem mesa | computador | Ensina a venda pela comanda. A do celular tem outros passos, no manual de baixo. |
| `celular-vender-no-balcao` | Vender no balcão pelo celular | celular | É a tela dele. O artigo não tem tela no computador, e no celular ganhou o botão “Ir para PDV”. |
| `cardapio-cadastrar-produto` | Cadastrar e editar um produto | computador | O Cardápio do celular é consulta de preço, e não cadastra nem edita. |
| `cardapio-categorias` | Organizar as categorias | computador | Só filtra pela categoria. |
| `cardapio-tirar-do-cardapio` | Tirar um produto do cardápio sem apagar | computador | Tem Pausar, Reativar e Voltou, mas não a coluna “Situação” que o manual ensina, nem “Excluir”. |
| `cardapio-insumo-e-producao` | Cadastrar insumo e item de produção | computador | Não cadastra. |
| `cardapio-subprodutos` | Cadastrar subprodutos (acompanhamentos) | computador | Não tem subproduto. |
| `cardapio-combos` | Montar combos | computador | Não tem combo. |
| `cardapio-grupos-de-escolha` | Criar escolhas e adicionais no produto | computador | Não edita o produto. |
| `estoque-dar-entrada` | Dar entrada de mercadoria no estoque | computador | Só conta: grava o saldo contado, e não soma o que chegou. |
| `estoque-contar-e-corrigir` | Contar o estoque e corrigir o saldo | celular | A contagem é a seção “Contar no celular” do manual. Nos produtos com unidade de compra, é só por ela. |
| `estoque-minimo-e-aviso` | Estoque mínimo e o aviso de estoque baixo | computador | Mostra os alertas, e não muda o mínimo. |
| `cozinha-painel-de-producao` | Usar o painel de produção da cozinha | celular | Faz tudo, menos imprimir a via de produção. |
| `relatorios-abrir-o-relatorio` | Abrir o Relatório, escolher o período e exportar | computador | É o resumo de hoje, da semana ou do mês, sem abas e sem exportar. |
| `relatorios-conferir-as-vendas` | Conferir as vendas e reimprimir um comprovante | computador | Não lista as vendas. |
| `relatorios-desempenho` | Comparar o desempenho entre períodos | computador | Compara só com o período anterior, sem as escolhas nem os quadros da aba. |
| `relatorios-cancelamentos-e-fechamentos` | Conferir cancelamentos e fechamentos de caixa | computador | Não tem as abas. |
| `relatorios-historico-e-acessos` | Ver o histórico de ações e os acessos da equipe | computador | Não tem as abas. |
| `relatorios-delivery-e-frente-de-caixa` | Comparar o delivery com a frente de caixa | computador | Não separa o delivery. |
| `financeiro-lancar-uma-conta` | Lançar uma conta a pagar ou a receber | computador | O Financeiro do celular é só consulta. |
| `financeiro-marcar-conta-como-paga` | Marcar uma conta como paga ou recebida | computador | Só consulta: não dá baixa. |
| `financeiro-fluxo-de-caixa-e-lucro` | Acompanhar o fluxo de caixa e o lucro | computador | Mostra o previsto e as taxas, mas não o lucro nem o que já entrou e saiu. O manual diz isso em “No celular”. |
| `financeiro-cadastrar-cliente` | Cadastrar e editar um cliente | computador | Não cadastra, não edita e não exclui. |
| `financeiro-receber-o-fiado` | Receber o fiado de um cliente | celular | Mostra as contas em aberto e registra o pagamento. |
| `financeiro-encontrar-clientes-e-aniversariantes` | Encontrar clientes e os aniversariantes do mês | computador | Busca por nome e telefone, mas não filtra os aniversariantes, a origem nem o endereço. |
| `equipe-criar-usuario` | Criar um usuário para um funcionário | computador | Usuários não tem versão do celular. |
| `equipe-o-que-cada-cargo-ve` | O que cada cargo vê no sistema | computador | Onde se confere é na aba Usuários. |
| `equipe-permissoes-por-cargo` | Mudar o que um cargo acessa | computador | É na aba Usuários. |
| `equipe-excecao-por-funcionario` | Dar ou tirar um acesso de um funcionário só | computador | É na aba Usuários. |
| `equipe-senha-de-gerente` | A senha de gerente: quando o sistema pede e como trocar | computador | Trocar a senha é na aba Usuários. |
| `configuracoes-jeito-de-trabalhar` | Ajustar o jeito de trabalhar do estabelecimento | computador | A Geral do celular liga a taxa e muda o alerta de validade. O tipo de atendimento, a porcentagem e o limite de retirada não estão lá. |
| `configuracoes-nome-e-logo` | Colocar o nome e o logo do estabelecimento | computador | Identidade não tem versão do celular. |
| `configuracoes-impressora` | Configurar a impressora | computador | Impressão não tem versão do celular. |
| `configuracoes-formas-de-pagamento` | Escolher as formas de pagamento do caixa | celular | Liga, cria e tira forma de pagamento, cadastra a chave Pix, o QR Code na conta, as taxas e a maquininha. Só mudar o nome de uma forma fica no computador. |
| `configuracoes-situacao-da-assinatura` | Ver a situação da assinatura | computador | Minha assinatura não tem versão do celular. |
| `configuracoes-pagar-a-assinatura` | Pagar a assinatura e escolher o período | computador | Idem. |
| `configuracoes-cancelar-a-assinatura` | Cancelar a assinatura | computador | Idem. |
| `configuracoes-radar-de-oportunidades` | Ligar o Radar de oportunidades do garçom | celular | É a mesma lista, com a escolha salva na hora. |
| `configuracoes-qr-code-na-mesa` | Pôr QR Code nas mesas | computador | Só liga e desliga. Escolher as categorias e imprimir são do computador. |
| `delivery-horario-automatico` | Abrir e fechar o delivery no horário certo | celular | Liga, marca os dias e os horários e salva. As duas chaves do cardápio online ficam no computador. |
| `delivery-abrir-e-fechar` | Abrir e fechar o delivery | computador | O Delivery do celular é a lista de pedidos, sem o botão de abrir e fechar. |
| `delivery-atender-os-pedidos` | Atender os pedidos do delivery | celular | Anda com o pedido, cancela (a gerência) e abre o WhatsApp. O entregador, a via impressa, o cardápio do cliente e os avisos em qualquer tela (“Ativar avisos”) ficam no computador; no celular o som é ligado pela faixa “Ativar som dos pedidos”. |
| `delivery-agendar-com-a-loja-fechada` | Receber pedidos agendados com a loja fechada | celular para o caixa, computador para a gerência | O caixa só lê a hora de preparar, que o celular faz. A gerência lê também como ligar, que é na aba “Entrega e taxas”. |
| `delivery-fechamento` | Conferir o fechamento do delivery | computador | Não tem a aba. |
| `delivery-montar-o-cardapio` | Montar o cardápio do delivery | computador | Não tem a aba. |
| `delivery-complementos` | Criar complementos e adicionais | computador | Não tem a aba. |
| `delivery-entregadores` | Cadastrar e pagar os entregadores | computador | Não tem a aba. |
| `delivery-entrega-e-taxas` | Definir a entrega e as taxas | computador | Não tem a aba. |

## 15. Ajuste da revisão
A revisão aprovou a rodada com dez pontos. Os dez foram conferidos no código e corrigidos; nenhum foi contestado.

1. **No celular, "Ir para" abria a versão do celular mesmo quando ela não faz o que o manual ensina.** Um mapa só, `regras/fimNoCelular.js`, diz isso artigo por artigo, depois de lidos
   os 64 textos e as nove telas do celular (seção 14). Quando não faz, o fim do artigo diz "Este passo a passo é feito na tela do computador." e o botão abre essa tela, com o aviso dos cartões
   do Mais. A frase é "na tela do computador", e não "no computador", porque o botão abre a tela ali mesmo, no celular, e porque "Abrir o caixa" ensina também a abrir pelo celular.
   Critérios 23 a 27.
2. **A tela que só existe no computador saía do Palm sem avisar.** Mesma frase e mesmo aviso. Critério 24.
3. **Com um manual aberto, "Manuais" no menu não fazia nada.** Recomeça na lista. A chave ficou no quadro que rola, e não só no conteúdo: sem isso a lista aparecia no meio, na altura do
   fim do artigo. Critério 28.
4. **A Gestão recarregada ficava numa seção que a pessoa já não vê.** A seção é conferida a cada desenho. Guardar a seção pedida, e não só a que se via ao montar, evita também que quem
   acabou de ganhar a permissão caia na grade. Critério 29.
5. **`/app/manuais/` e `/app/Manuais` escapavam da regra do login.** A comparação é a do roteador. O "Reportar algo" tinha a mesma, em todas as telas, e foi corrigido junto. Critério 30.
6. **Duas seções escondidas deixavam o caixa sem explicação.** A do delivery foi corrigida; a de `vendas.js` está na seção 11, com o texto exato. Critério 32.
7. **Seção nova aparecia sem ninguém decidir.** As seções do caixa e do garçom estão escritas à mão no teste. Critério 31.
8. **"fundo de caixa" na busca do garçom** só passa com os textos da rodada 340: a linha do teste está na seção 11, provada dos dois jeitos.
9. **"Ligue o acesso"** era ordem para quem não liga acesso de ninguém. Critério 32.
10. **De 768 a 1023 px o menu crescia uma linha.** Resolvido na tela: os dois botões ficam só com o nome, na mesma letra. Critério 11.

**Três frases a mais, fora da lista:** três partes de manuais que terminam na versão do celular ensinavam algo que ela não tem, e agora dizem "no computador" (seção 5).

**Testes de antes que mudaram no ajuste:** em `manuaisPorCargo.test.jsx`, dois do "Ir para" no celular deram lugar aos dos critérios 23 e 24, porque um provava que "Ajustar o jeito de trabalhar"
abria as Configurações do celular, que não fazem isso. As conferências que valiam ficaram: a versão do celular das Configurações, a seção da Gestão e as Notas Emitidas. Nenhuma foi afrouxada.

**Na integração:** os textos da seção 11 foram aplicados em `celular.js` e `vendas.js`, com a linha "fundo de caixa" no teste, e os três menores da revisão do ajuste foram corrigidos: a seção
"Ouvir o aviso de pedido novo" diz o que é do computador e o que é do celular, o aviso "melhor no computador" fica embaixo do botão também no tablet, e a seção 13 não diz mais que a pessoa já
conhece o aviso dos cartões do Mais.

**Resultado:** 33 de 33 critérios em sim. Na rodada, 89 testes novos, e 4 antigos saíram com o comportamento que provavam; no ajuste, 45 novos, e 2 antigos substituídos. 21 versões estragadas do
código na rodada e 26 no ajuste, todas reprovadas pelos testes (uma do ajuste só depois de um teste a mais). Lint sem erro, suíte inteira verde com 15.074 testes, build limpo, sem migration e sem
cenário de banco.
