# Clientes, avaliações e registro de atividades

Aqui você guarda o cadastro dos seus clientes, vê o que cada um comprou, controla quem está devendo fiado e recebe esse dinheiro. Também é onde você lê as avaliações que os clientes do delivery deixam, os problemas que a equipe relata, e o histórico de quem fez o quê no sistema.

**Quem usa:** Administrador, Gerente e Caixa usam a tela de Clientes. O Garçom só usa se o dono liberar a permissão "Clientes" para ele. Os Feedbacks são do Administrador (ou de quem tem a permissão "Configurações"). O histórico de ações é de Gerente e Administrador.
**Onde fica:** menu lateral "Clientes" (/app/clientes); menu lateral "Gestão" → cartão "Feedbacks" (/app/feedbacks); menu lateral "Relatório" → aba "Histórico de ações" (/app/relatorio).
**Computador ou celular:** a tela completa de Clientes, os Feedbacks e o histórico de ações ficam no computador. No celular (Palm), na aba "Mais" → "Clientes", dá para consultar o cliente, ver o fiado e registrar pagamento, mas não dá para cadastrar, editar nem excluir.

**Atenção:** a tela de Clientes faz parte do módulo "Clientes" do plano (planos Alto, Avançado e Completo). Se o plano não tiver, aparece "Clientes não está no seu plano atual" e o aviso "Fale com o suporte do Kora para habilitar esse recurso."

## Cadastrar um cliente

**Para quem:** Administrador, Gerente, Caixa (Garçom só com a permissão "Clientes" liberada).
**Onde:** computador, menu lateral "Clientes", botão **"Novo Cliente"** no alto à direita.

1. Clique em **"Novo Cliente"**. Abre a janela "Novo Cliente".
2. Preencha **"Nome"**. É obrigatório.
3. Preencha **"Telefone"** com DDD, por exemplo (11) 91234-5678. É obrigatório. O sistema coloca os parênteses e o traço sozinho.
4. Se quiser, preencha **"CPF / CNPJ"**. Antes, toque em **"CPF"** ou **"CNPJ"** para escolher o tipo. É opcional.
5. Se quiser, preencha **"Data de nascimento"**. Serve para separar os aniversariantes do mês em promoções.
6. Se for cliente de entrega, preencha **"Endereço"** (rua, número, bairro).
7. Em **"Observações"** anote o que ajuda no atendimento, por exemplo "sem cebola, apto 302".
8. Clique em **"Cadastrar"**. O botão só acende quando nome e telefone estão certos.
9. Depois de salvo, o sistema já abre o cadastro do cliente.

**Se der errado:**
- "Telefone incompleto, informe DDD e número." → falta o DDD ou dígitos. Confira o número.
- "CPF incompleto ou inválido." ou "CNPJ incompleto ou inválido." → o número está errado. Confira ou deixe o campo em branco.
- "Já existe um cliente com esse telefone: (nome)." → esse cliente já está cadastrado. Feche a janela e busque pelo nome ou telefone.
- "Não foi possível cadastrar o cliente." → falha de conexão. Tente de novo em instantes.

**Atenção:** não existe campo de e-mail no cadastro. Só um endereço por cliente.

## Buscar um cliente

**Para quem:** quem tem acesso a Clientes.
**Onde:** computador, menu lateral "Clientes", campo **"Buscar por nome ou telefone..."**.

1. Digite parte do nome ou do telefone. Pode digitar o telefone com ou sem parênteses e traço.
2. A lista atualiza sozinha logo depois que você para de digitar.
3. Clique no cartão do cliente para abrir o cadastro.

**Se der errado:**
- "Nenhum cliente encontrado" → ninguém com esse nome ou telefone. Tente outro pedaço do nome ou cadastre em "Novo Cliente".
- "Não foi possível carregar os clientes agora." → falha de conexão. Recarregue a página.

## Filtrar a lista de clientes

**Para quem:** quem tem acesso a Clientes.
**Onde:** computador, menu lateral "Clientes", botões logo abaixo da busca.

1. Use **"Todos"**, **"Frente de caixa"** ou **"Delivery"** para ver de onde o cliente veio. O número dentro do botão mostra quantos tem em cada um. "Delivery" é quem se cadastrou sozinho pedindo pelo site. "Frente de caixa" é quem foi cadastrado por alguém da equipe.
2. Em **"Aniversário em"**, escolha um mês para ver só quem faz aniversário nele. **"Qualquer mês"** volta a mostrar todos.
3. Clique em **"Com endereço"** para ver só quem tem endereço de entrega.
4. Os filtros se somam. Exemplo: "Delivery" + "Aniversário em Maio" + "Com endereço".
5. Para voltar a ver todo mundo, clique em **"Limpar filtros"**.

**Se der errado:**
- "Nenhum cliente com esses filtros" → existe cliente, mas nenhum passa nos filtros. Clique em "Limpar filtros".

**Atenção:** os filtros servem para montar a lista. O sistema não envia mensagem nem promoção para os clientes.

## Ver o cadastro e o histórico de compras de um cliente

**Para quem:** quem tem acesso a Clientes.
**Onde:** computador, menu lateral "Clientes", clique no cartão do cliente.

1. No topo aparecem nome, de onde veio ("Frente de caixa" ou "Delivery"), telefone, aniversário, documento e endereço.
2. O quadro **"Saldo de fiado"** mostra quanto ele deve ("Fulano deve R$ ...") ou **"Sem pendências"**.
3. Se houver fiado, aparece **"Contas em aberto"**, com cada conta, o vencimento e a marca "Vencido" quando passou do prazo.
4. Em **"Histórico de compras"** aparecem as vendas desse cliente, com a comanda, a data e o valor, da mais nova para a mais velha.
5. Para fechar, use a seta de voltar ou o X.

**Se der errado:**
- "Nenhuma venda registrada para este cliente ainda." → nenhuma venda foi ligada a ele. Só entram no histórico as vendas em que o cliente foi vinculado à comanda ou escolhido no fiado.
- "Não foi possível carregar o histórico agora." → falha de conexão. Feche e abra de novo.

**Atenção:** o histórico mostra só a lista de vendas (até as 200 últimas). Ticket médio, frequência de visitas e itens preferidos ainda não aparecem. Não mostra os itens de cada venda.

## Ver o CPF completo de um cliente

**Para quem:** só Gerente e Administrador.
**Onde:** computador ou celular, dentro do cadastro do cliente, ao lado do CPF.

1. Abra o cliente.
2. O CPF aparece escondido, assim: ***.982.247-**. O miolo serve para conferir se é a pessoa certa.
3. Clique em **"Ver"** para mostrar o número inteiro.
4. Clique em **"Ocultar"** para esconder de novo.

**Atenção:** cada vez que alguém clica em "Ver", o sistema registra quem abriu o CPF de qual cliente (exigência da LGPD). Caixa e Garçom nunca veem o botão "Ver". Na lista de clientes o CPF fica sempre escondido. CNPJ aparece inteiro para todos, porque é documento de empresa.

## Editar um cliente

**Para quem:** Administrador, Gerente, Caixa (Garçom só com a permissão "Clientes").
**Onde:** computador, cadastro do cliente, botão **"Editar"**.

1. Abra o cliente e clique em **"Editar"**. Abre a janela "Editar cliente".
2. Mude o que precisar: "Nome", "Telefone", "Data de nascimento", "Endereço", "Observações".
3. Para mudar um CPF já cadastrado, clique em **"Trocar CPF"** e digite o novo. Se apagar e deixar em branco, o documento sai do cadastro ao salvar.
4. Se desistir da troca, clique em **"Manter o atual"**.
5. Clique em **"Salvar"**. O botão só acende quando nome e telefone estão certos.

**Se der errado:**
- "Telefone incompleto, informe DDD e número." → confira o número.
- "Não foi possível salvar as alterações." → falha de conexão. Tente de novo.

**Atenção:** na edição o sistema não avisa se o telefone novo já é de outro cliente. Confira antes de salvar.

## Excluir um cliente

**Para quem:** só Gerente e Administrador.
**Onde:** computador, cadastro do cliente, botão vermelho **"Excluir"** ao lado de "Editar".

1. Abra o cliente e clique em **"Excluir"**.
2. Leia o aviso "Excluir (nome) do cadastro?".
3. Se estiver certo, clique em **"Sim, excluir"**. Para desistir, **"Cancelar"**.
4. O cliente some da lista na hora.

**Se der errado:**
- "Este cliente ainda deve R$ ... de fiado. Registre o pagamento das contas em aberto antes de excluir." → primeiro receba o fiado (veja "Receber o fiado de um cliente"), depois exclua. Clique em "Entendi" para fechar o aviso.
- "Não foi possível excluir o cliente agora." → falha de conexão. Tente de novo.

**Atenção:** excluir não dá para desfazer. Os dados pessoais (telefone, documento, endereço e observações) são apagados e o nome vira "Cliente removido". As vendas e os lançamentos continuam no sistema, sem identificação. É também o caminho para atender um pedido de remoção de dados pela LGPD. Não existe juntar dois cadastros repetidos do mesmo cliente.

## Vincular um cliente à comanda no caixa

**Para quem:** quem opera a Frente de Caixa (Caixa, Gerente, Administrador).
**Onde:** computador, menu lateral "Frente de Caixa", com a comanda aberta, botão **"Cliente"** ao lado do botão da mesa.

1. Abra a comanda.
2. Clique em **"Cliente"**. Abre a janela "Vincule um cliente a esta comanda".
3. Em **"Busque por nome ou telefone"**, digite e clique no cliente certo.
4. Se não achar, clique em **"+ Cadastrar "(nome)" como novo cliente"**, digite o telefone e clique em **"Cadastrar e usar"**.
5. Clique em **"Vincular cliente"**. O botão da comanda passa a mostrar o nome do cliente.
6. Para tirar o cliente, abra de novo, clique no X ao lado do nome e depois em **"Salvar sem cliente"**.

O cliente vinculado entra no histórico de compras dele, já fica escolhido se a venda for fiado, e o CPF dele já vem preenchido para a nota.

**Se der errado:**
- "Não foi possível buscar clientes agora." → falha de conexão. Tente de novo.
- "Já existe um cliente com esse telefone: (nome)." → busque pelo nome e escolha o cadastro que já existe.

## Vender fiado (pendurar a conta)

**Para quem:** quem opera a Frente de Caixa (Caixa, Gerente, Administrador). Precisa do módulo Clientes no plano.
**Onde:** computador, Frente de Caixa, na tela de pagamento da comanda.

1. Na hora de cobrar, escolha a forma de pagamento fiado.
2. Aparece **"Cliente do fiado"** com a busca "Fiado exige cliente, busque por nome ou telefone".
3. Busque e clique no cliente. Se não existir, use **"+ Cadastrar "(nome)" como novo cliente"**, digite o telefone e clique em **"Cadastrar e usar"**.
4. Confirme o pagamento. A venda só fecha depois que um cliente foi escolhido.
5. O valor vira uma conta a receber no Financeiro, com vencimento em 30 dias, e aparece no "Saldo de fiado" do cliente.

**Atenção:** hoje a tela de pagamento não oferece a opção fiado. As formas que vêm de fábrica são Dinheiro, Crédito, Débito e Pix. Uma forma criada em "Configurações" → "Meios de Pagamento" com o nome "Fiado" não liga o fiado: a venda fecha como paga e não vira conta a receber. Até isso ser corrigido, anote o fiado por fora ou lance uma conta a receber em "Novo lançamento" no Financeiro (essa conta não aparece no cadastro do cliente). Quando funcionar, venda fiado será só no computador (no celular aparece "só no computador"). Não existe limite de crédito por cliente nem cobrança automática.

## Receber o fiado de um cliente

**Para quem:** quem tem acesso a Clientes (Administrador, Gerente, Caixa; Garçom se liberado).
**Onde:** computador, cadastro do cliente, seção "Contas em aberto". Também no celular, aba "Mais" → "Clientes".

1. Abra o cliente que veio pagar.
2. Em **"Contas em aberto"**, ache a conta que ele está pagando.
3. Clique em **"Registrar pagamento"**.
4. Confira o valor e clique em **"Confirmar"** (no celular, **"Confirmar pagamento"**). Para desistir, **"Cancelar"**.
5. A conta sai da lista e o saldo diminui. Quando zera, aparece "Sem pendências" (no celular, "Em dia").

**Se der errado:**
- "Não foi possível registrar o pagamento agora." → falha de conexão. Tente de novo.

**Atenção:** só aparecem contas aqui se houver venda fiado gravada no nome do cliente, e hoje o caixa não consegue gravar fiado (veja "Vender fiado"). Cada conta é baixada inteira. Não dá para registrar pagamento de só uma parte da conta. A baixa marca a conta como recebida no Financeiro com o nome de quem registrou.

## Consultar clientes e fiado pelo celular

**Para quem:** quem tem a permissão "Clientes" e usa o Palm.
**Onde:** celular, aba **"Mais"** → **"Clientes"**.

1. No alto aparece quantos clientes existem e quantos têm fiado em aberto.
2. Use **"Buscar por nome ou telefone…"** para achar o cliente.
3. A lista mostra primeiro quem está devendo, com o valor e a etiqueta **"Fiado"**. Quem não deve aparece com **"Em dia"**.
4. Toque no cliente para ver documento, endereço, **"Saldo de fiado"**, **"Contas em aberto"** e **"Histórico de compras"**.
5. Para receber, toque em **"Registrar pagamento"** e depois em **"Confirmar pagamento"**.
6. A seta no alto volta para a lista.

**Atenção:** no celular não dá para cadastrar, editar nem excluir cliente. Para isso use o computador.

## Ver as avaliações dos clientes e os relatos da equipe

**Para quem:** Administrador (ou quem tem a permissão "Configurações").
**Onde:** computador, menu lateral **"Gestão"** → cartão **"Feedbacks"** (/app/feedbacks).

1. Abra "Gestão" e clique em **"Feedbacks"**.
2. No alto, o quadro **"Nota dos clientes"** mostra a nota média (de 5) e quantas avaliações chegaram.
3. O quadro **"Esperando resposta"** mostra quantos itens ainda não foram marcados como resolvidos.
4. Use **"Tudo"**, **"Da equipe"** ou **"Dos clientes"** para escolher de quem ver.
5. Use **"Abertos"**, **"Resolvidos"** ou **"Todos"** para escolher a situação. A tela abre em "Abertos".
6. Cada item mostra se veio de "Cliente" ou "Equipe", as estrelas e a nota por extenso (Ruim, Fraco, Ok, Bom, Ótimo), quando chegou, o texto, a tela em que a pessoa estava e quem relatou.
7. Para ver tudo de novo, clique em **"Ver todos"**. Para buscar o que chegou agora, clique em **"Atualizar"**.

Nos relatos da equipe pode aparecer em que pé está a correção: "Em análise", "Em correção", "Corrigido", "Analisado, não é defeito" ou "Analisado, sem mudança por enquanto". Quem atualiza isso é o suporte do Kora.

**Se der errado:**
- "Ainda não chegou nenhum feedback" → ninguém mandou nada ainda.
- "Nenhum feedback com esses filtros" → clique em "Ver todos".
- "Não deu para carregar os feedbacks agora. Tente de novo." → clique em "Atualizar".

**Atenção:** não dá para responder o cliente por aqui. O sistema não envia resposta. A avaliação não mostra de qual pedido veio nem o nome do cliente.

## Marcar um feedback como resolvido

**Para quem:** Administrador (ou quem tem a permissão "Configurações").
**Onde:** computador, "Gestão" → "Feedbacks", no rodapé de cada item.

1. Depois de tratar o assunto, clique em **"Marcar como resolvido"**.
2. O item ganha a marca "Resolvido" e sai da lista de "Abertos".
3. Se marcou por engano, vá em "Resolvidos" e clique em **"Reabrir"**.

**Se der errado:**
- "Não deu para salvar. Tente de novo." → falha de conexão. Clique de novo.

## Relatar um problema ou ideia ao dono

**Para quem:** qualquer pessoa logada no computador.
**Onde:** computador, botão **"Reportar algo"** no rodapé do menu lateral.

1. Clique em **"Reportar algo"**. Abre a janela "O que aconteceu?".
2. Escreva o problema ou a ideia com suas palavras. Não precisa dizer em que tela estava, isso vai junto sozinho.
3. Clique em **"Enviar"**. O botão só acende com pelo menos 5 letras.
4. Aparece "Seu relato chegou. O dono vê na lista de feedbacks." Clique em **"Fechar"**.

**Se der errado:**
- "Não deu para enviar agora. Tente de novo em instantes." → falha de conexão.

**Atenção:** o botão não existe no Palm (celular).

## Entender como o cliente do delivery avalia

**Para quem:** dono e gerente, para saber de onde vêm as notas.
**Onde:** site de pedidos (cardápio online), na tela "Pedido enviado!".

1. O cliente faz o pedido pelo site.
2. Na tela de confirmação aparece "Como foi seu pedido?" com 5 estrelas.
3. Ele escolhe a nota. Pode escrever um comentário em "Quer contar mais? (opcional)".
4. Ele toca em **"Enviar avaliação"** e vê "Obrigado pela avaliação!".
5. A nota aparece na tela de Feedbacks, em "Dos clientes".

**Atenção:** a avaliação aparece logo depois de o cliente mandar o pedido, antes de a comida chegar. Ele só avalia nesse momento; não existe pedido de avaliação depois da entrega. Pedido feito no balcão não tem avaliação.

## Ver quem fez o quê (histórico de ações)

**Para quem:** Gerente e Administrador.
**Onde:** computador, menu lateral **"Relatório"** → aba **"Histórico de ações"**.

1. Abra "Relatório" e clique na aba **"Histórico de ações"**.
2. Escolha o período no alto: **"Hoje"**, **"7 dias"**, **"30 dias"**, **"Tudo"** ou **"Período"** (escolha as datas de início e fim).
3. Filtre pelo tipo: **"Todos"**, **"Vendas"**, **"Caixa"** ou **"Auth"** (entradas e saídas do sistema).
4. A tabela mostra **"Data / Hora"**, **"Ação"**, **"Operador"**, **"Cargo"** e **"Descrição"**.
5. Clique em **"↻ Atualizar"** para trazer as ações mais novas.

O que fica registrado: entrada e saída de cada pessoa, abrir e fechar o caixa, abrir, finalizar e cancelar comanda, lançar, cancelar e transferir itens, cancelar venda, remover produto, mudanças de mesas, andamento da cozinha e do delivery.

**Se der errado:**
- "Acesso restrito a administradores e gerentes" → seu cargo não vê essa aba.
- "Não deu para carregar o histórico de ações." → clique em "Tentar de novo".
- "Nenhum evento no período selecionado" → troque o período.

**Atenção:** a tela traz só as 2000 ações mais recentes. Ações com mais de 180 dias podem ser arquivadas e aí só o suporte consegue consultar. Cadastro, edição e exclusão de cliente, e quem abriu o CPF, são registrados em outro lugar e não aparecem nessa tabela.

## Exportar o histórico de ações

**Para quem:** Gerente e Administrador.
**Onde:** computador, "Relatório" → "Histórico de ações", botões no alto à direita.

1. Escolha o período e o filtro que quer.
2. Clique em **"PDF"** para imprimir ou salvar em PDF.
3. Clique em **"Excel"** para baixar a planilha.

O arquivo sai com o título "Logs de Operadores" e as mesmas colunas da tela.

## Perguntas comuns

- **Preciso cadastrar o cliente para vender?** Não. A venda pode ser sem cliente. Só a venda fiado exige cliente.
- **Por que não consigo cadastrar sem telefone?** O telefone é obrigatório, porque é o contato para cobrar fiado e fazer entrega.
- **Apareceu "Já existe um cliente com esse telefone". E agora?** O cliente já está cadastrado. Busque pelo nome ou telefone e use o cadastro que existe.
- **Por que eu não vejo o CPF inteiro?** Só Gerente e Administrador podem ver, clicando em "Ver" no cadastro. Fica registrado quem viu.
- **Onde vejo quem está me devendo?** No celular, em "Mais" → "Clientes", quem deve aparece primeiro. No computador, abra o cliente e veja "Saldo de fiado". O total de contas a receber também fica no Financeiro.
- **O cliente pagou só metade do fiado. Como registro?** Não dá para registrar pagamento parcial. Cada conta é baixada inteira.
- **Criei a forma de pagamento "Fiado" e a venda não ficou no nome do cliente. Por quê?** Hoje o sistema não reconhece uma forma criada com esse nome como fiado. A venda fica como paga. Precisa de correção no sistema; até lá, anote por fora.
- **Quanto tempo o cliente tem para pagar o fiado?** O sistema coloca vencimento de 30 dias. Depois disso a conta aparece como "Vencido".
- **Posso excluir um cliente que ainda deve?** Não. Primeiro registre o pagamento das contas em aberto.
- **Tem programa de fidelidade, pontos ou cartão de mensalista?** Não. O sistema não tem fidelidade, pontos, cashback nem mensalidade de cliente. O que dá para fazer é filtrar aniversariantes do mês.
- **Como respondo a avaliação de um cliente?** Não dá para responder pelo sistema. Você lê e marca como resolvido.
- **Como sei de qual pedido é a avaliação?** A tela não mostra o pedido nem o nome do cliente, só a nota, o comentário e o dia.
- **O garçom não vê a tela de Clientes. Por quê?** Por padrão o garçom não tem acesso. O dono libera em "Configurações" → "Usuários", marcando a permissão "Clientes" para o cargo ou para a pessoa.
- **Como descubro quem cancelou uma comanda?** Em "Relatório" → "Histórico de ações", filtro "Vendas", procure a ação de cancelamento no dia.
- **Dá para mandar promoção para os aniversariantes pelo sistema?** Não. O filtro "Aniversário em" mostra a lista, mas o envio é por fora (WhatsApp, por exemplo).
