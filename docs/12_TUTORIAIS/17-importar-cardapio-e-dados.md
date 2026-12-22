# Importar cardápio e dados

Esta área serve para trazer o seu cardápio, seus clientes e seu estoque inicial de uma vez, sem cadastrar item por item. Dá para usar planilha (CSV ou Excel), o PDF do cardápio, e também para exportar tudo como cópia de segurança ou para levar a outra conta Kora.

**Quem usa:** Administrador. A aba "Importar / Exportar" só aparece para o cargo Administrador. O cadastro do cardápio pelo PDF com o Jarvas é para Administrador e Gerente com as permissões "Jarvas, o assistente" e "Cadastro de produtos", e abre pelo botão "Cadastrar o cardápio pelo PDF" no painel do Jarvas.
**Onde fica:** menu lateral "Configurações", aba "Importar / Exportar" (/app/configuracoes?aba=importar)
**Computador ou celular:** no computador. No celular (Palm), em "Mais", "Configurações", o item "Importar e exportar" aparece em "Melhor no computador" e abre a versão de computador.

## Baixar a planilha modelo

**Para quem:** Administrador
**Onde:** "Configurações" → aba "Importar / Exportar"

1. No menu lateral, clique em "Configurações".
2. Clique na aba "Importar / Exportar".
3. Você vê três cartões: "Produtos (cardápio)", "Clientes" e "Estoque inicial".
4. No cartão que você quer, clique em "Baixar modelo".
5. O arquivo baixa no computador: "modelo-produtos-kora.csv", "modelo-clientes-kora.csv" ou "modelo-estoque-kora.csv".
6. Abra no Excel ou no Google Planilhas. Ele já vem com duas linhas de exemplo. Apague os exemplos e coloque os seus dados.

Colunas de cada modelo:
- Produtos: nome, preco, categoria, ativo, unidade. Obrigatórias: nome, preco e categoria.
- Clientes: nome, telefone, endereco, observacoes. Obrigatórias: nome e telefone.
- Estoque: produto, quantidade, minimo. Obrigatórias: produto e quantidade.

**Se der errado:** se o Excel abrir tudo numa coluna só, salve de novo como CSV separado por ponto e vírgula. O sistema também aceita vírgula e tabulação.

## Importar produtos por planilha (CSV ou Excel)

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar" → cartão "Produtos (cardápio)"

1. Preencha a planilha modelo de produtos. Preço pode ser 24,90, 1.234,56, R$ 24,90 ou 24.90.
2. Na coluna "ativo" use sim ou não (também vale s/n, 1/0). Em branco conta como sim.
3. No cartão "Produtos (cardápio)", clique em "Importar…".
4. Escolha o arquivo .csv ou .xlsx.
5. O sistema mostra a conferência (veja o próximo tutorial). Nada é gravado ainda.
6. Se estiver tudo certo, clique em "Confirmar importação".
7. Acompanhe a barra "Gravando produtos…".
8. No fim aparece "Importação concluída: X produto(s) criado(s), Y atualizado(s)."
9. Se apareceram categorias novas, vá em "Configurações", aba "Radar de Oportunidades", e diga se cada uma é comida, bebida ou outro grupo. Assim tudo aparece certo no PDV e no Palm.

**Se der errado:**
- "Arquivo maior que 2 MB, exporte só a lista, sem outras abas." (CSV) ou "Arquivo maior que 5 MB, deixe só a aba com os dados, sem imagens." (Excel): mande um arquivo menor.
- "O arquivo tem mais de 5000 linhas, divida em partes menores.": quebre em dois arquivos.
- "Faltam colunas obrigatórias no cabeçalho: ... Baixe a planilha modelo e confira.": a primeira linha precisa ter os nomes das colunas.
- "Não consegui ler esse arquivo. É um CSV, Excel (.xlsx) ou PDF de cardápio? Baixe o modelo e compare.": o arquivo não é CSV, .xlsx ou PDF. Arquivo .xls antigo não entra, salve como .xlsx ou CSV.
**Atenção:** no Excel, o sistema lê a primeira aba que tem dados. Deixe a lista na primeira aba.
**Atenção:** o produto é reconhecido pelo nome (sem ligar para maiúscula ou acento). Se o nome já existe, o produto é atualizado, não duplicado. Produto que não está na planilha não é apagado nem desligado.

## Conferir a importação antes de gravar

**Para quem:** Administrador
**Onde:** tela de conferência que abre depois de escolher o arquivo

1. No topo aparece o nome do arquivo e "(nada foi gravado ainda)".
2. Leia os números: "novo(s)", "atualização(ões)", "já igual(is)" e, se houver, "linha(s) com erro".
3. Abaixo aparecem até 30 erros, cada um com o número da linha. Exemplos: "Linha 12: Preço precisa ser maior que zero.", "Linha 5: Categoria vazia.", "Linha 8: Nome do produto vazio.".
4. Avisos não impedem a importação. Exemplo: "\"X-Salada\" aparece mais de uma vez no arquivo, vale esta linha."
5. Aparecem alguns nomes do que vai entrar, para você bater o olho.
6. Sem erro: clique em "Confirmar importação".
7. Com erro: você pode clicar em "Cancelar", corrigir a planilha e importar de novo. Ou clicar em "Importar só as X válida(s) e corrigir o resto depois".
8. Se tudo já está cadastrado igual, o botão fica cinza com "Nada pra importar, tudo já está igual".

**Se der errado:** "Não consegui ler os produtos atuais. Tente de novo." significa que o sistema não conseguiu buscar o que você já tem. Confira a internet e tente de novo.

## Importar o cardápio a partir de um PDF

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar" → cartão "Produtos (cardápio)"

1. Clique em "Importar…" no cartão "Produtos (cardápio)".
2. Escolha o PDF do cardápio (até 10 MB).
3. Se o PDF tem texto (foi feito no computador, não é foto), o sistema lê sozinho. Ele pega o preço no fim de cada linha e usa os títulos das seções (por exemplo LANCHES, BEBIDAS) como categoria.
4. Abre a mesma conferência da planilha. Confira nomes, preços e categorias.
5. Clique em "Confirmar importação".
6. Se o PDF for uma foto ou um cardápio escaneado, o sistema avisa e oferece duas formas de leitura (próximo tutorial).

**Se der errado:** "Arquivo maior que 10 MB, envie o cardápio em texto, sem páginas de fotos." Mande só as páginas do cardápio.
**Atenção:** o sistema não aceita foto solta (JPG ou PNG). Transforme a foto do cardápio em PDF antes (por exemplo, digitalizando com o celular e salvando como PDF).
**Atenção:** a leitura de PDF lê até 40 páginas. Clientes, estoque e planilhas não aceitam PDF, só produtos.

## Ler um cardápio escaneado ou em foto

**Para quem:** Administrador
**Onde:** aparece sozinho depois de mandar um PDF sem texto em "Produtos (cardápio)"

1. O sistema mostra: "\"nome do arquivo\" parece um cardápio escaneado ou em foto".
2. Escolha uma das duas formas:
3. "Ler no navegador (grátis)": a leitura acontece no seu computador e o cardápio não sai dele. Pode demorar e erra mais em fotos tortas.
4. "Usar leitura inteligente…": mais precisa em cardápio bagunçado. O sistema pergunta: "Isso envia as imagens do seu cardápio para o Google ler. Só os itens e preços voltam pra cá. Pode confirmar?"
5. Clique em "Enviar e ler com IA" para seguir, ou em "Agora não" para voltar.
6. Acompanhe a barra ("Preparando as páginas do cardápio…", "Lendo o cardápio aqui no navegador…" ou "A IA está lendo o cardápio…").
7. No fim abre a conferência. Confira com cuidado, a leitura de foto pode errar nome ou preço.
8. Clique em "Confirmar importação".

**Se der errado:**
- "Não consegui ler esse cardápio agora. Tente o outro modo ou importe por planilha.": tente a outra forma.
- "Você atingiu o limite de leituras por IA de hoje.": são até 50 leituras por dia por estabelecimento. Tente amanhã ou use planilha.
- "Cota da IA esgotada no momento.": espere alguns minutos.
- "A leitura por IA está com um problema de configuração." ou "A leitura por IA não está disponível agora.": avise o suporte e use planilha enquanto isso.
- "Envie no máximo 10 páginas por vez.": mande menos páginas.
**Atenção:** a leitura inteligente usa a IA do Google (Gemini). Não cobra do estabelecimento e não depende do plano do Kora, mas depende de a chave do Google estar ligada no servidor, e tem limite de 50 leituras por dia. Ela lê no máximo 8 páginas do PDF.

## Importar clientes

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar" → cartão "Clientes"

1. Baixe o modelo de clientes e preencha nome e telefone (com DDD). Endereço e observações são opcionais.
2. No cartão "Clientes", clique em "Importar…".
3. Escolha o arquivo .csv ou .xlsx. PDF não é aceito aqui.
4. Confira a tela de conferência.
5. Clique em "Confirmar importação".
6. No fim aparece "Importação concluída: X cliente(s) criado(s), Y atualizado(s)."

**Se der errado:**
- "Telefone vazio, é o contato mínimo pra fiado e delivery.": todo cliente precisa de telefone.
- "Telefone \"...\" não parece válido (use DDD + número).": corrija o número.
- "Clientes não aceita PDF. Use CSV ou XLSX.": mande planilha.
**Atenção:** o cliente é reconhecido pelo telefone. Se o telefone já existe, o cadastro é atualizado e não duplica. Campo vazio na planilha não apaga o que já está cadastrado.

## Importar o estoque inicial

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar" → cartão "Estoque inicial"

1. Importe os produtos primeiro. O estoque usa o nome do produto como está no cardápio.
2. Baixe o modelo de estoque. Preencha produto, quantidade e, se quiser, o mínimo.
3. No cartão "Estoque inicial", clique em "Importar…".
4. Escolha o arquivo .csv ou .xlsx.
5. Na conferência aparece "X produto(s) com estoque a definir".
6. Clique em "Confirmar importação".
7. No fim aparece "Importação concluída: estoque definido para X produto(s)."

**Se der errado:**
- "\"Nome\" não está no cardápio, importe/cadastre os produtos antes do estoque.": o nome não bate com nenhum produto. Confira a escrita.
- "Quantidade não pode ser negativa." e "Quantidade \"...\" não é um número válido (use 10 ou 2,5).": corrija a linha.
**Atenção:** a quantidade da planilha substitui a atual, não soma. Mínimo em branco mantém o mínimo atual (ou 10, se o produto ainda não tinha estoque).

## Exportar produtos, clientes e estoque

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar"

1. No cartão que você quer, clique em "Exportar produtos", "Exportar clientes" ou "Exportar estoque".
2. O botão mostra "Exportando…" e o arquivo baixa: "produtos-kora.csv", "clientes-kora.csv" ou "estoque-kora.csv".
3. Guarde como cópia de segurança, ou use para editar muitos preços de uma vez e importar de volta.
4. O arquivo exportado entra em qualquer outra conta Kora pelo mesmo botão "Importar…".

**Se der errado:** "Não consegui exportar agora. Tente de novo."

## Trazer dados de outro sistema

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar"

1. No sistema antigo, procure o botão de exportar a lista de produtos ou clientes em planilha.
2. Importe direto no cartão certo. O Kora entende muitos nomes de coluna de outros sistemas: "Produto", "Descrição" ou "Item" viram nome; "Valor" ou "Preço de venda" viram preço; "Grupo" ou "Seção" viram categoria; "Cliente", "Celular", "Fone" ou "WhatsApp" viram nome e telefone; "Qtd", "Saldo" ou "Estoque mínimo" viram estoque.
3. Se o sistema antigo só imprime o cardápio em PDF, use o caminho do PDF.
4. Se não tem exportação nenhuma, peça a planilha ao suporte do sistema antigo, ou digite direto na planilha modelo. Ainda é bem mais rápido que cadastrar tela por tela.
5. Arquivo com acento estranho (salvo pelo Excel antigo) é corrigido sozinho.

**Atenção:** vendas antigas, histórico financeiro, fotos de produto e dados fiscais (NCM, CFOP) não são importados.

## Continuar uma importação que parou no meio

**Para quem:** Administrador
**Onde:** "Configurações" → "Importar / Exportar"

1. Se a internet cair durante a gravação, aparece: "A gravação parou no meio: ... X registro(s) já entraram, rode o mesmo arquivo de novo que o resto continua de onde parou."
2. Clique em "Importar…" de novo e escolha o mesmo arquivo.
3. Na conferência, o que já entrou aparece como "já igual(is)". Só o que faltou aparece como novo.
4. Clique em "Confirmar importação".

**Atenção:** se alguém sair do sistema no meio da gravação, ela para com "A gravação parou no meio: a importação parou porque a sessão mudou...". O que já entrou ficou certo. Entre de novo e rode o mesmo arquivo para terminar.

## Cadastrar o cardápio pelo PDF com o Jarvas

**Para quem:** Administrador ou Gerente com as permissões "Jarvas, o assistente" e "Cadastro de produtos"
**Onde:** painel do Jarvas, botão "Cadastrar o cardápio pelo PDF"

1. Abra o Jarvas (botão redondo no canto de baixo da tela, à direita) e clique em "Cadastrar o cardápio pelo PDF", logo abaixo das abas.
2. O Jarvas diz: "Mande o PDF do cardápio. Eu leio, comparo com o que você já tem e cadastro os produtos novos."
3. Clique em "Escolher o PDF do cardápio" e escolha o PDF (até 10 MB).
4. Acompanhe a barra "Lendo o PDF…". Se for foto ou escaneado, ele lê sozinho no aparelho ("Lendo as páginas aqui no aparelho").
5. Na primeira vez, ele pergunta como você organiza o cardápio (próximo tutorial).
6. Se achar produto igual ou parecido com um que já existe, ele pergunta um por um.
7. Ele grava ("Cadastrando os produtos…") e mostra o resumo, por exemplo "Pronto. Cadastrei 12 produtos novos e atualizei 3."
8. Clique em "Concluir".

**Se der errado:**
- "Esse arquivo não é um PDF. Mande o cardápio em PDF."
- "O PDF passa de 10 MB. Envie só as páginas do cardápio."
- "Não consegui abrir esse PDF. Confira se o arquivo abre no computador e tente de novo."
- "O cadastro de cardápio pelo Jarvas ainda está sendo ligado. Tente de novo mais tarde.": falta ligar a parte do banco.
- "Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.", "Seu usuário não tem a permissão Jarvas..." ou "...não tem a permissão Cadastro de produtos...": o administrador libera em "Configurações", "Usuários".
- "O plano do estabelecimento não inclui o Jarvas.": precisa do plano Completo ou Avançado.
- "O estabelecimento está bloqueado pela mensalidade.": regularize a mensalidade.
**Atenção:** o botão só aparece para quem tem as duas permissões, no plano com o Jarvas (Completo ou Avançado) e com o cadastro de produtos. Para voltar às abas "Avisos" e "Perguntar ao Jarvas", clique em "Concluir" ou no X da janela.

## Escolher o jeito de cadastrar o cardápio com o Jarvas

**Para quem:** Administrador ou Gerente (com Jarvas)
**Onde:** dentro da conversa "Cadastrar o cardápio pelo PDF"

1. Pergunta "Como você quer as categorias?": escolha "Usar as seções do PDF" (fica como no PDF, por exemplo Pizzas e Bebidas) ou "Usar as categorias que já tenho".
2. Se escolheu as que já tem, para cada seção nova ele pergunta "A seção ... do PDF entra em qual categoria?". Clique numa categoria sua ou em "Criar a categoria ...".
3. Se o cardápio tem tamanhos (P, M, G, Broto, Família etc.), ele pergunta como você cadastra: "Um produto por tamanho" (cada tamanho com seu preço) ou "Um produto com a escolha do tamanho" (o caixa escolhe o tamanho na hora).
4. Ele guarda a resposta e usa nas próximas importações. Na tela inicial aparece "Jeito de cadastrar guardado." com o resumo.
5. Para mudar, clique em "Mudar o jeito de cadastrar" antes de mandar o próximo PDF.

**Se der errado:** "Não consegui guardar o jeito de cadastrar. Na próxima importação eu pergunto de novo." A importação segue normalmente.
**Atenção:** tamanho em volume (350ml, 600ml) é tratado como produto diferente, não como tamanho.

## Resolver produtos iguais ou parecidos

**Para quem:** Administrador ou Gerente (com Jarvas)
**Onde:** dentro da conversa "Cadastrar o cardápio pelo PDF"

1. O Jarvas mostra "Produto 1 de X", com o produto "No PDF" ao lado do "Já cadastrado".
2. Leia a frase: "já está cadastrado com o mesmo nome", "tem o mesmo nome de um que você já tem, em outra categoria" ou "parece um que você já tem".
3. Escolha uma resposta:
   - "Atualizar o que já tem": fica com o preço e a categoria do PDF, o nome continua o seu.
   - "Religar e atualizar": para produto que estava desligado. Volta para o caixa e o delivery.
   - "Manter como está": não muda nada.
   - "Cadastrar como novo": cria o do PDF como outro produto.
4. Para repetir a mesma resposta nos próximos, marque "Fazer igual para os próximos" antes de clicar.
5. Alguns ele pergunta um a um mesmo assim (desligados e de mesmo nome em outra categoria), e avisa o motivo.
6. No resumo aparecem "Produtos novos", "Atualizados" (preço antes → depois), "Voltaram ao caixa e ao delivery" e "De volta ao cardápio".

**Atenção:** depois de criar categorias novas, escolha o tipo delas para o Radar de oportunidades reconhecer.

## Quando a leitura do Jarvas não fica boa

**Para quem:** Administrador ou Gerente (com Jarvas)
**Onde:** dentro da conversa "Cadastrar o cardápio pelo PDF"

1. Se ele entendeu só parte, diz "Entendi só parte do cardápio: X itens." Se não entendeu nada, diz que o PDF parece foto ou escaneado.
2. Escolha uma opção:
   - "Tentar a leitura grátis do Google": as páginas vão para o Google ler, sem usar pergunta do Jarvas.
   - "Pedir ao Jarvas para ler": usa inteligência artificial e gasta 1 das perguntas de hoje do Jarvas. Ele pede confirmação: clique em "Confirmar e usar 1 pergunta" ou "Agora não".
   - "Seguir com os X itens que entendi": os outros você cadastra depois na tela de Produtos.
   - "Escolher outro PDF".
3. Siga a conversa normalmente depois da leitura.

**Se der errado:**
- "A leitura pelo Jarvas aceita PDF de até 6 MB. Para usar, envie só as páginas do cardápio."
- "Essa leitura já usou 1 das perguntas de hoje do Jarvas.": a IA respondeu, então a pergunta foi gasta mesmo sem itens.
- "O estabelecimento já fez as X perguntas de hoje que o plano inclui. Amanhã libera de novo."
- "O cardápio é grande demais para ler de uma vez.": mande o PDF em partes.
**Atenção:** a leitura pelo Jarvas usa IA paga (Claude), por conta do Kora, e conta no limite diário de perguntas livres do plano (10 por dia no Completo, 50 no Avançado), o mesmo da conversa com o Jarvas. Se a IA não respondeu (erro ou internet), a pergunta volta.

## Desfazer uma importação feita pelo Jarvas

**Para quem:** Administrador ou Gerente (com Jarvas)
**Onde:** no resumo da importação, ou na tela inicial da janela "Cadastrar o cardápio pelo PDF"

1. No resumo, clique em "Desfazer esta importação". Ou, ao abrir a janela depois, no cartão "A última importação ... ainda pode ser desfeita até ...".
2. O Jarvas explica o que vai acontecer e pergunta.
3. Clique em "Sim, desfazer" ou "Não, manter".
4. Aguarde "Desfazendo a importação…".
5. Ele mostra o resultado, por exemplo "Importação desfeita. Os 12 produtos que entraram saíram do caixa e do delivery e ficaram desligados no cadastro."
6. Para apagar de vez, use a tela de Produtos.

**Se der errado:**
- "O prazo para desfazer esta importação acabou. Ajuste os produtos na tela de Produtos."
- "Esta importação já foi desfeita."
- "Importação não encontrada."
**Atenção:** o prazo para desfazer é de 24 horas. O Desfazer nunca apaga: os produtos novos ficam desligados e os que mudaram voltam ao que eram. Produto que alguém mudou depois da importação fica como está. A importação pela planilha não tem Desfazer.

## Importar planilhas por pasta com o importador automático

**Para quem:** suporte técnico ou dono com ajuda técnica
**Onde:** programa separado, instalado num computador (pasta bot/importador-cardapio do sistema)

1. Instale o programa no computador (precisa do Node.js, ou do arquivo .exe gerado pelo suporte).
2. Preencha o arquivo .env com o endereço do sistema e o e-mail e senha de um usuário do estabelecimento. O ideal é criar um usuário só para isso.
3. Inicie o programa.
4. Solte a planilha de produtos (.csv ou .xlsx) na pasta "entrada".
5. O programa importa sozinho e move o arquivo para "processados", ou para "erros" se falhar.

**Atenção:** só importa produtos. Clientes e estoque ficam na tela. Não é um botão do sistema, é instalação técnica. O Windows pode mostrar o aviso "Windows protegeu seu PC", porque o .exe não é assinado.

## Saber os limites e custos da importação

**Para quem:** Administrador
**Onde:** vale para "Importar / Exportar" e para o Jarvas

1. Planilha CSV: até 2 MB. Excel (.xlsx): até 5 MB. PDF: até 10 MB.
2. Até 5000 linhas por arquivo.
3. Nome de produto até 80 letras, categoria até 40. O resto é cortado.
4. Planilha, PDF com texto e "Ler no navegador (grátis)": não usam IA e não custam nada.
5. "Leitura inteligente" e "leitura grátis do Google": usam a IA do Google, até 8 páginas por vez e até 50 leituras por dia por estabelecimento. Não dependem do plano.
6. "Pedir ao Jarvas para ler": IA paga pelo Kora, gasta 1 pergunta livre do dia (10 no Completo, 50 no Avançado), PDF até 6 MB, só no plano com o Jarvas.

## Perguntas comuns

- **Importei a mesma planilha duas vezes, duplicou?** Não. O produto é reconhecido pelo nome e o cliente pelo telefone. O que já existe é atualizado.
- **Tirei um produto da planilha, ele some do sistema?** Não. A importação só cria e atualiza, nunca apaga nem desliga.
- **Posso mandar a foto do cardápio tirada no celular?** Só em PDF. Transforme a foto em PDF e mande pelo cartão "Produtos (cardápio)".
- **A leitura de foto errou alguns preços, e agora?** Confira na tela de conferência antes de gravar. Se já gravou, corrija na tela de Produtos ou exporte, ajuste a planilha e importe de novo.
- **Por que não vejo a aba "Importar / Exportar"?** Ela só aparece para o cargo Administrador.
- **Gerente pode importar?** Pela planilha, não. Pelo Jarvas, sim: no painel do Jarvas, botão "Cadastrar o cardápio pelo PDF", com as permissões "Jarvas, o assistente" e "Cadastro de produtos".
- **Dá para importar pelo celular?** Não. No Palm o item leva para a versão de computador.
- **Tem que pagar para usar a leitura por IA?** A leitura do Google não cobra do estabelecimento e não depende do plano. A leitura pelo Jarvas é paga pelo Kora e gasta 1 pergunta livre do dia do plano.
- **Minha planilha tem erro em algumas linhas, perco tudo?** Não. Você pode clicar em "Importar só as X válida(s) e corrigir o resto depois".
- **O estoque da planilha soma com o que já tenho?** Não. Ele substitui pela quantidade da planilha.
- **Importei o estoque e deu "não está no cardápio".** O nome do produto precisa ser igual ao do cardápio. Importe os produtos primeiro.
- **Categoria nova não aparece certa no PDV, por quê?** Diga o grupo dela em "Configurações", aba "Radar de Oportunidades".
- **Como faço backup dos meus dados?** Use "Exportar produtos", "Exportar clientes" e "Exportar estoque". O arquivo volta para qualquer conta Kora.
- **Consigo desfazer uma importação?** Só a feita pelo Jarvas, em até 24 horas. A da planilha não tem desfazer.
- **Dá para trazer as vendas do sistema antigo?** Não. Só cardápio, clientes e estoque inicial.
