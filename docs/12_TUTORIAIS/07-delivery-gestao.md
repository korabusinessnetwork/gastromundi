# Delivery (lado do estabelecimento)

Aqui o restaurante recebe e toca os pedidos que os clientes fazem pelo cardápio online, do aviso de pedido novo até a entrega. Também é aqui que se monta o cardápio online, se cadastram os entregadores e se configuram taxas, áreas de entrega, pedido mínimo e horários.

**Quem usa:** dono (Administrador) e Gerente. Por padrão só esses dois cargos entram na tela, porque ela exige a permissão "Cadastro de produtos". Os botões de ação (abrir e fechar, aceitar, cancelar, escolher entregador, mudar configurações) só funcionam para os cargos Gerente e Administrador. O horário automático fica em Configurações, que por padrão só o Administrador abre.
**Onde fica:** menu lateral "Delivery" (/app/delivery). No celular: Palm, aba "Mais", botão "Delivery". O horário automático fica em "Configurações", aba "Delivery".
**Computador ou celular:** os dois. No computador está tudo. No celular dá para ver e mover os pedidos e programar o horário automático. Entregador, reimpressão, taxas, cardápio e pagamento de entregador só no computador.

**Atenção:** a tela só aparece se o plano do estabelecimento tiver o módulo "Delivery (site de pedidos)". Sem ele, o sistema mostra a tela de plano.

## Abrir e fechar o delivery na mão

**Para quem:** Administrador e Gerente.
**Onde:** menu lateral "Delivery", botão no canto de cima, à direita.

1. Abra o menu lateral "Delivery".
2. No alto da tela, veja o botão da loja. Se a loja está fechada, ele diz **"Abrir delivery"**. Se está aberta, diz **"Fechar delivery"**.
3. Clique no botão. Ele mostra "Salvando…" por um instante.
4. Aparece a mensagem "Delivery aberto." ou "Delivery fechado.".
5. Com a loja fechada, o cliente vê o cardápio, mas não consegue enviar pedido. Ele recebe "Estabelecimento fechado para pedidos no momento.".

**Se der errado:** "Não foi possível mudar o status da loja." O botão volta ao que era. Confira a internet e tente de novo.
**Atenção:** se a abertura automática estiver ligada, o botão some e no lugar aparece um selo "Aberto no automático" ou "Fechado no automático". Para abrir ou fechar na mão, desligue a abertura automática em "Configurações", aba "Delivery".

## Programar o horário automático de abrir e fechar

**Para quem:** Administrador (e Gerente, se tiver a permissão "Configurações" liberada).
**Onde:** computador, menu "Configurações", aba "Delivery". Celular: Palm, aba "Mais", "Configurações", "Delivery".

1. Abra "Configurações" e clique na aba **"Delivery"**.
2. Ligue a chave **"Abrir e fechar automaticamente"**. Na primeira vez ela já vem com todos os dias, das 18:00 às 23:00.
3. Em **"Dias de atendimento"**, toque nos dias para marcar ou desmarcar.
4. Em **"Horários"**, ajuste **"Abre"** e **"Fecha"**.
5. Para ter mais de um horário no dia (almoço e jantar), clique em **"+ Adicionar horário"**. Para tirar um, clique em **"Remover"**.
6. Fecha depois da meia-noite? Ponha a hora de fechar menor que a de abrir (ex.: abre 18:00, fecha 02:00).
7. Confira a frase de prévia, por exemplo "Vai abrir Seg a Sex · 18:00 às 23:00".
8. Clique em **"Salvar"**. Aparece "Abertura automática salva.".
9. Para voltar ao controle na mão, desligue a chave e clique em "Salvar". Aparece "Abertura automática desligada.".

**Se der errado:** "Escolha pelo menos um dia e horários de abrir e fechar diferentes." significa que falta marcar dia ou que abre e fecha estão iguais. "Não foi possível salvar. Tente novamente." é falha de conexão. O botão "Salvar" só fica ativo quando há algo mudado e válido.
**Atenção:** o horário vale mesmo com o sistema fechado em todos os aparelhos, porque quem recusa pedido fora do horário é o servidor. O botão da tela Delivery só reflete o estado.

## Ligar os avisos de pedido novo (som e alerta)

**Para quem:** quem tem a permissão "Cadastro de produtos" (por padrão Gerente e Administrador).
**Onde:** menu lateral "Delivery", aba "Pedidos", botões no topo da lista.

1. Os avisos já vêm ligados em cada computador. O botão mostra **"Avisos ligados"**.
2. Se aparecer **"Ativar avisos"**, clique nele para ligar. Aparece "Avisos de pedido novo ligados.".
3. Se aparecer **"Permitir alerta do sistema"**, clique e aceite no navegador. Assim o alerta aparece mesmo com outra janela na frente.
4. Depois de abrir o sistema, clique uma vez em qualquer lugar da tela. O navegador só libera o som depois de um toque.
5. Se aparecer o quadro **"Ativar som dos pedidos"**, clique nele. É o navegador que deixou o som mudo.
6. Quando chega pedido, tocam dois bipes curtos e aparece um aviso por cima de qualquer tela do sistema.

**Se der errado:** "Avisos ligados, com som. Para o alerta do sistema, libere as notificações no navegador." quer dizer que o navegador bloqueou o alerta, mas o som funciona. "O navegador não liberou o alerta do sistema. O som continua tocando." idem.
**Atenção:** o aviso só toca com o sistema aberto no navegador. Com o navegador fechado ou o computador desligado não toca nada. O bipe toca uma vez só, não fica repetindo. A escolha de ligar ou desligar vale só para aquele aparelho.
**Atenção:** quem não tem a permissão "Cadastro de produtos" não ouve aviso nenhum. O Caixa, no padrão, não ouve. Para o caixa ouvir, o dono libera essa permissão para ele em "Configurações", "Usuários".

## Atender um pedido novo e aceitar

**Para quem:** Gerente e Administrador.
**Onde:** aviso por cima da tela, ou menu lateral "Delivery", aba "Pedidos".

1. Quando chega pedido, aparece o aviso **"Novo pedido de delivery"** (ou **"Novo pedido para retirada"**) com número, nome do cliente e valor.
2. Clique em **"Ver pedido"** no aviso. O sistema abre a aba "Pedidos" e destaca o cartão do pedido. Se chegaram vários, o aviso diz "X novos pedidos de delivery" e o botão é **"Ver pedidos"**.
3. Para tirar o aviso da frente sem abrir, clique no X ("Fechar aviso").
4. Na aba "Pedidos", os pedidos ficam em colunas: **"Novo pedido"**, **"Em preparo"**, **"Saiu para entrega"**, **"Entregue"** e **"Cancelado"**.
5. No cartão da coluna "Novo pedido", confira cliente, telefone, endereço, forma de pagamento e total.
6. Clique em **"Aceitar e preparar"**. O pedido vai para "Em preparo" e aparece "Pedido 261222-004: em preparo.".
7. A via de produção sai sozinha na impressora quando o pedido chega, se a impressão estiver configurada.

**Se der errado:** "Não foi possível atualizar o pedido. Tente novamente." é falha de conexão. "Essa mudança de status não é permitida para este pedido." quer dizer que alguém já mudou o pedido em outro aparelho, clique em "Atualizar".
**Atenção:** dá para pular o aceite. Em "Entrega e taxas", ligue **"Aceitar pedidos automaticamente"**. O pedido já entra em "Em preparo" e o bipe continua tocando igual.
**Atenção:** não existe botão "Recusar". Para recusar, use o cancelamento (próximo tutorial).

## Cancelar (recusar) um pedido

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Pedidos", cartão do pedido.

1. No cartão, clique no X vermelho ("Cancelar este pedido").
2. Aparecem dois botões. Clique em **"Cancelar mesmo"** para confirmar, ou em **"Voltar"** para desistir.
3. Aparece "Pedido 261222-004 cancelado." e o cartão vai para a coluna "Cancelado".
4. Avise o cliente pelo botão "WhatsApp" do cartão. O sistema não manda mensagem sozinho.

**Se der errado:** "Não foi possível cancelar. Tente novamente."
**Atenção:** só dá para cancelar antes de confirmar a entrega. Pedido entregue não volta. O sistema não pede motivo do cancelamento. Como a venda só nasce na entrega, cancelar não mexe em caixa nem em estoque.

## Levar o pedido até a entrega

**Para quem:** Gerente e Administrador (no celular, ver tutorial próprio).
**Onde:** menu lateral "Delivery", aba "Pedidos".

1. Pedido em "Em preparo": quando a comida sair, clique em **"Saiu para entrega"**. O pedido vai para a coluna "Saiu para entrega".
2. Quando o entregador voltar com o pedido entregue, clique em **"Confirmar entrega"**.
3. Aparece "Pedido 261222-004 entregue, venda registrada.".
4. Nesse momento o sistema registra a venda (como venda de delivery), lança a receita no Financeiro e dá baixa no estoque.
5. O tempo no canto do cartão ("5 min", "1 h") conta desde que o pedido chegou.
6. Pedidos entregues e cancelados ficam no quadro por 24 horas. Depois somem do quadro, mas continuam no Fechamento e nos relatórios.

**Se der errado:**
- "A loja está bloqueada pela mensalidade, e a venda deste pedido não foi registrada. Regularize a assinatura e confirme a entrega de novo."
- "Seu usuário não pode confirmar a entrega. Peça para alguém do caixa ou da gerência confirmar."
- "Este pedido ainda não saiu para entrega. Atualize a tela e confira em que etapa ele está."
- "Não foi possível registrar a venda deste pedido. Ele continua em rota, tente de novo." Nos quatro casos o pedido fica onde estava. Clicar de novo não duplica a venda.

**Atenção:** pedido de retirada tem a etiqueta "Retirada" no cartão, mas os botões são os mesmos: "Saiu para entrega" e depois "Confirmar entrega". Use "Confirmar entrega" quando o cliente buscar no balcão.
**Atenção:** a venda do delivery não emite nota fiscal (NFC-e).

## Ver os itens e falar com o cliente no WhatsApp

**Para quem:** quem abre a tela vê os itens. O WhatsApp aparece para todos que veem o cartão.
**Onde:** menu lateral "Delivery", aba "Pedidos", cartão do pedido.

1. No cartão, clique em **"Ver itens"**. Aparecem quantidade, nome, observação e as escolhas do cliente (sabores, borda, adicionais). Para fechar, **"Ocultar itens"**.
2. Ao lado do telefone, clique em **"WhatsApp"**. Abre a conversa com o cliente e uma mensagem já escrita, conforme a etapa: confirmação do pedido (com itens, total, endereço) ou aviso de que saiu para entrega (com nome do entregador e valor a pagar).
3. Confira a mensagem e envie no próprio WhatsApp.
4. Para a mensagem abrir sozinha ao aceitar e ao marcar "Saiu para entrega", ligue **"Confirmar no WhatsApp"** na aba "Entrega e taxas".

**Se der errado:** "Não deu para carregar os itens." com o botão "Tentar de novo". Se o botão WhatsApp não aparece, o telefone do pedido não é válido.
**Atenção:** a lista de itens só entra na mensagem depois de abrir "Ver itens". O envio é sempre feito pela pessoa, o sistema não manda nada sozinho. Com "Confirmar no WhatsApp" ligado, abre uma aba nova a cada aceite.

## Reimprimir a via de um pedido

**Para quem:** quem abre a tela Delivery.
**Onde:** menu lateral "Delivery", aba "Pedidos", cartão do pedido, ao lado de "Ver itens".

1. No cartão, clique em **"Reimprimir"**.
2. O botão mostra "Imprimindo…".
3. Deu certo, aparece **"Saiu"** por alguns segundos.
4. A via sai como "Delivery 261222-004" (ou "Retirada 261222-004") com as escolhas e observações do cliente, na impressora de cada ponto de produção.

**Se der errado:** "Não foi possível ler os itens deste pedido." ou "Não foi possível imprimir agora.". Confira se a impressora está ligada e configurada em "Configurações", aba "Impressão".
**Atenção:** a via automática de pedido novo só sai se houver um computador com o sistema aberto e configurado para imprimir. Celular não imprime.

## Atender pedidos pelo celular

**Para quem:** quem tem a permissão "Cadastro de produtos" no Palm.
**Onde:** Palm, aba "Mais", botão **"Delivery"** ("Pedidos para entrega").

1. Abra o Palm, aba "Mais", e toque em **"Delivery"**.
2. No topo aparecem as etapas: **"Recebidos"**, **"Em preparo"**, **"Saiu p/ entrega"** e **"Entregues"**, cada uma com a contagem.
3. Toque no cartão para ver os itens. Toque de novo para esconder.
4. Toque no botão grande para avançar: **"Aceitar e preparar"**, **"Saiu para entrega"** ou **"Confirmar entrega"**.
5. Para falar com o cliente, toque em **"Falar no WhatsApp"**.
6. Para cancelar, toque em **"Cancelar"** e depois em **"Cancelar mesmo"** (ou "Voltar").
7. Para buscar pedidos na hora, toque no botão de atualizar (setas) no topo.
8. Se chegar pedido com o Palm aberto em outra tela, o aviso aparece por cima. Ao tocar, abre o Delivery na etapa certa.

**Se der errado:** "Não foi possível atualizar o pedido. Toque para tentar de novo.", "Não foi possível cancelar o pedido. Toque para tentar de novo.", "Não conseguimos carregar os pedidos." com o botão "Tentar de novo".
**Atenção:** no celular não dá para escolher entregador nem reimprimir. Com "Confirmar no WhatsApp" ligado, o celular não abre a mensagem sozinho, use "Falar no WhatsApp".
**Atenção:** no celular os pedidos cancelados aparecem na etapa "Recebidos", com a etiqueta "Cancelado" e sem botões.
**Atenção:** o som no celular só toca com o Palm aberto e a tela ligada.

## Cadastrar entregadores

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Entregadores", sub-aba "Equipe".

1. Abra a aba **"Entregadores"** e fique em **"Equipe"**.
2. Preencha **"Nome do entregador"** (obrigatório).
3. Se quiser, preencha **"Telefone (opcional)"** e o valor padrão "por entrega" (R$).
4. Clique em **"Adicionar"**. Aparece "Entregador cadastrado.".
5. Para mudar dados, clique no lápis ("Editar entregador"), altere e clique em **"Salvar"** (ou "Cancelar").
6. Para tirar da lista de escolha sem apagar, clique no botão de desligar. Aparece "Entregador desativado." e a etiqueta "inativo". O mesmo botão reativa.

**Se der errado:** "Não foi possível cadastrar o entregador.", "Não foi possível salvar.", "Não foi possível mudar o status do entregador.". O botão "Adicionar" fica apagado sem nome.
**Atenção:** não há opção de excluir entregador, só desativar.

## Escolher o entregador do pedido

**Para quem:** Gerente e Administrador. Os outros só veem quem está com o pedido.
**Onde:** menu lateral "Delivery", aba "Pedidos", cartão do pedido, linha "Entregador".

1. No cartão, na linha **"Entregador"**, abra a lista e escolha o nome.
2. O valor da corrida vem preenchido com o valor padrão do entregador.
3. Para mudar o valor só desta entrega, digite no campo "R$ ... por esta entrega" e clique no visto (ou aperte Enter).
4. Para tirar o entregador, escolha **"Sem entregador"**.

**Se der errado:** "Não foi possível atribuir o entregador. Tente novamente." Se aparece "Cadastre entregadores na aba “Entregadores”.", não há ninguém ativo cadastrado.
**Atenção:** o nome do entregador entra na mensagem de WhatsApp de "saiu para entrega".

## Pagar os entregadores

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Entregadores", sub-aba "Pagamento".

1. Abra o caixa antes (Frente de Caixa). Sem caixa aberto não dá para pagar.
2. Na aba "Entregadores", clique em **"Pagamento"**.
3. Escolha o período em **"De"** e **"Até"** (vem com o dia de hoje). Clique em **"Atualizar"** se precisar.
4. A tabela mostra cada entregador com **"Entregues"**, **"Em rota"** e **"A pagar"**.
5. Clique em **"Pagar"** na linha do entregador.
6. Aparece "Sair R$ X do caixa?". Clique em **"Confirmar"** (ou "Cancelar").
7. O valor sai do caixa como sangria e as corridas ficam marcadas como pagas. Aparece "Pago R$ X a Fulano." e a linha mostra "Pago".

**Se der errado:**
- "Abra o caixa antes de pagar o entregador."
- "Não há dinheiro suficiente na gaveta para este pagamento."
- "Nada a pagar para este entregador."
- "A saída de caixa foi registrada, mas não consegui marcar as corridas como pagas. Confira o caixa antes de pagar de novo."

**Atenção:** só entra no pagamento a corrida com entrega confirmada. Pedido "Em rota" aparece só para acompanhar.

## Ver o fechamento do delivery

**Para quem:** quem abre a tela Delivery.
**Onde:** menu lateral "Delivery", aba "Fechamento".

1. Abra a aba **"Fechamento"**.
2. Escolha o período em **"De"** e **"Até"** e clique em **"Atualizar"**.
3. Se aparecer o aviso vermelho "R$ X recebidos em dinheiro na entrega.", esse dinheiro ainda pode estar com o entregador. Confira antes de fechar o caixa.
4. Se aparecer "X pedidos ainda na rua", eles não contam como vendidos.
5. Veja os números: **"Vendido"**, **"Entregues"**, **"Ticket médio"**, **"Taxas de entrega"** e **"Cancelados"**.
6. Em **"Como o dinheiro entrou"**, veja quanto foi por dinheiro, Pix e cartão.

**Se der errado:** "Não foi possível carregar os pedidos." com o botão "Tentar de novo".
**Atenção:** esta tela não fecha o caixa e não mexe nele. É só conferência. O pagamento dos entregadores fica em "Entregadores", "Pagamento".

## Definir pedido mínimo e tempo de preparo

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Entrega e taxas", primeiros campos.

1. Abra a aba **"Entrega e taxas"**.
2. Em **"Pedido mínimo (R$)"**, digite o valor. Deixe 0 para não ter mínimo.
3. Em **"Tempo de preparo (min)"**, digite os minutos.
4. Clique fora do campo. O sistema salva sozinho e mostra "Configurações salvas.".

**Se der errado:** "Não foi possível salvar." Tente de novo.
**Atenção:** o pedido mínimo conta só os produtos, sem a taxa de entrega, e vale também para retirada. O cliente que fica abaixo recebe "Pedido abaixo do mínimo de R$ X.". O tempo de preparo aparece para o cliente no cardápio e na mensagem de WhatsApp.

## Ligar a retirada no local

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Entrega e taxas", bloco "Retirada no local".

1. Ligue a chave **"Retirada no local"**.
2. Se aparecer "Falta o endereço do estabelecimento", clique em **"Por distância (km)"** só para preencher o endereço.
3. No campo **"Endereço do estabelecimento (ponto de partida das entregas)"**, digite e escolha uma sugestão, ou clique em **"Localizar no mapa"**.
4. Volte para **"Por bairro / CEP"** se você cobra por bairro. Não crie anel de km se não quiser cobrar por distância.
5. Confira a frase "O cliente vai buscar em: ...".

**Atenção:** sem o endereço do estabelecimento, a retirada não aparece para o cliente, mesmo com a chave ligada. Na retirada o cliente não paga taxa.

## Configurar taxa de entrega por bairro ou por CEP

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Entrega e taxas", bloco "Taxa de entrega".

1. Clique em **"Por bairro / CEP"**.
2. Escolha **"Por bairro"** ou **"Por CEP"**.
3. Por bairro: digite o nome em **"Bairro"** e a taxa em **"Taxa R$"**.
4. Por CEP: digite **"CEP inicial"**, **"CEP final"** e **"Taxa R$"**.
5. Clique em **"Adicionar"**. A faixa aparece na lista, por exemplo "Centro, R$ 5,00" ou "Grátis" se a taxa for 0.
6. Para tirar uma faixa, clique na lixeira ("Excluir") ao lado dela.

**Se der errado:** "Informe o nome do bairro.", "Preencha os dois CEPs (8 dígitos, início ≤ fim).", "Não foi possível salvar.", "Essa faixa já tinha sido removida. A lista agora mostra o que está salvo.".
**Atenção:** quem está fora de todas as faixas não consegue pedir entrega e recebe "Endereço fora da área de entrega.". Sem nenhuma faixa, o cliente recebe "Este estabelecimento ainda não configurou as áreas de entrega.".
**Atenção:** o nome do bairro é comparado sem acento e sem maiúscula, mas precisa ser o mesmo nome que o cliente digita. Cadastre os nomes como o povo escreve.
**Atenção:** se existir qualquer anel por distância (km), as faixas por bairro e CEP param de valer. Use um modo só.

## Configurar taxa de entrega por distância (km)

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Entrega e taxas", bloco "Taxa de entrega".

1. Clique em **"Por distância (km)"**.
2. Em **"Endereço do estabelecimento (ponto de partida das entregas)"**, comece a digitar e escolha uma sugestão. O pino vai para o mapa.
3. Ou digite o endereço completo e clique em **"Localizar no mapa"**.
4. Se o pino ficou no lugar errado, arraste no mapa.
5. Clique no cadeado ("Bloquear edição do endereço") para ninguém mexer sem querer. Clique de novo para liberar.
6. Crie os anéis: em **"Até quantos km"** digite a distância, em **"Taxa R$"** o valor, e clique em **"Adicionar"**. Exemplo: até 2 km R$ 5, até 5 km R$ 8.
7. Fora do maior anel o cliente não consegue pedir.

**Se der errado:** "Informe a distância do anel em km (maior que zero).". "Não encontramos esse endereço. Ele foi salvo, marque o ponto arrastando o pino no mapa.". "Marque o ponto de partida no mapa, sem ele o cálculo por distância não funciona.".
**Atenção:** a distância é em linha reta, não pelo caminho das ruas. Se o cliente não tiver localização no endereço, recebe "Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.".

## Colocar produtos no cardápio online

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Cardápio".

1. Abra a aba **"Cardápio"**. O selo no topo diz o modo: **"Integrado ao PDV"** (o delivery usa o cadastro de Produtos) ou **"Delivery independente"** (plano só de delivery).
2. Integrado ao PDV: clique em **"Escolher e importar (N)"**. Na janela "Importar do PDV", marque os produtos (use "Buscar produto…", "Marcar estes" ou "Desmarcar estes") e clique em **"Importar N"**.
3. Para criar um item que ainda não existe, clique em **"Novo produto"**. Preencha **"Nome *"**, **"Preço (R$) *"** e **"Categoria"**. No modo integrado o produto nasce também no PDV.
4. Para caprichar no item, clique em **"Editar"** no cartão. Clique na foto para **"Enviar nova foto"**, **"Escolher da galeria"** ou **"Remover foto"**. Escreva a **"Descrição"** e clique em **"Salvar"**.
5. Para tirar o item do ar na hora (acabou o ingrediente), clique na chavinha ao lado do nome. Clique de novo para voltar a oferecer. A cozinha também pode avisar "Acabou" pela tela da Cozinha: aí o prato some do cardápio online, do caixa e do celular de uma vez, e volta com "Voltou".
6. Para tirar do delivery de vez, clique na lixeira e depois em **"Confirmar remoção"**.
7. Com mais de 8 itens aparecem a busca "Buscar no cardápio…" e o filtro de categoria.

**Se der errado:** "Não foi possível importar agora. Tente novamente.", "Informe o nome do produto.", "Preço deve ser maior que zero.", "Escolha um arquivo de imagem.", "Não foi possível enviar a foto.", "Não foi possível atualizar.", "Não foi possível remover.".
**Atenção:** no modo integrado, nome e preço vêm do Cadastro de Produtos. Para mudar o preço, mude lá. Insumos, itens de produção e produtos sem preço nunca entram no cardápio online.
**Atenção:** o "Acabou" da cozinha não tira o adicional do delivery ligado ao produto (o complemento da aba "Complementos"). Esse continua à venda até alguém desligar aqui.
**Atenção:** em "Configurações", aba "Delivery", há duas chaves que ajudam: **"Publicar produto novo automaticamente"** (produto novo do cadastro já entra no delivery) e **"Desabilitar no cadastro tira do cardápio online"**.

## Criar complementos (adicionais, molhos, sabores)

**Para quem:** Gerente e Administrador.
**Onde:** menu lateral "Delivery", aba "Complementos". Também dá para criar dentro de "Editar" produto, em "Extras deste produto".

1. Abra a aba **"Complementos"**.
2. Em "Novo grupo (ex.: Adicionais)", digite o nome e clique em **"Grupo"**. O editor do grupo abre.
3. Escolha **"Opcional"** ou **"Obrigatório"** e o **"máx"** de escolhas (0 é sem limite). A frase abaixo explica o que o cliente vai poder fazer.
4. Em "Buscar item já criado…", escolha o item, digite o preço extra ("R$ 0,00" sai como "Grátis") e clique em **"Adicionar"**. Arraste pela alça para mudar a ordem.
5. Em **"Aparece nestes produtos"**, busque e marque os produtos que levam esse grupo.
6. Em **"Subgrupos deste grupo"**, dá para reaproveitar outro grupo dentro deste.
7. Clique em **"Salvar"**. Aparece "Grupo salvo.". Para sair, **"Voltar"**.
8. Para apagar o grupo, clique na lixeira e confirme em **"Remover grupo"**.

**Se der errado:** "Não foi possível criar o grupo.", "Não foi possível salvar o grupo.", "Não foi possível salvar os itens.", "Não foi possível salvar onde o grupo aparece.". Se sair sem salvar, aparece "Alterações não salvas" com "Continuar editando" ou "Descartar e sair".
**Atenção:** os itens do grupo são escolhidos entre os produtos já cadastrados no sistema.

## Vender combos no delivery

**Para quem:** quem cadastra produtos (Gerente e Administrador).
**Onde:** os combos são criados em "Cadastro de Produtos", aba "Combos". Não há tela de combo dentro do Delivery.

1. Crie o combo em "Cadastro de Produtos", aba **"Combos"**, e deixe ativo.
2. Todo combo ativo aparece sozinho no cardápio online, na seção "Combos" (ou "Monte seu combo", quando todos têm escolhas a fazer).
3. Para conferir, clique em **"Ver cardápio do cliente"** na tela Delivery.
4. O pedido com combo chega no quadro como qualquer outro, com as escolhas do cliente em "Ver itens".

**Atenção:** o combo some do cardápio online sozinho se algum produto dele estiver desativado no cadastro, fora do ar no delivery, ou se a cozinha avisou que ele acabou. Combo com preço zero não é vendido.

## Mostrar o cardápio online ao cliente

**Para quem:** qualquer pessoa que abre a tela Delivery.
**Onde:** menu lateral "Delivery", botão **"Ver cardápio do cliente"**, no topo.

1. Clique em **"Ver cardápio do cliente"**.
2. Abre uma aba nova com o cardápio exatamente como o cliente vê.
3. Copie o endereço da barra do navegador. É esse link que você manda para os clientes (WhatsApp, Instagram).

**Atenção:** não existe botão de copiar link nem gerador de QR code. O link tem o formato "/cardapio?loja=nome-da-loja" no endereço do sistema. O endereço próprio por subdomínio ainda não está no ar.
**Atenção:** as avaliações que os clientes dão aos pedidos aparecem em "Área Admin", "Feedbacks" (só quem tem a permissão "Configurações").

## Perguntas comuns

- **Chegou pedido e não tocou nada. Por quê?** O som só sai depois de um clique na tela, e só com o sistema aberto. Clique em "Ativar som dos pedidos" se aparecer. Confira também se o botão está em "Avisos ligados" e se seu usuário tem a permissão "Cadastro de produtos".
- **O caixa não ouve o pedido de delivery. Como resolvo?** No padrão o Caixa não tem a permissão "Cadastro de produtos". O dono libera em "Configurações", "Usuários". Isso também abre para ele a tela Delivery e o cadastro de produtos.
- **Como recuso um pedido?** Não há "Recusar". Use o X do cartão e "Cancelar mesmo", e avise o cliente pelo WhatsApp.
- **Cancelei um pedido entregue por engano. E agora?** Pedido entregue não pode ser cancelado nem voltar. A venda já foi registrada. Quem desfaz é o caixa ou a gerência, cancelando a venda pelo caminho normal de cancelamento de vendas, que devolve o estoque.
- **Por que o botão "Abrir delivery" sumiu?** A abertura automática está ligada. Desligue em "Configurações", aba "Delivery", para controlar na mão.
- **O cliente diz que a loja está fechada, mas está no horário.** Confira o selo "Aberto no automático" e os dias marcados. Confira também se a mensalidade está em dia, porque com a assinatura bloqueada o cardápio não aceita pedidos.
- **O cliente diz que o endereço está fora da área.** O bairro dele não está cadastrado com o mesmo nome, ou está fora do maior anel de km. Lembre: se houver qualquer anel de km, bairro e CEP não valem.
- **Quando o dinheiro do delivery entra no caixa?** Na hora de "Confirmar entrega". Se foi em dinheiro, as notas podem ainda estar com o entregador. Veja o aviso vermelho na aba "Fechamento".
- **O estoque baixa quando?** Na hora de "Confirmar entrega", junto com a venda.
- **A via não saiu na impressora. O que faço?** Clique em "Reimprimir" no cartão. Para a via automática, precisa ter um computador ligado com o sistema aberto e a impressão configurada.
- **Posso mudar o preço de um produto só no delivery?** No modo "Integrado ao PDV", não. O preço é o mesmo do cadastro.
- **Como tiro rápido um item que acabou?** Na aba "Cardápio", clique na chavinha ao lado do nome. Ele sai do ar na hora. Ou a cozinha avisa "Acabou" no item do pedido, e ele sai também do caixa e do celular.
- **O cliente quer repetir o pedido de ontem. Como ele faz?** No cardápio, em "Meus pedidos", ele toca em "Pedir de novo". A sacola volta montada com os preços de hoje. Só funciona no mesmo celular e navegador do pedido.
- **No celular, por que um pedido cancelado aparece em "Recebidos"?** É assim que o Palm mostra hoje. Ele tem a etiqueta "Cancelado" e não tem botões, pode ignorar.
- **Onde vejo quanto pagar ao motoboy?** Aba "Entregadores", sub-aba "Pagamento". Só conta corrida com entrega confirmada.
- **Onde vejo a nota que o cliente deu?** Em "Área Admin", "Feedbacks", para quem tem a permissão "Configurações".
