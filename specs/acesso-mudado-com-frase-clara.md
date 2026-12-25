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
  sem linha), `removeProduct` (o erro e o delete sem linha) e `setCategoriaGrupo` (o tipo da categoria), no
  `CatalogoProvider`; as categorias e as opções de escolha, que gravam por fora do provedor, pedem pelo
  `useProdutos`; os subprodutos e os combos (liga e desliga, exclusão e o salvar da janela) pedem pela prop
  `aoRecusarAcesso`, que a tela de Produtos liga à releitura. O produto novo cadastrado dentro de um grupo de escolha
  (`NovosProdutosInline`) passa pelo `addProduct` e pede a releitura do mesmo jeito. Como a releitura passa pelo
  provedor, o Delivery e o celular, que gravam o produto pelo mesmo `updateProduct`, também a pedem, sem mudar nada
  nos arquivos deles.
- **Item 2 (importante), a recusa diz o que resolve, nunca o texto do banco.** O Salvar mostrava "Nenhuma linha
  atualizada, sem permissão ou produto inexistente.", o liga e desliga "À venda" mandava tentar de novo (que não
  resolve) e o produto novo mostrava a regra do banco em inglês. Agora a recusa de acesso mostra a frase da `main`
  (rodada 290): "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo." No Salvar do
  produto, qualquer outro erro do banco vira "Não deu para salvar. Nada foi gravado, tente de novo.", e sem internet,
  "Nada foi gravado. Confira a internet e tente de novo." A frase da sessão que mudou (escrita por nós) passa como
  veio. O "À venda" recusado por acesso diz `Não deu para desabilitar "X". Nada foi gravado. Seu acesso pode ter
  mudado: saia do sistema e entre de novo.`; a falha de internet continua com "Nada foi alterado. Tente de novo." A
  exclusão, as categorias, o tipo da categoria e as opções de escolha recusados por acesso trocam o "tente de novo"
  pela mesma frase, e o produto novo cadastrado dentro de um grupo de escolha troca o "Verifique a internet e tente de
  novo." por ela. A caixa de erro da janela do produto ganhou `role="alert"`.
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
  tente de novo." e mantém o rascunho.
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
- O Delivery (`src/features/delivery/**`, rodada 298) e o celular (`src/pages/mobile/**`, rodada 299) não mudam;
  eles ganham a releitura e a frase da recusa de acesso pelo `CatalogoProvider`, sem mexer nos arquivos deles.
- As frases já em português dos combos e subprodutos ("Seu usuário não pode alterar combos. Peça a um gerente ou ao
  administrador.", "Este combo não existe mais, ou seu usuário não pode alterá-lo.") ficam: só ganharam a releitura.
- A recusa de gravação da configuração (Meios de Pagamento, aba Delivery) não pede a releitura do cadastro.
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
  sozinho seria perdido. A saída do cadastro desligado não o apaga (é ela que ele explica); o Sair e o próximo login,
  sim. Fica no alto da tela, para não cobrir o aviso de versão nova, no pé.
- **O que conta como recusa de acesso** (`recusaDeAcesso`, `src/features/cardapio/regras/recusaDeAcesso.js`): a da
  sessão (`recusadaPorPermissao`: 42501, "permission denied", "policy", 401, 403 e as gravações sem linha), a
  gravação conferida do cardápio sem linha (`nada_gravado`) e o P0002 de `salvar_combo` e `salvar_subproduto` ("não
  existe mais, ou seu usuário não pode alterá-lo", o mesmo "sem linha" do update). Rede, 23503 (produto em combo),
  P0001 (regra do cadastro) e "sessão mudou" não contam. A releitura em dobro é inofensiva: é a leitura do próprio
  cadastro, e o aviso só troca quando há o que dizer.
- **A frase da recusa é a da `main`** (rodada 290, `gravacaoConferida.js`), que passou a morar em
  `recusaDeAcesso.js`, com o código `nada_gravado`; `gravacaoConferida.js` a importa. Ela serve aos dois casos
  possíveis, o cargo que mudou e o item que outra pessoa já excluiu, e diz a única coisa que resolve os dois.
- **O provedor troca só a frase do erro.** `comFraseDeAcesso` devolve o mesmo erro com a frase da tela no lugar do
  texto do banco, e o `code` fica, para quem decide pelo código (o Usuários e o Delivery seguem como estavam).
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
2. **O produto novo, a exclusão e o tipo da categoria recusados também releem.** Prova: o mesmo arquivo, os testes
   do `addProduct` com a regra do banco em inglês, do `removeProduct` sem linha e do `setCategoriaGrupo` (antes: a
   frase em inglês e o cargo gerente).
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
11. **A exclusão, a categoria nova, o tipo da categoria e as opções de escolha recusados por acesso dizem o que
    resolve, e os que gravam por fora do provedor pedem a releitura.** Prova: o mesmo arquivo, os testes de exclusão,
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
  por quê.
- **A matriz por cargo não pôde ser lida na releitura.** O cadastro relido usa a base de sempre
  (`cadastroRelidoSemMatriz`), e o aviso compara com ela: sem mudança real, sem aviso.
- **Meios de Pagamento aberta sem internet (cópia do aparelho).** A cópia não é o banco (`configLidaDe` fica nulo):
  a lista fica travada com a frase da leitura que falhou, e nada sobrescreve a lista salva. Volta a editar quando a
  carga do banco responder.
- **O caixa com o Cadastro de Produtos liberado pela matriz.** O gerente rebaixado a um cargo que ainda vê a tela
  continua nela, com o aviso do cargo novo, e a tela passa a ser só de leitura (Editar, "+ Novo Produto" e o "À venda"
  são da gerência, `ehGerencia`), como o banco já exigia desde a 20270331.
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
  `new row violates row-level security policy "products_insert_so_gestao_ativa"...`, o tipo da categoria deixa o cargo
  em `gerente`, o desligado segue logado, e nenhum aviso aparece. Passam os dois de guarda (a falha de rede e a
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

## Resultado do build (2026-12-25)
- `npm run lint`: limpo.
- `npm test`: 742 arquivos, 12.147 testes; 12.145 passaram e 2 estouraram o tempo de 5 segundos com a máquina
  carregada pelas rodadas em paralelo (`manuaisRotulosGuard.test.js` e um teste de `src/pages/delivery/ProdutoModal.test.jsx`,
  que esta rodada não toca). Rodados de novo sozinhos, os dois arquivos passaram (56 de 56).
- `npm run build`: limpo.
- Sem migration e sem cenário de banco.

## Resíduos (registrados, fora deste item)
- **O celular** (`src/pages/mobile/modulos/cardapio/CardapioModulo.jsx`, rodada 299): o pausar e reativar recusado
  por acesso já pede a releitura (pelo provedor), mas a frase continua "Toque de novo." Trocar por
  `recusaDeAcesso(error) ? ACESSO_PODE_TER_MUDADO : ...`, como no computador.
- **O Delivery** (`src/features/delivery/desktop/ModalProduto.jsx`, rodada 298): a recusa de acesso já chega com a
  frase em português (pelo provedor), mas outros erros do banco no salvar do produto ainda aparecem como vieram
  (`error.message`). Usar `fraseDaGravacaoDoProduto`.
- **A exclusão de combo e de subproduto** mostra `error.message` quando o erro não é de acesso (por exemplo, uma
  chave estrangeira), que pode ser texto do banco.
- **A recusa de gravação da configuração** (Meios de Pagamento, aba Delivery) não pede a releitura do cadastro; a
  renovação do token cobre, no máximo uma hora depois.
- **A frase de Usuários** ("Sem permissão...") ainda aparece por um instante antes da rota tirar a pessoa da tela;
  agora a tela seguinte diz por quê.
