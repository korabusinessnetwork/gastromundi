# Cardápio e produtos (cadastro)

Aqui você monta o cardápio da casa: produtos com preço e categoria, insumos e itens de produção para o estoque, opções de escolha (extras, sabores, qual refrigerante), combos e subprodutos. Tudo que aparece para vender no caixa e no Palm sai deste cadastro.

**Quem usa:** Administrador e Gerente. Eles têm a permissão "Cadastro de produtos" por padrão. Caixa e Garçom não veem esta tela.
**Onde fica:** menu lateral "Cadastro Produtos", endereço /app/produtos. A tela se chama "Produtos" e tem três abas: "Produtos", "Subprodutos" e "Combos". No celular (Palm), aba "Mais", botão "Cardápio".
**Computador ou celular:** o cadastro completo (criar, editar, excluir, categorias, opções, combos, subprodutos) é só no computador. No celular dá para consultar preço e pausar ou reativar um produto.

## Encontrar um produto na lista

**Para quem:** Administrador e Gerente.
**Onde:** menu "Cadastro Produtos", aba "Produtos".

1. Abra "Cadastro Produtos" no menu lateral. A aba "Produtos" já vem aberta.
2. No topo você vê quantos produtos tem ("18 cadastrados", por exemplo).
3. Para filtrar por categoria, clique no nome da categoria na fileira de botões ("Todos", "Bebidas", "Lanches"...).
4. Se tiver muitas categorias, as que não cabem ficam no botão "+ N mais ▾". Clique nele e escolha.
5. Para achar pelo nome, digite no campo "Buscar produto...". A busca não liga para acento nem maiúscula.
6. A tabela mostra: "Nome", "Categoria", "Unidade", "Preço" e "Situação". Embaixo do nome aparecem as unidades de consumo e de compra, quando o produto tem.

**Se der errado:** se aparecer "Carregando os produtos…", espere uns segundos, o sistema ainda está buscando a lista. "Nenhum produto encontrado" quer dizer que a busca não achou nada: apague o texto da busca ou volte para "Todos".

## Cadastrar um produto novo

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", botão "+ Novo Produto".

1. Clique em "+ Novo Produto". Abre a janela "Novo Produto".
2. Em "Nome *", escreva o nome como quer que apareça no caixa e na comanda (ex.: Cerveja 600ml). Até 60 letras.
3. Em "Categoria *", escolha uma categoria da lista ou crie uma nova (veja o tutorial "Escolher ou criar a categoria do produto").
4. Em "Preço (R$) *", digite o preço de venda. Tem que ser maior que zero.
5. Na parte "Unidades de medida", em "Eu estoco esse produto em", clique na unidade de estoque (ex.: un, kg, L). É obrigatório.
6. Se quiser, preencha a unidade de compra e a de consumo (veja o tutorial "Configurar as unidades de medida do produto").
7. Se o cliente escolhe alguma coisa na hora da venda (qual refrigerante, extras, sabores), monte em "Opções de escolha". Se o produto é vendido direto, deixe vazio.
8. Clique em "Cadastrar Produto".

**Se der errado:**
- "Informe o nome." Falta o nome.
- "Informe o preço." ou "Preço deve ser maior que zero." Digite um preço acima de zero.
- "Informe a categoria." Escolha uma categoria.
- "Selecione a unidade de estoque." Clique numa unidade em "Eu estoco esse produto em".
- "Para cadastrar um insumo, use o botão "+ Novo Insumo"." Você escreveu "Insumo" como categoria. Feche e use o botão certo.
- "Nenhuma unidade de estoque cadastrada." Não existe unidade criada ainda. Peça ao administrador para criar em Configurações, aba "Unidades de Medida".
- "O produto foi salvo, mas não deu para salvar as opções de escolha. Clique em salvar de novo." O produto já existe. Clique em salvar de novo, não crie outro.
**Atenção:** o cadastro do produto não tem campo de foto, descrição, código de barras nem dados fiscais. A foto e a descrição ficam no Delivery. Os dados fiscais ficam em "Gestão", "Impostos". O campo "Código de barras (EAN/QR)" existe no código, mas está desligado e não aparece na tela.

## Escolher ou criar a categoria do produto

**Para quem:** Administrador e Gerente.
**Onde:** janela "Novo Produto" ou "Editar Produto", campo "Categoria *".

1. No campo "Buscar ou criar categoria", digite as primeiras letras. A lista embaixo diminui.
2. Clique na categoria certa. Aparece "Categoria escolhida: Bebidas", por exemplo.
3. Se a categoria não existe, a última linha da lista mostra "Criar categoria "Nome"". Clique nela. Também dá para apertar Enter: ele escolhe a primeira da lista ou cria a nova.
4. Se a categoria ainda não tem tipo, aparece a pergunta ""Nome" é de que tipo?". Escolha "Comida", "Bebida", "Café", "Sobremesa" ou "Outro". Isso ajuda o Radar de oportunidades a sugerir bebida, café ou sobremesa ao garçom.

**Se der errado:** se você digitar "Insumo" ou "Produção", aparece o aviso dizendo que é uma categoria do sistema e qual botão usar. Feche a janela e use "+ Novo Insumo" ou "+ Item de Produção".
**Atenção:** a categoria criada por aqui só fica guardada enquanto algum produto estiver nela. Para criar uma categoria que fique fixa, mesmo vazia, use o botão "Categorias" (tutorial "Criar uma categoria").

## Configurar as unidades de medida do produto

**Para quem:** Administrador e Gerente.
**Onde:** janela do produto, parte "Unidades de medida".

1. "Eu estoco esse produto em": clique na unidade em que você conta o estoque (ex.: kg). Obrigatório.
2. "Unidade de compra": clique em "+ Adicionar fornecedor". Aparece um cartão "Fornecedor".
3. Para dar nome ao fornecedor, clique no lápis ("Renomear") e digite. Enter confirma.
4. Clique na unidade em que você compra (ex.: cx, fardo).
5. Na frase "Uma cx equivale a ___ kg de estoque", digite o número. A tela mostra a conferência, ex.: "✓ 1 cx → +12 kg no estoque".
6. Pode adicionar mais de um fornecedor, cada um com sua unidade. O X no cartão remove o fornecedor.
7. "Eu consumo/vendo em": clique na unidade em que você vende ou gasta (ex.: dose, fatia). Clique de novo para tirar.
8. Se a unidade de consumo for diferente da de estoque, aparece "Uma dose vendida gasta ___ L do estoque". Digite quanto sai do estoque. Vazio conta como 1.
9. Clique em "Cadastrar Produto" ou "Salvar Alterações".

**Se der errado:**
- "Informe o fator de conversão do fornecedor "Nome"." Você escolheu a unidade de compra e não digitou o número.
- "O fator de consumo deve ser um número maior que zero." Corrija o número em "vendida gasta".
- "Nenhuma unidade de compra cadastrada." ou "Nenhuma unidade de consumo cadastrada." Peça ao administrador para criar em Configurações, aba "Unidades de Medida".
**Atenção:** fornecedor com unidade escolhida mas sem número não é salvo. Fornecedor sem unidade também é ignorado ao salvar.

## Editar um produto

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", botão "Editar" na linha do produto.

1. Ache o produto na lista.
2. Clique em "Editar" no fim da linha. Abre "Editar Produto".
3. Mude o que precisar: nome, categoria, preço, unidades, opções de escolha.
4. Se o produto tem opções de escolha, espere sumir o "Carregando opções…". Enquanto isso o botão de salvar fica travado.
5. Clique em "Salvar Alterações".

**Se der errado:**
- "Não deu para carregar as opções de escolha deste produto. Feche e abra de novo para editar." Feche a janela e abra de novo. O sistema não deixa salvar nesse caso para não apagar as opções.
- "Nenhuma linha atualizada, sem permissão ou produto inexistente." Seu usuário não tem permissão de mudar produto. Peça a um gerente ou administrador.
**Atenção:** mudar o preço aqui muda o preço para as próximas vendas. O que já foi vendido não muda.

## Tirar um produto de venda e voltar a vender (computador)

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", coluna "Situação".

1. Ache o produto na lista.
2. Na coluna "Situação", o botão mostra "À venda". Clique nele.
3. O botão mostra "Salvando…" e depois "Desabilitado". A linha fica apagada.
4. Pronto: o produto some do caixa e do Palm, mas o cadastro continua salvo.
5. Para voltar a vender, clique de novo no botão. Ele volta para "À venda".

**Se der errado:** aparece uma faixa vermelha "Não deu para desabilitar "Nome". Nada foi alterado. Tente de novo." A faixa fica até você fechar no X. Tente de novo.
**Atenção:** em insumo e item de produção o botão mostra "Uso interno" em vez de "À venda". Desabilitar um deles tira o item da ficha técnica e dos avisos de estoque. Eles nunca vão ao caixa. Se o botão mostra "Acabou", o produto está ligado, mas a cozinha avisou que acabou (veja o próximo tutorial). Clicar nele desabilita de vez.

## Ver e desfazer o "Acabou" da cozinha no cadastro

**Para quem:** ver: Administrador e Gerente. O botão "Voltou" aparece só para quem tem a permissão "Cozinha (KDS)".
**Onde:** "Cadastro Produtos", aba "Produtos", e dentro da janela do produto em edição.

1. Na lista, o produto que a cozinha avisou que acabou mostra "Acabou" na coluna "Situação", em vez de "À venda".
2. Na linha aparece o quadro **"Acabou, fora da venda"**, com quem avisou e a hora (ex.: "Bea avisou às 19:40") e até quando ("Só hoje, volta sozinho amanhã" ou "Até alguém avisar que voltou").
3. Para devolver o prato à venda, clique em **"Voltou"**. O botão mostra "Salvando…" e o produto volta a "À venda".
4. O mesmo quadro aparece no alto da janela de edição do produto.

**Se der errado:** quem não tem a permissão "Cozinha (KDS)" lê "Quem tem a permissão Cozinha pode avisar que voltou" e não vê o botão.
**Atenção:** o "Acabou" é um aviso à parte, que não mexe no cadastro. Desabilitar no cadastro é a chave do dono e vale até alguém habilitar de novo. Um aviso "só hoje" volta sozinho à meia-noite, mas nunca religa um produto que o dono desabilitou. Como avisar que acabou fica no tutorial da Cozinha.

## Pausar ou reativar um produto pelo celular

**Para quem:** Administrador e Gerente. Quem tiver a permissão "Cadastro de produtos" sem ser gerente ou administrador só consulta.
**Onde:** Palm (celular), aba "Mais", botão "Cardápio".

1. No Palm, toque na aba "Mais" lá embaixo.
2. Toque em "Cardápio" ("Produtos e preços").
3. Busque em "Buscar produto…" ou toque numa categoria.
4. No cartão do produto, toque em "Pausar". Ele ganha o selo "Indisponível".
5. Para voltar, toque em "Reativar".

**Se der errado:** "Não deu para pausar "Nome". Toque de novo." Confira a internet e toque de novo.
**Atenção:** no celular não dá para criar, editar nem excluir produto. A tela avisa "Cadastre produtos no computador para eles aparecerem aqui." quando não há nada. O produto que a cozinha avisou que acabou mostra o selo "Acabou", quem avisou e até quando, e o botão "Voltou" para quem tem a permissão "Cozinha (KDS)". "Pausar" e "Acabou" são coisas diferentes: o pausado só volta com "Reativar".

## Excluir um produto

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", botão "Excluir" na linha do produto.

1. Ache o produto na lista.
2. Clique em "Excluir".
3. Aparece "Excluir produto?" com o nome. Leia o aviso: a ação não pode ser desfeita.
4. Clique em "Sim, excluir". Para desistir, "Cancelar".

**Se der errado:**
- "Este produto faz parte de um combo. Tire ele do combo antes de excluir." Abra a aba "Combos", edite o combo e tire o produto de "Outros produtos".
- "Não deu para excluir o produto. Nada foi apagado, tente de novo."
**Atenção:** se o produto for o "Produto principal" de um combo, o combo é apagado junto, sem aviso. O produto também sai de todas as opções de escolha em que estava. Na dúvida, prefira desabilitar em "Situação" em vez de excluir.

## Cadastrar um insumo

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", botão "+ Novo Insumo".

Insumo é matéria-prima (farinha, óleo, carne). Não é vendido no caixa. Serve para estoque e ficha técnica.

1. Clique em "+ Novo Insumo". Abre "Novo Insumo".
2. Em "Nome *", escreva o insumo (ex.: Farinha de trigo).
3. Não tem categoria nem preço: a categoria já é "Insumo".
4. Escolha a unidade em "Eu estoco esse produto em".
5. Se quiser, adicione fornecedor e unidade de compra, e a unidade de consumo.
6. Clique em "Cadastrar Insumo".

**Se der errado:** "Selecione a unidade de estoque." Escolha uma unidade.
**Atenção:** a receita (quanto de cada insumo vai em cada prato) é feita na Ficha Técnica, em "Gestão", "Ficha Técnica". O saldo do insumo é cuidado no menu "Estoque". Esses assuntos têm tutorial próprio.

## Cadastrar um item de produção

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", botão "+ Item de Produção".

Item de produção é um preparo da casa (ex.: molho, massa pronta) usado dentro de outros pratos.

1. Clique em "+ Item de Produção". Abre "Novo Item de Produção".
2. Em "Nome *", escreva o preparo (ex.: Molho da casa).
3. A categoria já é "Produção".
4. Em "Preço (R$) *", digite um valor maior que zero. A tela avisa: "Item de produção não aparece no caixa. Para vender, cadastre como produto."
5. Escolha a unidade de estoque e, se quiser, compra e consumo.
6. Clique em "Cadastrar Item".

**Se der errado:** "Preço deve ser maior que zero." Mesmo sem ir ao caixa, o item de produção pede um preço.
**Atenção:** item de produção não tem "Opções de escolha" e nunca aparece para vender.

## Criar uma categoria

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Produtos", botão "Categorias".

1. Clique em "Categorias". Abre a janela com todas as categorias e quantos produtos cada uma tem.
2. Lá embaixo, em "Nova Categoria", digite o nome (ex.: Bebidas). Até 40 letras.
3. Aparece a pergunta ""Bebidas" é de que tipo?". Escolha "Comida", "Bebida", "Café", "Sobremesa" ou "Outro".
4. Clique em "Adicionar". O botão só acende depois de escolher o tipo.

**Se der errado:**
- "Esta categoria já existe." Escolha outro nome.
- "Não deu para criar a categoria "Nome". Tente de novo."
- "Não deu para carregar as categorias personalizadas. Recarregue a página antes de criar, renomear ou excluir categoria." Recarregue a página (F5). Enquanto isso, criar, renomear e excluir ficam travados.
**Atenção:** "Insumo" e "Produção" têm o selo "padrão" e "Sem Categoria" tem o selo "automática". Essas três não podem ser renomeadas nem excluídas.

## Mudar o tipo de uma categoria

**Para quem:** Administrador e Gerente.
**Onde:** botão "Categorias", na linha da categoria.

1. Clique em "Categorias".
2. Na linha da categoria, use a caixinha de seleção ao lado da quantidade de produtos.
3. Escolha "Comida", "Bebida", "Café", "Sobremesa" ou "Outro". Salva na hora.

**Se der errado:** "Não deu para salvar o tipo de "Nome". Tente de novo."
**Atenção:** "Outro" tira a categoria do Radar de oportunidades. Os tipos disponíveis vêm dos grupos do estabelecimento.

## Renomear uma categoria

**Para quem:** Administrador e Gerente.
**Onde:** botão "Categorias", lápis ("Editar") na linha da categoria.

1. Clique em "Categorias".
2. Clique no lápis da categoria.
3. Digite o nome novo.
4. Clique no visto ("Confirmar") ou aperte Enter. Esc ou o X cancela.
5. Todos os produtos da categoria passam para o nome novo.

**Se der errado:**
- "Não deu para renomear "Nome". Nada foi alterado, tente de novo."
- "A categoria virou "Novo", mas N produtos continuou em "Antigo". Abra o produto e corrija a categoria." Edite esses produtos um por um.
- "A categoria virou "Novo", mas o grupo dela no Radar não foi atualizado. Confira em Configurações, Radar de oportunidades."

## Excluir uma categoria

**Para quem:** Administrador e Gerente.
**Onde:** botão "Categorias", lixeira ("Excluir") na linha da categoria.

1. Clique em "Categorias".
2. Clique na lixeira da categoria.
3. Aparece "Excluir categoria?".
4. Se a categoria tem produtos, o aviso diz que eles serão movidos para "Sem Categoria". Nenhum produto é apagado. Clique em "Mover e excluir".
5. Se está vazia, clique em "Sim, excluir".

**Se der errado:**
- "Não deu para excluir "Nome". Nada foi alterado, tente de novo."
- "N produtos continuaram em "Nome", então a categoria segue na lista. Tente de novo."
**Atenção:** depois, abra os produtos de "Sem Categoria" e coloque cada um na categoria certa.

## Criar opções de escolha num produto (extras, sabores, qual refrigerante)

**Para quem:** Administrador e Gerente.
**Onde:** janela do produto, parte "Opções de escolha". Só aparece em produto comum, não em insumo nem item de produção.

1. Abra o produto em "Editar" (ou crie um novo).
2. Em "Opções de escolha", clique em "Adicionar grupo de escolha".
3. No campo do grupo, escreva a pergunta que o caixa vai ver (ex.: Escolha o refrigerante).
4. Escolha o tipo de escolha, que já preenche tudo:
   - "Extras": cliente escolhe quantos quiser, cada um soma (bacon, cheddar, ovo).
   - "Escolha obrigatória": escolhe exatamente 1 (qual refrigerante).
   - "Sabores": 2 sabores de pizza, cobra o mais caro.
5. Escolha de onde vêm as opções:
   - "Lista de opções": você escolhe quais produtos entram. Busque em "Buscar e adicionar opção…" e clique no produto.
   - "Categoria inteira": escolha a categoria em "Selecione a categoria…". Todos os produtos ativos dela entram, inclusive os que você cadastrar depois.
6. Em cada opção da lista, preencha "Acréscimo" (quanto soma ao preço) ou deixe zerado. Nas regras de sabor o campo se chama "Preço" e vale o preço da opção. Em branco, usa o preço do cadastro.
7. Ajuste "Mínimo" e "Máximo" com os botões + e −. Baixe o máximo até "sem limite" se o cliente pode escolher à vontade. A frase embaixo diz em português como vai ficar (ex.: "Escolha 1").
8. Em "Como cobrar", escolha "Somar tudo", "Cobrar a mais cara" ou "Preço médio".
9. Para tirar uma opção, clique no X ("Remover opção"). Para tirar o grupo todo, clique na lixeira ("Remover grupo").
10. Clique em "Salvar Alterações".

**Se der errado:** "O produto foi salvo, mas não deu para salvar as opções de escolha. Clique em salvar de novo."
**Atenção:** cada opção é um produto de verdade do cadastro e baixa o próprio estoque. Insumo e item de produção não podem ser opção. Em "Categoria inteira", o botão "Escolher quais entram" transforma a categoria numa lista que você pode editar, mas aí produto novo da categoria não entra mais sozinho.

## Cadastrar produtos novos sem sair do grupo de escolha

**Para quem:** Administrador e Gerente.
**Onde:** dentro de um grupo de escolha com "Lista de opções" (no produto ou no combo).

1. No campo "Buscar e adicionar opção…", digite o nome de um produto que ainda não existe.
2. Clique em "Cadastrar "Nome" como produto novo".
3. Abre "Cadastrar produto novo". Escreva um nome por linha. Enter na última linha cria outra linha.
4. Deixe ligado "Vender também avulso, no cardápio" se o item também é vendido sozinho (ex.: lata de refrigerante). Aí preencha o preço de cada um e a "Categoria".
5. Desligue essa chave se o item só existe dentro do combo. Ele entra como Insumo, sem preço.
6. "Vai para a cozinha preparar": desligue para bebida de geladeira e itens que não passam pela produção.
7. Clique em "Cadastrar N produtos". Eles são criados e já entram no grupo.

**Se der errado:** "Não deu para cadastrar este produto. Verifique a internet e tente de novo." Os que deram certo já entraram no grupo. Só os que falharam ficam na tela para tentar de novo.
**Atenção:** a chave "Vai para a cozinha preparar" só existe aqui. No cadastro normal de produto não há essa opção.

## Desligar uma opção que acabou hoje

**Para quem:** Administrador e Gerente.
**Onde:** grupo de escolha com "Lista de opções", botão do olho na linha da opção.

1. Abra o produto (ou o combo) em edição.
2. Na opção que acabou, clique no olho. Ela fica apagada e deixa de ser oferecida no caixa.
3. O acréscimo continua salvo.
4. Clique em salvar.
5. Quando voltar a ter, clique no olho de novo e salve.

**Atenção:** se a opção é um produto do cadastro, a cozinha também pode avisar que ela acabou, tocando no item do pedido e escolhendo o produto em "O que acabou?". Aí ela sai das escolhas no caixa, no celular e no cardápio online, sem abrir o cadastro, e volta com "Voltou".

## Criar um combo

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Combos", botão "Criar Combo".

1. Clique na aba "Combos" e depois em "Criar Combo".
2. Em "Nome do combo *", escreva o nome (ex.: Combo X-Burguer Clássico).
3. Em "Produto principal", busque em "Buscar produto..." e clique no produto. É opcional no combo de montar.
4. Em "Outros produtos", busque em "Buscar e adicionar produto..." e clique para incluir (ex.: Coca Zero). Ajuste a quantidade com + e −.
5. Se quiser que um item tenha preço diferente dentro do combo, ligue "Custom" e digite em "Preço para este combo (R$)".
6. Em "Comportamento do combo", escolha:
   - "Exibir como combo": aparece como opção a mais ao lado do produto principal no caixa.
   - "Substituir produto": enquanto ativo, toma o lugar do produto principal no caixa.
7. Em "Subprodutos", busque em "Buscar e adicionar subproduto..." e clique. Só aparecem subprodutos ativos.
8. Em "O cliente escolhe", monte grupos de escolha se o cliente monta o combo (ex.: qualquer hambúrguer + qualquer refri). Funciona como no tutorial de opções de escolha.
9. Confira o "Preço total calculado". Se quiser outro valor, digite em "Preço fixo do combo". Ele é obrigatório se o combo só tem escolhas.
10. Clique em "Criar combo".

**Se der errado:**
- "Informe o nome do combo."
- "Para substituir um produto, escolha o produto principal."
- "Escolha o produto principal ou adicione ao combo produtos, subprodutos ou grupos de escolha."
- "Informe o preço do combo."
- "O combo foi salvo, mas não deu para salvar as escolhas. Clique em salvar de novo."
- "Seu usuário não pode alterar combos. Peça a um gerente ou ao administrador."
**Atenção:** combo sem produto principal aparece no caixa na categoria "Combos". Opções com acréscimo somam ao preço do combo na venda.

## Editar, ativar ou desativar um combo

**Para quem:** Administrador e Gerente.
**Onde:** aba "Combos".

1. Busque o combo em "Buscar combo...".
2. Cada cartão mostra nome, produto principal, composição, preço e o selo "Combo" ou "Substitui".
3. Para tirar o combo de venda, clique em "Ativo". Ele vira "Inativo". Clique de novo para voltar.
4. Para mudar, clique no lápis ("Editar combo"). Espere sair "Carregando o combo…", mude e clique em "Salvar alterações".

**Se der errado:**
- "Não deu para mudar a situação do combo. Tente de novo." A chave volta para onde estava.
- "Não deu para carregar a composição e as escolhas deste combo. Feche e abra de novo para editar."
- "Não deu para carregar os combos. Recarregue a página." Não crie os combos de novo, eles provavelmente existem.

## Excluir um combo

**Para quem:** Administrador e Gerente.
**Onde:** aba "Combos", lixeira ("Excluir combo") no cartão.

1. Clique na lixeira do combo.
2. Aparece "Excluir combo?". Os produtos e subprodutos do cadastro não são apagados, só o combo.
3. Clique em "Sim, excluir".

**Se der errado:** aparece a mensagem do erro em vermelho na janela. Tente de novo.

## Cadastrar um subproduto

**Para quem:** Administrador e Gerente.
**Onde:** "Cadastro Produtos", aba "Subprodutos", botão "Novo Subproduto".

Subproduto é um item que entra no combo (fritas P, molho, lata), com preço e estoque próprios.

1. Clique na aba "Subprodutos" e em "Novo Subproduto".
2. Em "Nome *", escreva o nome (ex.: Fritas P).
3. Escolha a "Categoria": "Acompanhamentos", "Bebidas", "Molhos", "Adicionais" ou "Sobremesas".
4. Escolha a "Unidade": "Unidade", "Porção", "Copo" ou "Dose".
5. Digite o "Preço unitário (R$) *".
6. Se quiser controlar estoque, ligue "Controlar estoque". Aparecem "Qtd. em estoque" e "Estoque mínimo".
7. Se você mudar a quantidade em estoque, aparece "Senha de um gerente ou admin". Digite a senha.
8. Deixe "Ativo" ligado para ele poder entrar nos combos.
9. Clique em "Criar subproduto" (ou "Liberar e criar", quando pede senha).

**Se der errado:**
- "Informe o nome." / "Preço inválido." / "Quantidade em estoque inválida." / "Estoque mínimo inválido."
- "Digite a senha de um gerente ou admin para liberar o estoque."
- "Senha incorreta. Apenas administrador ou gerente pode liberar."
- "A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo."
- "Sem internet. Confira a rede e tente de novo; se já tinha enviado, confira a lista antes de criar de novo."
- "Não deu para salvar o subproduto. Nada foi gravado, tente de novo."
**Atenção:** depois da senha, o estoque fica liberado ("Estoque liberado por Nome") até você sair da tela ou passar 15 minutos sem gravar. O botão "Bloquear" tranca na hora. Mudar só nome, preço ou mínimo não pede senha.

## Editar, ativar, desativar ou excluir um subproduto

**Para quem:** Administrador e Gerente.
**Onde:** aba "Subprodutos".

1. Filtre pela categoria nos botões ("Todos", "Acompanhamentos"...) ou digite em "Buscar...".
2. A coluna "Estoque" mostra o saldo. Com aviso amarelo, está no mínimo ou abaixo.
3. Para tirar de venda, clique em "Ativo". Vira "Inativo".
4. Para mudar, clique em "Editar", mude e clique em "Salvar alterações" (ou "Liberar e salvar", se mexeu na quantidade).
5. Para apagar, clique na lixeira ("Excluir subproduto") e depois em "Sim, excluir".

**Se der errado:**
- "Não dá para excluir": o subproduto está em algum combo. Tire ele do combo antes, ou deixe "Inativo". Clique em "Entendi".
- "Não dá para excluir agora": o sistema não conseguiu conferir os combos. Recarregue a página.
- "Não deu para desativar "Nome". Nada mudou, tente de novo."

## Saber onde ficam os dados fiscais do produto (NCM, CFOP)

**Para quem:** Administrador.
**Onde:** menu "Gestão", cartão "Impostos" (tela "Configuração Fiscal dos Itens").

1. Os dados fiscais não ficam na janela do produto.
2. Vá em "Gestão" e clique em "Impostos".
3. Clique no produto. Na aba "Identificação" ficam "NCM *", "CEST", "CFOP" e "Origem da mercadoria". As outras abas são "ICMS", "PIS / COFINS / IPI" e "Reforma 2026".

**Atenção:** o passo a passo fiscal está no tutorial da área Fiscal. A NFC-e ainda não foi emitida em produção, então esses dados ainda não foram testados numa nota de verdade.

## Perguntas comuns

- **Como faço para um produto parar de aparecer no caixa sem apagar?** Em "Cadastro Produtos", clique em "À venda" na coluna "Situação". Vira "Desabilitado". No celular, use "Pausar".
- **Apaguei um produto sem querer, dá para recuperar?** Não. Excluir é permanente. Cadastre de novo. Por isso prefira desabilitar.
- **Por que não aparece o botão "+ Novo Produto" para mim?** Só gerente e administrador cadastram. Peça a um deles.
- **Onde coloco a foto do produto?** No cadastro não tem foto. Foto e descrição ficam no Delivery, para o site de pedidos.
- **Onde coloco o código de barras?** Hoje não tem. O campo existe no sistema, mas está desligado.
- **Posso vender por quilo, com balança?** Não há venda por peso com balança. Dá só para dizer em que unidade o produto é estocado e consumido (kg, g, L).
- **Dá para mudar a ordem dos produtos no cardápio?** Não no cadastro. As categorias aparecem em ordem alfabética. A ordem do cardápio online fica no Delivery.
- **Qual a diferença entre produto, insumo e item de produção?** Produto é o que se vende. Insumo é matéria-prima, sem preço. Item de produção é um preparo da casa usado em outros pratos. Insumo e item de produção nunca vão ao caixa.
- **Excluí uma categoria, o que aconteceu com os produtos?** Foram para "Sem Categoria". Nenhum foi apagado. Abra cada um e escolha a categoria certa.
- **Por que não consigo apagar "Insumo", "Produção" ou "Sem Categoria"?** São categorias do sistema. Não podem ser renomeadas nem excluídas.
- **Como faço o cliente escolher o sabor do suco?** No produto, crie um grupo em "Opções de escolha" com "Escolha obrigatória" e coloque os sabores como opções.
- **Pizza meio a meio está cobrando duas pizzas, o que faço?** No grupo de sabores, em "Como cobrar", escolha "Cobrar a mais cara" ou "Preço médio".
- **Acabou o bacon hoje, como tiro só ele dos extras?** Abra o produto, no grupo de extras clique no olho do bacon e salve. Amanhã clique de novo. Ou peça para a cozinha avisar "Acabou, só hoje" no item com bacon: ele sai das escolhas e volta sozinho amanhã.
- **Qual a diferença entre "Acabou" e "Desabilitado"?** "Acabou" é o aviso da cozinha, por hoje ou até alguém tocar em "Voltou". "Desabilitado" é o dono tirando do cardápio no cadastro, até habilitar de novo.
- **Qual a diferença entre "Exibir como combo" e "Substituir produto"?** O primeiro mostra o combo ao lado do produto no caixa. O segundo esconde o produto e mostra só o combo enquanto ele estiver ativo.
- **Por que pede senha para salvar o subproduto?** Porque você mudou a quantidade em estoque. Isso pede a senha de um gerente ou admin.
