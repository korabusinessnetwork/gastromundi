# Rodada 218: o Jarvas cadastra o cardápio a partir de um PDF

## 1. Escopo
Pedido do dono: "a IA do Jarvas faz cadastro de cardápio. Se a pessoa importar um PDF com um cardápio para
dentro dele, ele tem que automaticamente entender o cardápio e já cadastrar os produtos, caso não haja
nenhum igual ou parecido cadastrado; senão ele tem que conversar com a pessoa para ver o que é o certo, e o
método de cadastro da pessoa." E: "esses métodos de cadastro devem ser lembrados por estabelecimento".

Entra nesta rodada uma conversa guiada, pronta para ser montada no painel do Jarvas
(`src/features/jarvas/desktop/ImportarCardapio.jsx`, com a prop `onFechar`):

- **"Mande o PDF do cardápio"**: um botão grande escolhe o PDF (até 10 MB); arquivo que não é PDF ou grande
  demais é recusado ali, com o que fazer, sem ler.
- **Leitura, grátis primeiro**, com barra de progresso: o texto do PDF lido no aparelho; sem texto (foto ou
  escaneado), o OCR no aparelho, sozinho; a leitura confusa ou vazia oferece a leitura grátis do Google e
  pedir ao Jarvas (Claude Haiku 5.5), que só lê depois de a pessoa confirmar num botão que **conta 1
  pergunta do dia** do Jarvas. Com a leitura confusa dá também para seguir com o que foi entendido.
- **O jeito de cadastrar**, perguntado com botões só na primeira importação e guardado por estabelecimento:
  categorias (as seções do PDF ou as que já existem, com a pergunta de em qual entra cada seção nova, e o
  destino lembrado) e tamanhos (um produto por tamanho, ou um produto com a escolha do tamanho). A tela
  inicial mostra o jeito guardado e o botão "Mudar o jeito de cadastrar".
- **Iguais e parecidos, um a um, com botões, sem IA**: o do PDF e o cadastrado lado a lado (nome, preço,
  categoria, e "Desligado" quando ele está fora do caixa), "Atualizar o que já tem" ("Religar e atualizar"
  com o cadastrado desligado), "Manter como está", "Cadastrar como novo" e "Fazer igual para os próximos".
  Um produto é o nome e a categoria: a Calabresa da pizza e a da esfiha são dois produtos (ajuste 1).
- **Os novos entram direto** e o **resumo** diz o que entrou, o que mudou e o que ficou, as categorias
  novas, e traz o **"Desfazer esta importação"** com o prazo ("Pode desfazer até amanhã às 14:10"). A tela
  inicial também oferece desfazer a última importação enquanto ela está no prazo. O Desfazer **desliga** os
  produtos que entraram (saem do caixa e do delivery e ficam no cadastro) e volta os que mudaram; nunca
  apaga (decisão do dono no ajuste 3).
- **Permissão Jarvas** nova em `src/constants/roles.js`, com rótulo ("Jarvas, o assistente") e descrição na
  tela de permissões de Usuários (a matriz por cargo e o acesso por funcionário listam as chaves de
  `PERMISSION_KEYS`); ligada por padrão para admin e gerente, desligada para caixa e garçom. O cadastro pelo
  Jarvas pede também a permissão **Cadastro de produtos** e o plano com o **cardápio**, como a tela de
  Produtos (ajuste 1).
- **No banco** (migration `20270218_jarvas_importacao_de_cardapio.sql`): o jeito de cadastrar de cada
  estabelecimento, o registro de cada importação para o Desfazer, e as funções que gravam conferindo cargo,
  cadastro ativo, permissões Jarvas e Cadastro de produtos, plano com o Jarvas e o cardápio, e mensalidade.
- **Função de borda nova** `jarvas-ler-cardapio`: a leitura pelo Claude, no servidor.

Por que a tela é intuitiva: a próxima ação é sempre um botão grande com o que ele faz escrito nele, e a
linha de ajuda embaixo diz a consequência; cada pergunta aparece sozinha, na fala do Jarvas, no mesmo lugar;
o que custa (a pergunta do dia) é dito antes e só acontece com confirmação, com "Agora não" ao lado; a
comparação mostra os dois produtos lado a lado, com o do PDF em destaque, e diz "Produto 2 de 7" para a
pessoa saber quanto falta; e nada fica sem volta: o resumo traz o Desfazer e o prazo dele, e desfazer pede
confirmação dizendo o que sai do caixa e do delivery e o que volta. Estados sempre visíveis: abrindo, lendo
(barra), gravando (com o aviso de que fechar não cancela), sem acesso (com o motivo e onde liberar), ainda
sendo ligado (banco sem a migration), erro (com "Tentar de novo" só quando tentar de novo adianta), nada a
mudar, resumo e desfeita.

## 2. Fora de escopo
- **O botão que abre o fluxo no painel do Jarvas** (`src/components/shared/JarvasPanel.jsx`, da rodada 216):
  a rodada 217 liga. Como ligar está na seção 8.
- **Esconder o painel do Jarvas de quem não tem a permissão**: o painel continua usando `ehGerencia` para a
  conversa; a permissão nova vale aqui para o cadastro de cardápio (na tela, no banco e na função de borda).
  A rodada 217 pode passar a usar a permissão no painel inteiro.
- **O tipo da categoria nova no Radar de oportunidades** (comida, bebida, café, sobremesa): o resumo diz
  "Para o Radar de oportunidades reconhecer cada uma, escolha o tipo dela em Produtos", como a aba Importar
  e Exportar já dizia. Perguntar o tipo de cada categoria nova na conversa fica como resíduo.
- **A aba Importar e Exportar das Configurações** continua com o comportamento de hoje. O único arquivo dela
  que mudou foi `ocrTesseract.js`: a leitura das linhas do OCR virou a função `pdfParaLinhasOCR`, e a
  `pdfParaProdutosOCR` de sempre passou a usá-la, com o mesmo resultado.
- **Mudar o nome do produto que já existe**: "Atualizar o que já tem" troca preço e categoria; o nome fica o
  do estabelecimento (ver as decisões).
- **Volume como tamanho** (300 ml, 500 ml): fica um produto por volume; tamanho é só letra ou palavra (P, M,
  G, GG, Broto, Pequena, Média, Grande, Família, Gigante).
- Delivery, caixa, relatórios, offline, `src/features/cardapio/**`, `CatalogoProvider.jsx` (só lido pelo
  contexto: `recarregarProdutos` depois de gravar e de desfazer), `jarvas-assistente` e os `_shared`
  (só importados, sem edição).
- Aplicar a migration, publicar a função, notas de atualização, backlog e histórico do loop: integração e
  dono.

## 3. Origem e decisões
- Rodada 218, pedido do dono acima, e as decisões dele (2026-12-19):
  1. **Leitura grátis primeiro, o Claude só se precisar**, no servidor (`ANTHROPIC_API_KEY`), com
     `claude-haiku-5-5`, depois de confirmar num botão que conta uma pergunta do limite diário
     (`jarvas_consumir_pergunta`), e só para a gerência com a permissão Jarvas no plano com o Jarvas.
  2. **Igual ou parecido: um a um, com botões, sem IA.**
  3. **Novos: cadastra direto, com resumo e Desfazer.**
  4. **O jeito de cadastrar: pergunta na primeira vez e lembra, por estabelecimento.**
  5. **Quem usa: admin ou gerente com a permissão Jarvas, no plano com o Jarvas**, conferido também no
     servidor. No ajuste 1 entraram também a permissão Cadastro de produtos e o módulo cardápio, os mesmos
     da tela de Produtos (ver a seção do ajuste).
- O que já existia e foi reaproveitado: a leitura de PDF de texto (`pdfExtrator.js` e as regras de
  `pdfCardapio.js`), o OCR no aparelho (`ocrTesseract.js`), a leitura grátis do Google (`iaCardapio.js` e a
  função `ler-cardapio-ia`, sem mudança), o normalizador da resposta da IA (`normalizarItensIA`) e os
  limites do importador (5000 linhas, nome até 80, categoria até 40, preço até um milhão).
- **Decisões tomadas aqui:**
  - **A comparação** (`semelhanca.js`): o nome vira palavras sem acento, minúsculas, pontuação como espaço,
    número separado da unidade e a unidade logo depois de número fora ("350ml" e "350 ml" viram "350"; o
    "G" de "Pizza G" fica, porque não vem depois de número), palavras de ligação fora (de, da, com) e plural
    para o singular ("porções" vira "porcao", "pastéis" vira "pastel"). **Igual** é a mesma chave (as
    palavras grudadas: "X-Bacon", "X Bacon" e "XBacon"). **Parecido** é a média de duas contas sobre as
    palavras que casam: quanto do nome menor está no maior (cobre "Coca 350" dentro de "Coca-Cola lata
    350ml") e quanto os dois têm em comum no total (impede que um nome curto pareça com tudo). Duas palavras
    casam quando são iguais ou, com 5 letras ou mais, quando os pares de letras quase coincidem (Dice >=
    0,75: "calabresa" e "calabreza"). Travas: só uma letra em comum não conta ("X-Bacon" e "X-Salada"), e
    números diferentes são produtos diferentes ("Coca 350" e "Coca 600").
  - **O limiar de parecido é 0,65.** Medido nos pares: "X-Bacon" e "X Bacon Artesanal" dão 0,83; "Coca 350" e
    "Coca-Cola lata 350ml" dão 0,75 (o menor par que precisa ser parecido); "Hambúrguer Artesanal Bacon" e
    "Hambúrguer Artesanal Salada" dão 0,58 (o maior par que não pode juntar); "Pizza Calabresa" e "Pizza
    Mussarela" dão 0,42. O limiar fica entre 0,58 e 0,75, mais perto do lado diferente, porque perguntar à
    toa custa um toque e não perguntar cria um produto duplicado.
  - **Idêntico não pergunta**: mesmo nome (chave), mesmo preço e mesma categoria, com o cadastrado ligado,
    entram no resumo como "já estavam cadastrados iguais". Igual de nome na mesma categoria com preço
    diferente, ou com o cadastrado desligado, pergunta "igual", e não oferece "Cadastrar como novo" (nasceria
    um segundo produto igual); com "Fazer igual para os próximos" em "Cadastrar como novo", esse fica como
    está. O mesmo nome só em outra categoria pergunta "outra-categoria", com "Cadastrar como novo" primeiro e
    em destaque (ajuste 1). Quando o cadastrado também veio no PDF, na categoria dele (idêntico ou "igual"),
    o de outra categoria não oferece "Atualizar o que já tem", só "Cadastrar como novo" e "Manter como está"
    (ajuste 2); o parecido também não (ajuste 3: a "Esfiha de Calabresa" contra a pizza Calabresa, o
    "X-Bacon Duplo" contra o X-Bacon). Com o mesmo nome duas vezes na mesma categoria do cadastro (o
    duplicado antigo, desligado), a comparação usa o ligado com o mesmo preço, depois o ligado, e só então o
    desligado (ajuste 2); o parecido também fica com o ligado no empate, e o "par no PDF" se confere pelo
    nome e pela categoria do cadastrado, não pelo id, para o duplicado não abrir a brecha (ajuste 4). O
    produto que um Desfazer desligou e volta no PDF, no mesmo nome e categoria, é religado e atualizado
    direto, sem pergunta, e não entra nas outras comparações (ajuste 3); o que uma importação posterior, que
    ficou, religou e alguém desligou à mão depois é da pessoa e volta a ser perguntado (ajuste 4).
  - **"Atualizar o que já tem" troca o preço e a categoria; o nome continua o do estabelecimento.** O nome
    curto do botão do PDV, os relatórios e as fichas técnicas usam o nome cadastrado; a pessoa que quer o
    nome do PDF escolhe "Cadastrar como novo". Atualizar o que não muda nada (mesmo preço e categoria) não
    grava, e conta como igual. O mesmo cadastrado atualizado por dois itens do PDF entra uma vez, com a
    última resposta, menos quando o cadastrado tem o seu par no PDF: a linha de outra categoria (ajuste 2) ou
    a parecida (ajuste 3) nunca o sobrescreve, e vira produto novo.
  - **Repetido no PDF** (mesmo nome na mesma categoria duas vezes) entra uma vez, a primeira, e o resumo
    conta. O mesmo nome em seções diferentes são produtos diferentes (ajuste 1).
  - **Tamanhos**: "P 40,00 M 50,00 G 60,00" numa linha vira um item por tamanho ("Pizza Calabresa P"...), e
    "Pizza Calabresa G" no fim do nome é reconhecido como tamanho. Conferido como o sistema cadastra opções
    hoje: o grupo de escolha (20261128) tem como opção sempre um produto do cardápio, o cadastro de produtos
    pede preço maior que zero, e o delivery não publica preço zero (20260918). Então **"Um produto com a
    escolha do tamanho"** cadastra cada tamanho como produto e cria o produto principal ("Pizza Calabresa")
    com o **menor preço** e o grupo **"Tamanho"** (escolher um, mínimo 1 e máximo 1, regra "Somar tudo"), com
    cada tamanho como opção e o **acréscimo** dele sobre o menor (P +0, M +10, G +20): o caixa cobra o preço
    do tamanho escolhido. O grupo só nasce quando o produto principal é novo; se já existe um "Pizza
    Calabresa", o Jarvas não mexe nas opções dele.
  - **Categorias**: com "as seções do PDF", a seção vira a categoria, escrita como a que já existe quando é a
    mesma pela chave ("LANCHES" do PDF entra em "Lanches"). Com "as que já tenho", a seção vai para a
    categoria lembrada para ela, ou para a de mesma chave, e a que não tem nenhuma das duas é perguntada,
    com no máximo seis botões de categorias (as mais parecidas primeiro) e "Criar a categoria X"; a resposta
    fica lembrada. Item antes de qualquer seção vai para "Sem Categoria", o balde que o cardápio já usa.
    Sem nenhuma categoria cadastrada, não há o que perguntar: usa as seções.
  - **A nota da leitura** (`avaliarLeitura`): "vazia" sem item; "confusa" quando menos de 60% das linhas que
    têm preço viraram item (cardápio em colunas, por exemplo) ou quando mais de 20% dos nomes não parecem
    nome (menos de 2 letras, ou menos da metade de letras: o OCR que errou); "boa" no resto.
  - **A fila da leitura**: texto do PDF; se vazio, o OCR no aparelho, sozinho (nada sai do aparelho, sem
    custo); se o resultado ficar confuso ou vazio, a pessoa escolhe entre a leitura grátis do Google (o botão
    diz que as páginas vão para o Google) e pedir ao Jarvas (o botão diz que usa 1 pergunta, e uma
    confirmação vem antes). O Google não roda sozinho porque as páginas saem do aparelho para um serviço de
    fora, e a aba Importar e Exportar já pedia o "ok" para isso.
  - **A leitura pelo Jarvas** manda o PDF inteiro (base64, até 6 MB) como bloco `document`, com saída
    estruturada (`output_config.format`, esquema `{ itens: [{ name, price, category }] }`) e esforço baixo
    (é extração). Sem temperatura nem orçamento de pensamento (o Haiku 5.5 recusa os dois). A função usa
    `fetch` direto e o cabeçalho `anthropic-version: 2023-06-01`, como o `jarvas-assistente`. A ordem dentro
    da função: sessão; cadastro ativo de admin ou gerente; `jarvas_acesso_cardapio` (permissão, plano,
    mensalidade); o PDF; a chave; só então a pergunta do dia; e só então a chamada paga. A pergunta volta
    (`jarvas_devolver_pergunta`, com a chave de servidor) só quando a chamada não foi cobrada: a API
    respondeu com erro, a rede caiu, ou algo quebrou antes da resposta. A resposta OK da API já foi cobrada,
    mesmo cortada no tamanho, recusada ou vazia: a pergunta fica gasta, como no `jarvas-assistente`, e a
    tela não oferece pedir de novo com o mesmo arquivo (ajuste 3). Sem a migration no banco, a função
    recusa (falha fechada): não gasta pergunta paga sem saber se a pessoa pode.
  - **O prazo do Desfazer é de 24 horas** (`PRAZO_PARA_DESFAZER_HORAS`, o mesmo número no banco e na tela).
    Cobre quem importa num dia e confere na abertura do seguinte; depois disso os produtos já estão em
    operação (estoque, fichas, combos, fotos), e desfazer às cegas tiraria do caixa e do delivery o que já
    está vendendo. Passado o prazo, o ajuste é na tela de Produtos. Desfaz uma vez só.
  - **O Desfazer nunca apaga produto: todos os criados ficam desligados** (decisão do dono, 2026-12-19,
    ajuste 3). Desligado (`products.active = false`), o produto sai do caixa (`produtoVendavel`) e do
    delivery (`cardapio_publico` e `criar_pedido_delivery` conferem `p.active`, lido sem mexer no delivery)
    e fica no cadastro, com o saldo, a trilha do estoque e o histórico; apagar de vez continua sendo na tela
    de Produtos. Até o ajuste 2 o Desfazer apagava o criado que ninguém tinha usado, conferindo o uso produto
    por produto; isso recusava para sempre a venda feita sem internet antes do Desfazer que chegava depois
    (23503), deixava sem vínculo a venda que terminava durante o Desfazer e ficava lento com trilha de
    estoque grande. Os tamanhos criados também ficam desligados, e o grupo "Tamanho" (que não tem ligado e
    desligado próprio) fica guardado com o produto principal desligado, inteiro: ninguém o vê enquanto o
    principal está fora, e ele volta junto quando o principal volta.
  - **O atualizado volta ao preço e à categoria de antes só se ninguém mudou depois** (o preço e a categoria
    de agora ainda são os que a importação gravou). Se alguém mudou, fica como está, e a frase diz. O que
    estava desligado e a importação ligou (religado, ou de volta depois de um Desfazer anterior) volta
    desligado: a resposta do banco o conta à parte, em `desligados_de_novo` (dentro dos `restaurados`), e a
    confirmação e o resultado dizem "os N que voltaram ao cardápio saem de novo do caixa e do delivery"
    (ajuste 4).
  - **Uma importação ou um desfazer por vez no estabelecimento**: trava da transação
    (`pg_advisory_xact_lock` com a chave do estabelecimento), o molde das travas de 20270207 e 20270214. A
    loja B não espera a loja A.
  - **As travas nos produtos são `FOR NO KEY UPDATE`** (ajuste 4): a importação trava cada atualizado e o
    Desfazer trava os criados e os atualizados com a mesma trava que o `UPDATE` de preço, categoria e ligado
    pega. Ela espera a edição da tela de Produtos (que também é `UPDATE`) e não briga com o `FOR KEY SHARE`
    que a chave estrangeira de `venda_itens.product_id` pega a cada item gravado: a venda com produtos da
    importação não espera a importação nem o Desfazer, e não cai em deadlock.
  - **Tudo numa transação**: qualquer linha errada (nome vazio ou com mais de 80 letras, preço que não é
    número, zero ou acima de um milhão, categoria vazia ou com mais de 40 letras, produto para atualizar de
    outro estabelecimento ou repetido, grupo que aponta para fora da lista ou para produto de outro
    estabelecimento) recusa a importação inteira, e nada entra.
  - **As tabelas novas** nascem com RLS, a RESTRICTIVE de isolamento por `tenant_atual_id()`, leitura só de
    gerente e admin, e nenhuma escrita direta: `REVOKE ALL` de todos e só `SELECT` para `authenticated`. As
    funções são `SECURITY DEFINER` com `search_path` fixo, e a de conferência de quem cadastra só as outras
    funções chamam. A permissão Jarvas no banco é lida como o app lê (`mesclarPermissoes`): a da pessoa,
    senão a do cargo no estabelecimento, senão o padrão do cargo (ligada para admin e gerente). Plano por
    `tenant_tem_modulo(..., 'jarvas') IS NOT TRUE`, mensalidade por `assinatura_ativa(...) IS NOT TRUE`.
  - **O cadastro é lido de novo a cada PDF** (a comparação precisa do que existe agora), inteiro e em páginas
    de 1000 (ajuste 1). Se essa leitura falha, em qualquer página, a conversa para com "Não consegui ler os
    produtos que você já tem", em vez de seguir sem comparar (o que cadastraria tudo como novo).
  - **Guardar o jeito de cadastrar que falha não trava a importação**: a conversa segue e avisa "Na próxima
    importação eu pergunto de novo".

## 4. Arquivos
- Motor (regras puras com teste): `src/features/importacao/regras/semelhanca.js`,
  `leituraDoCardapio.js`, `planoDoCardapio.js`; `ocrTesseract.js` (a função `pdfParaLinhasOCR`).
- Dados: `src/features/importacao/dados/cardapioPeloJarvas.js` (funções do banco e a leitura do cadastro
  em páginas); `src/features/jarvas/dados/leituraPeloJarvas.js` (a função de borda).
- Jarvas: `src/features/jarvas/regras/acessoAoCardapio.js`, `conversaDoCardapio.js`, `chaveDaImportacao.js`;
  `src/features/jarvas/hooks/useImportarCardapio.js`; `src/features/jarvas/desktop/ImportarCardapio.jsx`,
  `ImportarCardapioComparacao.jsx`, `ImportarCardapioLado.jsx`, `ImportarCardapioResumo.jsx`,
  `ImportarCardapioProgresso.jsx`, `ImportarCardapioFala.jsx`, `ImportarCardapioOpcao.jsx`, cada um com o
  seu `.css`.
- Permissão: `src/constants/roles.js` (a tela de Usuários lê as chaves de lá, sem edição).
- Função de borda: `supabase/functions/jarvas-ler-cardapio/index.ts` e `regras.ts`.
- Banco: `supabase/migrations/20270218_jarvas_importacao_de_cardapio.sql`; `supabase/schema.sql` (as duas
  tabelas e a linha da RLS); `scripts/cenarios-banco/109-jarvas-importacao-de-cardapio.sql` e a
  reaplicação em `scripts/cenarios-banco/rodar.sh`.
- Docs: `docs/03_REGRAS_DE_NEGOCIO/JARVAS.md` (seção nova "Cadastro de cardápio pelo PDF").
- Testes novos: `semelhanca.test.js`, `leituraDoCardapio.test.js`, `planoDoCardapio.test.js`,
  `cardapioPeloJarvas.test.js`, `leituraPeloJarvas.test.js` (dados), `acessoAoCardapio.test.js`,
  `conversaDoCardapio.test.js`, `leituraPeloJarvas.test.js` (regras da função de borda),
  `ImportarCardapio.test.jsx`, `src/lib/jarvasImportacaoDeCardapioSqlGuard.test.js` e os casos novos em
  `src/constants/roles.test.js`.

## 5. Critérios de aceite
1. Sem nada igual nem parecido, os produtos do PDF entram direto, com a categoria da seção, e o resumo diz
   quantos entraram, mostra os nomes e preços e as categorias novas. Prova: "manda o PDF, cadastra os novos
   direto, mostra o resumo e desfaz" (componente); bloco 1 do cenário 109.
2. A comparação acha os pares do dono e não junta os diferentes, com o limiar justificado. Prova:
   `semelhanca.test.js` ("'X-Bacon' e 'X Bacon Artesanal' são parecidos", "'Coca 350' e 'Coca-Cola lata
   350ml' são parecidos", "o que não pode juntar", "o limiar").
3. Iguais e parecidos são resolvidos um a um, com o do PDF e o cadastrado lado a lado e os três botões; o
   igual de nome não oferece cadastrar como novo; cada resposta vale para um. Prova: "mostra o do PDF e o
   cadastrado lado a lado, e cada resposta vale para um" (componente); "conversa um a um" e
   "compararComCadastro" (plano).
4. "Fazer igual para os próximos" responde todos os que faltam, menos "Atualizar o que já tem" no mesmo
   nome em outra categoria (ajuste 2, critério 27), qualquer resposta que não seja "Cadastrar como novo"
   na pergunta cujo cadastrado tem o par no PDF (ajuste 3, critérios 33 e 34) e "Atualizar o que já tem"
   num ligado sobre um cadastrado desligado (ajuste 5, critério 45), que ficam para ser perguntadas uma a
   uma. Prova: "fazer igual para os próximos responde todos de uma vez" (componente) e
   "fazer igual para os próximos responde todas as que faltam" (plano).
5. Tudo igual ao cadastrado não grava nada e diz por quê. Prova: "tudo já cadastrado igual" (componente);
   `fraseDoResumo` (conversa).
6. A leitura grátis vem primeiro: PDF de texto não chama OCR nem IA; o escaneado vai para o OCR sozinho; a
   leitura grátis do Google é oferecida antes de gastar pergunta. Prova: "manda o PDF..." (sem OCR nem
   Jarvas), "PDF escaneado: lê sozinho no aparelho, sem perguntar", "a leitura grátis do Google é a
   próxima..." (componente).
7. O Jarvas só lê depois de a pessoa confirmar que conta uma pergunta; "Agora não" não gasta; a falha mostra
   o motivo e deixa tentar de novo quando a pergunta não foi gasta (a que foi gasta não convida a repetir o
   mesmo arquivo, critério 35). Prova: "leitura confusa: oferece o Google e o Jarvas, e o Jarvas só lê
   depois de confirmar a pergunta", "agora não volta às opções sem gastar a pergunta", "a leitura pelo
   Jarvas que falha mostra o motivo..." (componente). Mutação conferida: pular a confirmação reprova 3
   testes.
8. A função de borda usa o Claude Haiku 5.5 com o PDF como documento e saída estruturada, confere quem
   chama, o acesso no banco e o PDF antes de contar a pergunta, conta antes de chamar a IA, devolve a
   pergunta só quando a chamada não foi cobrada (critério 35), falha fechado sem a migration, e não põe a
   chave em log. Prova: `src/features/jarvas/regras/leituraPeloJarvas.test.js` (regras, a ordem lida no
   `index.ts` e o handler real rodando com o fetch e o supabase dublados). Nenhuma chamada de verdade sai
   dos testes.
9. O jeito de cadastrar é perguntado com botões na primeira vez (categorias, tamanhos, a seção sem destino),
   guardado por estabelecimento e usado nas próximas; dá para mudar. Prova: os três testes de "o jeito de
   cadastrar, perguntado na primeira vez" (componente); bloco 10 do cenário 109 (guardar, trocar, recusar o
   desconhecido, a loja B não vê o da loja A).
10. Tamanhos: a linha com o preço de cada tamanho vira um item por tamanho; "um produto por tamanho" cria
    cada um; "um produto com a escolha do tamanho" cria também o principal com o menor preço e o grupo
    Tamanho com os acréscimos. Prova: `leituraDoCardapio.test.js` ("separarTamanhosNaLinha",
    "separarTamanho"); `planoDoCardapio.test.js` ("aplicarMetodo", "montarGravacao"); bloco 9 do cenário 109
    (o grupo gravado como o cadastro de grupos grava, e desfeito junto).
11. Desfazer, dentro de 24 horas e uma vez só: desliga todos os criados (nunca apaga, ajuste 3), volta os
    atualizados que ninguém mudou e deixa os mudados. Prova: blocos 2, 3, 4 e 19 do cenário 109; "manda o
    PDF... e desfaz" e "a última importação, ainda no prazo, pode ser desfeita ao abrir" (componente);
    `fraseDoDesfazer` e `fraseDaConfirmacaoDoDesfazer` (conversa).
12. Só admin ou gerente ativo, com a permissão Jarvas (pessoa, senão cargo, senão padrão), no plano com o
    Jarvas e com a mensalidade em dia, importa, desfaz ou guarda o jeito. Prova: blocos 5, 5b e 6 do cenário
    109; "quem usa" (componente); `acessoAoCardapio.test.js`.
13. Um estabelecimento não vê, não desfaz nem atualiza o do outro, e ninguém escreve nas tabelas sem as
    funções. Prova: bloco 7 do cenário 109 (e o "ninguém muda direto na tabela" do bloco 10).
14. A lista vem conferida no banco e uma linha errada recusa tudo. Prova: bloco 8 do cenário 109.
15. A permissão Jarvas existe, com rótulo e descrição, ligada para admin e gerente e desligada para caixa e
    garçom, e a matriz salva antes dela segue o padrão do cargo. Prova: "permissão Jarvas (rodada 218)" em
    `roles.test.js`; `UsuariosTab.test.jsx` continua passando.
16. A migration: tabelas fechadas, funções `SECURITY DEFINER` com `search_path` fixo, guardas `IS NOT TRUE`,
    os limites do app, a trava por estabelecimento, as referências de uso do desfazer, frases sem travessão,
    e termina avisando o vigia; aplica duas vezes. Prova: `jarvasImportacaoDeCardapioSqlGuard.test.js`;
    "ok: a migration 20270218_jarvas_importacao_de_cardapio aplica de novo sem erro" no `rodar.sh`.
17. Estados visíveis e textos sem travessão e sem emoji: carregando, sem acesso, ainda sendo ligado, lendo
    (barra), leitura confusa, erro com "Tentar de novo", nada a fazer, resumo, desfeita; arquivo errado
    recusado. Prova: os testes de componente ("mostra a barra de progresso enquanto lê", "com o banco ainda
    sem a migration...", "recusa o arquivo que não é PDF...", "a gravação que falha pela conexão mostra o
    motivo e deixa tentar de novo"); "nenhuma frase tem travessão" (conversa e acesso); `travessaoGuard.test.js`,
    `emojiGuard.test.js`, `botaoSoIconeGuard.test.js` e `inlineStyleGuard.test.js` na suíte.
18. A aba Importar e Exportar não muda. Prova: "não muda o que a aba Importar e Exportar lê"
    (`leituraDoCardapio.test.js`); `pdfCardapio.test.js` e os testes da aba continuam passando.

## 6. Edge cases
- **Cardápio em colunas** (o preço longe do nome): a leitura fica confusa e a conversa oferece o Google e o
  Jarvas; dá para seguir com o que foi entendido.
- **PDF escaneado de foto torta**: o OCR erra nomes; mais de 20% de nomes estranhos deixa a leitura confusa.
- **PDF maior que 6 MB** para o Jarvas: recusado no aparelho, sem gastar pergunta ("Envie só as páginas do
  cardápio"); a leitura grátis aceita até 10 MB.
- **O mesmo nome em duas seções do PDF** (Calabresa em Pizzas e em Esfihas): dois produtos, um em cada
  categoria. O mesmo nome duas vezes na mesma seção entra uma vez (a primeira); o resumo conta.
- **Calabresa da esfiha com a Calabresa da pizza já cadastrada**: pergunta, com "Cadastrar como novo" em
  destaque; "Atualizar o que já tem" mudaria a pizza para o preço e a categoria da esfiha. Se a pizza
  também veio no PDF, "Atualizar" nem aparece, e a frase diz que o que já tem também veio no PDF.
- **"Esfiha de Calabresa" (parecida com a pizza) ou "X-Bacon Duplo" (parecido com o X-Bacon), com a pizza
  ou o X-Bacon também no PDF**: a mesma regra (ajuste 3): só "Cadastrar como novo" em destaque e "Manter
  como está", e a frase diz que o que a pessoa já tem também veio no PDF.
- **"Fazer igual" em "Atualizar" com pizzas e esfihas de mesmo nome**: as pizzas são atualizadas juntas; as
  esfihas são perguntadas uma a uma, com a nota "Os de mesmo nome em outra categoria eu pergunto um a um,
  porque podem ser outro produto." Com esfihas parecidas, a nota é "Os parecidos com um produto que também
  veio no PDF eu pergunto um a um, porque podem ser outro produto."
- **"Fazer igual" em "Manter como está" na primeira pizza**: as pizzas ficam como estão; as esfihas de mesmo
  nome ou parecidas, cujo par está no PDF, são perguntadas uma a uma (ajuste 3; antes ficavam de fora e a
  tela dizia que tudo tinha ficado como estava).
- **Produto do PDF igual a um desligado**: pergunta, com "Desligado" no lado do cadastrado e "Religar e
  atualizar"; "Manter como está" deixa desligado. "Fazer igual" em "Atualizar o que já tem" num ligado não
  religa o desligado: ele fica para uma a uma, com a nota "Os desligados eu pergunto um a um, porque você
  pode ter desligado de propósito." (ajuste 5). Se a pergunta da vez já é de um desligado ("Religar e
  atualizar"), o "Fazer igual" vale para os outros desligados. Os religados aparecem no resumo em "Voltaram
  ao caixa e ao delivery".
- **Mais de 1000 produtos no cadastro** (varejo, ou muitos desligados): a comparação lê todos, em páginas.
- **A conexão cai depois de gravar**: o "Tentar de novo" manda a mesma chave e recebe a mesma importação.
  Se, antes disso, a importação foi desfeita em outro aparelho, o banco recusa: "Esta importação já foi
  desfeita. Mande o PDF de novo.", e a tela não oferece "Tentar de novo", só "Voltar ao começo".
- **Alguém apaga, na tela de Produtos, um produto que a pessoa mandou atualizar, enquanto ela conversa com o
  Jarvas**: o banco recusa a importação inteira com "Um dos produtos que eu ia atualizar foi apagado
  enquanto conversávamos. Mande o PDF de novo.", e a tela mostra só "Voltar ao começo" (ajuste 5). Toda
  recusa de vez da gravação (a lista recusada, o acesso que caiu no meio) também vem sem "Tentar de novo".
- **Produto importado com entrada ou contagem de estoque pela tela de Estoque**: o Desfazer não o apaga
  (não apaga nenhum); fica cadastrado, desligado, com o saldo e a trilha.
- **O mesmo nome duas vezes na mesma categoria do cadastro, um ligado e um desligado antigo**: a comparação
  usa o ligado; o desligado não é oferecido para religar. Vale também para o parecido: com o X-Bacon
  desligado a R$ 20 (id 1) e o ligado a R$ 25 (id 3), o "X-Bacon Duplo" do PDF é comparado com o ligado, e,
  com o X-Bacon também no PDF, "Atualizar" nem aparece (ajuste 4; antes, um toque religava o duplicado
  antigo a R$ 35 e o Duplo não era cadastrado). Com os dois duplicados ligados, a pergunta pode apontar
  para um e o PDF trazer o outro: o par se confere pelo nome e pela categoria, e a regra vale igual.
- **Dois itens do PDF parecidos com o mesmo cadastrado**: são duas perguntas; se as duas atualizarem, vale a
  última.
- **"Coca" sozinha e "Coca-Cola lata 350ml"**: parecido (a pergunta custa um toque).
- **Duas pessoas importando ao mesmo tempo no mesmo estabelecimento**: uma espera a outra (a trava); a
  segunda compara com o cadastro lido quando ela mandou o PDF, então pode criar um produto que a primeira
  acabou de criar. O Desfazer de cada uma resolve.
- **Produto vendido entre a importação e o Desfazer**: fica, desligado; a venda continua apontando para ele.
  Vale também para o tamanho vendido como escolha (o "G" da Pizza X): fica, desligado, e o grupo Tamanho do
  principal continua inteiro.
- **Venda feita sem internet antes do Desfazer, que chega depois dele**: é gravada normalmente, com o
  pagamento, apontando para o produto desligado (ajuste 3; antes, o produto apagado fazia a venda inteira
  ser recusada para sempre).
- **Venda que termina enquanto o Desfazer roda**: o Desfazer não apaga, então a venda nunca perde o
  vínculo. O Desfazer trava os criados e os atualizados logo no começo, em ordem de id: uma edição de preço
  na tela de Produtos ao mesmo tempo espera, e a conferência "ninguém mudou depois" não corre com ela.
- **Venda com dois ou mais produtos da importação ao mesmo tempo que a importação ou o Desfazer**, com os
  itens em qualquer ordem: é gravada, sem esperar e sem deadlock (ajuste 4; com `FOR UPDATE`, a venda com os
  itens em ordem de id decrescente caía em "deadlock detected" e era abortada).
- **Reimportar o mesmo PDF depois do Desfazer**: os produtos que o Desfazer desligou e voltam no PDF, no
  mesmo nome e categoria, são religados e atualizados direto, sem uma pergunta por produto; o resumo diz
  "Trouxe de volta N produtos que o Desfazer tinha desligado", e o novo Desfazer desliga de novo. Com o jeito
  de cadastrar mudado (o produto em outra categoria), ele nasce novo, e o desligado antigo fica como está.
  O Desfazer dessa reimportação diz à parte o que acontece com eles: "Ao desfazer, os 3 produtos que
  voltaram ao cardápio saem de novo do caixa e do delivery." (ajuste 4).
- **O produto que uma reimportação trouxe de volta e o dono depois desligou à mão**: é do dono. A importação
  A cria a Sopa e é desfeita; B religa a Sopa e fica (o prazo vence); o dono desliga a Sopa na tela de
  Produtos; na importação C com o mesmo PDF, a Sopa é perguntada ("igual", com "Desligado" e "Religar e
  atualizar"), e não volta calada com a frase de que o Desfazer a tinha desligado (ajuste 4). Vale também
  quando B foi desfeita e o Desfazer deixou a Sopa ligada porque o dono a mudou depois (ajuste 5: o registro
  do Desfazer guarda os atualizados que ficaram como estavam).
- **Preço editado na tela de Produtos depois da importação**: o Desfazer não volta esse produto e diz que
  ele foi mudado depois.
- **Produto criado e apagado à mão antes do Desfazer**: contado como "já tinha sido apagado".
- **Categoria nova sem o tipo do Radar**: o resumo diz onde escolher.
- **A pessoa fecha o painel no meio da conversa**: nada é gravado (ajuste 3: antes, a leitura no aparelho ou
  pelo Jarvas que terminava depois de fechar ainda gravava a importação); o que já foi guardado é só o
  jeito de cadastrar (se ela respondeu as perguntas). O OCR para antes da próxima página. Fechar enquanto
  grava não cancela: a gravação já saiu, a tela diz isso, e o Desfazer fica na tela inicial.
- **A pessoa fecha o painel depois de gravar**: ao abrir de novo, a tela inicial oferece desfazer a última
  importação, enquanto ela está no prazo.
- **Limite de perguntas do dia esgotado**: a leitura pelo Jarvas mostra a frase do limite e a pessoa segue
  com o que foi entendido, ou tenta a leitura do Google.
- **A leitura do Jarvas cortada por ser grande demais, recusada pela IA, vazia, ou com itens que o sistema
  não aproveita**: a pergunta já foi usada (a IA respondeu e cobrou), a tela diz isso (o último caso, desde
  o ajuste 5), e "Pedir ao Jarvas para ler" some para aquele arquivo. Com o
  grande demais, "Escolher outro PDF" diz "Mande só algumas páginas do cardápio por vez."
- **O prazo do Desfazer vence com a tela aberta**: o botão some sozinho, na tela inicial e no resumo; quem
  já estava na confirmação recebe a recusa do banco sem "Tentar de novo".
- **Gerente rebaixado ou desligado com o token ainda valendo**: o banco e a função recusam.
- **O PDF com "R$ 15" (inteiro com R$) e "15,00"**: os dois são preço, como no importador.

## 7. Ordem segura de publicação
1. **Deploy do app.** O componente ainda não está montado no painel (a rodada 217 liga), então o deploy
   sozinho não muda nada para quem usa. A permissão Jarvas aparece na tela de Usuários, ligada para admin e
   gerente (a matriz salva antes dela segue o padrão do cargo).
2. **Publicar a função** `supabase functions deploy jarvas-ler-cardapio --no-verify-jwt` (a mesma
   `ANTHROPIC_API_KEY` do `jarvas-assistente`). Sem a migration, ela recusa toda leitura com "ainda está
   sendo ligado" (falha fechada) e não gasta pergunta.
3. **A migration** `20270218_jarvas_importacao_de_cardapio.sql` no SQL Editor. Sem ela, a tela mostra "O
   cadastro de cardápio pelo Jarvas ainda está sendo ligado. Tente de novo mais tarde." e não oferece o
   envio do PDF. Ela tira a assinatura de quatro parâmetros de `jarvas_importar_cardapio` (da primeira
   versão, nunca aplicada em produção) antes de criar a de cinco, com a chave.
4. **Conferência em produção, só lendo**: as duas tabelas com RLS e as duas regras; `has_function_privilege`
   das cinco funções (nenhuma para `anon`, a de quem cadastra nenhuma para `authenticated`), com
   `jarvas_importar_cardapio(text, jsonb, jsonb, jsonb, uuid)` e sem a de quatro parâmetros; o índice único
   `jarvas_importacoes_cardapio_chave_idx`; e o vigia sem diferença.
5. **A rodada 217 liga o botão no painel** (seção 8).

## 8. Como ligar no painel do Jarvas (rodada 217)
```jsx
import ImportarCardapio from "@/features/jarvas/desktop/ImportarCardapio";
import { acessoAoCadastroDeCardapio } from "@/features/jarvas/regras/acessoAoCardapio";

// pede a permissão Jarvas e a Cadastro de produtos, e o plano com o Jarvas e o cardápio
const podeCadastrarCardapio = acessoAoCadastroDeCardapio(currentUser, moduloHabilitado).pode;
const [cadastrandoCardapio, setCadastrandoCardapio] = useState(false);

// no menu do painel, só para quem pode:
{podeCadastrarCardapio && <button onClick={() => setCadastrandoCardapio(true)}>Cadastrar o cardápio pelo PDF</button>}

// no lugar do conteúdo do painel:
{cadastrandoCardapio && <ImportarCardapio onFechar={() => setCadastrandoCardapio(false)} />}
```
O componente ocupa a altura que recebe (`height: 100%`, com rolagem própria no corpo), lê o usuário e o
plano pelo `useSessao` e recarrega os produtos pelo `useCatalogo` depois de gravar e de desfazer.

## Resultado do build (2026-12-19)
18 de 18 critérios em sim. Vistos falhando antes, pelo motivo certo: o cenário 109, no banco montado com a
migration fora, caiu em "FALHOU: 1. o gerente com a permissão Jarvas importa: dois produtos novos e uma
atualização (o defeito: antes não havia registro para desfazer)"; a guarda, 22 de 22 (a migration não
existia); as regras puras, os dados, a permissão (6 de 6, a chave `jarvas` não existia) e as regras da
função de borda, cada arquivo sem o módulo; e o teste de componente, conferido depois por três mutações
(pular a confirmação do Jarvas reprova 3; oferecer "Cadastrar como novo" no igual de nome reprova 1;
ignorar "Fazer igual para os próximos" reprova 1). Testes novos: 177 (24 na semelhança, 18 na leitura, 35
no plano, 13 nos dados do banco, 6 nos dados da leitura pelo Jarvas, 6 no acesso, 14 nas frases, 13 nas
regras da função de borda, 20 no componente, 22 na guarda e 6 na permissão); 67 conferências no cenário
109. `npm run lint` sem erro; `npm test` 533 arquivos e 7613 testes, verde; `npm run build` limpo; `npm run
cenarios-banco` 1195 conferências, 0 falhas, com a migration nova aplicando duas vezes. Migration nova:
`20270218_jarvas_importacao_de_cardapio.sql`, ainda não aplicada no Supabase; função nova
`jarvas-ler-cardapio`, ainda não publicada.

## Resíduos
- **O tipo do Radar da categoria nova** não é perguntado na conversa: o resumo aponta para Produtos.
  Perguntar com botões (Comida, Bebida, Café, Sobremesa, Outro) e gravar em `categoria_grupo` é uma
  extensão natural do jeito de cadastrar.
- **O nome do PDF não substitui o nome cadastrado** em "Atualizar o que já tem". Se o dono quiser a opção
  "Atualizar também o nome", é um botão a mais e uma coluna a mais no registro do Desfazer.
- **A leitura grátis do Google** continua com o teto diário da função `ler-cardapio-ia` (50 por
  estabelecimento) e conta como a aba Importar e Exportar conta.
- **O painel do Jarvas** (conversa e alertas) continua liberado pela `ehGerencia`; usar a permissão Jarvas
  nele é da rodada 217. Quando a 217 ligar, a descrição da permissão volta a falar da conversa.
- **O interruptor Jarvas aparece para caixa e garçom** na tela de Usuários, onde ligar não faz nada (o banco
  exige gerente ou admin). A descrição diz para quem vale; esconder o interruptor por cargo mexe no editor
  de permissões inteiro (as outras chaves não têm esse conceito) e fica para quando houver uma segunda
  permissão assim.
- **O cadastro lido no começo** pode ficar velho se outra pessoa cadastrar enquanto a conversa está aberta
  (ver os edge cases); o Desfazer cobre.
- **O Desfazer deixa no cadastro os produtos que ninguém usou**, desligados (decisão do dono, ajuste 3).
  Quem quer o cadastro limpo apaga na tela de Produtos. Apagar de vez pelo Desfazer, com segurança, pediria
  saber que nenhuma venda sem internet ainda está na fila de algum aparelho, o que o banco não sabe.
- **A leitura pelo Jarvas manda o PDF inteiro**: um cardápio com muitas páginas de fotos gasta mais tokens
  sem ajudar; mandar só as páginas que a leitura grátis não entendeu é uma otimização futura.
- **O mesmo cadastrado alvo de duas perguntas que não são "igual", sem o par dele no PDF** (dois de mesmo
  nome em duas categorias novas do PDF; ou dois parecidos do mesmo cadastrado): se a pessoa responder
  "Atualizar" nas duas, vale a última, como antes. Quando o cadastrado tem o seu par no PDF (o mesmo nome na
  categoria dele), nenhuma outra linha o atualiza: o ajuste 2 fechou isso só para a de outra categoria, e o
  caminho do parecido continuava aberto (a frase do ajuste 2 de que ele "fechou o caso que estraga um
  produto que já vende" estava errada); o ajuste 3 fechou o parecido, com o "Fazer igual" incluído. O que
  sobra é o cadastrado que não veio no PDF e recebe duas respostas "Atualizar"; fica com o Desfazer. Fechar
  de vez pede tirar o "Atualizar" das perguntas seguintes sobre o mesmo cadastrado depois da primeira
  resposta, o que muda os botões conforme a conversa anda.
- **O de outra categoria compara com o primeiro ligado de mesmo nome.** Com o mesmo nome em três categorias
  (a pizza no PDF, um salgado antigo fora do PDF), ele pode pegar a pizza e não oferecer "Atualizar", mesmo
  com o salgado livre. "Cadastrar como novo" continua certo; mover o salgado fica na tela de Produtos.

## Ajuste 1 da revisão (2026-12-19)
A revisão independente devolveu quatro pontos obrigatórios e quatro menores. Todos foram conferidos no código
e se confirmaram; todos foram corrigidos.

### Obrigatórios
1. **O Desfazer apagava o tamanho vendido como escolha.** Com "um produto com a escolha do tamanho", a venda
   grava o principal em `venda_itens.product_id` e o tamanho só em `venda_itens.composicao`
   (`escolhas[].produtoId`); a comanda aberta guarda o mesmo em `items[].combo`. A conferência de uso olhava
   só o `product_id` e o id de primeiro nível da comanda, e isentava a opção do grupo cujo principal era da
   importação. Agora o desfazer (7.1 da migration) lê uma vez só a composição das vendas e o `combo` das
   comandas abertas do estabelecimento (escolhas e produtos do combo), junta com o uso direto de antes, e
   faz a opção do grupo de um produto que fica ficar junto, até não mudar mais. Quem tem grupo é apagado
   antes das opções: se o principal esbarrar numa referência desconhecida, ele e as opções dele ficam,
   desligados. (Superado no ajuste 3: o Desfazer não confere mais uso e não apaga nada; todos os criados
   ficam desligados. O bloco 11 continua provando que o tamanho vendido fica, desligado.) Prova: bloco 11 do cenário 109, visto falhando antes ("FALHOU: 11. o tamanho G vendido como
   escolha fica cadastrado, desligado"), com a escolha e o produto do combo numa venda e numa comanda
   aberta; a guarda SQL ("o usado dentro da venda ou da comanda conta", "a opção do grupo de um produto que
   fica, fica junto").
2. **O mesmo nome em seções diferentes sumia ou só podia sobrescrever o outro.** Decisão: um produto é o
   nome e a categoria. `aplicarMetodo` tira repetido pelo nome e pela categoria; `compararComCadastro`
   compara primeiro com o de mesmo nome na mesma categoria, e o mesmo nome só em outra categoria vira a
   pergunta "outra-categoria", com os três botões e "Cadastrar como novo" primeiro e em destaque (atualizar
   ali mudaria o preço e a categoria de um produto que já vende; o novo é o que menos estraga se a pessoa
   tocar sem ler, e o Desfazer apaga). `montarGravacao` acha produto e grupo pelo nome e pela categoria, e
   o grupo de tamanhos guarda a categoria. A regra "um nome por estabelecimento" que o spec citava era do
   importador da planilha; o cadastro de produtos e o banco aceitam o mesmo nome em categorias diferentes.
   Prova: `planoDoCardapio.test.js` ("o mesmo nome em seções diferentes (Calabresa da pizza e da esfiha)
   são dois produtos", "o mesmo nome em outra categoria pergunta, e oferece cadastrar como novo em
   destaque", "com o mesmo nome nas duas categorias, cada um do PDF é comparado com o da sua categoria", "o
   grupo aponta para o produto da sua categoria quando o mesmo nome existe em outra seção"); componente ("a
   Calabresa da esfiha contra a da pizza").
3. **A comparação lia no máximo 1000 produtos.** Nova `buscarCadastroParaComparar` em
   `importacao/dados/cardapioPeloJarvas.js`, com `lerEmPaginas` e `.order("id").range(...)`: só devolve
   dado quando todas as páginas vieram; uma página que falha recusa a leitura inteira, e a conversa para com
   "Não consegui ler os produtos que você já tem". Prova: `cardapioPeloJarvas.test.js` ("lê mais de 1000
   produtos, em páginas", 1234 simulados; "uma página que falha recusa a leitura inteira"); componente
   ("sem conseguir ler o cadastro inteiro, para e não cadastra nada como novo").
4. **O cadastro pelo Jarvas furava a permissão Cadastro de produtos e o módulo Cardápio.** Decisão: exigir
   os dois, os mesmos da tela de Produtos, em vez de levar ao dono a ideia de que a permissão Jarvas basta (o
   Jarvas cria produtos e muda preço e categoria; não pode abrir uma porta que a tela de Produtos fecha).
   `acessoAoCadastroDeCardapio` e `jarvas_quem_cadastra_cardapio` conferem a permissão `produtos` lida como
   a Jarvas (pessoa, senão cargo no estabelecimento, senão padrão) e `tenant_tem_modulo(v_tenant,
   'cardapio') IS NOT TRUE`; a função de borda herda pela `jarvas_acesso_cardapio`. Prova: bloco 12 do
   cenário 109, visto falhando antes ("FALHOU: 12. o gerente sem a permissão Cadastro de produtos não
   importa"); `acessoAoCardapio.test.js` (2 testes novos, vistos falhando); componente ("o gerente sem a
   permissão Cadastro de produtos vê o motivo").

### Menores
1. **A descrição da permissão** passou a dizer só o que vale hoje e para quem: "Cadastrar o cardápio pelo PDF
   com o Jarvas. Vale para gerente e administrador que também tenham Cadastro de produtos." Esconder o
   interruptor para caixa e garçom ficou como resíduo (ver Resíduos). Prova: `roles.test.js`, visto falhando.
2. **O desligado não passa calado.** O idêntico desligado vira pergunta "igual"; o lado do cadastrado mostra
   "Desligado"; "Atualizar o que já tem" vira "Religar e atualizar" e grava `religar`; o registro guarda o
   ligado de antes e de depois, e o Desfazer desliga de novo (só se ninguém mudou depois). Prova: bloco 14
   do cenário 109, visto falhando antes; `planoDoCardapio.test.js` ("o idêntico desligado não passa
   calado", "atualizar o desligado religa"); componente ("o cadastrado desligado aparece como desligado, e
   atualizar religa").
3. **Gravar uma vez só.** Cada gravação leva uma chave gerada no aparelho (`novaChaveDeImportacao`, uuid v4
   com reserva para navegador sem `randomUUID`), a mesma no "Tentar de novo". O banco guarda a chave
   (`chave uuid`, índice único por estabelecimento) e, depois da trava, devolve a importação que existe com
   `repetida: true`, sem gravar nada. Prova: bloco 13 do cenário 109, visto falhando antes (a mesma chave na
   loja B é outra importação); `chaveDaImportacao.test.js`; `cardapioPeloJarvas.test.js` (a chave vai na
   chamada); componente ("a gravação recusada... deixa tentar de novo", com a mesma chave nas duas).
4. **Prevenção de erro e estados.** O PDF acima de 6 MB não mostra "Pedir ao Jarvas para ler" e diz "A
   leitura pelo Jarvas aceita PDF de até 6 MB. Para usar, envie só as páginas do cardápio."; a falha ao ler
   o jeito de cadastrar ou a última importação (que não seja a migration ausente) vira erro com "Tentar de
   novo", em vez de seguir como primeira vez; a confirmação do Desfazer só com atualizações diz "Desfazer
   volta o 1 atualizado ao que era." Prova: componente ("PDF acima de 6 MB", "falha de rede ao ler o jeito
   de cadastrar"); `conversaDoCardapio.test.js` ("importação só com atualizações"), vistos falhando.

### Critérios novos
19. O Desfazer não apaga o tamanho vendido como escolha nem o produto usado dentro de um combo, na venda ou
    na comanda aberta: ficam, desligados, e as opções do grupo de um principal que fica ficam junto. Prova:
    bloco 11 do cenário 109; guarda SQL.
20. Um produto é o nome e a categoria: o mesmo nome em seções diferentes do PDF são dois produtos, e o mesmo
    nome em outra categoria do cadastro pergunta com "Cadastrar como novo" em destaque. Prova:
    `planoDoCardapio.test.js`; componente.
21. A comparação lê o cadastro inteiro, em páginas, e para se uma página falha. Prova:
    `cardapioPeloJarvas.test.js`; componente.
22. Cadastrar pelo Jarvas pede também a permissão Cadastro de produtos e o plano com o cardápio, na tela, no
    banco e na função de borda. Prova: bloco 12 do cenário 109; `acessoAoCardapio.test.js`; componente;
    guarda SQL.
23. O cadastrado desligado aparece como desligado, e atualizar religa, com o Desfazer desligando de novo.
    Prova: bloco 14 do cenário 109; `planoDoCardapio.test.js`; componente.
24. A mesma gravação mandada de novo devolve a importação que existe, sem cadastrar duas vezes, e nunca a
    de outro estabelecimento. Prova: bloco 13 do cenário 109; `chaveDaImportacao.test.js`; componente.
25. A leitura pelo Jarvas não é oferecida para PDF acima de 6 MB, a falha ao abrir pede "Tentar de novo", e
    a confirmação do Desfazer não fala em apagar quando nada entrou. Prova: componente;
    `conversaDoCardapio.test.js`.
26. A descrição da permissão Jarvas diz só o que ela faz hoje e para quem vale. Prova: `roles.test.js`.

### Resultado do ajuste 1
26 de 26 critérios em sim. Vistos falhando antes, pelo motivo certo: os blocos 11, 12, 13 e 14 do cenário
109, rodados um a um contra a migration da construção ("FALHOU: 11. o tamanho G vendido como escolha fica
cadastrado, desligado", "FALHOU: 12. o gerente sem a permissão Cadastro de produtos não importa", "FALHOU: 13.
a primeira gravação com a chave cadastra", "FALHOU: 14. religar volta o produto para o caixa e o delivery");
os testes novos do acesso (2), do plano (8, um deles reordenado porque passava por acaso), da frase do
Desfazer, dos dados (4), da chave (sem o módulo), da permissão e do componente (a tela lia o cadastro pelo
caminho antigo). A guarda SQL foi estendida depois da migration, como registro do que o cenário já provou.
Testes novos: 31 (2 no acesso, 9 no plano, 1 nas frases, 3 nos dados, 3 na chave, 6 no componente, 6 na
guarda e 1 na permissão); 20 conferências novas no cenário 109 (87 no total). `npm run lint` sem erro; `npm
test` 534 arquivos e 7644 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1215 conferências, 0
falhas, com a migration aplicando de novo sem erro.

## Ajuste 2 da revisão (2026-12-19)
A revisão independente devolveu dois pontos obrigatórios e dois menores. Os quatro foram conferidos no
código, se confirmaram (as provas da revisão foram reproduzidas antes de corrigir) e foram corrigidos.

### Obrigatórios
1. **"Fazer igual" em "Atualizar" levava a pizza para a categoria e o preço da esfiha.** `respostaPara`
   aceitava "atualizar" na pergunta "outra-categoria", e `montarGravacao` ficava com a última resposta do
   mesmo cadastrado. No exemplo da revisão (Calabresa e Mussarela em Pizzas; o PDF com as duas em Pizzas e
   em Esfihas), a gravação saía só com as pizzas a R$ 8 e R$ 7 em Esfihas, e nenhuma esfiha. Três camadas:
   - **A conversa** (`responder`): o "Fazer igual" não aplica "atualizar" à pergunta "outra-categoria"; ela
     fica sem resposta, entra em `separadas` e é perguntada uma a uma, com a nota "Os de mesmo nome em outra
     categoria eu pergunto um a um, porque podem ser outro produto." O "Fazer igual" só responde as que
     estão sem resposta (nunca troca uma resposta já dada), a conversa anda para a próxima sem resposta, e o
     "Fazer igual para os próximos" só aparece quando há pergunta sem resposta depois da da vez
     (`faltamDepois`).
   - **Os botões** (`compararComCadastro`, `respostasPossiveis`): quando o cadastrado também veio no PDF na
     categoria dele (idêntico ou "igual"), a pergunta de outra categoria leva `existenteNoPdf` e oferece só
     "Cadastrar como novo" (em destaque) e "Manter como está", em qualquer ordem das seções no PDF; a frase
     acrescenta "O que você já tem também veio no PDF, na categoria dele." Prevenir em vez de converter: um
     botão "Atualizar" que gravasse outra coisa enganaria a pessoa. Sem o cadastrado no PDF (a categoria
     mudou de nome), "Atualizar" continua.
   - **A gravação** (`montarGravacao`): um "atualizar" de outra categoria sobre um cadastrado que o PDF traz
     na própria categoria vira produto novo, em qualquer ordem das perguntas. A tela não produz essa
     resposta; é a última barreira.
   Prova: `planoDoCardapio.test.js` ("fazer igual com atualizar não vale para o mesmo nome em outra
   categoria: a pizza fica em Pizzas com o preço da pizza", a sonda da revisão com `aplicarMetodo`,
   `compararComCadastro`, `responder(c, "atualizar", true)` e `montarGravacao`; "o cadastrado que já está no
   PDF... não oferece atualizar... em qualquer ordem do PDF"; "a gravação nunca deixa o de outra categoria
   sobrescrever"; "fazer igual responde só as que estão sem resposta"); componente ("fazer igual com
   atualizar não vale para o mesmo nome em outra categoria: pergunta um a um, e a pizza fica em Pizzas";
   "com a pizza também no PDF, a esfiha de mesmo nome não oferece atualizar a pizza"), todos vistos falhando
   antes. O teste antigo que esperava os três botões com a pizza idêntica no PDF passou a esperar dois, e o
   de componente do ajuste 1 passou a usar um PDF só com a esfiha, onde os três botões continuam.
2. **O Desfazer apagava o produto com entrada ou contagem pela tela de Estoque, com o saldo.** A 7.1b
   olhava só `estoque_entradas` (que só a nota fiscal grava). A tela de Estoque e o celular passam pela
   `ajustar_estoque` (20270211), que grava `public.estoque` e `estoque_ajustes`; `estoque.produto_id` é ON
   DELETE CASCADE, e o gatilho do saldo deixa passar dentro de SECURITY DEFINER. Agora a 7.1b conta como uso
   `EXISTS (SELECT 1 FROM public.estoque e WHERE e.produto_id = v_id AND e.quantidade <> 0)` e `EXISTS
   (SELECT 1 FROM public.estoque_ajustes ea WHERE ea.tenant_id = v_tenant AND ea.produto_id = v_id)`. A
   linha de estoque com saldo zero e sem trilha (só o mínimo mudado, ou a que nasce com o produto) não é uso.
   (Superado no ajuste 3: a conferência de uso saiu, e todos os criados ficam desligados, com o saldo e a
   trilha; o bloco 15 continua provando isso.) Prova: bloco 15 do cenário 109, visto falhando antes ("FALHOU: 15. o produto com entrada de estoque pela
   tela fica cadastrado, desligado, com o saldo de 50"), com a entrada de 50, a contagem que deu zero, o só
   mínimo e o sem estoque, e a trilha conferida apontando para produtos que existem; guarda SQL ("a entrada
   e a contagem da tela de Estoque contam como uso"), vista falhando.

### Menores
1. **A mesma chave de uma importação já desfeita voltava como se valesse.** No 6.0, a importação achada pela
   chave com `desfeita_em` preenchido é recusada com "Esta importação já foi desfeita. Mande o PDF de novo."
   (`no_data_found`, P0002). A camada de dados devolve `jaDesfeita: true` para esse código (desde o ajuste
   5, `definitiva: true`, como as outras recusas de vez da gravação), e a tela mostra
   a frase sem "Tentar de novo" (daria a mesma recusa), só com "Voltar ao começo". Prova: bloco 16 do
   cenário 109, visto falhando antes; guarda SQL; `cardapioPeloJarvas.test.js` e componente ("a importação já
   desfeita em outro aparelho"), vistos falhando.
2. **O duplicado desligado ganhava do ligado na mesma categoria.** Em `compararComCadastro`, o de mesmo
   nome na mesma categoria é o ligado com o mesmo preço, depois o ligado, e só então o desligado. Prova:
   `planoDoCardapio.test.js` ("o ligado com o mesmo preço é o idêntico, e o desligado antigo não é
   oferecido para religar"; "sem o mesmo preço, pergunta sobre o ligado; o desligado só quando é o único"),
   vistos falhando.

### Critérios novos
27. "Fazer igual para os próximos" em "Atualizar o que já tem" não responde o mesmo nome em outra categoria:
    ele é perguntado um a um, com a nota que diz por quê, e a pizza fica em Pizzas com o preço da pizza.
    Prova: `planoDoCardapio.test.js`; componente.
28. O "Fazer igual" só responde as perguntas sem resposta, a conversa anda para a próxima sem resposta e o
    "Fazer igual para os próximos" só aparece quando sobra alguma. Prova: `planoDoCardapio.test.js`
    (`faltamDepois`); componente ("Produto 4 de 4" sem a caixa).
29. Com o cadastrado também no PDF, na categoria dele, o de mesmo nome em outra categoria não oferece
    "Atualizar o que já tem", em qualquer ordem do PDF, e a gravação nunca deixa um sobrescrever o outro.
    Prova: `planoDoCardapio.test.js`; componente.
30. O Desfazer não apaga o produto com entrada ou contagem de estoque pela tela de Estoque ou pelo celular:
    fica, desligado, com o saldo e a trilha. Prova: bloco 15 do cenário 109; guarda SQL.
31. A mesma chave de uma importação já desfeita é recusada com a frase para mandar o PDF de novo, e a tela não
    oferece "Tentar de novo". Prova: bloco 16 do cenário 109; guarda SQL; `cardapioPeloJarvas.test.js`;
    componente.
32. Com o mesmo nome duas vezes na mesma categoria do cadastro, a comparação usa o ligado (com o mesmo preço
    primeiro), e o desligado só quando é o único. Prova: `planoDoCardapio.test.js`.

### Por que continua intuitivo
A pessoa que marca "Fazer igual" esperando atualizar os preços vê os preços atualizados de uma vez, e só os
produtos que podem ser outra coisa voltam para ela, com uma frase curta dizendo por quê. Onde "Atualizar"
estragaria um produto que já vende, o botão não existe, em vez de existir e gravar outra coisa. A caixa
"Fazer igual" some quando não sobra nada para ela fazer. E a recusa da importação já desfeita leva direto ao
único caminho que funciona, mandar o PDF de novo, sem um botão que repetiria a mesma recusa.

### Resultado do ajuste 2
32 de 32 critérios em sim. Vistos falhando antes, pelo motivo certo: os blocos 15 e 16 do cenário 109,
rodados contra a migration do ajuste 1 ("FALHOU: 15. o produto com entrada de estoque pela tela fica
cadastrado, desligado, com o saldo de 50", "FALHOU: 16. a mesma chave depois do desfazer é recusada com a
frase"); os 7 testes novos do plano (a sonda da revisão devolvia as esfihas com "atualizar"), o dos dados,
os 3 do componente (o "Fazer igual" gravava sem perguntar as esfihas) e os 2 da guarda SQL. Testes novos:
13 (7 no plano, 1 nos dados, 3 no componente e 2 na guarda); 8 conferências novas no cenário 109. `npm run
lint` sem erro; `npm test` 534 arquivos e 7657 testes, verde; `npm run build` limpo; `npm run
cenarios-banco` 1223 conferências, 0 falhas, com a migration aplicando de novo sem erro.

## Ajuste 3 da revisão (2026-12-19)
A revisão do ajuste 2 e a revisão de segurança devolveram oito pontos, cada um confirmado por um verificador
adversarial. Os oito foram conferidos no código, as provas foram reproduzidas (vistas falhando pelo motivo
certo) antes de corrigir, e os oito foram corrigidos. Decisão do dono (2026-12-19), que vale para os pontos
5, 6 e 3: **o Desfazer só desliga os produtos que a importação criou, nunca apaga**; apagar de vez continua
sendo na tela de Produtos, e os atualizados voltam ao que eram (só se ninguém mexeu depois).

### Os pontos
1. **O defeito do Obrigatório 1 voltava pelo caminho "parecido".** A regra "o cadastrado cujo par está no
   PDF nunca é atualizado por outra linha" valia só para a pergunta "outra-categoria"; a "parecido"
   oferecia "Atualizar o que já tem" em destaque e recebia "atualizar" pelo "Fazer igual". Reproduzido com as
   funções reais: a pizzaria (Calabresa 45 e Mussarela 40 em Pizzas; o PDF com as duas pizzas e "Esfiha de
   Calabresa" 8 e "Esfiha de Mussarela" 7) gravava as pizzas a R$ 8 e R$ 7 em Esfihas, sem nenhuma esfiha; a
   lanchonete (X-Bacon 25 e X-Salada 20; o PDF com X-Bacon 27, X-Salada 22 e X-Bacon Duplo 35) levava o
   X-Bacon a R$ 35 e o Duplo sumia; e sem "Fazer igual", com o X-Bacon idêntico no PDF, a única pergunta
   (o Duplo) tinha "Atualizar" em destaque. Correção em três camadas, a mesma do ajuste 2 estendida:
   `compararComCadastro` marca `existenteNoPdf` em toda pergunta que não é "igual" cujo cadastrado tem par no
   PDF; `respostasPossiveis` oferece nela só "Cadastrar como novo" (em destaque) e "Manter como está", com a
   frase "O que você já tem também veio no PDF."; e `montarGravacao` converte em produto novo qualquer
   "atualizar" que não venha de pergunta "igual" sobre um cadastrado com par no PDF. Prova:
   `planoDoCardapio.test.js` (6 testes, "ajuste 3 da revisão: o cadastrado que tem o seu par no PDF nunca é
   atualizado por outra linha", com os três casos da revisão); componente ("a pizzaria...", "a
   lanchonete..."), vistos falhando com o plano de 528459c. Um teste do ajuste 2 usava "Calabreza" (erro de
   digitação da pizza que também veio no PDF) como o parecido que recebe "atualizar" pelo "Fazer igual":
   esse é justamente o caso do defeito, então ele passou a usar "Portugueza" contra uma "Portuguesa" fora do
   PDF. A frase do resíduo que dizia que o ajuste 2 "fechou o caso que estraga um produto que já vende" foi
   corrigida.
2. **"Fazer igual" com "Manter como está" engolia as perguntas com par no PDF.** As esfihas ficavam sem
   cadastro e a tela dizia "Você deixou tudo como estava. Não precisei mudar nada.", sucesso falso com dado
   perdido (reproduzido: respostas de p0 a p3 "manter", nada a criar). Das duas correções propostas, ficou a
   primeira: o "Fazer igual" só aplica às perguntas com par no PDF a resposta "Cadastrar como novo";
   "Manter" e "Atualizar" as deixam para uma a uma (`separadas`), com a nota que diz por quê. A alternativa
   (o "Fazer igual" nunca responde pergunta de outro tipo) mudaria o critério 4, que hoje responde o igual e
   o parecido sem par juntos, e não ganharia clareza. Prova: `planoDoCardapio.test.js` (3 testes, com o
   mesmo nome em outra categoria e com o parecido); componente ("fazer igual com manter na pizza pergunta as
   esfihas uma a uma, e cadastrar como novo as cria"), vistos falhando.
3. **O Desfazer ficava lento com trilha de estoque grande.** Com a decisão do dono, a conferência de uso dos
   criados deixou de existir: o Desfazer desliga todos de uma vez (`UPDATE ... WHERE id = ANY
   (v_imp.criados) AND tenant_id = v_tenant`), sem laço com EXISTS e sem índice novo em tabela de outra
   rodada. Medido no Postgres descartável: 5000 criados com 60 mil linhas de trilha, 57 ms (a revisão mediu
   24,8 s antes). Prova: guarda SQL ("sem conferência de uso produto por produto"); bloco 19 do cenário 109
   (cem criados e dez mil linhas de trilha, com `statement_timeout` de 8 s).
4. **A leitura paga devolvia a pergunta do dia.** `respondeu = true` vinha só depois de a resposta trazer
   itens; com `stop_reason` "max_tokens" ou "refusal", ou texto vazio, a função saía com 502 e o `finally`
   devolvia a pergunta, e o app convidava a repetir. Agora `respondeu = true` vem logo depois de `if
   (!resp.ok)`, antes de ler o conteúdo: a pergunta volta só quando a chamada não foi cobrada (resposta não
   OK, falha de rede, exceção antes da resposta). A resposta cobrada sem itens vai com `pergunta_gasta` e o
   `motivo` (recusou, grande-demais, sem-itens); o app diz "Essa leitura já usou 1 das perguntas de hoje do
   Jarvas.", esconde "Pedir ao Jarvas para ler" para aquele arquivo e, no grande demais, "Escolher outro
   PDF" diz "Mande só algumas páginas do cardápio por vez." A frase "A pergunta volta no servidor" saiu.
   Prova: `leituraPeloJarvas.test.js` das regras, com o `index.ts` real carregado (o Deno, o `fetch` e o
   supabase dublados, nenhuma chamada de verdade): max_tokens, refusal e texto vazio não devolvem (vistos
   falhando: devolviam), e a resposta não OK e a falha de rede devolvem; `leituraPeloJarvas.test.js` dos dados
   (`perguntaGasta` e `motivo`, visto falhando); componente ("grande demais...", "recusada..."), vistos
   falhando.
5. **A venda feita sem internet antes do Desfazer era recusada para sempre.** O Desfazer apagava o produto
   que ninguém tinha usado no banco; a venda que chegava depois caía em 23503 em
   `venda_itens_product_id_fkey`, inteira, com o pagamento. Pela decisão do dono, o Desfazer nunca apaga:
   todos os criados ficam desligados. Conferido, só lendo, que o caixa (`produtoVendavel`, `active !==
   false`) e o delivery (`cardapio_publico` mostra só `p.active`, e `criar_pedido_delivery` recusa produto e
   escolha desligados, em 20270207) respeitam `products.active`; nada do delivery foi mexido. O resultado do
   Desfazer não tem mais `removidos` (`{desligados, restaurados, mudados_depois, ja_removidos}`; o ajuste 4
   acrescentou `desligados_de_novo`). Os tamanhos
   criados ficam desligados; o grupo "Tamanho" fica guardado com o produto principal desligado, inteiro
   (`grupos_escolha` não tem ligado e desligado próprio): ninguém o vê enquanto o principal está fora, e ele
   volta junto quando o principal volta. **Reimportar depois do Desfazer** não vira uma pergunta por produto:
   `buscarDesligadosPeloDesfazer` lê os criados das importações desfeitas do estabelecimento (em páginas, pela
   RLS da tabela), e `compararComCadastro` põe em `voltam` o desligado que está lá e volta no PDF no mesmo nome
   e categoria; `montarGravacao` grava como atualização com `religar` (e `voltou`), que entra no resumo
   ("Trouxe de volta 3 produtos que o Desfazer tinha desligado", e o bloco "De volta ao cardápio") e no
   registro da nova importação, para o novo Desfazer desligar de novo. Esse desligado não entra nas outras
   comparações (parecido, outra categoria): foi a pessoa que desfez. Se a leitura dessa lista falha, a
   conversa para com "Não consegui ler os produtos que você já tem", como a do cadastro. As frases: a
   confirmação diz "Ao desfazer, os 3 produtos que entraram saem do caixa e do delivery e ficam desligados no
   cadastro; os 2 que mudaram voltam ao que eram. Para apagar de vez, use a tela de Produtos." e o resultado
   diz o mesmo no passado. Prova: cenário 109, bloco 17 (a esfiha importada, desfeita, e a venda da caixa
   Carla que chega depois é gravada com o pagamento; visto falhando com a migration de 528459c: "23503 ...
   venda_itens_product_id_fkey") e bloco 18 (reimportar religa o mesmo produto, o registro guarda que ele
   estava desligado, e o novo Desfazer desliga de novo; visto falhando: o produto tinha sido apagado); blocos
   2, 3, 9, 11, 15 e 16 ajustados para "fica desligado"; `planoDoCardapio.test.js` (5 testes, "o produto
   desligado por um Desfazer volta sem pergunta"); `cardapioPeloJarvas.test.js`
   (`buscarDesligadosPeloDesfazer`); `conversaDoCardapio.test.js`; componente ("reimportar depois do Desfazer
   religa direto", "sem conseguir ler o que o Desfazer desligou, para"), vistos falhando.
6. **Corrida entre uma venda e o Desfazer.** Com o ponto 5, o DELETE saiu, e a venda que termina durante o
   Desfazer nunca perde o vínculo. Além disso, logo depois de ler e conferir o registro, o Desfazer trava de
   uma vez, em ordem de id, os criados e os atualizados do estabelecimento (`PERFORM 1 FROM public.products
   WHERE id = ANY (v_imp.criados || v_atualizados) AND tenant_id = v_tenant ORDER BY id FOR UPDATE`; `FOR NO
   KEY UPDATE` desde o ajuste 4, porque `FOR UPDATE` dava deadlock com a venda), para a
   conferência "ninguém mudou depois" dos atualizados não correr com uma edição na tela de Produtos. Em uma
   sessão só não dá para observar a trava de outra; o que o cenário prova em uma sessão é o resultado (blocos
   3 e 17), e a guarda SQL cobra a trava e a posição dela (depois das recusas, antes de desligar). A corrida
   de duas sessões fica descrita aqui, com a prova da revisão: sem a trava, uma edição de preço confirmada
   entre a leitura do produto e a volta do preço antigo seria sobrescrita; com ela, a edição espera o
   Desfazer terminar, e o Desfazer lê o preço já travado.
7. **Fechar o painel no meio da leitura não cancelava.** Reproduzido com as dublês do teste de componente: a
   leitura no aparelho e a leitura pelo Jarvas que terminavam depois de fechar ainda gravavam a importação.
   Agora o gancho tem a conversa viva (`vivo`, posto em falso no cleanup de um `useEffect` e no `encerrar`
   que o botão Fechar e o Concluir chamam), conferida depois de cada espera e antes de seguir, comparar,
   gravar e guardar o jeito de cadastrar; o resultado que chega depois é descartado. O OCR recebe
   `deveParar` e para antes da próxima página (a página que já está sendo lida termina, e o resultado é
   ignorado); a aba Importar e Exportar não passa esse parâmetro e não muda. Na etapa "gravando", a
   gravação já saiu: a tela diz "Se você fechar agora, o cadastro termina do mesmo jeito, e o Desfazer fica
   na tela inicial." (e, desfazendo, "Se você fechar agora, o Desfazer termina do mesmo jeito."). **Um ponto
   em que o ajuste diverge do pedido, com o motivo:** o pedido lista o `aoMudarCadastro` entre o que confere
   a conversa viva; aqui ele é chamado sempre que a gravação ou o Desfazer terminaram no banco, mesmo com o
   painel fechado, e só a tela deixa de ser mexida. A gravação que já saiu mudou o cadastro de verdade, e não
   recarregar deixaria o caixa sem os produtos novos até a página ser recarregada. Prova: componente ("fechar
   durante a leitura no aparelho", "fechar durante a leitura pelo Jarvas", "fechar sem desmontar", "enquanto
   grava, a tela diz que fechar não cancela"), vistos falhando.
8. **O Desfazer recusado pelo prazo ou por já ter sido desfeito oferecia "Tentar de novo".** As recusas
   definitivas do Desfazer passaram a ter código próprio no banco, no molde dos GMxNN do projeto: GMJ01 (já
   desfeita) e GMJ02 (prazo vencido), além do `no_data_found` (não encontrada). A camada de dados devolve
   `definitiva: true` para os três, e a tela mostra a recusa sem "Tentar de novo", só com "Voltar ao começo";
   a falha de conexão continua com "Tentar de novo". O cartão do Desfazer (na tela inicial e no resumo) some
   sozinho quando o prazo vence com a tela aberta: um relógio acorda a tela no fim do prazo mais próximo.
   Prova: blocos 2 e 4 do cenário 109 (os códigos), vistos falhando; guarda SQL; `cardapioPeloJarvas.test.js`;
   componente ("o Desfazer recusado pelo prazo não oferece tentar de novo", "o cartão do Desfazer some quando
   o prazo vence com a tela aberta", "no resumo, o Desfazer também some"), vistos falhando.

### Critérios novos
33. O cadastrado que tem o seu par no PDF nunca é atualizado por outra linha: nem pela de mesmo nome em outra
    categoria, nem pela parecida. Nessas perguntas só "Cadastrar como novo" (em destaque) e "Manter como
    está", e a gravação converte em novo qualquer "atualizar" de pergunta que não é "igual" sobre ele. Prova:
    `planoDoCardapio.test.js`; componente.
34. O "Fazer igual" só responde "Cadastrar como novo" nas perguntas com par no PDF; "Manter" e "Atualizar"
    as deixam para uma a uma, e a tela nunca diz que tudo ficou como estava com produtos de fora. Prova:
    `planoDoCardapio.test.js`; componente.
35. A pergunta do dia volta só quando a chamada à IA não foi cobrada; a leitura cobrada sem itens diz que a
    pergunta foi usada e não convida a repetir o mesmo arquivo (no grande demais, sugere mandar em partes).
    Prova: `leituraPeloJarvas.test.js` (regras, com o handler real, e dados); componente.
36. O Desfazer nunca apaga: desliga todos os criados de uma vez, no próprio estabelecimento, e volta os
    atualizados que ninguém mudou; a venda feita sem internet antes dele, que chega depois, é gravada. Prova:
    blocos 2, 3, 9, 11, 15, 16, 17 e 19 do cenário 109; guarda SQL; componente; `conversaDoCardapio.test.js`.
37. O produto que um Desfazer desligou e volta no PDF, no mesmo nome e categoria, é religado e atualizado
    direto, sem pergunta, entra no resumo e no registro, e o novo Desfazer desliga de novo. Prova: bloco 18 do
    cenário 109; `planoDoCardapio.test.js`; `cardapioPeloJarvas.test.js`; componente.
38. O Desfazer trava os criados e os atualizados logo depois de ler o registro, em ordem de id, antes de
    mexer, e não confere uso produto por produto. Prova: guarda SQL; bloco 19 do cenário 109. (A trava é
    `FOR NO KEY UPDATE` desde o ajuste 4, critério 42.)
39. Fechar o painel no meio da conversa encerra a conversa: nada é gravado depois, e o OCR para antes da
    próxima página; enquanto grava, a tela diz que fechar não cancela. Prova: componente.
40. As recusas definitivas do Desfazer (não encontrada, já desfeita, prazo vencido) têm código próprio e não
    oferecem "Tentar de novo", e o Desfazer some da tela quando o prazo vence. Prova: blocos 2 e 4 do cenário
    109; guarda SQL; `cardapioPeloJarvas.test.js`; componente.

### Resíduos revistos
- **O Desfazer lê a composição de todas as vendas**: saiu (não há mais conferência de uso).
- **O mesmo cadastrado alvo de duas perguntas que não são "igual"**: reescrito; o caminho do parecido com o
  par no PDF foi fechado, e sobra só o cadastrado que não veio no PDF e recebe duas respostas "Atualizar".
- **Novo: o Desfazer deixa no cadastro os produtos que ninguém usou**, desligados (decisão do dono).
- **Novo: a página do OCR que já está sendo lida termina** depois de fechar, e o resultado é ignorado;
  encerrar o worker no meio da página pediria trocar o `Tesseract.recognize` pelo worker manual, que a aba
  Importar e Exportar também usa.
- **Novo: o gancho supõe que fechar tira o componente da tela** (seção 8). Se a rodada 217 só esconder o
  painel, reabrir mostra a conversa encerrada; a ligação da seção 8 desmonta, e é ela que vale.

### Por que continua intuitivo
Onde "Atualizar" estragaria um produto que já vende, o botão não existe, em vez de existir e gravar outra
coisa, e a frase curta diz por quê ("O que você já tem também veio no PDF."). O "Fazer igual" faz o que a
pessoa espera com o que é seguro e devolve para ela, um a um, só o que pode ser outro produto; a tela nunca
mais diz "deixei tudo como estava" com produtos de fora. O Desfazer diz em palavras do dia a dia o que
acontece ("saem do caixa e do delivery e ficam desligados no cadastro") e onde apagar de vez, e ninguém perde
venda por ter desfeito. Reimportar depois de desfazer não vira um interrogatório: o que voltou aparece em "De
volta ao cardápio". O que gastou a pergunta do dia diz isso, e o botão que repetiria o mesmo gasto some. E
nenhuma tela oferece "Tentar de novo" quando tentar de novo daria a mesma recusa.

### Resultado do ajuste 3
40 de 40 critérios em sim. Vistos falhando antes, pelo motivo certo: no plano, 12 dos 14 testes novos (os
outros 2 são guardas do que já funcionava: o parecido sem par continua oferecendo "Atualizar", e o "Fazer
igual" em "Cadastrar como novo" continua respondendo as de par no PDF); na função de borda, os 3 de resposta
cobrada (devolviam a pergunta; os outros 3 provam que a não cobrada devolve); nos dados da leitura, 1 de 2;
nos dados do cadastro, 3 de 4; nas frases, as 4 reescritas; no componente, 14 de 15 (3 deles conferidos com o
plano de 528459c, porque o plano foi corrigido antes da tela; o outro é a guarda de que a falha de conexão no
Desfazer continua com "Tentar de novo"); na guarda SQL, os 5 novos (saíram os 4 que cobravam a conferência
de uso, que deixou de existir). No cenário 109, rodado contra a migration de 528459c: o bloco 2 ("FALHOU: 2.
desfazer desliga os dois criados e volta o atualizado"), o 4 (o código GMJ02), o 17 ("23503 ...
venda_itens_product_id_fkey" e "FALHOU: 17. a venda feita sem internet antes do Desfazer chega depois e é
gravada"), o 18 ("FALHOU: 18. a reimportação religa o produto que o Desfazer desligou") e o 19 ("FALHOU: 19. o
Desfazer desliga os cem de uma vez"). Testes novos: 47 (14 no plano, 6 na função de borda, 2 nos dados da
leitura, 4 nos dados do cadastro, 1 nas frases, 15 no componente e 5 na guarda), 4 testes obsoletos da guarda
removidos; 12 conferências novas no cenário 109 (107 no total). `npm run lint` sem erro; `npm test` 534
arquivos e 7700 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1235 conferências, 0 falhas,
com a migration aplicando de novo sem erro. A migration continua não aplicada e a função continua não
publicada.

## Ajuste 4 da revisão (2026-12-20)
A revisão independente do ajuste 3 aprovou e deixou quatro pontos menores. Cada um foi conferido no código
de cdd1baee e visto falhando pelo motivo certo antes de corrigir. A decisão do dono continua valendo: o
Desfazer só desliga os produtos criados, nunca apaga.

### Os pontos
1. **O duplicado antigo e desligado abria a brecha do par no PDF.** `idsComParNoPdf` comparava pelo id, e
   `acharNoCadastro` desempatava pelo primeiro da lista, ligado ou não; o duplicado antigo costuma ter o id
   menor. Reproduzido com as funções de cdd1baee: o X-Bacon desligado a R$ 20 (id 1) e o ligado a R$ 25
   (id 3), os dois em Lanches, e o PDF com X-Bacon 25 e X-Bacon Duplo 35. A pergunta do Duplo apontava para
   o id 1, sem `existenteNoPdf` e com "Atualizar" em destaque; um toque gravava `atualizar=[{id:1, preco:35,
   religar:true}]` e `criar=[]`, e o caixa ficava com dois X-Bacon ligados (25 e 35) e sem o Duplo.
   Correção em três camadas: `acharNoCadastro` fica com o ligado no empate (no igual e no parecido, como a
   pergunta de outra categoria já fazia); `compararComCadastro` marca `existenteNoPdf` pela identidade (o
   nome e a categoria do cadastrado, `chaveDoProduto`, entre os idênticos e as perguntas "igual"); e
   `montarGravacao` usa a mesma conferência como última barreira. A identidade cobre o caso que o desempate
   sozinho não cobre: com os dois duplicados ligados, o empate fica com o id 1, o idêntico do PDF é o id 3,
   e pelo id a pergunta não levava a marca. Prova: `semelhanca.test.js` (2 testes, "no empate, fica com o
   ligado..."), `planoDoCardapio.test.js` (5 testes, "ajuste 4 da revisão: o duplicado antigo e desligado
   não abre a brecha do par no PDF", com o caso da revisão e os dois duplicados ligados), vistos falhando:
   a pergunta apontava para o id 1 sem a marca, e a gravação devolvia `[{ id: 1, ... }]`.
2. **A trava do Desfazer dava deadlock com a venda.** `FOR UPDATE` conflita com o `FOR KEY SHARE` que a
   chave estrangeira de `venda_itens.product_id` pega a cada item gravado. Simulado no Postgres descartável,
   em duas sessões: a venda grava o item do produto de id maior, espera, e grava o de id menor; no meio, o
   Desfazer trava em ordem de id. Com a migration de cdd1baee: "ERROR: deadlock detected ... while locking
   tuple ... SELECT 1 FROM ONLY "public"."products" x WHERE "id" OPERATOR(pg_catalog.=) $1 FOR KEY SHARE OF
   x", e a venda abortou ("venda: 0 itens gravados"). **A importação tinha o mesmo defeito**, no passo 6.2
   (`SELECT ... FOR UPDATE` em cada atualizado, na ordem da lista): a mesma simulação com uma importação que
   atualiza dois produtos deu o mesmo "deadlock detected", com a venda abortada. Por ser o mesmo defeito, na
   mesma migration e no mesmo território, as duas travas viraram `FOR NO KEY UPDATE`. Depois: as duas vendas
   gravadas com os 2 itens, sem esperar. E a trava continua serializando com a tela de Produtos: com uma
   edição de preço de 2 s aberta, o Desfazer esperou 1,5 s, leu o preço novo e deixou o produto como estava
   (`mudados_depois: 1`, preço 99). Em uma sessão só não dá para observar a trava de outra; a guarda SQL
   cobra a forma (`FOR NO KEY UPDATE` nas duas, e nenhum `FOR UPDATE` em `public.products`), vista falhando.
3. **"Desligado por um Desfazer" pegava o que o dono desligou à mão depois de uma reimportação.** A
   importação A cria a Sopa e é desfeita; B religa a Sopa e o prazo vence; o dono desliga a Sopa; C, com o
   mesmo PDF, religava a Sopa sem perguntar e dizia "Trouxe de volta 1 produto que o Desfazer tinha
   desligado", o que era falso. Correção: `buscarDesligadosPeloDesfazer` lê o registro inteiro (os criados, o
   antes e o depois dos atualizados, quando foi feita e quando foi desfeita) e a regra pura
   `idsDesligadosPeloDesfazer` tira da lista o id que uma importação feita depois do Desfazer, e que não foi
   desfeita, religou (no registro, o antes desligado e o depois ligado: o `religar` e o que voltou). O id
   continua na lista quando o Desfazer da importação que o religou o desligou de novo, e não quando o
   produto foi mudado depois e ficou ligado (esse caso ficou fechado no ajuste 5, pela lista `ficaram` do
   registro do Desfazer); a que religou antes do Desfazer não conta, porque o Desfazer desligou depois
   dela. Prova: `cardapioPeloJarvas.test.js` ("tira o que uma
   reimportação que ficou religou depois do Desfazer", visto falhando: devolvia `[10]`);
   `planoDoCardapio.test.js` (6 testes da regra, "ajuste 4 da revisão: idsDesligadosPeloDesfazer").
4. **O Desfazer da reimportação dizia que os que voltaram ao cardápio "voltam ao que eram".** `pedirDesfazer`
   contava `resumo.atualizar.length`, com os de "De volta ao cardápio" dentro, e no banco eles entram em
   `restaurados`; a frase não dizia que eles saem de novo do caixa e do delivery. Correção: o banco conta à
   parte, entre os restaurados, os `desligados_de_novo` (o antes desligado e o depois ligado);
   `contagemParaDesfazer` separa os que voltaram ao cardápio, na gravação (a marca `religar`) e no registro
   (o antes desligado e o depois ligado); e as frases dizem "Ao desfazer, os 3 produtos que voltaram ao
   cardápio saem de novo do caixa e do delivery." e "Importação desfeita. Os 3 produtos que voltaram ao
   cardápio saíram de novo do caixa e do delivery.". **Um ponto em que o ajuste diverge do pedido, com o
   motivo:** o pedido diz para contar `resumo.voltaram`, que só tem os que voltaram depois de um Desfazer.
   O produto desligado à mão que a pessoa mandou religar numa pergunta "igual" ("Religar e atualizar") também
   volta desligado no Desfazer, e o banco o conta em `desligados_de_novo`; contando só `voltaram`, a
   confirmação diria "voltam ao que eram" e o resultado diria "saíram de novo do caixa". Então a contagem é a
   dos religados (a marca `religar`, que os de "De volta ao cardápio" também levam), a mesma regra do
   registro e do banco. Prova: `conversaDoCardapio.test.js` (3 testes), componente ("pelo resumo: a
   confirmação e o resultado dizem que os que voltaram saem de novo do caixa e do delivery", "pela tela
   inicial: o registro conta à parte o que estava desligado e a importação ligou"), vistos falhando: a
   confirmação dizia "Ao desfazer, os 3 produtos que mudaram voltam ao que eram."; cenário 109, blocos 14 e
   18, e as respostas exatas dos blocos 2, 3, 11, 15 e 17 com `desligados_de_novo`, vistos falhando com a
   migration de cdd1baee (a resposta não tinha a chave).

### Critérios novos
41. O duplicado de mesmo nome na mesma categoria não abre a brecha do par no PDF: o parecido fica com o
    ligado no empate, o par se confere pelo nome e pela categoria do cadastrado, e a gravação converte em
    novo o "atualizar" sobre qualquer duplicado de um produto que veio no PDF. Prova: `semelhanca.test.js`;
    `planoDoCardapio.test.js`.
42. A importação e o Desfazer travam os produtos com `FOR NO KEY UPDATE`, nunca `FOR UPDATE`: a venda com
    produtos da importação, em qualquer ordem, não espera nem cai em deadlock, e a edição da tela de Produtos
    continua sendo esperada. Prova: guarda SQL; a simulação em duas sessões descrita no ponto 2.
43. O produto que uma importação posterior ao Desfazer, e que ficou, religou não conta mais como desligado
    pelo Desfazer: desligado à mão depois, ele é perguntado. Prova: `cardapioPeloJarvas.test.js`;
    `planoDoCardapio.test.js`.
44. O Desfazer conta à parte os que voltaram ao cardápio com a importação (religados, ou de volta depois de
    um Desfazer) e diz, na confirmação e no resultado, que eles saem de novo do caixa e do delivery. Prova:
    blocos 14 e 18 do cenário 109; guarda SQL; `conversaDoCardapio.test.js`; componente.

### Resíduos revistos
- **Desligado à mão depois de religado na tela de Produtos** (e não por uma importação): o produto que um
  Desfazer desligou, que alguém religa e depois desliga de novo na tela de Produtos, continua contando como
  desligado pelo Desfazer, e volta calado na próxima importação. O registro das importações não vê a tela
  de Produtos; saber disso pediria a data da última mudança do produto, que `products` não tem. O ponto da
  revisão era a reimportação, e esse caminho está fechado.

### Por que continua intuitivo
Nenhum botão novo. A pessoa que tem um duplicado antigo no cadastro vê a mesma pergunta que veria sem ele, e
um toque nunca mais religa o produto errado. A frase do Desfazer diz em palavras do dia a dia o que acontece
com cada grupo ("os que entraram", "os que voltaram ao cardápio", "os que mudaram"), e ninguém confirma
achando que um produto vai continuar no caixa. O produto que o dono desligou à mão nunca volta sem
perguntar. E o caixa não perde venda porque alguém importou ou desfez ao mesmo tempo.

### Resultado do ajuste 4
44 de 44 critérios em sim. Vistos falhando antes, pelo motivo certo: na semelhança, os 2 novos (o empate
ficava com o primeiro, desligado); no plano, os 5 do ponto 1 (a pergunta apontava para o id 1 sem a marca e
a gravação atualizava o duplicado; o teste da identidade, na primeira versão, passou antes da correção
porque não exercitava o caminho, e foi reescrito com os dois duplicados ligados, quando falhou); os 6 da
regra `idsDesligadosPeloDesfazer` falharam porque ela não existia, e o defeito do ponto 3 aparece no teste
dos dados (devolvia `[10]`; os outros 5 são guardas do que a lista já fazia); nas frases, os 3 novos (a
confirmação dizia "os 3 produtos que mudaram voltam ao que eram"); no componente, os 2 novos; na guarda SQL,
os 3 (2 reescritos para `FOR NO KEY UPDATE` e o de `desligados_de_novo`). No cenário 109, rodado sem parar
contra a migration de cdd1baee, as 7 conferências que leem a resposta do Desfazer (blocos 2, 3, 11, 14, 15,
17 e 18). O deadlock, nas duas simulações de duas sessões (Desfazer e importação), com a migration de
cdd1baee, e as duas vendas gravadas depois da correção. Testes novos: 20 (2 na semelhança, 11 no plano, 1
nos dados do cadastro, 3 nas frases, 2 no componente e 1 na guarda), mais 1 teste de dados e 2 da guarda
reescritos; 1 conferência nova no cenário 109 e 7 ajustadas. `npm run lint` sem erro; `npm test` 534
arquivos e 7720 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1236 conferências, 0 falhas,
com a migration aplicando de novo sem erro. A migration continua não aplicada e a função continua não
publicada.

## Ajuste 5 da revisão (2026-12-20)
A revisão de segurança final (commit 1b946089) devolveu três pontos confirmados por verificador adversarial,
e a revisão do ajuste 4 deixou um registro. Cada um foi conferido no código de 1b946089 e visto falhando
pelo motivo certo antes de corrigir. A decisão do dono continua valendo: o Desfazer só desliga os produtos
criados, nunca apaga.

### Os pontos
1. **"Fazer igual" com "Atualizar o que já tem" religava, sem perguntar, o que o dono desligou à mão.** Na
   pergunta "igual" (e no parecido) cujo cadastrado está desligado, atualizar também religa; o "Fazer igual"
   aplicava "atualizar" a elas e a gravação mandava `religar`. Reproduzido com as funções de 1b946089: o
   X-Bacon e o X-Salada ligados e o Suco e a Água desligados de propósito; um toque em "Atualizar" no X-Bacon,
   com "Fazer igual", respondia as quatro e religava o Suco e a Água. Correção: em `responder`, com
   `fazerIgual`, "atualizar" não vale para a pergunta cujo cadastrado está desligado (`existenteDesligado`);
   ela vai para `separadas` e é perguntada uma a uma, com o aviso "Desligado", o botão "Religar e atualizar"
   e a nota "Os desligados eu pergunto um a um, porque você pode ter desligado de propósito.". Quando a
   pergunta da vez também é de um desligado, a pessoa tocou em "Religar e atualizar", e aí a resposta vale
   para os outros desligados. "Manter" com "Fazer igual" continua valendo para eles (não religa nada). A nota
   da separada sai de `notaDaSeparada`: o de outra categoria e o de par no PDF mantêm o motivo deles. No
   resumo, os religados que não são "voltou" ficam num bloco próprio, "Voltaram ao caixa e ao delivery", e
   a frase diz "Liguei de novo 1 produto que estava desligado" (`montarGravacao` devolve `religados`, e o
   "Atualizados" deixa de mostrá-los). Prova: `planoDoCardapio.test.js` (5 testes, "ajuste 5 da revisão: o
   Fazer igual não religa o que o dono desligou à mão"), `conversaDoCardapio.test.js` (1), componente (2,
   "ajuste 5 da revisão: o desligado à mão não volta pelo Fazer igual").
2. **A leitura pelo Jarvas que a IA respondeu sem itens aproveitáveis não dizia que a pergunta do dia foi
   usada.** A função de borda já trata como cobrada a resposta sem itens; o que sobrava era a resposta com
   itens que `normalizarItensIA` e `itensDaLeituraIA` descartam todos (sem nome, sem preço, preço fora do
   razoável). `confirmarJarvas` mostrava a leitura ruim sem a frase. Agora ela vai com a mensagem
   "Essa leitura já usou 1 das perguntas de hoje do Jarvas.", a mesma da leitura cobrada que falha (a frase
   mora em `conversaDoCardapio.js`, `LEITURA_USOU_A_PERGUNTA`, e `leituraPeloJarvas.js` passou a usá-la), e
   "Pedir ao Jarvas para ler" continua escondido para aquele arquivo. Prova: componente ("a leitura pelo
   Jarvas que veio sem itens diz que a pergunta do dia foi usada e não oferece pedir de novo").
3. **A gravação recusada de vez oferecia "Tentar de novo", e a frase do produto apagado falava em outro
   estabelecimento.** Só a chave já desfeita (P0002) vinha marcada; a lista recusada (22023) e o acesso que
   caiu no meio da conversa (42501) mostravam "Tentar de novo", que manda a mesma gravação e recebe a mesma
   recusa. E o produto apagado na tela de Produtos enquanto a pessoa conversava recebia "Um dos produtos
   para atualizar não é deste estabelecimento.". Correção: `gravarImportacaoDoCardapio` devolve `definitiva:
   true` para P0002, 22023 e 42501 (o `jaDesfeita` saiu), e o gancho usa `mostrarErro(falha, definitiva ?
   null : enviarGravacao)`; a falha de conexão continua com "Tentar de novo". Na migration (não aplicada,
   editada no lugar), o produto que não está mais no estabelecimento é recusado com "Um dos produtos que eu
   ia atualizar foi apagado enquanto conversávamos. Mande o PDF de novo." e `no_data_found`. **Um ponto em
   que o ajuste diverge do pedido, com o motivo:** o pedido sugere separar o produto apagado da validação
   do id de outro estabelecimento, que continuaria com a frase antiga. Separar os dois pede procurar o id
   fora do estabelecimento (o produto apagado não existe em lugar nenhum; o de outra loja existe lá), e a
   diferença de frase diria a quem chama que aquele id existe em alguma outra loja: um oráculo de
   existência numa função `SECURITY DEFINER`, que o "sem revelar nada da outra loja" do pedido não aceita.
   Então a função continua procurando só no próprio estabelecimento, e o id de outra loja recebe exatamente
   a mesma resposta do id que não existe (para a pessoa de boa-fé, o id veio do cadastro dela e só some se
   for apagado). O id malformado (que não é número) continua com "Um dos produtos para atualizar não é deste
   estabelecimento.". Prova: `cardapioPeloJarvas.test.js` ("as recusas de vez da gravação vêm marcadas", com
   os quatro códigos, e "a falha de conexão na gravação não é de vez"); componente ("o produto apagado
   enquanto conversávamos", e "a importação já desfeita em outro aparelho" com `definitiva`); guarda SQL ("o
   produto que sumiu do estabelecimento tem frase própria e nunca é procurado fora dele": todo comando que
   lê `public.products` na importação filtra por `tenant_id = v_tenant`); cenário 109, bloco 7 (a recusa ao
   id da loja A, vinda da loja B, é igual à do id 987654321, que não existe) e bloco 20 (o produto apagado,
   e nada entra).
4. **Registro da revisão do ajuste 4: o religado que o Desfazer deixou ligado voltava a contar como
   desligado pelo Desfazer.** A importação A cria a Sopa e é desfeita; B religa a Sopa; o dono muda o preço
   na tela de Produtos e desfaz B (o Desfazer vê a mudança, conta `mudados_depois` e deixa a Sopa como está,
   ligada); o dono desliga a Sopa à mão; uma importação C religava a Sopa sem perguntar, porque
   `idsDesligadosPeloDesfazer` ignorava toda importação desfeita no segundo laço. Era simples e seguro fechar
   no código, e foi fechado: o Desfazer guarda em `resultado_desfazer.ficaram` os ids dos atualizados que
   ficaram como estavam (a resposta para a tela não muda: a lista vai só para o registro, e os blocos que
   conferem a resposta exata continuam iguais), `buscarDesligadosPeloDesfazer` lê `resultado_desfazer`, e a
   regra tira da lista o religado de uma importação desfeita quando ele está em `ficaram`. O registro sem a
   lista, ou com ela torta, conta como antes (o Desfazer desligou de novo). A frase do ponto 3 do ajuste 4
   foi corrigida. Prova: `planoDoCardapio.test.js` (3 testes, "ajuste 5 da revisão: o Desfazer que deixou o
   religado como estava"); `cardapioPeloJarvas.test.js` ("tira o religado que o Desfazer da reimportação
   deixou como estava", e a leitura com `resultado_desfazer`); guarda SQL ("guarda no registro os atualizados
   que ficaram como estavam, sem mudar a resposta"); cenário 109, bloco 21 (o caso inteiro no banco) e bloco
   2 (o registro do Desfazer que voltou tudo guarda a lista vazia).

### Critérios novos
45. "Fazer igual para os próximos" em "Atualizar o que já tem" num ligado não religa o cadastrado desligado:
    ele é perguntado um a um, com "Desligado", "Religar e atualizar" e a nota que diz por quê; quando a
    pergunta da vez também é de um desligado, vale para os outros desligados. No resumo, os religados ficam
    em "Voltaram ao caixa e ao delivery", e a frase diz "Liguei de novo". Prova: `planoDoCardapio.test.js`;
    `conversaDoCardapio.test.js`; componente.
46. A leitura pelo Jarvas que a IA respondeu sem itens aproveitáveis diz que a pergunta do dia foi usada e
    não oferece pedir de novo com o mesmo arquivo. Prova: componente.
47. Toda recusa de vez da gravação (já desfeita, produto apagado, lista recusada, acesso que caiu) vem sem
    "Tentar de novo", só com "Voltar ao começo"; a falha de conexão continua com "Tentar de novo". Prova:
    `cardapioPeloJarvas.test.js`; componente.
48. O produto apagado enquanto a pessoa conversava é recusado com frase própria, que não fala em outro
    estabelecimento; o id de outro estabelecimento recebe a mesma resposta do id que não existe, e a
    importação nunca procura produto fora do estabelecimento. Prova: blocos 7 e 20 do cenário 109; guarda
    SQL.
49. O Desfazer guarda no registro os atualizados que ficaram como estavam, sem mudar a resposta, e o
    religado que o Desfazer deixou ligado não conta mais como desligado pelo Desfazer: desligado à mão
    depois, ele é perguntado. Prova: blocos 2 e 21 do cenário 109; guarda SQL; `planoDoCardapio.test.js`;
    `cardapioPeloJarvas.test.js`.

### Resíduos revistos
- **O resíduo do ponto 3 do ajuste 4 (o religado que o Desfazer deixou ligado)**: fechado no código (ponto
  4 acima).
- **Continua: desligado à mão depois de religado na tela de Produtos** (e não por uma importação), como no
  ajuste 4: o registro das importações não vê a tela de Produtos.
- **Novo: a opção de tamanho que aponta para um produto apagado no meio da conversa** (com "um produto com a
  escolha do tamanho", um tamanho já cadastrado e idêntico que alguém apaga enquanto a pessoa conversa)
  continua recusada com "Um grupo de tamanhos veio num formato que o sistema não entende.". A recusa já é de
  vez (22023, sem "Tentar de novo"), e "Voltar ao começo" resolve; a frase própria ficaria para quando o
  caso aparecer.
- **Novo: o de mesmo nome em outra categoria, desligado, separado pelo "Fazer igual" em "Atualizar"**, mostra
  a nota do motivo dele ("podem ser outro produto"), que também vale ali; a tela mostra uma nota só.
- **Novo: a mensalidade bloqueada no meio da conversa** (42501) agora é recusa de vez: depois de pagar, a
  pessoa volta ao começo e manda o PDF de novo, em vez de tocar em "Tentar de novo".

### Por que continua intuitivo
Nenhum botão novo. O produto que o dono desligou de propósito nunca volta ao caixa por um toque pensado para
outros produtos: ele aparece sozinho, com "Desligado" à vista, o botão que diz o que faz ("Religar e
atualizar") e uma frase curta que explica por que ele foi separado. O resumo separa o que voltou ao caixa e
ao delivery do que só mudou de preço. A tela nunca convida a repetir o que não vai dar certo, e a frase do
produto apagado diz o que aconteceu e o que fazer, sem falar em outro estabelecimento. E quem gastou a
pergunta do dia sabe disso, mesmo quando o Jarvas não achou nada que prestasse.

### Resultado do ajuste 5
49 de 49 critérios em sim. Vistos falhando antes, pelo motivo certo: no plano, 4 dos 8 novos (o "Fazer
igual" respondia os desligados e a gravação os religava, no igual e no parecido; a contagem `religados` não
existia; o religado que o Desfazer deixou ligado continuava na lista, `[10, 11]`); os outros 4 são guardas do
que já valia (a pergunta da vez desligada continua valendo para os outros desligados, "Manter" com "Fazer
igual" continua respondendo os desligados, o religado que o Desfazer desligou de novo continua na lista, e o
registro sem a lista conta como antes). Nas frases, o 1 novo ("Pronto. Atualizei 2."). Nos dados, 3: as
recusas de vez (reescrito do `jaDesfeita`; o P0002 vinha com `jaDesfeita`, e 22023 e 42501 sem marca), a
leitura do registro com `resultado_desfazer` e o religado que o Desfazer deixou (devolvia `[10]`); o da
falha de conexão é guarda. No componente, os 4 novos (o desligado não era perguntado e a gravação saía
direto; sem o alerta da pergunta usada; "Tentar de novo" na recusa do produto apagado) e o reescrito da
importação já desfeita (com `definitiva`, mostrava "Tentar de novo"). Na guarda SQL, os 2 novos. No cenário
109, rodado sem parar contra a migration de 1b946089: "FALHOU: 2. o registro guarda quando, quem e o que o
desfazer fez", "FALHOU: 7. nem atualiza um produto da loja A pela importação" (a frase antiga), "FALHOU: 20.
o produto apagado enquanto conversávamos tem frase própria" e "FALHOU: 21. o registro guarda que a Sopa
ficou como estava" (a primeira conferência do bloco 21, a resposta do Desfazer igual à de antes, passava, e
é guarda). Testes novos: 17 (8 no plano, 1 nas frases, 2 nos dados, 4 no componente e 2 na guarda), mais 2
reescritos (de `jaDesfeita` para `definitiva`, nos dados e no componente) e 4 ajustados (a leitura com
`resultado_desfazer`, a recusa conferida com `toMatchObject`, o caminho feliz com `religados: 0`, e a
gravação que falha pela conexão, que antes usava a frase da mensalidade, hoje uma recusa de vez); 6
conferências novas no cenário 109 e 2 ajustadas (blocos 2 e 7). `npm run lint` sem erro; `npm test` 534
arquivos e 7737 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1242 conferências, 0 falhas,
com a migration aplicando de novo sem erro. A migration continua não aplicada e a função continua não
publicada.

## Integração da rodada (2026-12-20)
A revisão do ajuste 5 aprovou com dois pontos menores, tratados na integração:

1. **Recusa de vez depois de uma leitura paga** (registrado como resíduo). Com a recusa de vez (produto
   apagado no meio da conversa, P0002, ou mensalidade bloqueada no meio da conversa, 42501), a tela
   oferece só "Voltar ao começo", e o recomeço descarta os itens já lidos. Se a leitura que bastou foi a
   do Jarvas, mandar o mesmo PDF de novo cai outra vez na leitura grátis, que não basta, e a pessoa pode
   gastar mais uma pergunta paga do dia. O caso é raro (depende de alguém apagar um produto ou de a
   mensalidade vencer no meio da conversa). Para fechar, se fizer falta: no P0002, oferecer "Comparar de
   novo com o que já li", que recarrega o cadastro e refaz a comparação com os itens já lidos, sem ler o
   PDF de novo.
2. **O botão principal na pergunta de um desligado era "Religar e atualizar"** (corrigido). A nota pede
   para pensar duas vezes ("Os desligados eu pergunto um a um, porque você pode ter desligado de
   propósito."), mas a ação mais visível era religar. Agora `respostaEmDestaque` devolve "manter" quando o
   cadastrado está desligado; a ordem dos botões não muda. Prova: o teste de componente "fazer igual com
   atualizar num ligado pergunta o desligado um a um" confere que "Manter como está" é o botão principal e
   "Religar e atualizar" não é (visto falhando antes).
