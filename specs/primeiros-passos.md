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
feitos viram uma linha discreta com o visto; o progresso é dito em palavras ("2 de 4"). Dá para recolher, e
na primeira venda aparece "Parabéns pela primeira venda!" uma vez.

Junto, porque o passo 2 dependia disso: em Configurações, Geral, tocar em Salão quando ele ainda era só o
padrão do sistema não gravava nada. Agora grava, porque quem confirma o padrão está respondendo.

## 2. Fora de escopo
- Cadastro de mesas, Kora Printer e a parte do Console (que já mostra quem nunca vendeu).
- Mudar a tela inicial do dono novo.
- O celular (Palm). Fica registrado como próximo passo em `docs/05_FLUXOS/ativar-novo-estabelecimento.md`.
- Migration: não há. Tudo cabe em `config`, chave e valor.
- Produtos, celular do PDV, checkout, delivery, estoque e cozinha: são de outras rodadas em curso.

## 3. Origem e decisões que este item honra
- Rodada 234. Pedido do dono de 2026-12-22, aprovado.
- Decisões que vieram prontas: onde aparece (Frente de Caixa e Dashboard), para quem (administrador e
  gerente), até quando (enquanto não houver **nenhuma** venda), os quatro passos e sem migration.
- Decisão 044 (quadro Falta configurar) e decisão 017 (o modo de atendimento é do estabelecimento).
- **Conferido no código antes de escrever:**
  - `rotaInicialPermitida` manda quem tem `pdv` para `/app/pdv`, e com o caixa fechado a tela é só o aviso
    "Caixa fechado", sem cabeçalho. Um guia só no cabeçalho não apareceria para o dono novo.
  - `provisionar_tenant` (20260917) semeia a assinatura, 4 grupos de categoria e 24 unidades de medida.
    Não semeia produto, configuração nem pessoa além do administrador. Nenhum passo nasce feito por engano.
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
    já diz para abrir o caixa, na hora certa. Recolhido, vira uma linha e o aviso volta.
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
- `regras/primeirosPassos.js` (as regras puras) e `dados/primeirosPassos.js` (o cardápio, só as colunas da regra)
- `hooks/usePrimeirosPassos.js`
- `desktop/PrimeirosPassos.jsx` e `.css`, `PassoDaVez.jsx`, `AvisoPrimeirosPassos.jsx`,
  `ParabensPrimeiraVenda.jsx` e `.css`, `AbrirCaixaDoGuia.jsx`
- `desktop/BotaoComPainel.jsx` e `.css` (o botão com painel que o `AvisoFaltaConfigurar.jsx` já tinha, agora
  dividido com o guia)

Alterados:
- `src/features/caixa/dados/vendas.js` (`existeAlgumaVenda`)
- `src/features/configuracoes/dados/config.js` (a chave nova na lista da abertura)
- `src/features/configuracoes/desktop/AvisoFaltaConfigurar.jsx` e `GeralTab.jsx`
- `src/context/ConfigProvider.jsx` (`configLidaDe`, `modoPdvConfirmado`, `equipePulada`, `pularEquipe`)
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
10. Só o passo da vez tem botão; os feitos ficam discretos; o progresso é dito em palavras; recolher não
    perde o guia. Prova: `PrimeirosPassos.test.jsx` e `usePrimeirosPassos.test.jsx` ("recolhe neste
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
- **Caixa aberto em outro aparelho enquanto a janela do guia estava aberta:** a janela fecha e o aviso diz.
- **Tela baixa ou estreita com o caixa fechado:** o quadro rola, não corta.
- **Janela estreita com o caixa aberto (menos de 768):** o cabeçalho some, como já era, e o guia junto.
- **Dono que já respondeu em Configurações antes desta rodada:** a chave `modo_pdv` já está gravada, e conta.

## 7. Ordem segura de publicação
Sem migration e sem função de borda: é só publicar o front. A chave `primeiros_passos_equipe_pulada` nasce na
primeira vez que alguém tocar em Pular. Voltar atrás é reverter o commit; a chave que sobrar em `config` não é
lida por mais ninguém. Depois de publicar, a conferência é só olhar: um restaurante que já vende abre a Frente
de Caixa e o Dashboard e não vê nada de novo.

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

## Resíduos (registrados, fora deste item)
- **Celular:** o dono que entra pelo celular vai para o Palm e não vê o guia. Próximo passo.
- **Abrir caixa em dois lugares:** `AbrirCaixaDoGuia.jsx` repete a confirmação que está dentro de
  `src/pages/desktop/DesktopLayout.jsx`. O `DesktopLayout` pode passar a usar o mesmo componente; não foi
  feito porque o arquivo está fora do território desta rodada.
- **Sobra do estabelecimento anterior na mesma aba** (já existia, fora do território): em
  `src/app/CoordenacaoDaCarga.jsx`, produtos só são trocados quando a leitura traz alguma linha, e o caixa
  aberto e alguns ajustes só quando a chave existe. Quem sai de um estabelecimento e entra num novo, vazio, na
  mesma aba e no mesmo endereço, vê o cardápio e o caixa do anterior até recarregar. Com um endereço por
  estabelecimento é raro, mas é dado de um na tela do outro e merece uma rodada própria. O guia se defende
  (produto só conta pelo `tenant_id`, e a configuração só vale para o estabelecimento de onde veio).
- **"Atende dos dois jeitos":** o passo 2 tem só as duas opções que o sistema tem hoje.
