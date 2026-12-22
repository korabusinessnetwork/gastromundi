# Leitura vazia da Área Admin não apaga fichas técnicas, fornecedores, compras e impostos

## 1. Escopo
A Área Admin (Gestão) guarda fichas técnicas, fornecedores e compras como listas inteiras, uma linha de `config` por lista.
Antes, a tela lia as listas uma vez e, a cada salvar, gravava a cópia dela por cima do que estava no banco. Duas coisas
apagavam cadastro sem ninguém perceber: a leitura que voltava vazia sem dar erro e outro aparelho com a mesma tela aberta.

- **Lista vazia só vale com prova.** Se o banco responde "nenhuma linha", a tela confere a sessão antes de acreditar. Sem
  certeza, é falha: o aviso que já existia no topo, agora com **Tentar de novo** no lugar de Recarregar. Enquanto não der para
  ler, nada é gravado.
- **Cada gravação relê a lista e muda só o item tocado.** Incluir, editar ou excluir vale sobre o que está no banco agora, e não
  sobre a cópia da tela. O que outro aparelho incluiu, mudou ou excluiu nesse meio fica como ele deixou, e a tela passa a mostrar.
- **O mesmo cadastro mudado nos dois aparelhos não é sobrescrito.** Nada é gravado, a janela continua aberta com o que foi
  digitado e diz o que aconteceu.
- **Um caminho só.** As abas da Área Admin, o fornecedor cadastrado de dentro da nota e a atualização do custo dos pratos
  (rodada 233) gravam pela mesma função, `mudarCadastro`.
- **Na tela de Impostos**, que grava em outra tabela, a leitura vazia também só vale com prova.

## 2. Fora de escopo
- Gravar um item por vez dentro do banco. Fecharia a janela curta entre reler e gravar, mas pede migration (resíduo 1).
- As outras listas inteiras de `config`, com o mesmo defeito. Estão levantadas na seção 8, sem correção.
- O que só lê as fichas: Painel, Financeiro, Desempenho. Com a leitura vazia eles mostram a margem sem custo, mas não gravam.
- O formato gravado: nenhum campo novo, nenhum campo a menos, em lista nenhuma.
- Juntar campo a campo duas edições do mesmo item (resíduo 2).

## 3. Origem e decisões que este item honra
Rodada 236, pedido do dono de 2026-12-22: "impedir que uma leitura vazia apague as fichas técnicas". Sem migration, custo zero.

### O que foi conferido antes de construir
- **O defeito existe, medido com o supabase-js de verdade.** No navegador, com o Supabase falso do projeto: a sessão vence, o
  endereço que renova a sessão responde 503, e a leitura seguinte sai com a chave anônima. O código de antes abria a Gestão sem
  aviso nenhum. Quando a sessão voltou, cadastrar "Atacadão Norte" deixou o banco só com ele: "Padaria Modelo" e "Distribuidora
  Teste" sumiram. Com esta rodada, o mesmo roteiro mostra o aviso e termina com os três.
- **O banco esconde linha sem erro em três casos, e não em um**: sem sessão; com a sessão de outro estabelecimento (o token é um
  só por navegador, o do último login); e com a **mensalidade bloqueada**, que esconde a `config` inteira mesmo com a sessão
  certa (`config_assinatura_select`, 20260720). Os três contam como "sem certeza".
- **A regra de leitura da `config` não olha a chave** (`config_select_auth`, 20240108, mais o isolamento por estabelecimento e a
  mensalidade). Ou a leitura vê todas as linhas pedidas que existem, ou não vê nenhuma.
- **Impostos**: a chave `impostos` de `config` não é gravada por tela nenhuma. A tela de Impostos (`ImpostosAdmin.jsx`) grava por
  produto, na tabela `itens_fiscal`. A chave só alimenta o número do cartão na Gestão. Nenhuma outra tela lê a chave: Painel,
  Financeiro, Desempenho e o quadro da nota leem `fichas_tecnicas`, e a importação de planilha (`features/importacao` e a função
  `importar-dados`) não toca em `config`.

### Como cada lista é casada
| Lista | Chave em `config` | Forma | O item é achado por |
|---|---|---|---|
| Fichas técnicas | `fichas_tecnicas` | lista de fichas | `id`, criado ao abrir a janela |
| Fornecedores | `fornecedores` | lista de fornecedores | `id`, criado ao abrir a janela ou ao cadastrar pela nota |
| Compras | `compras` | lista, da mais recente para a mais antiga | `id`, criado ao abrir a janela |
| Impostos | `impostos` | lista, sem tela que grave | `id`, se um dia for gravada |
| Impostos por produto | não é `config`, é `itens_fiscal` | uma linha por produto | `item_id` |

As linhas de dentro (ingredientes, itens da compra) não têm `id` e não precisam: vão junto com a ficha ou a compra. Se houver
algum item antigo sem `id`, ele é achado pelo conteúdo. Antes, editar um item sem `id` apagava todos os outros sem `id`.

### Decisões tomadas aqui
- **O que é prova de vazio.** Se veio alguma linha na mesma resposta, a leitura tinha sessão, e a chave que faltou não existe
  mesmo. Se não veio nenhuma, são precisas três coisas: a leitura ter saído com um token, esse token ser do estabelecimento
  aberto, e o banco dizer que a mensalidade não está bloqueada. O token vai preso no pedido, e não é adivinhado depois (ajuste 1).
- **Sessão de outro estabelecimento recusa antes de ler.** Sem isso, a tela de A mostraria e gravaria as fichas de B.
- **Lista cheia com a sessão desconhecida é aceita.** O banco não entrega linha sem sessão, então a própria linha é a prova.
- **Salvar com a carga falha tenta carregar de novo primeiro.** Se der certo, a gravação segue, sobre a lista lida. Se não der,
  nada é gravado e a janela continua aberta, com o que a pessoa digitou.
- **Lista que volta vazia de verdade com itens na tela não grava na primeira vez.** A tela avisa, e a tentativa seguinte lê tudo
  de novo antes. Se todos foram mesmo excluídos em outro aparelho, a segunda tentativa entra.
- **Valor que não é lista não é sobrescrito.** Não foi esta tela que gravou.
- **Dois aparelhos, o mesmo item:**
  - editou aqui e editou lá: não grava, diz que foi mudado e pede para cancelar e abrir de novo. Tocar em Salvar outra vez
    continua recusando. Não há "salvar assim mesmo", porque um toque duplo passaria por cima sem a pessoa ler;
  - editou aqui e excluiu lá: não grava, e o item não volta calado. Quem ainda precisa dele toca em Cadastrar como novo
    (ajuste 1);
  - excluiu aqui e editou lá: não exclui, e pede para conferir como ficou;
  - excluiu nos dois, ou a mesma mudança nos dois: já está feito, sem aviso.
- **Gravação que chegou com a resposta perdida não é "outro aparelho".** A tela lembra o que ela mesma mandou e o banco não
  confirmou. Tentar de novo não duplica e aceita a correção feita nesse meio. O fornecedor cadastrado pela nota é procurado na
  lista relida, pelo CNPJ ou pelo nome (ajuste 1).
- **Editar mantém o item no lugar.** Antes ele ia para o fim da lista. Compras continuam da mais recente para a mais antiga.
- **"Espere um minuto".** Depois de uma renovação que falhou, o supabase-js espera 60 segundos para tentar outra vez
  (`REFRESH_FAILURE_COOLDOWN_MS`). Dizer só "tente de novo" faria a pessoa tocar no botão à toa.
- **A leitura conferida mora em `src/features/admin/dados/leituraConferida.js`**, e não em `src/lib`, por causa do território da
  rodada. Quem corrigir as listas da seção 8 pode usar a mesma função.

### Por que é intuitivo
O aviso fica no lugar de sempre e agora traz o botão que resolve, sem recarregar a página nem perder o que está aberto. Com a
leitura falhando, os cartões da Gestão dizem "Abrir", e não "0 registros", que fazia parecer que tudo tinha sumido. Cada
mensagem começa pelo que importa, "Nada foi salvo" ou "Nada foi excluído", conta o que aconteceu e diz o próximo passo com os
nomes dos botões que estão na tela. Falha de leitura ou de gravação não joga fora o que foi digitado. No conflito em que outro
aparelho mudou o mesmo cadastro, a janela guarda o que foi digitado até a pessoa cancelar, e a mudança é refeita à mão
(resíduo 2).

## 4. Arquivos afetados
- `src/features/admin/dados/leituraConferida.js` (novo): `lerComSessaoConferida`, a prova da leitura vazia, com o token preso no
  pedido.
- `src/features/admin/dados/administrativo.js`: `lerCadastros` e `mudarCadastro`, o único caminho que grava. A função que gravava
  a lista pronta (`salvarCadastroAdministrativo`) saiu, para ninguém voltar a usar.
- `src/features/admin/regras/mudancaNaLista.js` (novo): `mudarItemNaLista` e `mesmoItem`, regras puras.
- `src/features/admin/hooks/useCadastrosAdministrativos.js` (novo): a carga, a falha, a mudança de um item e as mensagens.
- `src/features/admin/desktop/AdminView.jsx` e `.css`, `GradeInicial.jsx`, `DeleteConfirm.jsx`, `FichasTecnicasTab.jsx`,
  `FornecedoresTab.jsx` e `ComprasTab.jsx`: as abas mandam o item antes e depois, e não a lista. O botão Excluir mostra
  "Excluindo..." e espera.
- `src/features/estoque/hooks/usePrecosDaNota.js`: usa `mudarCadastro`. A regra do custo (`aplicarNovosCustos`) não mudou.
- `src/features/fiscal/desktop/ImpostosAdmin.jsx`: a leitura passa por `lerComSessaoConferida`. Foi preciso porque a janela de
  Impostos grava todos os campos do produto: com tudo "Pendente" por engano, configurar um item gravava a janela quase em branco
  por cima do que ele já tinha.
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`: a regra e a fase.
- No ajuste 1: `src/features/admin/regras/fornecedor.js` (novo), `ModalBase.jsx` e `src/test/mockSupabase.js`, o Supabase falso dos
  testes, que não conhecia `setHeader`. Este último fica fora do território da rodada e não vai para o app.
- Testes novos: `mudancaNaLista.test.js`, `administrativo.test.js` e `AdminViewLeituraVazia.test.jsx`. Ampliados:
  `AdminView.test.jsx` e `AdminViewPrecosDaNota.test.jsx`. Ajustado ao contrato novo: `FichasTecnicasTab.test.jsx`.

## 5. Critérios de aceite
Salvo indicação, a prova está em `src/features/admin/desktop/AdminViewLeituraVazia.test.jsx`.

1. Leitura vazia sem erro na abertura, com a sessão que volta depois: salvar uma ficha não apaga as que existiam. Prova: "salvar
   uma ficha depois que a sessão volta não apaga as que já existiam". No código de antes sobrava só a ficha nova.
2. Vazio sem sessão deste estabelecimento é falha: aviso no topo, nada gravado, e o que foi digitado continua na janela. Prova: "é
   falha, com o aviso no topo, e nada é gravado enquanto não der para ler" e "com a sessão de outro estabelecimento neste
   navegador também é falha".
3. Tentar de novo traz as listas sem recarregar a página. Prova: "Tentar de novo traz as listas sem recarregar a página".
4. O vazio só vale com prova: sem sessão, sessão que só voltou depois da leitura, de outro estabelecimento, sem estabelecimento,
   estabelecimento aberto desconhecido e mensalidade bloqueada são falha. Prova: o grupo "lerCadastros, a leitura vazia só vale com
   prova" (`administrativo.test.js`).
5. Linha que chega prova as chaves que faltam, e linha lida com a sessão de outro estabelecimento não vale. Prova: "linha que
   chega prova a leitura: a chave que faltou na mesma resposta não existe mesmo" e "com o token de outro estabelecimento, a leitura
   nem sai" (`administrativo.test.js`).
6. Cada gravação aplica a mudança sobre a lista do banco, nas quatro chaves. Prova: "aplica a mudança sobre a lista do banco agora"
   (`administrativo.test.js`, para as quatro) e "o que o outro incluiu, editou e excluiu fica, e a tela passa a mostrar".
7. Incluir, editar e excluir mexem só no item, sem depender da ordem dos campos, que o banco não guarda. Prova: o grupo
   "mudarItemNaLista, sobre a lista que está no banco agora" (`mudancaNaLista.test.js`).
8. Releitura que falha, que volta vazia sem sessão, que volta vazia com itens na tela, ou que traz um valor que não é lista não
   grava nada. Prova: "releitura ... não grava nada" (`administrativo.test.js`, para as quatro), "a sessão que se perdeu com a
   janela aberta não grava nada, e tentar de novo aproveita o que foi digitado" e "a lista que volta vazia, com itens na tela, não
   grava, avisa e lê tudo antes da próxima tentativa".
9. O mesmo item mudado nos dois aparelhos não é sobrescrito, e a tela diz o que houve. Prova: "a mesma ficha mudada nos dois: não
   passa por cima, diz o que houve e mantém o que foi digitado", "a ficha excluída lá não volta calada ao salvar aqui, e dá para
   cadastrar de novo sem redigitar", "excluir o que mudou lá pede para conferir antes" e o grupo "o mesmo item mudado em outro aparelho" (`mudancaNaLista.test.js`).
10. Excluir o que já foi excluído lá só tira da tela. Prova: "excluir o que já foi excluído lá só tira da tela".
11. Compras: editar e excluir valem só para a compra tocada, e a ordem por data continua. Prova: "nas compras, editar e excluir
    valem só para a compra tocada, da mais recente para a mais antiga".
12. Estabelecimento novo cadastra o primeiro de cada lista, sem aviso nenhum. Prova: "sem nenhum cadastro, abre sem aviso e a
    primeira ficha entra", "sem nenhum cadastro, a primeira compra entra" e "a primeira do estabelecimento novo entra, com a chave
    que ainda não existe" (`administrativo.test.js`, para as quatro).
13. Excluir o último funciona, e dá para cadastrar outro em seguida. Prova: "excluir o último da lista funciona, e dá para
    cadastrar outro em seguida".
14. Todos excluídos de verdade em outro aparelho não travam a tela. Prova: "todos excluídos de verdade em outro aparelho: a segunda
    tentativa entra".
15. Resposta perdida não duplica nem culpa outro aparelho, nas abas e no fornecedor cadastrado pela nota. Prova: "a gravação que
    chegou com a resposta perdida não duplica nem culpa outro aparelho" e "entra sobre a lista do banco, e tentar de novo depois de a
    resposta se perder não o cadastra duas vezes" (`AdminView.test.jsx`).
16. O custo dos pratos usa o mesmo caminho e não grava nas fichas de outro estabelecimento. Prova: "não grava o custo nas fichas de
    lá" (`AdminViewPrecosDaNota.test.jsx`) e `PrecosDaNota.test.jsx`, da rodada 233, sem nenhuma mudança e verde.
17. Impostos: leitura vazia sem certeza não mostra tudo pendente, e vazio de verdade mostra. Prova: "nos impostos, não mostra tudo
    como pendente, para ninguém gravar por cima do que já foi configurado" e "nos impostos, sem nenhum item configurado, mostra tudo
    como pendente".
18. Enquanto exclui, o botão diz isso, não aceita outro toque e a janela não fecha. Prova: "enquanto exclui, o botão diz isso, não
    aceita outro toque e a janela não fecha".
19. Nenhum texto novo tem travessão nem emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js`.

Do ajuste 1:

20. Relógio do aparelho adiantado não impede o primeiro item de nenhuma lista. Prova: "relógio do aparelho %i minutos adiantado: o
    primeiro item da lista entra", com 0, 30, 59, 60 e 180 minutos e o supabase-js de verdade (`leituraConferida.test.js`).
21. A leitura, a pergunta da mensalidade e a gravação saem com o mesmo token, e o que acontece com a sessão depois não muda nada.
    Prova: "a sessão que ... depois de a leitura sair não desfaz a prova" (`administrativo.test.js`).
22. Outra aba que entra em outro estabelecimento, em qualquer ponto do caminho, não faz a lista ir para o banco de lá nem vir de lá.
    Prova: "outra aba entrou em outro estabelecimento ...: a lista não vai para o banco de lá" e "... é falha: a leitura vai como
    visitante e nada é gravado" (`leituraConferida.test.js`).
23. Token vencido para o servidor é falha, e não lista vazia. Prova: "token vencido para o servidor é falha, e não lista vazia"
    (`leituraConferida.test.js`).
24. Pela nota, com a resposta do fornecedor A perdida, o B entra e o A fica. Se A foi editado em outro aparelho nesse meio, B e C
    entram do mesmo jeito, e a edição de A continua. Prova: "com a resposta do primeiro perdida, o seguinte não entra no lugar dele" e
    "se o primeiro ainda foi editado em outro aparelho, os seguintes entram do mesmo jeito" (`AdminView.test.jsx`).
25. Pela nota, fornecedor que já está no banco e a tela não sabia não entra pela segunda vez. Matriz e filial, com o mesmo nome e CNPJ
    diferente, são dois. Prova: "quem já está no banco com ..., e a tela não sabia, não entra pela segunda vez" (`AdminView.test.jsx`)
    e o grupo "mesmoFornecedor" (`fornecedor.test.js`).
26. CNPJ que já está cadastrado com outro nome: a janela da nota digitada diz qual é e o que fazer, e o nome aparece na busca. Prova:
    "não cadastra de novo e diz qual é, e ele aparece na busca" (`AdminViewPrecosDaNota.test.jsx`).
27. Com a leitura falhando, a aba não diz que não há nada cadastrado, e a lista que já estava na tela continua nela. Prova: "na aba
    ..., não diz que não há nada cadastrado" e "em ..., a lista que já estava na tela continua nela quando uma leitura seguinte falha".
28. O que outro aparelho excluiu pode ser cadastrado de novo sem redigitar, nas três abas, e a resposta perdida nessa hora não
    duplica. Prova: a do critério 9 e "em ... também, e a resposta perdida ao cadastrar como novo não duplica".
29. Enquanto salva, a janela não fecha por Cancelar, pelo X nem pelo toque fora. Se falhar, volta a fechar. Prova: "em ..., enquanto
    salva a janela não fecha, e se falhar volta a dar para cancelar".

## 6. Edge cases
- **Renovação da sessão que acontece no meio de uma leitura vazia**: não atrapalha, porque a leitura já saiu com o token dela.
- **Relógio do aparelho adiantado uma hora ou mais**: o supabase-js renova a sessão a cada pedido. Antes do ajuste 1 a prova do vazio
  nunca fechava, e o primeiro item de uma lista não entrava nunca. Agora entra.
- **Relógio do aparelho atrasado, com a sessão já vencida para o servidor**: o servidor recusa o token, e é falha.
- **O servidor de sessão fora do ar**: a abertura espera a renovação desistir, o que levou 26 segundos no navegador. Já era assim.
- **Tentar de novo com uma nota sendo digitada**: a aba não é desmontada, e o que foi digitado fica.
- **Salvar sem ter mudado nada**: fecha a janela sem gravar.
- **Mensalidade bloqueada com a tela já aberta**: a leitura vazia conta como falha. A gravação o banco já recusava.
- **O estabelecimento não carregou na abertura do sistema**: com cadastros, tudo funciona. Sem nenhum cadastro, não há como provar
  o vazio, e o aviso manda sair e entrar de novo, que é o que carrega o estabelecimento.
- **Duas edições de fichas diferentes ao mesmo tempo**: as duas entram.

## 7. Ordem segura de publicação
Só o deploy do app. Não há migration, e o formato gravado é o mesmo. Voltar atrás é voltar o deploy. Um aparelho que continue com a
versão antiga aberta ainda grava a cópia inteira dele por cima, então a proteção entre dois aparelhos vale quando os dois estão na
versão nova.

## 8. Levantamento: outras listas inteiras gravadas por cima em `config` (sem correção)
Todas têm os dois defeitos, leitura vazia aceita como verdade e último aparelho a salvar vence, salvo onde está dito.

| Chave | Onde | O que acontece |
|---|---|---|
| `categorias_extra` | `src/features/cardapio/hooks/useProdutos.js:67` e `dados/categorias.js` | "Nenhuma linha" (`PGRST116`) é lido como estabelecimento sem categoria e libera a edição. Criar, renomear ou excluir uma categoria grava a lista só com ela. |
| `config_impressao` | `src/features/impressao/dados/impressao.js` (`buscarConfigImpressao`), usada por `PontosImpressao`, `LayoutComanda` e `PerfilImpressora` | É um objeto só, com as estações de impressão, o destino de cada categoria e produto, o layout da comanda e a impressora. As telas travam com erro, mas não com o vazio: ele vira a configuração de fábrica, e salvar qualquer parte grava o objeto inteiro. O vazio também apaga a cópia guardada no aparelho para imprimir sem internet. É o caso mais grave da lista. |
| `metodos_custom` | `src/context/ConfigProvider.jsx`, telas Meios de Pagamento e o celular | Lista das formas de pagamento criadas pelo estabelecimento, lida só na abertura do sistema. Vazio na abertura faz a próxima forma criada apagar as outras. |
| `meios_pagamento` e `metodos_tef` | os mesmos | Quais formas estão ligadas e quais passam na maquininha. Vazio na abertura mostra o padrão, e ligar ou desligar uma grava o padrão com essa mudança. |

Sem o defeito: unidades de medida têm tabela própria (`unidades_medida`), uma linha por unidade. As faixas de taxa do delivery já são
relidas antes de gravar (TD032, rodada 202). As outras chaves de `config` são um valor só (fundo, limite de sangria, meta do mês),
e não lista: um aparelho atrasado troca aquele valor, sem apagar outros.

## Resultado do build (2026-12-22)
- Testes vistos falhando antes, pelo motivo certo. O da reprodução: esperava "Pizza Margherita, Lasanha, Misto Quente" no banco e
  achou só "Misto Quente". Os testes de tela foram rodados contra o código de antes: dos 20 de `AdminViewLeituraVazia.test.jsx`, 14
  falham e 6 passam, porque guardam o que não podia mudar (estabelecimento novo, excluir o último, resposta perdida, vazio de verdade
  nos impostos e excluir o que já saiu). Os 2 novos dos arquivos que já existiam também falham lá.
- 28 defeitos plantados de propósito: 25 acusados de primeira. Dois, em Compras, ganharam teste e passaram a ser acusados. O último é
  só uma saída antecipada, que não muda o resultado.
- Conferido no navegador, em 1366 de largura, com o supabase-js de verdade e o Supabase falso do projeto, no código de antes e no
  novo: sessão vencida com a renovação fora do ar, aviso na abertura, gravação depois que a sessão volta e o mesmo fornecedor
  mudado em outro aparelho.
- 88 testes novos. Suíte inteira verde (564 arquivos, 8678 testes), lint limpo e build limpo. Sem migration, nada em produção.

## Ajuste 1 da revisão (2026-12-22)
Os dois pontos obrigatórios foram confirmados com teste antes da correção, e os cinco menores também entraram.

- **Fornecedor pela nota.** O `id` ficava preso à tela, e não ao fornecedor. Com a resposta de A perdida, B entrava no lugar de A. Com A
  editado em outro aparelho nesse meio, nenhum fornecedor novo entrava mais, sem aviso. A correção pedida era prender o `id` ao
  fornecedor. O que foi feito resolve também o fornecedor repetido, com menos peças: não há `id` guardado, e a lista relida do banco é
  que diz se o fornecedor já está lá, pelo mesmo CNPJ ou, faltando CNPJ em um dos dois, pelo mesmo nome. Se está, nada é gravado e a
  tela fica em dia.
- **CNPJ já cadastrado com outro nome.** A nota digitada escolhe o fornecedor pelo nome, então a janela ficaria aberta sem dizer nada.
  Ela diz qual é o nome cadastrado e manda procurar por ele.
- **Relógio adiantado.** A sessão é lida uma vez e o token vai preso no pedido (`setHeader`), na leitura e na pergunta da mensalidade. Não
  há mais comparação de antes e depois. Sem sessão, o cabeçalho vai vazio de propósito: deixar de mandá-lo faria o supabase-js usar a
  sessão que aparecesse entre a pergunta e o envio, que pode ser a de outro estabelecimento.
- **Gravação com o token da releitura.** O revisor viu este ponto pela leitura do código. Ele foi reproduzido com o supabase-js de
  verdade: a outra aba entra em B entre a releitura e a gravação, e a lista de A ia inteira por cima da lista de B. Agora a gravação
  leva o mesmo token da releitura e entra em A.
- **Aba sem leitura.** No lugar de "0 fornecedores" e "Nenhum fornecedor cadastrado", a aba diz "A lista não carregou. Toque em Tentar de
  novo.". Lista que já estava na tela continua nela.
- **Excluído em outro aparelho.** A janela ganhou o botão Cadastrar como novo, em destaque, e o Salvar fica desabilitado, porque só
  recusaria de novo. O item volta com o mesmo `id`, e não com um novo como sugerido: assim, tentar de novo depois de a resposta se perder
  não duplica, e um terceiro aparelho que ainda tenha o cadastro antigo aberto recebe o aviso de que ele mudou.
- **Janela enquanto grava.** Cancelar, X e toque fora ficam desabilitados até a resposta chegar, em salvar e em excluir. A espera tem fim:
  cada tentativa desiste em 20 segundos e o supabase-js repete a leitura até três vezes, então com a rede parada a janela pode ficar
  presa por cerca de um minuto e meio antes de mostrar a mensagem e voltar a fechar.
- **Por que é intuitivo.** Quem teve o cadastro excluído em outro aparelho vê em destaque o botão que resolve, com o nome do que ele
  faz, e não redigita nada. As abas não dizem mais que não há nada cadastrado quando o que houve foi falha de leitura.
- **Conferido no navegador**, em 1366 de largura, com o supabase-js de verdade e o Supabase falso do projeto, no código de antes e no novo:
  sessão que se renova a cada pedido (antes o fornecedor não entrava, agora entra, com a releitura e a gravação no mesmo token), aba com a
  leitura falhando e fornecedor excluído em outro aparelho.
- **Testes.** 38 testes a mais. Rodados contra o código de antes do ajuste, 29 falham, além do arquivo da regra
  nova, que não existia. Os que já passavam guardam o que não podia mudar: relógio certo ou meia hora adiantado, token vencido, lista
  que continua na tela e resposta perdida do mesmo fornecedor. 19 defeitos plantados de propósito: 17 acusados de primeira, e os outros
  dois ganharam teste e passaram a ser acusados. Suíte inteira verde (566 arquivos, 8716 testes), lint limpo e build limpo. Sem
  migration, nada em produção.

## Resíduos (registrados, fora deste item)
1. **Janela curta entre reler e gravar.** Dois aparelhos que salvem no mesmo instante, dentro do tempo de uma ida ao servidor, ainda
   podem perder uma das duas mudanças. **Recomendação:** uma função no banco que receba a chave, o item antes e o item depois, trave a
   linha da `config` (`FOR UPDATE`), aplique a mesma regra e devolva a lista e o conflito. Uma só serve para estas listas e para as da
   seção 8. O app já está pronto para isso, porque só `mudarCadastro` grava. É migration pequena, sem custo, e a probabilidade hoje é
   baixa: vale juntar com a correção da seção 8. Foi avaliado e descartado pedir ao banco "só grave se o valor ainda for este" pela
   API: a lista inteira iria no endereço da chamada, que não comporta.
2. **Dois campos diferentes do mesmo item, em dois aparelhos.** Quem salva por último recebe o aviso e refaz a mudança. Juntar campo a
   campo é possível, mas arriscado para ingrediente de ficha técnica, que não tem `id`.
3. **O cartão Impostos da Gestão mostra sempre "0 registros"**, porque conta a chave `impostos`, que nenhuma tela grava. Já era assim.
   O certo é contar os produtos configurados em `itens_fiscal`, ou tirar o número.
4. **Impostos do mesmo produto em dois aparelhos**: o último a salvar vence, só naquele produto (`ModalFiscal.jsx`).
5. **Popup "Sim, cadastrar" da nota por XML** (`NotaAssistenteXml.jsx`) fecha mesmo quando o cadastro do fornecedor é recusado, sem
   mostrar o motivo. Já era assim. Pelo mesmo motivo, com a leitura falhando ele ainda diz "Fornecedor não cadastrado" para quem existe:
   desde o ajuste 1, tocar em cadastrar não o repete. O arquivo é da área de estoque, fora do território desta rodada.
6. **A cópia da configuração de impressão no aparelho não separa estabelecimentos** (`tenantIdAtual`, em `impressao.js`): o
   estabelecimento é lido de `session.user`, que não o traz (`src/lib/tokenSessao.js`), então a cópia fica sempre sem dono. Dois
   estabelecimentos no mesmo navegador podem usar a cópia um do outro quando a leitura falha. Achado no levantamento da seção 8, só
   pela leitura do código. Pede rodada própria, com revisão de segurança.
7. **Fornecedor sem CNPJ com o nome corrigido depois de a resposta se perder.** Na nota digitada, a primeira gravação chegou sem a pessoa
   saber, ela corrige o nome e cadastra de novo: ficam dois, porque nada diz que são o mesmo. É preciso a resposta se perder e o nome
   mudar na mesma hora, e excluir o repetido resolve.
