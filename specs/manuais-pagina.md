# Rodada 226: a página Manuais na Gestão, em estilo blog

## 1. Escopo
Pedido do dono (2026-12-22): "crie uma page na aba de gestão com manuais... não precisa estar em PDF, pode
estar descrito" e "Monta em estilo blog". Esta frente faz a PÁGINA e a conferência; o CONTEÚDO é das rodadas
227 e 228, em paralelo, em `src/features/manuais/conteudo/`. Esta rodada não escreve manual nenhum.

- **Cartão "Manuais" na grade da Gestão** (`/app/admin`), com a descrição "Passo a passo de cada tela do
  sistema" e o ícone de livro (`LuBookOpen`). É seção interna, como a Ficha Técnica: abre na própria Gestão,
  sem permissão além da que já abre a Gestão (`configuracoes`). O rodapé do cartão diz "Abrir", como os
  atalhos, porque não há contagem de registros.
- **Índice do blog**: "Voltar à Gestão" no topo, o título "Manuais", a frase "O passo a passo de cada tela do
  sistema, para aprender sem pressa e para treinar a equipe.", o campo "Buscar nos manuais" e os artigos
  agrupados por assunto. Cada assunto é uma seção com o seu título (na ordem das áreas), e cada artigo é um
  cartão com o assunto como etiqueta, o título, o resumo e "N min de leitura". O cartão inteiro abre o artigo.
  Não há fileira de filtros de categoria.
- **Busca**: sem acento e sem diferenciar maiúscula, no título, no resumo, no título das seções, nos passos e
  nas dicas. Com mais de uma palavra, o artigo precisa ter todas, em qualquer ordem. Mostra "N manuais
  encontrados" (ou "1 manual encontrado") e tem o botão "Limpar busca" dentro do campo.
- **Artigo**: "Voltar aos manuais" no topo, a etiqueta do assunto e o tempo de leitura, o título, o resumo, as
  seções com subtítulo, os passos numerados (lista ordenada), a dica de cada seção num quadro de destaque e,
  quando o artigo tem tela, no fim, "Agora é só abrir a tela e seguir os passos." com o botão "Ir para
  <tela>", que navega para a rota. Quem não tem a permissão da tela não vê o botão: no lugar dele, "Você ainda
  não tem acesso à tela <tela>. Peça a quem cuida das permissões para liberar esta tela." (ajuste 1). Quando
  a tela é de um módulo fora do plano, também não há botão: no lugar dele, "A tela <tela> não está no plano
  atual do estabelecimento." (ajuste 2), e essa frase vale por cima da de permissão. Os rótulos de tela entre
  aspas curvas aparecem em negrito com fundo de botão, com as aspas no lugar.
- **Estados**: busca sem resultado diz "Nenhum manual com “<termo>”. Confira a palavra ou limpe a busca." com
  o botão "Limpar busca"; sem manual nenhum (antes do conteúdo das outras rodadas, ou com todos fora do
  plano): "Os manuais estão sendo escritos. Em breve eles aparecem aqui.", sem o campo de busca.
- **Plano**: só aparecem os artigos dos módulos que o plano do estabelecimento tem (`moduloHabilitado` do
  `useSessao`); artigo com `modulo: null` aparece sempre, como no contrato com as rodadas 227 e 228. A tela do
  artigo não esconde o artigo: quando ela é de um módulo fora do plano, o fim do artigo diz isso no lugar do
  "Ir para" (ajuste 2, que desfez o filtro pela tela do ajuste 1). O filtro segue o plano com a página aberta.
  Não filtra pela permissão de quem lê.
- **Carregamento**: `regras/manuaisDoSistema.js` lê todo `conteudo/*.js` (menos `*.test.js`) com
  `import.meta.glob(..., { eager: true })`, junta o `MANUAIS` de cada arquivo na ordem do nome do arquivo,
  deixa de fora o que não passa na conferência (`validarManuais`) e ordena por área e depois pela ordem do
  arquivo. Funciona com a pasta vazia ou sem existir.
- **Conferência automática** (`src/lib/manuaisRotulosGuard.test.js`): todo texto entre aspas curvas de
  qualquer campo de qualquer artigo aparece, igual e inteiro, num texto de tela de um `.js` ou `.jsx` de `src/`
  fora de `src/features/manuais/`, fora de teste e fora dos arquivos que descrevem o sistema em vez de desenhar
  a tela ou que são o Console da plataforma (lista `NAO_SAO_TELA`, ajustes 1 e 2); toda rota de "Ir para" é
  uma tela declarada em
  `src/app/rotas/estabelecimento.jsx`; e o mapa `TELAS` dos manuais pede a mesma permissão e o mesmo módulo
  que cada rota.

### Contrato com as rodadas 227 e 228
- Cada `src/features/manuais/conteudo/<nome>.js` exporta `export const MANUAIS = [ ... ]`, com artigos
  `{ id: "kebab-case-unico", area, titulo, resumo, modulo: null ou um valor de MODULOS,
  tela: null ou { rotulo, rota }, secoes: [ { titulo, passos: ["frase", ...], dica: "frase" (opcional) } ] }`.
- `area`, nesta ordem de exibição: caixa "Caixa", vendas "Vendas e comandas", cardapio "Cardápio e
  produtos", estoque "Estoque e compras", cozinha "Cozinha", relatorios "Relatórios e Painel", financeiro
  "Financeiro e clientes", equipe "Equipe e permissões", configuracoes "Configurações e assinatura", fiscal
  "Nota fiscal", jarvas "Jarvas", delivery "Delivery", celular "No celular" (`regras/areas.js`).
- Nome de botão, aba ou campo vai entre aspas curvas, exatamente como está no código.
- A conferência exige: id kebab-case e único, área da lista, título e resumo preenchidos, `modulo` escrito
  (null ou um MODULOS), `tela` null ou com rótulo e rota interna (começa com uma barra só, sem protocolo), ao
  menos uma seção, cada seção com título e ao menos um passo preenchido, e dica, quando houver, preenchida.

### Por que a página é intuitiva
- É o formato de blog que todo mundo já leu: título, apresentação, busca e cartões por assunto. O assunto é o
  título da seção, então não há filtro para entender nem fileira de botões para escolher.
- A busca aceita a palavra do jeito que a pessoa digitar (sem acento, maiúscula, palavras em qualquer ordem) e
  diz quantos achou; quando não acha, diz o que fazer e oferece o botão para limpar.
- O cartão inteiro é o alvo do toque, e cada tela tem um só botão de voltar, com o destino escrito ("Voltar à
  Gestão", "Voltar aos manuais"). Voltar do artigo devolve a busca como estava e o foco ao cartão lido, uma
  vez só: dali em diante o foco fica onde a pessoa pôs, e "Limpar busca" devolve o foco ao campo, pronto para
  a próxima palavra (ajuste 1).
- O botão "Ir para" só aparece para quem abre a tela. Quem não abre lê a quem pedir, em vez de tocar e cair
  em outra tela sem explicação (ajuste 1). Quando a tela não está no plano, a frase diz isso, em vez de mandar
  pedir uma permissão que não abriria a tela (ajuste 2).
- O artigo é uma coluna de leitura com letra grande, passos numerados em círculos (a ordem de fazer), a dica
  num quadro que se vê de longe e o nome do botão destacado como o botão aparece na tela. No fim, a próxima
  ação é um botão grande: ir para a tela.
- Estados sempre visíveis: sem manual, busca sem resultado e contagem do que achou, em frases do dia a dia.
- Tema do estabelecimento (`--gm-*`), alvos de pelo menos 44px, grade que vira uma coluna em tela estreita e
  botão de ir para a tela na largura toda no celular. Sem travessão e sem emoji (os guardas cobram).

## 2. Fora de escopo
- **O conteúdo dos manuais** (rodadas 227 e 228): esta rodada não cria arquivo em `conteudo/`; os testes usam
  artigos de exemplo nos próprios arquivos de teste.
- Banco, migration e cenário de banco: nada. A página só lê o plano que a sessão já carregou.
- Notas de atualização, backlog, `docs/`, `memory/`, `specs/_loop.md`: são do integrador.
- Celular: a Gestão é tela do computador; o assunto "No celular" é só uma área do índice.
- Delivery e o painel do Jarvas (a aba Tutoriais da `main` continua como está).

## 3. Origem e decisões que este item honra
- **Pedido do dono (2026-12-22)**: página de manuais na Gestão, descrita e não em PDF, em estilo blog. O dono
  pediu em outra tela para não ter fileira de categorias: aqui os assuntos são títulos de seção.
- **CLAUDE.md**: intuitividade, sem travessão nem emoji, CSS puro co-localizado com `--gm-*`, ícones de
  `react-icons/lu`, um componente por arquivo, organização por domínio (`regras/` puras com teste, `desktop/`
  com as telas), tela não chama o Supabase, multi-estabelecimento (nada de marca nos textos da página).
- **Decisões tomadas aqui**:
  - **O cabeçalho genérico da Gestão sai na seção Manuais** (`AdminView`, `comCabecalho`). A página tem o
    próprio topo; com os dois, o artigo aberto teria "Voltar" e "Voltar aos manuais" empilhados.
  - **"Abrir" no rodapé do cartão** (`GradeInicial`, uma linha): seção interna sem contagem mostrava
    "undefined registros". O arquivo não estava na lista do território; a mudança é a mínima e vai descrita no
    relatório da rodada. A `main` mudou a mesma linha depois (ver "Junção com a `main`" no ajuste 1).
  - **A busca também olha o título da seção e a dica**, além de título, resumo e passos, e exige todas as
    palavras digitadas. Quem lembra de uma palavra da dica acha o artigo.
  - **Artigo fora do formato não derruba a página**: fica de fora, e o teste "o conteúdo de verdade passa na
    conferência" reprova a suíte com a lista do que corrigir. Id repetido: fica o primeiro (pela ordem do nome
    do arquivo).
  - **`modulo` tem de estar escrito**, mesmo nulo: sem isso um `modulos:` com erro de digitação passaria calado
    e o artigo apareceria para todo plano.
  - **A rota do "Ir para" é interna por formato** (conferência) **e existente** (guarda contra
    `estabelecimento.jsx`). O segundo ponto vai além do pedido, com o mesmo propósito: o manual nunca leva a
    uma tela que não existe.
  - **O rótulo destacado mantém as aspas**, em negrito com fundo de botão: as aspas dizem "é o nome escrito na
    tela", e o texto lido em voz alta não muda.
  - **O botão "Ir para" fica no fim do artigo**, depois do passo a passo, com o convite "Agora é só abrir a
    tela e seguir os passos.".
  - **Tempo de leitura a 200 palavras por minuto**, arredondado para cima, nunca zero.
  - **Foco**: o título do artigo recebe o foco ao abrir (o artigo começa do topo mesmo quando o cartão estava
    lá embaixo); ao voltar, o foco volta ao cartão lido, uma vez só (ajuste 1).
  - **Travessão e emoji nos manuais**: os guardas do projeto já leem todo `.js` de `src/` que não é teste.
    Provado com um arquivo plantado em `conteudo/` (com travessão e emoji), que reprovou os dois guardas, e
    apagado em seguida. Não há conferência repetida no guarda novo.
  - **O filtro do plano é de interface, não de segurança**: o texto dos manuais está no pacote do app e não tem
    dado de estabelecimento nenhum; esconder o manual do delivery de quem não tem delivery é para não ensinar
    tela que a pessoa não abre.
  - **`*.test.js` dentro de `conteudo/` não vira manual** (a rodada 228 tem um teste lá).

## 4. Arquivos afetados
- Novos, `src/features/manuais/regras/`: `areas.js`, `conferencia.js`, `catalogo.js`, `busca.js`,
  `leitura.js`, `manuaisDoSistema.js` e, no ajuste 1, `telas.js`, cada um com o seu `.test.js`.
- Novos, `src/features/manuais/desktop/`: `Manuais.jsx`, `IndiceDosManuais.jsx`, `CartaoDoManual.jsx`,
  `ArtigoDoManual.jsx`, `SecaoDoArtigo.jsx`, `TextoComRotulos.jsx`, `BotaoVoltar.jsx`, cada um com o seu
  `.css`, e `Manuais.test.jsx`.
- Novo: `src/lib/manuaisRotulosGuard.test.js`.
- Alterados: `src/features/admin/desktop/apoio.jsx` (a entrada "manuais" em `SECOES` e o ícone),
  `src/features/admin/desktop/AdminView.jsx` (abrir a seção e tirar o cabeçalho genérico nela),
  `src/features/admin/desktop/GradeInicial.jsx` ("Abrir" sem contagem), `AdminView.test.jsx` (três testes).
- Novo: este spec.

## 5. Critérios de aceite
1. A grade da Gestão tem o cartão "Manuais", com a descrição e "Abrir", sem "registros". Prova:
   `AdminView.test.jsx`, "a grade tem o cartão Manuais, com a descrição e sem contagem de registros".
2. O cartão abre a página na própria Gestão, sem o cabeçalho genérico, e "Voltar à Gestão" volta à grade.
   Prova: "abre a página dos manuais na própria Gestão, com um só jeito de voltar".
3. Quem abre a Gestão vê o cartão sem outra permissão. Prova: "aparece para quem abre a Gestão, sem pedir
   outra permissão".
4. O índice tem o título, a apresentação, a busca e os artigos agrupados por assunto na ordem das áreas, com
   etiqueta, título, resumo e tempo de leitura em cada cartão. Prova: `Manuais.test.jsx`, "mostra o título, a
   apresentação, a busca e os artigos agrupados por assunto".
5. Não há fileira de filtros. Prova: "não tem fileira de filtros por categoria".
6. A busca acha sem acento e sem maiúscula, pelo título e pelos passos, e conta o que achou; limpar volta tudo.
   Prova: os três testes de "Manuais, a busca" e `busca.test.js`.
7. Busca sem resultado diz o que fazer e oferece limpar. Prova: "sem resultado, diz o que fazer e oferece
   limpar a busca".
8. O artigo abre com assunto, título (com o foco), resumo, seções, passos numerados em lista ordenada, rótulo
   destacado com as aspas e a dica num quadro. Prova: "abre com o assunto, o título, o resumo, as seções, os
   passos numerados e a dica".
9. "Voltar aos manuais" devolve o índice com a busca como estava e o foco no cartão. Prova: o teste de mesmo
   nome.
10. "Ir para <tela>" navega para a rota; artigo sem tela não tem o botão. Prova: "o botão de ir para a tela
    leva à tela do artigo" e "artigo sem tela não tem botão de ir para a tela".
11. Artigo de módulo fora do plano não aparece, nem na busca; a permissão de quem lê não filtra. Prova:
    "Manuais, o plano do estabelecimento" e `catalogo.test.js`, `visiveisNoPlano`.
12. Sem manual nenhum, ou com todos fora do plano, a frase "Os manuais estão sendo escritos..." sem a busca.
    Prova: "Manuais, sem manual nenhum".
13. No artigo há um só voltar. Prova: "no artigo só há um jeito de voltar, para os manuais".
14. As áreas são exatamente as do contrato, nesta ordem. Prova: `areas.test.js`.
15. A conferência acusa cada desvio do formato e a página deixa de fora o artigo com problema. Prova:
    `conferencia.test.js` (12 casos).
16. O carregamento junta por nome de arquivo, ordena por área e ordem do arquivo e funciona sem arquivo
    nenhum. Prova: `catalogo.test.js` e `manuaisDoSistema.test.js` (que compara as chaves do glob com a pasta
    e exige zero erro no conteúdo de verdade). Verificado também com um arquivo temporário na pasta.
17. O tempo de leitura e o destaque dos rótulos. Prova: `leitura.test.js`.
18. O guarda reprova rótulo entre aspas que não existe em tela e rota que não existe, e passa com zero
    arquivos. Prova: `manuaisRotulosGuard.test.js` (quatro testes das ferramentas com fontes de exemplo) e a
    corrida com um manual plantado citando “Botão Que Não Existe Em Lugar Nenhum” e `/app/caixa-que-nao-existe`,
    que reprovou os dois testes, aceitando “Gestão”.
19. Testes novos vistos falhando antes: 34 das regras com esqueletos que devolviam vazio e 18 de tela com a
    página vazia e sem o cartão, todos nas asserções.

## 6. Edge cases
- **Pasta `conteudo/` sem existir**: o glob devolve `{}`, a página mostra "sendo escritos", o guarda passa.
- **Teste dentro de `conteudo/`**: ignorado pelo glob e pela comparação com a pasta.
- **Id repetido entre arquivos**: fica o do arquivo de nome menor; o teste do conteúdo reprova.
- **Busca só com espaços**: conta como vazia, mostra tudo.
- **Aspas sem fechar ou vazias**: ficam como texto comum, sem destaque, e o guarda não as cita.
- **Rótulo que existe só em comentário, ou só como pedaço de palavra** ("Salva" em "Salvar"): o guarda
  reprova; ele lê a árvore de sintaxe e exige o rótulo inteiro.
- **Rótulo com quebra de linha no JSX** (`<button>Abrir\n caixa</button>`): o guarda junta os espaços e aceita.
- **Rótulo longo em tela estreita**: quebra de linha com o fundo de botão em cada pedaço.
- **Plano muda com um artigo aberto** que sai do plano: o artigo some e o índice volta. Vale também no app,
  onde `moduloHabilitado` tem a mesma identidade a vida toda (ajuste 2: o filtro roda a cada render, sem memo).
- **Página aberta antes de o estabelecimento carregar** (sem tenant, `moduloHabilitado` diz sim a tudo):
  mostra todos e, quando o tenant chega, a lista se ajusta sem remontar a página (ajuste 2).
- **Sessão sem `moduloHabilitado`** (não acontece no app real): mostra todos.
- **"Ir para" de uma tela que a pessoa não abre**: corrigido no ajuste 1. Sem a permissão, o botão não aparece
  e a frase diz a quem pedir; com a tela fora do plano, o artigo aparece (se o módulo dele estiver no plano) e
  o fim diz que a tela não está no plano, sem mandar pedir permissão (ajuste 2). (Antes: "a rota protegida
  decide, como no menu", mas o menu esconde o item e a rota redirecionava calada.)
- **Cartão aberto pelo teclado**: o foco vai ao título do artigo e volta ao cartão; o título não ganha
  contorno porque não é clicável.

## 7. Ordem segura de publicação
- Só front, sem migration e sem mudança no banco: sobe em qualquer ordem em relação ao banco.
- Pode entrar na `main` antes ou depois das rodadas 227 e 228. Antes, a página mostra "Os manuais estão sendo
  escritos."; depois, a suíte da integração passa o conteúdo pela conferência, pelo guarda dos rótulos e das
  rotas e pelos guardas de travessão e emoji. O conteúdo em andamento das duas rodadas (11 arquivos, lidos da
  worktree delas em 2026-12-22, só leitura) já passou nos quatro.
- As notas de atualização ficam com o integrador.

## Ajuste 1 da revisão (2026-12-22)
O revisor independente pediu dois pontos obrigatórios e dois menores. Todos conferidos no código antes de mexer.

### Obrigatório 1: a busca perdia o foco depois de voltar de um artigo
- **Confirmado.** `voltouDe` ficava com o id do artigo para sempre, e o efeito de `CartaoDoManual` rodava de
  novo a cada vez que o cartão voltava a ser montado (busca que o escondia e depois o mostrava, "Limpar
  busca"). O teste novo reproduziu: abrir "Como abrir o caixa", voltar, digitar "entx", apagar com quatro
  backspaces e digitar "caixa"; o foco caiu no botão do cartão.
- **Correção.** O pedido de foco é consumido uma vez: `CartaoDoManual` chama `onFocado` logo depois do
  `focus()`, e `Manuais` zera `voltouDe` (`useCallback`, identidade estável). Os dois "Limpar busca" (o de
  dentro do campo e o do quadro sem resultado) agora devolvem o foco ao campo: o botão some depois do toque, e
  o foco ia para o corpo da página (ou, antes da correção, para o cartão lido).

### Obrigatório 2: o guarda aceitava rótulo que só existe em texto que descreve o sistema
- **Confirmado.** Um manual plantado em `conteudo/` com “Atualizar agora” (que só aparece numa nota de
  atualização sobre o Kora Printer) passou nos 6 testes do guarda. Plantado de novo depois da correção:
  reprovou só “Atualizar agora” e aceitou “Abrir caixa”. O arquivo foi apagado nas duas vezes.
- **Correção.** `ehArquivoDeTela` tira da busca a lista nomeada `NAO_SAO_TELA`, cada entrada com o porquê:
  `features/apex/regras/notasDeAtualizacao.js` (toda entrega escreve nelas, então o nome antigo fica lá),
  `features/jarvas/regras/respostasProntas.js` (o Jarvas ensina o caminho em texto, como o manual) e a pasta
  `pages/apex/` (o site da Kora, com uma demonstração que copia as telas). O texto dos Tutoriais do Jarvas mora
  em `supabase/functions/_shared/guiaDoSistema.js`, fora de `src/`, e já não contava.
- **Regra da tarefa estreitada de propósito.** A tarefa dizia "qualquer `.js` ou `.jsx` de `src/`"; com essa
  regra o guarda não cumpria o próprio propósito (reprovar o manual quando o botão muda de nome), porque o nome
  antigo continua nas notas. A regra agora é "qualquer arquivo de tela de `src/`".
- **Conteúdo das rodadas 227 e 228**: os 13 arquivos em andamento (copiados das worktrees delas só para a
  conferência, e apagados em seguida) passam no guarda estreitado, na conferência do formato e nos guardas de
  travessão e emoji.

### Menor 1: `GradeInicial.jsx` fora do território, e a junção com a `main`
- **Confirmado.** `git merge-tree` com a `main` de agora (e9c8494a) dá conflito em `GradeInicial.jsx` (a `main`
  trocou a condição por `s.to || semLeitura`) e em `AdminView.test.jsx` (as duas acrescentaram testes no fim).
- **Não mexido neste ajuste.** Qualquer troca na mesma linha (inclusive um campo `semContagem` em `SECOES`)
  conflitaria do mesmo jeito, e mesclar a `main` aqui não é desta frente.
- **Junção com a `main`, para o integrador**: em `GradeInicial.jsx`, ficar com a assinatura e o comentário da
  `main` e com a condição `s.to || semLeitura || contadores[s.id] === undefined`; em `AdminView.test.jsx`,
  ficar com o arquivo da `main` inteiro e acrescentar no fim o `describe("AdminView, Manuais")`. Aceitar os
  dois lados do conflito do jeito que o git mostra quebra o arquivo, porque o `});` final do último teste da
  `main` fica fora do trecho em conflito. Ensaiado numa worktree temporária com a `main` e9c8494a (apagada
  depois): com essa junção, os testes da Gestão, dos manuais e do guarda passam (18 arquivos, 301 testes).

### Menor 2: "Ir para" levava a telas que a pessoa não abre
- **Confirmado.** Sem a permissão da rota, o `PrivateRoute` manda a pessoa calada para a primeira tela
  permitida; e um artigo com `modulo: null` e tela de módulo aparecia em plano sem o módulo e levava ao aviso de
  plano insuficiente.
- **Correção.** `regras/telas.js` tem o mapa `TELAS` (rota para permissão e módulo), `podeAbrirTela` (a mesma
  conferência do `PrivateRoute`) e `telaNoPlano`. O artigo mostra "Ir para" só para quem abre a tela; sem a
  permissão, mostra o cadeado e "Você ainda não tem acesso à tela <tela>. Peça a quem cuida das permissões para
  liberar esta tela.", sem cor de erro. `visiveisNoPlano` também esconde o artigo cuja tela é de um módulo fora
  do plano (desfeito no ajuste 2: quebrava o contrato com as rodadas 227 e 228). Não havia mapa completo para reaproveitar: `ROTAS_INICIAIS` não tem Painel, Delivery, Gestão,
  Feedbacks, Notas Emitidas nem Configuração Fiscal, e o menu monta o dele dentro do gancho. E não dá para
  importar as rotas: elas importam as páginas, e a Gestão é uma delas. Então o mapa é um espelho, e o guarda
  reprova a suíte quando ele diverge das rotas (permissão e módulo de cada `telaDoApp` e do `/palm`).
- **Discordância registrada, com prova: a conferência "rota com módulo só em artigo com o mesmo `modulo`" não
  entrou.** O conteúdo em andamento tem 8 artigos que ela reprovaria (7 de `cardapio.js` com `modulo: null` e
  tela `/app/produtos`, que pede o módulo cardápio, e `relatorios-falta-configurar`, com `modulo: null` e tela
  `/app/dashboard`, que pede relatórios). Ela obrigaria a mexer no território das rodadas 227 e 228, e um campo
  `modulo` só não descreve o artigo que precisa de um módulo e leva à tela de outro (por exemplo, um artigo do
  Jarvas que termina no Cadastro de Produtos). A conferência em tempo de execução cobre os dois casos sem tocar
  no conteúdo: o artigo aparece só se o plano tem o módulo dele e o da tela. (No ajuste 2 isso mudou: o
  artigo aparece pelo módulo dele, e o fim do artigo é que trata a tela fora do plano.)

### Critérios novos
20. Depois de voltar de um artigo, a busca que esconde e mostra de novo o cartão lido não tira o foco do campo,
    e todo o texto digitado chega. Prova: `Manuais.test.jsx`, "depois de voltar, buscar de novo não tira o foco
    do campo".
21. Os dois "Limpar busca" devolvem o foco ao campo, e não ao cartão lido. Prova: "“Limpar busca” devolve o foco
    ao campo, e não ao cartão lido".
22. O guarda não conta como tela as notas de atualização, as respostas prontas do Jarvas, o site da Kora, os
    manuais e os testes, e reprova o rótulo que só aparece neles. Prova: `manuaisRotulosGuard.test.js`, "não
    contam como tela os arquivos que descrevem o sistema..." e "reprovam o rótulo que só aparece nas notas de
    atualização, no Jarvas ou no site".
23. O mapa `TELAS` pede a mesma permissão e o mesmo módulo que as rotas. Prova: "o mapa das telas dos manuais
    pede o mesmo que as rotas" e `telas.test.js`.
24. Sem a permissão da tela, o artigo não mostra "Ir para" e diz a quem pedir; com ela, o botão leva à tela.
    Prova: "sem a permissão da tela, no lugar do botão diz a quem pedir" e "o botão de ir para a tela leva à
    tela do artigo".
25. (Reescrito no ajuste 2.) A tela do artigo não esconde o artigo: o artigo sem módulo cuja tela é de um módulo
    fora do plano aparece, sem "Ir para", com a frase de que a tela não está no plano. Prova: `catalogo.test.js`,
    "a tela do artigo não esconde o artigo: quem decide é só o módulo dele", e `Manuais.test.jsx`, "artigo sem
    módulo cuja tela está fora do plano aparece, e diz que a tela não está no plano".
26. Testes novos vistos falhando antes, nas asserções: os dois de foco (o foco estava no botão do cartão), os
    dois das ferramentas do guarda (com `NAO_SAO_TELA` vazia) e os sete de telas e plano (com um esqueleto de
    `telas.js` que não decidia nada).

## Ajuste 2 da revisão (2026-12-22)
O revisor independente pediu um ponto obrigatório e dois menores. Os três conferidos no código e provados com
teste falhando antes, pelo motivo certo.

### Obrigatório: o ajuste 1 mudou o contrato com as rodadas 227 e 228
- **Confirmado.** `visiveisNoPlano` escondia também o artigo com `modulo: null` cuja tela é de um módulo fora do
  plano. O contrato diz que o artigo com `modulo: null` aparece sempre. Com o conteúdo real das branches
  `rodada-227-ajuste1` (e4a67bf4) e `rodada-228-ajuste1` (fc7a14ec), 91 artigos copiados para esta worktree só
  para a sonda e apagados em seguida, o filtro pela tela escondia 8 artigos em todo plano sem cardápio e sem
  relatórios: os 7 de `cardapio.js` com tela `/app/produtos` e `relatorios-falta-configurar` (tela
  `/app/dashboard`). Nos planos de verdade, que têm o cardápio, sobra o `relatorios-falta-configurar`, como o
  revisor mediu; e ele está com `modulo: null` de propósito, porque o quadro "Falta configurar" também abre na
  "Frente de Caixa". O spec se contradizia na seção Plano, e o comentário de `Manuais.jsx` dizia o contrário do
  código.
- **Correção.** `visiveisNoPlano` voltou a filtrar só pelo `modulo` do artigo. A tela fora do plano passou a ser
  decidida no fim do artigo (`ArtigoDoManual`, com `telaNoPlano`): sem "Ir para" e sem o convite, com a frase
  "A tela <tela> não está no plano atual do estabelecimento." e o ícone de brilho (`LuSparkles`). Com o
  conteúdo real, nenhum artigo some mais por causa da tela; no plano sem relatórios, `relatorios-falta-configurar`
  volta e termina com essa frase.
- **Decisões.** A frase segue a do aviso de plano do sistema (`UpgradeNecessario`: "não está no seu plano
  atual", com o mesmo ícone), e não a sugerida pelo revisor ("não faz parte do plano"), pela consistência entre
  telas; troca "seu" por "do estabelecimento" porque quem lê pode não ser o dono. Com a tela fora do plano, a
  frase do plano vale por cima da de permissão: pedir permissão não abriria a tela, e a pessoa iria pedir à
  toa. O "Fale com o suporte" do aviso do sistema ficou de fora: o revisor pediu uma frase só, e o artigo é de
  leitura, não o lugar de vender plano.
- **Testes reescritos**: "artigo cuja tela é de um módulo fora do plano também não aparece" virou "a tela do
  artigo não esconde o artigo: quem decide é só o módulo dele" (`catalogo.test.js`, com o caso do "Falta
  configurar"), e "artigo sem módulo cuja tela é de um módulo fora do plano não aparece" virou "artigo sem módulo
  cuja tela está fora do plano aparece, e diz que a tela não está no plano" (`Manuais.test.jsx`). Novo: "com a
  tela fora do plano, não manda pedir permissão: a permissão não abriria a tela". Os três falharam antes nas
  asserções (o artigo não estava na lista nem na tela).

### Menor 1: o filtro do plano não se recalculava no app
- **Confirmado.** O `useMemo` dependia de `[manuais, moduloHabilitado]`; no app, `moduloHabilitado` tem
  identidade estável (`useFuncaoEstavel`, `SessaoProvider.jsx`) e `manuais` é a constante do sistema, então o
  memo nunca rodava de novo. Com a página montada antes de o tenant carregar, ficavam todos os artigos até
  remontar.
- **Correção.** O memo saiu: o filtro roda a cada render (dezenas de artigos, barato). O `IndiceDosManuais`
  recebe uma lista nova a cada render; os memos dele recalculam (barato) e os efeitos dependem de valores
  simples (id do artigo, pedido de foco), então nada dispara a mais.
- **Teste novo**: "o plano muda com a página aberta: o artigo que saiu some e o índice volta", com
  `moduloHabilitado` de identidade estável cujo resultado muda e com a lista constante. Falhou antes: o título
  "Entrada de mercadoria" continuava na tela depois da troca de plano.

### Menor 2: o guarda contava o Console da plataforma como tela
- **Confirmado.** “Endereço de entrada” existe só em `src/pages/console/AbaEstabelecimentos.jsx`, que nenhum
  estabelecimento vê, e um manual que o citasse passava.
- **Correção.** `NAO_SAO_TELA` ganhou `pages/console/` e `features/console/`, cada uma com o porquê (não é tela
  do estabelecimento). Os dois casos entraram nos testes das ferramentas do guarda ("não contam como tela..." e
  "reprovam o rótulo que só aparece nas notas de atualização, no Jarvas, no site ou no Console"), que falharam
  antes nas asserções.
- **Provado com o conteúdo real e a `main` nova.** Numa worktree temporária na `main` e9c8494a (a base das
  rodadas 227 e 228), com o conteúdo das duas e as regras e o guarda desta branch, os 9 testes do guarda
  passaram. Um manual plantado ali citando “Endereço de entrada” e “Abrir caixa” reprovou só “Endereço de
  entrada”. Worktree e arquivo apagados em seguida. (Nesta worktree, de base mais antiga, o conteúdo real cita
  rótulos de telas que só existem na `main` nova, como o Pix e o "Acabou"; isso não é deste ajuste e some na
  integração.)

### Critérios novos
27. O artigo sem módulo aparece em todo plano, mesmo com a tela fora do plano; o fim dele não tem "Ir para" nem o
    convite e diz "A tela <tela> não está no plano atual do estabelecimento.". Prova: o critério 25 reescrito.
28. Com a tela fora do plano, o artigo não manda pedir permissão. Prova: `Manuais.test.jsx`, "com a tela fora do
    plano, não manda pedir permissão: a permissão não abriria a tela".
29. O filtro do plano segue o resultado de `moduloHabilitado`, e não a identidade dele: com a página aberta e a
    função estável, o artigo que saiu do plano some e o índice volta. Prova: "o plano muda com a página aberta:
    o artigo que saiu some e o índice volta".
30. O guarda não conta o Console da plataforma como tela e reprova o rótulo que só aparece nele. Prova:
    `manuaisRotulosGuard.test.js`, os dois testes das ferramentas citados acima, e a sonda com “Endereço de
    entrada”.
31. Testes vistos falhando antes, nas asserções: os seis (dois reescritos, dois novos e os dois do guarda
    estendidos).

## Resultado do build (2026-12-22)
- `npm run lint`: sem erro.
- `npm test`: 574 arquivos, 8689 testes, todos verdes (64 novos).
- `npm run build`: limpo (o aviso de `%VITE_ROOT_DOMAIN%` no `index.html` já existia).
- Cenários de banco: sem migration.
- Depois do ajuste 1: `npm run lint` sem erro; `npm test` com 575 arquivos e 8700 testes, todos verdes (11
  novos: 4 da página, 3 do guarda, 3 de `telas.test.js` e 1 de `catalogo.test.js`); `npm run build` limpo.
- Conferência visual: índice, artigo, busca sem resultado e sem manuais, no computador (1280px) e no celular
  (390px), renderizados com o tema padrão num ambiente temporário, apagado depois.
- Depois do ajuste 2: `npm run lint` sem erro; `npm test` com 575 arquivos e 8702 testes, todos verdes (2 novos e
  2 reescritos na página e nas regras, 2 do guarda estendidos); `npm run build` limpo (o aviso de
  `%VITE_ROOT_DOMAIN%` já existia). Sem migration.

## Resíduos (registrados, fora deste item)
- **O texto dos manuais vai no pacote principal** (`eager`, como pedido). Se o conteúdo crescer muito, dá para
  carregar só ao abrir a página (glob sem `eager`), com um estado de carregando.
- **Duas fontes de "como usar"**: a aba Tutoriais do Jarvas (`main`, 5b113d4f) tem o passo a passo das telas em
  texto próprio. Unificar (o Jarvas apontar para o manual, ou o manual nascer do mesmo texto) é decisão do dono.
- **O guarda confere que o rótulo existe em alguma tela**, não que ele está na tela do artigo. Um rótulo
  genérico ("Salvar") sempre passa.
- **O cartão da Gestão não mostra quantos manuais há**: contar pede o plano na grade; ficou "Abrir".
- **O mapa `TELAS` é um espelho das rotas** (ajuste 1), guardado pelo teste. Se um dia as rotas virarem dado
  puro (sem importar as páginas), o mapa pode sair delas direto.
- **A lista `NAO_SAO_TELA` é fechada**: um arquivo novo que descreva o sistema em texto (outro guia, outra
  página do site) ou outra área interna da plataforma fora de `pages/console/` e `features/console/` precisa
  entrar nela, com o porquê.
- **O guarda ainda exclui o cadastro de verdade junto com o site** (`pages/apex/comecar/`): um manual que cite
  um rótulo de lá reprova em vez de passar, o que não engana ninguém (apontado pelo revisor no ajuste 2, sem
  correção pedida).
- **Artigo sem módulo que termina numa tela de módulo** (ajuste 2): aparece em todo plano e termina com a frase
  do plano. Se um dia um artigo assim só fizer sentido com a tela, quem escreve põe o `modulo` dele.
