# TD093: o produto cadastrado sem resposta do banco é achado pela chave da tentativa, e não pelo nome

Rodada 336. Migration `20270514_quem_cadastrou_o_produto.sql` (não aplicada nesta rodada: só com o ok do dono) e
cenário de banco 204.

## 1. Escopo
Dois lugares cadastram um produto novo e, quando o banco não responde (a internet cai depois do envio), não sabem se
ele foi gravado: o produto novo dentro de um grupo de escolha (`NovosProdutosInline`, no combo e no complemento) e a
janela do produto do Delivery (`ModalProduto`). Desde a integração das rodadas 298 a 300, os dois releem a lista e
tomam como o gravado um produto que não estava na lista deste aparelho, com o mesmo nome, a mesma categoria e o mesmo
preço. O produto igual cadastrado por outro aparelho no mesmo intervalo passa pelo critério: no grupo de escolha entra
o do outro, e na janela do Delivery a camada do delivery dele é regravada. O que muda:

- **O aparelho gera uma chave para cada tentativa de cadastro** (`chave_do_cadastro`, um uuid v4 do `novoUuid` de
  `src/lib/uuid.js`: `crypto.randomUUID` quando existe e, no PDV aberto pelo endereço da rede local, que não é
  contexto seguro, `crypto.getRandomValues`) e a manda junto com o cadastro. É a mesma em toda tentativa repetida da
  mesma linha do grupo, ou da mesma janela do Delivery; a janela só a gera quando é de produto novo.
- **O banco guarda a chave** numa coluna nova de `products` (`chave_do_cadastro uuid`, pode ser nula, sem valor
  padrão), com o índice único `products_chave_do_cadastro_unica (tenant_id, chave_do_cadastro) WHERE
  chave_do_cadastro IS NOT NULL`. A mesma tentativa mandada de novo é recusada (23505), e nunca vira dois produtos.
- **A procura depois da falta de resposta é pela chave** (`conferirCadastrosSemResposta`): com a chave da tentativa e
  a lista relida trazendo a coluna, o produto é o que tem a mesma chave, e só ele. O nome, a categoria, o preço e a
  lista de antes não decidem nada: o produto igual de outro aparelho não é tomado, e o da tentativa é achado mesmo com
  o nome mudado no intervalo. A lista relida não pagina (o PostgREST corta em 1000 linhas): o produto da chave que ela
  não traz é lido direto no banco, pela chave (`buscarProdutosPelaChave`, ajuste da revisão).
- **A chave repetida (23505) é tratada como "já gravado"**: no grupo, como a falta de resposta (a releitura que vem a
  seguir acha o produto pela chave; com a linha como foi mandada, ele entra no grupo, e com a linha mexida no
  intervalo, espera o "Cadastrar"); no Delivery, com a frase "O cadastro deste produto já tinha sido
  gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem repetir.", e o toque seguinte o acha pela
  chave.
- **O app novo contra o banco sem a coluna** (antes da migration): o PostgREST recusa a coluna (PGRST204; o Postgres,
  42703), nada é gravado, e a camada de dados (`criarProduto`) cadastra de novo sem a chave, numa gravação só, se quem
  pediu continua logado (ajuste da revisão, A-1), e a aba passa a cadastrar sem ela (`chaveDoCadastroVaiAoBanco`). A
  tentativa que foi sem a chave é procurada pelo nome, como antes, só entre os produtos sem chave.
- **Os resíduos da TD093** dos ajustes 5 e 6 da integração (`specs/acesso-mudado-com-frase-clara.md`), resolvidos ou
  explicados um a um na seção 8: (b) o candidato sem linha e sem produto, resolvido; P1, a chave passada no ajuste
  recusado, resolvido; P3, a frase de sem resposta, resolvido; (a) a linha escrita de novo e corrigida, que cadastra um
  repetido, explicado e não resolvido (não é falta de saber quem cadastrou, é saber o que a pessoa quer).

A RLS de `products` não muda. A coluna não sai para outro estabelecimento nem para o cardápio público.

## 2. Fora de escopo
- **O Cadastro de Produtos** (`useProdutos.js`, `ModalCadastroProduto.jsx`) não tem a recuperação da falta de
  resposta (manda um `id` que o provedor tira, e o banco gera outro); continua sem a chave e grava a coluna nula. Dar
  a ele a mesma recuperação é outra rodada; a coluna e a regra já servem.
- **`useComecoSemResposta.js`** é do "Começar o preparo" do pedido do Delivery, sem relação com o cadastro de produto.
  Não foi mudado. **`useRelerProdutos.js`** devolvia a lista relida inteira, com a coluna nova, e não tinha mudado no
  build; mudou no ajuste da revisão (`completarPelaChave`, seção 9).
- **O combo do Delivery** (`ModalComboDelivery.jsx`), a importação de planilha, o Jarvas e o servidor cadastram sem a
  chave, como antes.
- **A linha da TD093 no backlog** (`docs/09_BACKLOG/tech-debt.md`) não foi editada (fora do que esta rodada pode
  mexer): fica com quem integra.
- **O resíduo do spec da rodada 298** (`specs/delivery-sem-sobra-do-reteste.md`, a camada do delivery regravada) não
  foi marcado lá pelo mesmo motivo; o `DELIVERY.md` já diz a regra nova.
- **`src/types/database.ts`** não foi editado: a integração regenera.

## 3. Decisões
- **Uma coluna com a chave da tentativa, e não o id gerado pelo app.** O gatilho `products_id_pelo_banco` (20270320)
  tira o id da sequência para quem grava pelo app, de propósito: o id escolhido pelo app derrubava o cadastro das
  outras lojas (TD054). A chave é uma coluna própria, sem papel de chave primária.
- **A chave é da tentativa, e não de quem cadastrou.** Uma coluna "quem criou" (o login) não separa duas tentativas
  da mesma pessoa em duas abas, nem o produto igual que a mesma pessoa cadastra no outro aparelho. A chave da
  tentativa separa tudo, e é o que a procura precisa. O nome da migration (`quem_cadastrou_o_produto`) é o reservado
  para a rodada; o que ela guarda é qual tentativa gravou.
- **A mesma chave em toda tentativa repetida** (a linha do grupo guarda a dela, `cadastro`, e a janela do Delivery a
  dela, num `useState`). Com o índice único, mandar de novo é seguro: se a primeira foi gravada depois da releitura, o
  banco recusa a segunda, e nada fica repetido. A linha escrita de novo com o nome de um candidato que a lista relida
  não tem vai com a chave dele, pelo mesmo motivo.
- **O índice é por estabelecimento e só onde há chave.** Por estabelecimento: a chave de uma loja não recusa nem
  revela nada da outra (sem oráculo entre lojas), e cada loja acha pela chave só o seu produto. Só onde há chave: o
  cadastro sem a chave (a aba velha, o servidor, a importação) continua gravando quantas vezes vier.
- **A procura usa a chave só quando dá para confiar nela**: a tentativa tem a chave (`pendente.chaveDoCadastro`) e a
  lista relida traz a coluna (algum produto tem a propriedade `chave_do_cadastro`). Sem uma das duas, a procura de
  antes, pelo nome, a categoria e o preço. A tentativa guarda a chave como nula quando a camada de dados diz que ela
  não foi ao banco, então a migration aplicada no meio da sessão não faz a tentativa sem chave ficar sem procura.
- **A recusa da coluna desconhecida cadastra de novo sem a chave, uma vez, e só ela.** PGRST204 e 42703 com o nome da
  coluna garantem que nada foi gravado. Nenhuma outra falha manda de novo: a falta de resposta pode ter gravado, a
  recusa de acesso e a chave repetida voltam como vieram. A aba lembra (até recarregar) que o banco não tem a coluna,
  e não tenta mais com ela. A segunda gravação só vai se quem pediu continua logado (`aindaPode`, ajuste da revisão,
  A-1).
- **A chave repetida é reconhecida pelo nome da coluna na recusa** (`cadastroJaGravado`: 23505 com
  `chave_do_cadastro` na mensagem, que traz o nome do índice `products_chave_do_cadastro_unica`, ou no detalhe, que
  traz as colunas do índice). Outra chave repetida (o id, por exemplo) não conta. O guarda
  `quemCadastrouOProdutoSqlGuard.test.js` prende o nome do índice e da coluna ao que o app procura: a mensagem com o
  nome do índice tem de ser reconhecida.
- **Sem `NOTIFY pgrst`.** O Supabase recarrega o cache do PostgREST sozinho a cada mudança de tabela (o gatilho de
  evento dele), e nenhuma migration do projeto manda o aviso. Se o cache demorar, o app cai na recusa PGRST204 e
  cadastra sem a chave, sem perder nada.
- **P1: o ajuste recusado não passa mais a chave da linha.** Antes, o `updateProduct` recusado no "Cadastrar" fazia a
  linha escrita de novo virar a linha do produto (`c.chave = linha.chave`), para o toque seguinte não cadastrar um
  repetido; e o nome mudado depois renomeava o produto calado. Agora a linha fica no painel ligada ao candidato pelo
  nome, como toda linha escrita de novo: com o mesmo nome, o toque seguinte tenta a mudança de novo; com outro nome, é
  outro produto, e o gravado fica fora do grupo com a frase de onde ele está. A chave não é o que resolve P1 (a linha
  escrita de novo não é a tentativa), mas é o que permitiu tirar a passagem: a linha cujo candidato a lista não tem vai
  com a chave dele, então o toque seguinte não repete.
- **(b): a releitura que falha só segura o "Cadastrar" se o candidato sem resposta tem linha com nome no painel** (a
  da tentativa, ou uma escrita de novo com o mesmo nome). O candidato cuja linha foi tirada não segura as outras
  linhas, que não são dele, nem aparece na frase; ele continua lembrado enquanto o painel estiver aberto.
- **P3: a frase diz o que o "Cadastrar" faz com o produto já gravado.** "Quando a internet voltar, toque em
  Cadastrar: se ele já foi gravado, entra no grupo sem repetir, com o nome e o preço que estiverem na linha." (no
  Insumo, "com o nome que estiver na linha"; no plural, "o que já foi gravado entra no grupo sem repetir, com o nome e
  o preço que estiverem nas linhas", e no Insumo "com os nomes que estiverem nas linhas"). A regra de renomear não
  mudou: a pessoa corrigiu a própria linha.
- **(a) não é resolvido pela chave.** A linha escrita de novo com o nome do candidato e depois corrigida não é a
  tentativa: não tem a chave dela, e a tela não tem como saber se a pessoa corrige um erro de digitação ou escreve
  outro produto. Renomear calado um produto já gravado continua pior do que o repetido que a tela anuncia (a frase de
  fora do grupo aparece com o nome mudado). Fica como resíduo, com o motivo.

### Por que a tela continua intuitiva
Nada novo aparece na tela além de duas frases, e as duas dizem o que acontece no toque seguinte: no grupo, a frase de
sem resposta passa a dizer que o produto já gravado entra com o que está na linha (antes a pessoa não sabia que a
correção ia para ele); no Delivery, a frase da chave repetida diz que o produto já estava gravado e que o Salvar
termina o mesmo, sem repetir, no lugar de "Nada foi gravado", que seria falso. O resto é a tela acertar o produto: a
pessoa nunca vê o produto de outro aparelho entrar no grupo dela, e o "Cadastrar" deixa de travar por causa de um
produto que ela tirou do painel.

## 4. Arquivos afetados
- `supabase/migrations/20270514_quem_cadastrou_o_produto.sql` (nova): a coluna, o comentário, o índice e a
  conferência, com espera de no máximo meio segundo pela tabela; termina com a referência do vigia.
- `scripts/cenarios-banco/204-quem-cadastrou-o-produto.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a 20270514 na
  lista de reaplicação).
- `supabase/schema.sql`: a coluna em `products` e uma nota do índice.
- `src/features/cardapio/regras/cadastroSemResposta.js`: `CHAVE_DO_CADASTRO`, `novaChaveDoCadastro`,
  `cadastroJaGravado`, `colunaDaChaveFalta` e a procura pela chave em `conferirCadastrosSemResposta`.
- `src/features/cardapio/dados/produtos.js`: `criarProduto` com a recusa da coluna e `chaveDoCadastroVaiAoBanco`.
- `src/features/delivery/regras/fraseDoProdutoDoDelivery.js`: a frase da chave repetida.
- `src/features/cardapio/regras/recusaDeAcesso.js` (fora do território listado, P3): a frase de sem resposta.
- `src/features/cardapio/desktop/NovosProdutosInline.jsx` e `src/features/delivery/desktop/ModalProduto.jsx` (telas
  da rodada 330): só o trecho do cadastro, nunca o campo de preço.
- Testes: `cadastroSemResposta.test.js`, `dados/produtos.test.js` (novo),
  `dados/quemCadastrouOProdutoSqlGuard.test.js` (novo), `fraseDoProdutoDoDelivery.test.js`, `recusaDeAcesso.test.js`,
  `NovosProdutosInline.test.jsx`, `ModalProduto.test.jsx`.
- Docs: `docs/03_REGRAS_DE_NEGOCIO/PDV.md` e `DELIVERY.md` (o trecho do cadastro sem resposta);
  `specs/acesso-mudado-com-frase-clara.md` (os resíduos resolvidos marcados).
- No ajuste da revisão (seção 9): `src/lib/uuid.js` (novo, com teste), `src/features/delivery/regras/deliveryDispositivo.js`
  e `src/features/jarvas/regras/chaveDaImportacao.js` (passam a usar o `novoUuid` que repetiam),
  `src/features/cardapio/hooks/useRelerProdutos.js` (`completarPelaChave`), `src/context/CatalogoProvider.jsx` (só o
  `addProduct`), o cenário 204 (o próprio GRANT), o teste novo
  `src/context/AppContext.trocaDeLogin.chaveDoCadastro.test.jsx` e o guarda `src/lib/idsPeloBancoSqlGuard.test.js`
  (aceita o segundo argumento de `criarProduto` no `addProduct`).

## 5. Critérios de aceite
1. O produto igual (mesmo nome, categoria e preço) cadastrado por outro aparelho no mesmo intervalo não é tomado pelo
   da tentativa. Prova: `cadastroSemResposta.test.js`, "o produto igual cadastrado por outro aparelho no mesmo
   intervalo não é o da tentativa"; no grupo, `NovosProdutosInline.test.jsx`, "o produto igual cadastrado por outro
   aparelho no mesmo intervalo não entra no grupo: ..."; no Delivery, `ModalProduto.test.jsx`, "o produto igual
   cadastrado por outro aparelho não é tomado: a camada do delivery dele não é regravada, ...". Os três vistos
   falhando antes (o do outro era tomado).
2. O da tentativa é achado pela chave, mesmo com o do outro antes dele na lista, com o nome, a categoria e o preço
   mudados no intervalo, ou com o id já na lista de antes. Prova: os quatro testes de "pela chave do cadastro" em
   `cadastroSemResposta.test.js`; "o da tentativa é achado pela chave, mesmo com o do outro aparelho antes dele na
   lista, ..." no grupo; "acha pela chave o produto da tentativa, mesmo com o do outro aparelho antes dele e com o
   nome dele trocado no intervalo, ..." no Delivery (o nome da janela vai para o produto, `updateProduct(88, ...)`).
   Vistos falhando antes.
3. Duas tentativas iguais, só uma gravada: cada uma acha só a sua; o produto já tomado não serve a outra. Prova:
   "duas tentativas iguais, só uma gravada: ..." e "o produto da chave que outro cadastro já tomou não serve de novo"
   em `cadastroSemResposta.test.js`.
4. A mesma tentativa repetida leva a mesma chave: no grupo, o "Cadastrar" seguinte manda o cadastro da linha com a
   chave da primeira tentativa; no Delivery, todo Salvar da janela. Prova: "chave(1)).toBe(chave(0))" nos testes do
   critério 1 e no da chave repetida, no grupo e no Delivery.
5. A chave repetida (23505 com `products_chave_do_cadastro_unica`) é reconhecida como "já gravado", e outra chave
   repetida não. Prova: "a chave repetida no mesmo estabelecimento é o cadastro que já foi gravado" em
   `cadastroSemResposta.test.js`; no cenário 204, "2. a mesma tentativa mandada de novo é recusada (23505), com o nome
   do índice na mensagem"; o guarda, "o índice único é por estabelecimento, só onde há chave, e a recusa dele é
   reconhecida pelo app".
6. No grupo, a chave repetida não vira um segundo cadastro nem a frase de falha: a releitura acha o produto e o põe no
   grupo. Prova: "a chave repetida (o banco gravou a tentativa depois da releitura) não vira um segundo cadastro nem
   a frase de falha: ..." em `NovosProdutosInline.test.jsx`, visto falhando antes.
7. No Delivery, a chave repetida tem a frase "O cadastro deste produto já tinha sido gravado. Toque em Salvar de novo:
   o Salvar termina o mesmo produto, sem repetir.", e o Salvar seguinte termina o mesmo produto, sem cadastrar outro.
   Prova: `fraseDoProdutoDoDelivery.test.js`, "produto novo com a chave da tentativa já gravada: ..."; "a chave
   repetida (o banco gravou a tentativa depois da releitura): diz que já estava gravado, ..." em `ModalProduto.test.jsx`.
   Vistos falhando antes ("Nada foi gravado").
8. A camada de dados manda a chave; sem a coluna no banco (PGRST204 ou 42703 com o nome dela), cadastra de novo sem a
   chave, numa gravação só, e a aba passa a cadastrar sem ela; nenhuma outra falha manda de novo (a falta de resposta,
   a recusa de acesso, a chave repetida, a recusa de outra coluna); sem a chave, uma gravação só, como antes. Prova:
   `dados/produtos.test.js` (os 9 testes do build), vistos falhando antes (`chaveDoCadastroVaiAoBanco` não existia e a
   recusa voltava). A segunda gravação só com quem pediu ainda logado: critério 21.
9. Sem a coluna na lista relida, ou com a tentativa que foi sem a chave, a procura é a de antes, pelo nome (desde o
   ajuste da revisão, só entre os produtos sem chave: critério 25). Prova: "sem
   a coluna no banco (a lista relida não traz a chave), recua para a procura pelo nome, a categoria e o preço" e "o
   cadastro que foi sem a chave (o banco ainda sem a coluna na hora) procura pelo nome, mesmo com a lista já trazendo a
   chave" em `cadastroSemResposta.test.js`; "o cadastro
   que foi sem a chave (o banco ainda sem a coluna na hora) é procurado pelo nome, ..." no grupo; e os testes de antes
   (ajustes 2 a 6, cujas listas não trazem a coluna), todos verdes.
10. (b) O candidato sem resposta cuja linha foi tirada não segura o "Cadastrar" das outras linhas quando a releitura
    falha, sem internet ou por outro motivo, e não aparece na frase; a linha escrita de novo com o nome dele continua
    segurando. Prova: "o Insumo sem resposta com a linha tirada não segura o Cadastrar das outras linhas ..." e "com a
    releitura falhando por outro motivo, a linha nova é cadastrada e entra no grupo, ..." (vistos falhando antes: nada
    era cadastrado); "a releitura que falha continua segurando a linha escrita de novo com o nome do sem resposta: ..."
    em `NovosProdutosInline.test.jsx`.
11. P1: depois do ajuste recusado, a linha escrita de novo com outro nome é cadastrada como outro produto, o gravado
    não é renomeado e fica fora do grupo com a frase; com o mesmo nome, o toque seguinte tenta o ajuste de novo e põe
    o gravado no grupo, sem cadastrar outro. Prova: "P1: o ajuste recusado na linha escrita de novo não a faz a linha
    do produto: ..." (visto falhando antes: `updateProduct` chamado 2 vezes, o renome calado) e "depois do ajuste
    recusado na linha escrita de novo, o Cadastrar com o mesmo nome tenta o ajuste de novo ..." em
    `NovosProdutosInline.test.jsx`.
12. P3: a frase de sem resposta diz que o produto já gravado entra com o nome e o preço da linha (no Insumo, com o
    nome), no singular e no plural. Prova: `recusaDeAcesso.test.js`, "diz que o produto já gravado fica com o nome e o
    preço da linha, e no Insumo com o nome", e as três frases de antes atualizadas; `NovosProdutosInline.test.jsx`,
    as três frases da tela. Vistos falhando antes.
13. A coluna é uuid, nula, sem valor padrão; o índice é único por estabelecimento e só onde há chave; a RLS de
    `products` continua ligada com as mesmas dez regras, e nenhuma fala da chave; o login grava e lê a coluna pela
    API. Prova: bloco 1 do cenário 204, visto falhando sem a coluna e com o índice sem `tenant_id`; o guarda da
    migration (visto falhando com o índice sem `tenant_id`).
14. O gerente e o administrador em dia cadastram com a chave pela API, com o id da sequência; a chave repetida é
    recusada também com outro nome, e a recusa não grava nada; o mesmo nome com outra chave grava. Prova: bloco 2 do
    cenário 204.
15. O cadastro sem a chave (aba velha) grava como antes, quantas vezes vier, e o servidor também. Prova: bloco 3 do
    cenário 204.
16. A mesma chave em duas lojas grava nas duas, e cada loja acha pela chave só o seu produto, sem mexer no da outra.
    Prova: bloco 4 do cenário 204.
17. O caixa, o garçom e o gerente desligado continuam recusados (42501), com a chave ou sem; o visitante não lê
    `products`; o cardápio online mostra o produto cadastrado com a chave e não mostra a chave. Prova: bloco 5 do
    cenário 204.
18. A edição não mexe na chave. Prova: bloco 6 do cenário 204.
19. A migration aplica duas vezes. Prova: "ok: a migration 20270514_quem_cadastrou_o_produto aplica de novo sem erro"
    no `rodar.sh`.
20. Nenhum texto de tela novo tem travessão ou emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

## 6. Edge cases
- **A chave repetida no grupo** mostra, até a releitura que vem logo a seguir terminar, a frase de sem resposta
  ("Sem internet, não deu para saber ..."), porque o candidato é o mesmo da falta de resposta. Com a internet no ar a
  releitura é imediata e acha o produto pela chave (na lista relida ou, fora dela, lido pela chave): com a linha como
  foi mandada, ele entra no grupo; com a linha mexida no intervalo, a frase passa a ser "... já foi gravado: toque em
  Cadastrar ...", e o "Cadastrar" o põe no grupo como a linha está. Se a releitura falhar, a frase segue valendo.
- **A migration aplicada no meio da sessão**: a aba que já tentou e recebeu PGRST204 cadastra sem a chave até
  recarregar, e procura pelo nome; a aba que não tentou passa a mandar a chave. Com o cache do PostgREST atrasado, a
  primeira tentativa recebe PGRST204 e vai sem a chave, sem perder o cadastro.
- **A aba aberta antes do deploy** (não manda a chave) contra o banco novo: grava com a chave nula e procura pelo
  nome, com o risco de antes até recarregar.
- **A tentativa que foi sem a chave** (o banco sem a coluna na hora) e a lista relida já com a coluna: a procura é pelo
  nome para essa tentativa, só entre os produtos sem chave (critérios 9 e 25).
- **O produto achado pela chave e excluído antes do "Cadastrar"** (corrigido no ajuste da revisão: o spec dizia que
  ele sempre saía da lista). O "Cadastrar" só relê a lista quando algum candidato ainda está sem produto; com todos
  achados, confere na lista deste aparelho, e os produtos não chegam em tempo real.
  - Excluído neste aparelho (o catálogo daqui já o tirou), ou com a lista relida porque outro candidato ainda está sem
    produto: ele não está na lista, a leitura pela chave não o acha, e a linha dele (a da tentativa, ou a escrita de novo
    com o mesmo nome) é cadastrada de novo com a chave da tentativa, que o banco aceita (a linha excluída não ocupa mais
    a chave). Até o ajuste, a linha escrita de novo ia com a chave dela mesma.
  - Excluído em outro aparelho, sem releitura: este aparelho ainda o tem na lista e segue com ele. Sem mudança na linha,
    ele entra no grupo com o id que já não existe (como qualquer produto do grupo excluído em outro aparelho); com
    mudança, o ajuste volta sem linha gravada, a frase é "O produto já estava cadastrado, mas não deu para salvar a
    mudança nele. Seu acesso pode ter mudado: saia do sistema e entre de novo.", e a linha fica no painel. Não é desta
    rodada: é o produto excluído em outro aparelho, que nenhuma tela do cardápio vê sem reler.
- **O candidato cuja linha foi tirada, com a releitura falhando**, é esquecido quando o painel fecha depois do
  "Cadastrar" das outras linhas, como no Cancelar (a regra do ajuste 4: o candidato é guardado até entrar no grupo ou
  o painel fechar). Se ele foi gravado, está no Cadastro de Produtos.
- **A janela do Delivery reaberta** gera uma chave nova: a tentativa da janela fechada não é procurada (fechar já
  relê a lista, como antes).
- **Duas abas da mesma pessoa** ou dois aparelhos da mesma loja: cada tentativa tem a sua chave, e cada um acha só o
  seu produto.
- **O detalhe da recusa 23505** (`Key (tenant_id, chave_do_cadastro)=(...) already exists.`) volta só para quem
  tentou gravar na própria loja, com a própria chave: não revela nada de outra loja (o índice é por loja).
- **Quem soubesse a chave de outra tentativa da mesma loja** (corrigido no ajuste da revisão: o spec dizia que essa
  pessoa só poderia impedir aquele cadastro) e gravasse antes um produto com ela faria a tentativa tomar esse produto
  como o seu: a chave repetida é tratada como já gravada, e a procura acha o produto dessa chave. A chave nunca aparece
  na tela nem sai do aparelho, a não ser no próprio cadastro; é um uuid v4 aleatório, que não se adivinha; e quem
  pudesse gravar com ela já pode cadastrar, mudar e excluir os produtos da loja. Outra loja não chega a ela (o índice e
  a RLS são por estabelecimento).

## 7. Ordem segura de publicação
As duas ordens funcionam; a recomendada é o app antes e a migration depois, como nas outras rodadas.
1. **Deploy do app.** Contra o banco sem a coluna, a primeira tentativa de cadastro de cada aba recebe PGRST204 e vai
   de novo sem a chave (nada foi gravado na recusa, então não repete), e a procura é pelo nome, como hoje. Nenhum
   cadastro se perde nem se repete por causa da coluna que falta. Se quem pediu saiu da aba enquanto a recusa
   voltava, a segunda gravação não vai, e a frase é a da sessão que mudou (critério 21). A leitura pela chave só
   acontece com a coluna na lista relida, então não roda contra o banco sem a migration.
2. **A migration** `20270514_quem_cadastrou_o_produto.sql` no SQL Editor, com o ok do dono. Espera a tabela no
   máximo meio segundo: com "canceling statement due to lock timeout", nada mudou, e é só rodar de novo. A coluna nasce
   nula e sem valor padrão (não reescreve a tabela) e o índice só guarda as linhas com chave (nenhuma ainda).
3. **As abas recarregadas** passam a mandar a chave. A aba que recebeu PGRST204 antes da migration continua sem a
   chave até recarregar (o mesmo passo das outras rodadas: recarregar, esperar o aviso "Versão nova do sistema pronta"
   e tocar em Atualizar).
- **Na ordem inversa** (migration antes do app): a aba velha não manda a chave e grava como sempre (a coluna nula, o
  índice ignora); a procura dela continua pelo nome. Nenhum cadastro se perde nem se repete.
- **Desfazer**, no SQL Editor, com o ok do dono, volta ao banco de antes; o app novo cai na recusa PGRST204 e segue
  sem a chave:
  ```sql
  DROP INDEX public.products_chave_do_cadastro_unica;
  ALTER TABLE public.products DROP COLUMN chave_do_cadastro;
  SELECT public.vigia_aceitar('volta_20270514');  -- senão o vigia avisa como mudança feita por fora
  ```
- **Conferência em produção, só lendo**: `SELECT count(*) FILTER (WHERE chave_do_cadastro IS NOT NULL) FROM
  public.products;` cresce com os cadastros dos grupos e do Delivery.

## 8. Os resíduos da TD093 (ajustes 5 e 6 de `specs/acesso-mudado-com-frase-clara.md`)
- **O produto igual de outro aparelho** (o centro da TD093): **resolvido.** Critério: a procura pela chave não toma o
  produto de outra tentativa. Prova: critérios 1 a 4.
- **(b) O candidato sem linha e sem produto com o painel aberto por outro motivo** (resíduo 2 do ajuste 5):
  **resolvido.** Critério: com a releitura falhando, as outras linhas são cadastradas, e a frase não fala do produto
  que a pessoa não vê. Prova: critério 10.
- **P1, o ajuste recusado passa a chave da linha** (ajuste 6): **resolvido.** Critério: a linha escrita de novo não
  vira a linha do produto; com outro nome, o gravado não é renomeado calado; com o mesmo, o toque seguinte não repete.
  Prova: critério 11.
- **P3, a frase não diz que a linha da tentativa renomeia o gravado** (ajuste 6): **resolvido.** Critério: a frase
  diz que o produto já gravado entra com o nome e o preço da linha. Prova: critério 12.
- **(a) A linha escrita de novo com o nome do candidato e depois corrigida cadastra outro produto** (resíduo 1 do
  ajuste 6, sondas S2, S12, R1 e R8): **não resolvido, com o motivo.** A chave diz qual tentativa gravou o produto; a
  linha escrita de novo não é a tentativa (é uma linha nova, com a chave dela), e o que falta é saber se a pessoa corrige
  o nome ou escreve outro produto, o que nenhuma coluna diz. Renomear o produto gravado pela linha corrigida faria o
  "Coca" virar "Coca zero" quando a pessoa queria os dois. A tela anuncia o gravado fora do grupo com o nome mudado.
  Prova de que nada mudou ali: os testes S2, S12, R1 e R8 de `NovosProdutosInline.test.jsx` continuam verdes.
- **O achado pela chave que sumiu da lista volta a ser cadastrado com a chave da tentativa, sem teste** (revisão da
  integração das rodadas 330 a 336): a linha `if (c.chaveDoCadastro) naoAchados.push(c);` do "Cadastrar" do painel do
  grupo (`NovosProdutosInline.jsx`) não tinha teste que a cobrasse; tirada, a suíte passava. **Resolvido na integração
  de 27/12** (seção 11, critério 28).

## 9. Ajuste da revisão (rodada 336)
A revisão de segurança da rodada (reproduzida por verificador adversarial) e a revisão do build acharam os pontos abaixo.
Cada um foi conferido no código antes da mudança, e cada teste novo foi visto falhando antes, pelo motivo certo (saídas
em `/tmp/claude-0/s/870365890291/scratchpad/r336aj/`).

- **A-1 (alta), S-1 e B-1, o mesmo defeito: o produto de quem saiu nascia no estabelecimento de quem entrou.**
  `criarProduto`, depois do PGRST204 ou 42703, gravava de novo sem a chave sem conferir quem pediu; a única conferência
  era a do começo do `addProduct`. Reproduzido com o banco falso da troca de login (`bancoDaTrocaDeLogin.js`): a
  gerente do A pede, a gravação fica presa, o A sai, o admin do B entra, a recusa volta, e o produto do A nascia no B
  (e entrava no catálogo da aba, já do B). Agora `criarProduto(campos, { aindaPode })`, com o `aindaComQuemPediu` do
  `addProduct`, como `mudarDiasFechados` e `aplicarImportacaoProdutos` fazem: a pergunta vem depois da recusa e antes
  da segunda gravação; sem continuar, nada é gravado, e volta `sessaoMudou("O produto não foi cadastrado")` ("O produto
  não foi cadastrado, porque a sessão mudou. Entre de novo e tente outra vez."). A aba continua lembrando que o banco
  não tem a coluna: o banco é o mesmo para todos os estabelecimentos.
- **A-2 e B-2: a janela do produto do Delivery e o painel de produtos novos do grupo quebravam fora de contexto
  seguro.** `novaChaveDoCadastro` chamava `crypto.randomUUID` sem reserva, no desenho das duas telas (a janela em todo
  modo, inclusive na edição; o painel na linha inicial). O PDV aberto pelo endereço da rede local do restaurante não é
  contexto seguro, e ali a função não existe. O uuid v4 com a reserva de `crypto.getRandomValues`, que estava repetido
  em `deliveryDispositivo.js` (`novoUuid`) e em `chaveDaImportacao.js` (`novaChaveDeImportacao`), saiu para
  `src/lib/uuid.js` (`novoUuid`), e os três passam a usá-lo. A janela só gera a chave quando é de produto novo.
- **3, a loja com mais de 1000 produtos.** A chave repetida só se resolvia se a releitura trouxesse o produto, e
  `listarProdutos` não pagina: o PostgREST corta em 1000 linhas, e o produto da tentativa, o mais novo, vem por último
  na ordem do id. Numa loja maior, o "Cadastrar" e o Salvar mandavam a mesma chave, o banco recusava, a releitura não
  achava, e o ciclo não terminava. Agora o que a lista relida não traz é lido direto no banco, pela chave
  (`buscarProdutosPelaChave`: `id, name, price, category, produzivel, chave_do_cadastro` de `products` com
  `chave_do_cadastro` entre as chaves pedidas, nunca `select *`; a RLS devolve só os do estabelecimento de quem lê, e o
  índice único por estabelecimento faz cada chave achar no máximo um). `chavesForaDaLista` diz o que ler: só com a
  procura pela chave (a lista traz a coluna), a chave do candidato sem produto que a lista não tem e a do já achado
  cujo produto não está na lista; sem nada a ler, não vai ao banco. `completarPelaChave` (em `useRelerProdutos.js`)
  junta os lidos à lista, e `reler(candidatos)` faz isso logo depois da releitura. No grupo, vale na conferência
  depois da releitura, no "Cadastrar" com releitura e no "Cadastrar" sem releitura (todos já achados); no Delivery, no
  Salvar seguinte. No "Cadastrar" com releitura (há candidato sem produto achado), a leitura que falha conta como a
  releitura que falha: o "Cadastrar" segura a linha do candidato ("Ainda sem internet." sem internet). No
  "Cadastrar" sem releitura (todos os candidatos já achados), a leitura que falha deixa a lista como está e não
  segura nada: a linha do achado cujo produto a lista não traz vai com a chave da tentativa dele, o banco recusa a
  repetida (23505), e o candidato volta a ser sem resposta, com a frase de sem resposta, até a leitura dar certo
  (ajuste da revisão da integração, seção 11). O Salvar do Delivery diz que não deu para saber; na conferência
  depois da releitura, a procura fica com a lista relida, e o "Cadastrar" confere de novo. O candidato já achado
  cujo produto não está na lista nem foi lido pela chave (excluído) tem a linha cadastrada com a chave da tentativa
  dele: se ele ainda existir, o banco recusa a repetida, e nada é cadastrado duas vezes.
- **4, o recuo pelo nome.** A tentativa que foi sem a chave gravou o produto com a coluna nula: na procura pelo nome,
  o produto que tem chave (o igual de outro aparelho, já com o app novo) não é mais candidato. Sem a coluna na lista,
  a propriedade não existe, e nenhum é excluído.
- **5, o cenário 204 rodado sozinho** parava no bloco 3 com "permission denied for schema teste": o acesso do papel do
  servidor ao esquema teste vinha dos cenários 112 e 113. Agora o 204 dá o próprio `GRANT USAGE ON SCHEMA teste TO
  service_role` (e o `EXECUTE` das funções a ele), como o 112 e o 113.
- **6, a frase quebrada no PDV.md** ("... como no Cancelar: internet, a frase começa com ..."): o "sem" tinha se
  perdido. Agora "... como no Cancelar. Sem internet, a frase começa com ...".
- **7, o spec dizendo o que o código não faz.** O segundo ponto do revisor não veio descrito na tarefa; o spec inteiro
  foi conferido contra o código, e estas frases foram corrigidas: (a) o produto achado pela chave e excluído antes do
  "Cadastrar" (seção 6): ele só sai da lista quando foi excluído neste aparelho ou quando a lista é relida, e excluído
  em outro aparelho, sem releitura, segue no painel; (b) quem soubesse a chave de outra tentativa da mesma loja não só
  impediria aquele cadastro, faria a tentativa tomar o produto dele (seção 6); (c) a chave repetida no grupo não põe
  sempre o produto no grupo na releitura: com a linha mexida, ele espera o "Cadastrar" (seções 1 e 6); (d) a chave
  repetida é reconhecida pelo nome da coluna na mensagem ou no detalhe, que o nome do índice contém, e não pelo nome
  do índice (seção 3); (e) o que o ajuste tornou falso: a chave de `crypto.randomUUID` sem reserva (seção 1),
  `useRelerProdutos.js` sem mudança (seção 2), a contagem de testes da camada de dados (critério 8) e o recuo pelo
  nome entre todos os produtos (critério 9 e seção 6).
- **8, o que esta rodada mexeu fora do território**: seção 10.
- **A3** (a frase da chave repetida no Delivery) não foi confirmado: não mudou.

Nada novo aparece na tela: a frase da sessão que mudou é a que o `addProduct` já devolvia, e as telas passam a abrir
onde antes quebravam.

### Critérios novos
21. (A-1) Com o banco sem a coluna, a recusa que volta depois da troca de login não manda o cadastro de novo: nada
    nasce no estabelecimento de quem entrou, a resposta é a da sessão que mudou, e a aba passa a cadastrar sem a
    chave. Com quem pediu ainda logado, a pergunta vem depois da recusa, e o cadastro vai de novo sem a chave. Prova:
    `AppContext.trocaDeLogin.chaveDoCadastro.test.jsx`, "a recusa da coluna que volta depois da troca de login não
    manda o cadastro de novo: ..." (visto falhando antes: a resposta vinha sem erro, e o produto do A nascia no B);
    `dados/produtos.test.js`, "sem a coluna (PGRST204) e com a sessão mudada ...", o mesmo com 42703, e "quem pediu
    continua aqui: a pergunta vem depois da recusa, ..." (vistos falhando antes: o cadastro ia de novo, e `aindaPode`
    não era perguntado).
22. (A-2) Sem `crypto.randomUUID`, a chave sai de `crypto.getRandomValues`, no formato uuid v4, e sem Crypto nenhum
    também sai uma; o painel do grupo e a janela de produto novo do Delivery abrem e cadastram com ela; a janela de
    edição abre e salva sem gerar chave. Prova: `src/lib/uuid.test.js` (4 testes, vistos falhando antes: o arquivo
    não existia); `cadastroSemResposta.test.js`, os dois de "sem crypto.randomUUID (o PDV aberto pelo IP da rede
    local)" (vistos falhando antes: "crypto.randomUUID is not a function"); `NovosProdutosInline.test.jsx`, "o painel
    abre e cadastra, com a chave da linha feita por getRandomValues", e `ModalProduto.test.jsx`, "a janela de edição
    abre e salva, sem gerar chave de cadastro" e "a janela de produto novo abre e cadastra com a chave feita por
    getRandomValues" (vistos falhando antes: a tela quebrava no desenho; o da edição falha também só com a reserva,
    sem a condição do produto novo, porque a chave era gerada). `chaveDaImportacao.test.js` e
    `deliveryDispositivo.test.js` continuam verdes com o `novoUuid` de `src/lib`.
23. (3) Na loja com mais de 1000 produtos (a lista relida sem o da tentativa), a chave repetida acha o produto lendo
    pela chave, e o ciclo termina: no grupo, o produto entra sem um terceiro cadastro; no Delivery, o Salvar termina o
    mesmo produto. O achado pela chave fora da lista, com a linha mudada, entra no grupo no "Cadastrar" com a
    mudança, sem cadastrar de novo. Prova: `NovosProdutosInline.test.jsx`, "na loja com mais de 1000 produtos, a
    chave repetida acha o produto lendo pela chave, ..." e "na loja com mais de 1000 produtos, o achado pela chave
    fora da lista, com a linha mudada, ..."; `ModalProduto.test.jsx`, "depois da chave repetida, o Salvar acha o
    produto lendo pela chave e termina o mesmo produto, ..." (que confere também a leitura por
    `in("chave_do_cadastro", [chave])`, sem `select *`). Vistos falhando antes (o grupo nunca recebia o produto; o
    Salvar mandava o cadastro pela terceira vez). As regras: os 6 testes de "a leitura pela chave do que a lista relida
    não tem" em `cadastroSemResposta.test.js` e os 2 de `buscarProdutosPelaChave` em `dados/produtos.test.js`, vistos
    falhando antes (as funções não existiam).
24. (3) A leitura pela chave que falha não cadastra de novo: no grupo, no "Cadastrar" com releitura, segura a linha
    da tentativa como a releitura que falha (no "Cadastrar" sem releitura, quem impede o repetido é a recusa da chave
    repetida, critério 29); no Delivery, diz que não deu para saber, e o Salvar seguinte acha o produto. Prova: "a leitura pela
    chave que falha no Cadastrar segura a linha da tentativa, ..." em `NovosProdutosInline.test.jsx` e "a leitura pela
    chave que falha não cadastra de novo: ..." em `ModalProduto.test.jsx`, vistos falhando antes (sem a leitura, o
    cadastro ia de novo).
25. (4) A tentativa que foi sem a chave não toma, pelo nome, o produto igual que tem chave; o de chave nula serve.
    Prova: "o cadastro que foi sem a chave não toma, pelo nome, o produto igual que tem chave: ..." em
    `cadastroSemResposta.test.js`, visto falhando antes (tomava o do outro aparelho).
26. (5) O cenário 204 passa rodado sozinho, num banco montado só com as migrations e a base dos cenários. Prova: o 204
    de antes do ajuste, sozinho, para no bloco 3 com "ERROR: permission denied for schema teste"; o de agora passa as
    29 conferências (`so204-head.txt` e `so204-corrigido.txt` na pasta das saídas); e passa de novo com todos no
    `npm run cenarios-banco`.
27. (6 e 7) O PDV.md não tem mais a frase quebrada, e o spec diz o que o código faz nos pontos listados acima. Prova:
    leitura; `travessaoGuard.test.js` e `emojiGuard.test.js` verdes na suíte.

## 10. Fora do território
O que esta rodada mexeu fora do território dela, para a integração juntar com cuidado:
- **As telas da rodada 330** (os campos de preço): `src/features/cardapio/desktop/NovosProdutosInline.jsx` e
  `src/features/delivery/desktop/ModalProduto.jsx`, só no trecho do cadastro (a chave da linha e da janela, a procura
  pela chave, a leitura pela chave, a chave repetida), nunca no campo de preço. Os testes delas,
  `NovosProdutosInline.test.jsx` e `ModalProduto.test.jsx`, ganharam blocos da rodada 336 e, no topo do primeiro, o
  mock de `@/features/cardapio/dados/produtos` (`chaveDoCadastroVaiAoBanco` e `buscarProdutosPelaChave`).
- **`src/features/cardapio/regras/recusaDeAcesso.js`** (P3, a frase de sem resposta do grupo) e o teste dele.
- **`docs/03_REGRAS_DE_NEGOCIO/PDV.md`**, o parágrafo do produto novo dentro de um grupo de escolha (no Salvar do
  produto, ajuste da revisão da rodada 300), e **`docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`**, o parágrafo do Salvar do
  produto novo sem resposta: os dois ganharam a chave da tentativa, a leitura pela chave e a reserva do uuid.
- **`src/features/delivery/regras/deliveryDispositivo.js`** e **`src/features/jarvas/regras/chaveDaImportacao.js`**,
  de nenhuma frente em curso: passam a importar o `novoUuid` de `src/lib/uuid.js`, que repetiam, sem mudar o que
  devolvem (o ponto 2 da revisão pediu).
- **`src/context/CatalogoProvider.jsx`**, só o `addProduct` (o trecho do estoque é da rodada 333).
- **`src/lib/idsPeloBancoSqlGuard.test.js`** (guarda da 20270320, de nenhuma frente em curso): o teste "o cadastro de
  produto tira o id que a tela gerou antes de gravar" procurava `await criarProduto(payload)` literal no
  `addProduct`, e a chamada passou a levar `{ aindaPode }`. A expressão aceita agora o segundo argumento e continua
  exigindo que o primeiro seja o `payload` sem o id; o propósito do guarda não mudou.

## 11. Ajuste da revisão da integração (27/12/2026)
A revisão da integração das rodadas 330 a 336 apontou uma linha do painel do grupo sem teste. Conferido no código antes
de mexer: no "Cadastrar", o achado pela chave que não está mais na lista (excluído neste aparelho, ou a leitura pela
chave não o devolveu) é posto de volta entre os não achados quando tem a chave da tentativa
(`if (c.chaveDoCadastro) naoAchados.push(c);`), e o casamento seguinte dá a chave dele à linha de mesmo nome. Tirada a
linha, a suíte inteira continuava verde. O código não mudou; só o teste entrou.

### Critérios novos
28. O achado pela chave que sumiu (a linha mudada o segurou no painel, a pessoa tirou a linha e escreveu de novo com o
    mesmo nome, e o produto saiu do cadastro antes do "Cadastrar") é cadastrado com a chave da tentativa, e não com uma
    nova, e entra no grupo. Prova: `NovosProdutosInline.test.jsx`, "o achado pela chave que sumiu da lista, com a linha
    tirada e escrita de novo com o mesmo nome, é cadastrado com a chave da tentativa" (visto falhando com a linha
    tirada do componente: `expected '962eb...' to be 'c7007...'`, a chave nova da linha no lugar da chave da
    tentativa; com a linha de volta, passa).

## Resultado do build (2026-12-26)
20 de 20 critérios em sim. Vistos falhando antes da correção, pelo motivo certo (saída em
`/tmp/claude-0/s/870365890291/scratchpad/r336/vermelho-primeiro.txt`): 33 testes em 6 arquivos. Nas regras, a procura
tomava o produto do outro aparelho e não achava o da tentativa pela chave, e `novaChaveDoCadastro`,
`cadastroJaGravado` e `colunaDaChaveFalta` não existiam; na camada de dados, `chaveDoCadastroVaiAoBanco` não existia e
a recusa da coluna voltava sem cadastrar de novo; nas frases, a chave repetida era "Nada foi gravado" e a frase de sem
resposta não dizia o nome e o preço da linha; no grupo, o do outro aparelho entrava no grupo, a chave repetida
virava a frase de falha, a releitura que falhava segurava a linha nova (b) e o "Cadastrar" renomeava o gravado (P1);
no Delivery, a janela tomava o produto do outro aparelho (conferido de novo com o `ModalProduto.jsx` de antes: os 3
testes novos falham, o segundo em `updateProduct(88, ...)`, porque o achado era o 50). No banco, o cenário 204 falha
sem a coluna ("FALHOU: 1. products.chave_do_cadastro é uuid ...") e com o índice sem `tenant_id` ("FALHOU: 1. o índice
products_chave_do_cadastro_unica é único por estabelecimento ..."), e passa com a migration (29 conferências); o
guarda da migration falha com o índice sem `tenant_id`.

Testes novos: 39 (11 nas regras do cadastro sem resposta, 9 na camada de dados, 5 no guarda da migration, 1 na frase
do Delivery, 1 na frase do grupo, 9 no painel do grupo e 3 na janela do Delivery), mais 6 frases de testes antigos
atualizadas para a frase nova (P3). `npm run lint` sem erro; `npx vitest run --testTimeout=30000` 833 arquivos e
13853 testes, verde (o `npm test` com o tempo padrão estourou o limite de 5 segundos em testes de outras áreas, com a
máquina com carga perto de 30 em 4 processadores e outras rodadas rodando juntas; nenhum dos arquivos desta rodada
falhou); `npm run build` limpo. `npm run cenarios-banco` (pasta própria da rodada, porta 55360): 3839 conferências
passaram e 1 falhou, a mesma nas duas últimas rodadas completas, fora desta rodada: "16. e a nota entra inteira" do
cenário 174 (estoque, da rodada 333), em que a nota fiscal e o cancelamento da venda se travam de propósito e o
cenário espera que o cancelamento seja o escolhido pelo banco para tentar de novo; com a máquina carregada, o banco
escolheu a nota (o registro do Postgres diz "deadlock detected" no `importar_nota_fiscal`). O mesmo cenário passou na
primeira rodada completa, já com a 20270514, e passou de novo rodado sozinho (com os cenários de antes dele) num banco
montado com a 20270514 e numa cópia sem a coluna e o índice. A 20270514 aplica duas vezes sem erro. Migration nova:
`20270514_quem_cadastrou_o_produto.sql`, não aplicada no Supabase (espera o ok do dono).

## Resultado do ajuste da revisão (2026-12-26)
Os 8 pontos pedidos feitos; A3 não confirmado, sem mudança. Critérios 21 a 27 em sim. Vistos falhando antes da
correção, pelo motivo certo (saídas em `/tmp/claude-0/s/870365890291/scratchpad/r336aj/`): o da troca de login
(`vermelho-A1.txt`: a resposta vinha sem erro e o produto do A nascia no B) e os da camada de dados
(`vermelho-A1-dados.txt`); os sem `crypto.randomUUID` nas regras e nas telas (`vermelho-A2-regras.txt`,
`vermelho-A2-telas.txt`: "crypto.randomUUID is not a function", e a janela de edição gerando chave); o recuo pelo nome
(`vermelho-ponto4.txt`); a leitura pela chave nas regras e nas telas (`vermelho-ponto3-regras.txt`,
`vermelho-ponto3-telas.txt`: o grupo nunca recebia o produto, e o Salvar cadastrava pela terceira vez); o cenário 204
sozinho (`so204-head.txt`: "ERROR: permission denied for schema teste" no bloco 3).

Testes novos: 27 (5 na camada de dados, 9 nas regras do cadastro sem resposta, 4 do `novoUuid`, 1 da troca de login,
4 no painel do grupo e 4 na janela do Delivery); 1 guarda ajustado (`idsPeloBancoSqlGuard.test.js`). `npm run lint`
sem erro; `npm test` 835 arquivos e 13880 testes: 13873 passaram, e os 7 que falharam são de arquivos que este ajuste
não tocou ou o guarda acima. O guarda foi ajustado e passa. Os outros 6 estouraram o limite de 5 segundos com a
máquina com carga perto de 28 (`ProdutoModal.test.jsx` do cardápio público, os dois de conteúdo dos manuais,
`manuaisRotulosGuard.test.js` e `telasSemUseApp.test.js`) e passam rodados sozinhos (`suite-sozinhos.txt`).
`npm run build` limpo. `npm run cenarios-banco` (pasta própria do ajuste, porta 55861, desligada e apagada no fim):
3843 conferências passaram, 0 falharam, e a 20270514 aplica duas vezes sem erro; o cenário 204 passa também sozinho,
num banco montado só com as migrations e a base dos cenários (29 conferências). A migration 20270514 não mudou e
continua não aplicada no Supabase (espera o ok do dono).

## 11. Ajuste da revisão da integração, documentos (27/12/2026)
Pontos da revisão final da integração das rodadas 330 a 336 que tocam esta rodada (e dois da rodada 334, registrados
aqui porque o spec dela é do ajuste do código, em paralelo), conferidos no código antes de mexer. Só documentos e um
texto do manual; a `20270514` não mudou.

- **O Desfazer termina com o aceite do vigia** (ponto 3). A seção 7 virou um bloco de SQL que termina com `SELECT
  public.vigia_aceitar('volta_20270514');`, senão o vigia avisa a volta como mudança feita por fora (a regra está no
  `supabase/ops/README.md`, na seção do vigia). Discordância registrada: o cabeçalho da `20270514` não tem PARA VOLTAR
  ATRÁS (a volta está só aqui), e o cabeçalho não está no território desta volta. **Resolvido na integração de 27/12**:
  o cabeçalho da 20270514 ganhou o PARA VOLTAR ATRÁS, com o aceite do vigia (só comentário).
- **O "Cadastrar" sem releitura** (ponto 13). A seção 9, item 3, dizia que a leitura pela chave que falha "conta como a
  releitura que falha" e segura a linha, e o `PDV.md` dizia o mesmo. Conferido em `NovosProdutosInline.jsx`: isso vale só
  no "Cadastrar" com releitura (há candidato sem produto achado; o `reler` falha e a linha fica, com "Ainda sem
  internet." sem internet). No "Cadastrar" sem releitura (todos os candidatos já achados), o ramo `else if
  (lembrados.length > 0)` chama `completarPelaChave` e, com erro, segue com a lista de agora; o achado cujo produto a
  lista não traz vai para `naoAchados` (ele tem a chave), a linha dele é cadastrada com a chave da tentativa, o banco
  recusa a repetida (`23505`, índice `products_chave_do_cadastro_unica`), `cadastroJaGravado` a põe de novo entre os
  sem resposta, e a tela mostra a frase de sem resposta (`semRespostaNoProdutoDoGrupo`) e relê até a leitura dar certo.
  Nada é cadastrado duas vezes. Corrigidos a seção 9, item 3, o critério 24 e o `PDV.md`. Não há teste de componente
  só para esse ramo (o critério 24 cobre o com releitura; o teste fica para quem mexer em `NovosProdutosInline.test.jsx`,
  fora do território desta volta).
- **O preço no `DELIVERY.md`** (ponto 5, o parágrafo do Salvar do produto novo sem resposta, seção 10). Dizia que o
  preço "vai para o banco com duas casas, arredondado como o banco grava (32,995 vira 33,00)". Desde a rodada 330, a
  janela usa o `CampoDinheiro`, lido por `lerValorDigitado` (`src/lib/dinheiroDigitado.js`): conferido, "1,005" é
  recusado com "Use no máximo dois números depois da vírgula. Exemplo: 8,50", "10000000000" com "Valor grande demais: o
  maior que o sistema guarda é R$ 9.999.999.999,99.", "-1" com "O valor não pode ser negativo.", e "0" e "0,00" valem
  0. No Salvar (`ModalProduto.jsx`, linhas 216 a 218): o campo recusando dá "Confira o preço digitado: o aviso está
  junto do campo."; o grande demais dá a frase de `fraseDoPrecoGrandeDemais`, que ficou só de reserva (o campo recusa
  antes); o zero e o campo vazio dão "Preço deve ser maior que zero.". O parágrafo foi reescrito com isso.
- **Rodada 334, o Sair com o caixa fechado** (ponto 6). O `PDV.md` dizia que, com o caixa fechado, o Sair "sai sem
  perguntar". Conferido em `DesktopLayout.jsx` (`sairDoSistema`): o Sair do computador não pergunta pelo carrinho, mas,
  sem internet e com pedido guardado neste computador (`filaSeguraASaida`), pergunta pela fila também com o caixa
  fechado; no celular (`useMobilePage.js`, `pedirSair`), o carrinho que sobrou entra na pergunta das esperas (rodada
  314) e a fila não segura o Sair (resíduo da rodada 334). Só esse item do `PDV.md` mudou; a seção da rodada 334 no
  `PDV.md` não foi tocada.
- **Rodada 334, a dica do manual de vendas** (ponto 9). A dica de `src/features/manuais/conteudo/vendas.js` (linha 40)
  ganhou o texto que o spec da rodada 334 sugere nos resíduos: o outro item do menu também pergunta, o Sair e o menu
  pedem para esperar durante o lançamento, e, sem internet, o pedido fica guardado neste computador, o "Lançar e sair"
  não sai e o "Sair" pergunta antes, com "Continuar no sistema" ou "Sair mesmo assim". Os rótulos entre aspas curvas
  existem nas telas (`ConfirmarVoltar.jsx` e `SairComPedidosNaFila.jsx`). Marcar o resíduo como fechado no spec da
  rodada 334 fica para o ajuste do código, dono daquele spec.

### Critérios do ajuste da revisão da integração
28. **O Desfazer da 20270514 termina com o aceite do vigia.** Prova: seção 7. Visto antes: `volta_20270514` não existia
    (conferência em "NAO").
29. **Os textos dizem o que o "Cadastrar" sem releitura faz quando a leitura pela chave falha: a linha vai com a chave
    da tentativa, o banco recusa a repetida (`23505`) e a frase de sem resposta fica até a leitura dar certo.** Prova:
    seção 9, item 3, o critério 24 e o `PDV.md` (o parágrafo do produto novo dentro de um grupo de escolha);
    `NovosProdutosInline.jsx`, o ramo `else if (lembrados.length > 0)` e o `flatMap` que põe o achado fora da lista em
    `naoAchados`; o cenário 204 (a chave repetida recusada com `23505`). Visto antes: a conferência de texto em "NAO".
30. **O parágrafo do preço no `DELIVERY.md` diz o que o campo de dinheiro faz.** Prova: o parágrafo; a sonda de
    `lerValorDigitado` (acima) e `ModalProduto.jsx`, linhas 216 a 218; `dinheiroDigitado.test.js` e
    `ModalProduto.test.jsx` continuam verdes. Visto antes: as duas conferências de texto em "NAO".
31. **O `PDV.md` diz que o Sair do computador pergunta pela fila também com o caixa fechado.** Prova: o item "Com o
    caixa fechado não há o que lançar"; `DesktopLayout.jsx` (`filaSeguraASaida`). Visto antes: a conferência de texto
    em "NAO".
32. **A dica do manual de vendas diz o que a tela faz, com os rótulos de verdade.** Prova: `vendas.js`, linha 40;
    `conteudoParte1.test.js` e `manuaisRotulosGuard.test.js` verdes (cada rótulo entre aspas curvas existe no código).
    Visto antes: "Sair mesmo assim" não estava no manual (conferência em "NAO").
