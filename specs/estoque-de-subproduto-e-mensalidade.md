# TD048 item 1 e a mensalidade na baixa: o saldo de subproduto só com a senha, e a baixa de estoque respeitando o bloqueio da mensalidade

## 1. Escopo
Duas mudanças no estoque, na mesma migration (`supabase/migrations/20270216_estoque_de_subproduto_e_mensalidade.sql`).

**O saldo de subproduto só muda com a senha.** A janela de cadastro do subproduto (Cardápio, Subprodutos,
Editar ou Novo Subproduto) continua com os mesmos campos. O que muda:

- Quando a pessoa **muda a quantidade em estoque**, aparece logo abaixo dela o campo "Senha de um gerente ou
  admin", com a explicação "Mudar a quantidade em estoque pede a senha. Fica liberado até você sair desta tela
  ou passar 15 minutos sem gravar.", e o botão passa a dizer "Liberar e salvar" (ou "Liberar e criar"). A senha
  é conferida no banco pela `liberar_estoque` da rodada 209: **a mesma liberação** da tela de Estoque, por login
  e estabelecimento, com quem deu a senha registrado.
- Liberada, a tela de subprodutos fica liberada até sair dela ou passar 15 minutos sem gravar; a janela seguinte
  mostra "Estoque liberado por Gil Gerente" no lugar do campo da senha.
- **Salvar o nome, o preço, o mínimo ou ligar e desligar o controle de estoque não pede senha.** A janela manda
  a quantidade ao banco só quando ela mudou; vazia, o banco não mexe no saldo. Isso também corrige o salvar
  que voltava o saldo de antes quando uma venda baixava o subproduto com a janela aberta.
- No banco, o gatilho `estoque_subprodutos_saldo_so_pela_funcao` (o `estoque_saldo_so_pela_funcao` da rodada
  209 com `subproduto_id`) recusa ao usuário comum mudar o saldo de subproduto direto na tabela. O ajuste vai
  pela função nova `ajustar_estoque_subproduto` (a `ajustar_estoque` vigente com só as trocas do subproduto) e
  deixa a trilha em `estoque_ajustes`, que ganha a coluna `subproduto_id`. A `salvar_subproduto` só mexe no
  saldo por ela.

**A baixa respeita a mensalidade.** `baixar_estoque`, `baixar_estoque_subproduto` e `entrada_estoque` recusam o
estabelecimento bloqueado pela mensalidade com "O estabelecimento está bloqueado pela mensalidade." e 42501, a
frase e o código que o app já reconhece (`RECUSA_DA_MENSALIDADE_NO_BANCO`). Nada muda na tela: a venda online da
loja bloqueada já era recusada antes da baixa, e a fila sem internet da rodada 212 para e espera nessa recusa.

## 2. Fora de escopo
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do celular,
  funções e migrations do delivery). A `registrar_venda_delivery` (20270212) já confere a mensalidade antes de
  devolver a lista do estoque (linha `IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN` da função; conferido
  no cenário 107, bloco 11) e não foi tocada; o aparelho baixa o estoque do delivery pela mesma
  `baixar_estoque` e `baixar_estoque_subproduto`.
- A fila sem internet (`src/lib/offline/**`, `src/app/useDrenoFilaOffline.js`, `src/context/OfflineProvider.jsx`),
  da rodada 212, que reconhece a recusa da mensalidade pela frase e pelo código.
- `src/context/CaixaProvider.jsx` e `src/features/caixa/**` (rodadas 212, 213 e 215): a devolução do cancelamento
  continua chamando a `entrada_estoque` como antes.
- TD048 itens 2 a 5 (a importação da plataforma sem trilha, a trilha sem tela, o teto fora da `ajustar`, a linha
  zerada apagada sem trilha) e o TD037 (a `entrada_estoque` e a baixa abertas ao caixa sem senha nem trilha; a
  baixa com quantidade vazia ou negativa).
- Uma tela de estoque de subproduto com entrada de mercadoria: a função aceita o modo `entrada`, mas o app só usa
  o ajuste do saldo pela janela de cadastro, como hoje.
- Aplicar a migration no Supabase e atualizar backlog, notas de atualização e histórico do loop: ficam com o dono
  e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 214. Item TD048 de `docs/09_BACKLOG/tech-debt.md`, parte (1), e a pendência "A baixa de estoque com a
  mensalidade bloqueada" registrada nos resíduos da rodada 212 (`specs/venda-da-fila-nunca-some.md`).
- Modelo: rodada 209 (`20270211_estoque_com_autorizacao.sql`, `specs/estoque-com-autorizacao.md`, aplicada em
  produção): liberação pela senha de um gerente ou admin com a permissão Estoque, 15 minutos renovados a cada
  gravação, `ajustar_estoque` com trilha em `estoque_ajustes`, gatilho por `current_user`, CHECKs de número
  finito (que já cobriam `estoque_subprodutos`).
- **Vistos falhando antes da correção, no banco montado pelos cenários, com a migration fora:**
  - "FALHOU: 1. a caixa, direto na tabela, não grava o saldo do subproduto sem senha (o defeito)": o Caio, caixa
    sem a permissão Estoque e sem liberação, gravou 500 no saldo do Cheddar pelo upsert direto.
  - "FALHOU: 9. com a loja bloqueada pela mensalidade, a baixa do produto é recusada (o defeito)", numa cópia do
    cenário só com o bloco 9: com a assinatura da loja A cancelada, `baixar_estoque(101, 1, chave)` gravou.
- **Quem grava o saldo de subproduto hoje no app** (levantado no código antes de mudar):
  1. a janela de cadastro de subproduto (`SubprodutosView.jsx`), pela `salvar_subproduto` (20261126, SECURITY
     INVOKER), que gravava a quantidade digitada a cada salvar: é ajuste manual e passa a ir com a senha;
  2. a venda (`useFinalizarPagamento`, combo com subproduto), a fila sem internet e o delivery do aparelho, pela
     `baixar_estoque_subproduto` (roda como dono): continua sem senha, passa pelo gatilho;
  3. a exclusão do subproduto, pela cascata da chave estrangeira (roda como dono da tabela): continua.
  Não há entrada de mercadoria, contagem do celular, nota fiscal nem planilha de subproduto no app, e a Edge
  Function `importar-dados` não grava `estoque_subprodutos` (busca no código e nas funções).
- Decisões da rodada 209 que esta rodada segue: gerente e admin logados também digitam a senha; a janela pede só a
  senha e o banco registra o dono; o caixa com a permissão Estoque ajusta com a senha do gerente; a liberação vale
  até sair da tela ou 15 minutos sem gravar; o mínimo continua sem senha; quem dá a senha precisa ter a permissão
  Estoque.
- CLAUDE.md: tela não fala com o Supabase (a chamada fica em `src/features/cardapio/dados/subprodutos.js`), regra
  pura com teste (`src/features/cardapio/regras/saldoDoSubproduto.js`), o estado da liberação reaproveitado do
  gancho do estoque (`useLiberacaoEstoque`), segurança multi-estabelecimento (tudo recortado por
  `tenant_atual_id()`), SECURITY DEFINER só onde precisa e com `search_path` fixo, REVOKE de PUBLIC e anon,
  migration idempotente que termina avisando o vigia, CSS separado do JSX, sem travessão nem emoji no texto de tela.
- Decisões tomadas aqui:
  - **A mesma liberação para produto e subproduto.** A senha libera "o estoque", e o subproduto é estoque. Uma
    liberação própria pediria a mesma senha duas vezes sem proteger nada a mais, e a pessoa que liberou na tela de
    Estoque não entenderia por que a janela do subproduto pede de novo. A `ajustar_estoque_subproduto` lê a mesma
    `estoque_liberacoes`, confere de novo quem liberou e renova o mesmo prazo.
  - **A trilha é a mesma tabela, com uma coluna**, e não uma tabela própria. `estoque_ajustes` ganha
    `subproduto_id uuid` (sem chave estrangeira, como `produto_id`: a trilha fica quando o item sai),
    `produto_id` passa a aceitar vazio e a CHECK `estoque_ajustes_um_item` (`num_nonnulls(produto_id,
    subproduto_id) = 1`) exige exatamente um dos dois. Por quê: a trilha do estoque é uma só para quem lê (o
    histórico de ajustes que o TD048 item 3 quer mostrar lê uma tabela, por data), e as regras dela (RLS, a
    RESTRICTIVE de isolamento, leitura só da gerência, escrita só pelas funções, a chave única por
    estabelecimento) já passaram pela revisão de segurança da rodada 209 e valem sem mudar; uma tabela própria
    repetiria tudo isso. `produto_nome` guarda o nome do item, produto ou subproduto. As linhas de produto que já
    existem passam pela CHECK (todas têm `produto_id`).
  - **A função do subproduto é a do produto com trocas listadas.** `ajustar_estoque_subproduto(p_subproduto_id
    uuid, p_modo text, p_quantidade numeric, p_op_id uuid DEFAULT NULL) RETURNS json`, só para `authenticated`. A
    guarda lê a `ajustar_estoque` vigente nas migrations anteriores, aplica só as trocas (nome e parâmetro;
    subproduto lido de `subprodutos` no estabelecimento, com a frase "Este subproduto não foi encontrado no
    estabelecimento. Atualize a tela e tente de novo."; saldo lido, criado, travado e gravado em
    `estoque_subprodutos`, com "Não foi possível atualizar o estoque deste subproduto."; trilha com
    `subproduto_id`) e compara texto a texto. Os dois modos (`entrada` e `saldo`) ficam, porque são o mesmo corpo.
  - **O gatilho do subproduto é o do produto com `subproduto_id`**, conferido do mesmo jeito, com a mesma frase
    ("Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo."). A função de
    gatilho é separada porque a do produto lê `NEW.produto_id`, que `estoque_subprodutos` não tem.
  - **O cadastro continua tudo ou nada e com as regras de quem chama.** A `salvar_subproduto` segue SECURITY
    INVOKER (só gerente e admin cadastram, pelas regras de `subprodutos`), grava o mínimo e cria a linha com zero,
    e chama a `ajustar_estoque_subproduto(v_id, 'saldo', p_quantidade, NULL)` dentro da mesma transação: sem a
    liberação, o GME01 desfaz o subproduto criado ou alterado junto. Mudanças na função, uma a uma: (a)
    `p_quantidade` vazio quer dizer "não mexe no saldo" (antes, com o controle ligado, era recusado); (b)
    quantidade e mínimo recusam também infinito, com as mesmas frases; (c) o upsert da linha grava só o mínimo;
    (d) o saldo vai pela função só quando `p_quantidade` vem e é diferente do saldo de agora. Igual ao de agora
    (a aba antiga, que manda sempre a quantidade da janela) não grava nada e não pede senha.
  - **A janela manda a quantidade só quando muda** (`quantidadeParaGravar`): sem isso, a senha seria pedida para
    salvar o nome sempre que uma venda tivesse baixado o subproduto com a janela aberta, e o saldo voltaria ao de
    antes. O campo da senha aparece no momento em que a quantidade muda, antes de salvar (prevenção de erro).
  - **A liberação mora na tela de subprodutos**, e não na janela: a gerente que ajusta vários subprodutos em
    sequência digita a senha uma vez, como na tela de Estoque. Sair da tela apaga a liberação no banco
    (`bloquear_estoque`, pelo gancho), e fechar a janela apaga a senha digitada.
  - **Enquanto a senha é conferida ou a gravação está a caminho**, Cancelar, o X e o clique fora ficam parados,
    como na tela de Estoque desde a revisão de segurança da rodada 209 (A-1).
  - **Recados**: `mensagemDeRecusaSubproduto` traduz o GME01 para a frase da liberação vencida, e reaproveita a
    `recusaDoEstoque` para a mensalidade, as frases da permissão Estoque e os limites da quantidade; a recusa da
    regra em inglês técnico continua virando "Seu usuário não pode alterar subprodutos. Peça a um gerente ou ao
    administrador.". A recusa sobe com o `code` do banco, para a janela saber que a liberação venceu.
  - **Recuo (banco ainda sem a 20270216)**: a `salvar_subproduto` de antes recusa a quantidade vazia com
    "Quantidade em estoque inválida."; a camada de dados manda de novo com a quantidade que a janela abriu, como
    era. A senha é pedida pela `liberar_estoque`, que já está em produção desde a rodada 209.
  - **A mensalidade nas três funções**, logo depois da conferência do cargo e antes de qualquer gravação
    (inclusive da chave da baixa e da linha do produto): `IF public.assinatura_ativa(<estabelecimento do login>)
    IS NOT TRUE THEN RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.' USING ERRCODE =
    'insufficient_privilege'; END IF;`. Por estar antes da chave, a baixa reenviada depois da regularização entra
    uma vez; e a baixa já aplicada, reenviada com a loja bloqueada, também espera (e depois devolve o saldo sem
    descontar de novo). O resto dos três corpos é o vigente (`baixar_estoque` da 20260919,
    `baixar_estoque_subproduto` da 20260830, `entrada_estoque` da 20260901), conferido texto a texto pela guarda.
  - **A `entrada_estoque` tinha o mesmo buraco** (roda como dono, sem a mensalidade: a devolução do cancelamento e
    a soma da nota fiscal gravavam com a loja bloqueada) e foi corrigida aqui, porque a mudança é a mesma linha.
    A devolução só roda depois de o cancelamento passar, e o cancelamento da loja bloqueada já é recusado
    (`cancelar_venda_fechada`, rodada 207). A nota fiscal (`importar_nota_fiscal`, SECURITY INVOKER) gravava:
    `notas_fiscais` fica fora das regras da mensalidade (20260720 deixou o cadastro secundário de fora), e a
    entrada somava o saldo por cima da regra de `estoque`, que é bloqueada. Agora a entrada recusa e a importação
    inteira é desfeita (tudo ou nada). A janela da nota dizia "seu usuário não pode importar notas", porque
    traduzia todo 42501 como falta de cargo; `mensagemDeRecusaNota` passou a reconhecer a mensalidade e dizer
    "o sistema está bloqueado pela mensalidade, e a nota só pode ser importada depois do pagamento. O dono ou o
    gerente pode regularizar em Configurações, Minha assinatura." (no estilo da frase do estoque).
  - **O app não muda para a mensalidade.** A venda online da loja bloqueada é recusada pela regra da venda antes de
    qualquer baixa (`addSale` lança, e `useFinalizarPagamento` não chega às baixas); a do delivery é recusada pela
    `registrar_venda_delivery`. A ligação com o app é a frase e o código: a guarda importa
    `recusaDaMensalidade` do app e confere que ela reconhece as três recusas do banco.

### Por que a janela é intuitiva
O campo da senha só aparece quando a pessoa faz a única coisa que o pede (mudar a quantidade), logo abaixo dela,
com a frase do porquê e de quanto tempo vale; o botão diz o que vai acontecer ("Liberar e salvar"). Quem só
corrige o nome ou o preço não vê senha nenhuma. Depois de liberar, a janela diz quem liberou, e a próxima não pede
de novo. A senha errada e a liberação vencida aparecem no próprio campo da senha, com o que foi digitado
preservado.

## 4. Arquivos afetados
- `supabase/migrations/20270216_estoque_de_subproduto_e_mensalidade.sql` (nova, número reservado)
- `scripts/cenarios-banco/107-estoque-de-subproduto-e-mensalidade.sql` (novo, número reservado) e
  `scripts/cenarios-banco/rodar.sh` (a migration nova na lista de reaplicação)
- `scripts/cenarios-banco/40-salvar-subproduto.sql`: a conferência "1 e 2" da refatoração 1.6 criava o subproduto
  já com saldo e o editava com outro saldo, com um login sem cadastro e sem senha; o saldo direto deixou de ser
  legítimo. Ela passou a criar com zero e editar sem quantidade, e o saldo de partida do passo 6 ("deixar de
  controlar não apaga o saldo") é gravado como dono do banco. O saldo com a senha está no cenário 107, bloco 8.
- `supabase/schema.sql` (a trilha com `subproduto_id` e a CHECK, a nota do gatilho em `estoque_subprodutos`, a
  função nova e a mensalidade na baixa, no índice)
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md` (a exceção da mensalidade e a fase 5)
- `src/features/cardapio/dados/subprodutos.js` (a quantidade só quando muda, o recuo, o `code` da recusa, os
  recados)
- `src/features/cardapio/regras/saldoDoSubproduto.js` (novo: `lerQuantidade`, `quantidadeParaGravar`)
- `src/features/cardapio/desktop/SubprodutosView.jsx` e `.css` (a liberação na tela, o campo da senha na janela,
  os rótulos ligados aos campos e os interruptores com nome)
- `src/features/estoque/dados/notasEntrada.js` (a recusa da mensalidade na importação da nota, que esta rodada
  passa a produzir pela `entrada_estoque`)
- Testes novos: `src/lib/estoqueDeSubprodutoEMensalidadeSqlGuard.test.js`,
  `src/features/cardapio/dados/subprodutos.test.js`, `src/features/cardapio/regras/saldoDoSubproduto.test.js`;
  ampliados: `src/features/cardapio/desktop/SubprodutosView.test.jsx` e
  `src/features/estoque/dados/notasEntrada.test.js`.

## 5. Critérios de aceite
1. Caixa, gerente e admin não gravam o saldo de subproduto direto em `public.estoque_subprodutos`: nem pelo
   upsert, nem pelo UPDATE da coluna, nem criando a linha com saldo, nem zerando pelo upsert, nem trocando o
   subproduto da linha, nem apagando a linha com saldo. Prova: bloco 1 do cenário 107 ("1. a caixa, direto na
   tabela, não grava o saldo do subproduto sem senha (o defeito)", visto falhando antes, e as seguintes).
2. O mínimo continua livre, a linha nasce com zero, a linha zerada pode ser apagada e excluir o subproduto apaga o
   saldo junto. Prova: bloco 2 do cenário 107.
3. Com a liberação da senha (a da `liberar_estoque`), a `ajustar_estoque_subproduto` grava o saldo absoluto, a
   entrada soma, a mesma chave não grava de novo, o subproduto sem linha passa a ter saldo, a mesma liberação vale
   para o produto, a caixa não lê a trilha, cada gravação deixa a trilha (subproduto, nome, modo, quanto, antes e
   depois, quem ajustou e quem liberou, sem produto) e renova o prazo. Prova: bloco 3 do cenário 107.
4. Sem liberação, com a de outro login, vencida, bloqueada ou com quem liberou desligado, o ajuste cai em GME01 e
   nada muda nem fica na trilha. Prova: bloco 4.
5. Modo que a tela não tem, quantidade vazia, NaN, infinita ou acima de 1 bilhão, entrada zero, saldo negativo e
   subproduto de outra loja ou inexistente são recusados com 22023 e frase, antes da liberação. Prova: bloco 5.
6. Só quem mexe no estoque ajusta o subproduto: o caixa sem a permissão Estoque, o garçom e quem não entrou são
   recusados. Prova: bloco 6.
7. Outro estabelecimento não interfere: a liberação de uma loja não vale na outra, a caixa de uma loja não ajusta
   o subproduto da outra, o gerente lê só a trilha da própria loja, ninguém do app escreve na trilha, e cada linha
   da trilha tem o produto ou o subproduto, nunca os dois nem nenhum. Prova: bloco 7.
8. O cadastro de subproduto não pede senha para criar com zero ou sem quantidade, nem para editar sem mexer na
   quantidade (vazia) ou com a mesma de agora (a aba antiga); criar ou editar mudando a quantidade sem a liberação
   cai em GME01 e não cria nem altera o subproduto (tudo ou nada); liberado, cria e edita com o saldo digitado,
   com a trilha só das gravações que mudaram o saldo; salvar sem quantidade depois de uma venda não volta o saldo
   de antes; deixar de controlar não apaga o saldo; quantidade e mínimo infinitos ou negativos são recusados com
   a frase do cadastro; a caixa liberada continua sem cadastrar subproduto. Prova: bloco 8 do cenário 107; o
   cenário 40 segue verde.
9. Com a loja bloqueada pela mensalidade, `baixar_estoque` (com e sem chave, e a de produto sem linha),
   `baixar_estoque_subproduto` e `entrada_estoque` são recusadas com "42501 O estabelecimento está bloqueado pela
   mensalidade.", sem mudar saldo, sem criar a linha e sem marcar a chave como aplicada; a outra loja, em dia,
   continua baixando; regularizada, o reenvio com a mesma chave entra uma vez. A baixa já aplicada, reenviada com
   a loja bloqueada, também é recusada, e depois devolve o saldo sem descontar de novo. A importação da nota fiscal
   da loja bloqueada é recusada pela entrada e desfeita inteira, sem a nota e sem o saldo. Prova: blocos 9 e 9b do
   cenário 107 ("9. com a loja bloqueada pela mensalidade, a baixa do produto é recusada (o defeito)", visto
   falhando antes; "9. a nota fiscal da loja bloqueada também é recusada pela entrada", com a `entrada_estoque` de
   antes a nota gravava e o saldo ia de 8 para 13).
10. A loja bloqueada não ajusta o subproduto, mesmo com a liberação de antes. Prova: bloco 10.
11. A venda baixa o subproduto pelo caixa sem a permissão Estoque e sem liberação, o subproduto sem linha continua
    sem linha na baixa (o app acusa), o servidor grava direto, e a venda do delivery continua conferindo a
    mensalidade. Prova: bloco 11 do cenário 107; os cenários 96, 98 e 103 (delivery) e 102 (rodada 209) seguem
    verdes.
12. A migration aplica duas vezes sem erro. Prova: "a migration 20270216_estoque_de_subproduto_e_mensalidade
    aplica de novo sem erro".
13. O SQL tem: a trilha com a coluna, o produto opcional e a CHECK recriada, sem regra nem permissão nova; o
    gatilho igual ao do produto com `subproduto_id`, sem rodar como dono, nas três operações; a
    `ajustar_estoque_subproduto` igual à `ajustar_estoque` vigente com só as trocas listadas, só para quem está
    logado; o cadastro SECURITY INVOKER, com as validações antes de gravar, o upsert só do mínimo e o saldo só pela
    função, quando a quantidade vem e muda, depois do subproduto e da linha; as três funções da mensalidade iguais
    ao corpo vigente mais a recusa, depois do cargo e antes de qualquer gravação, com as permissões de antes; as
    frases sem travessão nem emoji; o aviso ao vigia. Prova: `estoqueDeSubprodutoEMensalidadeSqlGuard.test.js`, 16
    testes com 37 mutantes, uma prova de ordem (a recusa depois da criação da linha) e uma prova de que a
    conferência linha a linha acusa quando a função vigente muda.
14. O app reconhece as três recusas da mensalidade do banco (`recusaDaMensalidade`, a mesma que a fila da rodada
    212 usa para parar). Prova: "o app reconhece a recusa da mensalidade da baixa" na guarda.
15. A camada de dados manda a quantidade vazia quando ela não mudou e o número novo quando mudou; com o banco ainda
    sem a 20270216, a quantidade vazia recusada volta com a quantidade de antes; a quantidade mudada recusada não é
    reenviada; a recusa sobe com o código do banco; os recados traduzem a liberação vencida, a mensalidade, a
    permissão Estoque e o teto, e a recusa técnica da regra continua no recado do cargo. Prova:
    `src/features/cardapio/dados/subprodutos.test.js` (10 testes, 5 vistos falhando antes).
16. A janela do subproduto salva sem senha quando a quantidade não muda (e manda a quantidade vazia); mostra o
    campo da senha com o motivo quando a quantidade muda, e o botão "Liberar e salvar" ou "Liberar e criar"; sem a
    senha não grava e diz o que falta; com a senha libera no banco e grava o número novo; a senha errada aparece e
    nada grava; a liberação vencida no banco mantém a janela aberta com o que foi digitado, pede a senha de novo e
    apaga a liberação; liberada, a próxima janela da mesma tela não pede a senha e diz quem liberou; Cancelar e o X
    ficam parados enquanto a senha é conferida; sair da tela liberada apaga a liberação no banco. Prova: os 10
    testes de "SubprodutosView, a quantidade em estoque pede a senha" em `SubprodutosView.test.jsx`, vistos falhando
    antes.
17. A regra da quantidade: vazia é zero, aceita vírgula, não manda quantidade sem controle de estoque nem quando é a
    de antes, manda o número novo (zerar inclusive) e deixa o inválido para a validação. Prova:
    `saldoDoSubproduto.test.js` (6 testes).
18. Nenhum texto de tela novo tem travessão nem emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` na
    suíte.
19. A importação da nota fiscal recusada pela mensalidade diz o motivo e onde regularizar, e não culpa o cargo.
    Prova: "a loja bloqueada pela mensalidade diz o motivo e onde regularizar, e não culpa o cargo" em
    `notasEntrada.test.js`, visto falhando antes.

## 6. Edge cases
- **A aba aberta antes do deploy, com o banco já com a migration**: salvar o nome com a mesma quantidade passa (o
  banco não mexe no saldo); mudar a quantidade recebe "A liberação do estoque venceu. Digite a senha de um gerente
  ou admin de novo.", porque a janela velha não tem o campo da senha. Recarregar resolve. Liberar na tela de
  Estoque da mesma aba também destrava (a liberação é do login).
- **Uma venda baixa o subproduto com a janela aberta**: salvar sem mexer na quantidade não volta o saldo de antes.
  Mudando a quantidade, vale o número digitado (é um ajuste do saldo absoluto, com a trilha do antes e depois).
- **Fechar a janela no meio da senha**: não dá, Cancelar, o X e o clique fora ficam parados até a resposta.
- **Fechar a janela depois de digitar a senha sem salvar**: a senha é apagada; a tela não fica liberada.
- **Gerente ou admin sem a permissão Estoque**: ao liberar, o campo da senha mostra "Seu usuário não tem a
  permissão Estoque. O dono pode liberar em Configurações, Usuários." e nada grava; o resto do cadastro continua.
- **A loja bloqueada pela mensalidade no cadastro**: `subprodutos` e `estoque_subprodutos` ficam fora das regras
  da mensalidade (20260720), então salvar o nome, o preço ou o mínimo continua como antes. Mudar a quantidade é
  recusado na liberação (`estoque_quem_ajusta` confere a mensalidade), e o campo da senha mostra "O sistema está
  bloqueado pela mensalidade, e o estoque só pode ser ajustado depois do pagamento...".
- **A nota fiscal da loja bloqueada**: a importação é desfeita inteira (a nota não fica gravada sem o saldo), com
  a frase da mensalidade na janela da nota.
- **A venda gravada no instante anterior ao bloqueio e a baixa no instante seguinte** (a virada da carência à meia
  noite): a baixa é recusada pela mensalidade, o app desfaz o desconto da tela e avisa o gestor pelo alerta de
  baixa que falhou (TD012), como em qualquer baixa recusada. Não vai para a fila sem internet.
- **A fila sem internet antes da rodada 212 estar na main**: a baixa guardada recusada pela mensalidade sai da fila
  com o alerta de baixa que falhou, como a venda dela (recusada pela regra da venda); antes desta rodada a baixa
  entrava mesmo com a venda descartada. Com a rodada 212, as duas esperam a mensalidade.
- **Subproduto que passa a controlar estoque e não tinha linha**: a linha nasce com zero; com quantidade, a senha.
- **Duas abas do mesmo login**: a liberação é do login. Bloquear ou sair numa aba apaga a da outra; a próxima
  gravação de quantidade na outra recebe o GME01, e a janela pede a senha de novo.
- **A exclusão do subproduto apaga o saldo sem trilha** (pela cascata), como a exclusão de produto. Não muda.

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** O app novo funciona com o banco de antes: a quantidade vazia recusada pela
   `salvar_subproduto` de antes volta com a quantidade que a janela abriu (como era), e a senha é pedida pela
   `liberar_estoque`, que já está em produção (rodada 209). Nada da mensalidade depende do app.
2. **Cada aparelho na versão nova.** Avisar para recarregar as abas e o Palm abertos antes do deploy. A janela de
   subproduto da aba velha, depois da migration, não consegue mudar a quantidade (pede uma liberação que ela não
   sabe dar), e o cadastro sem mudar a quantidade continua.
3. **Depois, a migration** `20270216_estoque_de_subproduto_e_mensalidade.sql` no SQL Editor. Ela não depende de
   nenhuma migration das rodadas paralelas: altera `estoque_ajustes` (de 20270211) e substitui `salvar_subproduto`,
   `baixar_estoque`, `baixar_estoque_subproduto` e `entrada_estoque` pelos corpos vigentes mais as mudanças
   listadas. Antes de aplicar, confirmar que nenhuma migration aplicada depois da 20270211 mudou essas quatro
   funções (a guarda confere no repositório; o vigia confere no banco).
4. Conferir no banco, só lendo: o gatilho em `estoque_subprodutos`, a coluna e a CHECK em `estoque_ajustes`, e a
   recusa da mensalidade nas três funções (`pg_get_functiondef`).

## Resultado do build (2026-12-19)
19 de 19 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 107, com a migration
fora, "FALHOU: 1. a caixa, direto na tabela, não grava o saldo do subproduto sem senha (o defeito)" e, numa cópia
só com o bloco 9, "FALHOU: 9. com a loja bloqueada pela mensalidade, a baixa do produto é recusada (o defeito)";
na guarda, com a migration fora, 13 dos 16 testes (o arquivo não existia), e com a migration escrita o do
`schema.sql` até ele ser atualizado; na camada de dados, 5 dos 10 (sem o recuo, sem o código e sem os
recados; os outros 5 descrevem o que continua: a quantidade como veio, a mudada sem reenvio, o teto e a recusa
técnica da regra); na tela, os 10 testes novos (sem rótulo ligado ao campo da quantidade, sem o campo da
senha, a quantidade mandada sempre, o interruptor sem nome); a regra pura não existia; na nota, o teste da mensalidade (a frase era a do cargo). Ao ligar a migration no
banco dos cenários, o cenário 40 caía na conferência que criava o subproduto com saldo sem senha; ela passou a
provar o mesmo sem gravar saldo direto (seção 4).
Testes novos: 43 (16 na guarda, 10 na camada de dados, 6 na regra, 10 na tela, 1 na nota); 37 mutantes e duas provas na
guarda; 97 conferências no cenário 107.
`npm run lint` sem erro; `npm test` 523 arquivos e 7387 testes, verde; `npm run build` limpo;
`npm run cenarios-banco` 1225 conferências, 0 falhas, com a migration nova aplicando duas vezes. Migration nova:
`20270216_estoque_de_subproduto_e_mensalidade.sql`, ainda não aplicada no Supabase. Nada do delivery, da fila sem
internet, do caixa nem dos relatórios foi editado.

## Resíduos (registrados, fora deste item)
- **O mínimo do subproduto com a loja bloqueada**: `estoque_subprodutos` fica fora das regras da mensalidade, e
  o mínimo continua gravando direto (o saldo não). Não muda saldo; entra se o cadastro secundário for posto sob a
  mensalidade.
- **TD048, itens 2 a 5**, sem mudança: a importação da plataforma (`importar-dados`) grava o saldo de produto sem
  trilha; a trilha não tem tela (agora com as linhas de subproduto também); o teto e as casas decimais só na
  `ajustar` (o mínimo de subproduto pelo cadastro não tem teto, como o de produto); a linha zerada apagada sem
  trilha.
- **TD037**, sem mudança: a `entrada_estoque` e as duas baixas continuam abertas ao caixa sem senha nem trilha
  (agora com a mensalidade), e a baixa com quantidade vazia ou negativa continua zerando ou somando.
- **A baixa recusada pela mensalidade na hora da venda online** (a virada do bloqueio entre a venda e a baixa) vira
  o alerta de baixa que falhou e não espera na fila. Pôr na fila com a mesma chave a deixaria esperar a mensalidade
  como as outras; fica para depois da rodada 212 estar na main, porque mexe no que a fila faz com uma operação
  online.
- **O roteiro manual `supabase/tests/salvar_subproduto_cenarios.sql`** aplica só a migration 20261126 e continua
  descrevendo aquela versão; o comportamento de hoje está nos cenários 40 e 107.
- **A coluna `produto_nome`** guarda também o nome do subproduto. Renomear para `item_nome` mexeria na trilha da
  rodada 209 e em quem a lê; fica com o TD048 item 3, quando a trilha ganhar tela.
