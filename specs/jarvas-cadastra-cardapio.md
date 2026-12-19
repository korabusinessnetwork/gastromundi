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
  categoria), "Atualizar o que já tem", "Manter como está", "Cadastrar como novo" e "Fazer igual para os
  próximos".
- **Os novos entram direto** e o **resumo** diz o que entrou, o que mudou e o que ficou, as categorias
  novas, e traz o **"Desfazer esta importação"** com o prazo ("Pode desfazer até amanhã às 14:10"). A tela
  inicial também oferece desfazer a última importação enquanto ela está no prazo.
- **Permissão Jarvas** nova em `src/constants/roles.js`, com rótulo ("Jarvas, o assistente") e descrição na
  tela de permissões de Usuários (a matriz por cargo e o acesso por funcionário listam as chaves de
  `PERMISSION_KEYS`); ligada por padrão para admin e gerente, desligada para caixa e garçom.
- **No banco** (migration `20270218_jarvas_importacao_de_cardapio.sql`): o jeito de cadastrar de cada
  estabelecimento, o registro de cada importação para o Desfazer, e as funções que gravam conferindo cargo,
  cadastro ativo, permissão Jarvas, plano com o Jarvas e mensalidade.
- **Função de borda nova** `jarvas-ler-cardapio`: a leitura pelo Claude, no servidor.

Por que a tela é intuitiva: a próxima ação é sempre um botão grande com o que ele faz escrito nele, e a
linha de ajuda embaixo diz a consequência; cada pergunta aparece sozinha, na fala do Jarvas, no mesmo lugar;
o que custa (a pergunta do dia) é dito antes e só acontece com confirmação, com "Agora não" ao lado; a
comparação mostra os dois produtos lado a lado, com o do PDF em destaque, e diz "Produto 2 de 7" para a
pessoa saber quanto falta; e nada fica sem volta: o resumo traz o Desfazer e o prazo dele, e desfazer pede
confirmação dizendo o que vai sumir e o que vai voltar. Estados sempre visíveis: abrindo, lendo (barra),
gravando, sem acesso (com o motivo e onde liberar), ainda sendo ligado (banco sem a migration), erro (com
"Tentar de novo"), nada a mudar, resumo e desfeita.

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
     servidor.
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
  - **Idêntico não pergunta**: mesmo nome (chave), mesmo preço e mesma categoria entram no resumo como "já
    estavam cadastrados iguais". Igual de nome com preço ou categoria diferente pergunta, e não oferece
    "Cadastrar como novo" (nasceria um segundo produto com o mesmo nome, o que quebra a regra do importador
    de um nome por estabelecimento); com "Fazer igual para os próximos" em "Cadastrar como novo", o igual de
    nome fica como está.
  - **"Atualizar o que já tem" troca o preço e a categoria; o nome continua o do estabelecimento.** O nome
    curto do botão do PDV, os relatórios e as fichas técnicas usam o nome cadastrado; a pessoa que quer o
    nome do PDF escolhe "Cadastrar como novo". Atualizar o que não muda nada (mesmo preço e categoria) não
    grava, e conta como igual. O mesmo cadastrado atualizado por dois itens do PDF entra uma vez, com a
    última resposta.
  - **Repetido no PDF** (mesma chave duas vezes, por exemplo em duas seções) entra uma vez, a primeira, e o
    resumo conta.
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
    mensalidade); o PDF; a chave; só então a pergunta do dia; e só então a chamada paga. Se a leitura não
    chega, a pergunta volta (`jarvas_devolver_pergunta`, com a chave de servidor). Sem a migration no banco,
    a função recusa (falha fechada): não gasta pergunta paga sem saber se a pessoa pode.
  - **O prazo do Desfazer é de 24 horas** (`PRAZO_PARA_DESFAZER_HORAS`, o mesmo número no banco e na tela).
    Cobre quem importa num dia e confere na abertura do seguinte; depois disso os produtos já estão em
    operação (estoque, fichas, combos, fotos), e desfazer às cegas apagaria o que a pessoa construiu em cima
    deles. Passado o prazo, o ajuste é na tela de Produtos. Desfaz uma vez só.
  - **Produto criado que já foi usado não é apagado no Desfazer: fica cadastrado e desligado.** "Usado" é:
    vendido (`venda_itens`), numa comanda aberta (`pending`), num pedido do delivery, com entrada de estoque,
    numa nota de entrada, num combo (principal ou item), ou como opção de um produto que não é desta
    importação. Apagar o vendido deixaria a venda sem o produto (a chave da venda vira nula) e o histórico
    perderia a ligação; desligado, ele sai do caixa e do delivery e o histórico fica. A linha do delivery
    criada sozinha quando o produto nasce (publicação automática) não conta como uso. Uma referência que a
    lista não conhece e impede apagar também deixa o produto desligado.
  - **O atualizado volta ao preço e à categoria de antes só se ninguém mudou depois** (o preço e a categoria
    de agora ainda são os que a importação gravou). Se alguém mudou, fica como está, e a frase diz.
  - **Uma importação ou um desfazer por vez no estabelecimento**: trava da transação
    (`pg_advisory_xact_lock` com a chave do estabelecimento), o molde das travas de 20270207 e 20270214. A
    loja B não espera a loja A.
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
  - **O cadastro é lido de novo a cada PDF** (a comparação precisa do que existe agora). Se essa leitura
    falha, a conversa para com "Não consegui ler os produtos que você já tem", em vez de seguir sem
    comparar (o que cadastraria tudo como novo).
  - **Guardar o jeito de cadastrar que falha não trava a importação**: a conversa segue e avisa "Na próxima
    importação eu pergunto de novo".

## 4. Arquivos
- Motor (regras puras com teste): `src/features/importacao/regras/semelhanca.js`,
  `leituraDoCardapio.js`, `planoDoCardapio.js`; `ocrTesseract.js` (a função `pdfParaLinhasOCR`).
- Dados: `src/features/importacao/dados/cardapioPeloJarvas.js` (funções do banco);
  `src/features/jarvas/dados/leituraPeloJarvas.js` (a função de borda).
- Jarvas: `src/features/jarvas/regras/acessoAoCardapio.js`, `conversaDoCardapio.js`;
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
4. "Fazer igual para os próximos" responde todos os que faltam. Prova: "fazer igual para os próximos
   responde todos de uma vez" (componente) e "fazer igual para os próximos responde todas as que faltam"
   (plano).
5. Tudo igual ao cadastrado não grava nada e diz por quê. Prova: "tudo já cadastrado igual" (componente);
   `fraseDoResumo` (conversa).
6. A leitura grátis vem primeiro: PDF de texto não chama OCR nem IA; o escaneado vai para o OCR sozinho; a
   leitura grátis do Google é oferecida antes de gastar pergunta. Prova: "manda o PDF..." (sem OCR nem
   Jarvas), "PDF escaneado: lê sozinho no aparelho, sem perguntar", "a leitura grátis do Google é a
   próxima..." (componente).
7. O Jarvas só lê depois de a pessoa confirmar que conta uma pergunta; "Agora não" não gasta; a falha mostra
   o motivo e deixa tentar de novo. Prova: "leitura confusa: oferece o Google e o Jarvas, e o Jarvas só lê
   depois de confirmar a pergunta", "agora não volta às opções sem gastar a pergunta", "a leitura pelo
   Jarvas que falha mostra o motivo..." (componente). Mutação conferida: pular a confirmação reprova 3
   testes.
8. A função de borda usa o Claude Haiku 5.5 com o PDF como documento e saída estruturada, confere quem
   chama, o acesso no banco e o PDF antes de contar a pergunta, conta antes de chamar a IA, devolve a
   pergunta quando a leitura não chega, falha fechado sem a migration, e não põe a chave em log. Prova:
   `src/features/jarvas/regras/leituraPeloJarvas.test.js` (regras e a ordem lida no `index.ts`). Nenhuma
   chamada de verdade sai dos testes.
9. O jeito de cadastrar é perguntado com botões na primeira vez (categorias, tamanhos, a seção sem destino),
   guardado por estabelecimento e usado nas próximas; dá para mudar. Prova: os três testes de "o jeito de
   cadastrar, perguntado na primeira vez" (componente); bloco 10 do cenário 109 (guardar, trocar, recusar o
   desconhecido, a loja B não vê o da loja A).
10. Tamanhos: a linha com o preço de cada tamanho vira um item por tamanho; "um produto por tamanho" cria
    cada um; "um produto com a escolha do tamanho" cria também o principal com o menor preço e o grupo
    Tamanho com os acréscimos. Prova: `leituraDoCardapio.test.js` ("separarTamanhosNaLinha",
    "separarTamanho"); `planoDoCardapio.test.js` ("aplicarMetodo", "montarGravacao"); bloco 9 do cenário 109
    (o grupo gravado como o cadastro de grupos grava, e desfeito junto).
11. Desfazer, dentro de 24 horas e uma vez só: apaga os criados que ninguém usou, desliga os usados, volta os
    atualizados que ninguém mudou e deixa os mudados. Prova: blocos 2, 3 e 4 do cenário 109; "manda o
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
    sem a migration...", "recusa o arquivo que não é PDF...", "a gravação recusada mostra o motivo e deixa
    tentar de novo"); "nenhuma frase tem travessão" (conversa e acesso); `travessaoGuard.test.js`,
    `emojiGuard.test.js`, `botaoSoIconeGuard.test.js` e `inlineStyleGuard.test.js` na suíte.
18. A aba Importar e Exportar não muda. Prova: "não muda o que a aba Importar e Exportar lê"
    (`leituraDoCardapio.test.js`); `pdfCardapio.test.js` e os testes da aba continuam passando.

## 6. Edge cases
- **Cardápio em colunas** (o preço longe do nome): a leitura fica confusa e a conversa oferece o Google e o
  Jarvas; dá para seguir com o que foi entendido.
- **PDF escaneado de foto torta**: o OCR erra nomes; mais de 20% de nomes estranhos deixa a leitura confusa.
- **PDF maior que 6 MB** para o Jarvas: recusado no aparelho, sem gastar pergunta ("Envie só as páginas do
  cardápio"); a leitura grátis aceita até 10 MB.
- **O mesmo produto em duas seções do PDF**: entra uma vez (a primeira); o resumo conta.
- **Dois itens do PDF parecidos com o mesmo cadastrado**: são duas perguntas; se as duas atualizarem, vale a
  última.
- **"Coca" sozinha e "Coca-Cola lata 350ml"**: parecido (a pergunta custa um toque).
- **Duas pessoas importando ao mesmo tempo no mesmo estabelecimento**: uma espera a outra (a trava); a
  segunda compara com o cadastro lido quando ela mandou o PDF, então pode criar um produto que a primeira
  acabou de criar. O Desfazer de cada uma resolve.
- **Produto vendido entre a importação e o Desfazer**: fica, desligado; a venda continua apontando para ele.
- **Preço editado na tela de Produtos depois da importação**: o Desfazer não volta esse produto e diz que
  ele foi mudado depois.
- **Produto criado e apagado à mão antes do Desfazer**: contado como "já tinha sido apagado".
- **Categoria nova sem o tipo do Radar**: o resumo diz onde escolher.
- **A pessoa fecha o painel no meio da conversa**: nada é gravado antes do fim; o que já foi guardado é só o
  jeito de cadastrar (se ela respondeu as perguntas).
- **A pessoa fecha o painel depois de gravar**: ao abrir de novo, a tela inicial oferece desfazer a última
  importação, enquanto ela está no prazo.
- **Limite de perguntas do dia esgotado**: a leitura pelo Jarvas mostra a frase do limite e a pessoa segue
  com o que foi entendido, ou tenta a leitura do Google.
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
   envio do PDF.
4. **Conferência em produção, só lendo**: as duas tabelas com RLS e as duas regras; `has_function_privilege`
   das cinco funções (nenhuma para `anon`, a de quem cadastra nenhuma para `authenticated`); e o vigia sem
   diferença.
5. **A rodada 217 liga o botão no painel** (seção 8).

## 8. Como ligar no painel do Jarvas (rodada 217)
```jsx
import ImportarCardapio from "@/features/jarvas/desktop/ImportarCardapio";
import { acessoAoCadastroDeCardapio } from "@/features/jarvas/regras/acessoAoCardapio";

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
  nele é da rodada 217.
- **O cadastro lido no começo** pode ficar velho se outra pessoa cadastrar enquanto a conversa está aberta
  (ver os edge cases); o Desfazer cobre.
- **A leitura pelo Jarvas manda o PDF inteiro**: um cardápio com muitas páginas de fotos gasta mais tokens
  sem ajudar; mandar só as páginas que a leitura grátis não entendeu é uma otimização futura.
