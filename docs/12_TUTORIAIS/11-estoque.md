# Estoque

A área de Estoque mostra quanto tem de cada produto e insumo, recebe a entrada de mercadoria, corrige o saldo com a senha de um gerente ou administrador e avisa quando algo está acabando. A venda desconta o estoque sozinha, sem ninguém precisar mexer.

**Quem usa:** Gerente e Administrador (já vêm com a permissão "Estoque"). O cargo Caixa pode ganhar a permissão "Estoque" em Configurações, Usuários. Garçom não mexe no estoque. Para liberar entrada e ajuste, sempre é preciso a senha de um gerente ou administrador que tenha a permissão "Estoque".
**Onde fica:** menu lateral "Estoque" (/app/estoque). Notas de compra e ficha técnica ficam em "Gestão" (/app/admin). Unidades de medida e planilha de estoque ficam em "Configurações". No celular: Palm, aba "Mais", cartão "Estoque".
**Computador ou celular:** a tela completa (entrada, ajuste, mínimo) é do computador. No celular tem a lista com alertas e a contagem (inventário).

Atenção: o módulo Estoque faz parte dos planos Simples, Médio, Alto e Avançado. No plano Básico o item "Estoque" aparece no menu bloqueado, como convite para mudar de plano.

## Abrir a tela de Estoque e entender os números

**Para quem:** Gerente, Administrador, ou Caixa com a permissão "Estoque".
**Onde:** menu lateral "Estoque".

1. Clique em "Estoque" no menu lateral. O título da tela é **Estoque**, com o texto "Controle de quantidade dos produtos".
2. No topo aparecem três cartões: **Produtos com estoque** (quantos têm saldo acima de zero), **Sem estoque** (quantos zeraram) e **Estoque baixo** (quantos estão no mínimo ou abaixo).
3. Use o campo "Buscar produto..." para achar um item. Pode digitar sem acento: "acai" acha "Açaí".
4. Para ver uma categoria só, clique no botão da categoria. "Todos" volta a lista inteira. Com muitas categorias, use o menu de categorias, que mostra todas com busca.
5. Clique no nome de uma coluna ("Produto", "Categoria", "Preço", "Saldo") para ordenar. Clique de novo para inverter.
6. Na coluna **Saldo** cada linha mostra a quantidade, a unidade de estoque e a situação: **OK**, **Baixo**, **Sem estoque** ou **Não controla**. Linhas no mínimo ou abaixo ficam destacadas.
7. Se o produto vende numa unidade diferente da de estoque, aparece embaixo quanto isso dá na unidade de venda (por exemplo "≈ 40 porções").

**Se der errado:** "Carregando o estoque…" fica na tela enquanto os dados chegam. "Nenhum produto encontrado" quer dizer que a busca ou a categoria escolhida não tem itens; limpe a busca ou clique em "Todos".
**Atenção:** produto que nunca teve entrada, contagem nem venda aparece como **Não controla**, com um traço no saldo. Ele não entra nos cartões de alerta.

## Liberar e bloquear a entrada de estoque com a senha

**Para quem:** quem abre a tela de Estoque. A senha tem que ser de um Gerente ou Administrador com a permissão "Estoque".
**Onde:** tela "Estoque", botão no canto de cima.

1. Clique no botão **Registrar entrada (pede senha)**. Também dá para clicar no cadeado de qualquer linha, na coluna **Entrada**.
2. Abre a janela **Liberar Entrada de Estoque**. Peça para o gerente ou administrador digitar a senha de login dele no campo "Senha". O olho ao lado mostra ou esconde o que foi digitado.
3. Clique em **Liberar** (ou aperte Enter).
4. Liberado, o botão de cima passa a mostrar **Liberado por** e o nome de quem deu a senha, seguido de **Bloquear**. A coluna **Entrada** abre os campos de cada produto.
5. Quando terminar, clique no botão de cima (**Liberado por ... · Bloquear**) para fechar de novo.

**Se der errado:**
- "Senha incorreta. Apenas administrador ou gerente pode liberar." A senha está errada, ou é de alguém sem a permissão "Estoque". Confira e digite de novo.
- "Muitas tentativas de senha. Aguarde um minuto e tente novamente." Espere um minuto.
- "Não foi possível conferir a senha agora. Tente de novo em instantes." Problema de conexão ou do sistema; tente de novo.
- "Sem internet. Dar entrada e ajustar o estoque precisam de conexão, confira a rede e tente de novo."
- "A liberação do estoque venceu depois de 15 minutos sem gravar. Para continuar, digite a senha de novo."
- "Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários."
**Atenção:** a liberação vale até clicar em Bloquear, sair da tela ou passar 15 minutos sem gravar nada. Cada gravação renova os 15 minutos. Mesmo o gerente ou administrador logado precisa digitar a senha. O sistema guarda quem ajustou e quem liberou.

## Dar entrada de mercadoria pela unidade de compra

**Para quem:** quem abre a tela de Estoque, com a entrada liberada pela senha.
**Onde:** tela "Estoque", coluna **Entrada**. Vale para produtos que têm "Unidade de compra" cadastrada (por exemplo fardo, caixa).

1. Libere a entrada com a senha (tutorial acima).
2. Ache o produto na lista.
3. Na coluna **Entrada** aparecem abas, uma para cada unidade de compra (por exemplo "CX") e uma com a unidade de estoque (por exemplo "un"). Escolha a aba da unidade em que a mercadoria chegou.
4. Digite a quantidade que chegou. Exemplo: chegaram 2 caixas, digite 2 na aba "CX".
5. Embaixo aparece a conta já convertida, por exemplo "= 24 un".
6. Clique em **+ Adicionar** (ou aperte Enter). O saldo soma o que entrou e o campo limpa.

**Se der errado:**
- "A entrada de [produto] ficou em 0 depois da conversão. Confira a unidade de compra do produto e a quantidade digitada." O fator da unidade de compra está vazio ou errado no cadastro do produto. Corrija em "Cadastro Produtos".
- "Não foi possível salvar a entrada de [produto]. Confira a conexão e tente de novo." O número digitado continua no campo; tente de novo.
- "A quantidade passa de 1 bilhão, confira o número digitado."
- "O sistema está bloqueado pela mensalidade, e o estoque só pode ser ajustado depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura."
**Atenção:** a entrada só soma. Ela não registra fornecedor, preço nem nota. Para guardar a nota de compra, use "Notas de Entrada" em Gestão.

## Ajustar o saldo de um produto

**Para quem:** quem abre a tela de Estoque, com a entrada liberada pela senha.
**Onde:** tela "Estoque", coluna **Entrada**. Vale para produtos sem unidade de compra cadastrada.

1. Libere a entrada com a senha.
2. Ache o produto. A coluna **Entrada** mostra um botão "−", um campo com o saldo atual e um botão "+".
3. Para somar ou tirar 1, clique em "+" ou "−". Grava na hora.
4. Para trocar o saldo por outro número, clique no campo, apague e digite o saldo certo. A gravação acontece quando você sai do campo ou aperta Enter.
5. Confira o número na coluna **Saldo**.

**Se der errado:** "Não foi possível salvar o saldo de [produto]. Confira a conexão e tente de novo." O número volta ao que era e o aviso fica no topo da tela; feche com o "×".
**Atenção:** apagar o campo e sair não zera o estoque, ele volta ao saldo de antes. Para zerar, digite 0. Produto com unidade de compra cadastrada só tem **+ Adicionar** no computador, não tem como baixar o saldo nessa tela; para corrigir para menos, use a contagem pelo celular.

## Registrar uma perda ou quebra

**Para quem:** quem abre a tela de Estoque, com a senha de um gerente ou administrador.
**Onde:** tela "Estoque" no computador, ou "Iniciar contagem" no celular.

1. Conte o que sobrou de verdade do produto.
2. No computador, libere a entrada com a senha e digite o saldo novo no campo da coluna **Entrada** (ou use "−" para tirar uma unidade por vez).
3. Se o produto tem unidade de compra, faça pelo celular: Palm, aba "Mais", "Estoque", **Iniciar contagem**, digite a quantidade contada e grave (veja "Fazer a contagem do estoque pelo celular").

**Atenção:** não existe um botão próprio de "perda" nem campo de motivo. A perda vira um ajuste de saldo. O sistema guarda quem ajustou, quem liberou, o saldo antes e depois, mas não o motivo. Anote o motivo por fora, se precisar.

## Definir o estoque mínimo de um produto

**Para quem:** quem abre a tela de Estoque. Não precisa de senha.
**Onde:** tela "Estoque", coluna **Saldo**, campo "mín:".

1. Ache o produto na lista.
2. Na coluna **Saldo**, embaixo da situação, tem o campo **mín:**.
3. Digite a quantidade mínima que você quer ter sempre (na unidade de estoque).
4. Saia do campo ou aperte Enter para gravar.
5. Quando o saldo ficar igual ou abaixo desse número, a linha muda para **Baixo** e entra no cartão **Estoque baixo**.

**Se der errado:** "Não foi possível salvar o mínimo de [produto]. Confira a conexão e tente de novo."
**Atenção:** produto sem mínimo cadastrado usa 10 como mínimo. Apagar o campo não desliga o alerta, ele volta ao valor de antes.

## Fazer a contagem do estoque pelo celular (inventário)

**Para quem:** Gerente, Administrador, ou Caixa com a permissão "Estoque", com a senha de um gerente ou administrador.
**Onde:** celular, Palm, aba "Mais", cartão "Estoque".

1. Abra o Palm, toque em "Mais" e depois em "Estoque".
2. A lista mostra cada item com a quantidade e uma etiqueta: **Ruptura** (acabou), **Baixo**, **Ok** ou **Não controla**. Os que precisam de atenção vêm primeiro. No topo aparece o total de itens e de alertas.
3. Toque em **Iniciar contagem**.
4. Aparece **Liberar a contagem**. O gerente ou administrador digita a senha em "Senha do gerente ou admin" e toca em **Liberar**.
5. Em cada item aparece "atual:" e um campo. Digite a quantidade que você contou na prateleira. Só preencha os itens que contou. A diferença aparece embaixo (por exemplo "-2 un"). Item que não controlava mostra "passa a controlar".
6. Use "Buscar item ou SKU…" para achar itens rápido.
7. Toque em **Revisar ajustes**. Aparecem só os itens com diferença, com "Estoque atual", "Contado" e "Diferença".
8. Se estiver certo, toque em **Confirmar e gravar**. Para corrigir algo, toque em **Voltar**.
9. No fim aparece "Contagem gravada: X itens ajustados." e a liberação acaba sozinha.

**Se der errado:**
- "Não foi possível gravar X itens: [nomes]. Confira a conexão e tente de novo." Só os itens que falharam ficam na revisão; toque em **Confirmar e gravar** de novo.
- Se a liberação vencer no meio, a tela pede a senha de novo e grava o que faltou, sem perder o que foi contado.
**Atenção:** a contagem compara com o saldo do momento em que você tocou em **Iniciar contagem**. Vendas feitas durante a contagem não mudam a diferença na tela. Contar e gravar precisa de internet.

## Cadastrar um insumo

**Para quem:** Gerente e Administrador (com a permissão "Cadastro de produtos").
**Onde:** menu lateral "Cadastro Produtos", aba "Produtos".

1. Abra "Cadastro Produtos".
2. Clique em **+ Novo Insumo**.
3. Preencha **Nome** (por exemplo "Farinha de trigo"). Insumo não tem preço nem categoria para escolher, a categoria é sempre "Insumo".
4. Em **Unidades de medida**, escolha em "Eu estoco esse produto em" a unidade de estoque (por exemplo kg).
5. Se quiser dar entrada por caixa ou fardo, configure a unidade de compra (tutorial seguinte).
6. Salve.
7. O insumo passa a aparecer na tela de Estoque. Dê a primeira entrada ou faça a contagem para ele começar a ser controlado.

**Atenção:** insumo não aparece no caixa nem no delivery. Ele não é descontado sozinho quando você vende um prato (veja "Entender a baixa automática na venda").

## Configurar as unidades de medida de um produto

**Para quem:** Gerente e Administrador.
**Onde:** "Cadastro Produtos", abrir o produto ou insumo, seção **Unidades de medida**.

1. Abra o produto (ou crie um novo).
2. Em **Eu estoco esse produto em**, escolha a unidade em que o saldo é contado (por exemplo "un", "kg", "L").
3. Em **Unidade de compra**, clique em **+ Adicionar fornecedor**. Use o lápis para dar o nome do fornecedor.
4. Escolha a unidade de compra (por exemplo "CX") e preencha a frase "Uma CX equivale a [número] un de estoque". Aparece a confirmação "✓ 1 CX → +12 un no estoque".
5. Pode adicionar mais de um fornecedor, cada um com a sua unidade e fator.
6. Em **Eu consumo/vendo em**, escolha a unidade de venda, se for diferente (por exemplo "dose"). Preencha "Uma dose vendida gasta [número] L do estoque". Aparece "✓ 1 dose vendida → −0,05 L no estoque".
7. Salve o produto.

**Se der errado:** se não aparece nenhuma unidade para escolher ("Nenhuma unidade de estoque cadastrada."), o administrador precisa cadastrar as unidades em Configurações.
**Atenção:** sem o fator de venda, cada unidade vendida desconta 1 da unidade de estoque.

## Cadastrar ou remover unidades de medida

**Para quem:** Administrador. Quem tem acesso a Configurações e não é administrador só vê a lista.
**Onde:** menu "Configurações", aba **Unidades de Medida**. No celular: Palm, "Mais", "Configurações", "Unidades de medida".

1. A tela tem três grupos: **Unidade de estoque**, **Unidade de compra** e **Unidade de consumo**.
2. Para adicionar, no grupo certo digite a abreviação em "abrev." (por exemplo "cx") e o nome em "Nome completo" (por exemplo "Caixa").
3. Clique em **Adicionar**.
4. Para remover, clique no "×" ao lado da unidade. A janela **Excluir unidade** mostra quantos produtos vão ficar sem essa unidade.
5. Confirme em **Sim, excluir**.

**Se der errado:** "Não deu para adicionar a unidade. Tente de novo." / "Não deu para verificar quais produtos usam esta unidade. Tente de novo antes de excluir."
**Atenção:** excluir não pode ser desfeito. Os produtos que usavam a unidade ficam sem ela e precisam ser ajustados no cadastro.

## Montar a ficha técnica de um prato

**Para quem:** Administrador (a tela "Gestão" pede a permissão "Configurações").
**Onde:** menu lateral "Gestão", cartão **Ficha Técnica**.

1. Abra "Gestão" e clique em **Ficha Técnica**.
2. Clique em **Nova Ficha**.
3. Em **Produto vinculado \***, busque e escolha o prato. A categoria é preenchida sozinha.
4. Em **Rendimento**, diga quantas porções a receita rende.
5. No painel **Itens do Estoque**, à direita, busque os ingredientes e clique para adicionar. Use **Filtro** para ver só uma categoria (por exemplo "Insumo"). Para um ingrediente que não está cadastrado, use **Adicionar manualmente**.
6. Em cada ingrediente preencha a quantidade ("Qtd"), a unidade ("Un") e o custo por unidade ("R$/un"). O ingrediente escolhido do estoque já vem com o custo da última compra por nota, e embaixo da linha aparece "Última compra em [data]: R$ ... por [unidade].". Pode trocar o custo se quiser.
7. Embaixo aparece **Custo total** e **Por porção**.
8. Se quiser, escreva o **Modo de preparo**.
9. Salve. O cartão da ficha mostra rendimento, custo por porção e, em cada ingrediente, o necessário e o que tem **Em estoque**.

**Se der errado:**
- "Não deu para salvar. A alteração não foi gravada, tente de novo." A janela fica aberta com o que você digitou.
- "Não deu para buscar a última compra. Digite o custo."
- "... O sistema não sabe converter, digite o custo de 1 [unidade]." → a unidade da ficha não converte com certeza para a do estoque (ex.: fatia e quilo). Digite o custo.
- "... por isso o custo não veio preenchido." → o fator de conversão da nota não combina com a unidade do estoque. Confira a nota e digite o custo.
- "Nada foi salvo: este cadastro foi mudado em outro aparelho enquanto você editava..." → cancele e abra de novo para ver como ficou.
**Atenção:** a ficha técnica hoje serve para custo e margem (relatórios e painel). Ela NÃO desconta os ingredientes do estoque quando o prato é vendido. O custo segue a última compra por nota, não a média.

## Importar uma nota de compra pelo XML

**Para quem:** Administrador (a tela "Gestão" pede a permissão "Configurações").
**Onde:** menu lateral "Gestão", cartão **Notas de Entrada**.

1. Abra "Gestão" e clique em **Notas de Entrada**.
2. Clique em **Importar XML**.
3. Passo **Upload**: arraste o arquivo XML da NF-e para o quadro ou clique para escolher. Só aceita arquivo .xml.
4. Passo **Cabeçalho**: confira fornecedor, CNPJ, número, série, data e valor. Se o fornecedor não estiver cadastrado, aparece **Fornecedor não cadastrado**; clique em **Sim, cadastrar** para salvar ou em **Ignorar**.
5. Clique em **Continuar →**. O sistema confere se a nota já foi importada.
6. Passo **Vínculos**: para cada item da nota, em "Buscar produto..." digite o nome e escolha o produto do sistema. Item sem vínculo é ignorado e não entra no estoque.
7. Confira a coluna **Fator**. Se a unidade da nota é igual à de estoque, aparece "1 (auto)". Se é diferente (por exemplo nota em caixa e estoque em unidade), digite quantas unidades de estoque vêm em 1 unidade da nota. A **Qtd Convertida** mostra o que vai entrar.
8. Clique em **Ver Preview →**.
9. Passo **Confirmar**: confira "Total de itens", "Vinculados", "Ignorados" e a lista **Entradas que serão criadas**.
10. Clique em **✓ Confirmar Importação**.
11. Aparece "Nota importada com sucesso!" com quantos produtos foram atualizados no estoque.

**Se der errado:**
- "Apenas arquivos .xml são aceitos."
- **Nota já importada**: "Esta nota foi importada em [data]. Não é possível importar novamente."
- "Não foi possível verificar se esta nota já foi importada. Confira a conexão e tente de novo."
- "[produto] ficou com quantidade 0 para o estoque. Volte e corrija o fator de conversão, ou desvincule o item para ignorá-lo."
- "Erro ao salvar: seu usuário não pode importar notas. Peça a um gerente ou ao administrador."
- "Erro ao salvar: o sistema está bloqueado pela mensalidade, e a nota só pode ser importada depois do pagamento..."
**Atenção:** a importação não pede a senha do estoque. O fator não vem do cadastro do produto, tem que ser digitado na hora quando as unidades são diferentes. Uma nota importada não pode ser desfeita pela tela; se errar, corrija o saldo na tela de Estoque. Logo depois de importar, a tela compara os preços com a última compra (próximo tutorial).

## Atualizar o custo dos pratos com o preço da nota

**Para quem:** quem importa a nota (Administrador; Gerente com a permissão "Configurações").
**Onde:** "Gestão", **Notas de Entrada**, logo abaixo de "Nota importada com sucesso!". Vale para nota por XML e para nota manual. Só no computador.

1. Depois de importar, aparece "Comparando os preços desta nota com a última compra...".
2. Se algum preço mudou, aparece **"O que mudou de preço nesta nota"**, com "Valores da nota, sem frete, impostos e descontos.". Cada produto mostra "De R$ ... para R$ ... por [unidade]", "Subiu" ou "Baixou" com a porcentagem, e quantos pratos usam.
3. Em **"Pratos que mudam de custo"**, cada prato mostra "Custo da porção: de R$ ... para R$ ...". O preço de venda não muda. Desmarque o prato que não quer mudar.
4. Clique em **"Atualizar o custo desses pratos"** (ou "desse prato"). Aparece "Custo de N pratos atualizado.".
5. Se aparecer **"Confira antes, estes não mudam sozinhos"**, leia o motivo de cada ingrediente (unidade que não converte, custo muito diferente, fator 1 com unidades diferentes, preço que parece errado). Atualize os marcados primeiro e depois clique em **"Abrir Ficha Técnica"** para corrigir à mão.

**Se der errado:**
- "A nota foi importada normalmente, só não deu para comparar os preços agora." → clique em **"Comparar de novo"**. A nota já está gravada.
- "Não deu para atualizar o custo dos pratos. Confira a conexão e tente de novo."
- "A ficha de [prato] mudou em outro aparelho enquanto você conferia, e o custo mudado lá ficou como estava."
**Atenção:** nada muda sem o seu clique. Se não houver mudança, a tela diz "Nenhum preço mudou desde a última compra." ou "Primeira compra lançada destes produtos, ainda não há preço anterior para comparar.". Uma nota mais antiga que a última compra não muda o custo. Abrir a Ficha Técnica fecha esta lista, e ela não volta. Ainda não existe preço de venda sugerido.

## Lançar uma nota de compra manual

**Para quem:** Administrador.
**Onde:** "Gestão", **Notas de Entrada**, botão **Nova nota manual**.

1. Clique em **Nova nota manual**.
2. Em **Fornecedor \***, busque em "Buscar fornecedor cadastrado..." ou cadastre um novo na janela **Cadastrar fornecedor** (Nome e CNPJ).
3. Preencha **Data de emissão**, **Número da nota \*** e **Série**.
4. Em **Itens da nota**, preencha cada linha: **Descrição \***, **Qtd \***, **Unidade** e **Preço Unit. (R$)**. Adicione mais linhas se precisar.
5. Avance. A tela vai direto para o passo **Vínculos**; siga do passo 6 do tutorial do XML (vincular, fator, preview, confirmar).

**Se der errado:** "Selecione um fornecedor." / "Informe o número da nota." / "Adicione ao menos um item com descrição e quantidade." / "Informe o nome do fornecedor."
**Atenção:** nota manual não tem chave de acesso, então o sistema não consegue avisar se você lançar a mesma nota duas vezes. Confira antes.

## Consultar as notas de entrada já importadas

**Para quem:** Administrador.
**Onde:** "Gestão", **Notas de Entrada**.

1. A lista mostra "Data", "Fornecedor", "Nº Nota", "Série", "Valor Total", "Itens" e "Status".
2. Clique numa nota para ver o detalhe: cabeçalho e cada item com "Descrição XML", "Qtd", "Unid.", "Preço Unit.", o produto vinculado e a "Qtd Estoque" que entrou. Item sem vínculo aparece como "Não vinculado".
3. Clique em **Voltar** para a lista.

**Se der errado:** "Não deu para carregar as notas" ou "Não deu para carregar os itens desta nota": confira a internet e clique em **Tentar de novo**.

## Entender a baixa automática na venda

**Para quem:** todos (acontece sozinho). Interessa ao Gerente e Administrador.
**Onde:** acontece ao finalizar a venda no caixa, no Palm e no delivery.

1. Ao finalizar a venda, cada produto vendido desconta o próprio estoque.
2. Se o produto vende numa unidade diferente da de estoque, o sistema converte pelo fator do cadastro (por exemplo 1 dose = 0,05 L).
3. Combo desconta cada produto do combo e cada subproduto que tem "Controlar estoque" ligado.
4. Produto com **Opções de escolha** (por exemplo "qual refrigerante") desconta a opção escolhida.
5. Sem internet, a venda fica guardada e o desconto acontece quando a conexão volta.
6. Cancelar uma venda já fechada devolve os produtos ao estoque.

**Se der errado:** se o sistema não conseguir descontar, o Jarvas avisa com "Estoque não descontado: [item]" (ou "Estoque não está sendo descontado (X itens)" quando falham vários de uma vez). Confira a contagem desses itens.
**Atenção:** a venda nunca é bloqueada por falta de estoque, mesmo zerado. O saldo para em zero e o Jarvas avisa "Venda sem estoque". A ficha técnica não desconta ingredientes. O cancelamento não devolve os subprodutos de combo. Depois que um produto é vendido uma vez, ele passa a ser controlado (aparece "Sem estoque" se nunca teve entrada) e não há como desligar o controle por produto.

## Acompanhar os alertas de estoque baixo e sem estoque

**Para quem:** Gerente e Administrador veem tudo. O Caixa vê só o que acabou.
**Onde:** tela "Estoque", aviso no topo da Frente de Caixa, "Painel" e avisos do Jarvas.

1. Na tela **Estoque**, olhe os cartões **Sem estoque** e **Estoque baixo** e as linhas destacadas.
2. Na **Frente de Caixa**, aparece uma faixa como "2 produtos sem estoque · 3 produtos com estoque baixo". Clique em **Ver** para listar os nomes e em **Ocultar** para fechar.
3. No **Painel**, o quadro de atenção mostra "X produtos com estoque baixo" com os nomes.
4. Nos avisos do Jarvas (só para Gerente e Administrador com a permissão "Jarvas, o assistente", no plano Completo ou Avançado) chegam "Estoque baixo: [produto]" quando uma venda faz o saldo cruzar o mínimo, e "Sem estoque: [produto]" quando zera. O botão **Ver estoque** leva para a tela.
5. Dê entrada ou faça a contagem para resolver.

**Atenção:** o aviso do Jarvas não se repete enquanto o anterior do mesmo produto estiver aberto. O Jarvas nunca repõe nem ajusta o estoque sozinho, só avisa. Produto que nunca teve entrada, contagem nem importação não gera aviso.

## Controlar o estoque de subprodutos

**Para quem:** Gerente e Administrador. Mudar a quantidade pede a senha de um gerente ou administrador com a permissão "Estoque".
**Onde:** "Cadastro Produtos", aba **Subprodutos**.

1. Abra "Cadastro Produtos" e clique na aba **Subprodutos**.
2. Clique em **Novo Subproduto** ou no subproduto que quer editar.
3. Ligue **Controlar estoque** ("Baixa estoque ao vender").
4. Preencha **Qtd. em estoque** e **Estoque mínimo**.
5. Se a quantidade mudou, aparece o campo "Senha de um gerente ou admin". Digite a senha.
6. Clique em **Liberar e criar** ou **Liberar e salvar**.
7. Liberado, a tela mostra **Estoque liberado por** [nome] e o botão **Bloquear**.

**Se der errado:** "Quantidade em estoque inválida." / "Estoque mínimo inválido." / "A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo."
**Atenção:** mudar nome, preço ou mínimo não pede senha, só a quantidade. Subprodutos não aparecem na tela de Estoque, só nesta aba. A senha no subproduto depende de uma atualização do banco (migration 20270216) que, pela documentação, ainda precisa ser aplicada.

## Lançar o estoque inicial por planilha

**Para quem:** Administrador.
**Onde:** "Configurações", aba **Importar / Exportar**, cartão **Estoque inicial**.

1. Primeiro cadastre ou importe os produtos.
2. No cartão **Estoque inicial**, clique em **Baixar modelo**. A planilha tem as colunas "produto", "quantidade" e "minimo".
3. Preencha com o nome do produto igual ao do cardápio, a quantidade contada e, se quiser, o mínimo.
4. Clique em **Importar…** e escolha o arquivo (CSV ou Excel).
5. Confira a prévia. Produto que não existe aparece como erro na linha.
6. Clique em **Confirmar importação** (ou, com erros, em **Importar só as X válida(s) e corrigir o resto depois**).
7. Aparece "Importação concluída: estoque definido para X produto(s)."

**Se der errado:** "Não consegui ler o estoque atual. Tente de novo." Se parar no meio, rode o mesmo arquivo de novo: ele continua de onde parou, sem somar em dobro.
**Atenção:** a planilha grava o saldo exato (não soma) e não pede senha. Fica registrado que o administrador importou.

## Exportar o estoque para uma planilha

**Para quem:** Administrador.
**Onde:** "Configurações", aba **Importar / Exportar**, cartão **Estoque inicial**.

1. Clique em **Exportar estoque**.
2. O arquivo "estoque-kora.csv" é baixado com produto, quantidade e mínimo de cada um.
3. Guarde como cópia ou use para conferir a contagem.

**Se der errado:** "Não consegui exportar agora. Tente de novo."

## Perguntas comuns

- **Por que o botão de entrada está com cadeado?** A entrada e o ajuste precisam da senha de um gerente ou administrador. Clique em "Registrar entrada (pede senha)".
- **Eu sou gerente e estou logado, por que pede minha senha?** É regra do sistema: todo ajuste registra quem liberou, mesmo com o gerente logado.
- **Quanto tempo fica liberado?** Até clicar em Bloquear, sair da tela ou passar 15 minutos sem gravar. Cada gravação renova o prazo.
- **Sou caixa e não vejo o Estoque no menu. Como faço?** O cargo Caixa não tem a permissão "Estoque". O dono pode liberar em Configurações, Usuários.
- **O que quer dizer "Não controla"?** O produto nunca teve entrada, contagem nem venda. Ele não entra nos alertas. Dê uma entrada ou conte para começar a controlar.
- **Vendi o prato e a farinha não baixou. Por quê?** A ficha técnica hoje só calcula custo. O estoque desconta o próprio produto vendido, os itens de combo e as opções escolhidas, não os ingredientes da ficha.
- **O sistema deixa vender sem estoque?** Deixa. A venda nunca é bloqueada. O saldo para em zero e o Jarvas avisa "Venda sem estoque".
- **Como registro uma perda?** Ajuste o saldo para o número real (computador ou contagem no celular). Não existe campo de motivo.
- **Onde vejo o histórico de entradas e ajustes?** O sistema guarda quem ajustou, quem liberou e o saldo antes e depois, mas ainda não tem tela para consultar isso. As notas importadas aparecem em Gestão, Notas de Entrada.
- **Importei a nota errada, como desfaço?** Não tem como desfazer pela tela. Corrija o saldo dos produtos na tela de Estoque, com a senha.
- **O preço do queijo subiu. O custo do prato muda sozinho?** Não. Ao importar a nota, a tela mostra os pratos afetados e você clica em "Atualizar o custo desses pratos". O preço de venda nunca muda junto.
- **Qual é o mínimo se eu não cadastrar nenhum?** 10, na unidade de estoque do produto.
- **Cancelei uma venda, o estoque volta?** Volta para os produtos. Subproduto de combo não volta; confira e ajuste se precisar.
- **Dá para dar entrada sem internet?** Não. Entrada, ajuste e contagem precisam de conexão. A baixa da venda funciona sem internet e sobe depois.
- **Onde cadastro a validade dos produtos?** Existe o aviso de validade na Frente de Caixa e o prazo em Configurações, Geral, "Alerta de Validade", mas hoje não há campo na tela para preencher a data de validade do produto.
- **O sistema está bloqueado pela mensalidade, e o estoque?** Não dá entrada, ajuste nem importação de nota até regularizar em Configurações, Minha assinatura.
