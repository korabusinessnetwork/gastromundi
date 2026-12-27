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
  tente de novo." e mantém o rascunho (desde o ajuste 2 da integração, a recusa a quem perdeu o cargo diz a frase de
  acesso e relê o cadastro, e a da mensalidade diz a frase dela). O celular (Mais, Configurações, Meios de pagamento) tinha o mesmo defeito e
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
- A trava do banco na configuração para quem perdeu o cargo, em dois casos (reescrito no ajuste 2 da integração, ponto
  2; Resíduos). (a) Na aba Delivery (`config_delivery`, só com a regra `config_delivery_write_gerente_admin`, que olha o
  cargo do token) e no administrador rebaixado a gerente em Meios de Pagamento, o banco não recusa, e a tela só se
  ajusta quando o token é renovado. (b) O administrador rebaixado a caixa ou a garçom, ou desligado, tem a gravação de
  Meios de Pagamento recusada pelas regras RESTRICTIVE `config_insert_so_gestao_ativa` e
  `config_update_so_gestao_ativa` (20270313); essa recusa, que mandava tentar de novo sem reler, passou a reler o
  cadastro e a dizer a frase de acesso no ajuste 2. Fica de fora a trava do caso (a), que pede migration.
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
  aviso de versão nova nem os avisos fixos, no pé, e foge dos outros avisos: desce para baixo dos do alto ou vai para o
  lado das vendas guardadas, sempre inteiro na tela; quando não há lugar livre, fica por cima de texto, e não de botão
  (ajuste da revisão, ponto 1, e ajuste 2 da integração, ponto 1).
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
    internet e tente de novo."). A falha de rede tem frase própria desde o ajuste 2 da integração (critério 34); o
    teste "quando o banco falha" passou a usar uma recusa do banco que não é de acesso.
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
    a 16 quando ele sai. As 2 falhas que sobram são da tela de 320x568 (resíduo). **Corrigido no ajuste 2 da integração:** a
    medida não tinha as vendas guardadas, o toast do PDV nem o pedido com o fixo e o indicador sem a versão nova, que
    já punha o aviso de acesso sobre 288x104 px de `.notification-fixos` em 320x568, com o "Entendi" do fixo embaixo
    (critério 32). Em jsdom,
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
  acesso continua no lugar em que as pessoas já o viam, e os avisos medidos ficam à vista e com o toque livre, menos na
  tela de 320x568. **Corrigido no ajuste 2 da integração:** a frase dizia "todos ficam à vista e com o toque livre", e
  não era verdade: as vendas guardadas e o toast do PDV não eram medidos (o aviso de acesso os cobria), e em 320x568 o
  pedido com o fixo e o indicador, sem a versão nova, já punha o aviso sobre o "Entendi" do fixo. Medir no navegador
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

## Ajuste 2 da integração (base 08dbce8f, rodadas 299 e 300 e o primeiro ajuste)
Cinco pontos da revisão do primeiro ajuste. Sem migration e sem cenário de banco; nada foi lido nem testado em
produção, e as migrations 20270412 e 20270413 não foram tocadas. `src/features/delivery/**`, `src/features/caixa/**`
(o CSS das vendas guardadas) e `src/features/pdv/**` (o toast) não mudaram.

### O que mudou
- **Ponto 1, o aviso de acesso foge também das vendas guardadas e do toast do PDV, e nunca sai da tela.** O
  `AvisoAcessoMudado.jsx` passou a medir, além dos avisos do primeiro ajuste, as vendas guardadas
  (`.aviso-vendas-guardadas`, no canto de cima à direita, até `100vh - 24px` de altura), o selo delas
  (`.aviso-vendas-guardadas-selo`) e o toast do PDV (`.pdv__toast--flutuante.pdv__toast--visivel`, que só conta
  visível: escondido ele fica no DOM com opacidade zero), e também os avisos do pé (`.aviso-versao`,
  `.notification-fixos`, `.indicador-rede` e `.aviso-impressao-ponte`), para saber onde há lugar. O lugar sai da
  função pura `lugarDoAvisoDeAcesso` (`src/features/usuarios/regras/lugarDoAvisoDeAcesso.js`, com teste), com esta
  ordem: (1) o mínimo possível embaixo de um aviso que mora por cima dele (só quando não há lugar fora dele; o da
  impressora, z-index 9550, e o indicador de rede, 9500); (2) o lugar livre mais perto do de sempre, sem cobrir aviso nenhum: descer para baixo dos avisos do alto, ou
  ir para o lado do aviso que está num canto (as vendas guardadas e o selo); (3) sem lugar livre, o mais perto que
  cobre só texto de outro aviso, sem botão nem campo; (4) senão, o que cobre menos botões. Sempre inteiro na tela: o
  topo calculado nunca passa de `altura da tela - 8 px - altura do aviso`, e a esquerda fica a 16 px das bordas. O
  lado vai pela variável `--aviso-acesso-esquerda` e pela classe `aviso-acesso--ao-lado` (`left` pela variável, sem o
  `translateX(-50%)`), e o topo continua pela `--aviso-acesso-topo`; o `style` só atribui as variáveis. A medida
  roda de novo quando um aviso entra, sai ou troca de classe (o toast aparece pela classe `--visivel`), no fim de uma
  transição (o toast desliza), quando a lista das vendas guardadas rola e quando a janela muda de tamanho, no máximo
  uma vez por quadro e só com o aviso de acesso na tela. Os botões das vendas guardadas que rolaram para fora da lista
  não contam. Quando os outros avisos saem, ele volta ao lugar de sempre.
- **Ponto 1, as frases erradas do primeiro ajuste foram corrigidas.** "Todos ficam à vista e com o toque livre"
  (Decisões e Decisões do ajuste) não era verdade, e o resíduo de 320x568 dizia que o problema só aparecia com a
  versão nova, quando o pedido com o aviso fixo e o indicador de rede, sem a versão nova, já punha o aviso de acesso
  sobre 288x104 px de `.notification-fixos` (medido de novo aqui, com o "Entendi" do fixo embaixo). Corrigidos nas
  Decisões, no critério 22, nas Decisões do ajuste e no resíduo.
- **Ponto 2, Meios de Pagamento e quem perdeu o cargo.** Conferidas as migrations: as regras RESTRICTIVE
  `config_insert_so_gestao_ativa`, `config_update_so_gestao_ativa` e `config_delete_so_gestao_ativa`, com
  `gestao_ativa_no_cadastro()`, estão em `public.config` desde a 20270313 (a 20270331 usa a mesma função só no
  cardápio e no fiscal); `config_delivery` só tem `config_delivery_write_gerente_admin`, que olha o cargo do token. O
  resíduo e a linha de Fora de escopo foram reescritos com os dois casos (o banco não recusa; o banco recusa). O caso
  em que o banco recusa era barato e seguro de resolver só no app: o gancho `useFormasDePagamentoAtivas` devolve
  `fraseDaRecusaDaGravacao(erro, opcoes)`, que na recusa de acesso (`recusaDeAcesso`) pede a releitura
  (`conferirMeuCadastro`) e devolve a frase de acesso, na da mensalidade devolve a frase dela sem reler, e no resto
  devolve `null`, para a tela pôr a sua. No computador, o Salvar recusado por acesso diz "Não deu para salvar as
  formas de pagamento. Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo." No celular, o
  mesmo vale para o Salvar ("Não deu para salvar os meios de pagamento. ..."), a maquininha ("Não deu para mudar quais
  métodos passam pela maquininha. ..."), o Adicionar e o Remover; as frases que já disseram o que foi gravado ("... foi
  criada, mas não deu para ativá-la." e "A forma de pagamento foi removida, mas ...") vão com a frase curta, sem "Nada
  foi gravado". A falha de internet e os outros erros continuam com as frases de antes. A releitura faz o resto, como
  no Cadastro de Produtos: se o cargo mudou mesmo, a rota tira a pessoa de onde ela não pode mais estar, e a tela
  seguinte diz por quê.
- **Ponto 3, o produto novo dentro de um grupo de escolha sem resposta do banco.** O `NovosProdutosInline` dizia
  "Não deu para cadastrar este produto. Verifique a internet e tente de novo." e devolvia a linha; como o banco gera o
  id, o "Cadastrar" seguinte repetia o produto que tinha sido gravado sem resposta. Agora a falha de rede
  (`isErroDeRede`, e só quando não é recusa de acesso nem da mensalidade) diz "Sem internet, não deu para saber se o
  cadastro foi gravado. Procure o nome na busca do grupo antes de cadastrar de novo." (com mais de um: "Sem internet,
  não deu para saber se os N cadastros foram gravados. Procure os nomes na busca do grupo antes de cadastrar de
  novo."), pela nova `semRespostaNoProdutoDoGrupo` em `recusaDeAcesso.js`, que começa com a mesma frase da janela do
  produto. A linha fica, para cadastrar se não tinha sido gravado, e a lista de produtos é relida na hora
  (`recarregarProdutos`); se a releitura também falha, de novo a cada volta da internet, até uma leitura dar certo,
  mesmo com o painel já fechado. Com a lista relida, a busca do grupo mostra o produto gravado se ele é de cardápio;
  o que entra como Insumo ("Vender também avulso" desligado) a busca do grupo não mostra (`CATS_NAO_VENDAVEIS`), e o
  "Cadastrar" seguinte cadastrava de novo (corrigido no ajuste 3 da integração: a tela acha o produto gravado na
  lista relida e o põe no grupo, nos dois casos). Os erros que o banco
  respondeu e que não são de acesso nem da mensalidade dizem "Não deu para cadastrar este produto. Tente de novo.",
  sem mandar conferir a internet. O mesmo caso no Delivery é da rodada 298 e ficou como resíduo.
- **Ponto 4, o celular (Mais, Cardápio).** O pausar e o reativar recusados dizem `fraseDaRecusa(erro) ?? "Toque de
  novo."`: a recusa de acesso, `Não deu para pausar "X". Nada foi gravado. Seu acesso pode ter mudado: saia do sistema
  e entre de novo.`, como o "À venda" do computador; a da mensalidade, a frase da mensalidade; o resto continua com
  "Toque de novo." A releitura do cadastro já vinha pelo `updateProduct` do catálogo. O item saiu dos resíduos.
- **Ponto 5, o teste instável do `MeiosPagamentoTab.test.jsx`.** Causa confirmada: a segunda rolagem até o cartão
  das taxas roda num efeito (`useEffect` de `CadastroTaxas.jsx`, que depende do `estado` da leitura), depois do
  desenho; o `findByRole` volta assim que o botão "Cadastrar taxa de Crédito" aparece. A leitura das taxas chega por
  uma promessa, fora do `act`, e o React agenda os efeitos numa tarefa própria do agendador (o `setImmediate` do
  Node); o `findBy` termina com um `setTimeout(0)` de 1 ms. Na máquina folgada a tarefa dos efeitos roda antes; na
  carregada, quando passa 1 ms, o teste confere antes do efeito, e vê uma rolagem só ("expected [h3] to deeply equal
  [h3, h3]"). Prova, fora do repositório (`/tmp/claude-0/s/870365890291/scratchpad/r300ajb/instavel/`, uma
  configuração do Vitest que estende a de sempre): com o componente de verdade e o agendador do React atrasado em 30
  ms (`agendadorLento.js`, como um processo que perde a vez na CPU), o teste falha sempre com a mesma mensagem; com
  uma cópia do `CadastroTaxas` cujo efeito da lista pronta roda 20 ms depois, falham esse e "o pedido vale uma vez
  só". Correção só no teste, sem mudar a tela: a rolagem que deve acontecer espera com `waitFor`; a que não deve
  acontecer ("quem já foi para outro campo", "o pedido vale uma vez só" na segunda montagem e "quem abre a aba sem o
  atalho") redesenha a aba antes de conferir (`comOsEfeitosEmDia`), porque o React roda os efeitos pendentes antes de
  qualquer desenho novo; sem isso, a conferência passava antes do efeito e não provava nada. Em
  `src/features/financeiro/taxas/*.test.jsx` (só o `CadastroTaxas.test.jsx`) não há conferência de rolagem; as duas
  conferências de efeito logo depois de um `findBy` (o `onEditando(false)` depois de "Taxa de Crédito salva." e de
  "Nada foi alterado") passaram a esperar com `waitFor`. Elas não falharam no experimento com o agendador atrasado
  (3 a 20 ms), mas dependem do mesmo efeito.

### Arquivos do ajuste 2
- `src/features/usuarios/regras/lugarDoAvisoDeAcesso.js` e `.test.js` (novos);
  `src/features/usuarios/componentes/AvisoAcessoMudado.jsx`, `.css` e `.test.jsx`.
- `src/features/configuracoes/hooks/useFormasDePagamentoAtivas.js`; `src/features/configuracoes/desktop/MeiosPagamentoTab.jsx`
  e `.test.jsx`; `src/pages/mobile/modulos/configuracoes/SecaoPagamentos.jsx` e `.test.jsx`.
- `src/features/cardapio/regras/recusaDeAcesso.js` e `.test.js`; `src/features/cardapio/desktop/NovosProdutosInline.jsx`
  e `.test.jsx`.
- `src/pages/mobile/modulos/cardapio/CardapioModulo.jsx` e `.test.jsx`; `src/context/AppContext.acessoMudado.test.jsx`.
- `src/features/financeiro/taxas/CadastroTaxas.test.jsx` (só o ponto 5).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`. Os manuais não mudaram: nenhum deles cita as frases que mudaram.

### Critérios de aceite do ajuste 2
32. **O aviso de acesso não cobre as vendas guardadas, o selo delas nem o toast do PDV visível, nunca sai da tela, e
    sem lugar livre não cobre botão de outro aviso quando há como evitar.** Prova no navegador (Chromium do
    Playwright, `/opt/node-tools/node_modules/playwright`, sem `playwright install`), numa página de teste fora do
    repositório, na cópia própria `/tmp/claude-0/s/870365890291/scratchpad/r300ajb/harness/`: um Vite com `@`
    apontando para o `src` desta worktree, o Supabase e o contexto trocados por falsos (com N vendas guardadas pela
    URL), o reset global do `index.html` do app, e os componentes e o CSS de verdade (`Notification`, `IndicadorRede`,
    `AvisoInternetVoltou`, `AvisoFalhaNaCarga`, `AvisoImpressaoPonte`, `AvisoPedidosDelivery`, `AvisoVendasGuardadas`,
    o selo, o toast do PDV com o CSS do PDV, o aviso de versão nova e o `AvisoAcessoMudado`). O script (`medir.cjs`)
    mede o aviso de acesso em 8 telas (1440x900, 1366x768, 1280x800, 1024x768, 800x600, 390x844, 360x640 e 320x568) e
    19 casos (os 8 do primeiro ajuste; as vendas guardadas com 1, 3 e 6 vendas; o selo; o toast visível e o escondido;
    o pedido e a internet que voltou com as vendas guardadas; o pedido com o fixo e o indicador; o pedido com a versão
    nova e a impressora; o toast com as vendas guardadas), mais o toast que aparece e some em cada tela, 160
    medidas. Em cada uma: se o aviso está inteiro na tela, que avisos ele cobre e quanto, se algum botão ou campo de
    outro aviso fica embaixo dele (`elementFromPoint` no centro do botão), se ele está embaixo de um aviso de cima, e
    se o centro do "Entendi" recebe o toque. **Antes** (o componente da base, posto com `git show 08dbce8f`, e o meu
    guardado fora e restaurado): 97 sem cobrir nada, 34 cobrindo só texto de outro aviso e 29 falhas; o aviso cobria
    o toast do PDV em todas as telas e as vendas guardadas de 1280 px para baixo, cobria o "Recolher" das vendas
    guardadas no celular, cobria o
    "Entendi" do fixo em 320x568 no pedido com o fixo e o indicador (288x104 px de `.notification-fixos`), e ficava
    embaixo do aviso da impressora em 360x640 e 320x568, com o próprio "Entendi" coberto. **Depois:** 147 sem cobrir
    nada, 10 cobrindo só texto (nenhum botão) e 3 falhas, as do resíduo de telas pequenas; o "Entendi" livre e o
    aviso inteiro na tela nas 160. Exemplos: em 1280x800, com as vendas guardadas, o aviso vai para a esquerda delas
    (x de 360 para 320 px, no alto); em 1024x768, para x 64; no celular de 390x844, desce para baixo delas (y 338); com
    o toast do PDV, desce para y 63 e volta a 16 quando ele some. A medida foi refeita com a versão final do componente
    (`final.txt`, igual a `depois.txt`). Em jsdom: `lugarDoAvisoDeAcesso.test.js` (12 testes) e
    `AvisoAcessoMudado.test.jsx`, o bloco "o aviso de acesso não cobre as vendas guardadas nem o toast do PDV" (3
    testes).
33. **Meios de Pagamento recusado a quem perdeu o cargo relê o cadastro e diz o que resolve, no computador e no
    celular; a mensalidade diz a frase dela; a falha comum não muda.** Prova: `MeiosPagamentoTab.test.jsx`, o bloco "o
    Salvar recusado a quem perdeu o cargo" (3 testes), e `SecaoPagamentos.test.jsx`, o bloco "a recusa a quem perdeu o
    cargo" (3 testes: o Salvar, a maquininha e a falha comum).
34. **O produto novo dentro de um grupo de escolha sem resposta do banco não afirma que não foi cadastrado, manda
    procurar antes de cadastrar de novo, e relê a lista de produtos.** Prova: `NovosProdutosInline.test.jsx`, o bloco
    "sem resposta do banco" (3 testes: a frase e a releitura, a frase com dois, e a releitura que espera a internet
    voltar até dar certo), e `recusaDeAcesso.test.js`, o bloco da frase do produto novo do grupo de escolha (2 testes).
35. **O pausar e o reativar do celular recusados por acesso dizem o que resolve; os recusados pela mensalidade dizem a
    frase da mensalidade.** Prova: `CardapioModulo.test.jsx`, o bloco do ajuste 2 (3 testes), e
    `AppContext.acessoMudado.test.jsx`, "no celular, o pausar recusado a quem perdeu o cargo" (com o catálogo e a
    sessão de verdade: relê, vira caixa, e o cartão diz a frase de acesso). A falha de rede continua com "Toque de
    novo." (os testes de antes).
36. **O teste das taxas não depende mais da hora em que o efeito roda.** Prova: com a configuração do experimento
    (agendador atrasado em 30 ms, e também com a cópia do efeito atrasado e com a do desenho lento), a versão da base
    do teste falha e a nova passa (4 de 4); e com uma cópia do `CadastroTaxas` sem a guarda do foco, a versão nova de
    "quem já foi para outro campo" falha, e a da base passava sem notar. Saídas em
    `/tmp/claude-0/s/870365890291/scratchpad/r300ajb/instavel/`.
37. **Sem travessão e sem emoji no texto novo.** Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do ajuste 2
Para cada um, a minha versão foi guardada fora do repositório, a da base foi posta com `git show 08dbce8f:<arquivo>`,
o teste rodou e a minha versão voltou; nenhum `git stash`. Os testes novos foram escritos antes do código e rodados
contra a base (saídas `vermelho-*.txt` em `/tmp/claude-0/s/870365890291/scratchpad/r300ajb/`).
- `AvisoAcessoMudado.test.jsx` com o componente e o CSS da base: os 3 novos falham (o aviso não vai para o lado das
  vendas guardadas nem do selo, e não desce com o toast); `lugarDoAvisoDeAcesso.test.js` falha na importação. O teste
  "nunca fica embaixo de um aviso que mora por cima dele" foi visto falhando antes da regra do aviso de cima.
- `MeiosPagamentoTab.test.jsx` com o código da base: 2 dos 3 novos falham ("Nada foi alterado, tente de novo." no
  lugar da frase de acesso e da mensalidade, e a releitura não pedida); passa o da falha de internet, que é guarda.
- `SecaoPagamentos.test.jsx` com o código da base: 2 dos 3 novos falham (o Salvar e a maquininha com "tente de novo"
  e sem releitura); passa o da falha comum, que é guarda.
- `NovosProdutosInline.test.jsx` com o código da base: os 3 novos falham ("Não deu para cadastrar este produto.
  Verifique a internet e tente de novo." e nenhuma releitura). `recusaDeAcesso.test.js` com o `recusaDeAcesso.js` da
  base: os 2 novos falham (`semRespostaNoProdutoDoGrupo is not a function`).
- `CardapioModulo.test.jsx` com o código da base: os 3 novos falham (`Não deu para pausar "Café expresso". Toque de
  novo.`), e o novo de `AppContext.acessoMudado.test.jsx` também (`Não deu para pausar "Prato secreto do A". Toque de
  novo.`).
- `MeiosPagamentoTab.test.jsx`, o teste instável, falhou com a versão da base nas três configurações do experimento
  (critério 36); `CadastroTaxas.test.jsx` não falhou com o agendador atrasado de 3 a 20 ms (ver ponto 5).

### Decisões do ajuste 2
- **Onde o aviso fica quando não há faixa livre.** Por cima de texto de outro aviso, nunca de botão quando há como
  evitar, e o mais perto possível do lugar de sempre: o aviso de acesso é o que explica por que a tela mudou, e o
  "Entendi" dele tem de estar livre; o botão de outro aviso coberto é um toque perdido, o texto coberto se lê depois
  de "Entendi". Em 800x600 com 3 ou 6 vendas guardadas, fica no alto, sobre o topo do painel delas, com o "Recolher" livre;
  no celular, logo abaixo do "Recolher" das vendas guardadas, sobre a lista; em 320x568 com o pedido e os fixos, sobre
  o texto do fixo. O mínimo possível embaixo de um aviso que mora por cima dele (só quando não há lugar fora dele), o
  da impressora e o indicador de rede: lá ele fica escondido, e o "Entendi" pode ficar coberto (corrigido no ajuste 3
  da integração; o texto dizia "nunca", e a medida de 320x568 mostra o aviso 87 px embaixo da impressora).
- **Para o lado, e não só para baixo.** As vendas guardadas podem ter a altura da tela inteira; descer para baixo
  delas tiraria o aviso da tela. No computador há lugar à esquerda delas, no alto, onde as pessoas já viam o aviso.
- **Uma função pura, com teste, para o lugar.** A regra tem ordem e casos de tela pequena, e não cabia em CSS; a
  medida (o que está na tela) fica no componente, e a escolha (onde ficar) na função, testada sem navegador.
- **A frase do produto novo no grupo de escolha não é a da janela do produto.** A da janela manda fechar a janela e
  conferir a lista; ali, fechar perderia o produto ou o combo que está sendo montado. A primeira frase é a mesma; a
  segunda manda procurar na busca do próprio grupo, que mostra a lista relida, menos o Insumo (corrigido no ajuste 3
  da integração: a tela acha o produto gravado sozinha, e a frase do Insumo manda não cancelar).
- **A releitura da lista não depende do painel aberto.** Quem fecha o painel sem internet e volta depois tem de achar o
  produto gravado sem resposta; por isso o ouvinte da volta da internet sai só quando uma leitura dá certo.
- **Meios de Pagamento pelo gancho.** A frase e a releitura moram em `useFormasDePagamentoAtivas`, que o computador e o
  celular já usam, para os dois dizerem a mesma coisa.

### Resultado do build do ajuste 2
- `npm run lint`: limpo.
- `npm test`: 747 arquivos e 12.232 testes (30 novos neste ajuste); 12.231 passaram, e 1 estourou o tempo de 5
  segundos com a máquina carregada (`src/lib/manuaisRotulosGuard.test.js`, "todo rótulo entre aspas curvas de um
  manual aparece num texto de tela de src/", que este ajuste não toca). Rodado de novo sozinho, o arquivo passou (9 de
  9, em 3,4 s). Os arquivos deste ajuste foram rodados de novo juntos no fim, todos passando.
- `npm run build`: limpo.
- Sem banco: nenhuma migration e nenhum cenário; nada foi lido nem testado em produção.
- A medida no navegador foi refeita com a versão final do componente (igual à de depois), e o servidor Vite da página
  de teste foi encerrado pelo PID.

## Ajuste 3 da integração (base 889b4f54, rodadas 298, 299 e 300 e os ajustes juntos)
Ajuste da revisão da integração (`integracao-qa-2412`, commit 889b4f54). Os pontos 1 a 4 vêm da revisão do
b3908aa3, o 5 do integrador. Os pontos 6 a 9 (da revisão do a30f38c5) estão registrados no "Ajuste 2 da integração"
de `specs/delivery-sem-sobra-do-reteste.md`; o 6 usa a mesma regra do ponto 1. Os cinco foram conferidos no código
antes de mexer, e todos se confirmaram; nenhum discordado. Sem migration e sem cenário de banco; nada foi lido nem
testado em produção, e as migrations 20270412, 20270413 e 20270414 não foram tocadas.

### O que mudou
- **Ponto 1, o produto novo do grupo de escolha gravado sem resposta é achado pela tela, e não pela busca.** O ajuste
  2 relia a lista e mandava procurar o nome na busca do grupo, mas o que entra como Insumo ("Vender também avulso"
  desligado) a busca do grupo não mostra (`CATS_NAO_VENDAVEIS`): a pessoa não achava, tocava em "Cadastrar" de novo,
  e o Insumo ficava repetido. Conferido no código: o `NovosProdutosInline` cria o Insumo com a categoria `Insumo`, e o
  `EditorGruposEscolha` tira essa categoria da busca. Agora vale o princípio pedido, numa regra pura só, usada no
  grupo e na janela do produto do Delivery (ponto 6): `conferirCadastrosSemResposta`
  (`src/features/cardapio/regras/cadastroSemResposta.js`, com teste). Antes do cadastro, a tela guarda os ids da lista
  (`idsDosProdutos`); na falha de rede (`isErroDeRede`, sem ser recusa de acesso nem da mensalidade), guarda o nome e
  a categoria de cada linha sem resposta. Depois da releitura, um produto que não estava na lista de antes, com o mesmo
  nome e a mesma categoria (sem diferença de maiúsculas nem de espaço nas pontas), é o cadastro que ficou sem
  resposta: a tela o entrega ao grupo pelo `onCriados` e tira a linha, sem chamar o cadastro. Isso acontece logo
  depois da releitura (na hora, ou na que a volta da internet dispara) e também no "Cadastrar" seguinte, que relê a
  lista antes de cadastrar; sem a lista relida, o "Cadastrar" não cadastra nada e a frase fica. Um produto de mesmo
  nome que já existia antes não conta (no segundo ajuste da revisão: "antes" é a lista deste aparelho, e não o banco,
  e o preço tentado também é conferido), e cada produto achado serve a um cadastro só. A releitura que espera a lista
  nova desenhada mora no gancho `useRelerProdutos` (`src/features/cardapio/hooks/`, com teste), porque o
  `recarregarProdutos` do catálogo devolve só o erro, e a lista chega pelo desenho seguinte. A frase
  (`semRespostaNoProdutoDoGrupo`) passou a mandar tocar em "Cadastrar" quando a internet voltar: "Sem internet, não
  deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado,
  entra no grupo sem repetir." e, no produto de cardápio, "Se cancelar, procure o nome na busca do grupo antes de
  cadastrar de novo."; no Insumo, "Não cancele antes: o que entra como Insumo não aparece na busca do grupo, só no
  Cadastro de Produtos." (com mais de um, "os N cadastros", "o que já foi gravado entra no grupo" e "os nomes"). As
  frases falsas foram corrigidas: a do "O que mudou" do ajuste 2 ("Com a lista relida, a busca do grupo mostra o
  produto gravado"), a da Decisão do ajuste 2 sobre a busca do grupo, e a do `PDV.md` ("para a busca do grupo mostrar
  o produto se ele foi gravado"), que agora descreve os dois casos (o produto de cardápio e o Insumo).
- **Ponto 2, o texto da regra do lugar do aviso de acesso.** O spec dizia "nunca embaixo de um aviso que mora por cima
  dele" em dois lugares (a ordem da regra no "O que mudou" do ajuste 2 e a Decisão do ajuste 2), mas a regra e a
  medida dizem outra coisa: em 320x568, com o pedido, a versão nova e a impressora, o aviso fica 87 px embaixo da
  impressora. Os dois lugares passaram a dizer "o mínimo possível embaixo de um aviso que mora por cima dele (só
  quando não há lugar fora dele)", e o resíduo de 320x568 foi completado com a medida (o aviso de acesso de y 417 a
  560, 87 px embaixo da impressora, 25056 px² sob o z-index 9550 dela, com a frase escondida e só o "Entendi" à
  vista). O nome do teste em `lugarDoAvisoDeAcesso.test.js` ("nunca fica embaixo de um aviso que mora por cima dele
  (a impressora), nem que precise cobrir um botão") continua: o arquivo é de `src/features/usuarios/`, fora do
  território deste ajuste, e o caso que ele prova (a tela com lugar fora da impressora) segue verdadeiro.
- **Ponto 3, o `PDV.md` do aviso de acesso.** As linhas que diziam "desce para baixo do aviso de pedido novo do
  delivery, do de internet que voltou e do de carga que falhou, sem cobrir nenhum deles" foram reescritas com a regra
  de agora: o lugar livre mais perto, descendo para baixo dos avisos do alto ou indo para o lado das vendas guardadas
  e do selo, fugindo do aviso do PDV à vista, sempre inteiro na tela e com o "Entendi" livre; nas telas pequenas sem
  lugar livre, por cima só do texto de outro aviso; nos 3 casos do resíduo, pode cobrir um botão (corrigido no segundo
  ajuste da revisão: o "sempre ... com o Entendi livre" contradizia a Decisão do ajuste 2 e a regra, que não garante o
  "Entendi" quando o aviso fica embaixo da impressora; o `PDV.md` passou a dizer esse caso). Os manuais não
  repetem a frase (procurado em `src/features/manuais/conteudo/*.js`) e não mudaram.
- **Ponto 4, a quebra de linha que faltava nos Resíduos** ("... o arquivo é da rodada 298." e "- **A exclusão de
  combo e de subproduto**" estavam grudados numa linha só).
- **Ponto 5, os dois resíduos do Delivery** foram atualizados: os dois foram resolvidos no a30f38c5
  (`fraseDoSalvarDoProduto` nas etapas da foto, da galeria e da camada, `fraseDaGravacaoDoProduto` no cadastro, o
  produto cadastrado que vira edição e o `onReler` ao fechar), e o segundo ficou só em parte: o Salvar seguinte a um
  cadastro sem resposta ainda cadastrava de novo, e a frase mandava conferir uma lista que, no modo só delivery, não
  mostra o produto. Os pontos 6 e 7 resolvem o que sobrava. O que ainda sobra está escrito em cada resíduo.

### Arquivos do ajuste 3 (pontos 1 a 5)
- `src/features/cardapio/regras/cadastroSemResposta.js` e `.test.js` (novos); `src/features/cardapio/hooks/useRelerProdutos.js`
  e `.test.jsx` (novos).
- `src/features/cardapio/regras/recusaDeAcesso.js` e `.test.js`; `src/features/cardapio/desktop/NovosProdutosInline.jsx`
  e `.test.jsx`; `src/features/cardapio/desktop/EditorGruposEscolha.test.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` e este spec. Os manuais não mudaram.

### Critérios de aceite do ajuste 3
38. **O produto novo do grupo de escolha gravado sem resposta do banco entra no grupo sem um segundo cadastro, também
    o Insumo.** Achado na lista relida, logo depois da releitura (na hora ou na volta da internet) ou no "Cadastrar"
    seguinte, ele vai para o grupo pelo `onCriados` e a linha sai, sem chamar o cadastro; sem a lista relida, o
    "Cadastrar" não chama o cadastro; com duas linhas e só uma gravada, a gravada entra e só a outra é cadastrada.
    (Corrigido no ajuste 5 da integração: quando a gravada entrava pela releitura, o "Cadastrar" da outra a entregava
    de novo ao grupo, sem cadastrar a outra; critério 55.)
    **Prova:** `NovosProdutosInline.test.jsx`, o bloco "sem resposta do banco (ajustes 2 e 3 da integração da rodada
    300)" (9 testes, entre eles "o Insumo gravado sem resposta: o Cadastrar seguinte acha o produto na lista relida e
    o entrega ao grupo, sem cadastrar de novo"), e `EditorGruposEscolha.test.jsx`, "o Insumo gravado sem resposta do
    banco" (com o editor de verdade: o Insumo aparece entre as opções do grupo e o cadastro é chamado uma vez).
39. **Um produto de mesmo nome que já existia antes da tentativa não conta.** **Prova:** `cadastroSemResposta.test.js`
    (8 testes: os ids como texto, o produto novo achado, maiúsculas e espaços, o de antes que não conta, outra
    categoria, sem categoria, um produto para um cadastro só, e nenhum achado) e o teste do mesmo nome em
    `NovosProdutosInline.test.jsx`, que passa antes e depois e prende o que não pode mudar.
40. **A releitura devolve a lista já desenhada, e o erro quando falha ou lança.** **Prova:** `useRelerProdutos.test.jsx`
    (3 testes).
41. **A frase do grupo manda tocar em "Cadastrar" quando a internet voltar, e no Insumo não manda procurar na busca
    do grupo.** **Prova:** `recusaDeAcesso.test.js`, "a frase do produto novo do grupo de escolha sem resposta (ajuste
    3 da integração)" (3 testes: um, vários e o Insumo), e os testes de frase de `NovosProdutosInline.test.jsx`.
42. **O spec e o `PDV.md` dizem a regra de agora** (o lugar do aviso de acesso, a busca do grupo, a medida de 320x568,
    a quebra de linha e os resíduos do Delivery). **Prova:** leitura; `travessaoGuard.test.js` e `emojiGuard.test.js`
    na suíte.

### Os testes vistos falhando antes do ajuste 3
Para cada um, a minha versão foi guardada fora do repositório, a da base foi posta com `git show 889b4f54:<arquivo>`,
o teste rodou e a minha versão voltou; nenhum `git stash`. Os testes novos foram escritos antes do código. Saídas
`vermelho-*.txt` em `/tmp/claude-0/s/870365890291/scratchpad/aj3/`.
- `NovosProdutosInline.test.jsx`, `EditorGruposEscolha.test.jsx` e `recusaDeAcesso.test.js` com o código da base: na
  primeira volta (`vermelho-ponto1.txt`), 12 falhas, a maioria pela frase nova. Para provar o comportamento, e não só a
  frase, as esperas dos testes de comportamento passaram a usar só o começo que a base já tinha ("Sem internet, não
  deu para saber"), e a segunda volta (`vermelho-ponto1-comportamento.txt`) falhou pelo motivo certo: o editor não
  mostrou o Insumo entre as opções do grupo; o `onCriados` foi chamado 0 vezes nos dois casos de adoção (no
  "Cadastrar" seguinte e logo depois da releitura); o cadastro foi chamado 2 vezes, e não 1, ainda sem internet; e 4
  vezes, e não 3, nas duas linhas com só uma gravada. Mais as 3 de frase do componente e as 3 de `recusaDeAcesso`.
  Passa na base o do produto de mesmo nome que já existia, que é guarda.
- `cadastroSemResposta.test.js` e `useRelerProdutos.test.jsx` são de módulos novos, e falham na importação sem eles.

### Decisões do ajuste 3
- **Achar o produto, e não mandar procurar.** A busca do grupo não mostra o Insumo, e quem não acha cadastra de novo.
  A tela sabe o nome, a categoria e quais produtos existiam antes: ela mesma acha o produto gravado e o põe no grupo.
  A frase continua dizendo o que fazer se a pessoa cancelar, porque cancelar perde a conferência.
- **Sem a lista relida, nada é cadastrado.** Cadastrar às cegas é o que repetia o produto. Prevenir o repetido vale
  mais que o toque a mais: a frase fica, e o "Cadastrar" seguinte, com a internet de volta, confere e segue.
- **Nome e categoria, e só produtos novos.** O mesmo nome com outra categoria é outro produto; o que já existia antes
  da tentativa não é o cadastro sem resposta, mesmo com o mesmo nome. Os produtos criados na mesma tentativa entram
  nos ids de antes da conferência seguinte, para uma linha não adotar o produto que a outra acabou de criar.
- **Uma regra e um gancho só para o grupo e para o Delivery.** Os dois casos são o mesmo (o banco gera o id e a
  resposta se perde), e moram em `src/features/cardapio/`, onde o Delivery já buscava a frase do cadastro.

### Resultado do build do ajuste 3
Um commit só para os pontos 1 a 9, com o ajuste 2 da integração da rodada 298.
- **Testes novos: 35**, 19 nos pontos 1 a 5 (8 da regra, 3 do gancho, 6 do `NovosProdutosInline`, 1 do
  `EditorGruposEscolha` e 1 de `recusaDeAcesso`, fora 2 reescritos) e 16 nos pontos 6 a 9 (no spec da rodada 298).
- `npm run lint`: limpo.
- `npm test`: 758 arquivos e 12345 testes, todos passando, nenhum estourou o tempo. Durante a suíte, os arquivos da
  base de `ModalProduto.jsx` e `fraseDoProdutoDoDelivery.js` ficaram no lugar por alguns segundos, para a segunda
  volta dos testes vistos falhando; depois de restaurados, `src/features/delivery/` rodou de novo sozinho (60
  arquivos e 1017 testes, todos passando), com a versão final dos testes.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste ficou aberto (nenhum foi aberto neste ajuste).

## Segundo ajuste da revisão (base 3f8281cc, ajuste 3 da integração das rodadas 298, 299 e 300)
A revisão independente do 3f8281cc (branch `integ-final-ajuste-b`, sobre `integracao-qa-2412`) pediu um ponto obrigatório e
seis menores. Aqui ficam os do lado do Cadastro de Produtos e do PDV (os menores 1, 3, 5 e 6, na parte do grupo de
escolha); o obrigatório e os menores 2 e 4, e a parte do Delivery dos menores 1 e 6, estão no "Segundo ajuste da
revisão" de `specs/delivery-sem-sobra-do-reteste.md`. Todos foram conferidos no código antes de mexer e se
confirmaram; nenhum discordado. Todos os menores eram baratos e seguros e foram corrigidos, menos uma parte do menor
1 (não regravar a camada do delivery de um produto de outro aparelho), que ficou como resíduo, abaixo. Sem migration
e sem cenário de banco; nada foi lido nem testado em produção, e as migrations 20270412, 20270413 e 20270414 não
foram tocadas.

### O que mudou
- **Menor 1, o que "antes" quer dizer, e o preço na conferência.** Conferido no código: os ids de antes vêm da lista
  que está na memória do aparelho (`products`), e o `CatalogoProvider` diz que os produtos não chegam em tempo real
  (são relidos ao voltar para o app, no máximo uma vez por minuto). Um produto de mesmo nome e categoria cadastrado
  por outro aparelho depois da carga contava como "não existia antes" e era adotado. A frase "Um produto de mesmo
  nome que já existia antes da tentativa não conta" não era verdade com vários aparelhos. Das saídas pedidas, a
  escolhida foi conferir também o preço tentado: `conferirCadastrosSemResposta` recebe o `preco` de cada cadastro sem
  resposta e só aceita um produto com o mesmo preço, em centavos (o banco pode devolver "32.50" para 32.5); sem
  preço, o preço não é conferido. (Corrigido no ajuste 4 da integração: a conta em centavos era em ponto flutuante,
  e o banco arredonda o preço de três casas para o outro lado; agora a tela manda o preço com duas casas, como o banco
  grava, e a regra compara pelo texto decimal, `centavosDoPreco`.) O grupo de escolha (`NovosProdutosInline`) e a janela do produto do Delivery
  mandam o preço que tentaram gravar (o Insumo, 0). O produto do outro aparelho só seria tomado pelo da tentativa com
  o mesmo nome, a mesma categoria e o mesmo preço, cadastrado enquanto este aparelho estava sem resposta (resíduo,
  abaixo). Reler a lista antes da primeira tentativa foi descartado: uma leitura a mais em todo cadastro, que pode
  falhar sozinha, e ainda com o intervalo entre a leitura e o cadastro. O comentário da regra, o `PDV.md`, o
  `DELIVERY.md` e as frases deste spec e do da rodada 298 passaram a dizer que "antes" é a lista deste aparelho.
- **Menor 3, a linha mexida entre as tentativas.** Conferido no código: o `tirarLinhas` achava a linha pelo objeto ou
  pelo nome, e a linha editada é um objeto novo. (1) Com o nome corrigido ("Molho da csa" para "Molho da casa"), o
  produto com o erro de digitação entrava no grupo e um segundo produto era cadastrado. (2) Com a linha tirada, o
  produto entrava no grupo na releitura e o painel fechava sozinho. Agora cada linha tem uma chave que não muda
  quando a pessoa a edita, e cada cadastro sem resposta guarda a chave da sua linha. Na conferência, a linha é achada
  pela chave; se ela foi tirada, por uma linha com o mesmo nome (a pessoa tirou e escreveu de novo); senão, a linha foi
  tirada. (Corrigido no ajuste 4 da integração: a releitura só olhava as linhas com nome, e a linha cujo nome foi
  apagado para reescrever contava como tirada; o produto da linha tirada era esquecido. Agora vale a lista de
  candidatos do ajuste 4.) (1) A linha mudada (nome, preço, categoria ou a chave da cozinha) grava a mudança no
  produto achado (`updateProduct`, como a janela do produto faz) antes de ele entrar no grupo, sem um segundo cadastro. Isso só
  acontece no "Cadastrar": a releitura sozinha não põe no grupo a linha mudada (a pessoa pode estar no meio da
  digitação), e guarda o produto achado para o "Cadastrar" seguinte, que não relê de novo. Se a mudança não é
  gravada, a linha fica, com "O produto já estava cadastrado, mas não deu para salvar a mudança nele. Tente de novo."
  (com mais de um, "N produtos já estavam cadastrados, mas não deu para salvar a mudança neles."; na recusa, a frase
  curta da recusa no lugar de "Tente de novo."), e o "Cadastrar" seguinte tenta de novo, sem cadastrar outro. (2) A
  linha tirada não entra no grupo, nem na releitura nem no "Cadastrar", e o painel não fecha por isso. Como o
  produto existe e ficou fora do grupo, a tela diz: "“Molho da casa” já tinha sido gravado e ficou fora do grupo,
  porque a linha foi tirada. Ele está no Cadastro de Produtos." (com mais de um, "“A” e “B” já tinham sido gravados
  e ficaram fora do grupo, porque as linhas foram tiradas. Eles estão no Cadastro de Produtos."; desde o ajuste 4 da
  integração, a frase continua com como pô-lo no grupo, e o produto continua lembrado). A frase de sem
  resposta conta só os cadastros que ainda têm a linha no painel. As frases são funções puras em `recusaDeAcesso.js`
  (`jaCadastradosSemAjuste` e `gravadosForaDoGrupo`), ao lado de `semRespostaNoProdutoDoGrupo`.
- **Menor 6, no grupo de escolha, o "Cadastrar" com a releitura falhando responde.** Conferido no código: o
  "Cadastrar" voltava sem nada mudar na tela, e a frase continuava a de sem internet, também com o acesso recusado. Agora
  `conferenciaQueFalhouNoGrupo` (`recusaDeAcesso.js`) dá a frase: sem internet, "Ainda sem internet." seguida da
  frase de sem resposta; na recusa de acesso ou da mensalidade, "Não deu para conferir se o cadastro foi gravado." e
  a frase curta da recusa ("Seu acesso pode ter mudado: saia do sistema e entre de novo." ou a da mensalidade), sem
  falar de internet; no resto, "Não deu para conferir se o cadastro foi gravado. Toque em Cadastrar de novo." O
  "Cadastrar" seguinte tira a frase, e a releitura da volta da internet também, quando ainda há uma esperando. "Nada foi
  gravado" não aparece: o cadastro sem resposta pode ter sido gravado. A parte do Delivery está no spec da rodada 298.
- **Menor 5, o texto do aviso de acesso no `PDV.md`.** Conferido: o `PDV.md` dizia "Fica sempre inteiro na tela, com o
  "Entendi" livre.", a Decisão do ajuste 2 diz que embaixo da impressora "o Entendi pode ficar coberto", e a regra
  (`lugarDoAvisoDeAcesso`) só diminui a área embaixo dos avisos que moram por cima, sem proteger o "Entendi". O
  `PDV.md` passou a dizer: "Fica inteiro na tela." e, depois dos casos das telas pequenas, que só quando não há lugar
  fora do aviso da impressora ou do indicador de rede ele fica o mínimo possível embaixo deles, e ali pode ficar
  escondido: em 320x568, com o pedido, a versão nova e a impressora, a frase fica embaixo do aviso da impressora e só o
  "Entendi" fica à vista (medido; a regra não garante o "Entendi" livre nesse caso). A frase do "O que mudou" do
  ajuste 3 (ponto 3) que repetia o "sempre ... com o Entendi livre" ganhou a correção. O comentário de
  `lugarDoAvisoDeAcesso.js` ainda diz "nunca embaixo de um aviso que mora por cima dele" antes de dizer a exceção; o
  arquivo é de `src/features/usuarios/`, fora do território, e não mudou. Os manuais não citam essa frase (procurado
  em `src/features/manuais/conteudo/*.js`) e não mudaram.

### Arquivos do segundo ajuste da revisão (lado do Cadastro de Produtos)
- `src/features/cardapio/regras/cadastroSemResposta.js` e `.test.js` (o preço).
- `src/features/cardapio/regras/recusaDeAcesso.js` e `.test.js` (as três frases novas).
- `src/features/cardapio/desktop/NovosProdutosInline.jsx` e `.test.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` e este spec.

### Critérios de aceite do segundo ajuste da revisão
43. **Um produto de mesmo nome e categoria e outro preço não é tomado pelo cadastro sem resposta; o preço bate em
    centavos como o banco arredonda o numeric(12,2) (meio para longe do zero, sobre o texto decimal), como número ou
    texto, também o de três casas (1.005 e 1.01, 32.995 e 33.00, 2.135 e 2.14); a tela manda o preço com duas casas,
    e é esse o preço tentado; sem preço, não é conferido.** **Prova:** `cadastroSemResposta.test.js` (3 testes do
    segundo ajuste e 3 do ajuste 4 da integração, os de três casas), `arredondarPreco.test.js` (18 testes, ajuste 4) e
    `NovosProdutosInline.test.jsx`, "o produto de mesmo nome e outro preço, cadastrado por outro aparelho depois da
    carga, não é tomado pelo cadastro sem resposta" e o bloco "o preço de três casas" (4 testes, ajuste 4).
    (Corrigido no ajuste 4 da integração: a conta em centavos era em ponto flutuante, e no preço de três casas o
    produto gravado não batia e era cadastrado outro.)
44. **O nome corrigido entre as tentativas é gravado no produto achado, sem um segundo cadastro, só no "Cadastrar";
    a mudança que não é gravada deixa a linha, com a frase, e o "Cadastrar" seguinte não cadastra outro.** **Prova:**
    `NovosProdutosInline.test.jsx`, o bloco "a linha mexida entre as tentativas" (os três testes do nome corrigido).
45. **A linha tirada não entra no grupo, nem na releitura nem no "Cadastrar", o painel não fecha por isso, e a tela
    diz que o produto ficou fora do grupo e como pô-lo nele; o produto continua lembrado, e a linha escrita de novo com
    o mesmo nome (o tentado, o gravado ou o que a linha tinha quando foi tirada), antes ou depois da releitura e antes
    ou depois de um "Cadastrar" de outra linha, o põe no grupo sem um segundo cadastro. A linha cujo nome foi apagado
    para reescrever não conta como tirada.** **Prova:** o mesmo bloco (três testes, com a frase nova; o da linha
    escrita de novo antes da releitura passa antes e depois e prende o que não pode mudar) e o bloco "o produto gravado
    sem resposta não é esquecido" (5 testes, ajuste 4 da integração). (Corrigido no ajuste 4 da integração: o critério
    dizia que a linha escrita de novo continuava achando o produto, e isso só valia antes da releitura; depois dela,
    ou depois de outro "Cadastrar", o produto tinha sido esquecido e era cadastrado de novo. Corrigido no ajuste 5 da
    integração: a linha escrita de novo perdia o produto quando o nome era corrigido depois, e cadastrava um segundo;
    ela passava a ser a do produto. Desfeito no ajuste 6 da integração, por decisão do integrador: a linha escrita de
    novo fica ligada ao produto só enquanto o nome é igual, e com o nome corrigido o "Cadastrar" cadastra outro
    produto e deixa o gravado fora do grupo, com a frase; critérios 57, 61 e 62.)
46. **O "Cadastrar" com a releitura falhando responde: "Ainda sem internet." sem internet, e a frase da recusa, sem
    falar de internet, com o acesso recusado.** **Prova:** `NovosProdutosInline.test.jsx`, "o Cadastrar seguinte ainda
    sem internet não chama o cadastro de novo" (reescrito) e "a releitura recusada pelo acesso no Cadastrar";
    `recusaDeAcesso.test.js`, o bloco "as frases do produto novo do grupo de escolha depois do cadastro sem resposta"
    (5 testes).
47. **O `PDV.md` diz a regra do aviso de acesso como ela é, com o caso de 320x568.** **Prova:** leitura;
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do segundo ajuste da revisão
Os testes foram escritos antes do código; "antes" é o 3f8281cc (o commit revisado, base deste ajuste). Saídas em
`/tmp/claude-0/s/870365890291/scratchpad/ajb2/`; nenhum `git stash`.
- `cadastroSemResposta.test.js` (`vermelho-cadastro-preco.txt`): o do outro preço falhou ("expected [ { pendente,
  produto } ] to deeply equal []", o produto do outro aparelho adotado); os dois outros passam antes e prendem o que
  não pode mudar (o preço como texto e sem preço).
- `NovosProdutosInline.test.jsx` (`vermelho-novos.txt`, o componente do 3f8281cc): 8 falhas, pelo motivo certo: o
  cadastro chamado 2 vezes, e não 1, com o nome corrigido; o `onCriados` chamado sozinho na releitura com o nome
  corrigido; o produto da linha tirada entregue na releitura (`onCriados` chamado) e no "Cadastrar" (`[p9, p12]`, e
  não `[p12]`); o cadastro chamado 1 vez, e não 2, com o produto de outro preço; e as frases novas ausentes ("Ainda sem
  internet.", a da recusa na releitura e a do produto que não deu para ajustar, que no 3f8281cc era cadastrado de
  novo). Passa antes o da linha tirada e escrita de novo, que é guarda.
- `recusaDeAcesso.test.js` (`vermelho-frases-grupo.txt`): os 5 novos falham na importação das funções novas
  ("conferenciaQueFalhouNoGrupo is not a function").

### Decisões do segundo ajuste da revisão
- **O preço, e não outra leitura.** O preço tentado é conhecido pela tela e fecha a porta para quase todo produto do
  outro aparelho sem custo nenhum; reler antes de cada cadastro custaria uma leitura que pode falhar sozinha e ainda
  deixaria um intervalo.
- **A chave da linha, e o nome só quando a linha saiu.** A chave reconhece a linha editada; o nome cobre quem tira a
  linha e escreve de novo, que sem ele cadastraria um repetido. (No ajuste 4 da integração, o nome vale também antes
  da linha da tentativa que está sem nome, e conta também o nome que a linha tinha quando foi tirada. No ajuste 5 da
  integração, a linha casada pelo nome recebia a chave na primeira edição, e daí seguia a regra da linha da tentativa;
  o ajuste 6 desfez isso: a linha casada pelo nome não recebe a chave na edição, e fica ligada só enquanto o nome é
  igual. A exceção, que já existia no 323ca85b, é o ajuste recusado no "Cadastrar", nos resíduos do ajuste 6.)
- **A mudança da linha espera o "Cadastrar".** Gravar sozinho na releitura poderia gravar um nome pela metade; o
  toque é a confirmação de que a linha está pronta.
- **A linha tirada não some calada, e o produto dela não é esquecido.** O produto pode ter sido gravado; dizer onde
  ele está evita o repetido depois, principalmente no Insumo, que a busca do grupo não mostra. (Corrigido no ajuste 4
  da integração: a tela dizia onde ele estava, mas o esquecia, e o nome escrito de novo cadastrava um repetido; a linha
  cujo nome foi apagado contava como tirada, com a frase falsa. Agora o produto fica na lista de candidatos até entrar
  no grupo ou o painel ser fechado, e a frase diz como pô-lo no grupo.)

### Por que a tela continua intuitiva
- A pessoa corrige o nome e toca em "Cadastrar", como faria sem a falha: a tela acerta o produto que já existia, sem
  pedir nada a mais.
- O toque em "Cadastrar" sempre tem resposta: "Ainda sem internet." ou o que resolve.
- A linha tirada não volta sozinha para o grupo, e a tela diz onde o produto gravado ficou.

### Resultado do build do segundo ajuste da revisão
Um commit só com o lado do Delivery (no spec da rodada 298).
- **Testes novos: 25**, 16 deste lado (3 em `cadastroSemResposta.test.js`, 5 em `recusaDeAcesso.test.js` e 8 em
  `NovosProdutosInline.test.jsx`, fora 1 reescrito) e 9 do lado do Delivery (no spec da rodada 298).
- `npm run lint`: limpo.
- `npm test`: 758 arquivos e 12370 testes, todos passando, nenhum estourou o tempo e nenhum erro solto.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste.

## Ajuste 4 da integração (base c75a893d, último ajuste da integração das rodadas 298, 299 e 300)
A revisão independente do c75a893d (branch `integracao-qa-2412`) aprovou o commit e apontou dois pontos menores, os
dois capazes de duplicar produto e os dois regressão do próprio c75a893d. O ponto 1 (o produto gravado sem resposta
que o grupo de escolha esquecia) fica aqui; o ponto 2 (o preço de três casas) está no "Ajuste 3 da integração" de
`specs/delivery-sem-sobra-do-reteste.md`, e a parte dele no grupo de escolha também aqui, no critério 43 corrigido e
no critério 52. Os dois foram conferidos no código antes de mexer e se confirmaram; nenhum discordado. Sem migration e
sem cenário de banco; nada foi lido nem testado em produção, e as migrations 20270412, 20270413 e 20270414 não foram
tocadas. Um Postgres 16 descartável (porta 55507, desligado e apagado no fim) serviu só para conferir o arredondamento
do preço (ponto 2).

### O que mudou
- **Ponto 1, o produto gravado sem resposta não é mais esquecido.** Conferido no código do c75a893d: a releitura
  (`conferirDepoisDaReleitura`) casava os cadastros sem resposta só com as linhas que tinham nome
  (`linhasAgora.filter((l) => l.nome.trim())`), então a linha cujo nome a pessoa apagou para reescrever contava como
  tirada: o cadastro saía de `semResposta`, o produto não ficava guardado em lugar nenhum, só o nome ia para
  `foraDoGrupo`, e o "Cadastrar" zerava `foraDoGrupo`. O "Cadastrar" também tirava de `jaCadastrados` o produto cuja
  chave saiu, sem casá-lo pelo nome com uma linha nova. As três sequências da revisão, refeitas nos testes, com o
  Insumo "Molho da casa" sem resposta: (a) o nome apagado, a releitura com o campo vazio, a frase falsa ("já tinha
  sido gravado e ficou fora do grupo, porque a linha foi tirada", com a linha lá) e o mesmo nome escrito de novo: o
  cadastro chamado 2 vezes e o grupo com o produto novo, com o gravado solto (no 3f8281cc a mesma sequência punha o
  gravado no grupo, sem duplicar); (b) a linha tirada, a releitura e o mesmo nome escrito de novo (o único jeito de pôr
  no grupo um Insumo, que a busca do grupo não mostra): 2 cadastros; (c) o nome corrigido, guardado pela releitura,
  com a linha tirada e escrita de novo com o nome corrigido: 2 cadastros, e a frase citando "Molho da csa" como fora.
  **O desenho pedido, com dois ajustes.** Os três guardados soltos (`semResposta`, `jaCadastrados` e `foraDoGrupo`, e
  o `aviso`) viraram uma lista só de candidatos no `NovosProdutosInline`: cada candidato é o produto tentado sem
  resposta, com a chave da linha, o nome, a categoria e o preço tentados (o preço com duas casas, ponto 2), os ids da
  lista deste aparelho antes da tentativa, o nome que a linha tinha quando foi tirada, e o produto quando a lista
  relida o acha. Um candidato só sai da lista quando entra no grupo, quando a pessoa fecha o painel ("Cancelar",
  depois de a frase dizer onde ele está), ou quando a lista relida no "Cadastrar" mostra que ele não foi gravado (aí a
  linha dele é cadastrada como as outras, como já era). Cada linha é casada com um candidato, cada uma servindo a um
  só, nesta ordem: a linha da tentativa (pela chave) com nome; uma linha com o nome tentado, o nome gravado ou o nome
  que a linha tinha quando foi tirada; a linha da tentativa sem nome (o nome apagado para reescrever, que não conta
  mais como tirada). Sem nenhuma, a linha foi tirada. A releitura só põe sozinho no grupo o produto achado cuja linha
  da tentativa está como foi tentada; o resto espera o "Cadastrar". O "Cadastrar" casa cada linha com nome antes de
  chamar o cadastro: achando um candidato com o produto, usa o produto achado (com `updateProduct` se a linha mudou de
  nome, preço, categoria ou cozinha) em vez de cadastrar outro. A linha sem nome de um produto achado fica no painel
  depois do "Cadastrar" das outras linhas, e o painel não fecha enquanto houver candidato; o produto da linha tirada
  continua lembrado, e o painel fica aberto, vazio, com a frase. (Corrigido no ajuste 5 da integração: o candidato
  sem produto e sem linha, que a releitura não achou, não tem frase e não segura o painel aberto; o painel fecha com
  ele, critério 56.) A conferência na lista relida
  (`conferirCadastrosSemResposta`) ganhou os ids de antes por cadastro (`pendente.idsAntes`) e os ids já tomados por
  outro candidato (`tomados`), para o produto de um candidato não servir a outro.
  **A frase diz só o que é verdade em cada caso.** Sem resposta e com a linha no painel (também a sem nome): a frase
  de sempre ("Sem internet, não deu para saber se o cadastro foi gravado. ..."). Achado, com a linha mudada: "“Molho
  da csa” já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir." (com mais de
  um, "já foram gravados ... para eles entrarem no grupo como estão nas linhas"). Achado, com a linha sem nome:
  "“Molho da casa” já foi gravado: escreva o nome na linha e toque em Cadastrar para ele entrar no grupo, sem
  repetir." Achado, com a linha tirada: a frase do segundo ajuste, com uma frase a mais, "Para pô-lo no grupo, escreva
  o nome de novo numa linha e toque em Cadastrar: ele entra sem repetir." (com mais de um, "Para pô-los no grupo,
  escreva os nomes de novo nas linhas e toque em Cadastrar: eles entram sem repetir."). Sem resposta e com a linha
  tirada: nenhuma frase, como antes, até ele ser achado. O produto que não deu para ajustar tem só a frase do segundo
  ajuste ("O produto já estava cadastrado, mas não deu para salvar a mudança nele."). As frases novas são funções puras
  em `recusaDeAcesso.js` (`gravadosEsperandoOCadastrar`, e `gravadosForaDoGrupo` com a frase a mais).
  **Os dois ajustes ao desenho sugerido.** (1) A linha escrita de novo é casada pelo nome só, e não pelo nome, a
  categoria e o preço: todas as linhas do painel têm a mesma categoria, e quem tira a linha e escreve o mesmo nome com
  outro preço quer o mesmo produto com o preço novo; casar também pelo preço cadastraria um repetido, que é o que o
  ajuste quer evitar. A diferença de preço ou de categoria vira `updateProduct`, como na linha da tentativa. O produto
  de outro aparelho já é barrado antes, na conferência da lista relida, pelo nome, a categoria e o preço tentados. (2)
  O descarte é fechar o painel, sem um botão a mais: a frase diz onde o produto está e como pô-lo no grupo, e o
  "Cancelar" já é o gesto de quem não quer mais nada do painel.
- **Ponto 2, no grupo de escolha.** O preço de cada linha vai para o cadastro com duas casas, arredondado como o banco
  grava (`arredondarPreco`, ponto 2 no spec da rodada 298), e é esse o preço tentado do candidato; a mudança de preço
  na linha é conferida pelos mesmos centavos. O preço que arredonda para zero ("0.004") conta como sem preço, e o
  "Cadastrar" do produto de cardápio fica desligado com "Falta o preço de algum produto", como no preço vazio.

### Arquivos do ajuste 4
- `src/features/cardapio/desktop/NovosProdutosInline.jsx` e `.test.jsx` (pontos 1 e 2).
- `src/features/cardapio/regras/recusaDeAcesso.js` e `.test.js` (as frases).
- `src/features/cardapio/regras/cadastroSemResposta.js` e `.test.js` (os ids de antes por cadastro, os tomados e o
  preço pelo texto decimal).
- `src/features/cardapio/regras/arredondarPreco.js` e `.test.js` (novos, ponto 2).
- `src/features/delivery/desktop/ModalProduto.jsx` e `.test.jsx` (ponto 2, no spec da rodada 298).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`, este spec e o da rodada 298.

### Critérios de aceite do ajuste 4
48. **A linha cujo nome foi apagado para reescrever não conta como tirada (sequência a).** A releitura que acha o
    produto não diz que a linha foi tirada, diz que ele já foi gravado e manda escrever o nome; o mesmo nome escrito de
    novo põe o produto achado no grupo, sem um segundo cadastro e sem `updateProduct`, e o painel fecha. **Prova:**
    `NovosProdutosInline.test.jsx`, "(a) o nome apagado para reescrever: ...".
49. **A linha tirada e escrita de novo depois da releitura acha o produto lembrado (sequência b), também com o nome
    corrigido (sequência c).** Com o mesmo nome, o produto entra no grupo sem um segundo cadastro, e a frase de fora do
    grupo some quando o nome é escrito; com o nome corrigido, guardado pela releitura, o produto é renomeado
    (`updateProduct("p9", { name: "Molho da casa" })`) e entra no grupo, e a tela não cita "Molho da csa" como fora.
    **Prova:** `NovosProdutosInline.test.jsx`, "(b) ..." e "(c) ...".
50. **O produto lembrado não é esquecido por um "Cadastrar" de outra linha.** O produto da linha tirada continua
    lembrado depois do "Cadastrar" de outra linha, e o nome escrito de novo o põe no grupo sem um segundo cadastro; a
    linha sem nome de um produto achado fica no painel depois do "Cadastrar" das outras, o painel não fecha, e o nome
    escrito nela o põe no grupo. **Prova:** `NovosProdutosInline.test.jsx`, "a linha tirada, depois de um Cadastrar de
    outra linha: ..." e "a linha sem nome do produto achado fica no painel ...".
51. **As frases dizem o que é verdade em cada caso.** **Prova:** `recusaDeAcesso.test.js`, "o produto gravado de uma
    linha tirada: diz que ficou fora do grupo, onde está e como pô-lo no grupo" (reescrito), "o produto gravado cuja
    linha mudou: ..." e "o produto gravado cuja linha está sem nome: ..." (2 novos); e os testes de frase de
    `NovosProdutosInline.test.jsx`. Os testes dos ajustes anteriores continuam passando (o nome corrigido, a linha
    tirada, o Insumo, o outro aparelho, a releitura recusada), dois deles com a frase de fora do grupo nova.
52. **No grupo de escolha, o preço de três casas vai com duas casas, como o banco grava, e o produto gravado sem
    resposta é achado (ponto 2); o preço que arredonda para zero não deixa cadastrar o produto de cardápio.**
    **Prova:** `NovosProdutosInline.test.jsx`, o bloco "o preço de três casas" (3 testes com 1.005, 32.995 e 2.135, e 1
    do zero); a regra no critério 43.
53. **A conferência na lista relida aceita os ids de antes de cada cadastro e não dá a um cadastro o produto que outro
    já tomou.** **Prova:** `cadastroSemResposta.test.js`, os 2 testes novos do ajuste 4.
54. **O spec e o `PDV.md` dizem a regra de agora** (o critério 43, o 45, a Decisão da linha tirada, o "O que mudou" do
    segundo ajuste e o resíduo do painel cancelado corrigidos). **Prova:** leitura; `travessaoGuard.test.js` e
    `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do ajuste 4
Os testes foram escritos antes do código, com o código do c75a893d no lugar. Para a prova final, com os testes já na
forma de agora, a minha versão de `NovosProdutosInline.jsx`, `cadastroSemResposta.js`, `recusaDeAcesso.js` e
`ModalProduto.jsx` foi guardada fora do repositório, a do c75a893d foi posta com `git show c75a893d:<arquivo>`,
`arredondarPreco.js` saiu (não existe no c75a893d), os testes rodaram e a minha versão voltou (conferida com `cmp`);
nenhum `git stash`. Saídas em `/tmp/claude-0/s/870365890291/scratchpad/aj4/` (`vermelho-final.txt`, a rodada com os 5
arquivos de teste: 23 falhas e o arquivo da regra nova sem importar; `vermelho-ponto1-comportamento.txt`, só o bloco do
ponto 1).
- Ponto 1, pelo motivo certo: (a) a frase "ficou fora do grupo" na tela com a linha lá, e o grupo recebendo `[p12]` (o
  segundo cadastro) e não `[p9]`; (b) a frase de fora do grupo que não some com o nome escrito de novo, e o grupo com
  `[p12]`; (c) a frase do produto que espera o "Cadastrar" ausente e o cadastro chamado 2 vezes, e não 1; o produto da
  linha tirada depois de outro "Cadastrar": o grupo com `[p12]`, e não `[p9]`; a linha sem nome: o painel fechado
  (`onCancelar` chamado 1 vez) com o produto achado esquecido. As frases do componente e de `recusaDeAcesso.test.js`
  falham pela frase nova ("gravadosEsperandoOCadastrar is not a function" e a frase de fora do grupo sem a frase a
  mais), e os dois testes da linha tirada do segundo ajuste falham só pela frase nova.
- Ponto 2 no grupo de escolha: com 1.005, 32.995 e 2.135, o grupo recebeu `[p70]` (o segundo cadastro) e não `[p7]`; o
  "Cadastrar" com "0.004" ficou ligado. Na regra, o produto de três casas não foi achado ("expected [] to deeply equal
  [ 8 ]"), e os ids de antes por cadastro e os tomados não eram lidos.
- `arredondarPreco.test.js` é de módulo novo e falha na importação sem ele.

### Decisões do ajuste 4
- **Uma lista só, e o produto sai dela só resolvido.** Cada guardado solto esquecia o produto num caso; com uma lista
  só, não há caso em que o produto achado fique sem dono. O "não gravado" da lista relida no "Cadastrar" também
  resolve: o produto não existe, e a linha é cadastrada.
- **O nome antes da linha sem nome.** Quem apaga o nome e escreve o mesmo nome numa linha nova teria o produto preso à
  linha vazia, e a linha nova cadastraria outro; pelo nome primeiro, a linha nova acha o produto.
- **A linha escrita de novo espera o "Cadastrar".** Como a linha mudada: a pessoa pode estar no meio da digitação, e
  um nome parecido com o começo de outro não deve pôr nada no grupo sozinho. A regra de agora (ajuste 6 da integração,
  que desfez a passagem da chave do ajuste 5): só a linha da tentativa, pela chave, põe o produto no grupo na
  releitura, e só se está como foi tentada; a linha escrita de novo é casada pelo nome e nunca entra no grupo sozinha,
  nem com o nome igual ao gravado ("Coca " a caminho de "Coca zero"). Ela fica ligada ao produto só enquanto o nome é
  igual (o tentado, o gravado ou o que a linha tinha quando foi tirada): o "Cadastrar" com o nome igual põe o produto
  no grupo, gravando nele o preço mudado; com o nome mudado para outro, a ligação se perde, o "Cadastrar" cadastra a
  linha como um produto novo, e o gravado fica fora do grupo, com a frase.
- **O preço com duas casas na tela, e não só na conferência.** Mandar o preço já arredondado faz o banco gravar
  exatamente o preço tentado, qualquer que seja o arredondamento; a conferência pelo texto decimal cobre também o
  preço que chegar de outro jeito.

### Por que a tela continua intuitiva
- Apagar o nome para reescrever, ou tirar a linha e escrever de novo, é o que a pessoa faria sem a falha: a tela acha o
  produto gravado e não cadastra outro.
- Cada frase diz o que aconteceu e o próximo passo: já gravado e o "Cadastrar" o põe no grupo; ficou fora e como
  pô-lo de volta.

### Resultado do build do ajuste 4
Um commit só com o ajuste 3 da integração do spec da rodada 298.
- **Testes novos: 38.** 34 registrados aqui (18 em `arredondarPreco.test.js`, 5 em `cadastroSemResposta.test.js`, 2 em
  `recusaDeAcesso.test.js` e 9 em `NovosProdutosInline.test.jsx`, fora 3 reescritos só pela frase de fora do grupo nova)
  e 4 em `ModalProduto.test.jsx` (no spec da rodada 298).
- `npm run lint`: limpo.
- `npm test`: 759 arquivos e 12408 testes; 12407 passaram, e 1 estourou o tempo de 5 s com a máquina carregada (carga
  perto de 10 em 4 núcleos, com outras sessões): `manuaisRotulosGuard.test.js`, "todo rótulo entre aspas curvas de um
  manual aparece num texto de tela de src/" (5588 ms). Rodado de novo sozinho, junto com `travessaoGuard.test.js` e
  `emojiGuard.test.js` (depois dos specs e dos docs escritos), passou: 3 arquivos e 16 testes.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco de cenários: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção. O Postgres
  descartável da conferência do preço (porta 55507, em `/var/lib/postgresql/gm-aj-r300-preco`) foi desligado e
  apagado.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste.

## Ajuste 5 da integração (base 323ca85b, ajuste da revisão do e52815b9)
Último ajuste da integração das rodadas 298, 299 e 300 (branch `integracao-qa-2412`, commit 323ca85b, que já tem a
`main` de 25/12 junta e o e52815b9). A revisão independente do e52815b9 aprovou o commit com quatro pontos menores. Os
pontos 1 a 3 (o produto gravado sem resposta no grupo de escolha) ficam aqui, e a parte do ponto 4 (o preço grande
demais) no grupo de escolha também; a parte do ponto 4 na janela do produto do Delivery está no "Ajuste 4 da
integração" de `specs/delivery-sem-sobra-do-reteste.md`. Os quatro foram conferidos no código antes de mexer e se
confirmaram; nenhum discordado. Sem migration e sem cenário de banco; nada foi lido nem testado em produção, e as
migrations 20270412, 20270413 e 20270430 desta branch e 20270420, 20270421 e 20270428 da `main` não foram tocadas.

**O limite deste ajuste.** A lista de candidatos do `NovosProdutosInline` não foi redesenhada: cada ponto teve a
correção mínima que pedia, com o teste da sequência da revisão visto falhando antes. A lógica do produto gravado sem
resposta já passou por quatro ajustes, e cada um achou um caso raro novo. O conserto de vez é o banco dizer quem
cadastrou o produto (uma coluna de quem criou, ou o id gerado pelo app, com migration, numa rodada própria): é a
TD093 de `docs/09_BACKLOG/tech-debt.md`. Os casos raros achados neste ajuste além dos quatro não foram corrigidos e
estão nos resíduos do fim desta seção, apontando para a TD093.

### O que mudou
- **Ponto 1, o produto que a releitura pôs no grupo não serve de novo a outro candidato** (regressão do e52815b9).
  Conferido no código: no c75a893d, a releitura (`conferirDepoisDaReleitura`) juntava o id achado aos ids de antes de
  quem ficava sem resposta; no e52815b9 a proteção era só o `tomados` de `acharOsGravados`, que conta só os candidatos
  que continuam na lista, e o candidato que entra no grupo sai dela. Sequência da revisão (sonda S11), refeita no
  teste: duas linhas "Coca lata" a R$ 8, as duas sem resposta, só uma gravada (p7); a releitura pôs p7 no grupo; o
  "Cadastrar" da segunda linha releu, adotou p7 de novo e chamou `onCriados([p7])` pela segunda vez. O `addVarios` do
  `EditorGruposEscolha` não tira repetidos: o grupo ficava com duas opções do mesmo produto, e o segundo produto
  digitado não era cadastrado (no c75a893d a mesma sequência cadastrava o segundo). **A correção:** o painel guarda os
  ids que já entregou ao grupo (`entregues`, pela releitura e pelo "Cadastrar"), e `acharOsGravados` os soma ao
  `tomados`. Agora o "Cadastrar" da segunda linha relê, não acha produto livre, e cadastra o segundo (n21).
- **Ponto 2, o candidato sem produto e sem linha não segura o painel aberto** (regressão de tela do e52815b9).
  Conferido no código: com `ficam` não vazio, a releitura trocava o fechar do painel por uma linha vazia, mas o
  candidato sem produto e sem linha não tem frase, e nenhuma releitura vem depois. Sequência da revisão (sonda S1),
  refeita no teste: duas linhas de Insumo sem resposta, "Maionese verde" tirada e não gravada, "Molho da casa" achada
  (pA): `onCriados([pA])`, o painel aberto com uma linha vazia e sem texto (no c75a893d o painel fechava). **A
  correção** (a segunda das duas pedidas): esse candidato não conta para manter o painel aberto. Só o seguram o
  candidato com produto (a frase de fora do grupo) e o que tem linha. Ele continua lembrado enquanto o painel estiver
  aberto por outro motivo, como no c75a893d: o "Cadastrar" seguinte relê para ele antes de cadastrar, e, se a pessoa
  escrever o nome de novo, a frase de sem resposta volta. A primeira correção pedida (tirá-lo da lista logo depois da
  releitura) também resolvia o S1, mas desfazia a regra de que o não achado espera a releitura do "Cadastrar" (a da
  volta da internet pode vir antes de o banco terminar de gravar).
- **Ponto 3, a linha casada pelo nome acompanha a edição** (já existia no c75a893d, pode duplicar produto).
  Conferido no código: a linha da tentativa, ligada pela chave, continua ligada depois de mudar o nome; a linha nova
  ligada pelo nome (segundo passo de `casarComAsLinhas`) perdia a ligação assim que o nome mudava, e a frase da tela
  convida a editar ("toque em Cadastrar para ele entrar no grupo como está na linha"). Sequências da revisão,
  refeitas nos testes, com o Insumo "Molho da csa" sem resposta: S2 (depois da releitura: a linha tirada, "Molho da
  csa" escrito de novo e corrigido para "Molho da casa"): o cadastro chamado 2 vezes, um produto novo, e p9 "Molho da
  csa" fora do grupo; S12 (antes da releitura, a mesma sequência): com o nome corrigido a frase de sem resposta sumia e
  o "Cadastrar" cadastrava o segundo produto sem aviso. **A correção:** na edição da linha (`alterar`), a linha que está
  casada com um candidato pelo nome passa a chave dela para o candidato, como o "Cadastrar" já fazia quando o ajuste
  falha (`c.chave = linha.chave`). A edição seguinte segue a regra da linha da tentativa: o "Cadastrar" grava o nome
  corrigido no produto achado (`updateProduct("p9", { name: "Molho da casa" })`) e o põe no grupo, sem cadastrar
  outro, e a frase continua dizendo o que é verdade enquanto a pessoa corrige. **Desfeito no ajuste 6 da integração**
  (decisão do integrador, depois da revisão do 734fac2a): com a chave passada na primeira tecla, a linha nova a caminho
  de outro nome que começa igual entrava no grupo sozinha na releitura e fechava o painel, e a linha que teve o nome do
  candidato e depois foi editada para outro nome renomeava o produto gravado no "Cadastrar". A linha casada pelo nome
  voltou ao comportamento do 323ca85b, e S2 e S12 documentam o resíduo (ver o ajuste 6).
- **Ponto 4, no grupo de escolha, o preço grande demais não deixa cadastrar e diz o que fazer** (já existia).
  Conferido no código: `centavosDoPreco` dá infinito de propósito para a entrada grande demais ("99999999999999999",
  "1e300"), mas o `semPreco` só conferia "maior que zero"; o preço passava, ia `Infinity` no JSON (vira `null`) e o
  banco recusava pelo NOT NULL, com "Não deu para cadastrar este produto. Tente de novo.", que não resolve. O que é
  finito e passa de numeric(12,2) ("10000000000", ou "9999999999.995", que o banco arredonda para 10000000000.00)
  também chegava ao banco, recusado com 22003 e a mesma frase. **A correção:** o `semPreco` exige
  `Number.isFinite(arredondarPreco(...))` junto com o maior que zero, e o preço que não cabe no banco
  (`precoGrandeDemais`, função pura nova em `arredondarPreco.js`: mais de 999999999999 centavos depois de arredondado
  como o banco arredonda) desliga o "Cadastrar" e mostra, na área de aviso do painel e no título do botão, "O preço de
  “Coca lata” é grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99. Confira o preço digitado." (a mesma
  ideia da frase do 22003 da rodada 300, "um número é grande demais", dizendo qual produto e o maior que cabe). No
  Insumo, sem preço de venda, o preço que ficou no campo escondido não conta. "1e400" não chega à tela: o próprio
  campo de número esvazia o valor que não é finito (visto no jsdom, que segue a regra de saneamento do campo de
  número), e o "Cadastrar" fica desligado como no preço vazio.

### Arquivos do ajuste 5
- `src/features/cardapio/desktop/NovosProdutosInline.jsx` e `.test.jsx` (pontos 1 a 4).
- `src/features/cardapio/regras/arredondarPreco.js` e `.test.js` (ponto 4: `precoGrandeDemais` e
  `fraseDoPrecoGrandeDemais`).
- `src/features/delivery/desktop/ModalProduto.jsx` e `.test.jsx` (ponto 4, no spec da rodada 298).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`, este spec e o da rodada 298.
  `cadastroSemResposta.js`, `recusaDeAcesso.js` e `fraseDoProdutoDoDelivery.js` não mudaram: o `tomados` já existia,
  e nenhuma frase de lá fala do preço grande demais.

### Critérios de aceite do ajuste 5
55. **O produto que entrou no grupo pela releitura não é entregue de novo nem serve a outro candidato da mesma
    tentativa (sonda S11).** Com duas linhas iguais sem resposta e só uma gravada, a releitura põe a gravada no grupo
    (`onCriados([p7])`), e o "Cadastrar" da outra cadastra um produto (`onCriados([n21])`, o cadastro chamado 3 vezes)
    e fecha o painel. **Prova:** `NovosProdutosInline.test.jsx`, "S11: duas linhas iguais sem resposta e só uma
    gravada: ...".
56. **O candidato sem produto e sem linha não segura o painel aberto (sonda S1).** Com a linha de "Maionese verde"
    tirada e não achada e "Molho da casa" achada, a releitura põe "Molho da casa" no grupo e o painel fecha, sem um
    cadastro a mais. **Prova:** `NovosProdutosInline.test.jsx`, "S1: a linha tirada que a releitura não achou não
    segura o painel aberto: ...".
57. **(Reescrito no ajuste 6 da integração: o ajuste 5 dizia que a linha escrita de novo e corrigida continuava sendo
    a do produto gravado, e o "Cadastrar" o renomeava; isso foi desfeito.)** A linha escrita de novo com o nome do
    candidato e depois corrigida perde a ligação pelo nome, antes e depois da releitura (sondas S2 e S12, resíduo da
    TD093): o "Cadastrar" cadastra a linha como um produto novo (`onCriados([n21])`, o cadastro chamado 2 vezes,
    `updateProduct` não chamado), e o gravado fica fora do grupo, com o painel aberto, uma linha vazia e a frase de
    fora do grupo. O que a tela mostra em cada momento está no critério 62. **Prova:** `NovosProdutosInline.test.jsx`,
    "S2 (resíduo, TD093): ..." e "S12 (resíduo, TD093): ...".
58. **No grupo de escolha, o preço que não cabe no banco não deixa cadastrar, e a tela diz qual produto, o maior preço
    e o que fazer; o maior preço que cabe passa; no Insumo, não conta.** **Prova:** `NovosProdutosInline.test.jsx`, o
    bloco "o preço grande demais" (4 testes com "99999999999999999", "1e300", "10000000000" e "9999999999.995", o do
    maior preço, R$ 9.999.999.999,99, e o do Insumo), e `arredondarPreco.test.js`, o bloco "precoGrandeDemais e a frase
    dele" (16 testes).
59. **Os testes dos ajustes anteriores continuam passando**, com o desenho da lista de candidatos intacto (a linha da
    tentativa, a linha tirada e escrita de novo, o nome apagado, o outro aparelho, o preço de três casas). **Prova:**
    `NovosProdutosInline.test.jsx` inteiro na suíte.
60. **O spec e o `PDV.md` dizem a regra de agora** (os critérios 38 e 45, o "O que mudou" do ajuste 4, a Decisão da
    chave da linha e o resíduo do outro aparelho, com a TD093). **Prova:** leitura; `travessaoGuard.test.js` e
    `emojiGuard.test.js` na suíte. (Corrigido no ajuste 6 da integração: o `PDV.md` punha a frase do preço grande
    demais logo antes de "Isso vale também para o que entra como Insumo", e dizia que o limite do preço valia para o
    Insumo, que não tem preço de venda; e a regra da linha casada pelo nome que passava a ser a do produto foi
    desfeita. Critério 63.)

### Os testes vistos falhando antes do ajuste 5
Os testes foram escritos antes do código e rodados com o código do 323ca85b. Para a prova final, com os testes já na
forma de agora, a minha versão de `NovosProdutosInline.jsx`, `ModalProduto.jsx` e `arredondarPreco.js` foi guardada
fora do repositório, a do 323ca85b foi posta com `git show 323ca85b:<arquivo>`, os testes rodaram e a minha versão
voltou (conferida com `cmp`); nenhum `git stash`. Saídas em `/tmp/claude-0/s/870365890291/scratchpad/aj5/`
(`vermelho-escrito-antes.txt`, a primeira rodada, e `vermelho-final.txt`, a prova final: 3 arquivos, 29 falhas e 83
passando).
- S11: o grupo recebeu `[p7]` de novo no segundo `onCriados`, e não `[n21]` ("expected [ 'p7' ] to deeply equal [
  'n21' ]").
- S1: o painel não fechou ("expected "vi.fn()" to be called 1 times, but got 0 times", no `onCancelar`).
- S2: a frase de fora do grupo voltou com o nome corrigido, a do produto que espera o "Cadastrar" sumiu, e o cadastro
  foi chamado 2 vezes, e não 1.
- S12: a frase de sem resposta sumiu com o nome corrigido, e o cadastro foi chamado 2 vezes, e não 1.
- (Ajuste 6 da integração: S2 e S12 foram reescritos para documentar o resíduo como ele é no 323ca85b, e é esse
  comportamento, de antes do ajuste 5, que eles esperam agora; os dois falham com o código do 734fac2a.)
- O preço grande demais no grupo de escolha: o "Cadastrar" ficou ligado com os 4 preços. `arredondarPreco.test.js`:
  os 16 novos falham na importação ("precoGrandeDemais is not a function"). Os dois testes de guarda (o maior preço que
  cabe e o Insumo) passam antes e prendem o que não pode mudar.

### Decisões do ajuste 5
- **Os ids entregues ao grupo, e não somá-los aos ids de antes de quem fica.** Os dois caminhos que a revisão deu
  resolvem; o conjunto do painel cobre também o produto entregue pelo "Cadastrar" e o candidato que nascer depois, sem
  mexer nos ids de antes de cada um.
- **Não contar para o painel aberto, e não tirar da lista.** Tirar o candidato logo depois da releitura que não o achou
  desfazia a regra de que o não achado espera a releitura do "Cadastrar"; não contá-lo devolve o comportamento do
  c75a893d (o painel fecha) sem mudar a lista.
- **A chave passa na edição, e não no casamento.** Enquanto o nome é igual, o casamento pelo nome já liga a linha ao
  candidato; a chave passa na primeira edição da linha casada (o nome, o preço), e a partir daí a linha é a do
  candidato, como a linha da tentativa. A linha que casou pelo nome e não é mais editada continua ligada pelo nome,
  como antes. **Desfeita no ajuste 6 da integração:** a primeira edição não diz se a pessoa corrige o nome ou escreve
  outro que começa igual, e a chave passada punha o produto no grupo sozinho na releitura ou o renomeava no
  "Cadastrar" sem a pessoa pedir.
- **O preço grande demais recusado na tela, com o maior que cabe.** O banco recusaria de qualquer jeito, e a frase de
  lá mandaria tentar de novo; a tela já sabe o limite do numeric(12,2) e diz o que fazer antes do toque, como no preço
  vazio (prevenção de erro, princípio nº 1).

### Por que a tela continua intuitiva
- Quem tira a linha e escreve o nome de novo faz o que faria sem a falha: com o mesmo nome, o "Cadastrar" acerta o
  produto que já existia. (Corrigido no ajuste 6 da integração: o ajuste 5 dizia que isso valia também com o nome
  corrigido depois; agora a linha corrigida cadastra outro produto, e a frase de fora do grupo diz onde está o
  gravado, resíduo do ajuste 6 apontando para a TD093.)
- O painel fecha quando não sobra nada para a pessoa ler ou fazer, como no cadastro que deu certo.
- O preço que não cabe é apontado antes do toque, com o nome do produto e o maior preço possível, em vez de uma falha
  genérica depois.

### Resíduos do ajuste 5 (registrados, não corrigidos, apontando para a TD093)
Reescritos no ajuste 6 da integração, cada um conferido numa sonda (jsdom) com o código do 323ca85b, do 734fac2a e o
de agora (saídas em `/tmp/claude-0/s/870365890291/scratchpad/aj6/sonda-residuos-*.txt`).
- **A linha nova cujo nome passa pelo nome de um candidato sem linha. Deixou de existir no ajuste 6.** A sequência:
  "Coca" a R$ 8 sem resposta, a linha tirada, a releitura acha p7 "Coca" (fora do grupo), e a pessoa escreve "Coca
  zero" a R$ 9 numa linha nova. No 734fac2a, a tecla depois de "Coca" passava a chave para o candidato, a frase dizia
  "“Coca” já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir." com "Coca
  zero" escrito, e o "Cadastrar" renomeava p7 (`updateProduct("p7", { name: "Coca zero", price: 9 })`), o punha no
  grupo e fechava o painel. Agora, como no 323ca85b: com "Coca" escrito, a frase do produto que espera o
  "Cadastrar"; com "Coca zero", volta a frase de fora do grupo; o "Cadastrar" cadastra "Coca zero" (n21), que entra no
  grupo, e "Coca" fica fora, com o painel aberto, uma linha vazia e a frase. O que sobra é o resíduo da linha
  corrigida, no ajuste 6.
- **O candidato sem linha e sem produto com o painel aberto por outro motivo.** **Resolvido na rodada 336**
  (`specs/produto-cadastrado-sem-resposta-pelo-id.md`, critério 10): com a releitura falhando, o candidato cuja linha
  foi tirada não segura as outras linhas nem aparece na frase. O texto de antes, como era: (já existia no c75a893d; o ajuste 6
  não o muda, e a sonda dá o mesmo nas três versões, mas o texto do ajuste 5 só valia para uma das falhas). A
  sequência: o Insumo "Maionese verde" sem resposta, a releitura imediata falhando, a linha tirada e "Ketchup" escrito
  numa linha nova. Ele continua lembrado, sem frase; o "Cadastrar" seguinte relê para ele e, com a releitura
  falhando, não cadastra nada (nem "Ketchup") e diz "Ainda sem internet." sem internet, ou "Não deu para conferir se o
  cadastro foi gravado. Toque em Cadastrar de novo." com outra falha, de um produto que a pessoa não vê no painel.
  TD093.

### Resultado do build do ajuste 5
Um commit só com o ajuste 4 da integração do spec da rodada 298.
- **Testes novos: 32.** 26 registrados aqui (10 em `NovosProdutosInline.test.jsx`: os 4 das sondas S11, S1, S2 e S12 e
  os 6 do preço grande demais; e 16 em `arredondarPreco.test.js`) e 6 em `ModalProduto.test.jsx` (no spec da rodada
  298). 29 falham com o código do 323ca85b; os 3 de guarda (o maior preço que cabe, nas duas telas, e o Insumo) passam
  antes e depois.
- `npm run lint`: limpo.
- `npm test`: 791 arquivos e 12937 testes, todos passando (nenhum estourou o tempo de 5 s, com a carga da máquina
  perto de 7).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou, e nenhum banco foi aberto neste ajuste; nada foi lido nem testado em
  produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste.

## Ajuste 6 da integração (base 734fac2a, ajuste da revisão do 734fac2a)
Último ajuste da integração das rodadas 298, 299 e 300 (branch `integ-grupo-ajuste-a`, commit 734fac2a, por cima do
323ca85b da `integracao-qa-2412`). A revisão independente do 734fac2a aprovou o commit com três pontos menores. Os
pontos 1 e 2 vêm da mesma mudança, a correção do ponto 3 do ajuste 5 (a linha casada pelo nome que, editada em
`alterar`, passava a chave para o candidato); o ponto 3 é de texto, no `PDV.md`. Os três foram conferidos no código
antes de mexer e se confirmaram. **Decisão do integrador, já tomada:** desfazer só essa passagem de chave e voltar,
para a linha casada pelo nome, ao comportamento do 323ca85b (a ligação pelo nome se perde quando o nome muda, o
"Cadastrar" cadastra a linha nova, e o candidato fica fora do grupo com a frase de fora do grupo). Renomear calado um
produto já gravado, o que a pessoa não pediu, é pior do que o produto repetido que a tela anuncia. Os pontos 1, 2 e 4
do ajuste 5 (os ids entregues somados aos tomados, o candidato sem produto e sem linha que não segura o painel, e o
preço grande demais) ficam, com os testes deles. A lista de candidatos não foi redesenhada; o conserto de vez é a
TD093 (o banco dizer quem cadastrou). Sem migration e sem cenário de banco; nada foi lido nem testado em produção, e as
migrations da branch não foram tocadas.

### O que mudou
- **Pontos 1 e 2, a passagem da chave desfeita.** Conferido no código do 734fac2a: `alterar` casava as linhas com os
  candidatos a cada tecla e, achando a linha casada pelo nome, dava a chave dela ao candidato. Daí em diante a linha
  era tratada como a da tentativa, em dois lugares. Na releitura (`conferirDepoisDaReleitura`), a linha com a chave e
  o nome igual ao gravado é a "linha como foi tentada", e o produto entra no grupo sozinho: sonda R9 (o Insumo "Coca"
  sem resposta, gravado como p7, a releitura imediata falhando, a linha tirada, "Coca " digitado numa linha nova a
  caminho de "Coca zero" e a releitura do evento online chegando no meio): `onCriados([p7])` e `onCancelar` 1 vez;
  sonda R3 ("Molho da csa x" e dois apagar, de volta a "Molho da csa"): p9 entra no grupo sozinho e o painel fecha.
  No "Cadastrar", a linha com a chave e outro nome renomeia o gravado: sonda R1 ("Coca" a R$ 8 sem resposta, p7
  gravado, a releitura imediata falhando, a linha tirada, "Cocada" a R$ 5 numa linha nova):
  `updateProduct("p7", { name: "Cocada", price: 5 })`, p7 renomeado entregue ao grupo e o painel fechado; sonda R8
  ("Molho da csa" escrito de novo depois da releitura, apagado e reescrito como "Ketchup"):
  `updateProduct("p9", { name: "Ketchup" })`. No 323ca85b as quatro sequências não põem nada no grupo sozinho e não
  renomeiam nada. **A correção:** `alterar` voltou a ser o do 323ca85b, só a troca do campo da linha; a linha casada
  pelo nome não recebe a chave na edição e fica ligada ao candidato só enquanto o nome é igual (o tentado, o gravado
  ou o que a linha tinha quando foi tirada). A exceção é o ajuste recusado no "Cadastrar" (resíduo P1, abaixo). O comentário do topo do componente, o de `alterar` e o de
  `conferirDepoisDaReleitura` dizem a regra de agora: na releitura, só entra no grupo sozinho o produto cuja linha da
  tentativa (a mesma chave) está como foi tentada; a linha nova casada pelo nome espera o "Cadastrar" mesmo com o nome
  igual, porque pode estar a caminho de outro nome que começa igual.
- **Os testes S2 e S12 do ajuste 5** (que esperavam `updateProduct`) passaram a documentar o resíduo como ele é no
  323ca85b, conferido na sonda (o teste roda igual com o componente do 323ca85b e com o de agora): a linha escrita de
  novo com o nome do candidato e depois corrigida cadastra outro produto. O que a tela mostra em cada momento está nos
  testes e no critério 62.
- **Ponto 3, o `PDV.md`.** A frase do preço grande demais tinha entrado logo antes de "Isso vale também para o que
  entra como Insumo", e o texto passava a dizer que o limite do preço valia para o Insumo, o que é falso (o Insumo não
  tem preço de venda; o teste "no Insumo, sem preço de venda, o preço que ficou no campo escondido não conta" prova).
  Agora o parágrafo diz que a conferência do cadastro sem resposta vale também para o Insumo, e que o preço (as duas
  casas, o que arredonda para zero e o que não cabe no banco) vale só para o produto de cardápio. O mesmo parágrafo
  deixou de dizer que a linha escrita de novo passa a ser a do produto, e diz a regra de agora, com a TD093.
- **O spec.** O critério 45, a Decisão da chave da linha do segundo ajuste, a Decisão "A linha escrita de novo espera o
  Cadastrar" do ajuste 4, e no ajuste 5 o ponto 3 do "O que mudou", os critérios 57 e 60, os testes vistos falhando, a
  Decisão "A chave passa na edição", o "Por que a tela continua intuitiva" e os resíduos foram corrigidos para a regra
  de agora. Os critérios 55, 56, 58 e 59 continuam verdadeiros (os testes deles passam sem mudança).

### Arquivos do ajuste 6
- `src/features/cardapio/desktop/NovosProdutosInline.jsx` (`alterar` e os comentários) e `.test.jsx` (4 testes novos,
  R9, R3, R1 e R8, e S2 e S12 reescritos).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o parágrafo do produto gravado sem resposta e do preço) e este spec.
- `cadastroSemResposta.js` e `arredondarPreco.js` não mudaram: a correção é só a passagem da chave, e o limite do
  preço já não contava no Insumo.

### Critérios de aceite do ajuste 6
61. **A linha nova casada pelo nome não põe o gravado no grupo sozinha na releitura, nem com o nome igual ao gravado,
    e o painel fica aberto esperando o "Cadastrar" (sondas R9 e R3).** R9: com "Coca " digitado, a releitura não chama
    `onCriados` nem `onCancelar`, e a tela diz "“Coca” já foi gravado: toque em Cadastrar para ele entrar no grupo como
    está na linha, sem repetir."; com "Coca zero" terminado, volta a frase de fora do grupo, e o "Cadastrar" cadastra
    "Coca zero" (`onCriados([n21])`), sem `updateProduct`, com o painel aberto e a frase de "Coca" fora do grupo. R3:
    com "Molho da csa" de volta, a releitura não põe nada no grupo, a frase do produto que espera o "Cadastrar"
    aparece, e o toque põe p9 no grupo, sem um segundo cadastro e sem `updateProduct`, e fecha o painel. **Prova:**
    `NovosProdutosInline.test.jsx`, "R9: ..." e "R3: ...".
62. **A linha que teve o nome do candidato e foi editada para outro nome não renomeia o gravado: o "Cadastrar"
    cadastra a linha como um produto novo, e o gravado fica fora do grupo, com a frase (sondas R1 e R8, e o resíduo de
    S2 e S12).** R1: `addProduct` com "Cocada" a R$ 5, `onCriados([n21])`, sem `updateProduct`, o painel aberto e a
    frase "“Coca” já tinha sido gravado e ficou fora do grupo, ...". R8: com "Molho da csa" escrito de novo, a frase do
    produto que espera o "Cadastrar"; apagado e reescrito como "Ketchup", volta a frase de fora do grupo; o "Cadastrar"
    cadastra "Ketchup" (n21), sem `updateProduct`, com o painel aberto e a frase. O que a tela mostra em S2 e S12,
    conferido na sonda:
    - S2, depois da releitura: com a linha tirada, a frase "“Molho da csa” já tinha sido gravado e ficou fora do grupo,
      porque a linha foi tirada. ..."; com "Molho da csa" escrito de novo, essa frase sai e entra "“Molho da csa” já
      foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir."; corrigido para
      "Molho da casa", a frase de fora do grupo volta e a do "Cadastrar" sai; depois do "Cadastrar", "Molho da casa"
      é cadastrado (n21) e entra no grupo, `updateProduct` não é chamado, e o painel fica aberto, com uma linha vazia e
      a frase de fora do grupo de "Molho da csa".
    - S12, antes da releitura: com a linha tirada, nenhuma frase do candidato; com "Molho da csa" escrito de novo, a
      frase de sem resposta ("Sem internet, não deu para saber se o cadastro foi gravado. ..."); corrigido para
      "Molho da casa", essa frase sai e a tela não fala de "Molho da csa" até o toque; o "Cadastrar" relê (a segunda
      leitura), acha p9 sem linha, cadastra "Molho da casa" (n21), que entra no grupo, sem `updateProduct`, e o painel
      fica aberto, com uma linha vazia e a frase de fora do grupo de "Molho da csa".
    **Prova:** `NovosProdutosInline.test.jsx`, "R1: ...", "R8: ...", "S2 (resíduo, TD093): ..." e "S12 (resíduo,
    TD093): ...".
63. **O `PDV.md` diz que a conferência do cadastro sem resposta vale também para o Insumo e que o limite do preço vale
    só para o produto de cardápio, e diz a regra de agora da linha escrita de novo.** **Prova:** leitura; o teste "no
    Insumo, sem preço de venda, o preço que ficou no campo escondido não conta"; `travessaoGuard.test.js` e
    `emojiGuard.test.js` na suíte.
64. **Os pontos 1, 2 e 4 do ajuste 5 continuam, e os testes dos ajustes anteriores passam.** **Prova:**
    `NovosProdutosInline.test.jsx` inteiro (53 testes), com "S11: ...", "S1: ..." e o bloco "o preço grande demais"
    sem mudança, e `arredondarPreco.test.js` na suíte.
65. **O spec diz a regra de agora** (os critérios 45, 57 e 60, as Decisões da chave da linha, "A linha escrita de novo
    espera o Cadastrar" e "A chave passa na edição", o ponto 3 do ajuste 5 e os resíduos do ajuste 5, conferidos na
    sonda). **Prova:** leitura; `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do ajuste 6
Os testes foram escritos antes do código e rodados com o código do 734fac2a: os 6 (R9, R3, R1, R8 e S2 e S12
reescritos) falharam, e os 47 outros passaram. Para a prova final, com os testes já na forma de agora, a minha versão
de `NovosProdutosInline.jsx` foi guardada fora do repositório, a do 734fac2a foi posta com
`git show 734fac2a:<arquivo>`, o arquivo de teste rodou e a minha versão voltou (conferida com `cmp`); nenhum `git
stash`. Saídas em `/tmp/claude-0/s/870365890291/scratchpad/aj6/` (`vermelho-734fac2a-primeiro.txt`, a primeira
rodada; `vermelho-final.txt`, a prova final: 6 falhas e 47 passando; `sonda-323ca85b.txt`, os mesmos testes com o
componente do 323ca85b, em que os 6 passam e só falham os 6 dos pontos 1, 2 e 4 do ajuste 5, que o 323ca85b não tem).
- R9: `onCriados` chamado sozinho na releitura com `[p7]` ("expected "vi.fn()" to not be called at all, but actually
  been called 1 times").
- R3: `onCriados` chamado sozinho na releitura com `[p9]`.
- R1: `updateProduct` chamado com `("p7", { name: "Cocada", price: 5 })`.
- R8: a frase de fora do grupo ausente com "Ketchup" escrito, e `updateProduct` chamado com
  `("p9", { name: "Ketchup" })`.
- S2: com o nome corrigido, a frase de fora do grupo ausente e a do produto que espera o "Cadastrar" na tela; o
  cadastro chamado 1 vez, e não 2.
- S12: com o nome corrigido, a frase de sem resposta na tela; o cadastro chamado 1 vez, e não 2.

### Decisões do ajuste 6
- **Desfazer só a passagem da chave** (decisão do integrador). A primeira tecla numa linha casada pelo nome não diz se
  a pessoa corrige o nome ou escreve outro que começa igual; com a chave passada, a tela escolhia a correção, e o erro
  era calado (o produto entrava no grupo no meio da digitação, ou era renomeado sem a pessoa pedir). Sem ela, o erro
  que sobra é o produto repetido, que a tela anuncia com a frase de fora do grupo e o caminho para resolver.
- **Os pontos 1, 2 e 4 do ajuste 5 ficam.** Não dependem da passagem da chave: os testes deles passam sem mudança.
- **O resíduo 2 do ajuste 5 não muda, e o texto dele foi corrigido.** O pedido dizia que os dois resíduos do 734fac2a
  deixavam de existir ou mudavam; a sonda mostra que o primeiro deixou de existir, e que o segundo (o candidato sem
  linha e sem produto com o painel aberto por outro motivo) dá o mesmo resultado no 323ca85b, no 734fac2a e agora,
  porque não passa por `alterar`. O texto dele dizia só "Não deu para conferir se o cadastro foi gravado.", e sem
  internet a frase é "Ainda sem internet."; os dois casos estão no resíduo reescrito.
- **O `PDV.md` diz onde vale cada regra**, em vez de só mudar a frase de lugar: a conferência do cadastro sem resposta
  vale para o Insumo, e o preço inteiro (duas casas, zero e limite) só para o produto de cardápio.

### Por que a tela continua intuitiva
- Quem escreve numa linha nova um nome que começa igual ao do produto gravado não vê o painel fechar no meio da
  digitação nem um produto entrar no grupo sozinho; o toque no "Cadastrar" continua sendo a confirmação. Na própria
  linha da tentativa, o espaço no fim do nome também espera o toque (critério 66).
- A linha escrita de novo nunca renomeia o produto gravado pela edição. O repetido que pode sobrar é anunciado pela
  frase de fora do grupo, que diz onde o gravado está e como pô-lo no grupo. A linha da tentativa, editada pela
  pessoa, renomeia o gravado no "Cadastrar" de propósito (é a linha dele); os dois casos em que isso acontece sem a
  tela avisar estão nos resíduos P1 e P3.

### Resíduos do ajuste 6 (registrados, não corrigidos, apontando para a TD093)
- **A linha escrita de novo com o nome do candidato e depois corrigida cadastra outro produto** (o resíduo do 323ca85b
  de volta, sondas S2, S12, R1 e R8). **Continua na rodada 336, com o motivo** (`specs/produto-cadastrado-sem-resposta-pelo-id.md`,
  seção 8): a chave diz qual tentativa gravou, e a linha escrita de novo não é a tentativa; o que falta é saber se a
  pessoa corrige o nome ou escreve outro produto. O gravado fica no Cadastro de Produtos, fora do grupo, e o "Cadastrar" cadastra
  a linha corrigida como um produto novo, que entra no grupo: quem queria só corrigir o erro de digitação fica com dois
  produtos. Depois da releitura, a frase de fora do grupo volta assim que o nome muda, antes do toque; antes da
  releitura, a tela não fala do gravado entre a correção e o toque, e a frase de fora do grupo aparece depois do
  "Cadastrar" (critério 62). Distinguir quem corrige de quem escreve outro nome não dá pela tela; resolver de vez é a
  TD093.
- **P1, o ajuste recusado no "Cadastrar" passa a chave para a linha escrita de novo.** **Resolvido na rodada 336**
  (`specs/produto-cadastrado-sem-resposta-pelo-id.md`, critério 11): a linha fica ligada pelo nome, com outro nome é
  outro produto, e o gravado não é renomeado calado. O texto de antes, como era: (já era assim no 323ca85b e no
  734fac2a; a sonda da revisão deu o mesmo nas três versões). "Coca" a R$ 8 sem resposta, a releitura imediata falha,
  a linha é tirada e "Coca" a R$ 9 é escrita numa linha nova. O "Cadastrar" relê, acha p7, e o
  `updateProduct("p7", { price: 9 })` é recusado, com a frase "O produto já estava cadastrado, mas não deu para salvar
  a mudança nele. Tente de novo." (`criar`, `c.chave = linha.chave`). Daí em diante a linha é a do produto: se a
  pessoa troca o nome para "Cocada" e toca em "Cadastrar", sai `updateProduct("p7", { name: "Cocada", price: 9 })`, p7
  renomeado entra no grupo e o painel fecha. Tirar a passagem ali faria o "Cadastrar" seguinte cadastrar um repetido
  depois de a tela dizer que o produto já estava cadastrado; resolver de vez é a TD093.
- **P3, a linha da tentativa renomeada antes da releitura renomeia o gravado no "Cadastrar".** **Resolvido na rodada
  336** (`specs/produto-cadastrado-sem-resposta-pelo-id.md`, critério 12): a frase diz "com o nome e o preço que
  estiverem na linha" (no Insumo, "com o nome"). O texto de antes, como era: a frase de sem
  resposta ("se ele já foi gravado, entra no grupo sem repetir") não diz que o nome novo vai para o produto gravado. É a
  regra da linha da tentativa desde o segundo ajuste da rodada 300 (o teste "o nome corrigido depois do cadastro sem
  resposta: o produto achado é renomeado..."): a pessoa corrigiu a própria linha, e o produto fica com o nome que ela
  escreveu, sem repetir. Fica registrado porque a frase não avisa; resolver de vez é a TD093.

## Ajuste do integrador sobre o ajuste 6 (revisão do af4d8b2b)

A revisão independente do af4d8b2b aprovou, com três pontos menores, todos de texto e em caminhos que já eram assim
no 323ca85b: a regra escrita como absoluta ("nunca recebe a chave", "nenhum produto muda de nome sem a pessoa pedir"),
que as sondas P1, P3 e P5 contradizem, e a TD093 sem os casos que os ajustes 5 e 6 mandam para ela. O texto foi
corrigido acima (Decisões, "A correção", "Por que a tela continua intuitiva", resíduos P1 e P3), no `PDV.md`, no
comentário do topo do componente e na linha da TD093. A sonda P5 era uma falha de verdade e pequena, e foi corrigida no
código:

66. **Na própria linha da tentativa, o nome com espaço no fim não põe o gravado no grupo na releitura.** Sonda P5: o
    Insumo "Coca" sem resposta, a releitura imediata falhando, a pessoa digita um espaço na mesma linha a caminho de
    "Coca zero" e chega a releitura do evento online: antes, a comparação sem o espaço contava a linha como "como foi
    tentada", e o produto entrava no grupo e o painel fechava no meio da digitação. Agora o nome com espaço sobrando
    conta como mexido (`conferirDepoisDaReleitura`), a tela mostra "“Coca” já foi gravado: toque em Cadastrar...", e o
    toque entrega p7 sem repetir e sem `updateProduct`. **Prova:** `NovosProdutosInline.test.jsx`, "P5: a própria
    linha da tentativa com um espaço no fim...", visto falhando antes ("expected vi.fn() to not be called at all, but
    actually been called 1 times", no `onCriados`) e passando depois, com os 631 testes de `src/features/cardapio`.

### Resultado do build do ajuste 6
- **Testes novos: 4** em `NovosProdutosInline.test.jsx` (R9, R3, R1 e R8), e 2 reescritos (S2 e S12, que passaram a
  documentar o resíduo). Os 6 falham com o código do 734fac2a e passam com o do 323ca85b e com o de agora.
- `npm run lint`: limpo.
- `npm test`: 791 arquivos e 12941 testes, todos passando (nenhum estourou o tempo de 5 s, com a carga da máquina
  abaixo de 1).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou, e nenhum banco foi aberto neste ajuste; nada foi lido nem testado em
  produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste. A sonda dos resíduos foi um arquivo de teste temporário,
  rodado com as três versões do componente e apagado antes do commit (cópia em
  `/tmp/claude-0/s/870365890291/scratchpad/aj6/SondaAj6.test.jsx`).

## Resíduos (registrados, fora deste item)
- **O Delivery** (`src/features/delivery/desktop/ModalProduto.jsx`, rodada 298): a recusa de acesso já chega com a
  frase em português (pelo provedor), mas outros erros do banco no salvar do produto ainda aparecem como vieram
  (`error.message`). Usar `fraseDaGravacaoDoProduto`. **Resolvido no a30f38c5** (ajuste da integração da rodada 298,
  ponto 5, registrado em `specs/delivery-sem-sobra-do-reteste.md`): o cadastro usa `fraseDaGravacaoDoProduto`, e a
  foto, a galeria e a camada do delivery usam `fraseDoSalvarDoProduto`
  (`src/features/delivery/regras/fraseDoProdutoDoDelivery.js`); nenhuma etapa mostra o texto do banco. Sobra a janela
  do combo do Delivery (`ModalComboDelivery.jsx`), que ainda mostra o texto cru da falha da foto (resíduo do spec da
  rodada 298).
- **O produto novo do Delivery sem resposta do banco** (`src/features/delivery/desktop/ModalProduto.jsx`, rodada 298;
  achado no ajuste 2 da integração, para o integrador). É o mesmo caso do produto novo dentro do grupo de escolha
  (ponto 3 do ajuste 2): o `addProduct` sem resposta mostrava o texto do erro (por exemplo "TypeError: Failed to
  fetch") ou "Não foi possível criar o produto.", a janela continuava aberta com o Salvar ligado, e o Salvar seguinte
  criava o produto de novo se o primeiro tinha sido gravado (o banco gera o id). **Resolvido em parte no a30f38c5**: a
  frase não afirma que nada foi gravado, o produto cadastrado vira edição dele na mesma janela, e fechar relê a lista
  de produtos e o cardápio do delivery (`onReler`). Sobravam dois pontos, que o ajuste 2 da integração da rodada 298
  (feito no ajuste 3 desta integração, pontos 6 e 7) resolve: o Salvar seguinte a um cadastro sem resposta ainda
  chamava o cadastro de novo (o produto só virava edição quando o cadastro respondia com o id), e agora relê a lista e
  segue como edição do produto achado; e a frase mandava fechar a janela e conferir a lista, que no modo só delivery
  não mostra o produto gravado sem a camada do delivery, e agora manda deixar a janela aberta e diz onde ele aparece
  em cada modo. Sobra: com a janela fechada antes de salvar de novo, no modo só delivery e com "Publicar produto novo
  automaticamente" desligado, o produto fica gravado sem aparecer no Delivery, e um "Novo produto" com o mesmo nome
  cria outro (registrado no spec da rodada 298).
- **A exclusão de combo e de subproduto** mostra `error.message` quando o erro não é de acesso (por exemplo, uma
  chave estrangeira), que pode ser texto do banco.
- **O produto de mesmo nome, categoria e preço cadastrado por outro aparelho** enquanto este está sem resposta do banco
  (segundo ajuste da revisão, menor 1). **Resolvido na rodada 336** (TD093, migration 20270514,
  `specs/produto-cadastrado-sem-resposta-pelo-id.md`, critérios 1 a 4): o produto é achado pela chave da tentativa;
  continua só com o banco sem a migration ou na aba aberta antes do deploy. O texto de antes, como era: "Antes" é a lista deste aparelho, e os produtos não chegam em tempo real: esse
  produto seria tomado pelo da tentativa. No grupo de escolha, o efeito é pôr no grupo o produto do outro, igual ao
  que seria cadastrado (o mesmo nome, categoria e preço). Na janela do produto do Delivery, a camada do delivery do
  produto do outro seria regravada (resíduo no spec da rodada 298). Resolver de vez pede o banco dizer quem cadastrou
  (uma coluna de quem criou, ou o id gerado pelo app), numa rodada própria, com migration: é a TD093 de
  `docs/09_BACKLOG/tech-debt.md`, para onde apontam também os resíduos dos ajustes 5 e 6 da integração.
- **O produto achado guardado para o "Cadastrar" com o painel cancelado** (segundo ajuste da revisão, menor 3). A
  releitura que acha o produto de uma linha mudada o guarda para o "Cadastrar"; se a pessoa cancela o painel antes,
  ele fica no cadastro, fora do grupo, com o nome de antes, sem a frase de que ficou fora. A frase de sem resposta já
  mandava procurar o nome antes de cadastrar de novo. **Resolvido em parte no ajuste 4 da integração:** a tela agora
  diz, logo depois da releitura, que ele já foi gravado e que o "Cadastrar" o põe no grupo como a linha está, e o
  produto da linha tirada fica lembrado, com a frase de onde está e de como pô-lo no grupo; fechar o painel depois
  disso é o descarte. Sobra: fechado o painel, a correção da linha (o nome, o preço) não é gravada no produto, que
  fica no cadastro como foi tentado, fora do grupo. A tela não guarda nada depois de fechada.
- **A configuração e quem perdeu o cargo de administrador** (reescrito no ajuste 2 da integração, ponto 2, depois de
  conferir as migrations; o texto do primeiro ajuste generalizava demais). São dois casos.
  (a) **O banco não recusa.** A aba Delivery grava em `config_delivery`, que só tem a regra
  `config_delivery_write_gerente_admin`: ela olha o cargo que está no token, e não o cadastro. O gerente ou
  administrador rebaixado ou desligado continua mudando as chaves do Delivery até o token vencer (até uma hora); é a
  linha "Média, Delivery" da seção 11 de `specs/so-gestao-ativa-muda-a-config.md`, ainda aberta. Em Meios de
  Pagamento, o administrador rebaixado a gerente continua gravando, porque as regras da 20270313 deixam a gestão ativa
  (gerente ou administrador ativos no cadastro) mudar a configuração, e a tela é só do administrador. Nos dois, não há
  recusa para pedir a releitura: a tela só se ajusta quando o token é renovado.
  (b) **O banco recusa.** O administrador rebaixado a caixa ou a garçom, ou desligado, tem a gravação de Meios de
  Pagamento (a tabela `config`) recusada pelas regras RESTRICTIVE `config_insert_so_gestao_ativa` e
  `config_update_so_gestao_ativa` (20270313, com `gestao_ativa_no_cadastro()`). Até o ajuste 2 essa recusa mandava
  tentar de novo e não pedia a releitura. **Resolvido no ajuste 2** (barato e seguro, só app): a recusa de acesso pede
  a releitura (`conferirMeuCadastro`) e diz a frase de acesso, no computador e no celular (critério 33).
  Falta a trava do caso (a) no banco (regras RESTRICTIVE que conferem o cadastro em `config_delivery`, e o cargo de
  administrador para as chaves das formas de pagamento), numa rodada própria, com migration.
- **No computador, a maquininha, o Adicionar e o Remover de Meios de Pagamento não dizem nada quando a gravação
  falha** (achado no ajuste 2 da integração, de antes desta rodada). Só o Salvar mostra o erro; os três gravam e não
  olham a resposta. No celular, os mesmos três mostram a frase (e, desde o ajuste 2, a de acesso e a da mensalidade).
- **A frase de Usuários** ("Sem permissão...") ainda aparece por um instante antes da rota tirar a pessoa da tela;
  agora a tela seguinte diz por quê.
- **O tipo da categoria não é recusado pelo banco** (ajuste da revisão, ponto 8). `categoria_grupo` e `grupos_categoria`
  só têm a regra que olha o cargo do token (20260732); a 20270331 não pôs `*_so_gestao_ativa` nelas. O gerente rebaixado
  ou desligado, com o token antigo, grava o tipo da categoria (o grupo do Radar) até o token vencer, a tela mostra que
  deu certo e nada é relido. É a linha "Baixa, Organização da casa" da seção 11 de
  `specs/so-gestao-ativa-muda-a-config.md`. Falta a trava: regras RESTRICTIVE com `gestao_ativa_no_cadastro()` em
  `categoria_grupo` e `grupos_categoria`, numa rodada própria, com migration. A releitura do lado do app já está pronta.
- **As telas pequenas com quase todos os avisos juntos** (ajuste da revisão, ponto 1; corrigido no ajuste 2 da
  integração). O primeiro ajuste dizia que o problema só aparecia com a versão nova; a medida do ajuste 2 mostrou que,
  em 320x568, o pedido com o aviso fixo e o indicador de rede, sem a versão nova, já punha o aviso de acesso sobre
  288x104 px de `.notification-fixos`, com o "Entendi" do fixo embaixo. Desde o ajuste 2, esse caso e o mesmo com a
  versão nova ficam por cima só do texto do fixo, com os botões livres. Sobram 3 casos de 160 em que não há lugar sem
  cobrir um botão: em 360x640, o pedido com a versão nova e o aviso da impressora (o aviso de acesso fica no alto,
  sobre o cartão do pedido, com "Ver pedido" e o fechar embaixo); em 320x568, todos os avisos do primeiro ajuste
  juntos (cobre o "Entendi" do fixo, um botão só); e em 320x568, o pedido com a versão nova e o aviso da impressora (o
  aviso da impressora, que mora por cima, é mais alto que a tela; o aviso de acesso vai para o pé, com o "Entendi"
  livre, e cobre o "Depois" e o "Atualizar" da versão nova; e o aviso de acesso, de y 417 a 560, fica 87 px embaixo
  do aviso da impressora, 25056 px² sob o z-index 9550 dela, com a frase escondida e só o "Entendi" à vista;
  completado no ajuste 3 da integração). Nessas telas os outros avisos já se cobrem entre si.
  Resolver pede uma pilha única para todos os avisos da tela, que mexe em arquivos de outras rodadas.
- **A recusa pela mensalidade nos subprodutos ainda pede a releitura** (ajuste da revisão, ponto 4). O erro do
  `salvar_subproduto` chega com a frase do estoque e o código 42501, e `recusaDeAcesso` o conta como acesso. A frase na
  tela já é a da mensalidade; a releitura que sobra não muda nada (o cadastro é o mesmo). Separar pede olhar a frase em
  `SubprodutosView.jsx` ou mudar o código em `subprodutos.js`.
- **O update e o delete sem linha pela mensalidade** continuam com a frase de acesso (ponto 4): o banco não dá erro
  nenhum nesses casos, e não há como saber o motivo sem outra leitura. Sair e entrar de novo leva à tela da assinatura
  bloqueada.

## Reteste 3 pela tela
Ajuste da revisão da rodada 300 (branch `integ-r3-acesso-ajuste-a`, por cima do 2ffeb411 da `integracao-qa-2412`).
Achado novo do reteste 3 pela tela no espelho local (commit 323ca85b), confirmado duas vezes por um verificador
independente: com o gerente rebaixado a caixa no Cadastro de Produtos e com o administrador rebaixado na matriz. Sem
migration e sem cenário de banco; nada foi lido nem testado em produção, e as migrations da branch não foram tocadas.

### O que mudou
- **O aviso de cargo mudado sumia com um F5 (menor).** Prints do verificador
  (`/tmp/claude-0/s/870365890291/scratchpad/qa/acesso-reteste3-verificacao/shots/`): `v1-02-gil-4s-apos-salvar.png`
  mostra "Seu cargo mudou para Caixa. Algumas telas saíram do seu menu." na Frente de Caixa, e
  `v1-03-gil-9s-depois-do-f5.png` e `v3-02-gil-8s-depois-do-f5.png`, a mesma tela depois do F5, como caixa e com o menu
  menor, sem o aviso e sem ninguém ter tocado em Entendi. Conferido no código do 2ffeb411: o aviso morava só no
  `useState` do `SessaoProvider` (`avisoDeAcesso`), e a abertura da página (`restaurar`) relê o cadastro e põe o cargo
  novo na sessão sem nunca pôr o aviso de volta. O F5 não encerra a sessão (`kora_session` segue no sessionStorage),
  mas apagava a explicação, contra a Decisão "O aviso fica até Entendi", que lista o que o apaga: o fim da sessão e o
  próximo login. Os 12 testes novos de integração, escritos antes do código, falham todos com o `SessaoProvider.jsx`
  do 2ffeb411, sem o aviso guardado: nove param no aviso `null` depois do F5, dois na aba vazia e um no fim, depois da
  volta da internet (conferido de novo no ajuste da revisão do reteste 3, abaixo).
- **A correção.** O aviso de cargo mudado passa a ficar guardado na aba, no sessionStorage, com a chave
  `kora.aviso-de-acesso.v1` (`src/features/usuarios/regras/avisoDeAcessoGuardado.js`, novo). Guarda quatro campos: a
  frase (`mensagem`), o cargo novo (`cargo`), a conta do login (`conta`, o `auth_id`) e o estabelecimento
  (`estabelecimento`). A releitura do cadastro que mostra o aviso o guarda (`mostrarAvisoDeAcesso`, em
  `conferirMeuCadastro`). Ele volta (`retomarAvisoGuardado`) quando uma releitura do cadastro confirma o cargo: a da
  abertura da página com internet (o F5) e as que vêm depois. Só volta se a conta, o estabelecimento e o cargo relido
  forem os guardados; se não forem, sai da aba e não aparece. O Entendi, o Sair e o login apagam o aviso da tela e da
  aba (`apagarAvisoDeAcesso`), e todo fim de sessão (`encerrarSessao`) o tira da aba, com ou sem alguém em uso. O
  aviso do cadastro desligado não é guardado. O ajuste da revisão do reteste 3 (seção mais abaixo) mudou duas coisas
  daqui: o aviso de telas mudadas sem mudar o cargo, que também era guardado, fica só na tela, e a abertura sem internet
  já traz o aviso guardado, conferido com a conta e o cargo da sessão da aba, em vez de esperar a internet voltar. O
  segundo ajuste da revisão do reteste 3 (seção no fim) tirou a frase do que é guardado: ficam três campos (a conta, o
  estabelecimento e o cargo), e o aviso que volta da aba depois do F5 é só a frase do cargo, montada pelo cargo guardado.

### O motivo do spec irmão não vale aqui
O `specs/aviso-fixo-ate-entendi.md` deixa "Guardar o aviso fixo entre recargas da página" em Fora de escopo, sem dar
motivo: é um corte de escopo daquele item, e não uma regra. Os avisos dele contam um acontecimento que passou (o fiado
que não entrou na conta do cliente, o pedido do celular que não saiu na produção). O aviso de cargo mudado explica um
estado que continua depois do F5: a pessoa segue com o menu menor, e o F5 é justamente o que ela tenta quando o menu
muda sem ela entender. A decisão desta rodada é que ele fica até o Entendi, e nada no spec irmão impede guardá-lo.

### Arquivos do ajuste
- `src/features/usuarios/regras/avisoDeAcessoGuardado.js` (novo) e `avisoDeAcessoGuardado.test.js` (novo, 9 testes).
- `src/context/SessaoProvider.jsx` (só o aviso de acesso: guardar, retomar e apagar) e
  `src/context/AppContext.acessoMudado.test.jsx` (12 testes novos, no bloco "o aviso de cargo mudado sobrevive ao F5").
- `src/features/usuarios/componentes/AvisoAcessoMudado.jsx` (só o comentário do componente).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o parágrafo do aviso de cargo mudado) e esta seção.

### Critérios de aceite do reteste 3 pela tela
67. **O F5 com o aviso de cargo mudado à vista traz o aviso de volta, na mesma tela, com o cargo novo, e de F5 em F5
    até o Entendi.** **Prova:** `AppContext.acessoMudado.test.jsx`, "o F5 com o aviso à vista traz o aviso de volta, na
    mesma tela, com o cargo novo" (o gerente rebaixado a caixa, dois F5 seguidos; antes: o aviso `null` depois do
    primeiro F5).
68. **A aba guarda só o cargo novo, a conta e o estabelecimento: nada de frase, token, e-mail, nome de login, nome ou
    permissão, e nada no localStorage.** (Reescrito no segundo ajuste da revisão do reteste 3: antes a frase também era
    guardada; ver o critério 87.) **Prova:** o mesmo arquivo, "a aba guarda só o cargo novo e de quem é, sem a
    frase..." (as chaves do que foi guardado são exatamente as três, nenhum valor da aba tem a frase, o valor não contém
    o token guardado, `@`, o login `"gerente-a"`, o nome nem permissões, e nenhum valor do localStorage tem o aviso nem
    a frase; antes do reteste 3: nada guardado), e `avisoDeAcessoGuardado.test.js`, "guarda só a conta, o
    estabelecimento e o cargo novo, sem a frase" (o que vier a mais, como a frase, token, e-mail e permissões, fica de
    fora).
69. **O Entendi tira o aviso da tela e da aba, antes ou depois de um F5: o F5 seguinte não o traz.** **Prova:** o
    mesmo arquivo, "Entendi tira o aviso da aba também: o F5 seguinte não o traz de volta" e "o Entendi antes de
    qualquer F5 também vale: o F5 não traz o aviso".
70. **Outro login na mesma aba não vê o aviso de quem estava, do mesmo estabelecimento ou de outro, nem depois do F5;
    e o aviso de outra conta que sobrasse na aba não aparece, mesmo com o cargo igual.** **Prova:** o mesmo arquivo,
    "outro login na mesma aba não vê o aviso de quem estava, nem depois do F5" (o garçom do A entra sem o Sair), "o
    login de outro estabelecimento na mesma aba também não vê o aviso" (o administrador do B) e "o aviso guardado de
    outra conta não aparece para quem está na aba, mesmo com o cargo igual" (o aviso do gerente posto de volta na aba
    à mão, com o garçom do A também rebaixado a caixa: só a conta difere); `avisoDeAcessoGuardado.test.js`, "não volta
    para outro login" e "não volta para outro estabelecimento".
71. **O Sair e o fim da sessão por outro caminho tiram o aviso da aba: a mesma pessoa, entrando de novo, não o vê.**
    **Prova:** o mesmo arquivo, "o Sair leva o aviso guardado junto: a mesma pessoa, entrando de novo, não o vê" (o
    gerente do A entra de novo, ainda caixa: sem o Sair apagar a aba, a conta, o estabelecimento e o cargo bateriam) e
    "o fim da sessão por outra aba também apaga o aviso guardado"; os testes do ajuste da revisão (o SIGNED_OUT e a
    saída feita em outra aba) continuam passando.
72. **O cargo que mudou de novo antes do F5 não traz o aviso guardado: ele sai da aba, e a sessão fica com o cargo
    relido.** **Prova:** o mesmo arquivo, "o cargo que mudou de novo (a garçom) antes do F5..." e "o cargo que mudou de
    novo (de volta a gerente) antes do F5..." (primeiro um F5 com o mesmo cargo traz o aviso, depois o administrador
    muda o cargo e o F5 seguinte não traz "Seu cargo mudou para Caixa"); `avisoDeAcessoGuardado.test.js`, "não volta
    quando a releitura traz outro cargo".
73. **Aberta sem internet, a aba traz o aviso guardado que bate com a sessão da aba já na abertura, sem esperar a
    internet voltar; quando a internet volta, a releitura confirma o cargo e ele fica.** (Reescrito no ajuste da
    revisão do reteste 3: antes dizia que o aviso esperava a releitura de quando a internet voltasse, o que o escondia
    por até uma hora com o link do provedor caído; ver o critério 78.) **Prova:** o mesmo arquivo, "o F5 sem internet
    traz o aviso que bate com a sessão da aba; quando a internet volta, a releitura confirma o cargo e ele fica".
74. **O navegador sem armazenamento e o conteúdo que não é um aviso guardado por aqui não quebram a tela nem mostram
    texto estranho.** **Prova:** `avisoDeAcessoGuardado.test.js`, "o que não é um aviso guardado por aqui não aparece,
    e sai da aba", "o navegador sem armazenamento não quebra a tela" e "sem conta ou sem cargo não guarda nada" (era
    "sem conta, sem cargo ou sem frase" até o segundo ajuste da revisão do reteste 3, que tirou a frase do que é
    guardado).
75. **O `PDV.md` diz que o F5 não apaga o aviso, o que fica guardado, para quem ele volta, o cargo que mudou de novo, a
    abertura sem internet e que o aviso do cadastro desligado não é guardado.** **Prova:** leitura;
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do reteste 3 pela tela
Os testes foram escritos antes do código e rodados com o código do 2ffeb411: os 12 novos de
`AppContext.acessoMudado.test.jsx` falharam e os 16 de antes passaram
(`/tmp/claude-0/s/870365890291/scratchpad/aj-r3-acesso/vermelho-base-primeiro.txt`). Para a prova final, a minha
versão de `SessaoProvider.jsx` foi guardada fora do repositório, a do 2ffeb411 foi posta com
`git show 2ffeb411:src/context/SessaoProvider.jsx`, o arquivo de teste rodou e a minha versão voltou (conferida com
`cmp`); nenhum `git stash`. Saída em `/tmp/claude-0/s/870365890291/scratchpad/aj-r3-acesso/vermelho-final.txt`: 12
falhas e 16 passando. Nove param na primeira conferência depois do F5 ("received value must be a Node. Received has
type: Null", o aviso que sumiu); dois ("a aba guarda..." e "o Entendi antes de qualquer F5...") param em "expected []
to have a length of 1 but got +0" (nada guardado na aba); o da volta da internet para no fim, com o aviso `null`
depois da releitura. `avisoDeAcessoGuardado.test.js` falha na
importação sem o módulo novo.

Para ver que cada teste cobra a sua regra, e não só o F5, a minha versão foi trocada por uma versão com uma regra a
menos de cada vez, e restaurada depois (conferida com `cmp`):
- sem conferir o cargo guardado: falham só os 2 do cargo que mudou de novo;
- sem conferir a conta: falha só "o aviso guardado de outra conta não aparece...";
- o Entendi sem tirar da aba: falham só os 2 do Entendi;
- o fim da sessão sem tirar da aba: falha só "o fim da sessão por outra aba...";
- o Sair e o fim da sessão sem tirar da aba: falham o do Sair e o do fim da sessão;
- o login e o fim da sessão sem tirar da aba: falham o do outro login e o do fim da sessão.

### Decisões do reteste 3 pela tela
- **Na aba (sessionStorage), e não no localStorage.** O sessionStorage é desta aba e morre com ela, como a sessão
  `kora_session`; o localStorage é de todas as abas, e outra aba pode estar com outra conta.
- **O que fica guardado vai um pouco além de "só o que a tela mostra", e com motivo.** O pedido era guardar só o que a
  tela mostra (o cargo novo). Ficam a frase e o cargo novo, que são o que a tela mostra, e mais a conta (o `auth_id`
  do login, que a sessão da aba já guarda em `kora_session`) e o estabelecimento (o id que vem no login); desde o
  segundo ajuste da revisão do reteste 3, a frase não fica, e o resto continua igual. Sem esses
  dois ids, "só volta para o mesmo login e o mesmo estabelecimento" dependeria de todo caminho de saída lembrar de
  apagar a aba; com eles, o aviso de outra conta não aparece nem se um caminho esquecer, e o teste "o aviso guardado
  de outra conta não aparece..." prova isso (falha sem a conferência da conta). Os dois são identificadores, e não
  credencial: nenhum token, senha, e-mail, nome de login, nome ou permissão. A alternativa, prender o aviso ao relógio
  da sessão dentro de `kora_session`, mexeria em `src/utils/session.js`, fora do território deste ajuste.
- **A frase era guardada, e não refeita, até o segundo ajuste da revisão do reteste 3.** A parte do menu ("Algumas
  telas saíram do seu menu.") vem da comparação com a tela de antes, que o F5 perde; só o cargo não basta para
  refazê-la, e também não basta para saber se ela ainda é verdade (sonda R1). Por isso a frase deixou de ser guardada e
  de voltar inteira: a aba guarda o cargo, e o que volta é só a frase do cargo, refeita por `fraseDoCargoMudado`, a
  mesma do começo do aviso da tela (decisão abaixo).
- **Com internet, o aviso só volta depois da releitura do cadastro, e não na primeira pintura.** Mostrar o guardado
  antes da releitura faria a frase do cargo de antes piscar na tela quando o cargo mudou de novo. A abertura sem
  internet não relê o cadastro e segue com o cargo da sessão da aba: desde o ajuste da revisão do reteste 3 ela traz o
  aviso guardado que bate com esse cargo, sem esperar a internet voltar (critério 73, reescrito). A renovação do login,
  de hora em hora, também passa por `retomarAvisoGuardado`: com o aviso na tela é nada; com o Entendi já tocado, a aba
  está vazia e nada volta.
- **Comparar só o cargo, como pedido, e por isso voltar só a frase do cargo** (corrigida no segundo ajuste da revisão
  do reteste 3). As permissões não são guardadas (a mesma regra do que fica guardado). O cargo basta para saber se a
  frase do cargo ("Seu cargo mudou para Caixa.") ainda é verdade, mas não basta para a parte do menu ("Algumas telas
  saíram do seu menu."), que vem da comparação com a tela de antes do F5: antes do F5, o administrador pode dar ao
  caixa uma exceção com todas as telas, e depois do F5 ele é caixa com mais telas do que o gerente tinha (sonda R1).
  Por isso, em todo caminho em que o aviso volta da aba (a releitura da abertura com internet e as duas aberturas sem
  internet), ele volta só com a frase do cargo, montada pelo cargo guardado; antes do F5, a frase da tela continua
  inteira. Para a frase de telas mudadas sem mudar o cargo o cargo também não basta, e por isso ela não é guardada
  (ajuste da revisão do reteste 3).
- **O F5 não faz um aviso novo.** Quando o cargo mudou de novo antes do F5, o guardado sai e vale o cargo relido, sem
  outra frase: a abertura da página nunca comparou o cargo de antes com o relido, e continua sem comparar (Resíduos
  abaixo).
- **O aviso do cadastro desligado não é guardado.** Ele aparece na tela de login, depois do fim da sessão: não há
  sessão a que prendê-lo, e guardá-lo o mostraria a quem abrisse o login depois na mesma aba, num PDV dividido. Quem
  tenta entrar de novo lê "Usuário não encontrado ou inativo."
- **Todo fim de sessão tira o aviso da aba, com ou sem alguém em uso.** Na tela, o aviso só sai do estado com alguém em
  uso, porque o SIGNED_OUT da saída do cadastro desligado chega depois do aviso dele (ajuste da revisão, ponto 7). Na
  aba não há esse caso: o do desligado nunca é guardado.

### Edge cases do reteste 3 pela tela
- **A aba duplicada.** O navegador copia o sessionStorage para a aba nova, com a sessão e o aviso: as duas mostram o
  aviso até o Entendi de cada uma, como as duas seguem com a mesma sessão.
- **Só as telas mudaram, sem mudar o cargo** ("O administrador mudou o seu acesso. ..."). Este aviso não é guardado
  (ajuste da revisão do reteste 3): fica só na tela, e o F5 o apaga, com o menu relido. Guardado, ele voltava mesmo com
  o administrador tendo desfeito a mudança antes do F5, com o menu já inteiro, e ficava preso até o Entendi.
- **O navegador sem sessionStorage** (bloqueio, modo privado de alguns aparelhos): o aviso funciona como antes, só na
  tela, e o F5 o apaga.
- **O teto de 8 horas e a inatividade** encerram a sessão, e o aviso sai da aba com ela.

### Por que a tela continua intuitiva
O aviso diz por que o menu mudou e fica até a pessoa dizer que entendeu. O F5, que é a primeira coisa que muita gente
tenta quando o menu muda sem explicação, não apaga mais a explicação; e ela nunca aparece para outra pessoa que entra
na mesma aba, nem depois de o cargo mudar de novo, quando já não seria verdade.

### Resíduos do reteste 3 pela tela
- **O cargo que muda e o F5 antes de qualquer releitura com a tela aberta.** Quando o administrador muda o cargo e a
  pessoa aperta F5 antes de a releitura acontecer (a renovação do login, uma gravação recusada), a abertura põe o cargo
  novo sem frase nenhuma, como antes desta rodada: ela nunca comparou o cargo de antes do F5 com o relido. O mesmo vale
  para o cargo que mudou de novo depois de um aviso (critério 72). Dizer o cargo novo também nesse caso pede comparar,
  na abertura, a sessão da aba com o cadastro relido, com cuidado com a matriz por cargo que não pôde ser lida (que
  daria um aviso falso de telas mudadas); fica para um item próprio.

### Resultado do build do reteste 3 pela tela
- **Testes novos: 21.** 12 em `AppContext.acessoMudado.test.jsx` (todos vistos falhando com o `SessaoProvider.jsx` do
  2ffeb411) e 9 em `avisoDeAcessoGuardado.test.js` (o módulo é novo; sem ele, o arquivo falha na importação).
- `npm run lint`: limpo.
- `npm test`: 794 arquivos e 12981 testes; 12978 passaram e 3 falharam com a máquina carregada pelos três ajustes em
  paralelo (carga perto de 12): dois estouraram o tempo de 5 s (`manuaisRotulosGuard.test.js` e um teste de
  `src/pages/delivery/ProdutoModal.test.jsx`) e um de `src/features/relatorios/desktop/DeliveryReport.test.jsx` ("sem
  conseguir ler os pedidos, também") recebeu `{ falhou: false }` na última exportação (a corrida do teste foi corrigida
  no ajuste da revisão do reteste 3, critério 81). Nenhum dos três toca na sessão
  nem neste ajuste. Rodados de novo sozinhos, os três arquivos passaram (78 de 78), e o do Delivery passou mais três
  vezes seguidas (22 de 22 em cada).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou, e nenhum banco foi aberto neste ajuste; nada foi lido nem testado em
  produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste; o espelho local (portas 54322 e 4173) não foi tocado.

## Ajuste da revisão do reteste 3
Ajuste da revisão da rodada 300 (branch `integ-r3-acesso2-ajuste-a`, por cima do e2aba4a1 da `integracao-qa-2412`). A
revisão independente do 6214f8ec (o aviso de cargo mudado que sobrevive ao F5, já mesclado no e2aba4a1) aprovou com
quatro pontos menores. Os quatro foram conferidos no código antes de mexer, e os quatro se confirmaram. Sem migration e
sem cenário de banco; nada foi lido nem testado em produção, e as migrations da branch (20270412, 20270413 e 20270430)
não foram tocadas.

### O que mudou
- **Ponto 1, a frase de telas mudadas ficava presa depois do F5 (menor).** Conferido no e2aba4a1: `conferirMeuCadastro`
  guardava na aba todo aviso que a releitura mostrava, inclusive "O administrador mudou o seu acesso. Algumas telas
  saíram do seu menu.", que aparece quando só as telas mudam e o cargo não; e `avisoDeAcessoQueVolta` só confere a
  conta, o estabelecimento e o cargo. A sonda P1 da revisão, refeita como teste: o gerente do A, no Cadastro de
  Produtos, ganha a exceção `{ produtos: false }`, a renovação do login relê o cadastro e mostra o aviso; o
  administrador desfaz a exceção (volta a `null`); depois do F5, `currentUser.permissions.produtos` é `true` e a mesma
  frase continuava na tela, presa até o Entendi, porque as releituras seguintes comparam o estado de depois do F5 com
  ele mesmo. Agora só o aviso que muda o cargo vai para a aba (`mostrarAvisoDeAcesso(aviso, quem, { mudouOCargo })`,
  com `mudouOCargo` quando o cargo relido é diferente do da tela). O de telas mudadas fica só na tela, como antes do
  reteste 3, e o F5 o apaga, com o menu relido. Quando ele toma o lugar de um aviso de cargo na tela, o de cargo sai da
  aba também: a aba guarda só o aviso de cargo que está na tela (Decisões, abaixo).
- **Ponto 2, a abertura sem internet escondia o aviso por até uma hora (menor).** Conferido no e2aba4a1: no ramo da
  abertura sem internet (`cadastroNaoLidoRef.current = true`, o cadastro não lido por falha de rede), nada retomava o
  aviso guardado, e a releitura só vinha com o evento "online", a renovação do login, uma gravação recusada ou outro
  F5. Com o link do provedor caído e o `navigator.onLine` ainda `true` (o caso que o próprio `SessaoProvider` chama de
  "o mais comum do restaurante"), a volta do link não dispara o evento "online", e o aviso ficava escondido até a
  renovação do login, de hora em hora. A sonda P5 da revisão, refeita como teste: F5 com o banco fora, o aviso `null` e
  o cargo caixa; o banco volta sem o evento, e o aviso continuava `null`. Agora a abertura sem internet chama
  `retomarAvisoDaSessaoDaAba`, que confere o aviso guardado com a conta e o cargo da própria sessão da aba
  (`lerSessao().user.auth_id` e `.role`) e com o estabelecimento do login (`tenantIdRef`, tirado do token na mesma
  abertura). Sem releitura possível, a aba já roda com o cargo do `kora_session`, então nenhuma frase de cargo antigo
  pisca. Quando a releitura vem e o cargo é outro, ela troca o aviso pelo do cargo novo, como em qualquer releitura;
  com o mesmo cargo, ele fica. O mesmo vale para a outra abertura sem internet, a do login vencido que não pôde ser
  renovado, que abre pela cópia do aparelho (Decisões, abaixo).
- **Ponto 3, a corrida de `src/features/relatorios/desktop/DeliveryReport.test.jsx` (menor, fora do diff).**
  Conferido: "sem conseguir ler as vendas canceladas, a exportação recebe null, e não zeros" e "sem conseguir ler os
  pedidos, também" conferiam `onExportar.mock.calls.at(-1)` logo depois do `findByText`. O efeito que chama
  `onExportar` roda depois da pintura, e a frase de erro pode estar na tela antes dele: com a máquina carregada, a
  última chamada ainda era a de "lendo", `[null, { falhou: false }]`. As duas conferências viraram
  `await waitFor(() => expect(onExportar.mock.calls.at(-1)).toEqual([null, { falhou: true }]))`. As outras leituras
  de `mock.calls.at(-1)` no arquivo já vêm depois de um `waitFor` sobre a mesma chamada, e a de "enquanto lê" roda
  logo depois do `render`, cujo `act` já roda os efeitos; ficaram como estão. O componente não mudou.
- **Ponto 4, o texto do reteste 3 (menor).** "O que mudou", primeiro item, dizia que os 12 testes falham "todos ...
  pelo mesmo motivo: depois do F5 o aviso é `null`", e "Os testes vistos falhando" dizia, certo, que dois param na aba
  vazia e um só no fim. Rodado de novo o arquivo de teste do e2aba4a1 com o `SessaoProvider.jsx` do 2ffeb411
  (`/tmp/claude-0/s/870365890291/scratchpad/aj-r300-acesso2/item4-2ffeb411.txt`, 12 falhas e 16 passando): nove
  param no aviso `null` depois do F5 (sete testes e os dois casos do `it.each` do cargo que mudou de novo, linhas 443,
  473, 501, 517, 536, 550, 566 e 586), dois na aba vazia ("expected [] to have a length of 1 but got +0", linhas 455
  e 487) e um no fim, depois da volta da internet (linha 608). O primeiro item agora diz isso.

### Arquivos do ajuste
- `src/context/SessaoProvider.jsx` (só o aviso de acesso: `mostrarAvisoDeAcesso` com `mudouOCargo`, e
  `retomarAvisoDaSessaoDaAba` nas duas aberturas sem internet) e `src/context/AppContext.acessoMudado.test.jsx` (10
  testes novos e o do critério 73 reescrito).
- `src/features/usuarios/regras/avisoDeAcessoGuardado.js` (só o comentário do começo).
- `src/features/relatorios/desktop/DeliveryReport.test.jsx` (só as duas conferências).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o parágrafo do aviso de cargo mudado) e este spec: esta seção e, no reteste 3,
  "O que mudou", o critério 73, as Decisões, o Edge case das telas e uma nota no resultado do build.

### Critérios de aceite do ajuste da revisão do reteste 3
76. **Só o aviso que muda o cargo fica guardado na aba. O de telas mudadas sem mudar o cargo fica só na tela, e o F5 o
    apaga com o menu relido; na sonda P1, a frase não fica presa depois de o administrador desfazer a mudança.**
    **Prova:** `AppContext.acessoMudado.test.jsx`, "a sonda P1: o administrador desfaz a exceção antes do F5, e a frase
    de telas não volta com o menu já inteiro" (antes: o aviso continuava na tela depois do F5, linha 649), "o aviso de
    telas mudadas sem mudar o cargo fica só na tela: a aba não o guarda, e o F5 o perde com o menu relido" (antes: a aba
    guardava a frase, linha 655) e "o aviso que muda o cargo continua guardado, com o cargo relido" (passa antes e
    depois; falha se o aviso de cargo deixar de ser guardado).
77. **O aviso de telas que toma o lugar do de cargo na tela tira o de cargo da aba; a renovação seguinte, sem mudança,
    não troca a frase da tela pela de antes, e o F5 não traz frase nenhuma.** **Prova:** o mesmo arquivo, "o aviso de
    telas que toma o lugar do de cargo na tela tira o de cargo da aba: o F5 não traz frase nenhuma" (antes: a aba
    guardava o de telas, linha 671).
78. **Aberta sem internet, com o link do provedor caído e sem o evento "online", a aba traz já na abertura o aviso
    guardado que bate com a sessão da aba; ele fica quando o banco volta e quando a renovação do login relê o cadastro
    com o mesmo cargo. Vale também para a abertura com o login vencido sem internet.** **Prova:** o mesmo arquivo, "a
    sonda P5: com o banco fora e sem o evento "online", o aviso aparece já na abertura e fica quando o banco volta"
    (antes: `null` na abertura, linha 712), "também com o login vencido sem internet (a abertura pela cópia do
    aparelho)" (antes: `null`, linha 734) e o teste do critério 73, reescrito (antes: `null` na abertura, linha 603).
79. **A abertura sem internet não traz o aviso guardado de outra conta, de outro estabelecimento ou de outro cargo que
    o da sessão da aba, e ele sai da aba.** **Prova:** o mesmo arquivo, "não traz o aviso guardado de outra conta, e
    ele sai da aba", "... de outro estabelecimento ..." e "... de outro cargo ..." (o guardado trocado à mão, com o
    gerente do A como caixa na aba; antes: a abertura sem internet nem olhava a aba, e os três paravam na aba que
    continuava com o aviso, linha 750).
80. **A releitura que vem depois da abertura sem internet, com outro cargo, troca o aviso trazido na abertura pelo do
    cargo novo, e a aba passa a guardar o novo.** **Prova:** o mesmo arquivo, "a releitura que vem depois com outro
    cargo troca o aviso trazido na abertura" (antes: não havia aviso a trocar, linha 757).
81. **`DeliveryReport.test.jsx` espera o efeito da exportação, sem corrida, e o componente não muda.** **Prova:** com
    um atraso de 30 ms no efeito que avisa a exportação quando a leitura falha (só nesse caso, e cancelado quando o
    efeito sai, como um efeito de verdade), guardado fora do repositório e desfeito depois, os dois testes de antes
    falham com "expected [ null, { falhou: false } ] to deeply equal [ null, { falhou: true } ]", a mesma falha do CI
    carregado (`delivery-corrida-antes.txt`), e os de agora passam com o mesmo atraso (22 de 22,
    `delivery-corrida-depois-com-atraso.txt`); sem o atraso, o arquivo passou cinco vezes seguidas (22 de 22 em cada,
    `delivery-estavel-5x.txt`); o `git diff` do componente está vazio.
82. **O "O que mudou" do reteste 3 diz os números certos dos testes vistos falhando: nove no aviso `null` depois do
    F5, dois na aba vazia e um no fim, depois da volta da internet.** **Prova:** o arquivo de teste do e2aba4a1 rodado
    de novo com o `SessaoProvider.jsx` do 2ffeb411 (`item4-2ffeb411.txt`, ponto 4 acima).
83. **O `PDV.md` e o spec dizem a regra de agora: só o aviso que muda o cargo é guardado; o de telas fica só na tela e
    tira da aba o de cargo; a abertura sem internet traz o aviso guardado que bate com a sessão da aba, e a releitura
    que vem depois o troca se o cargo mudou.** **Prova:** leitura (`PDV.md`, o item "Quem perde o cargo com a tela
    aberta fica sabendo"; este spec, no reteste 3: "O que mudou", o critério 73, as Decisões e o Edge case "Só as telas
    mudaram"); `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do ajuste da revisão do reteste 3
Os arquivos citados ficam em `/tmp/claude-0/s/870365890291/scratchpad/aj-r300-acesso2/`. Os testes foram escritos antes
do código e rodados com o `SessaoProvider.jsx` do e2aba4a1 (`vermelho-base-primeiro.txt`): 10 falhas e 28 passando.
Para a prova final, a minha versão foi guardada fora do repositório, a do e2aba4a1 foi posta com
`git show e2aba4a1:src/context/SessaoProvider.jsx`, o arquivo de teste rodou e a minha versão voltou (conferida com
`cmp`); nenhum `git stash`. Saída em `vermelho-final.txt`: as mesmas 10 falhas, cada uma no motivo do seu critério (a
linha está em cada critério acima). O décimo teste novo, "o aviso que muda o cargo continua guardado, com o cargo
relido", passa com o código de antes de propósito: ele protege o que o ponto 1 não podia mudar.

Para ver que cada teste cobra a sua regra, a minha versão foi trocada por uma versão com uma regra a menos de cada vez,
e restaurada depois (conferida com `cmp`):
- guardar todo aviso, sem olhar se o cargo mudou: falham só os 3 do ponto 1 que falharam antes;
- nunca guardar aviso nenhum: falham 20 testes, entre eles "o aviso que muda o cargo continua guardado, com o cargo
  relido", o único teste novo que passa com o código de antes;
- o aviso de telas sem tirar o de cargo da aba: falha só "o aviso de telas que toma o lugar do de cargo...";
- sem retomar no ramo do cadastro não lido: falham os 6 desse ramo (o do critério 73, a sonda P5, os três de outra
  conta, outro estabelecimento e outro cargo, e o da troca);
- sem retomar no ramo do login vencido: falha só "também com o login vencido sem internet...";
- retomar sem conferir (mostrar o que estiver na aba): falham só os três de outra conta, outro estabelecimento e outro
  cargo.

### Decisões do ajuste da revisão do reteste 3
- **O aviso de telas que toma o lugar do de cargo tira o de cargo da aba.** Havia duas saídas. Deixado na aba, o
  guardado deixa de ser o que está na tela: a renovação do login seguinte, sem mudança, passa por
  `retomarAvisoGuardado` e trocaria sozinha a frase da tela pela de antes, e o F5 mostraria uma frase que já não estava
  na tela. Tirado, a regra fica simples: a aba guarda o aviso de cargo que está na tela, e mais nada. O custo é o F5
  depois do aviso de telas não trazer frase nenhuma, como o de telas sozinho, com o menu relido. (Desde o segundo
  ajuste da revisão do reteste 3, a volta da aba nunca troca a frase que já está na tela; o motivo que fica é o do F5.)
- **As duas aberturas sem internet retomam o aviso, e não só a do cadastro não lido.** A revisão apontou o ramo do
  `cadastroNaoLidoRef`. O outro, o do login vencido que não pôde ser renovado (`navigator.onLine === false`, ou o
  servidor de login sem resposta), também abre sem ler o cadastro e com o cargo da sessão da aba. Sem o aviso ali, o
  `PDV.md` precisaria de uma regra para cada ramo, e quem abrisse sem internet mais de uma hora depois da última
  renovação ficaria sem o aviso até a internet voltar. A conferência é a mesma: a conta da aba (a abertura já confirmou,
  com `tokenDeOutraConta`, que o token guardado é dela), o estabelecimento do token vencido (o mesmo que carimba a
  cópia e a fila) e o cargo da aba.
- **A conta e o cargo vêm da sessão da aba, e o estabelecimento, do token.** Como pediu a revisão. O `kora_session` não
  guarda o estabelecimento, e o token é de onde a abertura já tira o da sessão. Um `kora_session` sem `auth_id` não bate
  com nada, e o guardado sai da aba (falha fechado).
- **Os três testes de outra conta, de outro estabelecimento e de outro cargo param, antes, na aba que continua com o
  aviso.** Com o código de antes, a abertura sem internet nem olhava a aba: o aviso não aparecia por isso, e não por
  conferir. O que separa os três de um teste que passaria à toa é a aba vazia depois da abertura (o
  `avisoDeAcessoQueVolta` tira da aba o que não bate) e a mutação "retomar sem conferir", que só eles pegam.
- **O teste do critério 73 foi reescrito, e não apagado.** Ele dizia que a abertura sem internet não trazia o aviso,
  que é justamente a regra que o ponto 2 muda. Agora diz que traz, e continua conferindo que a volta da internet (o
  evento "online") relê o cadastro e mantém o aviso.
- **O evento "online" continua.** A releitura dele segue valendo para confirmar o cargo, as telas e o cadastro
  desligado; o ponto 2 só deixa de depender dele para mostrar o aviso.
- **Nada novo é guardado.** O aviso guardado continua só com a frase, o cargo, a conta (`auth_id`) e o
  estabelecimento (a frase saiu no segundo ajuste da revisão do reteste 3); a retomada só lê a sessão da aba, que já
  existia, e nada vai para log nem console.

### Edge cases do ajuste da revisão do reteste 3
- **A carga com internet trocou o cargo sem aviso** (a lista de usuários traz o cargo novo pelo efeito `[users]`, sem
  a releitura comparar): a sessão da aba fica com o cargo novo, e o aviso guardado, com o antigo. Na abertura sem
  internet seguinte ele não bate e sai da aba (o caso "de outro cargo" do critério 79).
- **A releitura depois da abertura sem internet acha o cadastro desligado:** `encerrarSessao` tira o aviso da tela e
  da aba, e o login mostra a frase do desligado, como antes.
- **A aba duplicada sem internet:** as duas abrem com a mesma sessão e o mesmo aviso, até o Entendi de cada uma.
- **O aviso de telas com a aba vazia, na renovação de hora em hora:** `retomarAvisoGuardado` não acha nada, e a tela
  fica com o aviso de telas até o Entendi.

### Por que a tela continua intuitiva
A frase na tela continua sendo verdade sobre o que a pessoa vê. A de cargo volta depois do F5 só com o cargo conferido;
a de telas, que só a tela de antes do F5 podia confirmar, não volta com o menu já diferente. Sem internet, quem aperta
F5 continua vendo por que o menu mudou, já na abertura, sem depender de um aviso do navegador que, com o link do
provedor caído, nunca chega.

### Resíduos do ajuste da revisão do reteste 3
- **O aviso de telas não sobrevive ao F5.** É a saída 1 da revisão: só o cargo não diz se a frase de telas ainda é
  verdade. Guardar também as telas que mudaram, para conferir no F5, guardaria permissões na aba, contra a regra do que
  fica guardado.
- **O F5 antes de qualquer releitura continua sem frase** (Resíduos do reteste 3); este ajuste não mexe nisso.

### Resultado do build do ajuste da revisão do reteste 3
- **Testes novos: 10**, todos em `AppContext.acessoMudado.test.jsx`, mais o do critério 73 reescrito. Nove dos novos e
  o reescrito foram vistos falhando com o `SessaoProvider.jsx` do e2aba4a1, cada um no motivo do seu critério; o décimo
  novo protege o que não podia mudar (passa antes e depois, e falha sem guardar o aviso de cargo).
  `DeliveryReport.test.jsx` não ganhou teste: as duas conferências mudaram, com a corrida mostrada antes e o arquivo
  estável depois (critério 81).
- `npm run lint`: limpo.
- `npm test`: 796 arquivos e 13005 testes, todos passando (com a máquina em carga perto de 8).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou, e nenhum banco foi aberto neste ajuste; nada foi lido nem testado em
  produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste; o espelho local (portas 54322 e 4173) não foi tocado.

## Segundo ajuste da revisão do reteste 3
Ajuste da revisão da rodada 300 (branch `integ-r3-acesso3-ajuste-a`, por cima do da520c7d da `integracao-qa-2412`). A
revisão independente do b126f3c7 (o ajuste da revisão do reteste 3, já mesclado no da520c7d) aprovou com um ponto
menor, conferido no código antes de mexer e confirmado. Sem migration e sem cenário de banco; nada foi lido nem testado
em produção, e as migrations da branch (20270412, 20270413 e 20270430) não foram tocadas.

### O que mudou
- **A frase do menu voltava depois do F5 sem a tela de antes para confirmá-la (menor).** Conferido no da520c7d:
  `avisoDeAcessoQueVolta` devolvia a frase guardada inteira (`guardado.mensagem`) sempre que a conta, o
  estabelecimento e o cargo batiam, e a decisão "Comparar só o cargo" dizia que o cargo bastava para saber se a frase
  ainda é verdade. Basta para a frase do cargo, e não para a do menu, que `avisoDoAcessoMudado` monta comparando as
  telas de antes e de depois, e a tela de antes o F5 perde. A sonda R1 da revisão, refeita como teste: o gerente do A
  é rebaixado a caixa e vê "Seu cargo mudou para Caixa. Algumas telas saíram do seu menu." (guardado com o cargo
  caixa); antes do F5 o administrador dá ao caixa uma exceção com todas as telas; depois do F5 com internet, a sessão é
  caixa com todas as permissões ligadas, mais do que o gerente tinha, e a mesma frase voltava, presa até o Entendi (as
  releituras seguintes comparam o estado de depois do F5 com ele mesmo).
- **A correção, decidida pelo integrador.** Em todo caminho em que o aviso volta da aba (a releitura da abertura com
  internet e as duas aberturas sem internet: a do cadastro não lido e a do login vencido), ele volta só com a frase do
  cargo, montada pelo cargo guardado: "Seu cargo mudou para Caixa.", ou "Seu cargo mudou." quando o sistema não conhece
  o cargo. A montagem saiu de `avisoDoAcessoMudado` para uma função exportada, `fraseDoCargoMudado(cargo)`, em
  `src/features/usuarios/regras/acessoMudado.js`: o aviso da tela a usa no começo da frase, e `avisoDeAcessoQueVolta`
  devolve `fraseDoCargoMudado(guardado.cargo)`. As duas frases nunca divergem. Antes do F5, a frase da tela continua
  inteira.
- **A frase deixou de ser guardada.** Como ela já não é usada na volta, a aba guarda só a conta, o estabelecimento e o
  cargo (`guardarAvisoDeAcesso({ conta, estabelecimento, cargo })`), na mesma chave `kora.aviso-de-acesso.v1`. O aviso
  de cargo guardado no formato antigo, com `mensagem`, continua funcionando e volta só com a frase do cargo; o aviso de
  telas que o primeiro formato também guardava é descartado (Decisões, abaixo, e o ajuste do integrador no fim).
- **A volta da aba não troca a frase que já está na tela.** A releitura sem mudança (a renovação do login, de hora em
  hora) também passa por `retomarAvisoGuardado`. Antes do F5 a tela tem a frase inteira, e a volta trocaria por conta
  própria "Seu cargo mudou para Caixa. Algumas telas saíram do seu menu." por "Seu cargo mudou para Caixa.". Agora a
  volta só preenche a tela sem frase (`setAvisoDeAcesso((naTela) => naTela ?? doCargo)`), que é a do F5.

### Arquivos do ajuste
- `src/features/usuarios/regras/acessoMudado.js` (`fraseDoCargoMudado`, nova, usada por `avisoDoAcessoMudado`) e
  `acessoMudado.test.js` (4 testes novos).
- `src/features/usuarios/regras/avisoDeAcessoGuardado.js` (guarda três campos, devolve a frase do cargo, e o comentário
  do topo) e `avisoDeAcessoGuardado.test.js` (2 testes novos e os outros ajustados ao formato sem a frase).
- `src/context/SessaoProvider.jsx` (só o aviso de acesso: `mostrarAvisoDeAcesso` guarda sem a frase, e
  `retomarAvisoGuardado` só preenche a tela sem frase) e `src/context/AppContext.acessoMudado.test.jsx` (5 testes
  novos; os que conferem a frase depois do F5 passam a conferir a frase do cargo, exata, e os de antes do F5 continuam
  com a inteira).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o parágrafo do aviso de cargo mudado) e este spec: esta seção e, mais acima, a
  decisão "Comparar só o cargo", a decisão "A frase era guardada", a decisão do que fica guardado, "A correção" do
  reteste 3, os critérios 68 e 74 e duas decisões do ajuste da revisão do reteste 3, que diziam que a frase é guardada
  ou que a volta da aba troca a frase da tela.

### Critérios de aceite do segundo ajuste da revisão do reteste 3
84. **Depois do F5 com internet, o aviso guardado volta só com a frase do cargo, montada pelo cargo guardado; na sonda
    R1, a frase do menu não volta, nem com a renovação seguinte, e o Entendi tira o aviso.** **Prova:**
    `AppContext.acessoMudado.test.jsx`, "a sonda R1: o caixa ganha todas as telas antes do F5, e a frase do menu não
    volta" (a sessão depois do F5 é caixa com todas as permissões; antes: a frase inteira, linha 816), e os testes do
    reteste 3 que conferem a frase depois do F5 com internet, agora com a frase exata (`fraseDoAviso()`, o texto do
    aviso inteiro, e não um pedaço): "o F5 com o aviso à vista traz o aviso de volta..." (linha 462), "Entendi tira o
    aviso da aba também..." (494), "outro login na mesma aba..." (522), "o aviso guardado de outra conta..." (538), "o
    login de outro estabelecimento..." (557), "o Sair leva o aviso guardado junto..." (571), "o fim da sessão por outra
    aba..." (587) e os dois casos de "o cargo que mudou de novo..." (607); antes, todos com a frase inteira.
85. **Nas duas aberturas sem internet, o aviso guardado também volta só com a frase do cargo, e a releitura que vem
    depois com o mesmo cargo o mantém assim.** **Prova:** o mesmo arquivo, o teste do critério 73 (linha 624), "a sonda
    P5..." (733), "também com o login vencido sem internet..." (755) e "a releitura que vem depois com outro cargo troca
    o aviso trazido na abertura" (778, que confere a frase do cargo trazida na abertura antes da troca); antes, todos
    com a frase inteira.
86. **Antes do F5, a frase da tela continua inteira: a releitura que muda o cargo mostra a frase com o menu, e a
    renovação sem mudança não a troca pela do cargo sozinha.** **Prova:** o mesmo arquivo, `gerenteRebaixadoComAviso`
    confere a frase inteira e exata em todos os testes que partem dele, e "antes do F5, a renovação sem mudança deixa a
    frase inteira na tela" (passa antes e depois de propósito: protege o que não podia mudar; com a volta da aba
    trocando a frase da tela, `setAvisoDeAcesso(doCargo)`, falha só ele, `mutacao-set-direto.txt`).
87. **A aba guarda só a conta, o estabelecimento e o cargo, sem a frase, e nada vai para o localStorage.** **Prova:** o
    mesmo arquivo, "a aba guarda só o cargo novo e de quem é, sem a frase..." (antes: as quatro chaves, com
    `mensagem`, linha 479) e "o aviso que muda o cargo continua guardado, com o cargo relido" (antes: com `mensagem`,
    linha 707); `avisoDeAcessoGuardado.test.js`, "guarda só a conta, o estabelecimento e o cargo novo, sem a frase"
    (antes: com a frase, linha 39).
88. **O aviso guardado no formato antigo, com a frase inteira, continua valendo: a frase dele nunca é lida, e volta a do
    cargo, com internet, sem internet e com o login vencido; quando não bate, sai da aba como qualquer outro.**
    **Prova:** o mesmo arquivo, os três casos de "o aviso guardado no formato de antes, com a frase inteira, volta ...
    só com a frase do cargo" (o guardado reescrito à mão com `mensagem`; antes: a frase inteira, linha 853);
    `avisoDeAcessoGuardado.test.js`, "o aviso guardado no formato de antes, com a frase inteira, continua valendo, mas
    volta só a frase do cargo" (antes: a frase inteira, linha 64).
89. **A frase do cargo é montada num lugar só, `fraseDoCargoMudado`, usada pelo aviso da tela e pela volta da aba; o
    cargo que o sistema não conhece não aparece cru.** **Prova:** `acessoMudado.test.js`, os quatro testes de "a frase
    do cargo mudado, sozinha" (o nome que a tela usa; o cargo desconhecido, vazio, nulo, `toString` e `__proto__` dão
    "Seu cargo mudou."; o aviso da tela começa por ela em todo caso de cargo mudado; as regras de escrita); antes, a
    função não existia ("fraseDoCargoMudado is not a function"). `avisoDeAcessoGuardado.test.js`, "a frase que volta é
    a do cargo guardado, montada como na tela" (antes: linha 54). Os testes de `avisoDoAcessoMudado` de antes passam sem
    mudança.
90. **O `PDV.md`, a decisão "Comparar só o cargo", o comentário do topo de `avisoDeAcessoGuardado.js` e as passagens do
    spec que diziam que a frase é guardada dizem a regra de agora.** **Prova:** leitura (`PDV.md`, o item "Quem perde o
    cargo com a tela aberta fica sabendo"; este spec, os lugares listados em Arquivos do ajuste);
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes do segundo ajuste da revisão do reteste 3
Os arquivos citados ficam em `/tmp/claude-0/s/870365890291/scratchpad/aj2-r300-acesso3/`. Os testes foram escritos
antes do código e rodados com o código do da520c7d (`vermelho-base-primeiro.txt`): 27 falhas e 53 passando nos quatro
arquivos de regra e de sessão. Para a prova final, as minhas versões de `SessaoProvider.jsx`,
`avisoDeAcessoGuardado.js` e `acessoMudado.js` foram guardadas fora do repositório, as do da520c7d foram postas com
`git show da520c7d:<caminho> > <caminho>`, os três arquivos de teste rodaram e as minhas versões voltaram (conferidas
com `cmp`); nenhum `git stash`. Saída em `vermelho-final.txt`: 27 falhas e 41 passando.
- 10 dos 11 testes novos falham: os 4 de `acessoMudado.test.js` (a função não existia), os 2 de
  `avisoDeAcessoGuardado.test.js` (a frase inteira, ou a função que não existia) e 4 de `AppContext.acessoMudado`
  (a sonda R1 e os três do formato antigo, com a frase inteira depois do F5). O décimo primeiro, "antes do F5, a
  renovação sem mudança deixa a frase inteira na tela", passa antes de propósito (critério 86).
- 17 testes ajustados falham, cada um no motivo da regra nova: 15 de `AppContext.acessoMudado` (13 com a frase inteira
  depois do F5, e os dois do que é guardado, com a chave `mensagem`) e 2 de `avisoDeAcessoGuardado.test.js` (o que é
  guardado, com a frase, e o que volta, a frase inteira, ou nada sem ela). A linha de cada um está nos critérios.

Para ver que o teste de guarda cobra a sua regra, a minha versão de `SessaoProvider.jsx` foi trocada por uma em que a
volta da aba troca a frase da tela (`setAvisoDeAcesso(doCargo)`) e restaurada depois (conferida com `cmp`): falha só
"antes do F5, a renovação sem mudança deixa a frase inteira na tela", com "expected 'Seu cargo mudou para Caixa.' to be
'Seu cargo mudou para Caixa. Algumas t…'" (`mutacao-set-direto.txt`).

### Decisões do segundo ajuste da revisão do reteste 3
- **A frase sai do que é guardado, e o formato antigo continua funcionando, em vez de ser descartado.** O guardado
  antigo tem os três campos que a volta confere: volta a frase do cargo, como no novo. (Ajuste do integrador, no fim:
  o formato antigo não era um só, e o aviso de telas do primeiro deles é descartado.)
  Descartá-lo apagaria a explicação de quem estivesse com o aviso à vista na hora da publicação, sem ganho nenhum. A
  frase antiga fica na aba até o Entendi, o Sair ou o fim da sessão, como qualquer aviso guardado, e era o mesmo texto
  que já estava na tela; nada novo vai para a aba.
- **A chave continua `kora.aviso-de-acesso.v1`.** O formato novo é o antigo sem um campo, e o código novo lê os dois.
  Uma chave nova deixaria o guardado antigo esquecido na aba, fora do alcance do Entendi e do Sair. Se a publicação
  for desfeita, o código de antes lê o guardado novo (sem `mensagem`) como inválido, tira da aba sem erro, e o aviso
  some no F5, como antes do reteste 3.
- **A volta da aba só preenche a tela sem frase.** A frase na tela e o aviso guardado são sempre o mesmo aviso: a aba
  guarda só o aviso de cargo que está na tela (ajuste da revisão do reteste 3), e todo caminho que tira a frase da tela
  tira o guardado da aba (o Entendi, o Sair, o login, o fim da sessão). Então não trocar a frase da tela não perde
  nada, e garante que antes do F5 ela continua inteira. Depois do F5 a tela começa sem frase, e a do cargo entra.
- **A releitura que muda as telas depois do F5 continua trocando a frase do cargo pela de telas**, como antes: ela
  compara a tela de depois do F5 com o cadastro relido, e a frase dela é verdade sobre o menu que a pessoa vê; o de
  telas tira o de cargo da aba (ajuste da revisão do reteste 3).
- **Sem guardar as permissões para manter a parte do menu.** Conferir no F5 se a parte do menu ainda é verdade pediria
  guardar as telas de antes na aba, contra a regra do que fica guardado; a frase do cargo é verdade com o cargo
  conferido, e o menu que a pessoa vê já mostra as telas.

### Edge cases do segundo ajuste da revisão do reteste 3
- **A sonda R1 sem internet.** A abertura sem internet segue com as permissões da sessão da aba, de antes da exceção, e
  traz só a frase do cargo. Quando a releitura vem, ela compara a tela com o cadastro relido e mostra "O administrador
  mudou o seu acesso. Novas telas entraram no seu menu.", que tira o de cargo da aba.
- **O cargo que o sistema não conhece** (um cargo novo sem rótulo): a volta diz "Seu cargo mudou.", como o aviso da
  tela, sem o nome cru.
- **O guardado antigo com a frase quebrada** (não texto): nenhum formato escreveu isso; é descartado e sai da aba
  (ajuste do integrador, no fim).
- **A aba duplicada:** abre como um F5 e traz só a frase do cargo; a original segue com a frase que já tinha (inteira,
  se ainda não foi recarregada), cada uma até o seu Entendi.

### Por que a tela continua intuitiva
A frase na tela é sempre verdade sobre o que a pessoa vê. Na hora em que o cargo muda, ela diz o cargo novo e o que
aconteceu com o menu, comparado com a tela que estava aberta. Depois do F5, a tela de antes já não existe para
comparar, e a frase diz só o que o cargo confirma: "Seu cargo mudou para Caixa."; o próprio menu mostra as telas.
Nenhuma frase do menu fica presa dizendo que telas saíram quando entraram.

### Resíduos do segundo ajuste da revisão do reteste 3
- **Depois do F5 o aviso não diz se o menu perdeu ou ganhou telas.** É a correção decidida: só a tela de antes do F5
  confirmava essa parte. O menu à vista mostra as telas.
- **O F5 antes de qualquer releitura continua sem frase** (Resíduos do reteste 3); este ajuste não mexe nisso.

### Resultado do build do segundo ajuste da revisão do reteste 3
- **Testes novos: 11.** 4 em `acessoMudado.test.js`, 2 em `avisoDeAcessoGuardado.test.js` e 5 em
  `AppContext.acessoMudado.test.jsx`. Dez foram vistos falhando com o código do da520c7d, cada um no motivo do seu
  critério; o décimo primeiro protege o que não podia mudar (passa antes e depois, e falha na mutação que troca a frase
  da tela). Mais 17 testes ajustados à regra nova, também vistos falhando com o código do da520c7d.
- `npm run lint`: limpo.
- `npm test`: 797 arquivos e 13045 testes, todos passando (com a máquina em carga perto de 4); os guardas de
  `src/lib/` (travessão, emoji e os outros) rodaram de novo depois da última edição deste spec: 155 arquivos e 2063
  testes passando.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou, e nenhum banco foi aberto neste ajuste; nada foi lido nem testado em
  produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste; o espelho local (portas 54322 e 4173) não foi tocado.

### Ajuste do integrador sobre o segundo ajuste (revisão do 3fccac46)
A revisão independente do 3fccac46 aprovou com dois pontos menores, conferidos no código e corrigidos pelo integrador
na própria branch de integração.

1. **O formato antigo com `mensagem` não era um só.** No primeiro guardado (6214f8ec, antes do b126f3c7), a mesma chave
   guardava também o aviso de telas sem mudança de cargo, com o cargo de sempre, por exemplo `{ cargo: "gerente",
   mensagem: "O administrador mudou o seu acesso. Algumas telas saíram do seu menu." }`. O 3fccac46 nunca lia a
   `mensagem` e devolvia a frase do cargo, então depois do F5 a tela dizia "Seu cargo mudou para Gerente." a quem nunca
   teve o cargo mudado (sonda S5). O alcance era pequeno (só uma aba que rodou o build do 6214f8ec, que não chegou à
   main nem à produção), mas a frase seria falsa. Agora `avisoDeAcessoQueVolta` só aceita o guardado com `mensagem`
   quando ela começa pela frase do cargo guardado (`ehAvisoDeCargo`); o resto é descartado e sai da aba. O guardado de
   agora, sem `mensagem`, é sempre de cargo e não muda. A frase que não é texto também é descartada: nenhum formato a
   escreveu.
2. **A aba duplicada.** O edge case dizia que as duas abas trazem a frase do cargo. A duplicada abre como um F5 e traz
   só a frase do cargo; a original segue com a frase que já tinha. O texto foi corrigido; o código já fazia isso.

Critérios:

91. O aviso de telas guardado no primeiro formato, com o cargo de sempre, não volta como aviso de cargo e sai da aba.
    Prova: `avisoDeAcessoGuardado.test.js`, "o aviso de telas guardado no primeiro formato, com o cargo de sempre, não
    volta como aviso de cargo, e sai da aba". Visto falhando antes (voltava "Seu cargo mudou para Gerente.").
92. O aviso de cargo do formato de antes continua valendo, também com o cargo sem rótulo conhecido ("Seu cargo mudou.
    O seu menu mudou." volta como "Seu cargo mudou."), e o guardado com a frase que não é texto é descartado. Prova: o
    mesmo arquivo, "o aviso de cargo sem rótulo conhecido, no formato de antes, continua valendo" (controle, passa antes
    e depois), "o guardado com a frase que não é texto nunca foi escrito por aqui" e o teste de antes do formato antigo
    com a frase inteira, que continua passando.
