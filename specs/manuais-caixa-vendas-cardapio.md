# Rodada 227: manuais de Caixa, Vendas e comandas, Cardápio e produtos, Estoque e compras e Cozinha

## 1. Escopo
Frente de CONTEÚDO dos manuais, parte 1. Pedido do dono (2026-12-22): uma página de Manuais na Gestão, em
estilo blog, com o passo a passo de cada tela descrito em texto. A rodada 226, em paralelo, faz a página; a
228 escreve as outras áreas. Esta frente entrega só arquivos de dados, mais o teste deles:

- `src/features/manuais/conteudo/caixa.js`, `vendas.js`, `cardapio.js`, `estoque.js` e `cozinha.js`, cada um
  com `export const MANUAIS = [...]` no formato combinado com a 226 e a 228 (seção 4).
- 33 artigos, um por tarefa que a pessoa faz, com seções curtas e passos numerados (lista na seção 9).
- Cada nome de botão, aba ou campo vai entre aspas curvas, igual ao texto do código, e o teste confere que
  ele existe nas telas.

### Por que o conteúdo é intuitivo
- Um artigo por tarefa, com o título dito como o dono fala ("Fechar o caixa e conferir a gaveta"), e não
  um artigo por tela: quem procura sabe o que quer fazer, não o nome do componente.
- Cada passo é uma ação com o nome exato do botão, na ordem em que aparece; quem lê acha o botão na tela.
- O que pede senha e de quem (gerente ou administrador), o que depende do cargo ou do plano e o que precisa de
  internet vem escrito antes de a pessoa tropeçar, não depois.
- A dica guarda o atalho de teclado (F2 e F9) e o erro comum, fora do caminho principal.
- Português do dia a dia do restaurante, sem nome de arquivo, sem travessão e sem emoji (o teste cobra).

## 2. Fora de escopo
- A página de Manuais, o agregador dos arquivos, o guarda de aspas da 226 e qualquer coisa em
  `src/features/manuais/` fora de `conteudo/` (rodada 226).
- As áreas relatorios, financeiro, equipe, configuracoes, fiscal, jarvas, delivery e celular (rodada 228). O
  celular só aparece aqui quando a tarefa da área é diferente nele (a contagem do estoque e a cozinha).
- Banco: nenhuma migration, nenhum cenário de banco.
- Notas de atualização, `docs/`, `memory/`, `specs/_loop.md`, backlog e pendências (integrador).
- Delivery.

## 3. Origem e decisões que este item honra
- **Pedido do dono (2026-12-22)**: manuais em texto, estilo blog, com o passo a passo de cada tela.
- **CLAUDE.md**: intuitividade, sem travessão nem emoji em texto de tela, multi-estabelecimento (nada de
  marca no texto; o teste reprova "GastroMundi" e "Kora"), organização por domínio (dados puros no domínio
  `manuais`), TDD.
- **Decisões tomadas aqui**:
  - **Validade fica sem artigo.** O aviso existe (Frente de Caixa, para gerente e administrador, e o prazo em
    Configurações, aba Geral, "Alerta de Validade"), mas nenhuma tela grava a data de validade do produto: o
    formulário do produto guarda `proxima_validade` e não mostra o campo (`useProdutos.js`,
    `ModalCadastroProduto.jsx`). Ensinar o aviso sem ter onde pôr a data seria instrução sem saída. Fica como
    resíduo do dono (seção 8).
  - **`modulo` segue o que o código cobra.** Caixa, vendas e cardápio são `null` (o plano Básico já tem
    `cardapio`, `pdv` e `caixa`, migration 20260717). Os artigos da tela de Estoque são `estoque`; os da
    Gestão (ficha técnica, fornecedores, compras e notas de entrada) são `null`, porque a Gestão não tem
    porta de plano, só de cargo (a permissão de Configurações). A importação pelo PDF é `jarvas`; a cozinha,
    `cozinha`.
  - **`tela` usa o rótulo do menu e a rota real.** "Frente de Caixa" `/app/pdv`, "Cadastro Produtos"
    `/app/produtos`, "Estoque" `/app/estoque`, "Gestão" `/app/admin`, "Cozinha" `/app/cozinha`. A
    importação pelo PDF fica com `tela: null`, porque mora no painel do Jarvas, em qualquer tela.
  - **A cozinha não está no menu do computador** (removida a pedido do dono, `useSidebar.js`). O artigo diz
    isso e manda abrir pelo atalho da tela no manual, e no celular por "Mais", "Cozinha". Depende de a 226
    mostrar o atalho de `tela.rota` (contrato do formato).
  - **Rótulo montado com variável não vai entre aspas.** "Receber R$ 50,00 · Pix", "Emitir com CPF",
    "Transferindo para Comanda 12", "Confirmar e gravar (3)" e parecidos são descritos ("o botão verde que
    começa com “Receber”", "o botão de confirmar"), e só o pedaço fixo entra entre aspas quando ajuda.
  - **A conferência das aspas é mais rígida que um `grep`.** O nome tem de aparecer inteiro (sem letra ou
    número colado: "Retirar" dentro de "Retirada" não vale) e fora dos manuais, dos testes, do site e do
    Console da Kora (as notas de atualização citam botões que podem não existir mais). É a mesma regra do
    guia do Jarvas (`conversaJarvas.test.js`). Se o guarda da 226 for um `grep -F`, tudo que passa aqui passa lá.
  - **Leitor de código de barras e fiado ficam fora.** O leitor está desligado (`FEATURE_BARCODE_SCANNER =
    false`) e o fiado não existe como forma de pagamento padrão (`useFinalizarPagamento.js` só reconhece pelo
    nome). A busca "pelo nome ou código" é ensinada, porque é o texto da tela.
  - **Ficha técnica não baixa ingrediente.** O artigo diz que a ficha serve para custo, conferência e a
    margem do relatório (`DesempenhoReport.jsx`), e que vender o prato baixa o próprio produto: a ficha mora
    em `config` e nenhuma baixa a lê (`ESTOQUE.md`, "ficha técnica/subprodutos: roadmap").

## 4. Arquivos afetados
Novos:
- `src/features/manuais/conteudo/caixa.js` (5 artigos)
- `src/features/manuais/conteudo/vendas.js` (12 artigos)
- `src/features/manuais/conteudo/cardapio.js` (8 artigos)
- `src/features/manuais/conteudo/estoque.js` (7 artigos)
- `src/features/manuais/conteudo/cozinha.js` (1 artigo)
- `src/features/manuais/conteudo/conteudoParte1.test.js`
- `specs/manuais-caixa-vendas-cardapio.md`

Formato de cada artigo (contrato com a 226 e a 228): `{ id, area, titulo, resumo, modulo, tela, secoes }`,
com `id` em kebab-case prefixado pela área, `area` entre caixa, vendas, cardapio, estoque e cozinha,
`modulo` nulo ou um valor de `MODULOS`, `tela` nula ou `{ rotulo, rota }`, e `secoes` como
`[{ titulo, passos: [...], dica? }]`.

## 5. Critérios de aceite
T é `src/features/manuais/conteudo/conteudoParte1.test.js`.

1. Os cinco arquivos exportam `MANUAIS`, todos com artigos, 30 ou mais no total. Prova: T "tem artigos de
   todas as áreas desta frente".
2. Cada arquivo só tem artigos da própria área, e o id começa pela área. Prova: T "cada arquivo só tem
   artigos da própria área, com o id prefixado por ela".
3. Os ids são únicos e em kebab-case. Prova: T "os ids são únicos e em kebab-case".
4. Título e resumo preenchidos; `modulo` nulo ou um código de `src/constants/modulos.js`. Prova: T "título e
   resumo preenchidos, módulo nulo ou um código de MODULOS".
5. `tela` nula ou com exatamente `rotulo` e `rota`, e a rota é uma `telaDoApp` de
   `src/app/rotas/estabelecimento.jsx`. Prova: T "a tela é nula ou tem rótulo e uma rota que existe no app
   do estabelecimento".
6. Toda seção tem título e passos não vazios; a dica, quando existe, é texto. Prova: T "toda seção tem título
   e passos não vazios, e a dica, quando existe, é texto".
7. Cada nome entre aspas curvas (279 nomes diferentes) existe, inteiro e igual, no código das telas, fora dos
   manuais, dos testes, do site e do Console. Prova: T "cada nome entre aspas curvas existe, igual, no código
   das telas".
8. O rótulo da tela de cada artigo existe no código das telas. Prova: T "o rótulo da tela de cada artigo
   também existe no código das telas".
9. Aspas curvas abrem e fecham, e não há aspas retas no texto. Prova: T "as aspas curvas abrem e fecham".
10. Nenhum texto tem travessão (nem meia-risca), emoji ou marca. Prova: T "sem travessão, sem emoji e sem
    marca de estabelecimento"; `src/lib/travessaoGuard.test.js` e `src/lib/emojiGuard.test.js` varrem os
    arquivos novos também.

**Visto falhando antes:** com o rótulo inventado “Abrir Gaveta Mágica” e um travessão plantados no primeiro
passo de `caixa-abrir`, T reprovou dois casos pelo motivo certo: o critério 7 listou só `["Abrir Gaveta
Mágica"]` como ausente (todos os nomes reais já batiam com o código) e o critério 10 apontou o travessão em
`caixa-abrir`. Removidos os dois, os 10 casos passam.

**Verificação:** `npm run lint` sem erro; `npm test` com 567 arquivos e 8634 testes verdes; `npm run build`
limpo. Sem migration, sem cenário de banco.

## 5b. Ajuste 1 da revisão
A revisão independente achou que os artigos foram escritos sobre a base `5b113d4f`, e que a `main` já tinha as
rodadas 230 a 236 (`e9c8494a`). Com a `main` junta, o teste continuava verde, porque só conferia se o nome
existe, mas alguns artigos passavam a ensinar errado ou deixavam de fora a ação principal da tela. Conferido
no código, ponto por ponto, depois de juntar a `origin/main` na branch por merge:

**Obrigatório, artigos atualizados com as telas novas:**
- `vendas-receber`: com a chave Pix cadastrada, tocar em Pix mostra o QR Code com o valor exato, o botão
  “Copiar código” e o lembrete de conferir no banco; o botão de receber passa a dizer “Recebi o Pix de” e o
  valor (`PainelPagamento.jsx`, `pix/QrPix.jsx`, `useCobrancaPix.js`). Na conta dividida, um QR Code aberto por
  vez, com “Mostrar QR Code de” e “Esconder QR Code”, e o botão final com “Recebi”. A dica diz onde se cadastra
  a chave (Configurações, Meios de Pagamento, “Pix com QR Code”, só o administrador), quem vê o QR Code (caixa,
  gerente e administrador, `QUEM_LE_A_CHAVE_PIX`) e que sem chave, ou com o Pix na maquininha, nada muda.
- `cardapio-tirar-do-cardapio`: seção nova que separa o “acabou hoje” (aviso da cozinha, volta sozinho ou com o
  “Voltou”) do desabilitar (decisão do cadastro, não volta sozinho), e seção do selo “Acabou”, com o aviso
  “Acabou, fora da venda”, os dois prazos, o “Voltou” para quem tem a permissão Cozinha e o efeito de tocar no
  selo, que desabilita (`ProdutosView.jsx`, `produtos/AvisoAcabou.jsx`, `regras/acabou.js`). A dica que mandava
  desabilitar o produto que acabou saiu.
- `cozinha-painel-de-producao`: seções novas para avisar que acabou (tocar no item, “Acabou?”, “Acabou, só
  hoje”, “Acabou, até eu avisar”, “O que acabou?” no combo) e para a faixa “Acabou hoje” com o “Voltou” e o
  “Deixar fora até eu avisar” (`CozinhaView.jsx`, `componentes/JanelaAcabou.jsx`, `FaixaAcabou.jsx`,
  `RotuloAcabou.jsx`, `useAvisosDaCozinha.js`); a seção do celular diz que funciona igual.
- `vendas-buscar-produto`: seção do produto que acabou, com o cartão travado e o aviso no lugar do preço, o
  combo travado, o Enter que não põe no pedido e o “Fora da venda” do seletor (`ProductGrid.jsx`,
  `SeletorEscolhas.jsx`, `useSelecaoDeEscolhas.js`).
- `estoque-importar-nota-xml`: seção nova dos preços da nota, com “O que mudou de preço nesta nota”, “Pratos
  que mudam de custo”, o botão que começa com “Atualizar o custo” e o “Confira antes, estes não mudam sozinhos”
  com “Abrir Ficha Técnica” (`NotaAssistenteXml.jsx`, `PrecosDaNota.jsx`). A nota manual passa pelo mesmo
  passo, porque segue para o mesmo assistente.
- `estoque-ficha-tecnica`: o ingrediente escolhido da lista já vem com o custo da última compra lançada por
  nota, com “Última compra em” na linha, e fica vazio quando a unidade não converte ou o preço parece errado
  (`FichasTecnicasTab.jsx`, `useCustoDaUltimaCompra.js`). A dica liga a ficha à importação da nota.
- `caixa-abrir`: seções novas para abrir pela própria Frente de Caixa e pelo celular. **Discordância parcial,
  com prova:** a revisão disse que a tela “Caixa fechado” agora tem o botão “Abrir caixa”. No computador, isso
  vale só para o estabelecimento que ainda não fez a primeira venda (`abreCaixaDaqui` em
  `pdv/desktop/index.jsx` depende de `guia.caixaPorAbrir`, que é `guia.mostra && !caixaAberto` em
  `usePrimeirosPassos.js`), e com os “Primeiros passos” abertos o botão fica no quadro, só quando chega a vez
  do caixa (`PrimeirosPassos.jsx`, `PassoDaVez.jsx`). Depois da primeira venda, o aviso do computador continua
  mandando para o “Abrir Caixa” do menu. Na tela estreita da Frente de Caixa e no aviso “Caixa fechado” do
  celular (`Guarda.jsx`, `MobilePage.jsx`), o botão aparece para quem pode abrir (`podeAbrirOCaixa`), e some
  sem internet. O artigo diz exatamente isso.

**Também conferido e acertado (o revisor listou `FaltamVendasModal`):** a janela “Faltam as vendas de hoje
nesta tela” (rodada 235) entra no lugar do fechamento, da retirada e do saldo do dia quando as vendas ainda
não vieram do banco (`DesktopLayout.jsx`, `pdv/desktop/index.jsx`, `CaixaProvider.jsx`). Entrou em
`caixa-fechar` e em `caixa-sem-internet`, com “Recarregar” e “Agora não”. `cardapio-combos` e
`cardapio-grupos-de-escolha` ganharam uma frase na dica sobre o combo e a opção que acabou
(`regras/acabou.js`, `dados/gruposEscolha.js`).

**Menores corrigidos:**
- `caixa-fechar`: o pedido do delivery ainda não entregue conta no menu e trava o “Fechar Caixa”
  (`useSidebar.js`, `pending.filter(o => o.status !== "closed")`), mas não aparece na aba “Comandas abertas”
  (`usePdv.js` usa `comandasDoSalao`). O artigo diz isso e manda para a tela “Delivery”; nada do delivery foi
  mexido.
- `estoque-dar-entrada` e `estoque-compras`: os dois pontos que mandam para a Gestão dizem que ela aparece para
  quem tem acesso às Configurações, por padrão só o administrador (`telaDoApp("admin", AdminPage,
  "configuracoes")`), e o que o gerente faz no lugar.
- O teste lê a árvore de sintaxe (`@babel/parser`, como `travessaoGuard.test.js` e o guarda da 226) e não o
  texto cru: comentário não conta mais, e os espaços de um texto JSX quebrado em linhas são juntados. Um corte
  por expressão regular não serviria, porque `"image/*"` em `deliveryFotos.js` abriria um comentário falso. A
  busca também deixa de fora `pages/apex/`, `src/test/` e `features/jarvas/regras/respostasProntas.js`, que
  descrevem o sistema em vez de desenhar a tela (a mesma lista do guarda da 226). Todos os nomes continuaram
  achados.

**Limite que fica registrado:** o teste prova que o nome existe, e não que a tela ainda funciona como o artigo
diz. Mudou o comportamento de uma tela, releia o artigo dela. A lista `ACOES_PRINCIPAIS` do teste guarda o
mínimo que cada artigo de tela mudada tem de citar; ela pega o artigo que perdeu a ação principal, mas não o
que continua citando um comportamento antigo com nomes que ainda existem.

### Critérios novos
11. O texto das telas deixa o comentário de fora e junta os espaços (`"image/*"` dentro de string não abre
    comentário). Prova: T "o texto das telas deixa o comentário de fora e junta os espaços".
12. Cada artigo de tela que mudou cita a ação principal dela: `caixa-abrir`, `caixa-fechar`,
    `caixa-sem-internet`, `vendas-receber`, `vendas-buscar-produto`, `cardapio-tirar-do-cardapio`,
    `cozinha-painel-de-producao`, `estoque-importar-nota-xml` e `estoque-ficha-tecnica`. Prova: T "cada artigo
    cita a ação principal da tela dele".
13. O critério 7 vale com a busca na árvore de sintaxe: 312 nomes diferentes, todos achados fora de comentário.
14. O guarda da 226 (`src/lib/manuaisRotulosGuard.test.js`, branch `rodada-226-ajuste1`, `d0d1c4bf`) aprova
    estes artigos. Prova: rodado numa worktree de rascunho com os arquivos da 226 e os cinco arquivos desta
    rodada, 10 arquivos e 85 testes verdes; a worktree foi apagada.

**Visto falhando antes:** com `textosDaFonte` ainda devolvendo o texto cru, o critério 11 reprovou em “Salvar
tudo” (espaços não juntados) e, com os espaços juntados, em “Botão do comentário” (comentário contado). O
critério 12 reprovou listando 21 ações ausentes, entre elas `caixa-abrir: Abrir caixa`, `vendas-receber:
Recebi o Pix de` e `cozinha-painel-de-producao: Acabou?`. Depois do ajuste, os 12 casos passam.

**Verificação do ajuste 1 (com a `main` `e9c8494a` junta por merge):** `npm run lint` sem erro; `npm test` com
631 arquivos e 9953 testes verdes; `npm run build` limpo. Sem migration, sem cenário de banco.

## 6. Edge cases
- **Botão renomeado no código**: T reprova e lista o nome que sumiu; quem renomeia corrige o manual junto.
- **Nome que só existe nas notas de atualização**: não vale (a pasta do site fica fora da busca).
- **Nome dentro de outra palavra** ("Retirar" em "Retirada", "Pago" em "Pagos"): não vale.
- **Nome que é `aria-label` ou `title`** ("Imprimir via de produção", na cozinha): vale, porque é o que o
  leitor de tela anuncia e o que aparece ao parar o mouse; é o único caso, e o artigo diz que é o ícone da
  impressora.
- **Mesmo texto em maiúsculas diferentes** ("Em Preparo" no computador, "Em preparo" no celular): os dois
  existem e cada um é citado onde aparece.
- **Arquivos da 228 na mesma pasta**: T importa só os cinco arquivos desta frente; os prefixos de área
  evitam id repetido entre as frentes. A conferência de id único entre as três frentes é do agregador da 226.
- **App ainda sem a página**: os arquivos são dados puros e ninguém os importa até a 226 entrar; o build não
  muda.

## 7. Ordem segura de publicação
Sem migration e sem dependência de banco. Os arquivos ficam inertes até o agregador da 226 importá-los:
mesclar a 227 antes da 226, ou junto com ela, é seguro. Mesclar a 226 antes só é seguro se o agregador dela
não importar arquivos que ainda não existem; o integrador confere ao juntar, rodando a suíte e o build com as
três rodadas.

## 8. Resíduos
1. **Validade sem campo na tela (pendência do dono).** O aviso de validade e o prazo em dias existem, mas
   nenhuma tela grava a data de validade do produto. Sem a data, o aviso nunca aparece. Precisa de decisão:
   pôr o campo no cadastro do produto (ou na entrada de estoque) ou tirar o aviso. Depois disso, o artigo de
   validade entra.
2. **Correção de saldo no computador só soma, nos produtos com unidade de compra.** A linha da tela de
   Estoque mostra o campo de saldo só para quem não tem unidade de compra; os outros só recebem entrada. O
   artigo manda acertar esses pela contagem do celular. Vale avaliar se o computador deve ter a contagem.
3. **A cozinha fora do menu do computador** depende do atalho que a 226 mostrar a partir de `tela.rota`. Se a
   226 não mostrar, o primeiro passo do artigo da cozinha precisa mudar.
4. **Cancelar venda de um caixa já fechado**: "Comandas fechadas" mostra só as vendas do caixa aberto. Este
   manual não ensina outro caminho, porque não há outro na Frente de Caixa.
5. **Não documentados nesta parte**: a aba "Reservas" da Frente de Caixa, o cadastro de mesas (Configurações,
   aba Mesas) e a impressão automática (Configurações, aba Impressão), que são da área de configurações da
   228; o prazo exato do Desfazer da importação pelo PDF (o artigo manda ler o prazo na tela).
6. **O guarda de aspas da 226** pode ter regra diferente da daqui. O integrador roda os dois com tudo junto.
   No ajuste 1 ele foi rodado contra a `rodada-226-ajuste1` (`d0d1c4bf`) e aprovou (critério 14).
7. **O teste não pega mudança de comportamento (ajuste 1).** Ele confere que o nome existe, fora de
   comentário, e que os artigos das telas que mudaram citam a ação principal (`ACOES_PRINCIPAIS`). Uma tela
   que muda o jeito de funcionar mantendo os mesmos nomes passa verde com o artigo antigo. Quem mexer numa tela
   citada aqui relê o artigo dela; a tabela da seção 9 diz qual artigo leu qual arquivo.
8. **Pix com QR Code e Acabou dependem do banco (ajuste 1).** Os artigos descrevem as telas da `main`, que
   pedem as migrations `20270301` (chave Pix) e `20270302` (Acabou). Sem elas aplicadas, a cozinha não deixa
   tocar no item e o QR Code não aparece, e os artigos ensinariam um botão que não está na tela. O integrador
   confere que as duas estão em produção antes de a página de manuais subir.
9. **Não documentados nesta parte (ajuste 1):** o cadastro da chave Pix em si (Configurações, Meios de
   Pagamento, quadro “Pix com QR Code”, com “Cadastrar chave Pix”, “Testar QR Code” e “Trocar chave”), que é
   da área de configurações da 228; o QR Code na venda rápida do celular; e o passo a passo dos “Primeiros
   passos” além do “Abrir caixa”.

## 9. Artigos e de onde saíram os nomes
Caminhos relativos a `src/`.

### caixa
| Artigo | Telas lidas |
| --- | --- |
| `caixa-abrir` | `components/desktop/Sidebar.jsx`, `app/hooks/useSidebar.js`, `components/desktop/sidebar/apoio.js`, `features/caixa/desktop/AberturaCaixaModal.jsx`, `pages/desktop/DesktopLayout.jsx`, `features/pdv/desktop/index.jsx`, `features/caixa/regras/caixaNoBanco.js`, `features/configuracoes/desktop/PrimeirosPassos.jsx`, `features/configuracoes/desktop/PassoDaVez.jsx`, `features/configuracoes/hooks/usePrimeirosPassos.js`, `features/configuracoes/hooks/useJanelaAbrirCaixa.js`, `features/configuracoes/regras/primeirosPassos.js`, `pages/MobilePage.jsx`, `pages/mobile/chrome/Guarda.jsx` |
| `caixa-fechar` | `components/desktop/Sidebar.jsx`, `features/caixa/desktop/FechamentoModal.jsx`, `features/caixa/desktop/ImprimirComprovanteCaixa.jsx`, `features/caixa/regras/conferenciaFechamento.js`, `features/caixa/regras/caixa.js`, `features/pdv/desktop/index.jsx`, `features/caixa/desktop/FaltamVendasModal.jsx`, `pages/desktop/DesktopLayout.jsx`, `app/hooks/useSidebar.js`, `features/pdv/hooks/usePdv.js`, `features/delivery/dados/deliveryPedidos.js` (só leitura) |
| `caixa-retirada-e-reforco` | `components/desktop/Sidebar.jsx`, `features/caixa/desktop/MovimentoCaixaModal.jsx`, `features/caixa/regras/caixaMovimentos.js`, `features/caixa/regras/movimentoNoBanco.js`, `features/configuracoes/desktop/GeralTab.jsx`, `features/configuracoes/desktop/apoio.jsx` |
| `caixa-saldo-do-dia` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/SaldoModal.jsx` |
| `caixa-sem-internet` | `components/shared/IndicadorRede.jsx`, `features/pdv/desktop/checkout/PainelPagamento.jsx`, `features/caixa/regras/caixaNoBanco.js`, `features/caixa/regras/movimentoNoBanco.js`, `features/caixa/regras/descontoNoBanco.js`, `features/comandas/regras/cancelamentoNaComanda.js`, `features/caixa/desktop/AvisoVendasGuardadas.jsx`, `features/caixa/desktop/VendaGuardada.jsx`, `context/ComandasProvider.jsx`, `lib/offline/filaApp.js`, `features/caixa/desktop/FaltamVendasModal.jsx`, `context/CaixaProvider.jsx` |

### vendas
| Artigo | Telas lidas |
| --- | --- |
| `vendas-abrir-comanda` | `features/pdv/desktop/index.jsx`, `features/pdv/desktop/ComandaGrid.jsx`, `features/pdv/desktop/pdv/ModalNovaComanda.jsx`, `features/pdv/desktop/pdv/ModalEscolherMesa.jsx`, `features/pdv/desktop/MesaMapView.jsx`, `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/ConfirmarVoltar.jsx`, `features/pdv/hooks/usePdv.js`, `features/configuracoes/desktop/apoio.jsx` |
| `vendas-buscar-produto` | `features/pdv/desktop/ProductGrid.jsx`, `features/cardapio/desktop/CategoriasMenu.jsx`, `features/pdv/regras/buscaProduto.js`, `features/pdv/hooks/useAtalhosDeTecla.js`, `features/pdv/desktop/SeletorEscolhas.jsx`, `features/pdv/hooks/useSelecaoDeEscolhas.js`, `features/cardapio/regras/acabou.js`, `features/cardapio/regras/categoriasProduto.js` |
| `vendas-cliente-na-comanda` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/ClienteComandaModal.jsx`, `features/pdv/desktop/ClienteFiadoSelector.jsx`, `features/pdv/hooks/useCheckout.js` |
| `vendas-transferir` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/ModalTransferirItens.jsx`, `features/pdv/acoesTransferencia.js`, `features/pdv/desktop/pdv/ModalEscolherMesa.jsx` |
| `vendas-reimprimir` | `features/pdv/desktop/BotaoReimprimirVia.jsx`, `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/ImpressaoAcoes.jsx`, `features/pdv/desktop/checkout/VendaConcluida.jsx`, `features/admin/desktop/apoio.jsx` |
| `vendas-receber` | `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/CheckoutView.jsx`, `features/pdv/desktop/checkout/PainelPagamento.jsx`, `features/pdv/desktop/checkout/ResumoPedido.jsx`, `features/pdv/desktop/checkout/VendaConcluida.jsx`, `features/pdv/hooks/useCheckout.js`, `constants/metodosPagamento.js`, `features/configuracoes/desktop/GeralTab.jsx`, `features/configuracoes/desktop/apoio.jsx`, `features/pdv/pix/QrPix.jsx`, `features/pdv/pix/CadastroChavePix.jsx`, `features/pdv/hooks/useCobrancaPix.js`, `features/caixa/hooks/useChavePix.js`, `features/caixa/regras/chavePix.js`, `features/pdv/regras/pixNaMaquininha.js` |
| `vendas-desconto-acrescimo` | `features/pdv/desktop/CheckoutView.jsx`, `features/pdv/desktop/checkout/PopupAjuste.jsx`, `features/pdv/desktop/checkout/ResumoPedido.jsx`, `features/caixa/regras/descontoNoBanco.js`, `features/caixa/regras/vendas.js` |
| `vendas-cancelar-item` | `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/checkout/ResumoPedido.jsx`, `features/pdv/desktop/checkout/PopupRemocao.jsx` |
| `vendas-cancelar-comanda` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/ModalCancelarComanda.jsx`, `features/pdv/desktop/pdv/ConfirmarCancelarPedido.jsx`, `features/pdv/desktop/ComandaGrid.jsx` |
| `vendas-cancelar-venda-paga` | `components/desktop/Sidebar.jsx`, `components/desktop/sidebar/ModalComandasFechadas.jsx`, `components/desktop/sidebar/ConfirmarCancelamentoVenda.jsx`, `app/hooks/useSidebar.js` |
| `vendas-cpf-na-nota` | `features/pdv/desktop/ModalCpfNota.jsx`, `features/pdv/hooks/useCheckout.js` |
| `vendas-balcao` | `features/configuracoes/desktop/GeralTab.jsx`, `features/pdv/hooks/usePdv.js`, `features/pdv/desktop/CartPanel.jsx` |

### cardapio
| Artigo | Telas lidas |
| --- | --- |
| `cardapio-cadastrar-produto` | `features/cardapio/desktop/ProdutosView.jsx`, `features/cardapio/desktop/produtos/ModalCadastroProduto.jsx`, `features/cardapio/desktop/produtos/SeletorCategoria.jsx`, `features/cardapio/desktop/produtos/TipoDaCategoriaNoProduto.jsx`, `features/cardapio/desktop/produtos/EscolhaTipoRadar.jsx`, `features/cardapio/desktop/produtos/CategoriasComBusca.jsx`, `features/cardapio/hooks/useProdutos.js`, `app/hooks/useSidebar.js`, `features/configuracoes/desktop/apoio.jsx` |
| `cardapio-categorias` | `features/cardapio/desktop/ProdutosView.jsx`, `features/cardapio/desktop/produtos/ModalCategorias.jsx`, `features/cardapio/desktop/produtos/ConfirmarExclusaoCategoria.jsx`, `features/cardapio/regras/produto.js` |
| `cardapio-tirar-do-cardapio` | `features/cardapio/desktop/ProdutosView.jsx`, `features/cardapio/desktop/produtos/ConfirmarExclusaoProduto.jsx`, `features/cardapio/desktop/produtos/AvisoAcabou.jsx`, `features/cardapio/regras/acabou.js`, `features/cardapio/hooks/useProdutos.js` |
| `cardapio-insumo-e-producao` | `features/cardapio/desktop/ProdutosView.jsx`, `features/cardapio/desktop/produtos/ModalCadastroProduto.jsx` |
| `cardapio-subprodutos` | `features/cardapio/desktop/SubprodutosView.jsx`, `features/cardapio/regras/saldoDoSubproduto.js`, `features/estoque/regras/liberacaoEstoque.js` |
| `cardapio-combos` | `features/cardapio/desktop/CombosView.jsx`, `features/cardapio/desktop/combos/ModalCombo.jsx`, `features/cardapio/regras/acabou.js` (a dica do produto que acabou) |
| `cardapio-grupos-de-escolha` | `features/cardapio/desktop/EditorGruposEscolha.jsx`, `features/cardapio/dados/gruposEscolha.js`, `features/cardapio/desktop/produtos/ModalCadastroProduto.jsx`, `features/pdv/desktop/SeletorEscolhas.jsx` |
| `cardapio-importar-pdf` | `components/shared/JarvasPanel.jsx`, `features/jarvas/desktop/ImportarCardapio.jsx`, `features/jarvas/desktop/ImportarCardapioComparacao.jsx`, `features/jarvas/desktop/ImportarCardapioResumo.jsx`, `features/jarvas/hooks/useImportarCardapio.js`, `features/jarvas/regras/acessoAoCardapio.js` |

### estoque
| Artigo | Telas lidas |
| --- | --- |
| `estoque-dar-entrada` | `features/estoque/desktop/EstoqueView.jsx`, `features/estoque/desktop/PopupAutorizacaoEstoque.jsx`, `features/estoque/hooks/useEstoque.js`, `features/estoque/regras/liberacaoEstoque.js`, `features/admin/desktop/apoio.jsx` |
| `estoque-contar-e-corrigir` | `features/estoque/desktop/EstoqueView.jsx`, `features/estoque/hooks/useEstoque.js`, `pages/mobile/modulos/estoque/EstoqueModulo.jsx`, `pages/mobile/modulos/estoque/LiberacaoDaContagem.jsx`, `pages/mobile/chrome/BottomNav.jsx`, `pages/mobile/pagina/apoio.jsx` |
| `estoque-minimo-e-aviso` | `features/estoque/desktop/EstoqueView.jsx`, `features/estoque/desktop/apoio.js`, `features/estoque/regras/estoqueSituacao.js`, `features/pdv/desktop/index.jsx` |
| `estoque-importar-nota-xml` | `features/admin/desktop/apoio.jsx`, `features/estoque/desktop/NotasFiscaisTab.jsx`, `features/estoque/desktop/notasFiscais/NotaLista.jsx`, `features/estoque/desktop/notasFiscais/NotaAssistenteXml.jsx`, `features/estoque/desktop/notasFiscais/VinculaRow.jsx`, `features/estoque/desktop/notasFiscais/NotaManual.jsx`, `features/estoque/hooks/useNotasFiscais.js`, `features/estoque/desktop/notasFiscais/PrecosDaNota.jsx` |
| `estoque-ficha-tecnica` | `features/admin/desktop/FichasTecnicasTab.jsx`, `features/admin/desktop/ModalBase.jsx`, `features/admin/desktop/AddBtn.jsx`, `features/relatorios/desktop/DesempenhoReport.jsx`, `features/admin/hooks/useCustoDaUltimaCompra.js`, `features/estoque/dados/compras.js` |
| `estoque-fornecedores` | `features/admin/desktop/FornecedoresTab.jsx`, `features/admin/desktop/DeleteConfirm.jsx`, `features/estoque/desktop/notasFiscais/NotaAssistenteXml.jsx` |
| `estoque-compras` | `features/admin/desktop/ComprasTab.jsx`, `features/admin/desktop/apoio.jsx`, `features/admin/dados/administrativo.js` |

### cozinha
| Artigo | Telas lidas |
| --- | --- |
| `cozinha-painel-de-producao` | `features/cozinha/desktop/CozinhaView.jsx`, `features/cozinha/dados/cozinha.js`, `features/cozinha/hooks/usePedidosCozinha.js`, `app/hooks/useSidebar.js`, `pages/mobile/pagina/apoio.jsx`, `pages/mobile/modulos/cozinha/CozinhaModulo.jsx`, `constants/roles.js`, `features/cozinha/componentes/AvisosDaCozinha.jsx`, `features/cozinha/componentes/JanelaAcabou.jsx`, `features/cozinha/componentes/FaixaAcabou.jsx`, `features/cozinha/componentes/RotuloAcabou.jsx`, `features/cozinha/hooks/useAvisosDaCozinha.js` |
