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
- Liberada, a tela de subprodutos fica liberada até sair dela, Bloquear ou passar 15 minutos sem gravar; a janela
  seguinte mostra "Estoque liberado por Gil Gerente" no lugar do campo da senha, com o botão Bloquear ao lado, e o
  topo da tela mostra "Estoque liberado por Gil Gerente · Bloquear", no lugar e no verde da tela de Estoque (ajuste
  da revisão, A-2; o "Estoque" na frente veio no ajuste da revisão do ajuste, ponto 5, porque no Cardápio "Liberado"
  sozinho não diz o que foi liberado).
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

**A baixa recusa a quantidade que a venda nunca manda** (ajuste da revisão, decisão do integrador). `baixar_estoque` e
`baixar_estoque_subproduto` recusam, logo depois da mensalidade, a quantidade vazia, NaN, infinita ou negativa com
22023 e "A quantidade da baixa do estoque precisa ser um número igual ou maior que zero."; a baixa zero não muda
nada (devolve o saldo de agora, sem gravar e sem marcar a chave). Nada muda na tela: a venda não manda essas
quantidades. **Isso fecha a forma vazia e negativa da baixa, não o zerar:** pela API, a caixa sem a permissão Estoque
ainda zera ou reduz qualquer saldo com uma baixa positiva de qualquer tamanho, sem trilha, e a baixa não limita as
casas decimais (resíduos do TD037 e do TD048 item 4, no fim).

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
  zerada apagada sem trilha) e o TD037 (a `entrada_estoque` e as baixas abertas ao caixa sem senha nem trilha). A
  baixa com quantidade vazia ou negativa, que também estava no TD037, foi fechada aqui, no ajuste da revisão; o
  zerar com uma baixa positiva enorme e as casas decimais sem limite continuam (resíduos).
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
    (`bloquear_estoque`, pelo gancho), e fechar a janela apaga a senha digitada. Liberada, o topo da tela diz quem
    liberou e tem o Bloquear, como a tela de Estoque, e a janela repete o Bloquear ao lado de quem liberou (ajuste
    da revisão, A-2): sem isso, a liberação ficava aberta por até 15 minutos sem ninguém ver.
  - **Enquanto a senha é conferida ou a gravação está a caminho**, Cancelar, o X e o clique fora ficam parados,
    como na tela de Estoque desde a revisão de segurança da rodada 209 (A-1).
  - **Recados**: `mensagemDeRecusaSubproduto` traduz o GME01 para a frase da liberação vencida, e reaproveita a
    `recusaDoEstoque` para a mensalidade, as frases da permissão Estoque e os limites da quantidade; a recusa da
    regra em inglês técnico continua virando "Seu usuário não pode alterar subprodutos. Peça a um gerente ou ao
    administrador.". A recusa sobe com o `code` do banco, para a janela saber que a liberação venceu. Sem internet
    (ajuste da revisão, A-1), a frase do próprio cadastro, `SUBPRODUTO_SEM_INTERNET`, e não a do estoque, que fala
    de entrada de mercadoria; e o recado genérico nunca repassa o texto do navegador nem o técnico do banco: só as
    frases que o cadastro escreve (P0001 e P0002) aparecem como vieram. O recado genérico é o único relatado ao
    monitoramento (`reportarFalha`, só com a ação e a tabela), e a recusa sem internet sobe marcada para a tela
    recarregar a lista (ajuste da revisão do ajuste, pontos 1 e 2).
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
    entrada somava o saldo por cima da regra de `estoque`, que é bloqueada. Agora a entrada recusa, e a nota com
    algum item vinculado a produto (só ela chama a `entrada_estoque`, um item vinculado de cada vez) é desfeita
    inteira (tudo ou nada). A nota sem nenhum item vinculado a produto não passa pela entrada e continua gravando
    com a loja bloqueada, sem mexer em saldo (resíduo registrado, junto do mínimo do subproduto). A janela da nota dizia "seu usuário não pode importar notas", porque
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
preservado. A tela liberada diz "Estoque liberado por" quem liberou no topo, no mesmo lugar e com o mesmo verde da
tela de Estoque, com o Bloquear à mão: quem sai de perto do computador fecha o estoque com um toque, sem precisar
sair da tela. Sem internet, a janela diz o que fazer em português do dia a dia, e não o texto do navegador; e a
lista que ela manda conferir volta do banco ao fechar a janela (ou quando o navegador percebe a volta da rede), então o subproduto que
chegou ao banco antes de a conexão cair aparece ali, em vez de a pessoa criar de novo.

## 4. Arquivos afetados
- `supabase/migrations/20270216_estoque_de_subproduto_e_mensalidade.sql` (nova, número reservado)
- `scripts/cenarios-banco/107-estoque-de-subproduto-e-mensalidade.sql` (novo, número reservado; no bloco 12, o
  resíduo do zerar e das casas decimais como está hoje, ajuste da revisão do ajuste, ponto 3) e
  `scripts/cenarios-banco/rodar.sh` (a migration nova na lista de reaplicação)
- `scripts/cenarios-banco/40-salvar-subproduto.sql`: a conferência "1 e 2" da refatoração 1.6 criava o subproduto
  já com saldo e o editava com outro saldo, com um login sem cadastro e sem senha; o saldo direto deixou de ser
  legítimo. Ela passou a criar com zero e editar sem quantidade, e o saldo de partida do passo 6 ("deixar de
  controlar não apaga o saldo") é gravado como dono do banco. O saldo com a senha está no cenário 107, bloco 8.
- `scripts/cenarios-banco/102-estoque-com-autorizacao.sql` (ajuste da revisão, fora do território da rodada,
  porque é consequência direta do ponto 3): as quatro conferências do bloco 16 que esperavam a CHECK (23514) para a
  baixa com NaN e menos infinito passam a esperar a recusa da própria baixa (22023), que vem antes. A CHECK do saldo
  do produto continua provada no mesmo bloco pela entrada com infinito, as do mínimo pelo mínimo gravado direto, e a
  do saldo do subproduto (`estoque_subprodutos_quantidade_finita`), que só era provada pela baixa, passou a ser
  provada pelo saldo gravado direto pelo dono do banco (ajuste da revisão do ajuste, ponto 4).
- `supabase/schema.sql` (a trilha com `subproduto_id` e a CHECK, a nota do gatilho em `estoque_subprodutos`, a
  função nova, a mensalidade e a quantidade na baixa, no índice)
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md` (a exceção da mensalidade e a fase 5)
- `src/features/cardapio/dados/subprodutos.js` (a quantidade só quando muda, o recuo, o `code` da recusa, os
  recados, a marca da recusa sem internet e o relato do recado genérico)
- `src/features/cardapio/regras/saldoDoSubproduto.js` (novo: `lerQuantidade`, `quantidadeParaGravar`)
- `src/features/cardapio/desktop/SubprodutosView.jsx` e `.css` (a liberação na tela, o campo da senha na janela,
  os rótulos ligados aos campos e os interruptores com nome, a lista recarregada depois de uma gravação sem internet)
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
   cenário 40 segue verde, com a conferência "1 e 2" mudada porque ela gravava o saldo sem senha, o que deixou de
   ser permitido (seção 4 e "Ajuste da revisão", ponto 6).
9. Com a loja bloqueada pela mensalidade, `baixar_estoque` (com e sem chave, e a de produto sem linha),
   `baixar_estoque_subproduto` e `entrada_estoque` são recusadas com "42501 O estabelecimento está bloqueado pela
   mensalidade.", sem mudar saldo, sem criar a linha e sem marcar a chave como aplicada; a outra loja, em dia,
   continua baixando; regularizada, o reenvio com a mesma chave entra uma vez. A baixa já aplicada, reenviada com
   a loja bloqueada, também é recusada, e depois devolve o saldo sem descontar de novo. A importação da nota fiscal
   da loja bloqueada com item vinculado a produto é recusada pela entrada e desfeita inteira, sem a nota e sem o
   saldo; a nota sem nenhum item vinculado não passa pela entrada e continua gravando, sem mexer em saldo (resíduo).
   Prova: blocos 9 e 9b do cenário 107 ("9. com a loja bloqueada pela mensalidade, a baixa do produto é recusada (o
   defeito)", visto falhando antes; "9. a nota fiscal da loja bloqueada também é recusada pela entrada", com a
   `entrada_estoque` de antes a nota gravava e o saldo ia de 8 para 13; "9. a nota sem produto vinculado não passa
   pela entrada e continua gravando com a loja bloqueada (resíduo registrado)").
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
    ao corpo vigente mais a recusa, depois do cargo e antes de qualquer gravação, com as permissões de antes (e, nas
    duas baixas, mais a recusa da quantidade e a baixa zero, cada uma uma vez e no lugar listado: critério 23); as
    frases sem travessão nem emoji; o aviso ao vigia. Prova: `estoqueDeSubprodutoEMensalidadeSqlGuard.test.js`, 18
    testes, com 36 mutantes no texto da migration e 18 no corpo de cada baixa, uma prova de ordem (a recusa depois
    da criação da linha) e uma prova de que a conferência linha a linha acusa quando a função vigente muda.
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

Critérios do ajuste da revisão (seção "Ajuste da revisão"):

20. As duas baixas recusam a quantidade vazia, NaN, infinita ou negativa com "22023 A quantidade da baixa do estoque
    precisa ser um número igual ou maior que zero.", sem mudar saldo, sem criar a linha do produto e sem marcar a
    chave, inclusive pela caixa sem a permissão Estoque. Prova: bloco 12 do cenário 107 ("12. a caixa sem a
    permissão Estoque não soma no saldo do subproduto com a baixa negativa (o defeito: 6 virava 500)", visto
    falhando antes, e as seguintes até "12. e nenhuma chave ficou marcada como aplicada"); no bloco 16 do cenário
    102, a baixa com NaN e com menos infinito agora recusada pela própria função. A recusa não impede a baixa positiva
    de zerar o saldo (critério 29).
21. A baixa zero não muda nada: devolve o saldo de agora, sem gravar o saldo e sem marcar a chave; o produto sem
    linha ganha a linha com zero, como antes; o subproduto sem linha continua sem linha. Com a loja bloqueada, a
    recusa é a da mensalidade, que vem antes da quantidade. Prova: bloco 12 do cenário 107 ("12. a baixa zero não
    grava nada no saldo", visto falhando antes, e "12. com a loja bloqueada, a recusa é a da mensalidade, que vem
    antes"); o cenário 99 continua recusando a baixa zero de B no produto de A, pela linha ("1. o caixa de B não
    cria linha de estoque de produto de A pela baixa").
22. A venda normal, a quantidade com fração, o combo (subproduto e produto) e o delivery continuam baixando com as
    quantidades que o app manda. Prova: blocos 12 ("12. a venda normal continua baixando o produto" até "12. e o
    produto do combo, com a linha que a baixa zero criou") e 12b do cenário 107 (a lista da
    `registrar_venda_delivery` baixada como o aparelho baixa: "12b. cada produto da entrega baixou o que a lista
    pediu" e "12b. e o subproduto do combo baixou 4 (2 combos com 2 batatas)"); os cenários 96, 98 e 103 (delivery)
    seguem verdes.
23. O SQL das duas baixas é o corpo vigente mais a mensalidade, a recusa da quantidade logo depois dela e a baixa
    zero (na do produto, logo depois da linha garantida e antes da chave; na do subproduto, logo depois da recusa
    da quantidade), cada trecho uma vez, com o texto listado, e nada mais; a frase não se confunde com a da
    mensalidade nem com falta de internet. Prova: "a baixa da venda, a do subproduto e a entrada recusam a loja
    bloqueada pela mensalidade, e mais nada muda" (visto falhando antes, com os quatro trechos faltando), "a
    conferência pega cada desvio da mensalidade, da recusa da quantidade e da baixa zero nas baixas" (18 mutantes)
    e "a recusa da quantidade não se confunde com a da mensalidade nem com falta de internet" em
    `estoqueDeSubprodutoEMensalidadeSqlGuard.test.js`.
24. Sem internet ao salvar o subproduto (Chrome, Safari ou o tempo limite), a janela diz "Sem internet. Confira a
    rede e tente de novo; se já tinha enviado, confira a lista antes de criar de novo.", continua aberta e não
    mostra o texto do navegador; a chamada que lança também; o recado técnico do banco (chave repetida, função
    ausente, sessão vencida, resposta ilegível) vira o recado genérico; as frases do cadastro continuam aparecendo.
    Prova: "mensagemDeRecusaSubproduto, sem internet e recado técnico" e "salvarSubproduto sem internet" em
    `subprodutos.test.js` (11 testes) e "sem internet, a janela diz o que fazer, sem o texto do navegador, e
    continua aberta" em `SubprodutosView.test.jsx`.
25. Liberada, o topo da tela de subprodutos diz "Estoque liberado por Gil Gerente · Bloquear" (o "Estoque" desde o
    critério 31), como a tela de Estoque;
    bloqueada, não mostra nada; o Bloquear apaga a liberação no banco e a próxima mudança de quantidade pede a senha
    de novo; a janela liberada tem o Bloquear ao lado de quem liberou, que volta a pedir a senha nela mesma. Prova:
    os quatro testes de "SubprodutosView, ajuste da revisão da rodada 214" sobre a liberação.
26. A nota fiscal sem nenhum item vinculado a produto, com a loja bloqueada, continua gravando sem mexer em saldo
    (resíduo registrado, como está hoje). Prova: "9. a nota sem produto vinculado não passa pela entrada e continua
    gravando com a loja bloqueada (resíduo registrado)" e "9. e não mexe em saldo nenhum", no cenário 107.

Critérios do ajuste da revisão do ajuste (seção "Ajuste da revisão do ajuste"):

27. Depois de uma gravação de subproduto que caiu sem internet, fechar a janela recarrega a lista, e o subproduto que
    chegou ao banco antes de a conexão cair aparece; fechada ainda sem internet, a tela avisa que não deu para
    carregar e recarrega quando a rede volta (o evento `online` do navegador), até uma leitura dar certo; sem falha de
    rede, fechar a janela não lê a lista de novo. A recusa sem internet sobe da camada de dados marcada
    (`semInternet`), e a recusa do banco não. Prova: "depois de gravar sem internet, fechar a janela recarrega a
    lista, e o item que chegou ao banco aparece" e "fechada ainda sem internet, a lista recarrega quando a rede volta"
    (vistos falhando antes) e "sem falha de rede, fechar a janela não lê a lista de novo" em
    `SubprodutosView.test.jsx`; "sobe marcada como sem internet, para a tela recarregar a lista ao fechar" e "a
    recusa do banco não" (vistos falhando antes) em `subprodutos.test.js`.
28. Só o recado genérico ("Não deu para salvar o subproduto. Nada foi gravado, tente de novo.") é relatado, por
    `reportarFalha(error, { acao: "salvarSubproduto", tabela: "subprodutos" })`, uma vez, com o erro do banco e o
    contexto só com a ação e a tabela (nada do que foi digitado); a chamada que lança sem ser de rede também. A falta
    de internet, a liberação vencida, a mensalidade, a regra do cargo, a frase do cadastro, o teto da quantidade e a
    recusa do banco de antes reenviada com a quantidade de antes não são relatadas. Prova: "salvarSubproduto, a falha
    que ninguém previu é relatada" em `subprodutos.test.js` (11 testes; os 4 de relato vistos falhando antes).
29. O spec e o `ESTOQUE.md` dizem com todas as letras que a recusa da baixa fechou a forma vazia e negativa, não o
    zerar: pela API, a caixa sem a permissão Estoque ainda zera ou reduz qualquer saldo com uma baixa positiva de
    qualquer tamanho, sem trilha, e a baixa não limita as casas decimais (resíduos do TD037 e do TD048 item 4). Prova
    de como está hoje: no bloco 12 do cenário 107, "12. resíduo registrado (TD048 item 4): a baixa não limita as casas
    decimais (6,5 virou 6,49999999999999999999)", "12. resíduo registrado (TD037): a caixa sem a permissão Estoque
    ainda zera o saldo do subproduto com uma baixa positiva enorme" e "12. resíduo registrado (TD037): e nenhuma das
    duas deixa trilha".
30. A CHECK `estoque_subprodutos_quantidade_finita` tem prova de comportamento sem a baixa: o dono do banco, que passa
    pelo gatilho do saldo, grava NaN e infinito direto em `estoque_subprodutos.quantidade` e recebe 23514 com o nome
    dela; o menos infinito recebe 23514 da CHECK de antes (`estoque_subprodutos_quantidade_check`, `quantidade >= 0`),
    que vem antes na ordem dos nomes. Prova: bloco 16 do cenário 102, "16. o saldo NaN do subproduto, gravado direto
    pelo dono do banco, é recusado pela CHECK" (visto falhando com a CHECK tirada), "16. nem o infinito (o que a baixa
    com menos infinito gravava)" e "16. e o menos infinito para antes, na CHECK de antes (quantidade >= 0)".
31. Liberada, o topo da tela de subprodutos diz "Estoque liberado por Gil Gerente · Bloquear", como a janela diz
    "Estoque liberado por Gil Gerente". Prova: "liberada, o topo da tela diz que é o estoque que está liberado" em
    `SubprodutosView.test.jsx` (visto falhando antes).

## 6. Edge cases
- **A aba aberta antes do deploy, com o banco já com a migration**: a janela velha manda sempre a quantidade de
  quando abriu. Salvar o nome com essa quantidade igual à do banco passa (o banco não mexe no saldo); mudar a
  quantidade recebe "A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.", porque a janela
  velha não tem o campo da senha. E se uma venda baixou o subproduto com a janela velha aberta, nem o nome salva: a
  quantidade de quando abriu já é diferente da do banco, e o banco recusa com o mesmo GME01. A saída é recarregar a
  página. Liberar na tela de Estoque da mesma aba **não** destrava: ao voltar para o Cardápio, a tela de Estoque sai
  e o `useLiberacaoEstoque` dela apaga a liberação no banco. Só destrava com a tela de Estoque liberada e aberta em
  outra aba enquanto a janela velha salva (a liberação é do login).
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
- **A nota fiscal da loja bloqueada**: a nota com algum item vinculado a produto é desfeita inteira (não fica
  gravada sem o saldo), com a frase da mensalidade na janela da nota. A nota sem nenhum item vinculado a produto
  não chama a `entrada_estoque` e continua gravando (`notas_fiscais` fica fora da mensalidade), sem mexer em saldo:
  resíduo registrado.
- **Sem internet ao salvar o subproduto**: a janela continua aberta, com o que foi digitado, e diz "Sem internet.
  Confira a rede e tente de novo; se já tinha enviado, confira a lista antes de criar de novo." O pedido pode ter
  chegado ao banco antes de a conexão cair; criar de novo duplicaria o subproduto novo. Ao fechar a janela, a lista
  volta do banco e mostra o que chegou; fechada ainda sem internet, a tela avisa que não deu para carregar e
  recarrega sozinha quando o navegador percebe a volta da rede (o evento `online`, que não dispara quando o Wi-Fi
  continua ligado sem internet; nesse caso, recarregar a página). Quem tenta de novo dentro da mesma janela, sem fechar, não vê a lista: a
  frase é o que o protege.
- **A baixa com quantidade estranha pela API** (vazia, NaN, infinita ou negativa): recusada com 22023, sem mudar
  saldo, sem criar a linha e sem marcar a chave. Pelo app a baixa estranha não acontece; se acontecer (o fator de
  consumo negativo gravado pela API, por exemplo), vira o alerta de baixa que falhou, como qualquer baixa recusada, e a
  fila descarta a operação com o alerta em vez de esperar. Já a baixa positiva enorme (1e30) não é estranha para a
  função: leva o saldo a zero, sem trilha, e a minúscula (1e-20) grava 20 casas decimais (resíduos do TD037 e do
  TD048 item 4).
- **A baixa zero** (a conversão de unidade que arredonda para zero): devolve o saldo de agora, sem gravar o saldo e
  sem marcar a chave. O produto sem linha ganha a linha com zero, como na baixa de antes (sem ela, o app acusaria a
  venda como baixa não aplicada); o subproduto sem linha continua sem linha, como em qualquer baixa.
- **Bloquear com a janela aberta**: a janela volta a pedir a senha para mudar a quantidade; salvar sem mudar a
  quantidade continua sem senha.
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
   sabe dar), e o cadastro sem mudar a quantidade só continua se nenhuma venda tiver baixado o subproduto com a
   janela aberta (seção 6).
3. **Depois, a migration** `20270216_estoque_de_subproduto_e_mensalidade.sql` no SQL Editor. Ela não depende de
   nenhuma migration das rodadas paralelas: altera `estoque_ajustes` (de 20270211) e substitui `salvar_subproduto`,
   `baixar_estoque`, `baixar_estoque_subproduto` e `entrada_estoque` pelos corpos vigentes mais as mudanças
   listadas. Antes de aplicar, confirmar que nenhuma migration aplicada depois da 20270211 mudou essas quatro
   funções (a guarda confere no repositório; o vigia confere no banco). A recusa da quantidade nas baixas não pede
   nada do app: a venda não manda quantidade vazia nem negativa.
4. Conferir no banco, só lendo: o gatilho em `estoque_subprodutos`, a coluna e a CHECK em `estoque_ajustes`, a
   recusa da mensalidade nas três funções e a da quantidade nas duas baixas (`pg_get_functiondef`).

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

## Ajuste da revisão (2026-12-19)
Seis pontos, dois da revisão de segurança (confirmados por verificador adversarial) e quatro da revisão da
construção. Cada um foi conferido no código antes de mexer, e todos se confirmaram.

1. **A-1, sem internet ao gravar o subproduto** (baixa). Confirmado: `mensagemDeRecusaSubproduto` tirava o erro de
   rede da `recusaDoEstoque` (para não mostrar a frase de entrada de estoque) e caía em `error.message`, que é o
   texto do navegador ("TypeError: Failed to fetch", "TypeError: Load failed") ou o do tempo limite. Agora o erro de
   rede vem antes do recado genérico, com a frase do cadastro `SUBPRODUTO_SEM_INTERNET` ("Sem internet. Confira a
   rede e tente de novo; se já tinha enviado, confira a lista antes de criar de novo."); a chamada que lança vira
   recusa; e o recado genérico só deixa passar as frases que o cadastro escreve (P0001 e P0002, sem texto técnico).
   Critério 24.
2. **A-2, a tela liberada não dizia que estava liberada** (baixa). Confirmado: só a janela mostrava "Estoque liberado
   por X", e só quando a quantidade mudava; não havia Bloquear. Agora o topo da tela tem o mesmo aviso da tela de
   Estoque ("Liberado por X · Bloquear", no mesmo verde), que chama `liberacao.bloquear()`, e a janela repete o
   Bloquear ao lado de quem liberou. Critério 25.
3. **A baixa com quantidade estranha** (decisão do integrador). Confirmado no banco dos cenários, com a migration
   de antes do ajuste: pela API, a caixa sem a permissão Estoque levou o Cheddar de 6 para 500 com
   `baixar_estoque_subproduto(<Cheddar>, -494, NULL)`, zerou com a quantidade vazia, e o produto foi de 8 para 100
   com `baixar_estoque(101, -92)`.
   - **O que chega a essas funções, levantado antes de mexer.** A venda do PDV (`useFinalizarPagamento`): o produto
     pela `estoqueDaVenda` (a quantidade do item, os produtos do combo e as escolhas, só os de quantidade maior que
     zero) convertida pela `consumoParaEstoque` (arredonda para três casas e dá zero para o que não é número; o
     cadastro só grava fator maior que zero, mas um fator de 0,0001 vezes 1 arredonda para zero), e o subproduto
     pela `calcularBaixasSubprodutos` (só os de quantidade maior que zero). A fila sem internet reenvia a mesma
     quantidade guardada. O cancelamento devolve pela `entrada_estoque`, nunca pela baixa. O delivery: a
     `registrar_venda_delivery` não baixa no banco, devolve a lista com a quantidade do item inteira de 1 a
     1.000.000 (o pedido corta a fração e tem piso 1) e a do combo inteira, e o aparelho (`useAvancarPedidoDelivery`)
     baixa pelas mesmas contas do PDV. Resultado: positivo ou zero; vazio, NaN, infinito e negativo nunca saem do
     app (o fator negativo gravado pela API seria o único caminho, e recusar é o certo).
   - **Decisões.** A recusa vem logo depois da mensalidade, para a fila continuar esperando a regularização da loja
     bloqueada. A baixa zero devolve o saldo de agora sem gravar e sem marcar a chave; na do produto ela vem depois da
     linha garantida, que já era do corpo vigente (20260919): sem a linha, a resposta viria vazia e o app acusaria a
     venda como baixa não aplicada (`processarBaixaEstoque` trata resposta sem linha como falha), e o cenário 99
     continua provando que a baixa zero de B não cria a linha do produto de A. A `entrada_estoque` não mudou: ela já
     recusava a vazia, NaN, zero e negativa, e a infinita cai na CHECK do saldo. A guarda continua conferindo linha
     a linha: o corpo vigente mais a lista exata dos trechos, cada um no lugar listado.
   - **Saída do território, avisada.** O bloco 16 do cenário 102 (rodada 209) esperava a CHECK (23514) para a baixa
     com NaN e menos infinito; a recusa nova vem antes, com 22023. As quatro conferências passaram a esperar a recusa
     da baixa, sem mudar a descrição. Sem isso os cenários ficariam vermelhos por consequência direta deste ponto.
     (Corrigido no ajuste da revisão do ajuste, ponto 4: este texto dizia que a CHECK continuava provada pela entrada
     e pelo mínimo, mas a do saldo do subproduto só era provada pela baixa.)
   Critérios 20 a 23.
4. **A seção 6 prometia demais sobre a aba aberta antes do deploy.** Confirmado: liberar na tela de Estoque da mesma
   aba não destrava (ao sair da rota, o `useLiberacaoEstoque` apaga a liberação), e a janela velha não salva nem o
   nome se uma venda baixou o subproduto com ela aberta (manda a quantidade de quando abriu, o banco vê diferente e
   recusa com GME01). Texto corrigido nas seções 6 e 7.
5. **A nota fiscal desfeita inteira valia só para a nota com item vinculado a produto.** Confirmado na
   `importar_nota_fiscal` (20261124): ela só chama a `entrada_estoque` para os itens com `product_id`. Texto
   corrigido nas seções 3 e 6 e no critério 9; o caso entrou nos resíduos, junto do mínimo do subproduto, e no
   cenário 107 como está hoje (critério 26).
6. **O cenário 40 mudou** porque a conferência "1 e 2" gravava o saldo do subproduto sem senha (criava com 20 e
   editava com 18, como gerente, direto pela `salvar_subproduto`), o que esta rodada deixou de permitir. Ela passou a
   criar com zero e editar sem quantidade, e o saldo de partida do passo 6 é gravado como dono do banco. O saldo com
   a senha está no cenário 107, bloco 8. Registrado na seção 4 e no critério 8.

**Vistos falhando antes, pelo motivo certo.** No cenário 107, com a migration de antes do ajuste: "FALHOU: 12. a
caixa sem a permissão Estoque não soma no saldo do subproduto com a baixa negativa (o defeito: 6 virava 500)" e,
numa cópia sem as recusas, "FALHOU: 12. a baixa zero não grava nada no saldo" (a baixa zero regravava a data e
marcava a chave). Na guarda, "a baixa da venda, a do subproduto e a entrada recusam a loja bloqueada pela
mensalidade, e mais nada muda", com os quatro trechos faltando. Na camada de dados, 8 dos 11 testes novos (o texto
do navegador e o técnico repassados; a constante não existia); os outros três descrevem o que continua ou só ficam
significativos com a constante ("as frases do próprio cadastro continuam aparecendo" e os dois de
`salvarSubproduto sem internet`, que passavam sem a constante porque `toThrow(undefined)` aceita qualquer erro). Na
tela, 4 dos 5 testes novos (o texto cru e a falta do Bloquear); o quinto ("bloqueada, a tela não mostra aviso de
liberação nem Bloquear") descreve o que continua. Os dois testes novos da guarda (os mutantes das baixas e a frase
que não se confunde) foram escritos junto da migration: são provas da própria guarda. O bloco 12b e as conferências
da venda normal passavam antes também: provam que o ajuste não quebrou a baixa.

**Testes novos do ajuste: 18** (11 na camada de dados, 5 na tela, 2 na guarda); 18 mutantes novos na guarda (um dos 37 de
antes, o que tirava a mensalidade da baixa do produto, saiu, coberto pelos dois que tiram a mensalidade de cada
baixa: 36 no texto da migration mais 18 no corpo das baixas); 27 conferências novas no
cenário 107 (124 no total).

**Resultado do ajuste.** 26 de 26 critérios em sim. `npm run lint` sem erro; `npm test` 523 arquivos e 7405 testes,
7404 verdes e um tempo limite de 5 segundos em `src/pages/delivery/ProdutoModal.test.jsx` (o teste que clica 500
vezes, com a máquina carregada por outras sessões), que passa sozinho (44 de 44) e não foi tocado pelo ajuste;
`npm run build` limpo; `npm run cenarios-banco` 1252 conferências, 0 falhas, com a migration aplicando duas vezes.
A migration `20270216` continua não aplicada no Supabase, editada no lugar.

## Ajuste da revisão do ajuste (2026-12-19)
Cinco pontos menores da revisão do ajuste (aprovado), fechados antes da integração. Cada um foi conferido no código
antes de mexer; quatro se confirmaram como escritos, e o ponto 4 se confirmou com uma correção, provada no banco.

1. **A lista não voltava do banco depois de uma gravação sem internet.** Confirmado: `fecharModal` só fechava a
   janela, e a tela não tem tempo real. A janela manda conferir a lista antes de criar de novo, e a lista mostrava a de
   antes. Agora a camada de dados marca a recusa sem internet (`semInternet`), a janela avisa a tela, e a tela
   recarrega a lista ao fechar a janela e, se a leitura também falhar, quando a rede voltar (o evento `online`), até
   uma leitura dar certo. Sem falha de rede, nada muda: fechar não lê de novo, e salvar continua recarregando como
   antes. Critério 27.
2. **A falha que ninguém previu sumia sem rastro.** Confirmado: o recado genérico (`NAO_SALVOU`) não era relatado.
   Agora `salvarSubproduto` chama `reportarFalha(error, { acao: "salvarSubproduto", tabela: "subprodutos" })` só
   quando o recado é o genérico, como o `useLiberacaoEstoque` faz com a recusa desconhecida. O relato vai na camada de
   dados porque só ela tem o erro do banco; a tela recebe a frase traduzida. O contexto não leva o formulário, e o
   `reportarFalha` já descarta erro de rede e passa pelo filtro de dado pessoal antes de sair. Critério 28.
3. **O zerar pela baixa positiva continua aberto, e o texto dava a entender que não.** Confirmado no código: as duas
   baixas gravam `GREATEST(0, saldo - quantidade)` sem teto nem limite de casas, e o banco dos cenários reproduziu os
   números da revisão (1e30 leva o Cheddar a zero; 1e-20 grava 20 casas). Escrito com todas as letras nos resíduos do
   TD037 e do TD048 item 4, na seção 1, na seção 6 e no `ESTOQUE.md` (a regra da baixa e a fase 5). Para a afirmação
   ter prova, o bloco 12 do cenário 107 ganhou três conferências "resíduo registrado" de como está hoje, no padrão da
   nota fiscal sem produto vinculado: quando o TD037 fechar, elas mudam. Critério 29.
4. **A CHECK do saldo do subproduto tinha ficado sem prova de comportamento.** Confirmado: no bloco 16 do cenário 102,
   a entrada com infinito prova a CHECK do saldo do produto (`estoque_quantidade_finita`), o mínimo prova as CHECKs
   do mínimo, e a `estoque_subprodutos_quantidade_finita` só era provada pela baixa com NaN e menos infinito, que a
   própria baixa passou a recusar antes. Agora o dono do banco grava o saldo direto e a CHECK recusa.
   - **Discordância, com prova.** O pedido era esperar `estoque_subprodutos_quantidade_finita` também para o menos
     infinito. Não acontece: o menos infinito viola primeiro a CHECK de antes (`quantidade >= 0`), e o Postgres confere
     as CHECKs em ordem de nome (`estoque_subprodutos_quantidade_check` vem antes de `..._quantidade_finita`).
     Conferido no banco dos cenários, numa tabela com as duas CHECKs: `-Infinity` cai na `_check`, `Infinity` e `NaN`
     caem na `_finita`; e a primeira versão da conferência, escrita como pedida, falhou ("FALHOU: 16. nem o menos
     infinito"). O que só a CHECK nova pega é o NaN (em numeric, NaN é maior que qualquer número e passa no `>= 0`) e o
     infinito, que era justamente o que a baixa com menos infinito gravava (`GREATEST(0, 6 - '-Infinity')`). Ficaram
     três conferências: NaN e infinito na CHECK nova, e o menos infinito na de antes.
   - Texto corrigido no comentário do bloco 16, na seção 4 e no ponto 3 do "Ajuste da revisão". Critério 30.
5. **"Liberado por X · Bloquear" no topo não dizia o que estava liberado.** Confirmado: na tela de Estoque o contexto
   diz, no Cardápio não. Agora o topo diz "Estoque liberado por X · Bloquear", igual à janela. Os dois testes antigos
   que procuravam "Estoque liberado por Gil Gerente" na tela inteira passaram a procurar dentro da janela, que é o
   que eles provam (o topo agora diz o mesmo). Critério 31.

**Vistos falhando antes, pelo motivo certo.** Na tela, 3 dos 4 testes novos: os dois da lista ("Unable to find an
element with the text: Fritas P" e, no segundo, o aviso de leitura que nunca vinha porque a lista não era lida de
novo) e o do topo ("Unable to find an accessible element with the role button and name Estoque liberado por Gil
Gerente · Bloquear"); o quarto ("sem falha de rede, fechar a janela não lê a lista de novo") descreve o que continua.
Na camada de dados, 6 dos 13 testes novos: os 4 de relato (`reportarFalha` nunca chamado) e os 2 da marca
(`semInternet` ausente); os outros 7 (as recusas conhecidas e o reenvio do banco de antes, que não são relatados)
descrevem o que continua. No cenário 102, a conferência do NaN, com a CHECK tirada no banco dos cenários: "FALHOU: 16.
o saldo NaN do subproduto, gravado direto pelo dono do banco, é recusado pela CHECK"; com ela de volta, o cenário
passa inteiro. As três conferências de resíduo do cenário 107 descrevem como está hoje e passam desde o começo.

**Testes novos deste ajuste: 17** (13 na camada de dados, 4 na tela); dois testes da tela restringidos à janela; 6
conferências novas nos cenários (3 no bloco 16 do 102, 3 no bloco 12 do 107).

**Resultado.** 31 de 31 critérios em sim. `npm run lint` sem erro; `npm test` 523 arquivos e 7422 testes, verde;
`npm run build` limpo; `npm run cenarios-banco` 1258 conferências, 0 falhas, com a migration aplicando duas vezes
(no banco descartável `gm-aj-r214-a2`, porta 55643, desligado e apagado no fim). A migration `20270216` não foi
tocada neste ajuste e continua não aplicada no Supabase. Nada do delivery, da fila sem internet, do caixa, dos
relatórios nem do Jarvas foi editado.

## Resíduos (registrados, fora deste item)
- **O mínimo do subproduto com a loja bloqueada**: `estoque_subprodutos` fica fora das regras da mensalidade, e
  o mínimo continua gravando direto (o saldo não). Não muda saldo; entra se o cadastro secundário for posto sob a
  mensalidade.
- **A nota fiscal sem produto vinculado com a loja bloqueada** (ajuste da revisão, ponto 5): a `importar_nota_fiscal`
  só chama a `entrada_estoque` para os itens vinculados a produto. A nota sem nenhum item vinculado continua
  gravando (`notas_fiscais` fica fora da mensalidade, como o cadastro secundário), sem mexer em saldo. Entra junto
  com o mínimo do subproduto, se o cadastro secundário for posto sob a mensalidade. Prova de como está hoje: "9. a
  nota sem produto vinculado não passa pela entrada e continua gravando com a loja bloqueada (resíduo registrado)".
- **TD048, itens 2 a 5**, sem mudança: a importação da plataforma (`importar-dados`) grava o saldo de produto sem
  trilha; a trilha não tem tela (agora com as linhas de subproduto também); o teto e as casas decimais só na
  `ajustar` (o mínimo de subproduto pelo cadastro não tem teto, como o de produto); a linha zerada apagada sem
  trilha. **No item 4, com todas as letras:** as duas baixas (`baixar_estoque` e `baixar_estoque_subproduto`) também
  não têm teto nem limite de casas decimais. O ajuste da revisão fechou a quantidade vazia, NaN, infinita e negativa,
  não o tamanho: a baixa de 1e-20 gravou o saldo 6,5 do produto como 6,49999999999999999999 (cenário 107, "12. resíduo
  registrado (TD048 item 4): a baixa não limita as casas decimais").
- **TD037**: a `entrada_estoque` e as duas baixas continuam abertas ao caixa sem senha nem trilha (agora com a
  mensalidade e, nas baixas, com a recusa da quantidade vazia, NaN, infinita e negativa). **Fechou-se a forma vazia e
  negativa da baixa, não o zerar:** pela API, a caixa sem a permissão Estoque ainda zera ou reduz qualquer saldo, de
  produto ou de subproduto, com uma baixa positiva de qualquer tamanho, sem trilha (`GREATEST(0, saldo - quantidade)`:
  o saldo para em zero). No banco dos cenários, `baixar_estoque_subproduto('Cheddar A107', 1e30)` levou o saldo de 4
  para 0, e nenhuma linha entrou em `estoque_ajustes` (cenário 107, "12. resíduo registrado (TD037): a caixa sem a
  permissão Estoque ainda zera o saldo do subproduto com uma baixa positiva enorme" e "12. resíduo registrado
  (TD037): e nenhuma das duas deixa trilha"; o revisor viu o mesmo de 6 para 0). Fechar isso pede tirar a baixa do
  alcance do app (a venda gravando a baixa no banco) ou um teto pela venda, e é o TD037. Na `entrada_estoque` não
  sobra resíduo de quantidade estranha: ela já recusava a vazia, NaN, zero e negativa, e a infinita cai na CHECK do
  saldo do produto (cenário 102, bloco 16). O texto do TD037 no backlog ainda cita a baixa com quantidade vazia ou
  negativa: a integração tira e acrescenta o zerar (o backlog é do integrador).
- **A baixa recusada pela mensalidade na hora da venda online** (a virada do bloqueio entre a venda e a baixa) vira
  o alerta de baixa que falhou e não espera na fila. Pôr na fila com a mesma chave a deixaria esperar a mensalidade
  como as outras; fica para depois da rodada 212 estar na main, porque mexe no que a fila faz com uma operação
  online.
- **O roteiro manual `supabase/tests/salvar_subproduto_cenarios.sql`** aplica só a migration 20261126 e continua
  descrevendo aquela versão; o comportamento de hoje está nos cenários 40 e 107.
- **A coluna `produto_nome`** guarda também o nome do subproduto. Renomear para `item_nome` mexeria na trilha da
  rodada 209 e em quem a lê; fica com o TD048 item 3, quando a trilha ganhar tela.

## Integração da rodada (2026-12-19)
A revisão do último ajuste aprovou com três pontos menores: a frase da baixa estranha estava fora do lugar na seção 6
(corrigida); a volta da rede só é percebida pelo evento `online` do navegador (texto corrigido nas seções 6 e de
intuitividade); e uma corrida rara, registrada como resíduo: com a janela aberta depois de uma falha sem internet, se
o evento `online` relê a lista e, enquanto essa leitura viaja, a pessoa tenta de novo e a gravação cai outra vez, a
leitura antiga apaga a marca de lista desatualizada; a lista pode ficar sem o item até a próxima leitura.
