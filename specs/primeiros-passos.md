# Primeiros passos: do sistema vazio até a primeira venda

## 1. Escopo
Quem acabou de contratar cai na Frente de Caixa com tudo vazio e sem saber por onde começar. Esta rodada
põe ali, e no Dashboard, um guia de quatro passos que leva até a primeira venda e depois some:

1. **Cadastrar o cardápio** (abre Cadastro Produtos).
2. **Dizer como é o atendimento** (Salão, com mesa, ou Balcão, sem mesa, num toque, sem trocar de tela).
3. **Cadastrar a equipe** (abre Configurações, aba Usuários), com **Pular**.
4. **Abrir o caixa e fazer a primeira venda** (na Frente de Caixa, abre a janela do caixa e depois a nova
   comanda; no Dashboard, leva para a Frente de Caixa).

Cada passo se marca sozinho quando o dado existe. O próximo é o único em destaque e o único com botão; os
feitos viram uma linha discreta com o visto; o progresso é dito em palavras ("2 de 4"). Com o caixa fechado, a
Frente de Caixa traz também, fora da lista e sem destaque, a ação **Abrir caixa** (ajuste da revisão). Dá para recolher, e
na primeira venda aparece "Parabéns pela primeira venda!" uma vez.

Junto, porque o passo 2 dependia disso: em Configurações, Geral, tocar em Salão quando ele ainda era só o
padrão do sistema não gravava nada. Agora grava, porque quem confirma o padrão está respondendo.

E, no terceiro ajuste da revisão, o aviso **Caixa fechado** do celular, que toma a tela inteira, ganhou saída: Abrir
caixa para quem pode abrir, Verificar de novo e Sair para todo mundo, no estabelecimento novo e no fechado de todo dia.

## 2. Fora de escopo
- Cadastro de mesas, Kora Printer e a parte do Console (que já mostra quem nunca vendeu).
- Mudar a tela inicial do dono novo.
- O guia dentro do Palm, no celular. Fica registrado como próximo passo em
  `docs/05_FLUXOS/ativar-novo-estabelecimento.md`. O aviso Caixa fechado do celular entrou no terceiro ajuste da revisão.
- Migration: não há. Tudo cabe em `config`, chave e valor.
- Produtos, celular do PDV, checkout, delivery, estoque e cozinha: são de outras rodadas em curso.

## 3. Origem e decisões que este item honra
- Rodada 234. Pedido do dono de 2026-12-22, aprovado.
- Decisões que vieram prontas: onde aparece (Frente de Caixa e Dashboard), para quem (administrador e
  gerente), até quando (enquanto não houver **nenhuma** venda), os quatro passos e sem migration.
- Decisão 044 (quadro Falta configurar) e decisão 017 (o modo de atendimento é do estabelecimento).
- **Conferido no código antes de escrever:**
  - `rotaInicialPermitida` manda quem tem `pdv` para `/app/pdv`, e com o caixa fechado a tela é só o aviso
    "Caixa fechado", sem cabeçalho. Um guia só no cabeçalho não apareceria para o dono novo. **Corrigido no
    ajuste da revisão:** para o dono recém-contratado a tela não vinha fechada, vinha aberta. Agora vem fechada.
  - `provisionar_tenant` (20260917) semeia a assinatura, 4 grupos de categoria e 24 unidades de medida.
    Não semeia produto, configuração nem pessoa além do administrador. Nenhum passo nasce feito por engano.
    Também não grava `caixa_aberto`: o banco lê a falta da chave como caixa fechado, e o app lia como aberto
    (corrigido na abertura para quem não tem venda nos 90 dias, no ajuste da revisão; no celular da gerência, só no
    terceiro ajuste).
  - `config` é gravada por gerente e administrador (`config_write_gerente_admin`), mas o gerente não tem a
    permissão Configurações. Por isso o passo 2 se resolve no próprio guia.
  - `users` só é lida inteira pelo administrador (`users_select_admin`); o gerente lê a própria linha
    (`users_select_self`). A contagem de pessoas dele daria sempre 1.
  - **O banco esconde linhas sem dar erro** quando a mensalidade está bloqueada (regra RESTRICTIVE
    `vendas_assinatura_select`), quando o token é de outro estabelecimento e quando o token não traz um
    cargo que lê vendas. A lista vazia é igual à de quem nunca vendeu.
  - Na abertura, a lista de produtos só é trocada quando vem com alguma linha
    (`CoordenacaoDaCarga.jsx`): lista vazia em memória tanto pode ser "não há" quanto "não carregou", e na
    troca de login sem recarregar a página pode sobrar a do estabelecimento anterior.
- **Decisões tomadas aqui:**
  - **Só mostra com certeza.** A regra pura `situacaoDaConferencia` exige: carga terminada, configuração
    lida do banco para este estabelecimento, token deste estabelecimento com cargo de gerente ou
    administrador, equipe lida, nada esperando envio e mensalidade confirmada e em dia. Só então o app
    pergunta ao banco se há venda. Faltou qualquer uma, não mostra nada e a tela fica como era.
  - **Restaurante com venda não paga leitura.** Se o app já tem venda na tela (os últimos 90 dias), a
    pergunta nem é feita. Sem venda nos 90 dias, ela é uma linha, só o `id`, sem recorte de data. Venda
    cancelada e venda do delivery contam: o estabelecimento já passou pelo caminho.
  - **Convivência com o Falta configurar: um de cada vez.** Enquanto o guia está na tela, o Falta configurar
    não aparece, nem no Dashboard nem no cabeçalho do caixa. O Radar pede para classificar categorias de um
    cardápio que ainda não existe, e a nota fiscal depende de certificado, que leva dias; nenhum dos dois
    impede a primeira venda, e duas listas de tarefa lado a lado deixariam o dono sem saber qual seguir. No
    Dashboard o guia diz isso ("Nota fiscal e Radar de oportunidades ficam para depois da primeira venda, no
    quadro Falta configurar."), e a configuração fiscal continua em Gestão para quem quiser adiantar.
    Enquanto a pergunta ao banco não volta, nenhum dos dois aparece, para um não ser trocado pelo outro.
    `regras/pendencias.js` e `hooks/usePendenciasDeConfiguracao.js` (PR 316) não foram tocados.
  - **Com o caixa fechado**, o guia ocupa o lugar do aviso "Caixa fechado", que estava sozinho na tela: ele
    já diz para abrir o caixa, na hora certa, e deixa abrir antes a quem já precisa. Recolhido, vira uma linha
    e o aviso volta.
  - **Com o caixa aberto**, o guia é um botão no cabeçalho ("Primeiros passos, 2 de 4"), no lugar do botão
    das configurações pendentes, e abre por cima só quando tocam. A tela de vender não muda de lugar.
  - **O cabeçalho do painel deixou de crescer.** Com um aviso ao lado do Saldo do dia, o título quebrava em
    três linhas em 1024 e 1280 de largura (156 e 117 px de altura, medidos no navegador, e já era assim com o
    aviso de configuração pendente). A coluna do meio, vazia, cede o lugar: 71 e 75 px, a altura de uma linha só.
  - **Modo confirmado** é a chave `modo_pdv` existir no banco com um valor válido. Não precisou de chave
    nova: o padrão continua valendo para operar, mas não conta como resposta.
  - **Pular** grava a chave nova `primeiros_passos_equipe_pulada` em `config`, por estabelecimento, e só
    vale depois que o banco aceita. O passo fica como "Pulado", e vira "Feito" se alguém for cadastrado.
  - **Gerente logado já é a segunda pessoa**, porque o primeiro acesso é sempre do administrador. O passo da
    equipe nasce feito para ele, e ele nunca é mandado às Configurações. Quem não tem a permissão da tela
    (por ajuste individual) lê "Seu acesso não abre esta tela. Fale com o administrador.", sem botão.
  - **Produto vendável** é a mesma regra das telas de venda (`produtoVendavel`, TD033): insumo, item de
    produção e produto desligado não contam. E tem de ser deste estabelecimento, pelo `tenant_id`.
  - **Recolher** vale neste aparelho e para este estabelecimento (`localStorage`). É preferência de tela, não
    decisão do estabelecimento.
  - **Parabéns uma vez.** Só para administrador e gerente, na primeira tela de painel depois da venda, flutuando
    (não empurra nada). Some no toque ou em 20 segundos e não volta. Quem troca de tela antes de ver recebe
    na tela seguinte. Venda que o banco recusou sai da lista e o guia volta.
  - A janela Abrir Caixa do guia faz o mesmo que o botão do fim do menu (mesma função do banco, mesmo
    registro de quem abriu, mesmo aviso de falha). O botão do menu mora em `DesktopLayout.jsx`, fora do
    território desta rodada; ver Resíduos.
- **Por que é intuitivo:** responde "e agora?" com uma coisa só para fazer, na língua do balcão; o que se
  resolve num toque se resolve ali; nada precisa ser marcado à mão; e, quando termina, sai da frente.

## 4. Arquivos afetados
Novos, em `src/features/configuracoes/`:
- `regras/primeirosPassos.js` (as regras puras) e `dados/primeirosPassos.js` (o cardápio, só as colunas da regra, e
  de quem é a sessão em uso)
- `hooks/usePrimeirosPassos.js` e `hooks/useJanelaAbrirCaixa.js` (ajuste 1, no lugar de `AbrirCaixaDoGuia.jsx`)
- `desktop/PrimeirosPassos.jsx` e `.css`, `PassoDaVez.jsx`, `AvisoPrimeirosPassos.jsx`,
  `ParabensPrimeiraVenda.jsx` e `.css`
- `desktop/BotaoComPainel.jsx` e `.css` (o botão com painel que o `AvisoFaltaConfigurar.jsx` já tinha, agora
  dividido com o guia)

Alterados:
- `src/features/caixa/dados/vendas.js` (`existeAlgumaVenda`)
- `src/features/configuracoes/dados/config.js` (a chave nova na lista da abertura)
- `src/features/configuracoes/desktop/AvisoFaltaConfigurar.jsx`, `GeralTab.jsx` e `GeralTab.css` (novo, ajuste da
  revisão)
- `src/app/CoordenacaoDaCarga.jsx` (ajuste da revisão: só o trecho que lê a configuração na abertura)
- `src/pages/mobile/chrome/Guarda.jsx` e `.css`, e `src/pages/MobilePage.jsx`, só a guarda do caixa fechado (terceiro
  ajuste da revisão)
- `src/context/ConfigProvider.jsx` (`configLidaDe`, `modoPdvConfirmado`, `equipePulada`, `pularEquipe` e, no
  ajuste 1, `caixaNuncaAberto`)
- `src/features/pdv/regras/modoPdv.js` (`modoPdvFoiEscolhido`, `ATENDIMENTOS`)
- `src/features/pdv/desktop/index.jsx`, `pdv/CabecalhoPdv.jsx` e `PDVView.css`
- `src/features/dashboard/desktop/DashboardView.jsx`
- `docs/05_FLUXOS/ativar-novo-estabelecimento.md`
- `src/test/sessaoDeTeste.js` (ajudante de teste: token com cargo e estabelecimento escolhidos)

## 5. Critérios de aceite
1. Estabelecimento sem venda nenhuma: administrador e gerente veem o guia na Frente de Caixa e no Dashboard.
   Prova: `PDVView.primeirosPassos.test.jsx` ("estabelecimento novo vê o guia no lugar do aviso de caixa
   fechado"), `DashboardView.test.jsx` ("com o guia na tela, o Falta configurar espera...") e
   `AppContext.primeirosPassos.test.jsx`, com o contexto de verdade ("dono que acabou de contratar vê o
   guia, com nada feito").
2. Restaurante que já vende nunca vê o guia, nem por um instante, inclusive com a última venda há mais de 90
   dias. Prova: `usePrimeirosPassos.test.jsx` ("restaurante com venda na tela: não mostra e nem pergunta ao
   banco", "última venda há mais de 90 dias...") e `AppContext.primeirosPassos.test.jsx`, que guarda todo
   desenho da tela e cobra que nenhum mostrou.
3. Leitura que falhou, que ainda carrega, ou que o banco pode ter escondido (mensalidade bloqueada, token de
   outro estabelecimento, sem cargo ou com cargo que não lê vendas) não mostra o guia. Prova: os casos de
   `situacaoDaConferencia` em `primeirosPassos.test.js`, os quatro de falha em `usePrimeirosPassos.test.jsx`
   e os sete de `AppContext.primeirosPassos.test.jsx`. As sete portas foram desligadas no código, uma por
   vez, e em todas pelo menos um teste falhou.
4. Caixa e garçom não veem nem disparam leitura. Prova: `usePrimeirosPassos.test.jsx`.
5. A pergunta é leve: uma linha, só o `id`, sem data; o cardápio pede quatro colunas, nunca todas. Prova:
   `vendas.test.js` ("lê no máximo uma linha...") e `dados/primeirosPassos.test.js`.
6. Cada passo se marca pelo dado real, o próximo é o primeiro que falta, e nada semeado conta. Prova:
   `montarPrimeirosPassos` e `temProdutoParaVender` em `primeirosPassos.test.js`.
7. O salão, que é o padrão, só conta depois de confirmado, e a confirmação é gravada, no guia e em
   Configurações. Prova: `ConfigProvider.primeirosPassos.test.jsx`, `GeralTab.test.jsx` e
   `AppContext.primeirosPassos.test.jsx` ("o que foi respondido volta feito ao reabrir").
8. Pular grava por estabelecimento, volta ao reabrir, e a recusa do banco é dita na tela. Prova:
   `ConfigProvider.primeirosPassos.test.jsx`, `config.test.js` (a guarda das chaves da abertura) e
   `PrimeirosPassos.test.jsx` ("se não der para salvar, diz o que houve e deixa tocar de novo").
9. Ninguém é mandado para uma tela que não abre. Prova: `primeirosPassos.test.js` ("gerente nunca é mandado
   às Configurações...") e `PrimeirosPassos.test.jsx` ("quem não abre a tela não é mandado para ela").
10. Na lista, só o passo da vez tem botão; os feitos ficam discretos; o progresso é dito em palavras; recolher
    não perde o guia. A única ação fora da lista é a do critério 26. Prova: `PrimeirosPassos.test.jsx` e `usePrimeirosPassos.test.jsx` ("recolhe neste
    aparelho...").
11. O último passo abre o caixa ali mesmo, com o registro de quem abriu, e depois a nova comanda; se não
    abrir, avisa e deixa tentar de novo. Prova: `PDVView.primeirosPassos.test.jsx`.
12. Com o caixa aberto, o guia não empurra a grade nem cobre a tela sem pedirem. Prova:
    `PDVView.primeirosPassos.test.jsx` ("fica num botão do cabeçalho...") e a medida no navegador: cabeçalho
    de 71 px em 1024x600 e 75 px em 1280x720 e 1366x768, uma linha só (antes, 156, 117 e 75 px).
13. Na primeira venda, os parabéns aparecem uma vez e o Falta configurar volta. Prova: os testes "a primeira
    venda" de `usePrimeirosPassos.test.jsx` e o de `PDVView.primeirosPassos.test.jsx`.
14. O guia e o Falta configurar nunca aparecem juntos, nem um pisca no lugar do outro. Prova:
    `DashboardView.test.jsx` e `PDVView.primeirosPassos.test.jsx`.

## 6. Edge cases
- **Voltar de outra tela:** o guia já abre desenhado, sem piscar, e confere de novo por baixo. A falha nessa
  segunda conferência não desmente a primeira.
- **Outro login no mesmo navegador, sem recarregar:** o que foi lido para um estabelecimento (conferência,
  configuração, produtos, equipe) não vale para o outro.
- **Sem internet:** a abertura vem da cópia do aparelho, que não é o banco, e o guia não aparece. Venda ou
  pedido esperando envio também segura a primeira conferência; depois de conferido, o guia não some por isso.
- **Produto apagado ou desligado durante o guia:** o passo do cardápio volta a ficar por fazer.
- **Primeira venda feita em outro aparelho ou pelo delivery:** chega pelo tempo real e encerra o guia igual.
- **Caixa aberto em outro aparelho enquanto a janela do guia estava aberta:** a janela fecha, o aviso diz "O
  caixa já está aberto." e ela não volta sozinha quando o caixa for fechado (ajuste 1).
- **Venda que chega de outro aparelho com a janela Abrir Caixa na tela:** o guia sai e a janela fica, para não
  sumir debaixo de quem está digitando (ajuste 1).
- **Tela baixa ou estreita com o caixa fechado:** o quadro rola, não corta.
- **Comanda aberta antes da primeira venda, com o caixa fechado:** o quadro diz quantas esperam e o botão Abrir
  caixa aparece em qualquer passo, inclusive no primeiro (ajuste da revisão).
- **Janela estreita com o caixa aberto (menos de 768):** o cabeçalho some, como já era, e o guia junto. Ele continua
  no Painel (ver Resíduos).
- **Celular com o caixa fechado:** o Palm mostra só o aviso Caixa fechado, com Abrir caixa para quem pode, Verificar de
  novo e Sair (terceiro ajuste da revisão).
- **Celular reaberto sem internet:** o caixa fechado vem da cópia do aparelho; o aviso diz que falta internet e não
  oferece Abrir caixa (terceiro ajuste da revisão).
- **Dono que já respondeu em Configurações antes desta rodada:** a chave `modo_pdv` já está gravada, e conta.

## 7. Ordem segura de publicação
Sem migration e sem função de borda: é só publicar o front. A chave `primeiros_passos_equipe_pulada` nasce na
primeira vez que alguém tocar em Pular. Voltar atrás é reverter o commit; a chave que sobrar em `config` não é
lida por mais ninguém. Depois de publicar, a conferência é só olhar: um restaurante que já vende abre a Frente
de Caixa e o Dashboard e não vê nada de novo. Em Configurações, Geral, quem nunca escolheu o atendimento passa a
ler "Toque para confirmar" na opção em uso. Quem está sem vender há mais de 90 dias e nunca abriu o caixa passa a
ver "Caixa fechado" até abrir, no computador e no celular. Em todo restaurante, o celular com o caixa fechado passa a
ter Sair e, para caixa, gerente e administrador, Abrir caixa.

## Resultado do build (2026-12-22)
- 107 testes novos. **Vistos falhando antes, pelo motivo certo:** as leituras (`existeAlgumaVenda is not a
  function`), a configuração (`expected undefined to be 't1'`), Configurações (o toque no salão padrão não
  gravava: `expected "vi.fn()" to be called with arguments: [ 'salao' ]`), a Frente de Caixa (sem o título
  "Primeiros passos" na tela), o Dashboard (rodado contra a tela antiga) e as regras, o gancho e o quadro (os
  módulos não existiam). Os que dizem "restaurante que já vende continua como antes" passavam antes e
  continuam passando: são a proteção do que não podia mudar.
- `AppContext.primeirosPassos.test.jsx` nasceu depois do código, como prova de ligação, e achou um furo: o
  cargo vinha com a reserva da aba quando o token não trazia cargo nenhum, e o guia aparecia para um
  restaurante cujas vendas o banco tinha escondido. Passou a valer só o cargo do token deste estabelecimento.
- `npm run lint` sem erro; `npm test` com 559 arquivos e 8454 testes, verde; `npm run build` limpo.
- Tela conferida no navegador com dados de mentira (nada de produção): caixa fechado, recolhido, painel do
  cabeçalho, Dashboard, abertura do caixa e parabéns, em 390, 800, 910, 1024, 1280 e 1366 de largura, no tema
  padrão e num tema claro. Foi aí que apareceram e saíram o título quebrado em três linhas e os parabéns que
  estouravam o cabeçalho em 1024.
  **Corrigido no ajuste 1:** essa conferência não viu que, até 900 de largura, o painel do cabeçalho saía pela
  direita da tela.

## Ajuste 1 da revisão (2026-12-22)

A revisão independente pediu quatro pontos. Os quatro foram conferidos no código e procedem.

**1. O caixa que nunca foi aberto (crítico).** A contratação não grava `caixa_aberto`. O app começa com
`useState(true)` (`CaixaProvider.jsx`) e a carga só troca o valor quando a chave existe
(`CoordenacaoDaCarga.jsx`). O dono novo caía na tela de vender, com o guia reduzido a um botão, e lia "O caixa já
está aberto". Para o banco ele está fechado: a venda passa, mas a retirada e o fechamento do dia são recusados.

- `ConfigProvider` passa a dizer `caixaNuncaAberto` (o banco respondeu e a chave não existe). A regra pura
  `caixaEstaAberto` só aceita o caixa que nunca foi aberto como aberto quando a sessão do caixa chega, por este
  aparelho ou por outro.
- Para quem vê o guia, a Frente de Caixa mostra o quadro grande no lugar da tela de vender, o passo 4 é "Abrir o
  caixa e fazer a primeira venda" com o botão Abrir caixa, e o cartão Caixa do Dashboard diz Fechado.
- Com o guia recolhido, o aviso "Caixa fechado" traz o próprio botão **Abrir caixa**, no lugar do texto que manda
  procurar o botão no fim do menu.
- **Restaurante que já vende não muda em nada**, mesmo sem nunca ter aberto o caixa.

A causa, na abertura do app (`src/app/CoordenacaoDaCarga.jsx`), ficou fora do território deste ajuste e foi resolvida
no seguinte, com o recorte do integrador: ver "Ajuste da revisão", ponto 1.

**2. O painel do cabeçalho saía da tela no tablet em pé (importante).** Até 900 de largura, a mesma em que o
cabeçalho já vira duas linhas, o painel deixa de se prender ao botão e se prende ao cabeçalho, que já desconta o
menu lateral. Medido no navegador, da borda esquerda à direita do painel e do botão Pular:

| Largura | Painel antes | Painel depois | Pular antes | Pular depois |
|---|---|---|---|---|
| 768 | 523 a 903 | 372 a 752 | 783 a 859 | 632 a 708 |
| 800 | 523 a 903 | 404 a 784 | 783 a 859 | 664 a 740 |
| 820 | 523 a 903 | 424 a 804 | 783 a 859 | 684 a 760 |
| 900 | 523 a 903 | 504 a 884 | 783 a 859 | 764 a 840 |
| 910 | 459 a 839 | 459 a 839 | 719 a 795 | 719 a 795 |

De 901 a 1366 já cabia e não mudou. O passo do atendimento, com as duas opções, cabe nas mesmas larguras. Vale
também para o painel das configurações pendentes, que usa o mesmo botão.

**3. A janela Abrir Caixa reaparecia sozinha (menor).** Agora quem cuida dela é `useJanelaAbrirCaixa`: se o caixa
abrir em outro aparelho, ela sai com o aviso "O caixa já está aberto." e não volta. A revisão sugeria mostrar a
janela só com o guia na tela; ficou diferente de propósito, porque a primeira venda chegando de outro aparelho
fecharia a janela debaixo de quem digita, sem aviso, que é o mesmo defeito.

**4. A mensalidade confirmada (menor).** Quando o banco responde que não há venda, o app pergunta a ele mesmo se a
mensalidade está valendo (`assinatura_atual_ativa`, a função que as regras de leitura usam). Só um "sim" vale;
"não" ou falta de resposta deixam o guia fora da tela. É uma chamada a mais só para quem não tem venda nenhuma.

**Critérios novos:**
15. Estabelecimento com `config` vazia: a Frente de Caixa mostra o quadro grande, nunca a tela de vender, e o
    passo 4 diz "Abrir o caixa e fazer a primeira venda", com o botão Abrir caixa. Depois de abrir, a tela de
    vender aparece com o guia no cabeçalho. Prova: `AppContext.primeirosPassos.test.jsx`, bloco "Frente de Caixa
    do estabelecimento recém-contratado", com o contexto e a tela de verdade; `caixaEstaAberto` em
    `primeirosPassos.test.js`; `ConfigProvider.primeirosPassos.test.jsx`.
16. No estabelecimento sem a chave do caixa e sem venda nos 90 dias, nenhuma tela diz que o caixa está aberto: menu
    lateral, Frente de Caixa, Dashboard e o celular, para administrador, gerente e caixa. Cinco exceções, e em todas o
    app não tem como saber que o estabelecimento é novo:
    - **O garçom**, a quem o banco não mostra vendas (e o login cujo token não traz cargo, pelo mesmo motivo): o Palm e
      o menu dizem aberto.
    - **A abertura em que a leitura das vendas falhou:** o guia e o cartão Caixa dizem fechado; o menu e o Palm
      continuam com aberto. O aviso "Não conseguimos carregar as vendas", com Recarregar, está na tela.
    - **A abertura em que os dados do estabelecimento não vieram** (cadastro, módulos do plano, adicionais ou
      assinatura; basta uma das leituras falhar): tudo fica como antes, com o caixa aberto no menu, na Frente de Caixa
      e no celular, para todos os cargos, e o guia não aparece.
    - **A abertura em que a leitura da configuração falhou:** é dela que sai a falta da chave. Sem ela, tudo fica como
      antes, igual ao caso de cima.
    - **A abertura em que a internet caiu e o aparelho não tem cópia:** tudo fica como antes. Com cópia, o caixa vem
      fechado, como o banco o lê.

    Prova: `CoordenacaoDaCarga.caixaNovo.test.jsx`; `usePrimeirosPassos.test.jsx` ("caixa que nunca foi aberto está por
    abrir...") e `DashboardView.test.jsx` ("com o caixa por abrir, o cartão Caixa diz Fechado"). (Corrigido nos três
    ajustes da revisão: o primeiro texto valia só para as telas do guia, o segundo falava em duas exceções, e o
    terceiro em quatro, com o celular da gerência, que deixou de ser exceção, e sem as duas últimas.)
17. Quem tem venda nos 90 dias continua igual, com ou sem a chave do caixa, no computador e no celular. Quem só tem
    venda mais antiga e nunca abriu o caixa passa a ver Caixa fechado, no computador e no celular, que é o que o banco
    já acha, e segue depois de abrir uma vez; o guia não aparece para ele. O que muda para todo mundo é o aviso do
    celular com o caixa fechado, que passou a ter saída (critério 32). Prova: bloco
    "Quem já trabalha sem nunca ter aberto o caixa não muda em nada" de `CoordenacaoDaCarga.caixaNovo.test.jsx` e
    "restaurante que já vende..." em
    `AppContext.primeirosPassos.test.jsx`, `usePrimeirosPassos.test.jsx` e `PDVView.primeirosPassos.test.jsx`.
    (Corrigido no ajuste da revisão, porque dizia "quem já vende" sem separar a venda antiga, e no terceiro, que tirou
    a ressalva do celular da gerência.)
18. Com o guia recolhido, dá para abrir o caixa pelo próprio aviso. Prova: `PDVView.primeirosPassos.test.jsx`.
19. O painel do cabeçalho cabe na tela em 768, 800, 820, 900 e 910, com o Pular e as duas opções do atendimento
    inteiros. Prova: a medida no navegador, acima (o ambiente de teste não calcula posição).
20. A janela Abrir Caixa sai com aviso quando o caixa abre em outro aparelho, não volta sozinha, não avisa quem
    acabou de abrir por ela e não some com quem está digitando. Prova: `PDVView.primeirosPassos.test.jsx`.
21. "Não há venda" só vale com a mensalidade confirmada pelo banco, inclusive quando a confirmação da abertura
    falhou. Prova: `AppContext.primeirosPassos.test.jsx` ("a confirmação da mensalidade falhou...") e os dois
    casos novos de falha em `usePrimeirosPassos.test.jsx`.

**Resultado:** 23 testes novos, 8477 no total em 559 arquivos, verde; `npm run lint` sem erro; `npm run build` limpo.
18 dos novos foram vistos falhando antes pelo motivo certo (sem o título "Primeiros passos" na tela com `config`
vazia, sem o aviso quando o caixa abre em outro aparelho, o guia aparecendo com as vendas escondidas). Os outros 5
são proteção do que não podia mudar ou do comportamento novo da janela, e foram provados desligando a linha que
cada um guarda. Conferido também no navegador, com o app inteiro, dados de mentira e `config` vazia: quadro grande
na Frente de Caixa, abrir o caixa pelo quadro recolhido em 768, 1024 e 1366, e o cartão Caixa do Dashboard.

## Ajuste da revisão (2026-12-22)

Oito pontos, os oito conferidos no código. Todos procedem.

**1. A causa do caixa que nascia aberto (crítico, decisão do integrador).** Em `CoordenacaoDaCarga.jsx`, no trecho que
lê a configuração vinda do banco: sem a chave `caixa_aberto` e com a leitura das vendas dos 90 dias certa e vazia, o
caixa abre fechado. A sessão do caixa passa a ser escrita sempre, para a do login anterior não sobrar na mesma aba.

O recorte pedido ganhou duas condições, porque só com a lista vazia ele trancaria quem já vende:
- **O cargo do login lê vendas** (caixa, gerente ou administrador, a lista da regra `vendas_all_caixa_up`). O garçom
  recebe a lista vazia, sem erro, em todo restaurante: sem isto, o celular do salão de quem vende sem a chave travaria
  em "Caixa fechado". O preço é o garçom do estabelecimento novo continuar entrando na tela de pedidos, como antes.
- **O banco reconheceu o estabelecimento da sessão.** Com a sessão vencida, configuração e vendas voltam vazias juntas,
  e até quem tem a chave gravada pareceria novo (o mesmo caso do ponto 2).

Com a causa resolvida, `caixaPorAbrir` ficou só "o guia está na tela e o caixa não está aberto". A regra
`caixaEstaAberto` continua, para o único caso em que ela ainda corrige a tela: a leitura das vendas que falhou. Nas
outras exceções do critério 16 o guia não aparece, e a regra não muda nada. (Do segundo ao terceiro ajuste havia mais
um caso, o celular da gerência, que ficava com o caixa aberto de propósito.)

**Decisão do dono, registrada e não tomada aqui:** quem vende hoje sem nunca ter aberto o caixa continua com a tela
aberta, enquanto o banco recusa a retirada e o fechamento do dia. Tratar também este como fechado faz o fechamento
funcionar, mas chega no meio do expediente. Para saber quantos são, só lendo:

```sql
SELECT count(DISTINCT v.tenant_id) FROM public.vendas v
 WHERE v.at > now() - interval '90 days'
   AND NOT EXISTS (SELECT 1 FROM public.config c WHERE c.tenant_id = v.tenant_id AND c.key = 'caixa_aberto');
```

**2. Sessão vencida (baixo).** Antes de aceitar que não há venda, o app confere na camada `dados` se a sessão em uso
(`getSession`) é deste estabelecimento. Nula, de outro, ou sem resposta vira "falhou", e o guia não aparece.

**3. Abrir caixa antes da vez (baixo).** Na Frente de Caixa, com o caixa fechado, o quadro traz embaixo da lista a ação
Abrir caixa, só com contorno, em qualquer passo depois do primeiro ou quando há comanda aberta. Com comanda esperando,
diz "Há 1 comanda aberta. Abra o caixa para receber.", também com o guia recolhido. No último passo o botão já é esse e
não se repete. No Dashboard não muda: ele não abre o caixa.

**4. Configurações, Geral (baixo).** Enquanto ninguém confirmou, a opção em uso diz "Toque para confirmar". Gravou,
"Salvo", discreto; não gravou, a mesma frase do guia, que agora é uma constante só (`NAO_DEU_PARA_SALVAR`). Sem a
configuração vinda do banco não pede confirmação, porque não se sabe se já foi dada.

**5. Caixa fechado piscando (menor).** Depois do ponto 1, a dúvida só resta quando a leitura das vendas da abertura
falhou e a chave não existe, no computador e no celular (no segundo ajuste o celular da gerência passava por aqui
sempre; no terceiro deixou de passar). Aí a tela mostra "Conectando ao caixa…" até a conferência responder, por no máximo 4 segundos: quem
já vende não pode ficar preso esperando.

**6. A tela não troca no meio do uso (menor).** Depois que a tela de vender apareceu, a conferência que responde tarde
não a troca mais nesta montagem. O guia fica no botão do cabeçalho, e o Abrir caixa dele abre a janela por cima da
tela. O caixa que fecha de verdade continua tomando a tela, como sempre.

**7. O quadro pulava (menor).** A regra que o centraliza dependia de ele ser o último da tela, e a janela Abrir Caixa
entrava como última. Agora é uma classe do próprio quadro. Medido no navegador, o topo do quadro com a janela aberta:

| Tela | Antes de abrir | Com a janela, regra antiga | Com a janela, agora |
|---|---|---|---|
| 1366x768 | 83 | 147 | 83 |
| 800x1100 | 240 | 459 | 240 |
| 1024x600 | 20 | 20 | 20 |

**8. Critérios 16 e 17** corrigidos acima, junto com o que mais deixou de ser verdade neste documento e em
`docs/05_FLUXOS/ativar-novo-estabelecimento.md`.

**Critérios novos:**
22. No estabelecimento novo o menu lateral diz Fechado com o botão Abrir Caixa, no computador e no menu do celular; o
    cargo caixa vê Caixa fechado; e abrir pelo menu leva à tela de vender. Prova:
    `CoordenacaoDaCarga.caixaNovo.test.jsx`, com provedores, rotas e telas de verdade. (Corrigido no terceiro ajuste: o
    celular entrou na regra, para os três cargos. O aviso do Palm é o critério 31.)
23. Lista de vendas vazia que não prova nada (leitura que falhou, garçom, sessão que o banco não reconhece) não fecha o
    caixa de ninguém. Prova: o mesmo arquivo, um caso para cada.
24. A sessão do caixa do login anterior não fica na mesma aba. Prova: o mesmo arquivo, "Outro login na mesma aba".
25. Sessão vencida, ou de outro estabelecimento, não mostra o guia. Prova: `dados/primeirosPassos.test.js`
    (`sessaoEhDoEstabelecimento`), dois casos em `usePrimeirosPassos.test.jsx` e dois em
    `AppContext.primeirosPassos.test.jsx`, com o contexto de verdade.
26. Com o caixa fechado, dá para abrir o caixa pelo quadro sem esperar o último passo, e comanda esperando é dita. O
    destaque continua no próximo passo. Prova: bloco "Abrir caixa fora da vez" de `PrimeirosPassos.test.jsx` e dois casos
    em `PDVView.primeirosPassos.test.jsx`.
27. Confirmar o atendimento em Configurações dá retorno, no sucesso e na falha. Prova: `GeralTab.test.jsx`.
28. Enquanto não se sabe se o caixa está aberto, a tela não afirma nem um nem outro, e a espera tem prazo. Prova:
    `AppContext.primeirosPassos.test.jsx` ("as vendas não vieram na abertura...", que observa tudo o que passa pela tela),
    `PDVView.primeirosPassos.test.jsx` e `usePrimeirosPassos.test.jsx` ("a dúvida tem prazo...").
29. A tela de vender não é trocada nem perde a janela aberta quando a conferência responde depois. Prova:
    `PDVView.primeirosPassos.test.jsx` ("no meio do uso...", "o banco demorou..." e "caixa fechado de verdade...").
30. Abrir a janela Abrir Caixa não move o quadro. Prova: a medida acima e `PDVView.primeirosPassos.test.jsx` ("abrir a
    janela do caixa não tira do quadro o que o mantém no lugar").

**Resultado:** 48 testes a mais (e um reescrito), 8525 no total em 560 arquivos, verde; `npm run lint` sem erro; `npm run
build` limpo. Sem banco. 35 foram vistos falhando contra o código de antes, pelo motivo certo (sem o selo "Fechado" no
menu, o guia aparecendo com a sessão vencida, "Caixa fechado" passando na tela, a janela fechada no meio do uso). Os
outros 14 protegem o que não podia mudar e já passavam: cada um foi visto falhando ao desligar no código a condição que
guarda. Conferido também no navegador, com o app inteiro e dados de mentira, em 390, 800, 1024 e 1366 de largura.

## Segundo ajuste da revisão (2026-12-22)

**Substituído no ponto 1 pelo terceiro ajuste**, que construiu a correção definitiva desenhada aqui. O texto fica como
registro do que valeu entre os dois: o celular da gerência não é mais exceção.

Dois pontos, os dois conferidos no código. Os dois procedem.

**1. O dono novo ficava preso no celular (importante).** O login em tela menor que 768 leva quem tem a permissão do
Palm direto para `/palm`. Com o caixa fechado na abertura, `MobilePage` devolve só o aviso de tela cheia "O caixa de
hoje já foi fechado. Peça ao responsável para abrir um novo caixa no PDV.", com o botão Verificar de novo, que
recarrega e cai no mesmo lugar. O administrador perdia o Sair, as abas, as Configurações e, por elas, o caminho até a
Frente de Caixa. A frase ainda era falsa: o caixa nunca foi aberto, e o responsável é quem lê. O ajuste anterior
registrava só o texto inexato, não a perda.

A revisão deu dois caminhos: dar saída ao aviso (`Guarda.jsx` e `MobilePage.jsx`) ou segurar o fechamento no celular da
gerência até a saída existir. Os dois arquivos não estão no território desta rodada, então ficou o segundo, no mesmo
trecho de `CoordenacaoDaCarga.jsx` que o integrador já tinha liberado:

- No celular, administrador e gerente de estabelecimento novo abrem o Palm como antes, com Sair, Pedido, Comandas,
  Painel e Mais. "Celular" é a tela menor que 768, a mesma medida do login, ou o endereço `/palm`, para quem recarrega
  com o aparelho deitado.
- O caixa aberto é escrito, e não só deixado como estava: na mesma aba, o fechado do login anterior prenderia igual.
- Dali o administrador chega ao Abrir caixa: Mais, Configurações, Usuários, menu, Frente de Caixa. Ela mostra o quadro
  grande, porque a regra `caixaEstaAberto` já trata o caixa que nunca foi aberto como fechado, e depois de abrir a tela
  de vender aparece.
- **O que isso custa, e volta a ser como era antes do ajuste anterior:** o Palm da gerência diz Caixa aberto e deixa vender sem o
  caixa aberto no banco, e o menu lateral, no celular, mostra Aberto e Fechar Caixa ao lado do quadro.
- O computador e o celular do cargo caixa não mudaram: continuam com Caixa fechado. O celular do cargo caixa também não
  tem Sair nesse aviso, como já acontece todo dia depois do fechamento.

**Para o integrador, a correção definitiva** (desenhada aqui, construída no terceiro ajuste), quando `Guarda.jsx` e
`MobilePage.jsx` puderem ser mexidos:
1. `MobilePage`: ler `caixaNuncaAberto` de `useConfig()` e, com o caixa fechado e nunca aberto, pedir à `Guarda` um
   tipo novo, passando `onAbrirCaixa` (`navigate("/app/pdv")`) só para quem tem a permissão `pdv`, e `onSair` (`logout`).
2. `Guarda`: nesse tipo, título "Caixa fechado" e texto "O caixa ainda não foi aberto.", com o botão Abrir caixa para
   quem recebe `onAbrirCaixa` e, para os outros, "Peça ao responsável para abrir."; e o botão Sair, que serve também ao
   tipo de hoje.
3. `CoordenacaoDaCarga.jsx`: tirar a condição `noCelular`, voltando a `definirCaixaAberto(false)`.
4. Trocar os testes do bloco "Celular da gerência no estabelecimento novo" pelo caminho novo, e tirar a quarta exceção
   do critério 16 e o trecho do celular de `docs/05_FLUXOS/ativar-novo-estabelecimento.md`.

**2. Critério 16 (menor).** Faltava a abertura em que os dados do estabelecimento não vieram: `buscarBootstrapTenant`
devolve nada quando falha qualquer uma das leituras de cadastro, módulos do plano, adicionais ou assinatura. Com ela e
com o celular da gerência, as exceções passaram a quatro, escritas uma a uma. (No terceiro ajuste saiu o celular da
gerência e entraram duas que faltavam: são cinco.)

**Critério novo:**
31. Administrador, gerente e caixa de estabelecimento novo nunca ficam presos no celular, em pé ou deitado, também no
    login feito na mesma aba em que outro estabelecimento fechou o caixa: o aviso Caixa fechado diz "O caixa ainda não
    foi aberto.", tem Sair, e o Abrir caixa dele leva à tela de vender em dois toques e o valor do fundo. Prova: bloco
    "Celular no estabelecimento novo: o aviso Caixa fechado diz a verdade e tem saída" de
    `CoordenacaoDaCarga.caixaNovo.test.jsx`, no app inteiro. (Reescrito no terceiro ajuste: antes a gerência entrava no
    Palm com o caixa dito aberto, e só o administrador chegava ao Abrir caixa, por um caminho comprido.)

**Resultado:** 6 testes novos, no lugar de 2 casos do celular que cobravam o aviso para a gerência; 8529 no total em 560
arquivos, verde; `npm run lint` sem erro; `npm run build` limpo. Sem banco. Os 6 foram vistos falhando contra o código de
antes, pelo motivo certo (na tela, só "Caixa fechado" e Verificar de novo, sem as abas e sem o Sair). Cada parte da
condição (a largura, o endereço, o cargo e escrever o aberto) foi desligada no código, uma por vez, e em todas pelo menos
um teste falhou. Não houve conferência no navegador: nenhuma tela nova, o que aparece é o Palm e o quadro que já existiam.

## Terceiro ajuste da revisão (2026-12-22)

Seis pontos do integrador, que liberou `Guarda.jsx` e `MobilePage.jsx`. Conferidos no código, todos procedem.

**1. A correção definitiva, construída.** `CoordenacaoDaCarga.jsx` perdeu a condição do celular: sem a chave e sem venda
nos 90 dias, o caixa abre fechado em qualquer aparelho. No Palm, o aviso Caixa fechado passou a dizer o que é verdade:

| Caso | Texto | Ação principal | Também |
|---|---|---|---|
| Nunca aberto, quem pode abrir | O caixa ainda não foi aberto. | Abrir caixa | Verificar de novo, Sair |
| Nunca aberto, quem não pode | O caixa ainda não foi aberto. Peça ao responsável para abrir. | Verificar de novo | Sair |
| De todo dia, quem pode abrir | Para vender, o caixa precisa estar aberto. | Abrir caixa | Verificar de novo, Sair |
| De todo dia, quem não pode | Para vender, o caixa precisa estar aberto. Peça ao responsável para abrir. | Verificar de novo | Sair |
| Sem internet, qualquer um | Sem internet, não dá para abrir o caixa nem ver se ele já foi aberto. Quando ela voltar, toque em Verificar de novo. | Verificar de novo | Sair |

- **"O caixa de hoje já foi fechado" saiu.** Era falso toda manhã, antes da primeira abertura do dia. A frase nova é a
  mesma do aviso da Frente de Caixa, e o ícone também: o cadeado, no lugar do visto verde, que dizia "deu certo" numa
  tela que está parada.
- **Quem pode abrir** é quem tem a permissão da Frente de Caixa **e** um dos cargos que a função `abrir_caixa` do banco
  aceita (caixa, gerente e administrador, a mesma lista do botão do menu). O pedido falava só na permissão; o garçom com
  a Frente de Caixa liberada na ficha dele tem a permissão, contaria a gaveta e seria recusado no fim.
- "Nunca aberto" deixa de valer quando a sessão do caixa chega, para quem abriu e fechou sem recarregar a página.

**2. O fechado de todo dia.** Sair e Abrir caixa valem também aqui (tabela acima).

`/app/pdv` no celular, com o caixa fechado, **não oferecia** Abrir caixa: o cartão mandava procurar "no fim do menu ao
lado", e no celular o menu fica escondido. No estabelecimento novo também não, no passo do cardápio. Duas mudanças:
- O Abrir caixa do aviso leva à Frente de Caixa **com a janela Abrir Caixa já na tela**. Quem tocou no botão já disse o
  que quer. O pedido vai no estado da rota e sai dele ao ser atendido: recarregar ou voltar não abre de novo. Se a
  tela já soube que outro aparelho abriu o caixa, a janela não aparece; se não soube, o banco diz ao confirmar.
- Quem desiste da janela encontra o botão no próprio cartão Caixa fechado, no celular. No computador o cartão não mudou,
  porque lá o menu está mesmo ao lado.

Sair usa o mesmo `logout` dos outros botões Sair: com venda ou comanda esperando envio, a fila e a cópia do aparelho
ficam guardadas.

**3. A conferência do guia que demora ou falha.** Com o caixa fechado também no celular, a Frente de Caixa mostra o
cartão Caixa fechado, e não a tela de vender, e o menu oferece Abrir Caixa. O que ainda mostra a tela de vender sem botão
de abrir, depois dos 4 segundos, é a segunda exceção do critério 16 (a leitura das vendas da abertura falhou), que tem o
aviso com Recarregar.

**4. Sem internet.** Abrir o caixa exige internet: `abrirCaixa` chama a função do banco, não guarda nada na fila, e a
falta de rede volta como recusa. Por isso o aviso não oferece Abrir caixa quando o navegador diz que está sem rede ou
quando a abertura veio da cópia do aparelho, e o botão volta quando a rede volta. O texto não afirma se o caixa já foi
aberto, porque a cópia não sabe. Se a rede cair depois do toque, a janela fica na tela e diz "Sem internet. Abrir e
fechar o caixa precisa de conexão, confira a rede e tente de novo.", como já fazia.

**5. Este documento.** Corrigidos os critérios 16, 17, 22 e 31, os pontos 1 e 5 do "Ajuste da revisão", o "Segundo
ajuste", os Resíduos, o comentário "O caixa em dúvida" de `usePrimeirosPassos.js`, o da regra `caixaEstaAberto` e
`docs/05_FLUXOS/ativar-novo-estabelecimento.md`. As exceções do critério 16 são cinco: além da configuração que falhou,
apontada pela revisão, faltava a internet que cai na abertura num aparelho sem cópia.

**6. Por imagem.** App inteiro, Supabase de mentira do repositório, 390x844 e 360x640. Topo e base de cada botão, em px:

| Caso | 390x844 | 360x640 |
|---|---|---|
| Quem pode abrir, nunca aberto e de todo dia | Abrir caixa 452 a 496, Verificar 508 a 554, Sair 566 a 610 | 350 a 394, 406 a 452, 464 a 508 |
| Quem não pode abrir, nunca aberto e de todo dia | Verificar 491 a 535, Sair 547 a 591 | 389 a 433, 445 a 489 |
| Sem internet | Verificar 501 a 545, Sair 557 a 601 | 399 a 443, 455 a 499 |

Nada rola nem é cortado, e todo botão tem 44 px ou mais. As imagens mostraram três defeitos, corrigidos: com o celular
deitado (844x390) o Sair ficava cortado e, em aparelho mais baixo, nem aparecia (agora cabe até em 640x320, e o que
passar disso rola); os botões não usavam a fonte do estabelecimento; e o cartão Caixa fechado da Frente de Caixa
encostava nas bordas da tela. Conferido também num tema claro e com o indicador "Sem internet" na tela.

**Por que é intuitivo:** uma ação cheia por aviso, a que resolve; a segunda só com contorno; Sair só com o texto, para
ninguém ficar preso sem disputar com a ação. Quem não pode abrir lê a quem pedir, e quem está sem internet lê o que
esperar.

**Critérios novos:**
32. Todo dia, com o caixa fechado, todos os cargos têm Sair no celular; quem pode abrir tem Abrir caixa no lugar de "Peça
    ao responsável"; e Verificar de novo continua. Prova: bloco "Celular com o caixa fechado de todo dia" de
    `CoordenacaoDaCarga.caixaNovo.test.jsx`, no app inteiro.
33. Uma ação principal só por aviso: Abrir caixa para quem pode, Verificar de novo para quem não pode; Sair é discreto.
    Prova: `Guarda.test.jsx` e as imagens do ponto 6.
34. Abrir caixa só aparece para quem chega à Frente de Caixa e a quem o banco deixa abrir. Prova: `podeAbrirOCaixa` em
    `primeirosPassos.test.js`, que compara com a lista do botão do menu (presa à do banco por outro guarda), e os casos
    "sem a permissão da Frente de Caixa..." e "garçom com a Frente de Caixa liberada..." de
    `CoordenacaoDaCarga.caixaNovo.test.jsx`.
35. O Abrir caixa do aviso chega à Frente de Caixa com a janela na tela, uma vez só; quem desiste encontra o botão ali
    mesmo; depois de abrir, o voltar do celular leva ao Palm, com as abas. Prova: "o Abrir caixa do aviso leva à Frente de
    Caixa já com a janela...", "quem desiste da janela..." (dois casos) no mesmo arquivo, e o bloco "quem chega pelo Abrir
    caixa do celular" de `PDVView.primeirosPassos.test.jsx`.
36. A conferência do guia que falha ou não responde não mostra a tela de vender com o caixa fechado: dá para abrir pelo
    cartão e pelo menu, também depois do prazo de 4 segundos. Prova: "a conferência do guia falha..." e "...não
    responde..." de `CoordenacaoDaCarga.caixaNovo.test.jsx`, e "celular com o caixa fechado: o banco demorou mais que o
    prazo..." de `PDVView.primeirosPassos.test.jsx`.
37. Sem internet, o aviso não oferece Abrir caixa, diz por quê, e tem Verificar de novo e Sair; quando a internet volta, o
    botão volta. Prova: bloco "Celular reaberto sem internet, com o caixa fechado na cópia" de
    `CoordenacaoDaCarga.caixaNovo.test.jsx`.
38. Sair pelo aviso, com comanda esperando envio, não perde a fila nem a cópia. Prova: "sair com comanda esperando
    envio..." de `CoordenacaoDaCarga.caixaNovo.test.jsx`.
39. O aviso cabe inteiro em 390x844, 360x640, 844x390 e 640x320. Prova: a medida do ponto 6.

**Resultado:** 43 testes novos, no lugar de 7 que cobravam o Palm aberto para a gerência ou o aviso sem saída; 8983
no total em 578 arquivos, verde, já com as rodadas 231, 232 e 233 juntas; `npm run lint` sem erro; `npm run build` limpo.
Sem banco. 38 foram vistos falhando contra o código de antes, pelo motivo certo (sem o Sair, sem o Abrir caixa, com "O
caixa de hoje já foi fechado", com o Palm aberto no estabelecimento novo). Os outros 5 protegem o que não podia mudar e
foram provados desligando no código a linha que cada um guarda. Além deles, cada condição nova (a permissão, o cargo, os
dois sinais de falta de internet, o pedido na rota, a saída dele, a espera pela carga, o botão só no celular e o Sair) foi
desligada, uma por vez, e em todas pelo menos um teste falhou.

**Revisão final (integração):** no celular, o cartão da Frente de Caixa segue a mesma regra do aviso do Palm: sem internet
não oferece Abrir caixa e diz por quê, e quem não pode abrir lê "Peça ao responsável para abrir." em vez de um menu ao
lado que ali não existe. Com o celular deitado e sem internet, o aviso reserva o espaço da faixa do rodapé, que cobria o
Sair em 640x320. Provas: os casos "no celular, ..." de `PDVView.primeirosPassos.test.jsx` e `Guarda.test.jsx`.

## Resíduos (registrados, fora deste item)
- **Quem vende sem nunca ter aberto o caixa** (decisão do dono): ver "Ajuste da revisão", ponto 1.
- **O guia no celular:** o Palm não mostra os Primeiros passos. O dono novo que entra pelo celular os vê na Frente de
  Caixa, para onde o Abrir caixa leva, enquanto o caixa está fechado. Se abrir o caixa antes de cadastrar o cardápio, o
  quadro sai dali (em tela estreita o cabeçalho some) e continua no Painel, pelo menu.
- **Voltar ao Palm depois de abrir o caixa:** a pessoa fica na Frente de Caixa, que vende no celular. O menu dela não tem
  o Palm (já era assim para quem ia às telas do computador pela aba Mais): volta pelo voltar do aparelho ou abrindo o
  sistema de novo.
- **Quem vende sem nunca ter aberto o caixa, ao reabrir sem internet:** com internet a tela dele fica aberta, mas a cópia
  do aparelho lê a falta da chave como fechado, e ele cai no aviso sem poder abrir (medido). Já era assim antes desta
  rodada e está em `CoordenacaoDaCarga.jsx`, fora do trecho liberado. Some quando o estabelecimento abrir o caixa uma
  vez. Agora o aviso tem Sair e diz o que falta.
- **Pedidos em espera e carrinho do Palm** vivem só na memória da tela, e somem sem pergunta ao Sair, como em todo Sair do
  Palm. No aviso de caixa fechado isso já acontecia com Verificar de novo, e vale também para Abrir caixa, que troca de
  tela. É o item C27 de `docs/09_BACKLOG/varredura_2026-12-17.md`, e não foi tratado aqui.
- **Abrir caixa em dois lugares:** `useJanelaAbrirCaixa.js` repete a confirmação que está dentro de
  `src/pages/desktop/DesktopLayout.jsx`. O `DesktopLayout` pode passar a usar o mesmo gancho; não foi
  feito porque o arquivo está fora do território desta rodada.
- **Sobra do estabelecimento anterior na mesma aba** (já existia, fora do território): em
  `src/app/CoordenacaoDaCarga.jsx`, produtos só são trocados quando a leitura traz alguma linha, e o fundo e alguns
  ajustes só quando a chave existe. Quem sai de um estabelecimento e entra num novo, vazio, na mesma aba e no mesmo
  endereço, vê o cardápio do anterior até recarregar. A sessão do caixa deixou de sobrar no ajuste da revisão, e o caixa
  aberto também, para quem não tem venda nos 90 dias. Com um endereço por estabelecimento é raro, mas é dado de um na
  tela do outro e merece uma rodada própria. O guia se defende (produto só conta pelo `tenant_id`, e a configuração só
  vale para o estabelecimento de onde veio).
- **"Atende dos dois jeitos":** o passo 2 tem só as duas opções que o sistema tem hoje.
