# Cardápio online, lado do cliente final

É o site de pedidos que o cliente abre pelo link do estabelecimento. Ali ele vê o cardápio, monta a sacola, escolhe entrega ou retirada, diz como vai pagar e manda o pedido, sem criar conta e sem senha.

**Quem usa:** o cliente final (não precisa de login). O dono e a equipe usam para conferir a loja e para tirar dúvida do cliente. Para abrir a prévia pelo sistema é preciso o papel **Administrador** ou **Gerente** (permissão "Cadastro de produtos") e o módulo "Delivery (site de pedidos)" no plano.
**Onde fica:** endereço público /cardapio?loja=<nome-da-loja>. Dentro do sistema, a prévia fica no menu lateral "Delivery" (/app/delivery), botão **"Ver cardápio do cliente"**.
**Computador ou celular:** nos dois. É um site que abre no navegador de qualquer celular ou computador. A maioria dos clientes usa no celular.

## Abrir o cardápio pelo link

**Para quem:** cliente final. Dono e funcionário, para mandar o link certo.
**Onde:** navegador do celular ou do computador.

1. O dono pega o link do cardápio: no sistema, abra o menu lateral "Delivery" e clique em **"Ver cardápio do cliente"**. Abre uma aba nova com o cardápio.
2. Copie o endereço que aparece na barra do navegador dessa aba nova. Ele tem o formato /cardapio?loja=nome-da-loja.
3. Mande esse link ao cliente (WhatsApp, Instagram, bio, QR code impresso).
4. O cliente toca no link. Aparece "Carregando o cardápio…" e depois a tela com o logo e o nome da loja no topo.
5. Embaixo do nome aparece a situação: **"Aberto agora"**, **"Fechado no momento"** ou **"Pedidos indisponíveis"**. Se a loja aceita retirada, aparece também **"Retirada no local"**.
6. Os produtos aparecem separados por categoria. Os combos aparecem numa seção própria chamada **"Combos"** ou **"Monte seu combo"**.

**Se der errado:**
- "Este endereço ainda não tem delivery disponível. Confira o link do estabelecimento." → o link está errado (nome da loja trocado) ou o delivery da loja ainda não foi configurado. Confira o link copiando de novo pelo botão **"Ver cardápio do cliente"**.
- "Não conseguimos carregar o cardápio agora. Tente novamente em instantes." → falha de internet ou do servidor. O cliente toca em **"Tentar de novo"**.
- "Cardápio ainda sendo preparado. Volte em breve!" → a loja não tem nenhum produto liberado para o delivery. O dono precisa ativar produtos na aba "Cardápio" da tela Delivery.

**Atenção:** não existe botão "Copiar link" no sistema. O link é o endereço da aba que abre pela prévia. O endereço próprio por loja (subdomínio, tipo nomedaloja.dominio) ainda não está no ar, hoje o link usa ?loja=.

## Conferir o cardápio do cliente (prévia)

**Para quem:** Administrador e Gerente.
**Onde:** menu lateral "Delivery" (/app/delivery), botão **"Ver cardápio do cliente"**, no topo da tela.

1. Abra o menu lateral "Delivery".
2. Clique em **"Ver cardápio do cliente"**. O cardápio abre numa aba nova, igualzinho ao que o cliente vê.
3. Confira nomes, fotos, preços, categorias, combos e opções.
4. Veja se o topo mostra "Aberto agora" quando a loja deveria estar aberta.
5. Para corrigir alguma coisa, volte para a aba do sistema, ajuste na tela Delivery e recarregue a aba do cardápio.

**Se der errado:** se aparecer a marca ou os produtos de outra loja, o link aberto está sem o ?loja=. Feche e abra de novo pelo botão.
**Atenção:** a prévia é o cardápio de verdade. Se você fizer um pedido nela com a loja aberta, o pedido entra no painel como um pedido real. Use só para olhar, ou cancele o pedido de teste no painel depois.

## Escolher um produto

**Para quem:** cliente final.
**Onde:** cardápio, tocando no card do produto.

1. Toque no card do produto (nome, descrição, preço e foto). Abre uma janela com a foto grande e a descrição.
2. Se o produto tem opções (ponto da carne, sabores, adicionais), cada grupo aparece com o nome e um selo:
   - **"Obrigatório"** quer dizer que precisa escolher.
   - O selo ao lado mostra o progresso, por exemplo "Falta 1", "Faltam 2", "✓ pronto" ou "Máximo 3, tire uma para trocar".
   - Com mais de um grupo aparece "Passo 1 de 3", "Passo 2 de 3" e assim por diante.
3. Grupo de escolha única: toque na opção, aparece o visto. Tocar em outra troca a escolha.
4. Grupo de várias escolhas: use **+** e **−** ao lado de cada opção. Dá para repetir a mesma opção (exemplo: 2 de calabresa e 1 de portuguesa).
5. Preço com "+ R$" é acréscimo. Preço sem o "+" (em grupo de sabores) é o preço daquele sabor.
6. Em grupos com 8 opções ou mais aparece a busca "Digite para buscar".
7. No rodapé, ajuste a quantidade com **−** e **+**.
8. Toque em **"Adicionar"**. O botão mostra o preço total. A janela fecha e aparece a barra **"Ver sacola"** embaixo.

**Se der errado:**
- Botão diz **"Escolha os obrigatórios"** → falta escolher em algum grupo. Ao tocar, a tela rola até o grupo que falta e destaca ele.
- Botão diz **"Indisponível no momento"** → um grupo obrigatório está sem nenhuma opção (o dono marcou que acabou). Não dá para pedir esse produto agora.
- Botão diz **"Fechado no momento"** ou **"Pedidos indisponíveis"** → a loja não está recebendo pedido. Ver o tutorial "Entender por que não dá para pedir".
- "Nada com esse nome por aqui." → a busca do grupo não achou a opção. Apague e tente outra palavra.

## Montar um combo

**Para quem:** cliente final.
**Onde:** seção **"Combos"** ou **"Monte seu combo"**, no fim do cardápio.

1. Toque no combo. O card já mostra o que vem nele.
2. Na janela aparece o quadro **"Vem no combo"** com a lista dos itens.
3. Se o combo tem escolhas (qual lanche, qual bebida), escolha em cada grupo, igual a um produto.
4. Toque em **"Adicionar"**.

**Se der errado:** mesmas mensagens do tutorial "Escolher um produto". Se o servidor avisar "<nome do combo> acabou, tire da sacola para continuar.", o combo saiu do ar.

## Colocar observação no item

**Para quem:** cliente final.
**Onde:** janela do produto, acima do rodapé.

1. Toque em **"+ Adicionar observação"**.
2. Aparece o campo **"Alguma observação?"**. Escreva, por exemplo, "sem cebola".
3. O limite é de 200 letras.
4. Toque em **"Adicionar"**.

**Atenção:** a observação é por item. Não existe campo de observação geral do pedido. Recado de endereço vai no "Complemento".

## Revisar a sacola

**Para quem:** cliente final.
**Onde:** barra **"Ver sacola"**, fixa no pé da tela.

1. Toque em **"Ver sacola"**. Abre **"Sua sacola"**.
2. Cada linha mostra o item, as opções escolhidas (ex.: "2x Calabresa"), a observação ("Obs.: ...") e o preço da linha.
3. Use **+** e **−** para mudar a quantidade. O **−** para no 1.
4. Para tirar o item, toque em **"Remover"**.
5. Confira o **"Subtotal"**. A taxa de entrega entra no passo seguinte.
6. Toque em **"Ir para a entrega"**.

**Se der errado:**
- "Pedido mínimo de R$ X. Faltam R$ Y para fechar." → o botão fica travado até o subtotal chegar ao mínimo da loja.
- "Saiu do cardápio, remova para continuar" numa linha, e o aviso "Um item da sua sacola saiu do cardápio enquanto você escolhia." → toque em **"Remover"** nessa linha para seguir.
- "Preço atualizado pelo estabelecimento" → o dono mudou o preço. O valor mostrado já é o novo.
- "Máximo de 500 unidades por item" → limite do sistema por linha.

**Atenção:** a sacola fica guardada só naquela aba do navegador. Se o cliente fechar o navegador, a sacola some.

## Escolher entrega ou retirada

**Para quem:** cliente final.
**Onde:** passo **"Entrega"** (depois da sacola).

1. Se a loja aceita retirada, aparecem dois cartões no topo: **"Receber em casa"** (Levamos no seu endereço) e **"Retirar no local"** (Você busca no balcão · sem taxa).
2. Toque no que quiser. O título da janela muda para **"Entrega"** ou **"Retirada"**.
3. Na retirada, a tela mostra **"Retire em"** com o endereço da loja e o aviso "Sem taxa de entrega. Avisamos quando estiver pronto para retirar."
4. Preencha **"Seu nome"** e **"Telefone"** (com DDD).
5. Só no primeiro pedido daquele aparelho aparece **"Data de nascimento (opcional)"**, com Dia, Mês e Ano. Pode deixar em branco.
6. Toque em **"Ir para o pagamento"**.

**Se der errado:**
- "Confira o telefone: DDD e o número completo." → telefone incompleto. O botão só libera com telefone válido.
- "Confira a data: dia de 1 a 31 e ano entre ..." → data inválida. Corrija ou apague os três campos. Não trava o pedido.
**Atenção:** a opção "Retirar no local" só aparece se o dono ligou **"Retirada no local"** na aba "Entrega e taxas" e preencheu o endereço do estabelecimento. Sem o endereço, a retirada não aparece para o cliente.

## Preencher o endereço e ver a taxa de entrega

**Para quem:** cliente final.
**Onde:** passo **"Entrega"**, com **"Receber em casa"** escolhido.

1. Digite o **"CEP (opcional)"**. Aparece "Buscando endereço…" e o sistema preenche cidade, bairro e rua.
2. Sem CEP, preencha **"Cidade"** e **"Bairro"** à mão.
3. Confira a **"Rua"** (obrigatória) e preencha o **"Número"**. Rua sem número: deixe o número em branco e explique no complemento.
4. Use **"Complemento (opcional)"** para apto, bloco ou referência.
5. Espere "Calculando a taxa de entrega…". Depois aparece **"Taxa de entrega"** com o valor, ou "Grátis". Se a loja cobra por distância, aparece também os km.
6. Toque em **"Ir para o pagamento"**.

**Se der errado:**
- "Esse endereço está fora da nossa área de entrega. Confira o CEP ou o bairro." → a loja não entrega ali. Se aceitar retirada, aparece o botão **"Retirar no local"**.
- "Este estabelecimento ainda não configurou as áreas de entrega..." → o dono não cadastrou nenhuma área na aba "Entrega e taxas". Não é culpa do endereço do cliente.
- "Não consegui localizar esse endereço no mapa. Confira a cidade e o bairro..." → loja que cobra por km e o mapa não achou. Com cidade e bairro certos, o cálculo sai.
- "Não achei a rua exata no mapa, então calculei a entrega pelo seu bairro. O valor pode mudar um pouco na confirmação do estabelecimento." → a taxa é uma estimativa, mas o pedido segue.
- "A entrega por distância está indisponível no momento. Fale com o estabelecimento." → a loja cobra por km mas não marcou o endereço dela no mapa.
- "Não conseguimos calcular a taxa de entrega agora. Confira sua conexão e tente de novo." → toque em **"Tentar de novo"**.
**Atenção:** o CEP é buscado num serviço de fora (ViaCEP) e a distância num mapa gratuito (OpenStreetMap). Se esses serviços falharem, o cliente digita o endereço à mão. A taxa final é sempre recalculada pelo sistema na hora de gravar o pedido.

## Escolher a forma de pagamento

**Para quem:** cliente final.
**Onde:** passo **"Pagamento"**.

1. A tela explica: "O pagamento é na entrega." (ou "na hora de retirar"). Não existe pagamento online.
2. Toque em uma das formas: **"Dinheiro"**, **"Pix na entrega"** ou **"Cartão na entrega"** (na retirada aparece "na retirada").
3. Dinheiro: em **"Precisa de troco para quanto? (opcional)"** digite a nota, por exemplo 100. Aparece "Troco a levar: R$ ...".
4. Cartão: responda **"Crédito ou débito?"** tocando em **"Crédito"** ou **"Débito"**. Na entrega, marque **"Levar a maquininha de cartão"** se precisar.
5. Confira o resumo: **"Subtotal"**, **"Taxa de entrega"** (ou "Retirada no local / Sem taxa") e **"Total"**.
6. Toque em **"Confirmar pedido"**.

**Se der errado:**
- "O valor precisa ser igual ou maior que o total (R$ ...)." → o troco digitado é menor que o total. Corrija.
- Botão diz **"Escolha crédito ou débito"** → ao tocar, a tela leva até a pergunta e mostra "Escolha crédito ou débito para confirmar o pedido."
- "Um item da sua sacola acabou. Tire o item marcado para continuar." → toque em **"Ir para a sacola"** e remova o item.
**Atenção:** o Pix é pago na entrega ou no balcão, combinado com a loja. O cardápio online não gera QR code de Pix nem cobra nada pelo site. O QR Code do Pix existe só no caixa da loja e no PDV rápido do celular.

## Confirmar o pedido e guardar o número

**Para quem:** cliente final. Funcionário, para saber o que o cliente viu.
**Onde:** botão **"Confirmar pedido"** e tela **"Pedido enviado!"**.

1. Depois de **"Confirmar pedido"**, o botão mostra "Enviando pedido…".
2. Deu certo: aparece **"Pedido enviado!"** com o visto, o **"Nº do pedido"**, o total e "O estabelecimento já recebeu seu pedido · preparo em ~X min".
3. Na retirada, aparece também "Retire em" com o endereço da loja.
4. A tela avisa que o pedido pode ser acompanhado em **"Meus pedidos"**, sem cadastro.
5. Toque em **"Voltar ao cardápio"** para sair. A sacola já foi esvaziada.
6. No painel da loja, o pedido aparece como **"Novo pedido"** na aba "Pedidos" da tela Delivery.

**Se der errado:** a mensagem aparece em vermelho dentro da tela de pagamento. As mais comuns:
- "Estabelecimento fechado para pedidos no momento." → a loja fechou enquanto o cliente montava o pedido.
- "Este estabelecimento não está recebendo pedidos pelo cardápio online agora." → ver "Entender por que não dá para pedir".
- "Pedido abaixo do mínimo de R$ ..." → aumente o pedido.
- "Um item da sacola não está mais no cardápio. Tire da sacola para continuar." ou "<item> acabou, tire da sacola para continuar." → remova o item.
- "Uma das escolhas de <item> não está mais disponível. Revise o item na sacola." → remova e monte o item de novo.
- "Informe um telefone válido com DDD para o estabelecimento falar com você." → volte e corrija o telefone.
- "Muitos pedidos em sequência. Aguarde um instante e tente de novo." ou "Muitos pedidos feitos daqui em pouco tempo..." → trava contra pedido repetido. Espere alguns minutos.
- "Não foi possível enviar o pedido. Tente novamente." → falha de internet ou do servidor. Tente de novo.
**Atenção:** a tela de "Pedido enviado!" não fecha tocando fora, de propósito. O tempo de preparo mostrado é o que o dono cadastrou (padrão 30 min). O cliente não recebe e-mail nem SMS de confirmação.

## Acompanhar o pedido em "Meus pedidos"

**Para quem:** cliente final. Funcionário, para orientar quem liga perguntando do pedido.
**Onde:** botão **"Meus pedidos"** no topo do cardápio.

1. Abra o mesmo link do cardápio, no mesmo celular e no mesmo navegador em que fez o pedido.
2. Toque em **"Meus pedidos"** no topo. O botão só aparece para quem já fez pedido naquele aparelho.
3. Cada pedido mostra o número, quando foi feito ("hoje às 19:42"), a situação, os itens, o total e se é "Entrega" ou "Retirada no local".
4. A linha do tempo da entrega: **"Pedido recebido"** → **"Em preparo"** → **"Saiu para entrega"** → **"Entregue"**.
5. Na retirada: **"Pedido recebido"** → **"Em preparo"** → **"Pronto para retirar"** → **"Retirado"**.
6. Pedido cancelado aparece como **"Cancelado"**, sem a linha do tempo.
7. Com a tela aberta, ela se atualiza sozinha a cada 45 segundos. Em cima aparece "Atualizado agora" ou "Atualizado há X min".

**Se der errado:**
- "Não conseguimos carregar seus pedidos agora." → toque em **"Tentar de novo"**.
- "Não conseguimos atualizar agora. Tentamos de novo sozinhos em instantes." → a lista na tela é a última que chegou. Veja o horário em "Atualizado há".
- O botão "Meus pedidos" não aparece → o cliente está em outro aparelho ou outro navegador, ou limpou os dados do navegador.
**Atenção:** os pedidos ficam guardados só naquele aparelho, sem conta. Trocou de celular ou limpou o navegador, some. A lista mostra no máximo os 20 pedidos mais recentes. A situação muda quando a equipe avança o pedido no painel: "Aceitar e preparar" vira "Em preparo", "Saiu para entrega" vira "Saiu para entrega" (ou "Pronto para retirar") e "Confirmar entrega" vira "Entregue" (ou "Retirado").

## Pedir de novo um pedido antigo

**Para quem:** cliente final. Funcionário, para orientar quem quer repetir o pedido.
**Onde:** **"Meus pedidos"**, botão **"Pedir de novo"** embaixo de cada pedido antigo.

1. Abra **"Meus pedidos"** no mesmo celular e navegador do pedido.
2. No pedido que quer repetir, toque em **"Pedir de novo"**. O botão aparece no pedido entregue, no cancelado, ou no que foi feito há mais de 6 horas.
3. Se a sacola está vazia, os itens entram direto. Se já tem algo, aparece "Sua sacola já tem N itens. Quer juntar ou trocar? Trocar tira da sacola o que já está lá.". Toque em **"Juntar com a sacola"** ou **"Trocar por este pedido"**. **"Voltar"** desiste.
4. A sacola abre com "Pedido refeito com os preços de hoje. Confira antes de seguir.". As quantidades, escolhas e observações vêm iguais, com os preços de hoje.
5. O que saiu do cardápio aparece em "Não está disponível hoje e ficou de fora: ...". O resto entra normal.
6. Item que mudou (pergunta nova, escolha que saiu) fica em **"Falta conferir, ainda não está na sacola"**, com o motivo. Toque em **"Conferir"**: o produto abre com o que dá para aproveitar já marcado. Complete e adicione. Ou toque em **"Deixar de fora"**.
7. No combo, a sacola mostra "Vem no combo: ..." com o que vem nele hoje.
8. Siga como num pedido normal: entrega ou retirada, endereço, pagamento e confirmar. Nada é enviado antes disso.

**Se der errado:**
- "Nada deste pedido está disponível hoje." → toque em **"Ver o cardápio"** e monte outro.
- Botão travado com "O estabelecimento está fechado agora. Você pode pedir de novo quando ele abrir." ou "Este estabelecimento não está recebendo pedidos pelo cardápio online agora.".
- Recados do item a conferir: "Uma escolha deste item não está mais disponível.", "As opções deste item mudaram desde o pedido.", "Falta escolher: ...", "Não conseguimos trazer as escolhas deste pedido antigo, confira o item.", com "No pedido era: ...".
**Atenção:** o pedido que ainda está a caminho não tem o botão, para ninguém mandar a mesma coisa duas vezes. O preço que vale é o de hoje, não o do pedido antigo. Os avisos da sacola somem ao recarregar a página; a sacola fica. O botão depende de uma atualização do banco: sem ela, não aparece.

## Limpar os pedidos de um aparelho

**Para quem:** cliente final que pediu pelo celular de outra pessoa.
**Onde:** dentro de **"Meus pedidos"**, no fim da lista.

1. Abra **"Meus pedidos"**.
2. Role até o fim e toque em **"Não é você? Limpar deste aparelho"**.
3. A lista fecha e some daquele aparelho. A tela avisa antes: "Limpar tira daqui os pedidos, o endereço e o que estiver na sacola.". Saem também o que já foi digitado na entrega e os itens esperando conferência do "Pedir de novo". Vale para os cardápios de todas as lojas abertos naquele navegador.

**Atenção:** não pede confirmação. Depois de limpar, os pedidos antigos não voltam para aquele aparelho. Os pedidos continuam normais no painel da loja.

## Avaliar o pedido

**Para quem:** cliente final. O dono lê as avaliações.
**Onde:** tela **"Pedido enviado!"**, logo abaixo do botão "Voltar ao cardápio".

1. Em **"Como foi seu pedido?"**, toque numa das 5 estrelas. Aparece a nota por extenso: Ruim, Fraco, Ok, Bom ou Ótimo.
2. Se quiser, escreva no campo **"Quer contar mais? (opcional)"**.
3. Toque em **"Enviar avaliação"**.
4. Aparece **"Obrigado pela avaliação!"** e "O estabelecimento vai ler."
5. O dono vê as avaliações em Área Admin → **"Feedbacks"** (/app/feedbacks), filtro **"Dos clientes"**. Só o Administrador abre essa tela.

**Se der errado:** "Não deu para enviar agora." → falha de internet ou muitas avaliações seguidas do mesmo lugar (limite de 5 por hora). Tente mais tarde.
**Atenção:** a avaliação só aparece na tela de confirmação, logo depois de pedir, antes de a comida chegar. Não dá para avaliar depois, nem por "Meus pedidos". A avaliação também não fica ligada ao número do pedido, o dono vê a nota sem saber de qual pedido é.

## Entender por que não dá para pedir

**Para quem:** cliente final, funcionário e dono.
**Onde:** topo do cardápio e aviso logo abaixo.

1. **"Fechado no momento"** no topo, com o aviso "O estabelecimento está fechado agora. Você pode ver o cardápio, mas os pedidos abrem no horário de funcionamento." → a loja está fechada. O cliente vê o cardápio, mas a barra da sacola não aparece e o botão do produto diz "Fechado no momento".
2. Para abrir: na tela Delivery, o Administrador clica em **"Abrir delivery"** no topo. Se estiver no horário automático, aparece "Fechado no automático" e o horário se ajusta em Configurações › Delivery.
3. **"Pedidos indisponíveis"** no topo, com o aviso "Este estabelecimento não está recebendo pedidos pelo cardápio online agora. Você pode ver o cardápio." → a loja está bloqueada para pedidos online pelo sistema (a assinatura da loja não está ativa). Abrir o delivery não resolve. O dono precisa falar com o suporte do Kora PDV.
4. O cardápio aberto confere sozinho a cada 2 minutos se a loja abriu. Se o cliente tiver pressa, é só recarregar a página.

**Atenção:** o aviso de "Pedidos indisponíveis" não diz o motivo ao cliente, de propósito. O funcionário também não deve explicar ao cliente que é questão de pagamento.

## Resolver item que acabou ou preço que mudou

**Para quem:** cliente final e funcionário que atende.
**Onde:** sacola e tela de pagamento.

1. Se o dono pausar um produto, ou a cozinha avisar que ele acabou, enquanto o cliente monta o pedido, o produto some do cardápio e a linha na sacola fica marcada com "Saiu do cardápio, remova para continuar". Ao enviar, a recusa pode vir como "[nome] acabou, tire da sacola para continuar.".
2. O cliente toca em **"Remover"** naquela linha e segue.
3. Se o preço mudou, aparece "Preço atualizado pelo estabelecimento" e o aviso "O preço de um item mudou desde que você escolheu. O valor abaixo já é o novo."
4. Se o aviso aparecer já no pagamento, toque em **"Ir para a sacola"**, remova o item e volte.

**Atenção:** o sistema confere o cardápio de novo a cada 2 minutos e também logo depois de uma recusa. O preço que vale é sempre o que o sistema calcula na hora de gravar. O combo que leva um prato que acabou também some; a opção de escolha que acabou deixa de ser oferecida. O adicional do delivery não segue o aviso da cozinha: quem tira é a equipe, na tela Delivery.

## Perguntas comuns

- **O cliente precisa criar conta ou baixar aplicativo?** Não. É só abrir o link no navegador. Não tem login nem senha.
- **Onde eu pego o link do nosso cardápio?** Menu lateral "Delivery", botão "Ver cardápio do cliente". Copie o endereço da aba que abrir.
- **O cliente pode pagar pelo site?** Não. Dinheiro, Pix ou cartão são pagos na entrega ou no balcão. O site só registra como ele vai pagar.
- **O cliente disse que mandou o pedido e não chegou nada no painel. O que eu faço?** Pergunte se apareceu a tela "Pedido enviado!" com o número. Se não apareceu, o pedido não foi. Se apareceu, procure pelo número na aba "Pedidos" da tela Delivery.
- **O cliente perdeu o número do pedido.** Ele abre o mesmo link no mesmo celular e toca em "Meus pedidos". O número está lá.
- **O cliente quer saber se o pedido já saiu.** Peça para ele abrir "Meus pedidos". A situação muda quando a equipe clica nos botões do painel ("Aceitar e preparar", "Saiu para entrega", "Confirmar entrega").
- **O cliente quer mudar o pedido depois de mandar.** Pelo site não dá. Ele precisa ligar ou mandar mensagem para a loja.
- **O cliente quer cancelar o pedido.** Pelo site não dá. A equipe cancela no painel do delivery. Depois, em "Meus pedidos", aparece "Cancelado".
- **Por que aparece "Fechado no momento" se estamos abertos?** O delivery não foi aberto no sistema. O Administrador clica em "Abrir delivery" na tela Delivery, ou confere o horário automático em Configurações › Delivery.
- **Por que o cliente não vê a opção "Retirar no local"?** A retirada precisa estar ligada na aba "Entrega e taxas" e o endereço do estabelecimento precisa estar preenchido.
- **O CEP do cliente dá "fora da área". O que fazer?** Confira as áreas de entrega cadastradas na aba "Entrega e taxas". Se ele estiver mesmo fora, ofereça a retirada.
- **Tem botão para repetir o último pedido?** Tem. Em "Meus pedidos", toque em "Pedir de novo" no pedido antigo. A sacola volta montada, com os preços de hoje. Nome e endereço já vêm preenchidos do último pedido feito naquele aparelho.
- **Por que não aparece "Pedir de novo" no pedido de agora há pouco?** O pedido ainda está a caminho. O botão aparece quando ele é entregue ou cancelado, ou depois de 6 horas.
- **O cliente pediu do celular de outra pessoa. Como apaga?** Em "Meus pedidos", toque em "Não é você? Limpar deste aparelho".
- **Onde eu vejo as estrelas que os clientes deram?** Área Admin, "Feedbacks", filtro "Dos clientes". Só o Administrador acessa.
- **Posso testar fazendo um pedido na prévia?** Pode, mas o pedido é real e entra no painel. Cancele depois.
