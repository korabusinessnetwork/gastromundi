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

- **O aparelho gera uma chave para cada tentativa de cadastro** (`chave_do_cadastro`, um uuid v4 de
  `crypto.randomUUID`) e a manda junto com o cadastro. É a mesma em toda tentativa repetida da mesma linha do grupo,
  ou da mesma janela do Delivery.
- **O banco guarda a chave** numa coluna nova de `products` (`chave_do_cadastro uuid`, pode ser nula, sem valor
  padrão), com o índice único `products_chave_do_cadastro_unica (tenant_id, chave_do_cadastro) WHERE
  chave_do_cadastro IS NOT NULL`. A mesma tentativa mandada de novo é recusada (23505), e nunca vira dois produtos.
- **A procura depois da falta de resposta é pela chave** (`conferirCadastrosSemResposta`): com a chave da tentativa e
  a lista relida trazendo a coluna, o produto é o que tem a mesma chave, e só ele. O nome, a categoria, o preço e a
  lista de antes não decidem nada: o produto igual de outro aparelho não é tomado, e o da tentativa é achado mesmo com
  o nome mudado no intervalo.
- **A chave repetida (23505) é tratada como "já gravado"**: no grupo, como a falta de resposta (a releitura que vem a
  seguir acha o produto pela chave e o põe no grupo); no Delivery, com a frase "O cadastro deste produto já tinha sido
  gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem repetir.", e o toque seguinte o acha pela
  chave.
- **O app novo contra o banco sem a coluna** (antes da migration): o PostgREST recusa a coluna (PGRST204; o Postgres,
  42703), nada é gravado, e a camada de dados (`criarProduto`) cadastra de novo sem a chave, numa gravação só, e a aba
  passa a cadastrar sem ela (`chaveDoCadastroVaiAoBanco`). A tentativa que foi sem a chave é procurada pelo nome, como
  antes.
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
  Não foi mudado. **`useRelerProdutos.js`** já devolve a lista relida inteira, com a coluna nova: não precisou mudar.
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
  e não tenta mais com ela.
- **A chave repetida é reconhecida pelo nome do índice na mensagem** (`cadastroJaGravado`: 23505 e
  `chave_do_cadastro` na mensagem ou no detalhe). Outra chave repetida (o id, por exemplo) não conta. O guarda
  `quemCadastrouOProdutoSqlGuard.test.js` prende o nome do índice e da coluna ao que o app procura.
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
   `dados/produtos.test.js` (9 testes), vistos falhando antes (`chaveDoCadastroVaiAoBanco` não existia e a recusa
   voltava).
9. Sem a coluna na lista relida, ou com a tentativa que foi sem a chave, a procura é a de antes, pelo nome. Prova: "sem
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
  releitura é imediata, acha o produto pela chave e o põe no grupo. Se a releitura falhar, a frase segue valendo.
- **A migration aplicada no meio da sessão**: a aba que já tentou e recebeu PGRST204 cadastra sem a chave até
  recarregar, e procura pelo nome; a aba que não tentou passa a mandar a chave. Com o cache do PostgREST atrasado, a
  primeira tentativa recebe PGRST204 e vai sem a chave, sem perder o cadastro.
- **A aba aberta antes do deploy** (não manda a chave) contra o banco novo: grava com a chave nula e procura pelo
  nome, com o risco de antes até recarregar.
- **A tentativa que foi sem a chave** (o banco sem a coluna na hora) e a lista relida já com a coluna: a procura é pelo
  nome para essa tentativa (critério 9).
- **O produto achado pela chave e excluído por alguém antes do "Cadastrar"**: sai da lista, e a linha é cadastrada de
  novo com a mesma chave, que o banco aceita (a linha excluída não ocupa mais a chave).
- **O candidato cuja linha foi tirada, com a releitura falhando**, é esquecido quando o painel fecha depois do
  "Cadastrar" das outras linhas, como no Cancelar (a regra do ajuste 4: o candidato é guardado até entrar no grupo ou
  o painel fechar). Se ele foi gravado, está no Cadastro de Produtos.
- **A janela do Delivery reaberta** gera uma chave nova: a tentativa da janela fechada não é procurada (fechar já
  relê a lista, como antes).
- **Duas abas da mesma pessoa** ou dois aparelhos da mesma loja: cada tentativa tem a sua chave, e cada um acha só o
  seu produto.
- **O detalhe da recusa 23505** (`Key (tenant_id, chave_do_cadastro)=(...) already exists.`) volta só para quem
  tentou gravar na própria loja, com a própria chave: não revela nada de outra loja (o índice é por loja).
- **Quem sabe a chave de outra tentativa da mesma loja** (nunca aparece na tela) só poderia impedir aquele cadastro,
  e já pode cadastrar e excluir produtos da loja; a chave é aleatória (uuid v4).

## 7. Ordem segura de publicação
As duas ordens funcionam; a recomendada é o app antes e a migration depois, como nas outras rodadas.
1. **Deploy do app.** Contra o banco sem a coluna, a primeira tentativa de cadastro de cada aba recebe PGRST204 e vai
   de novo sem a chave (nada foi gravado na recusa, então não repete), e a procura é pelo nome, como hoje. Nenhum
   cadastro se perde nem se repete por causa da coluna que falta.
2. **A migration** `20270514_quem_cadastrou_o_produto.sql` no SQL Editor, com o ok do dono. Espera a tabela no
   máximo meio segundo: com "canceling statement due to lock timeout", nada mudou, e é só rodar de novo. A coluna nasce
   nula e sem valor padrão (não reescreve a tabela) e o índice só guarda as linhas com chave (nenhuma ainda).
3. **As abas recarregadas** passam a mandar a chave. A aba que recebeu PGRST204 antes da migration continua sem a
   chave até recarregar (o mesmo passo das outras rodadas: recarregar, esperar o aviso "Versão nova do sistema pronta"
   e tocar em Atualizar).
- **Na ordem inversa** (migration antes do app): a aba velha não manda a chave e grava como sempre (a coluna nula, o
  índice ignora); a procura dela continua pelo nome. Nenhum cadastro se perde nem se repete.
- **Desfazer**: `DROP INDEX public.products_chave_do_cadastro_unica; ALTER TABLE public.products DROP COLUMN
  chave_do_cadastro;` volta ao banco de antes; o app novo cai na recusa PGRST204 e segue sem a chave.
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
