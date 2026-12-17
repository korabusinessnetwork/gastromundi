# TD031, o Wi-Fi do caixa pergunta a escolha do produto

## 1. Escopo
Na página de lançar pelo Wi-Fi do caixa (`ponte/palm.html`, servida pelo programa local em `GET /palm`), o
produto que tem grupos de escolha (sabor, ponto, tamanho, adicionais) deixa de entrar no pedido com um toque
e pelo preço base. O toque abre a tela de escolhas, com uma pergunta por grupo e cada opção numa linha
inteira de tocar, e o botão de baixo só libera com as escolhas obrigatórias feitas. O item entra com o preço
base mais as escolhas, pela mesma regra do PDV do computador e do celular do garçom, e com as escolhas
guardadas nele. O cartão do produto com escolha diz "a partir de", o carrinho separa o mesmo produto com
escolhas diferentes e escreve a escolha de cada linha. Produto sem grupo continua entrando com um toque.

Para isso, o caixa passa a mandar os grupos de escolha no mesmo catálogo que já mandava para a Ponte, e a
Ponte confere as escolhas e refaz o preço pelo cardápio do caixa, como já fazia com o preço do produto
(P-03). Se o catálogo que está na Ponte não tem os grupos (mandado por uma versão antiga do sistema), nenhum
produto entra pela página: ela diz que é para lançar pelo app até o caixa mandar o catálogo novo.

## 2. Fora de escopo
- Combo pelo Wi-Fi do caixa. A página nunca lançou combo e continua sem lançar (a mesma limitação do celular,
  `memory/bugs.md`); os combos não vão no catálogo.
- O PDV rápido do hub Mais no celular (`src/features/pdv/hooks/usePdvCelular.js`), a outra metade do TD031.
  É a outra frente desta rodada.
- Subir a versão do Kora Printer. Publicar versão nova do programa é decisão do dono; o passo a passo está na
  seção 3.
- A página mostra produto pausado (`active: false`) como qualquer outro, e a Ponte recusa o pedido com "não
  está no cardápio" na hora de enviar. Era assim antes desta rodada e continua; fica como pendência.
- Usar a cópia dos grupos guardada no aparelho (rodada 195, `copiaDosGruposDeEscolha.js`) no caixa. A Ponte
  já guarda o último catálogo completo no disco; ver as decisões.

## 3. Origem e decisões que este item honra
- Rodada 200. TD031 (`docs/09_BACKLOG/tech-debt.md`), achado na revisão da rodada 195: o mesmo defeito do C8
  no PDV rápido do celular e nesta página. A rodada 195 (`specs/celular-seletor-de-escolhas.md`) corrigiu só a
  aba Pedido do garçom. Pedido do dono no loop: "Faça o próximo".
- **Confirmado no código antes da correção.** Em `palm.html`, `adicionar(p)` punha
  `{ id, name, price: Number(p.price) || 0, qty: 1, ... }` no carrinho, sem olhar grupo nenhum. E mesmo que a
  página mandasse a escolha, a Ponte não a deixaria passar: `validarPedido` (`ponte/lib/pedidos.js`) monta o
  item só com os campos que conhece e troca o preço pelo do cardápio (P-03), então o item chegava ao caixa sem
  a escolha e pelo preço base. O teste novo da página mostrou o defeito: o Hambúrguer com adicionais foi
  direto para "Ver pedido (1) · R$ 25,00".
- **De onde vem o catálogo que a Ponte serve.** Do app do caixa: `PonteLocalBridge` monta `usePonteLocal`
  (`src/hooks/usePonteLocal.js`) só no computador, com alguém logado e a chave "Pedidos sem Internet" ligada.
  A cada 60 segundos, ou na hora em que muda a lista de comandas abertas, ele manda `POST /snapshot` com
  `{ products, comandas }`: `products` é o catálogo do contexto (`useCatalogo`, todas as colunas de
  `products`), `comandas` o resumo de `resumirComandasAbertas` (`src/features/ponte/regras/ponteComandas.js`).
  `src/features/ponte/dados/ponte.js` é só o transporte (`enviarSnapshotPonte`). A Ponte grava o corpo inteiro
  em `snapshot.json` com o carimbo `atualizadoEm` e entrega tal e qual em `GET /catalogo` (com a chave do
  celular).
- **Ele não incluía os grupos de escolha.** Nenhuma coluna de `products` diz se o produto tem escolha; os
  grupos ficam em `grupos_escolha` e `grupo_escolha_itens` e só eram carregados pelo PDV (`useOpcoesDeVenda`)
  e pelo celular (`useOpcoesDoCelular`). Sem os grupos no catálogo, a página não tinha como saber quais
  produtos pedem escolha.
- **Como o programa local chega ao computador do estabelecimento.** O código de `ponte/` não sai com o site.
  Ele vai dentro do programa instalado no computador do caixa: o Kora Printer (`printer/`, Electron), cujo
  instalador o GitHub Actions gera a cada versão nova de `printer/package.json` e publica nas Releases (leva
  `servidor.js`, `palm.html`, `painel.html` e `lib/*.js`), e, para quem ainda usa, o `KoraPonte.exe` avulso
  (`ponte/package.json`, `palm.html` e `painel.html` dentro do executável), publicado à mão como
  `KoraPonte.zip` no bucket `branding`. A página é lida do disco do programa a cada `GET /palm`; o app Kora
  Garçom do Android só abre esse endereço. Consequência: a parte do caixa (`src/`) vale com o deploy normal
  do site; a página e a conferência na Ponte só valem depois que o estabelecimento atualizar o programa.
- **O que o dono precisa fazer para valer** (nada de banco, sem migration):
  1. Subir a versão em `printer/package.json` (hoje 1.7.0, por exemplo para 1.8.0; o `printer/package-lock.json`
     acompanha) e mesclar na main. O Actions gera o instalador, confere e cria a Release
     `kora-printer-v1.8.0`; os botões "Baixar o Kora Printer" do sistema já apontam para a última.
  2. Com a Release criada, pôr a versão nova e o link dela em `public/kora-printer/versao.json`, para os Kora
     Printer já instalados mostrarem "Versão nova disponível". Esse arquivo ainda está em 1.2.0.
  3. Em cada estabelecimento, atualizar o Kora Printer do computador do caixa (o botão Baixar da própria janela
     dele, ou o do sistema).
  4. Quem ainda usa o `KoraPonte.exe` avulso: gerar de novo (`cd ponte`, `npm install`, `npm run build:exe`),
     compactar como `KoraPonte.zip` e subir no bucket `branding` por cima do antigo (passo a passo em
     `ponte/README.md`), ou passar o estabelecimento para o Kora Printer.
  Enquanto o programa não é atualizado, nada quebra: o programa antigo guarda o catálogo novo inteiro (os
  grupos inclusive) e continua lançando como antes, sem perguntar. Depois de atualizado, o catálogo que já
  está no disco tem os grupos, se o caixa abriu o sistema com internet depois do deploy.
- CLAUDE.md: sem travessão nem emoji no texto de tela (o guarda dos programas locais olha `palm.html`), todo
  texto que vem do caixa passa por `escapar()` antes de virar HTML (`palmXssGuard`), dinheiro conferido no
  servidor, tela que não fala com o Supabase direto.
- Decisões tomadas aqui:
  - **Os grupos vão no mesmo envio do catálogo**, no campo `gruposPorProduto` do `POST /snapshot` (o mapa
    `porProduto` de `carregarTodosGrupos`, a mesma carga do PDV). Ficam no mesmo `snapshot.json`, com o mesmo
    carimbo `atualizadoEm`: a Ponte nunca junta produtos de um envio com grupos de outro. Nenhuma rota nova.
  - **A carga dos grupos não é esperada pelo ciclo da Ponte.** Ela é pedida no máximo uma vez por minuto, com
    a Ponte respondendo, e o resultado fica guardado para o próximo envio. Sem a internet do provedor a
    consulta pode demorar, e é justamente nessa hora que os pedidos do Wi-Fi precisam andar.
  - **Sem nenhuma carga boa dos grupos, o catálogo não vai.** Mandar sem os grupos trocaria o último catálogo
    completo que a Ponte tem no disco por um que trava o cardápio inteiro no celular. Efeito colateral aceito:
    com o sistema do caixa aberto já sem internet, a lista de comandas abertas da página não se atualiza até a
    primeira carga boa; o garçom digita o número da comanda e o caixa encaixa pelo nome, como antes.
  - **Carga que falha depois de uma boa:** o catálogo segue com a última boa desta abertura do sistema.
  - **A Ponte confere a escolha pelo cardápio do caixa.** Do celular só valem o grupo, a opção e a
    quantidade; nome, preço e regra vêm dos grupos e do cardápio do caixa. Recusa, com recado de balcão: opção
    que o grupo não oferece (desligada, ou o cardápio mudou: "Atualize a lista e tente de novo"), escolhas a
    mais do que o grupo aceita, escolha obrigatória que falta ("Falta escolher ..."), quantidade que não é
    inteiro positivo, mais de 100 escolhas num item e escolha mandada para produto sem grupo.
  - **O item sai na forma do PDV:** `combo.escolhas` com `{ produtoId, nome, qtd, preco, grupoId, regra }` e o
    preço base mais `precoDasEscolhas`. O caixa grava o item como veio (`pedidoPonteParaComanda`, e o encaixe
    na comanda aberta só acrescenta), então a via de produção imprime a escolha (`escolhasDoItem`) e a
    finalização baixa o estoque das escolhas.
  - **A conta está escrita duas vezes fora do app, com teste que compara.** A Ponte não importa nada do app
    (`ponte/README.md`) e a página é HTML puro, sem módulo. `ponte/lib/escolhas.js` e a página repetem
    `regraValida`, `precoDaOpcao`, `resolverOpcoes`, `precoDoGrupo`, `precoDasEscolhas` e a seleção de
    `useSelecaoDeEscolhas`, com comentário apontando os originais. `escolhas.test.js` compara as funções com
    as do sistema, e `palm.test.js` abre a página num navegador de teste e compara o que ela mostra e manda com
    `montarItemProdutoEscolhas` do sistema e com o que `validarPedido` aceita. Servir um módulo da Ponte para a
    página foi a alternativa, e mexeria no empacotamento dos dois programas.
  - **Catálogo antigo trava o cardápio inteiro da página.** Sem os grupos não há como saber quais produtos
    pedem escolha (a mesma decisão da rodada 195), então nenhum entra: a página mostra "Cardápio sem as
    escolhas dos produtos", manda lançar pelo app (que tem a própria fila sem internet e a cópia dos grupos da
    rodada 195) e oferece "Tentar de novo". A Ponte recusa o pedido nesse caso com o mesmo recado. Na prática
    a janela é curta: o caixa manda o catálogo novo em segundos depois de achar a Ponte.
  - **O carrinho da página usa a identidade do sistema** (`mesmoItemDeVenda`: produto mais as escolhas), o
    número do cartão soma as linhas do produto e a linha mostra a escolha como o celular escreve
    (`fmtEscolhas`: "2× Cheddar, Bacon").
  - **A tela de escolhas segue o padrão da própria página:** ocupa a tela como o carrinho, e o botão laranja
    fixo embaixo continua sendo a próxima ação ("Adicionar ao pedido · R$ 8,00", ou travado em "Faça as
    escolhas obrigatórias"). "← Voltar aos produtos" fecha sem adicionar. Opções e o botão de tirar têm 56 px
    de altura, a escolhida fica marcada, a instrução do grupo fica laranja enquanto falta escolher, e o grupo
    que não soma diz a regra ("Cobrar a mais cara, vale a opção mais cara").

## 4. Arquivos afetados
- `src/hooks/usePonteLocal.js` (carga dos grupos sem segurar o ciclo, grupos no catálogo, catálogo só com
  grupos) e `src/hooks/usePonteLocal.test.js`
- `ponte/lib/escolhas.js` e `ponte/lib/escolhas.test.js` (novos: a conta e a conferência das escolhas)
- `ponte/lib/pedidos.js` e `ponte/lib/pedidos.test.js` (`validarPedido` com `grupos`)
- `ponte/servidor.js` (`POST /pedido` passa os grupos do catálogo)
- `ponte/palm.html` (tela de escolhas, "a partir de", carrinho por produto e escolha, catálogo antigo)
- `ponte/lib/palm.test.js` (novo: a página aberta num navegador de teste)
- `ponte/README.md` e `docs/03_REGRAS_DE_NEGOCIO/PONTE.md` (a regra repetida e o comportamento novo)

## 5. Critérios de aceite
1. O caixa manda os grupos de escolha no mesmo envio dos produtos e das comandas. Prova: "os grupos vão no
   mesmo envio dos produtos e das comandas".
2. Sem nenhuma carga boa dos grupos o catálogo não vai, e depois de uma boa segue com a última boa. Prova: "sem
   os grupos, o catálogo não vai pela metade: a Ponte fica com o último completo" e "se a carga dos grupos
   falha depois de uma boa, o catálogo segue com a última boa".
3. A carga dos grupos não segura os pedidos do Wi-Fi. Prova: "a carga dos grupos não segura os pedidos que
   chegam do celular".
4. Tocar no produto com grupo abre as escolhas e não põe nada no pedido; voltar não põe nada. Prova: "tocar no
   produto com grupo abre as escolhas e não põe nada no pedido".
5. A escolha obrigatória trava o adicionar até ser feita, e a escolha única troca de opção. Prova: "a escolha
   obrigatória trava o adicionar até ser feita" e "escolha única troca de opção em vez de somar".
6. O preço da página é o do sistema, inclusive na mais cara e na média que não fecha em centavos, e a Ponte
   aceita o mesmo preço e as mesmas escolhas. Prova: "o preço sai da mesma conta do sistema, e a Ponte aceita o
   mesmo preço e as mesmas escolhas", "a média que não fecha em centavos mostra e manda o mesmo valor do
   sistema", e os testes de `escolhas.test.js` "as opções de cada grupo saem iguais às do sistema", "o preço das
   escolhas sai igual ao do sistema em soma, mais cara e média", "as escolhas conferidas montam o item com o
   mesmo preço e a mesma forma do computador" e "a média que não fecha em centavos dá o mesmo número nos dois
   lados".
7. No grupo de mais de uma unidade, o teto trava o que ainda não entrou e o botão de tirar libera. Prova: "no
   grupo de mais de uma unidade, o menos tira e o teto trava o que ainda não entrou".
8. Escolhas diferentes do mesmo produto viram linhas separadas com a escolha escrita, iguais empilham, e o
   cartão diz "a partir de". Prova: "escolhas diferentes viram linhas separadas com a escolha escrita, e iguais
   empilham" e "o cartão do produto com escolha diz a partir de".
9. Grupo opcional deixa adicionar sem escolher, pelo preço base; produto sem grupo continua com um toque. Prova:
   "grupo opcional deixa adicionar sem escolher, pelo preço base" e "produto sem grupo continua entrando com um
   toque".
10. A Ponte confere a escolha pelo cardápio do caixa: preço e nome do cardápio, obrigatória que falta, opção
    que o grupo não oferece, escolha a mais e escolha para produto sem grupo são recusadas, e o item leva
    `combo.escolhas`. Prova: os testes de "validarPedido com as escolhas do produto" e de "conferirEscolhas, o
    que o celular manda é conferido pelo cardápio do caixa".
11. Com o catálogo antigo, sem os grupos, nenhum produto entra pela página, a tela manda lançar pelo app, e a
    Ponte recusa o pedido com o mesmo recado. Prova: "nenhum produto entra sem perguntar, e a tela manda lançar
    pelo app" e "cardápio antigo, sem os grupos de escolha, não aceita pedido e manda lançar pelo app".
12. Texto que vem do caixa nas escolhas é escapado antes de virar tela. Prova: "o nome da opção que vem do caixa
    é escapado antes de virar tela", mais `palmXssGuard` e `textoProgramasLocaisGuard`, que continuam passando.

## 6. Edge cases
- Programa antigo com o site novo: o programa guarda os grupos no `snapshot.json` (grava o corpo inteiro) e
  continua lançando sem perguntar até ser atualizado. Nada quebra.
- Programa novo com um catálogo antigo no disco (o caixa ainda não abriu o sistema com internet depois do
  deploy, ou uma aba antiga do sistema seguiu aberta): a página trava e manda lançar pelo app; o primeiro
  envio do sistema novo libera.
- O dono muda um grupo enquanto o garçom está com a página aberta: a Ponte confere pelo catálogo que tem;
  opção que sumiu ou grupo que mudou dá "As escolhas de ... mudaram no caixa. Atualize a lista e tente de
  novo." O pedido não entra pela metade.
- Opção desligada ("acabou hoje") ou cujo produto sumiu do cardápio não aparece e não é aceita (a mesma
  `resolverOpcoes`); grupo sem opção nenhuma mostra "Nenhuma opção disponível.".
- Grupo de categoria inteira com regra de sabor: a opção vale o preço do produto (`precoDaOpcao`), igual ao
  sistema; produto pausado da categoria fica de fora.
- Grupo sem id (dado antigo): a página e a Ponte usam o mesmo apelido do seletor do sistema ("g" e a posição).
- Média que não fecha em centavos: a página mostra arredondado, a Ponte grava arredondado em centavos, e o
  sistema chega ao mesmo número antes de arredondar.
- Reenvio do mesmo pedido (Wi-Fi instável): continua deduplicado pelo id; o corpo leva as escolhas e a Ponte
  confere de novo.

## 7. Aprovado sem ressalvas
Os 12 critérios em sim, lint sem erro, suíte verde e build limpo.

## Resultado do build (2026-12-17)
12 de 12 critérios em sim. 36 testes novos: 13 de `escolhas.test.js`, 7 de `validarPedido`, 12 da página e 4
do caixa. Vistos falhando antes da correção, pelo motivo certo: a página punha o produto com escolha direto
no pedido pelo preço base ("Ver pedido (1) · R$ 25,00"), não abria escolha nenhuma nem dizia "a partir de", e
com o catálogo antigo listava os 10 produtos; a Ponte aceitava o item sem a escolha e pelo preço base, e
aceitava pedido com catálogo sem grupos; o caixa mandava o catálogo sem os grupos e nem os carregava; o
módulo `escolhas.js` não existia. Três testes são guarda e passam dos dois lados de propósito (produto sem
grupo na página e na Ponte, e a carga dos grupos não segurar os pedidos). `npm run lint` sem erro; `npm test`
465 arquivos e 6407 testes, verde; `npm run build` limpo. Sem migration. A página e a conferência na Ponte só
valem com o programa local atualizado (seção 3).
