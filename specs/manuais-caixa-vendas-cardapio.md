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

## 9. Artigos e de onde saíram os nomes
Caminhos relativos a `src/`.

### caixa
| Artigo | Telas lidas |
| --- | --- |
| `caixa-abrir` | `components/desktop/Sidebar.jsx`, `app/hooks/useSidebar.js`, `components/desktop/sidebar/apoio.js`, `features/caixa/desktop/AberturaCaixaModal.jsx`, `pages/desktop/DesktopLayout.jsx`, `features/pdv/desktop/index.jsx`, `features/caixa/regras/caixaNoBanco.js` |
| `caixa-fechar` | `components/desktop/Sidebar.jsx`, `features/caixa/desktop/FechamentoModal.jsx`, `features/caixa/desktop/ImprimirComprovanteCaixa.jsx`, `features/caixa/regras/conferenciaFechamento.js`, `features/caixa/regras/caixa.js`, `features/pdv/desktop/index.jsx` |
| `caixa-retirada-e-reforco` | `components/desktop/Sidebar.jsx`, `features/caixa/desktop/MovimentoCaixaModal.jsx`, `features/caixa/regras/caixaMovimentos.js`, `features/caixa/regras/movimentoNoBanco.js`, `features/configuracoes/desktop/GeralTab.jsx`, `features/configuracoes/desktop/apoio.jsx` |
| `caixa-saldo-do-dia` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/SaldoModal.jsx` |
| `caixa-sem-internet` | `components/shared/IndicadorRede.jsx`, `features/pdv/desktop/checkout/PainelPagamento.jsx`, `features/caixa/regras/caixaNoBanco.js`, `features/caixa/regras/movimentoNoBanco.js`, `features/caixa/regras/descontoNoBanco.js`, `features/comandas/regras/cancelamentoNaComanda.js`, `features/caixa/desktop/AvisoVendasGuardadas.jsx`, `features/caixa/desktop/VendaGuardada.jsx`, `context/ComandasProvider.jsx`, `lib/offline/filaApp.js` |

### vendas
| Artigo | Telas lidas |
| --- | --- |
| `vendas-abrir-comanda` | `features/pdv/desktop/index.jsx`, `features/pdv/desktop/ComandaGrid.jsx`, `features/pdv/desktop/pdv/ModalNovaComanda.jsx`, `features/pdv/desktop/pdv/ModalEscolherMesa.jsx`, `features/pdv/desktop/MesaMapView.jsx`, `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/ConfirmarVoltar.jsx`, `features/pdv/hooks/usePdv.js`, `features/configuracoes/desktop/apoio.jsx` |
| `vendas-buscar-produto` | `features/pdv/desktop/ProductGrid.jsx`, `features/cardapio/desktop/CategoriasMenu.jsx`, `features/pdv/regras/buscaProduto.js`, `features/pdv/hooks/useAtalhosDeTecla.js`, `features/pdv/desktop/SeletorEscolhas.jsx` |
| `vendas-cliente-na-comanda` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/ClienteComandaModal.jsx`, `features/pdv/desktop/ClienteFiadoSelector.jsx`, `features/pdv/hooks/useCheckout.js` |
| `vendas-transferir` | `features/pdv/desktop/pdv/CabecalhoPdv.jsx`, `features/pdv/desktop/pdv/ModalTransferirItens.jsx`, `features/pdv/acoesTransferencia.js`, `features/pdv/desktop/pdv/ModalEscolherMesa.jsx` |
| `vendas-reimprimir` | `features/pdv/desktop/BotaoReimprimirVia.jsx`, `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/ImpressaoAcoes.jsx`, `features/pdv/desktop/checkout/VendaConcluida.jsx`, `features/admin/desktop/apoio.jsx` |
| `vendas-receber` | `features/pdv/desktop/CartPanel.jsx`, `features/pdv/desktop/CheckoutView.jsx`, `features/pdv/desktop/checkout/PainelPagamento.jsx`, `features/pdv/desktop/checkout/ResumoPedido.jsx`, `features/pdv/desktop/checkout/VendaConcluida.jsx`, `features/pdv/hooks/useCheckout.js`, `constants/metodosPagamento.js`, `features/configuracoes/desktop/GeralTab.jsx`, `features/configuracoes/desktop/apoio.jsx` |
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
| `cardapio-tirar-do-cardapio` | `features/cardapio/desktop/ProdutosView.jsx`, `features/cardapio/desktop/produtos/ConfirmarExclusaoProduto.jsx` |
| `cardapio-insumo-e-producao` | `features/cardapio/desktop/ProdutosView.jsx`, `features/cardapio/desktop/produtos/ModalCadastroProduto.jsx` |
| `cardapio-subprodutos` | `features/cardapio/desktop/SubprodutosView.jsx`, `features/cardapio/regras/saldoDoSubproduto.js`, `features/estoque/regras/liberacaoEstoque.js` |
| `cardapio-combos` | `features/cardapio/desktop/CombosView.jsx`, `features/cardapio/desktop/combos/ModalCombo.jsx` |
| `cardapio-grupos-de-escolha` | `features/cardapio/desktop/EditorGruposEscolha.jsx`, `features/cardapio/dados/gruposEscolha.js`, `features/cardapio/desktop/produtos/ModalCadastroProduto.jsx`, `features/pdv/desktop/SeletorEscolhas.jsx` |
| `cardapio-importar-pdf` | `components/shared/JarvasPanel.jsx`, `features/jarvas/desktop/ImportarCardapio.jsx`, `features/jarvas/desktop/ImportarCardapioComparacao.jsx`, `features/jarvas/desktop/ImportarCardapioResumo.jsx`, `features/jarvas/hooks/useImportarCardapio.js`, `features/jarvas/regras/acessoAoCardapio.js` |

### estoque
| Artigo | Telas lidas |
| --- | --- |
| `estoque-dar-entrada` | `features/estoque/desktop/EstoqueView.jsx`, `features/estoque/desktop/PopupAutorizacaoEstoque.jsx`, `features/estoque/hooks/useEstoque.js`, `features/estoque/regras/liberacaoEstoque.js`, `features/admin/desktop/apoio.jsx` |
| `estoque-contar-e-corrigir` | `features/estoque/desktop/EstoqueView.jsx`, `features/estoque/hooks/useEstoque.js`, `pages/mobile/modulos/estoque/EstoqueModulo.jsx`, `pages/mobile/modulos/estoque/LiberacaoDaContagem.jsx`, `pages/mobile/chrome/BottomNav.jsx`, `pages/mobile/pagina/apoio.jsx` |
| `estoque-minimo-e-aviso` | `features/estoque/desktop/EstoqueView.jsx`, `features/estoque/desktop/apoio.js`, `features/estoque/regras/estoqueSituacao.js`, `features/pdv/desktop/index.jsx` |
| `estoque-importar-nota-xml` | `features/admin/desktop/apoio.jsx`, `features/estoque/desktop/NotasFiscaisTab.jsx`, `features/estoque/desktop/notasFiscais/NotaLista.jsx`, `features/estoque/desktop/notasFiscais/NotaAssistenteXml.jsx`, `features/estoque/desktop/notasFiscais/VinculaRow.jsx`, `features/estoque/desktop/notasFiscais/NotaManual.jsx`, `features/estoque/hooks/useNotasFiscais.js` |
| `estoque-ficha-tecnica` | `features/admin/desktop/FichasTecnicasTab.jsx`, `features/admin/desktop/ModalBase.jsx`, `features/admin/desktop/AddBtn.jsx`, `features/relatorios/desktop/DesempenhoReport.jsx` |
| `estoque-fornecedores` | `features/admin/desktop/FornecedoresTab.jsx`, `features/admin/desktop/DeleteConfirm.jsx`, `features/estoque/desktop/notasFiscais/NotaAssistenteXml.jsx` |
| `estoque-compras` | `features/admin/desktop/ComprasTab.jsx`, `features/admin/desktop/apoio.jsx`, `features/admin/dados/administrativo.js` |

### cozinha
| Artigo | Telas lidas |
| --- | --- |
| `cozinha-painel-de-producao` | `features/cozinha/desktop/CozinhaView.jsx`, `features/cozinha/dados/cozinha.js`, `features/cozinha/hooks/usePedidosCozinha.js`, `app/hooks/useSidebar.js`, `pages/mobile/pagina/apoio.jsx`, `pages/mobile/modulos/cozinha/CozinhaModulo.jsx`, `constants/roles.js` |
