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
  <tela>", que navega para a rota. Os rótulos de tela entre aspas curvas aparecem em negrito com fundo de
  botão, com as aspas no lugar.
- **Estados**: busca sem resultado diz "Nenhum manual com “<termo>”. Confira a palavra ou limpe a busca." com
  o botão "Limpar busca"; sem manual nenhum (antes do conteúdo das outras rodadas, ou com todos fora do
  plano): "Os manuais estão sendo escritos. Em breve eles aparecem aqui.", sem o campo de busca.
- **Plano**: só aparecem os artigos dos módulos que o plano do estabelecimento tem (`moduloHabilitado` do
  `useSessao`); artigo com `modulo: null` aparece sempre. Não filtra pela permissão de quem lê.
- **Carregamento**: `regras/manuaisDoSistema.js` lê todo `conteudo/*.js` (menos `*.test.js`) com
  `import.meta.glob(..., { eager: true })`, junta o `MANUAIS` de cada arquivo na ordem do nome do arquivo,
  deixa de fora o que não passa na conferência (`validarManuais`) e ordena por área e depois pela ordem do
  arquivo. Funciona com a pasta vazia ou sem existir.
- **Conferência automática** (`src/lib/manuaisRotulosGuard.test.js`): todo texto entre aspas curvas de
  qualquer campo de qualquer artigo aparece, igual e inteiro, num texto de tela de um `.js` ou `.jsx` de `src/`
  fora de `src/features/manuais/` e fora de teste; e toda rota de "Ir para" é uma tela declarada em
  `src/app/rotas/estabelecimento.jsx`.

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
  Gestão", "Voltar aos manuais"). Voltar do artigo devolve a busca como estava e o foco ao cartão lido.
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
    relatório da rodada.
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
    lá embaixo); ao voltar, o foco volta ao cartão lido.
  - **Travessão e emoji nos manuais**: os guardas do projeto já leem todo `.js` de `src/` que não é teste.
    Provado com um arquivo plantado em `conteudo/` (com travessão e emoji), que reprovou os dois guardas, e
    apagado em seguida. Não há conferência repetida no guarda novo.
  - **O filtro do plano é de interface, não de segurança**: o texto dos manuais está no pacote do app e não tem
    dado de estabelecimento nenhum; esconder o manual do delivery de quem não tem delivery é para não ensinar
    tela que a pessoa não abre.
  - **`*.test.js` dentro de `conteudo/` não vira manual** (a rodada 228 tem um teste lá).

## 4. Arquivos afetados
- Novos, `src/features/manuais/regras/`: `areas.js`, `conferencia.js`, `catalogo.js`, `busca.js`,
  `leitura.js`, `manuaisDoSistema.js`, cada um com o seu `.test.js`.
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
- **Plano muda com um artigo aberto** que sai do plano: o artigo some e o índice volta.
- **Sessão sem `moduloHabilitado`** (não acontece no app real): mostra todos.
- **"Ir para" de uma tela que a pessoa não abre**: a rota protegida decide, como no menu. Quem abre a Gestão
  tem `configuracoes`, que é de gerência.
- **Cartão aberto pelo teclado**: o foco vai ao título do artigo e volta ao cartão; o título não ganha
  contorno porque não é clicável.

## 7. Ordem segura de publicação
- Só front, sem migration e sem mudança no banco: sobe em qualquer ordem em relação ao banco.
- Pode entrar na `main` antes ou depois das rodadas 227 e 228. Antes, a página mostra "Os manuais estão sendo
  escritos."; depois, a suíte da integração passa o conteúdo pela conferência, pelo guarda dos rótulos e das
  rotas e pelos guardas de travessão e emoji. O conteúdo em andamento das duas rodadas (11 arquivos, lidos da
  worktree delas em 2026-12-22, só leitura) já passou nos quatro.
- As notas de atualização ficam com o integrador.

## Resultado do build (2026-12-22)
- `npm run lint`: sem erro.
- `npm test`: 574 arquivos, 8689 testes, todos verdes (64 novos).
- `npm run build`: limpo (o aviso de `%VITE_ROOT_DOMAIN%` no `index.html` já existia).
- Cenários de banco: sem migration.
- Conferência visual: índice, artigo, busca sem resultado e sem manuais, no computador (1280px) e no celular
  (390px), renderizados com o tema padrão num ambiente temporário, apagado depois.

## Resíduos (registrados, fora deste item)
- **O texto dos manuais vai no pacote principal** (`eager`, como pedido). Se o conteúdo crescer muito, dá para
  carregar só ao abrir a página (glob sem `eager`), com um estado de carregando.
- **Duas fontes de "como usar"**: a aba Tutoriais do Jarvas (`main`, 5b113d4f) tem o passo a passo das telas em
  texto próprio. Unificar (o Jarvas apontar para o manual, ou o manual nascer do mesmo texto) é decisão do dono.
- **O guarda confere que o rótulo existe em alguma tela**, não que ele está na tela do artigo. Um rótulo
  genérico ("Salvar") sempre passa.
- **O cartão da Gestão não mostra quantos manuais há**: contar pede o plano na grade; ficou "Abrir".
