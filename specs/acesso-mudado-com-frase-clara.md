# Rodada 300: o acesso que muda com a tela aberta, com frase clara, e três acertos de Configurações e do Console

## 1. Escopo
Seis achados confirmados no reteste do QA de 24/12/2026 (frentes `usuarios` novo-1 a novo-3, `relatorios` novo-3,
`vitrine` novo-1 e `combos` novo-1, com scripts e prints em `qa/*-reteste2/` e `*-reteste2-confirmar/`). Base: o
commit 753833a3 da branch `integracao-qa-2412`. Nenhum muda o banco: esta rodada não tem migration, não mexe em
função de servidor e não tem cenário de banco.

- **Item 1 (importante), o Cadastro de Produtos relê o cadastro de quem foi rebaixado.** O gerente rebaixado ou
  desligado em outra janela seguia com a tela de gerente depois da recusa do banco, até a renovação do token (até uma
  hora) ou um F5. A releitura do próprio cadastro (`conferirMeuCadastro`, rodada 297, g21) só estava ligada em
  Usuários. Agora a recusa de acesso no catálogo pede a releitura: `addProduct`, `updateProduct` (o erro e o update
  sem linha) e `removeProduct` (o erro e o delete sem linha), no `CatalogoProvider`. O `setCategoriaGrupo` (o tipo da
  categoria) também pede a releitura no código, mas o banco de hoje não recusa essa gravação a quem perdeu o cargo
  (ajuste da revisão, ponto 8, e Resíduos); as categorias e as opções de escolha, que gravam por fora do provedor, pedem pelo
  `useProdutos`; os subprodutos e os combos (liga e desliga, exclusão e o salvar da janela) pedem pela prop
  `aoRecusarAcesso`, que a tela de Produtos liga à releitura. O produto novo cadastrado dentro de um grupo de escolha
  (`NovosProdutosInline`) passa pelo `addProduct` e pede a releitura do mesmo jeito. Como a releitura passa pelo
  provedor, o Delivery e o celular, que gravam o produto pelo mesmo `updateProduct`, também a pedem, sem mudar nada
  nos arquivos deles.
- **Item 2 (importante), a recusa diz o que resolve, nunca o texto do banco.** O Salvar mostrava "Nenhuma linha
  atualizada, sem permissão ou produto inexistente.", o liga e desliga "À venda" mandava tentar de novo (que não
  resolve) e o produto novo mostrava a regra do banco em inglês. Agora a recusa de acesso mostra a frase da `main`
  (rodada 290): "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo." No Salvar do
  produto, qualquer outro erro do banco vira "Não deu para salvar. Nada foi gravado, tente de novo."; sem internet, a
  frase não afirma mais que nada foi gravado, e o número grande demais tem frase própria (as duas do ajuste da
  revisão, pontos 3 e 5). A frase da sessão que mudou (escrita por nós) passa como
  veio. O "À venda" recusado por acesso diz `Não deu para desabilitar "X". Nada foi gravado. Seu acesso pode ter
  mudado: saia do sistema e entre de novo.`; a falha de internet continua com "Nada foi alterado. Tente de novo." A
  exclusão e as categorias recusadas por acesso trocam o "tente de novo" pela mesma frase, e o produto novo cadastrado
  dentro de um grupo de escolha troca o "Verifique a internet e tente de novo." por ela. Depois de uma frase que já
  disse o que foi gravado (as opções de escolha, o tipo da categoria criada e o grupo do Radar no renomear), vai só
  "Seu acesso pode ter mudado: saia do sistema e entre de novo.", sem o "Nada foi gravado" (ajuste da revisão, ponto
  6). A recusa pela mensalidade tem a frase dela (ponto 4). A caixa de erro da janela do produto ganhou `role="alert"`.
- **Item 3 (menor), a tela seguinte diz por que o menu mudou.** O administrador rebaixado a gerente que tocava numa
  célula da matriz via "Sem permissão..." por um instante e caía na Frente de Caixa sem frase nenhuma. Agora, quando
  a releitura muda o cargo ou as telas de quem está logado, um aviso no alto da tela diz o que mudou, com o nome do
  cargo novo ("Seu cargo mudou para Gerente. Algumas telas saíram do seu menu."). Quando só as telas mudaram: "O
  administrador mudou o seu acesso.", seguido de "Algumas telas saíram do seu menu.", "Novas telas entraram no seu
  menu." ou "O seu menu mudou." O cadastro desligado leva ao login com "Seu acesso a este estabelecimento foi
  desligado. Para voltar a entrar, fale com o administrador." Vale para o item 1, para Usuários e para a renovação do
  token, que também relê o cadastro.
- **Item 4 (menor, podia perder dado), Meios de Pagamento mostra a lista do banco e não grava antes de lê-la.**
  Aberta pelo endereço `/app/configuracoes?aba=meios_pagamento` ou com F5, a aba copiava uma vez a lista de antes da
  carga (a padrão): a forma personalizada ativa aparecia "Desativado", e o Salvar a tirava de `meios_pagamento`.
  Confirmado por teste antes da correção: o Salvar depois da carga gravava a lista sem a forma personalizada. Agora a
  lista na tela segue a configuração do estabelecimento, e só o que a pessoa marcou e não salvou fica num rascunho.
  Enquanto a configuração deste estabelecimento não veio do banco (`configLidaDe` igual ao estabelecimento da
  sessão), as formas, o Adicionar, a maquininha e o Salvar ficam travados, com "Lendo as formas de pagamento
  salvas…"; se a leitura falhou, "Não deu para ler as formas de pagamento salvas. Para não apagar nenhuma, a lista
  fica travada. Recarregue a página para tentar de novo." A gravação
  recusada não diz mais "Configurações salvas": diz "Não deu para salvar as formas de pagamento. Nada foi alterado,
  tente de novo." e mantém o rascunho. O celular (Mais, Configurações, Meios de pagamento) tinha o mesmo defeito e
  segue a mesma regra desde o ajuste da revisão (ponto 2).
- **Item 5 (menor), o recado da chave do Delivery fica junto dela.** Em 1440x900 o recado de depois do toque em
  "Desabilitar no cadastro tira do cardápio online" aparecia embaixo do cartão do WhatsApp, fora da tela e sem
  `role`. Agora o recado das duas chaves que gravam na hora ("Publicar produto novo automaticamente" e "Desabilitar no
  cadastro tira do cardápio online") aparece no próprio cartão, embaixo da ajuda, como `role="status"`, e a falha
  como `role="alert"`. Tocar em outra chave, no Salvar ou no horário tira o recado anterior. O recado do pé da aba
  (Salvar do horário e do WhatsApp) também ganhou `role`.
- **Item 6 (menor), o topo do modal de add-ons não contradiz o cartão da nota fiscal.** O topo dizia "Add-ons são
  cobrados à parte da mensalidade e valem em qualquer plano.", e o cartão da NFC-e, logo abaixo, "Já vem no pacote,
  sem custo extra." (decisão 040, descrição da migration 20270413, que não muda). Agora o topo diz "Ligue ou desligue
  os recursos deste estabelecimento. A nota fiscal (NFC-e) já vem no pacote, sem custo extra. O que você ligar aqui
  passa a valer na hora para este estabelecimento." O `title` do botão que abre o modal, que dizia "Ligar ou
  desligar os add-ons pagos deste estabelecimento", passa a dizer "Ligar ou desligar os add-ons deste
  estabelecimento. A nota fiscal já vem no pacote." (`src/pages/console/AbaEstabelecimentos.jsx`, fora do território
  da rodada; ver Decisões).

## 2. Fora de escopo
- Banco: nenhuma migration, nenhuma regra nova. As migrations 20270412 e 20270413, ainda não aplicadas em produção,
  não foram tocadas. A regra do banco que recusa (20270331) continua como está.
- A rota protegida (`src/routes/PrivateRoute.jsx`) e a tela de login (`src/pages/LoginPage.jsx`) não mudam: o aviso
  é desenhado pela sessão, por fora das rotas.
- O Delivery (`src/features/delivery/**`, rodada 298) não muda; ganha a releitura e a frase da recusa de acesso pelo
  `CatalogoProvider`, sem mexer nos arquivos dele. O celular (`src/pages/mobile/**`) só mudou no ajuste da revisão, na
  seção Meios de pagamento (ponto 2) e no manual (ponto 12); o resto dele ganha a releitura e a frase pelo provedor.
- As frases já em português dos combos e subprodutos ("Seu usuário não pode alterar combos. Peça a um gerente ou ao
  administrador.", "Este combo não existe mais, ou seu usuário não pode alterá-lo.") ficam: só ganharam a releitura.
- A recusa de gravação da configuração (Meios de Pagamento, aba Delivery) não pede a releitura do cadastro. Hoje o
  banco nem recusa essas gravações a quem perdeu o cargo de administrador (Resíduos, ajuste da revisão, ponto 9).
- A descrição do add-on `nfe` no banco (migration 20270413), que já diz "Já vem no pacote, sem custo extra." e não muda.

## 3. Decisões
- **O aviso mora na sessão, por fora das rotas.** Quando a releitura muda o cargo, a rota protegida tira a pessoa da
  tela com `<Navigate replace>`, e a tela de onde ela saiu, com a frase de erro, é desmontada. A única peça que
  continua montada nas duas telas, e também no login, é o `SessaoProvider`. Por isso o estado `avisoDeAcesso` mora
  nele, e o componente `AvisoAcessoMudado` (`src/features/usuarios/componentes/`, fora de `components/shared/`, que é
  de outra rodada) é desenhado ao lado do `AvisoSessao`. O valor não entra no `valorSessao`: nenhuma tela o lê, e
  entrar ali redesenharia todas as telas a cada aviso.
- **A frase é calculada da tela de antes e do cadastro relido** (`avisoDoAcessoMudado`, função pura com teste em
  `src/features/usuarios/regras/acessoMudado.js`). O cargo vem do rótulo de `ROLES` (Garçom, Caixa, Gerente,
  Administrador); cargo desconhecido diz só "Seu cargo mudou." Telas perdidas são as que estavam ligadas e não estão
  mais (a chave que sumiu conta como desligada); ganhas são as que não estavam ligadas e estão. O nome e o resto do
  cadastro não geram aviso, e a renovação sem mudança também não.
- **O aviso fica até "Entendi".** Quem estava atendendo pode não ter olhado para a tela na hora; um aviso que some
  sozinho seria perdido. Todo fim de sessão o apaga (`encerrarSessao` com alguém em uso: o Sair, a saída feita em outra
  aba, o SIGNED_OUT), e o próximo login também; o aviso do cadastro desligado é posto depois do fim da sessão, que é o
  que ele explica, e fica até o próximo login (ajuste da revisão, ponto 7). Fica no alto da tela, para não cobrir o
  aviso de versão nova nem os avisos fixos, no pé, e desce para baixo dos avisos do alto que estiverem na mesma faixa
  (ponto 1).
- **O que conta como recusa de acesso** (`recusaDeAcesso`, `src/features/cardapio/regras/recusaDeAcesso.js`): a da
  sessão (`recusadaPorPermissao`: 42501, "permission denied", "policy", 401, 403 e as gravações sem linha), a
  gravação conferida do cardápio sem linha (`nada_gravado`) e o P0002 de `salvar_combo` e `salvar_subproduto` ("não
  existe mais, ou seu usuário não pode alterá-lo", o mesmo "sem linha" do update). Rede, 23503 (produto em combo),
  P0001 (regra do cadastro), "sessão mudou" e a recusa pela mensalidade (ajuste da revisão, ponto 4) não contam. A releitura em dobro é inofensiva: é a leitura do próprio
  cadastro, e o aviso só troca quando há o que dizer.
- **A frase da recusa é a da `main`** (rodada 290, `gravacaoConferida.js`), que passou a morar em
  `recusaDeAcesso.js`, com o código `nada_gravado`; `gravacaoConferida.js` a importa. Ela serve aos dois casos
  possíveis, o cargo que mudou e o item que outra pessoa já excluiu, e diz a única coisa que resolve os dois.
- **O provedor troca só a frase do erro.** `comFraseDaRecusa` (antes `comFraseDeAcesso`) devolve o mesmo erro com a
  frase da tela no lugar do texto do banco, e o `code` fica, para quem decide pelo código (o Usuários e o Delivery
  seguem como estavam). Na recusa pela mensalidade, o `code` vira `mensalidade_atrasada`, o código que o app já usa, para
  a recusa continuar reconhecida por quem recebe o erro (ajuste da revisão, ponto 4).
- **Os subprodutos e os combos recebem a releitura por prop** (`aoRecusarAcesso`), e não pelo contexto: as duas
  telas não leem a sessão, e os testes delas as montam sem provedor. A tela de Produtos passa a releitura que o
  `useProdutos` já tem. `salvarCombo` passou a lançar a recusa com o `code` do banco, como `salvarSubproduto` já
  fazia, para a tela decidir pelo código.
- **Meios de Pagamento trava a maquininha também.** O mesmo defeito do item 4 valia para os chips da maquininha: o
  toque antes da carga gravava a lista padrão por cima da salva. E o Salvar recusado não apaga mais o que a pessoa
  marcou: a configuração volta à de antes (o ajuste é otimista), e o rascunho fica.
- **Meios de Pagamento só destrava com a configuração deste estabelecimento.** `configLidaDe` é o estabelecimento de
  onde a configuração veio do banco; a lista só se edita quando ele é o da sessão. Assim, nem a cópia guardada no
  aparelho (sem internet, `configLidaDe` nulo) nem a configuração de outra conta que estava antes na aba vão por cima
  da lista salva.
- **O recado da chave do Delivery é por chave.** Um estado `{ campo, texto, erro }` no lugar do recado do pé da aba
  para as duas chaves que gravam na hora; o do Salvar do horário e do WhatsApp continua no pé, perto do botão. A regra
  foi para `DELIVERY.md`, na seção da opção "Desabilitar no cadastro", e não para `PDV.md`.
- **O `title` do botão de add-ons do Console mudou fora do território.** O item 6 pede que o botão trate a nota fiscal
  como parte do pacote, e o texto mora em `src/pages/console/AbaEstabelecimentos.jsx`, que não é desta rodada nem das
  rodadas 298 e 299 em paralelo. A mudança é uma linha de texto (e o comentário ao lado), mais a linha do
  `ConsolePage.test.jsx` que cobrava o texto antigo. Registrado no resumo como fora do território.

## 4. Arquivos afetados
- `src/features/usuarios/regras/acessoMudado.js` (novo) e `acessoMudado.test.js` (novo).
- `src/features/usuarios/componentes/AvisoAcessoMudado.jsx` e `.css` (novos).
- `src/features/cardapio/regras/recusaDeAcesso.js` (novo) e `recusaDeAcesso.test.js` (novo).
- `src/features/cardapio/dados/gravacaoConferida.js` (a frase e o código vêm de `recusaDeAcesso.js`).
- `src/context/SessaoProvider.jsx` (estado `avisoDeAcesso`, o aviso na releitura, no desligado, no Sair e no login).
- `src/context/CatalogoProvider.jsx` (releitura e frase na recusa de produto e tipo de categoria).
- `src/context/AppContext.acessoMudado.test.jsx` (novo, integração com o banco de mentira da troca de login).
- `src/features/cardapio/hooks/useProdutos.js` (frases e releitura das categorias e opções de escolha).
- `src/features/cardapio/desktop/produtos/ModalCadastroProduto.jsx` (`role="alert"` na caixa de erro).
- `src/features/cardapio/desktop/ProdutosView.jsx`, `SubprodutosView.jsx`, `CombosView.jsx`,
  `combos/ModalCombo.jsx`, `src/features/cardapio/dados/combos.js`.
- `src/features/cardapio/desktop/NovosProdutosInline.jsx` e `.test.jsx` (a frase da recusa de acesso).
- `src/features/cardapio/desktop/ProdutosView.acessoMudado.test.jsx` (novo), `ProdutosView.test.jsx` (o teste da
  "outra recusa" passa a usar a falha de rede, porque a recusa sem linha tem frase própria), `CombosView.test.jsx`,
  `SubprodutosView.test.jsx`.
- `src/features/configuracoes/desktop/MeiosPagamentoTab.jsx` e `.test.jsx`, `ConfiguracoesView.css`.
- `src/features/configuracoes/desktop/DeliveryTab.jsx`, `.css` e `.test.jsx`.
- `src/features/console/desktop/AddonsModal.jsx` e `.test.jsx`.
- Fora do território: `src/pages/console/AbaEstabelecimentos.jsx` (o `title` do botão de add-ons) e
  `src/pages/console/ConsolePage.test.jsx` (a linha que cobrava o texto antigo).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (usuários e acessos, preço e cardápio, formas de pagamento em Configurações) e
  `DELIVERY.md` (o recado da chave, na seção da opção "Desabilitar no cadastro").
- `src/features/manuais/conteudo/cardapio.js`, `equipe.js` e `configuracoes.js`.

## 5. Critérios de aceite
1. **O gerente rebaixado a caixa que salva um produto vira caixa e sai do Cadastro de Produtos.** Prova:
   `AppContext.acessoMudado.test.jsx`, "o preço recusado relê o cadastro, a tela sai do cadastro e diz que o cargo
   mudou" (antes: a mensagem "Nenhuma linha atualizada...", o cargo seguia gerente).
2. **O produto novo e a exclusão recusados também releem.** Prova: o mesmo arquivo, os testes do `addProduct` com a
   regra do banco em inglês e do `removeProduct` sem linha (antes: a frase em inglês e o cargo gerente). O tipo da
   categoria relê se um dia for recusado: o teste "o tipo da categoria, se um dia for recusado (o banco ainda não
   recusa), relê o cadastro" simula uma recusa que o banco de hoje não faz (ajuste da revisão, ponto 8).
3. **O cadastro desligado leva ao login com a frase do desligamento.** Prova: o mesmo arquivo, "o gerente
   desligado vai para o login, e o login diz por quê" (antes: seguia logado).
4. **A recusa sem mudança no cadastro não mostra aviso nem tira da tela; a falha de rede não relê.** Prova: o mesmo
   arquivo, "a recusa sem mudança no cadastro (o produto já tinha sido excluído) não avisa nada nem mexe na tela" e
   "a falha de rede não relê o cadastro nem troca a frase" (a leitura de `users` não acontece).
5. **O administrador rebaixado em Usuários vê na tela seguinte por que saiu.** Prova: o mesmo arquivo, "a matriz
   recusada leva à primeira tela dele, e a tela diz que o cargo mudou" (antes: sem aviso).
6. **"Entendi" tira o aviso; a renovação com mudança mostra, sem mudança não; o login seguinte o apaga.** Prova: o
   mesmo arquivo, "Entendi tira o aviso, e ele não volta sozinho", "na renovação do token o cargo novo também chega
   com o aviso", "a renovação sem mudança não mostra aviso nenhum" e "o aviso de quem foi desligado sai quando outra
   pessoa entra".
7. **A frase do aviso diz o cargo novo e o que mudou no menu.** Prova: `acessoMudado.test.js` (dez casos, inclusive
   cargo desconhecido, só o nome mudou e a chave que sumiu).
8. **O que conta como recusa de acesso e as frases da gravação do produto.** Prova: `recusaDeAcesso.test.js`.
9. **Salvar Alterações, produto novo e outro erro do banco não mostram texto técnico.** Prova:
   `ProdutosView.acessoMudado.test.jsx`, os três primeiros testes (antes: "Nenhuma linha atualizada...", a regra em
   inglês e "invalid input syntax...").
10. **O "À venda" recusado por acesso não manda tentar de novo; a falha de rede continua mandando.** Prova: o mesmo
    arquivo, os dois testes do liga e desliga.
11. **A exclusão, a categoria nova e as opções de escolha recusadas por acesso dizem o que resolve, e as que gravam
    por fora do provedor pedem a releitura.** Prova: o mesmo arquivo, os testes de exclusão,
    categorias e opções de escolha (a falha de rede na categoria não pede releitura).
12. **Subprodutos e combos pedem a releitura na recusa de acesso, e não na falha de rede.** Prova:
    `SubprodutosView.test.jsx` e `CombosView.test.jsx`, os blocos "recusa de acesso pede a releitura do cadastro
    (rodada 300)" (antes: a releitura não era pedida).
13. **Meios de Pagamento mostra a forma personalizada ativa depois da carga, e o Salvar a grava junto.** Prova:
    `MeiosPagamentoTab.test.jsx`, os dois primeiros testes do bloco da rodada 300 (antes: `aria-pressed="false"` e
    a gravação sem a forma personalizada).
14. **Antes da leitura nada se grava, e a leitura que falhou diz por quê.** Prova: o mesmo arquivo, "antes da carga
    nada se grava..." e "a leitura que falhou mantém tudo travado e diz por quê".
15. **O Salvar recusado não diz que salvou e mantém o que foi marcado.** Prova: o mesmo arquivo, o último teste do
    bloco.
16. **O recado das chaves do Delivery fica no cartão da chave, com `role`.** Prova: `DeliveryTab.test.jsx`, o bloco
    "o recado da chave fica junto dela (rodada 300)" (antes: nenhum `status` nem `alert`).
17. **O topo do modal de add-ons não diz que tudo é cobrado e diz que a NFC-e vem no pacote.** Prova:
    `AddonsModal.test.jsx`, o bloco da rodada 300; a descrição do banco segue conferida por
    `AddonsModal.descricoes.test.js`, sem mudança.
18. **O botão que abre o modal de add-ons não os chama de pagos e diz que a nota fiscal vem no pacote.** Prova:
    `ConsolePage.test.jsx`, "o atalho não atrapalha os outros do mesmo card" (antes: o `title` "Ligar ou desligar os
    add-ons pagos deste estabelecimento").
19. **O produto novo cadastrado dentro de um grupo de escolha, recusado por acesso, diz o que resolve.** Prova:
    `NovosProdutosInline.test.jsx`, o bloco da rodada 300, com um e com dois produtos recusados (antes: "Verifique a
    internet e tente de novo."). A falha de rede continua com a frase da internet (o teste "quando o banco falha").
20. **Meios de Pagamento não destrava com a configuração lida de outro estabelecimento.** Prova:
    `MeiosPagamentoTab.test.jsx`, "a configuração lida de outro estabelecimento (outra conta entrou na aba) não destrava
    a lista" (antes do ajuste da revisão desta rodada: o Salvar ficava ligado).
21. **Sem travessão e sem emoji no texto novo.** Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte; os
    manuais novos passam por `conteudoParte1.test.js` e `conteudoParte2.test.js` (todo nome entre aspas curvas existe
    no código).

## 6. Edge cases
- **Duas recusas seguidas.** Cada uma pede uma releitura; a segunda acha o cadastro já aplicado e não troca o aviso
  (só troca quando há o que dizer), ou repete a mesma frase.
- **Outra aba entrou com outra conta.** A releitura não acontece (rodada 297): a tela mostra só a frase da recusa, que
  manda sair e entrar de novo.
- **A janela do produto aberta no meio da edição.** Com o cargo mudado, a rota tira a pessoa da tela e a janela fecha
  com ela; o que foi digitado se perde, mas não poderia ser gravado por esse cargo de qualquer jeito, e o aviso diz
  por quê. Quando o cargo novo ainda vê a tela, a janela fecha do mesmo jeito (ajuste da revisão, ponto 10).
- **A matriz por cargo não pôde ser lida na releitura.** O cadastro relido usa a base de sempre
  (`cadastroRelidoSemMatriz`), e o aviso compara com ela: sem mudança real, sem aviso.
- **Meios de Pagamento aberta sem internet (cópia do aparelho).** A cópia não é o banco (`configLidaDe` fica nulo):
  a lista fica travada com a frase da leitura que falhou, e nada sobrescreve a lista salva. Volta a editar quando a
  carga do banco responder.
- **O caixa com o Cadastro de Produtos liberado pela matriz.** O gerente rebaixado a um cargo que ainda vê a tela
  continua nela, com o aviso do cargo novo. Na rodada, a lista de produtos ficava sem Editar e "+ Novo Produto" e com o
  "À venda" travado (são da gerência, `ehGerencia`), mas a janela do produto que estava aberta seguia com "Salvar
  Alterações", e as abas Combos e Subprodutos não liam o cargo: cada toque era uma recusa do banco. Desde o ajuste da
  revisão (ponto 10) a tela é mesmo só de leitura: a janela aberta (produto, categorias, confirmação de exclusão,
  subproduto e combo) fecha, e Combos e Subprodutos ficam sem criar, editar e excluir, com o selo "Ativo" travado, como
  o banco já exigia desde a 20270331.
- **Meios de Pagamento depois de outra conta entrar na aba.** Até a configuração do estabelecimento novo chegar, a
  lista fica travada: a que está na tela pode ser a do estabelecimento de antes.
- **Meios de Pagamento com rascunho e a configuração muda em outro aparelho.** O rascunho vale até o Salvar; depois a
  tela volta a seguir o banco.
- **O recado da chave do Delivery e o erro do Salvar ao mesmo tempo.** Cada um no seu lugar: o da chave no cartão
  dela, o do Salvar no pé, perto do botão.

## 7. Os testes vistos falhando sem a correção
Cada arquivo de produção desta rodada foi trocado pela versão da base (`git show 753833a3:<arquivo>`), com a versão
da rodada guardada fora do repositório e restaurada depois; nenhum `git stash`.

- `AppContext.acessoMudado.test.jsx` com `CatalogoProvider.jsx` e `SessaoProvider.jsx` da base: 10 de 12 falham. O
  Salvar recebe "Nenhuma linha atualizada, sem permissão ou produto inexistente.", o produto novo recebe
  `new row violates row-level security policy "products_insert_so_gestao_ativa"...`, o tipo da categoria (numa recusa
  simulada, que o banco de hoje não faz; ajuste da revisão, ponto 8) deixa o cargo em `gerente`, o desligado segue
  logado, e nenhum aviso aparece. Passam os dois de guarda (a falha de rede e a
  renovação sem mudança). Só com o `SessaoProvider.jsx` da base, a releitura do catálogo funciona e falham só os 7
  que esperam o aviso (o aviso é `null`).
- `ProdutosView.acessoMudado.test.jsx` com o `useProdutos.js` da base: 8 de 10 falham, com as frases do QA ("Nenhuma
  linha atualizada...", a regra do banco em inglês, `invalid input syntax...`, "...Nada foi alterado. Tente de
  novo.", "Não deu para excluir o produto. Nada foi apagado, tente de novo.", "...Nada foi alterado, tente de novo." na
  categoria, "Escolha o tipo de novo na lista." e a releitura não pedida nas opções de escolha).
- `CombosView.test.jsx` com `CombosView.jsx`, `ModalCombo.jsx` e `combos.js` da base, e `SubprodutosView.test.jsx`
  com `SubprodutosView.jsx` da base: os 3 testes novos de cada um falham ("expected to be called 1 times, but got 0").
- `MeiosPagamentoTab.test.jsx` com o `MeiosPagamentoTab.jsx` da base: os 6 novos falham. O Salvar depois da carga
  grava `["dinheiro", "credito", "debito", "pix"]`, sem a forma personalizada: a suspeita do QA está confirmada.
- `DeliveryTab.test.jsx` com o `DeliveryTab.jsx` da base: os 4 novos falham (nenhum `status` nem `alert`).
- `AddonsModal.test.jsx` com o `AddonsModal.jsx` da base: os 2 novos falham com o topo antigo.
- `recusaDeAcesso.test.js` e `acessoMudado.test.js` sem os módulos novos: falham na importação.
- `NovosProdutosInline.test.jsx`, o teste do Meios de Pagamento com outro estabelecimento e o do `title` no
  `ConsolePage.test.jsx` foram escritos antes da mudança e vistos falhando (a frase da internet, o Salvar ligado e o
  `title` antigo).

## 8. Ordem segura de publicação
Só app: sem migration, sem função de servidor e sem cenário de banco. O app novo funciona com o banco de hoje e com o
banco das migrations 20270412 e 20270413, que esta rodada não toca.

Ordem (ajuste da revisão, ponto 11): esta parte do app só vai para produção junto com a 20270413 aplicada, ou com a
20270413 aplicada antes dela; nunca com o banco sem a 20270413. O item 6 faz o topo do modal de add-ons dizer "A nota fiscal (NFC-e) já vem no pacote, sem custo extra.", e
quem tira o "(add-on pago, decisão 019)" da descrição do add-on `nfe`, que o cartão logo abaixo mostra como está no
banco, é a 20270413. Com o app novo e o banco sem ela, o topo e o cartão se contradizem do mesmo jeito que o QA achou,
só que ao contrário. As duas estão no mesmo PR da integração, e a 20270413 é aplicada antes do deploy desse PR: aqui
o texto do app depende do que a migration grava, então a migration vem primeiro. O resto desta rodada e do ajuste
funciona com o banco de antes e com o de depois.

## Resultado do build (2026-12-25)
- `npm run lint`: limpo.
- `npm test`: 742 arquivos, 12.147 testes; 12.145 passaram e 2 estouraram o tempo de 5 segundos com a máquina
  carregada pelas rodadas em paralelo (`manuaisRotulosGuard.test.js` e um teste de `src/pages/delivery/ProdutoModal.test.jsx`,
  que esta rodada não toca). Rodados de novo sozinhos, os dois arquivos passaram (56 de 56).
- `npm run build`: limpo.
- Sem migration e sem cenário de banco.

## Ajuste da revisão (base 6421e1d9, integração das rodadas 299 e 300)
Treze pontos da revisão. Os pontos 12 e 13 são da rodada 299 e estão na seção "Ajuste da revisão" de
`specs/comandas-e-avisos-que-batem.md`. Sem migration e sem cenário de banco; nada foi lido nem testado em produção.

### O que mudou
- **Ponto 1, o aviso de acesso não cobre os outros avisos.** O aviso (z-index 9001, no alto, até 560 px) cobria o
  cartão do pedido novo do delivery (z-index 8500, no alto), o de internet que voltou e o de carga que falhou, e o toque
  em "Ver pedido" não chegava no cartão. Agora `AvisoAcessoMudado.jsx` mede, a cada mudança da página e da janela, os
  avisos do alto que estão na mesma faixa (`.aviso-delivery`, `.aviso-internet-voltou`, `.aviso-falha-carga` e o aviso
  curto `.notification`) e põe o próprio topo 8 px abaixo do mais baixo deles, pela variável `--aviso-acesso-topo`
  (`style` só com a variável; o lugar de sempre continua no CSS). Quando eles saem, volta ao alto. O aviso de versão
  nova e os avisos fixos moram no pé e não mudam; nada em `src/features/delivery/**` mudou.
- **Ponto 2, o celular segue a regra do computador.** A regra saiu de `MeiosPagamentoTab.jsx` para o gancho
  `src/features/configuracoes/hooks/useFormasDePagamentoAtivas.js` (a lista da configuração mais o rascunho, a trava
  `configLidaDe` igual ao estabelecimento da sessão, e as duas frases da leitura), usado pelo computador e por
  `src/pages/mobile/modulos/configuracoes/SecaoPagamentos.jsx`. No celular, as formas, o Adicionar, a maquininha, o
  remover e o "Salvar configurações" ficam travados até a leitura, com a mesma frase no topo, e o Salvar, o Adicionar e
  o Remover que deram certo voltam a seguir a configuração.
- **Ponto 3, sem internet a tela não diz que nada foi gravado.** `fraseDaGravacaoDoProduto(erro, { novo })`: no
  produto novo, "Sem internet, não deu para saber se o cadastro foi gravado. Feche a janela e confira a lista antes de
  cadastrar de novo."; na edição, que regravar não repete, "Sem internet, não deu para saber se a mudança foi gravada.
  Confira a internet e salve de novo." Como no subproduto, o produto novo sem resposta marca a lista como
  desatualizada, e ela é relida ao fechar a janela ou quando a internet volta, até uma leitura dar certo.
- **Ponto 4, a recusa pela mensalidade tem a frase da mensalidade.** `recusaDeAcesso` deixa de contar a recusa que
  `recusaPelaMensalidade` (`src/features/caixa/regras/esperaDaFila.js`, importada sem mudança) reconhece: o 42501 com o
  nome de uma regra `*_assinatura_*` (o insert em `products` e em `config`, 20260720) ou com a frase das funções. A tela
  mostra `ACABOU_MENSALIDADE`, a frase que o "Acabou", o caixa e a conta pedida já usam ("O sistema está bloqueado pela
  mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura."), e não relê o cadastro. O
  catálogo devolve essa recusa com o código `mensalidade_atrasada` (`comFraseDaRecusa`), e as telas que recebem o erro
  (o Salvar, o "À venda", a exclusão, as categorias e o produto novo dentro de um grupo de escolha) dizem a frase pela
  nova `fraseDaRecusa`.
  **O que não dá para distinguir:** o update e o delete da regra da assinatura não dão erro, só não pegam linha (o
  `USING` filtra calado), e o `ON CONFLICT` do upsert pode voltar 42501 sem o nome da regra. Esses continuam com a frase
  de acesso, que leva ao lugar certo: ao sair e entrar de novo, a tela da assinatura bloqueada aparece. A releitura que
  eles pedem é inofensiva, porque `users` e `role_permissions` não têm a trava da assinatura: o cadastro relido é o
  mesmo, e nenhum aviso aparece.
- **Ponto 5, o número grande demais.** O 22003 no Salvar do produto diz "Não deu para salvar: um número é grande demais.
  Confira o preço e quanto uma unidade vendida gasta do estoque." (as duas colunas da janela que podem estourar:
  `price`, numeric(12,2), e `fator_consumo_estoque`, numeric(10,4)). É o molde do combo (`mensagemDeRecusa` em
  `combos.js`: o código 22003, a frase que diz o que passou do limite e o que conferir), com o nome dos campos como a
  janela os mostra. O resto continua com "Não deu para salvar. Nada foi gravado, tente de novo."
- **Ponto 6, as frases compostas não se contradizem.** `ACESSO_MUDOU_SAIA_E_ENTRE` ("Seu acesso pode ter mudado: saia
  do sistema e entre de novo.") mora em `recusaDeAcesso.js`, e `ACESSO_PODE_TER_MUDADO` é ela com "Nada foi gravado."
  na frente (escrita por extenso, porque o manual a cita). As opções de escolha no `salvar`, o tipo no `criarCategoria`
  e o grupo do Radar no renomear usam só a curta (`fraseDaRecusa(erro, { composta: true })`).
- **Ponto 7, o aviso some em todo fim de sessão.** `encerrarSessao` apaga o aviso quando havia alguém em uso. Cobre o
  Sair, a saída feita em outra aba (`aoSairEmOutraAba`) e o SIGNED_OUT. O do cadastro desligado continua: a sessão é
  encerrada antes, e o aviso é posto depois; o SIGNED_OUT da saída que vem em seguida acha a sessão já encerrada e não o
  apaga.
- **Ponto 8, o tipo da categoria não é recusado pelo banco de hoje.** Saiu da lista do que o banco recusa e relê no
  item 1, no critério 2, no critério 11 e em `PDV.md`. O manual `equipe.js` não citava o tipo da categoria (diz "quando
  o sistema recusa uma gravação em Usuários ou no Cadastro de Produtos", que continua certo), e não mudou. O código da
  releitura ficou, pronto para quando o banco recusar. O teste virou "o tipo da categoria, se um dia for recusado (o
  banco ainda não recusa), relê o cadastro", com um comentário que diz que ele simula uma recusa que o banco ainda não
  faz, e o erro simulado passou a nomear a tabela `categoria_grupo`, e não a regra de `products`. Resíduo abaixo.
- **Ponto 9, o resíduo de Configurações** foi reescrito (Resíduos e Fora de escopo).
- **Ponto 10, quem não é da gerência só olha, de verdade.** `useProdutos` fecha a janela do produto, a das categorias
  e as confirmações de exclusão quando a pessoa deixa de ser da gerência. `CombosView` e `SubprodutosView` ganharam a
  prop `podeMudar` (a tela de Produtos passa `isAdmin`, que é `ehGerencia`): sem ela, somem "Criar Combo", "Novo
  Subproduto", Editar e Excluir, o selo "Ativo" fica travado (com o cursor normal), e a janela aberta fecha. Os
  manuais dos subprodutos e dos combos dizem quem muda e quem só vê. Barato e seguro: só esconde e fecha; o banco já
  recusava (20270331).
- **Ponto 11, a ordem de publicação** com a 20270413 está na seção 8.

### Arquivos do ajuste
- `src/features/usuarios/componentes/AvisoAcessoMudado.jsx`, `.css` e `.test.jsx` (novo).
- `src/features/cardapio/regras/recusaDeAcesso.js` e `.test.js`; `src/context/CatalogoProvider.jsx`;
  `src/context/SessaoProvider.jsx`; `src/context/AppContext.acessoMudado.test.jsx`.
- `src/features/cardapio/hooks/useProdutos.js`; `src/features/cardapio/desktop/ProdutosView.jsx`,
  `NovosProdutosInline.jsx`, `CombosView.jsx` e `.css`, `SubprodutosView.jsx` e `.css`, e os testes
  `ProdutosView.acessoMudado.test.jsx`, `NovosProdutosInline.test.jsx`, `CombosView.test.jsx` e `SubprodutosView.test.jsx`.
- `src/features/configuracoes/hooks/useFormasDePagamentoAtivas.js` (novo); `MeiosPagamentoTab.jsx`;
  `src/pages/mobile/modulos/configuracoes/SecaoPagamentos.jsx` e `.test.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`; `src/features/manuais/conteudo/cardapio.js` e `celular.js`;
  `specs/comandas-e-avisos-que-batem.md` (pontos 12 e 13).
- `src/features/caixa/regras/esperaDaFila.js` não mudou: `recusaPelaMensalidade` já era exportada.

### Critérios de aceite do ajuste
22. **O aviso de acesso não cobre o cartão do pedido, o de internet que voltou, o de carga que falhou nem o aviso
    curto; não cobre o de versão nova nem os fixos de baixo; e volta ao alto quando eles saem.** Prova no navegador
    (Chromium do Playwright, `/opt/node-tools/node_modules/playwright`), numa página de teste montada fora do
    repositório (`/tmp/claude-0/s/870365890291/scratchpad/r300aj/harness/`: um Vite com `@` apontando para o `src` desta
    worktree e o Supabase trocado por um objeto vazio, que desenha os componentes de verdade `Notification`,
    `IndicadorRede`, `AvisoInternetVoltou`, `AvisoFalhaNaCarga`, `AvisoPedidosDelivery` com a central falsa, o aviso de
    versão nova e o `AvisoAcessoMudado`, escolhidos pela URL). O script mede o retângulo de cada aviso e a sobreposição,
    confere com `elementFromPoint` se o centro de "Entendi" e de "Ver pedido" recebe o toque, e toca em "Ver pedido".
    Sete telas (1440x900, 1366x768, 1024x768, 800x600, 390x844, 360x640 e 320x568) e oito casos (o pedido; o pedido com
    o aviso do som; a internet que voltou; a carga que falhou; versão nova, aviso fixo e indicador de rede; o aviso curto;
    o pedido com versão nova, fixo e indicador; todos juntos), mais o pedido que chega com o aviso de acesso já na tela e
    depois sai. Antes, com o CSS e o componente da base: 46 falhas, o aviso cobria o cartão do pedido em todas as telas
    e o toque em "Ver pedido" não chegava (o Playwright acusou que o aviso de acesso recebia o clique), cobria a
    internet que voltou e a carga que falhou, e o aviso curto em 800 px e no celular. Depois: 61 de 63 casos sem
    sobreposição, com "Ver pedido" e "Entendi" livres; o aviso desce com o pedido (em 1440x900, de 16 para 156 px) e volta
    a 16 quando ele sai. As 2 falhas que sobram são da tela de 320x568 (resíduo). Em jsdom,
    `src/features/usuarios/componentes/AvisoAcessoMudado.test.jsx` (4 testes; com o componente e o CSS da base, 3
    falham: a variável não existe; passa o do aviso curto no canto, que é guarda).
23. **O celular não mostra a forma personalizada desligada nem a tira no Salvar, e não grava antes da leitura.** Prova:
    `SecaoPagamentos.test.jsx`, o bloco "aberta antes da configuração chegar (ajuste da revisão da rodada 300)", 5
    testes (com o `SecaoPagamentos.jsx` da base, os 5 falham: não acha "Desativar Vale-refeição", o Salvar grava sem a
    forma personalizada, não há frase de leitura, e os botões não estão travados). O computador segue com os testes da
    rodada (`MeiosPagamentoTab.test.jsx`), agora pelo gancho.
24. **Sem internet, o Salvar do produto não diz que nada foi gravado, e o produto novo relê a lista ao fechar.** Prova:
    `recusaDeAcesso.test.js` ("a falha de rede não afirma que nada foi gravado...") e `ProdutosView.acessoMudado.test.jsx`,
    o bloco "sem resposta do banco" (o produto novo e a edição; antes: "Nada foi gravado. Confira a internet e tente de
    novo." e nenhuma releitura).
25. **A recusa pela mensalidade tem a frase da mensalidade e não relê o cadastro.** Prova: `recusaDeAcesso.test.js`, o
    bloco da mensalidade; `AppContext.acessoMudado.test.jsx`, "o produto novo recusado pela mensalidade diz a frase da
    mensalidade e não relê o cadastro" (antes: a frase de acesso); `ProdutosView.acessoMudado.test.jsx`, a categoria e o
    "À venda" recusados pela mensalidade (antes: a frase de acesso e "Nada foi alterado. Tente de novo.");
    `NovosProdutosInline.test.jsx`, o bloco da mensalidade (antes: "Verifique a internet e tente de novo.").
26. **O 22003 diz que o número é grande demais e o que conferir.** Prova: `recusaDeAcesso.test.js` e
    `ProdutosView.acessoMudado.test.jsx`, "diz que o número é grande demais..." (antes: "Não deu para salvar. Nada foi
    gravado, tente de novo.").
27. **As frases compostas não dizem "Nada foi gravado".** Prova: `recusaDeAcesso.test.js`, o bloco das compostas;
    `ProdutosView.acessoMudado.test.jsx`, o tipo da categoria criada, o grupo do Radar no renomear (teste novo) e as
    opções de escolha (antes: a frase com "Nada foi gravado." no meio).
28. **O aviso de acesso some no SIGNED_OUT e na saída feita em outra aba.** Prova: `AppContext.acessoMudado.test.jsx`,
    o bloco "o aviso de acesso some em todo fim de sessão" (antes: o aviso continuava na tela de login). O aviso do
    desligado continua no login: "o gerente desligado vai para o login, e o login diz por quê" segue passando.
29. **O tipo da categoria não aparece mais como recusado pelo banco.** Prova: o texto do item 1, dos critérios 2 e 11, de
    `PDV.md` e o nome do teste; o código da releitura segue coberto pelo teste renomeado.
30. **Quem não é da gerência só olha em Produtos, Combos e Subprodutos.** Prova: `ProdutosView.acessoMudado.test.jsx`,
    o bloco "de quem deixa de ser da gerência com a janela aberta" (a janela do produto fecha; as abas sem Criar Combo
    nem Novo Subproduto); `CombosView.test.jsx` e `SubprodutosView.test.jsx`, os blocos "quem não é da gerência só vê"
    (sem criar, editar e excluir, o selo travado, e a janela aberta fecha). Com os arquivos da base, os 6 falham.
31. **O manual do celular diz onde fica o pedido do delivery** (ponto 12) e **o manual do cardápio diz quem muda os
    combos e os subprodutos.** Prova: `conteudoParte1.test.js`, `conteudoParte2.test.js`, `manuaisRotulosGuard.test.js`,
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do ajuste
Para cada um, a versão do ajuste foi guardada fora do repositório, a da base foi posta com `git show 6421e1d9:<arquivo>`,
o teste rodou e a versão do ajuste voltou; nenhum `git stash`.
- `recusaDeAcesso.test.js` com o `recusaDeAcesso.js` da base: 7 de 13 falham (as constantes novas não existem, a frase
  da rede antiga, a frase geral no 22003, a mensalidade contada como acesso).
- `AppContext.acessoMudado.test.jsx` com o `recusaDeAcesso.js`, o `CatalogoProvider.jsx` e o `SessaoProvider.jsx` da
  base: os 3 novos falham (a frase de acesso na mensalidade; o aviso na tela de login depois do SIGNED_OUT e da saída em
  outra aba).
- `ProdutosView.acessoMudado.test.jsx` com o `recusaDeAcesso.js`, o `CatalogoProvider.jsx`, o `useProdutos.js` e o
  `ProdutosView.jsx` da base: 10 de 18 falham (as 3 compostas com "Nada foi gravado.", as 2 de rede, o 22003, as 2 da
  mensalidade, a janela que não fecha e as abas com "Criar Combo").
- `CombosView.test.jsx` e `SubprodutosView.test.jsx` com as telas da base: os 4 novos falham.
- `NovosProdutosInline.test.jsx` com o `NovosProdutosInline.jsx` de antes: o novo falha ("Verifique a internet").
- `SecaoPagamentos.test.jsx` com o `SecaoPagamentos.jsx` da base: os 5 novos falham.
- `AvisoAcessoMudado.test.jsx` com o componente e o CSS da base: 3 de 4 falham.

### Decisões do ajuste
- **O aviso desce, em vez de ir para outro canto.** No pé moram o aviso de versão nova e os fixos, que a rodada 299
  acabou de acertar com `--indicador-rede-ocupa`; no canto direito, o aviso curto. Embaixo dos avisos do alto, o de
  acesso continua no lugar em que as pessoas já o viam, e todos ficam à vista e com o toque livre. Medir no navegador
  é o único jeito de saber a altura do cartão do pedido, que muda com o texto e a largura; o `MutationObserver` mede de
  novo quando um aviso entra, sai ou troca de texto, no máximo uma vez por quadro, e só enquanto o aviso de acesso está
  na tela.
- **O gancho, e não uma função pura, no ponto 2.** A regra junta o estado do rascunho com a sessão e a configuração;
  um gancho em `features/configuracoes/hooks/` é o lugar que o ADR-015 dá para o estado usado pelo computador e pelo
  celular.
- **A releitura da lista no produto novo, e não na edição.** A edição sem resposta pode regravar os mesmos valores sem
  dano; o produto novo não tem id do app (o banco gera) e repetiria.
- **A frase do 22003 nomeia os dois campos.** O erro do banco não diz qual coluna estourou; a janela só tem esses dois
  números que podem passar do limite.
- **Subprodutos pela mensalidade:** `salvar_subproduto` recusa com a frase das funções, que `recusaDoEstoque` traduz
  para a frase do estoque, mantendo o 42501. Esse erro ainda conta como acesso nos subprodutos e pede uma releitura
  inofensiva (resíduo); a frase que a pessoa lê já é a da mensalidade. O liga e desliga e a exclusão dos subprodutos e
  combos, que passam pelo update e delete sem linha, caem no caso que não dá para distinguir (ponto 4).

### Resultado do build do ajuste
- `npm run lint`: limpo.
- `npm test`: 746 arquivos e 12.202 testes, todos passando (30 testes novos neste ajuste), sem nenhum estouro do tempo de
  5 segundos. A primeira rodada da suíte achou o `inlineStyleGuard` reprovando o `style` condicional do aviso; virou um
  objeto só com a variável, e a suíte inteira foi rodada de novo.
- `npm run build`: limpo.
- Sem banco: nenhuma migration e nenhum cenário; nada foi lido nem testado em produção.
- A medida no navegador foi refeita com a versão final do componente: os mesmos 61 de 63 casos sem sobreposição.

## Resíduos (registrados, fora deste item)
- **O celular** (`src/pages/mobile/modulos/cardapio/CardapioModulo.jsx`, rodada 299): o pausar e reativar recusado
  por acesso já pede a releitura (pelo provedor), mas a frase continua "Toque de novo." Trocar por
  `fraseDaRecusa(error) ?? ...`, como no computador (fora dos pontos deste ajuste, que só pedem a seção Meios de
  pagamento e o manual no celular).
- **O Delivery** (`src/features/delivery/desktop/ModalProduto.jsx`, rodada 298): a recusa de acesso já chega com a
  frase em português (pelo provedor), mas outros erros do banco no salvar do produto ainda aparecem como vieram
  (`error.message`). Usar `fraseDaGravacaoDoProduto`.
- **A exclusão de combo e de subproduto** mostra `error.message` quando o erro não é de acesso (por exemplo, uma
  chave estrangeira), que pode ser texto do banco.
- **A configuração ainda aceita quem perdeu o cargo de administrador** (reescrito no ajuste da revisão, ponto 9). A aba
  Delivery grava em `config_delivery`, que só tem a regra `config_delivery_write_gerente_admin`: ela olha o cargo que
  está no token, e não o cadastro. O gerente ou administrador rebaixado ou desligado continua mudando as chaves do
  Delivery até o token vencer (até uma hora); é a linha "Média, Delivery" da seção 11 de
  `specs/so-gestao-ativa-muda-a-config.md`, ainda aberta. Em Meios de Pagamento, o administrador rebaixado a gerente
  continua gravando, porque a 20270313 deixa a gestão ativa (gerente ou administrador ativos) mudar a configuração, e a
  tela é só do administrador. Como o banco não recusa, não há recusa para pedir a releitura: a tela só se ajusta na
  renovação do token. Falta a trava no banco (regras RESTRICTIVE que conferem o cadastro em `config_delivery`, e o
  cargo de administrador para as chaves das formas de pagamento), numa rodada própria, com migration.
- **A frase de Usuários** ("Sem permissão...") ainda aparece por um instante antes da rota tirar a pessoa da tela;
  agora a tela seguinte diz por quê.
- **O tipo da categoria não é recusado pelo banco** (ajuste da revisão, ponto 8). `categoria_grupo` e `grupos_categoria`
  só têm a regra que olha o cargo do token (20260732); a 20270331 não pôs `*_so_gestao_ativa` nelas. O gerente rebaixado
  ou desligado, com o token antigo, grava o tipo da categoria (o grupo do Radar) até o token vencer, a tela mostra que
  deu certo e nada é relido. É a linha "Baixa, Organização da casa" da seção 11 de
  `specs/so-gestao-ativa-muda-a-config.md`. Falta a trava: regras RESTRICTIVE com `gestao_ativa_no_cadastro()` em
  `categoria_grupo` e `grupos_categoria`, numa rodada própria, com migration. A releitura do lado do app já está pronta.
- **A tela de 320x568 com quase todos os avisos juntos** (ajuste da revisão, ponto 1). Com o cartão do pedido (196 a
  287 px de altura nessa largura), o aviso fixo de baixo (cerca de 204 px) e o de versão nova ao mesmo tempo, não sobra
  faixa livre: o aviso de acesso, embaixo do cartão, cobre parte do aviso fixo, e nessa tela os outros avisos já se
  cobrem entre si (o cartão do pedido com os fixos, a versão nova com os fixos). Os dois casos medidos são "o pedido com
  versão nova, fixo e indicador" e "todos juntos"; "Entendi" e "Ver pedido" continuam livres. Resolver pede uma pilha
  única para todos os avisos da tela, que mexe em arquivos de outras rodadas.
- **A recusa pela mensalidade nos subprodutos ainda pede a releitura** (ajuste da revisão, ponto 4). O erro do
  `salvar_subproduto` chega com a frase do estoque e o código 42501, e `recusaDeAcesso` o conta como acesso. A frase na
  tela já é a da mensalidade; a releitura que sobra não muda nada (o cadastro é o mesmo). Separar pede olhar a frase em
  `SubprodutosView.jsx` ou mudar o código em `subprodutos.js`.
- **O update e o delete sem linha pela mensalidade** continuam com a frase de acesso (ponto 4): o banco não dá erro
  nenhum nesses casos, e não há como saber o motivo sem outra leitura. Sair e entrar de novo leva à tela da assinatura
  bloqueada.
