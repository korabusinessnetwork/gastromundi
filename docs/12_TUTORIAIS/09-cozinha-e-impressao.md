# Cozinha e impressão

Aqui a cozinha vê os pedidos chegando na tela, marca o que está em preparo e o que ficou pronto, avisa quando um prato acabou, e as comandas saem na impressora térmica de cada setor (cozinha, bar, caixa). A impressão passa pelo Kora Printer, um programa gratuito instalado no computador do caixa, que também recebe pedidos do celular do garçom quando a internet cai.

**Quem usa:** cozinheiro e equipe da produção (tela da Cozinha); o dono, com cargo "Administrador" (configurar impressão e o Kora Printer); garçom (pedido sem internet).
**Onde fica:** tela da Cozinha no endereço /app/cozinha (computador) ou na aba "Mais" → "Cozinha" (celular); configuração em "Configurações" → aba "Impressão", /app/configuracoes; impressoras e setores na janela do Kora Printer, pelo ícone perto do relógio do Windows.
**Computador ou celular:** tela da Cozinha nos dois. Configuração de impressão e Kora Printer só no computador com Windows.

## Abrir a tela da Cozinha

**Para quem:** quem tem a permissão "Cozinha (KDS)". Por padrão, todos os cargos têm: "Garçom", "Caixa", "Gerente" e "Administrador".
**Onde:** computador: endereço /app/cozinha. Celular: aba "Mais" → "Cozinha".

1. No computador, entre no sistema e digite no navegador o endereço do sistema seguido de /app/cozinha.
2. Aparece o título "Cozinha" com "Painel de preparo em tempo real" e três colunas: "Aguardando", "Em Preparo" e "Pronto". Cada coluna mostra quantos pedidos tem.
3. No celular, abra o Palm, toque na aba "Mais" e depois em "Cozinha" ("Painel de produção").
4. No celular, em vez de colunas, aparecem três botões no topo: "Fila", "Em preparo" e "Prontos". Toque em um para ver só aquela etapa. Embaixo do título aparece quantos pedidos estão na fila.
5. Deixe a tela aberta. Pedido novo aparece sozinho, sem recarregar.

**Se der errado:** "Não deu para carregar os pedidos. Pode haver pedidos esperando que não estão nesta tela." Confira a internet e toque em "Tentar de novo". Se aparecer "Cozinha não está no seu plano atual", o plano do estabelecimento não inclui a tela da cozinha.
**Atenção:** no computador, a Cozinha não aparece mais no menu lateral (foi tirada a pedido do dono). Só se chega pelo endereço /app/cozinha. Dica: salve esse endereço nos favoritos do navegador do computador da cozinha.
**Atenção:** a tela da cozinha está nos planos Médio, Alto, Avançado e Completo. No plano Básico e no Simples ela não existe.

## Começar o preparo de um pedido

**Para quem:** quem tem a permissão "Cozinha (KDS)".
**Onde:** tela da Cozinha, coluna "Aguardando" (computador) ou "Fila" (celular).

1. Os pedidos chegam na coluna "Aguardando", do mais antigo para o mais novo.
2. Cada cartão mostra a comanda (ex.: "Comanda 12"), a mesa, há quanto tempo o pedido espera, os itens com a quantidade e as observações.
3. No computador, toque em "Iniciar Preparo". No celular, toque em "Começar preparo".
4. O cartão passa para "Em Preparo". O tempo volta a contar a partir desse momento.

**Se der errado:** "Não deu para começar o preparo da Comanda 12. Tente de novo." (computador) ou "Não deu para começar o preparo. Toque de novo." (celular). Confira a internet e toque de novo. Se outra pessoa já começou o mesmo pedido em outra tela, o sistema não deixa começar duas vezes.
**Atenção:** a tela trabalha com a comanda inteira, não item por item. Não dá para começar só um prato da comanda.

## Marcar pedido pronto

**Para quem:** quem tem a permissão "Cozinha (KDS)".
**Onde:** tela da Cozinha, coluna "Em Preparo".

1. Quando terminar o pedido, ache o cartão na coluna "Em Preparo".
2. No computador, toque em "Marcar Pronto". No celular, toque em "Marcar pronto".
3. O cartão vai para "Pronto". No celular ele fica menor e mostra "pronto há X min".
4. O pedido sai da tela sozinho quando a comanda é fechada no caixa.

**Se der errado:** "Não deu para marcar como pronto a Comanda 12. Tente de novo." Confira a internet e toque de novo.
**Atenção:** marcar pronto não avisa o garçom no celular dele. Avise o salão do jeito de sempre (sineta, chamada).
**Atenção:** não existe botão para voltar um pedido de etapa. Se marcou pronto por engano, ele fica em "Pronto".
**Atenção:** se o garçom lançar mais itens numa comanda que já está em "Pronto", ela continua em "Pronto". Os itens novos aparecem no cartão, mas a comanda não volta para "Aguardando". Fique de olho no papel que sai na impressora.

## Ver os pedidos atrasados

**Para quem:** cozinha e gerente.
**Onde:** tela da Cozinha.

1. Cada cartão mostra um relógio com o tempo da etapa atual: em "Aguardando", desde que o pedido chegou; em "Em Preparo", desde que o preparo começou.
2. Passou de 15 minutos na mesma etapa, o cartão fica destacado e o relógio vira um triângulo de alerta.
3. Atenda primeiro os destacados. A ordem da coluna já é do mais antigo para o mais novo.
4. O tempo se atualiza sozinho a cada 30 segundos.

**Atenção:** o limite de 15 minutos é fixo. Ainda não dá para mudar por produto nem por estabelecimento.

## Avisar que um prato acabou

**Para quem:** quem tem a permissão "Cozinha (KDS)" (de fábrica: Garçom, Caixa, Gerente e Administrador).
**Onde:** tela da Cozinha, no item de qualquer pedido. Computador (/app/cozinha) e celular ("Mais" → "Cozinha").

1. Ache um pedido que tenha o prato que acabou. Na ponta de cada item aparece "Acabou?".
2. Toque no item. Abre a janela com a pergunta "[nome do prato] acabou?" e o aviso "Sai na hora do caixa, do celular do garçom e do cardápio online. O combo que leva este item também para de vender.".
3. Se o item leva mais de um produto (combo, produto com escolha), a janela pergunta primeiro **"O que acabou?"**. Toque no produto certo.
4. Escolha:
   - **"Acabou, só hoje"** ("Volta sozinho amanhã"): volta à venda na meia-noite.
   - **"Acabou, até eu avisar"** ("Só volta quando alguém tocar em Voltou").
5. A janela fecha. Na ponta do item aparece "Acabou" em destaque (no combo, "Acabou: [nome]"), e um recado embaixo diz "[nome] saiu da venda no caixa, no celular e no cardápio online.".
6. O prato entra na faixa **"Acabou hoje"**, no topo da Cozinha.
7. Para desistir sem avisar, toque em **"Cancelar"**.

**Se der errado:**
- "Sem internet, o aviso não chega às outras telas. Confira a rede e toque de novo."
- "Não deu para avisar agora. Toque de novo."
- "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura."
- "Este item não está ligado a um produto do cadastro. Toque no produto em outro pedido, ou avise o gerente."
- "Não deu para carregar o que vai neste combo. Confira a internet e tente de novo." → toque em **"Tentar de novo"**.
- O recado de erro fica na tela até alguém fechar no X ou tentar de novo.
**Atenção:** no pedido que veio do delivery, o item não guarda o que o cliente escolheu, só o texto. A janela avisa: "O aviso vale para o item inteiro. Se acabou só uma escolha dele, avise o gerente. Se for um sabor, dá também para tocar nele num pedido feito na casa.". O adicional do delivery (complemento ligado ao produto) continua à venda no cardápio online: tire na tela "Delivery". Se o item não vira botão (sem "Acabou?"), a atualização do banco ainda não chegou ao seu estabelecimento. O item já lançado numa comanda continua nela. Pela página do Wi-Fi do caixa, sem internet, o aviso leva até um minuto para chegar.

## Avisar que o prato voltou

**Para quem:** quem tem a permissão "Cozinha (KDS)".
**Onde:** faixa "Acabou hoje" no topo da Cozinha (computador e celular). Também no "Cadastro Produtos" e no "Cardápio" do celular.

1. No topo da Cozinha, a faixa **"Acabou hoje"** mostra quantos itens estão fora, com "Fora do caixa, do celular e do cardápio online".
2. Cada linha diz o prato, quem avisou e a hora (ex.: "Bea avisou às 19:40") e até quando: "Só hoje, volta sozinho amanhã" ou "Até alguém avisar que voltou".
3. Toque em **"Voltou"** na linha do prato. Aparece "[nome] voltou para a venda.".
4. Também dá para tocar no item de um pedido: a janela diz "[nome] acabou" e oferece **"Voltou"**.
5. Para um aviso "só hoje" que deve durar mais, toque no item e em **"Deixar fora até eu avisar"** ("Não volta sozinho amanhã").

**Se der errado:** "[nome] voltou, mas continua fora da venda porque está desligado no cadastro de produtos." → o dono desligou o produto no cadastro; quem religa é ele, em "Cadastro Produtos".
**Atenção:** sem nada fora da venda, a faixa "Acabou hoje" não aparece. Cada aviso e cada volta ficam registrados com quem foi e a hora.

## Imprimir a via de produção pela tela da Cozinha

**Para quem:** quem usa a tela da Cozinha no computador.
**Onde:** tela da Cozinha no computador, ícone de impressora no canto de cada cartão ("Imprimir via de produção").

1. Ache o cartão do pedido.
2. Toque no ícone de impressora no topo do cartão.
3. Com o Kora Printer funcionando, o papel sai direto na impressora de cada setor (cozinha, bar...), sem perguntar nada.
4. Sem o Kora Printer, abre a janela de impressão do navegador. Escolha a impressora e confirme.
5. O papel da produção não tem preço. Mostra comanda, mesa, garçom, horário, itens, observações e as escolhas do item (sabor, ponto, adicionais).

**Se der errado:** aparece um aviso na tela. "O Kora Printer não está aberto neste computador. Abra o Kora Printer e tente imprimir de novo." → abra o Kora Printer pelo ícone perto do relógio. "Não foi possível abrir a janela de impressão. Verifique se o navegador bloqueou o pop-up." → libere pop-ups para o site do sistema. "Não saiu em: Bar." → só aquele setor falhou, veja a impressora dele.
**Atenção:** no celular, a tela da Cozinha não tem botão de imprimir.
**Atenção:** este botão imprime a comanda inteira, inclusive o que já tinha saído antes. Para reimprimir também existe o botão "Reimprimir comanda" na comanda aberta da "Frente de Caixa".

## Instalar o Kora Printer no computador do caixa

**Para quem:** dono ("Administrador"), uma vez por computador.
**Onde:** "Configurações" → aba "Impressão" → aba "Impressoras".

1. No computador do caixa (Windows), entre no sistema como administrador.
2. Vá em "Configurações", aba "Impressão", aba "Impressoras".
3. Se aparecer "O Kora Printer não está aberto neste computador.", toque em "Baixar o Kora Printer".
4. Abra o arquivo KoraPrinter-Setup que baixou e espere terminar. Ele instala sozinho, sem perguntar nada.
5. Se o Windows mostrar "O Windows protegeu o seu computador", clique em "Mais informações" e depois em "Executar assim mesmo". É normal: o programa ainda não tem assinatura digital paga.
6. O Kora Printer abre sozinho e fica com um ícone perto do relógio do Windows. Ele também cria um atalho na Área de Trabalho.
7. A partir daí ele abre sozinho junto com o Windows.
8. Se este computador tinha a KORA Ponte antiga, o Kora Printer desliga ela e toma o lugar dela sozinho. Não precisa fazer nada.
9. Volte ao sistema e toque em "Procurar de novo".

**Se der errado:** se o botão "Baixar o Kora Printer" não aparecer, peça o instalador ao suporte da Kora. Se a tela continuar dizendo que o Kora Printer não está aberto, veja o tutorial "Ligar o Kora Printer ao estabelecimento".
**Atenção:** o Kora Printer só funciona no Windows. Não existe versão para Mac nem para celular.
**Atenção:** a impressora térmica precisa estar instalada no Windows antes (com o programa do fabricante dela). O Kora Printer só enxerga impressoras que aparecem na lista de impressoras do Windows.

## Ligar o Kora Printer ao estabelecimento

**Para quem:** dono ("Administrador").
**Onde:** "Configurações" → "Impressão" → aba "Pedidos sem Internet", e a janela do Kora Printer.

1. Com o Kora Printer instalado, entre no sistema neste mesmo computador.
2. Vá em "Configurações", aba "Impressão", aba "Pedidos sem Internet".
3. Ligue a chave "Receber pedidos do celular do garçom neste computador". O texto embaixo muda para "Ligado".
4. Em alguns segundos a janela do Kora Printer abre sozinha com a pergunta "Liberar o sistema KORA neste computador?" e o endereço que pediu.
5. Confira se o endereço é o mesmo que você usa para entrar no sistema. Se for, toque em "Liberar". Se não reconhece, toque em "Recusar".
6. Na janela do Kora Printer, o quadro "Estabelecimento" passa a mostrar o nome do seu estabelecimento.
7. Na aba "Pedidos sem Internet" do sistema aparece "Ponte ligada e vinculada a" seguido do nome do estabelecimento.

**Se der errado:** "Falta ligar ao estabelecimento" na janela do Kora Printer → confira se a chave do passo 3 está ligada e se você está logado no sistema neste computador. "Não deu para salvar. Confira a internet e tente de novo." → a chave não gravou, tente de novo com internet. "Sem internet agora..." → quando a internet voltar, toque em "Já voltou a internet? Buscar o ajuste agora".
**Atenção:** pelo que o sistema faz hoje, o Kora Printer só se liga ao estabelecimento com essa chave ligada. Com ela desligada, o sistema não consegue conversar com o Kora Printer, a aba "Impressoras" diz que ele não está aberto e as comandas saem pela janela de impressão do navegador. Mesmo que você não use pedido sem internet, deixe a chave ligada no computador do caixa.
**Atenção:** a aba "Impressão" só aparece para o cargo "Administrador".

## Escolher as impressoras e os setores (áreas)

**Para quem:** dono ou quem cuida do computador do caixa.
**Onde:** janela do Kora Printer → botão "Escolher impressoras e áreas" (depois da primeira vez, o botão vira "Mudar impressoras e áreas").

1. Clique no ícone do Kora Printer perto do relógio do Windows (ou no menu dele, "Abrir Kora Printer").
2. No quadro "Impressão", toque em "Escolher impressoras e áreas".
3. Em "Áreas", cada área é um lugar que recebe papel: caixa, cozinha, bar. Já vem uma área marcada como "Principal".
4. Escreva o nome da área (até 40 letras) e escolha a impressora em "Escolha a impressora".
5. Para criar outro setor, toque em "Adicionar área", dê o nome (ex.: "Bar") e escolha a impressora dele.
6. Para trocar qual é a principal, toque em "Tornar principal" na área certa. A principal recebe os cupons do caixa e tudo que não tiver área escolhida.
7. Para apagar uma área, toque em "Tirar". O que ia para ela passa a sair na principal.
8. Toque em "Testar" ao lado de uma área para mandar uma folha de teste para a impressora dela.
9. Toque em "Salvar". Sem salvar, nada muda.

**Se der errado:** o botão "Salvar" fica travado e aparece o motivo: "Dê um nome a cada área.", "Duas áreas estão com o mesmo nome.", "Escolha a impressora de pelo menos uma área." Se a impressora aparece com "(não achada agora)", ela não está ligada ou foi tirada do Windows. Se tocar em "Voltar" sem salvar, ele pergunta "Sair sem salvar? O que você mudou aqui fica de fora."
**Atenção:** se o sistema já tinha impressoras configuradas antes do Kora Printer, na aba "Impressoras" do sistema aparece "Levar a configuração para o Kora Printer". Um toque leva tudo. Ele também faz isso sozinho na primeira impressão.

## Mandar cada categoria para o seu setor (vias por setor)

**Para quem:** dono ou quem cuida do computador do caixa.
**Onde:** janela do Kora Printer → "Escolher impressoras e áreas" → "O que sai em cada área".

1. Crie antes as áreas (ex.: "Cozinha" e "Bar"), como no tutorial anterior.
2. Em "O que sai em cada área" aparecem as categorias do seu cardápio.
3. Ao lado de cada categoria, escolha a área. Ex.: "Bebidas" → "Bar", "Pratos" → "Cozinha". Categoria sem escolha sai na principal.
4. Se um produto não segue a categoria dele (ex.: um suco feito na cozinha), abra "Um produto vai para outra área".
5. Digite o nome em "Procurar produto pelo nome" e escolha a área daquele produto.
6. Toque em "Salvar".
7. A partir daí, um pedido com prato e bebida sai em dois papéis: o prato na impressora da cozinha e a bebida na do bar. Com mais de uma área, cada papel vem com o nome da área impresso.

**Se der errado:** "O cardápio ainda não chegou. Abra o sistema KORA neste computador com internet e ele aparece aqui." → abra o sistema no computador do caixa com internet e com a chave "Receber pedidos do celular do garçom neste computador" ligada. Se um papel não sair, o aviso diz qual área falhou: "Não saiu em: Bar."
**Atenção:** o papel da produção leva só os itens que vão para a cozinha preparar. O produto marcado para não ir à produção não sai no papel. Hoje essa marca ("Vai para a cozinha preparar") só aparece quando se cria um produto novo dentro de um combo. No cadastro normal de produto não há essa chave, então todo produto sai no papel.
**Atenção:** a tela da Cozinha mostra todos os itens da comanda, inclusive bebida, mesmo os que não saem no papel.

## Ajustar o papel e o que aparece nele

**Para quem:** dono ou quem cuida do computador do caixa.
**Onde:** janela do Kora Printer → "Escolher impressoras e áreas" → quadros "Papel" e "O que aparece no papel".

1. Em "Largura do papel", escolha "58 mm" ou "80 mm", conforme a bobina da sua impressora.
2. Em "Vias de cada papel", escolha de 1 a 5 cópias.
3. Marque "Cortar o papel no fim" se a impressora tem guilhotina.
4. Em "O que aparece no papel", marque ou desmarque cada parte: "Logo", "Nome do estabelecimento", "Endereço", "CNPJ", "Data e hora", "Número da comanda", "Lista dos itens", "Subtotal", "Taxa de serviço", "Desconto / acréscimo", "TOTAL", "Troco", "Forma de pagamento", "Aviso de documento não fiscal", "Mensagem final", "Texto livre", "Linha divisória", "Espaço em branco".
5. Use ↑ e ↓ para mudar a ordem. A lista está na mesma ordem do papel.
6. Nas partes com texto (endereço, CNPJ, mensagem final, texto livre), escreva o texto no campo que aparece.
7. Toque em "Salvar".

**Atenção:** essa configuração vale para o Kora Printer deste computador. Antes ela ficava no sistema; as telas antigas de layout no navegador não existem mais.

## Imprimir uma folha de teste

**Para quem:** qualquer pessoa no computador do caixa.
**Onde:** janela do Kora Printer → "Imprimir uma folha de teste", ou menu do ícone perto do relógio → "Imprimir teste".

1. Abra a janela do Kora Printer.
2. No quadro "Impressão", abra "Imprimir uma folha de teste".
3. Em "Impressora para o teste", escolha a impressora.
4. Toque em "Imprimir teste".
5. Deve sair um papel com "KORA PRINTER", "TESTE DE IMPRESSAO", o nome da impressora e a data.
6. A janela mostra "Teste enviado para" o nome da impressora "Confira se o papel saiu."

**Se der errado:** "Nenhuma impressora encontrada no Windows" → a impressora não está instalada no Windows; instale com o programa do fabricante. "O Kora Printer ainda está ligando. Tente de novo em alguns segundos." → espere e tente de novo. Se o teste foi enviado e o papel não saiu, veja o tutorial "Resolver quando a comanda não imprime".

## Reimprimir um papel pelo Kora Printer

**Para quem:** qualquer pessoa no computador do caixa.
**Onde:** janela do Kora Printer → quadro "Últimas impressões".

1. Abra a janela do Kora Printer.
2. Em "Últimas impressões" aparecem os últimos papéis, com a hora, a comanda e a situação: "✓ impresso", "imprimindo", "na fila" ou "não saiu".
3. Toque em "Reimprimir" ao lado do papel que você quer de novo.
4. O botão muda para "Enviado". Se falhar, muda para "Tentar de novo".

**Se der errado:** "Essa impressão não está mais na lista." → reimprima pela tela da Cozinha (ícone de impressora) ou por "Reimprimir comanda" na "Frente de Caixa".

## Ver se o Kora Printer está funcionando

**Para quem:** caixa, gerente, dono.
**Onde:** ícone do Kora Printer perto do relógio do Windows e o selo no topo da janela.

1. Olhe o ícone perto do relógio. Ponto vermelho é problema, ponto amarelo é atenção.
2. Passe o mouse em cima: aparece "Kora Printer," e a situação.
3. Clique no ícone para abrir a janela. O selo do topo diz a situação:
4. "Tudo certo, imprimindo": está funcionando, com o nome do estabelecimento e há quanto tempo está ligado.
5. "Falta ligar ao estabelecimento": veja o tutorial "Ligar o Kora Printer ao estabelecimento".
6. "A impressora não responde": aparece "O que fazer" com os passos e o botão "Tentar de novo".
7. "Pedido do celular esperando o caixa": abra o sistema neste computador e entre com seu login. Os pedidos saem sozinhos.
8. "O serviço de impressão parou": ele religa sozinho. Se não voltar em um minuto, use "Sair do Kora Printer" no menu do ícone e abra de novo pelo atalho.
9. Fechar a janela no X não desliga o programa. Ele avisa "Kora Printer continua ligado" e segue imprimindo.
10. No rodapé, "Abrir junto com o Windows" deve ficar marcado no computador do caixa.

**Atenção:** quando aparece problema, o Windows também mostra um aviso no canto da tela.

## Preparar os celulares para pedido sem internet (QR)

**Para quem:** dono ("Administrador") prepara; garçom usa.
**Onde:** "Configurações" → "Impressão" → aba "Pedidos sem Internet".

1. Com o Kora Printer ligado e a chave "Receber pedidos do celular do garçom neste computador" ligada, aparece um QR grande na tela.
2. Conecte o celular do garçom no Wi-Fi do estabelecimento (o mesmo do caixa).
3. Escaneie o QR com a câmera do celular.
4. Salve a página que abrir na tela inicial do celular. É por ela que o pedido sai quando a internet cair.
5. Se o QR não ler, use o endereço que aparece embaixo de "Ou digite o endereço no celular:".

**Se der errado:** "O programa está rodando, mas a chave acima está desligada, nada do celular chega ao caixa." → ligue a chave. "Ponte não encontrada neste computador." → instale ou abra o Kora Printer.
**Atenção:** o QR só aparece com a chave ligada e o Kora Printer rodando neste computador.

## Ligar o celular do garçom no app Kora Garçom

**Para quem:** dono ou gerente, com o celular do garçom na mão.
**Onde:** janela do Kora Printer → quadro "Celulares dos garçons" → "Ligar celular do garçom".

1. Ligue o celular no mesmo Wi-Fi do computador do caixa.
2. Abra o app Kora Garçom no celular. Ele mostra o Kora Printer achado na rede pelo nome do estabelecimento. Toque no seu.
3. No computador, na janela do Kora Printer, toque em "Ligar celular do garçom".
4. Aparece um código de 6 números. Ele vale por 5 minutos e serve para um celular.
5. Digite o código no celular.
6. O celular aparece na lista do Kora Printer, com "desde" e a data.
7. Para o próximo celular, toque em "Gerar outro código".

**Se der errado:** "O código venceu. Toque em Gerar outro código." Se o celular não acha o Kora Printer, veja "Liberar o celular no Wi-Fi" no tutorial "Resolver quando a comanda não imprime".
**Atenção:** o app Kora Garçom é só para Android e não está na loja do Google. O arquivo de instalação vem do suporte da Kora.

## Desligar o celular de um garçom que saiu

**Para quem:** dono ou gerente.
**Onde:** janela do Kora Printer → "Celulares dos garçons".

1. Na lista de celulares, ache o nome do celular.
2. Toque em "Desligar" ao lado dele e confirme. Os outros continuam funcionando.
3. Celular perdido sem saber qual é: abra "Celular perdido ou garçom que saiu" e toque em "Desligar todos os celulares". Confirme.
4. Depois, ligue de novo só os celulares da equipe, com "Ligar celular do garçom".

**Atenção:** "Desligar todos os celulares" também troca o QR da aba "Pedidos sem Internet". Quem usava o QR precisa escanear o novo.

## Lançar pedido sem internet pelo Wi-Fi do caixa

**Para quem:** garçom.
**Onde:** celular, no Palm ou na página salva pelo QR.

1. Quando a internet cai, o Palm mostra o botão "Sem internet, lançar pelo Wi-Fi do caixa". Toque nele (ou abra a página salva pelo QR).
2. Abre a página "Pedido local · sem internet". No topo deve aparecer "Conectado ao caixa".
3. Toque nos produtos. Produto com escolha (sabor, ponto, tamanho) pergunta a escolha antes de entrar.
4. Toque em "Ver pedido".
5. Preencha "Comanda" (número ou nome), "Mesa" (opcional), "Seu nome (garçom)" e, se quiser, "Observação do pedido".
6. Toque em "Enviar pedido".
7. Aparece "Pedido enviado ao caixa". Toque em "Fazer outro pedido" para o próximo.

**Se der errado:** "Caixa fora do alcance" → confira se o computador do caixa está ligado e no mesmo Wi-Fi e toque em "Tentar de novo". "Não deu para falar com o caixa. Confira o Wi-Fi e toque em Enviar de novo. O pedido não se perde nem duplica." "Cardápio sem as escolhas dos produtos" → abra o sistema no computador do caixa com internet e toque em "Tentar de novo".
**Atenção:** o pedido só sai na impressora quando o sistema está aberto no computador do caixa. Se não sair em um minuto, avise o caixa.

## Atualizar o Kora Printer

**Para quem:** quem cuida do computador do caixa.
**Onde:** janela do Kora Printer, topo e rodapé.

1. Quando há versão nova, aparece no topo "Versão nova disponível" com o botão "Atualizar agora".
2. Toque em "Atualizar agora". Ele baixa, mostra a porcentagem e instala.
3. O Kora Printer fecha e abre de novo sozinho.
4. Para conferir na hora, toque em "Procurar atualização" no rodapé. Aparece "Você já está na versão mais nova." ou a versão nova.

**Se der errado:** "Sem internet agora. Tente de novo daqui a pouco." Se a versão nova não abrir, ele volta sozinho para a anterior e avisa.

## Resolver quando a comanda não imprime

**Para quem:** caixa, gerente, dono.
**Onde:** computador do caixa.

1. Olhe o aviso na tela do sistema. Pode ser: "Pedido da Comanda 12 lançado, mas não saiu na produção", "1 impressão não saiu na impressora" ou "Não estou conseguindo falar com a impressora deste computador".
2. Confira se a impressora está ligada, com papel e com o cabo no lugar.
3. Abra o Kora Printer pelo ícone perto do relógio. Se o ícone não estiver lá, abra pelo atalho da Área de Trabalho.
4. Se o selo diz "A impressora não responde", resolva a impressora e toque em "Tentar de novo". O que estava na fila sai na ordem.
5. Se diz "Falta ligar ao estabelecimento", ligue a chave em "Configurações" → "Impressão" → "Pedidos sem Internet" e toque em "Liberar" no Kora Printer.
6. Faça o teste em "Imprimir uma folha de teste". Se o teste não sai, o problema é a impressora ou o Windows.
7. Confira em "Mudar impressoras e áreas" se cada área tem a impressora certa.
8. Pedido do celular não saiu: o sistema precisa estar aberto e logado no computador do caixa. É o sistema aberto que manda imprimir o que vem do Palm.
9. Depois de resolver, reimprima pela tela da Cozinha (ícone de impressora), por "Reimprimir comanda" na "Frente de Caixa" ou por "Reimprimir" em "Últimas impressões".
10. Celular do garçom não acha o Kora Printer: na janela, abra "O celular do garçom não acha o Kora Printer", toque em "Liberar o celular no Wi-Fi" e clique em "Sim" quando o Windows perguntar.
11. Ainda sem sair: use "Sair do Kora Printer" no menu do ícone, abra de novo pelo atalho e tente imprimir.

**Se der errado:** "O Windows não deixou liberar. Tente de novo e clique em Sim quando ele perguntar." → o Windows pede administrador nesse passo. Se nada resolver, peça ajuda ao suporte com o arquivo ponte.log: aperte Windows + R, cole %LOCALAPPDATA%\KORA\Ponte\dados e dê Enter.
**Atenção:** o Kora Printer tenta de novo sozinho por até 30 minutos. Depois disso o papel fica como "não saiu" e alguém precisa reimprimir.
**Atenção:** sem o Kora Printer, a comanda abre a janela de impressão do navegador e alguém precisa confirmar. Se o navegador bloquear pop-up, não sai nada.
**Atenção:** se dois computadores estiverem com o sistema aberto, os dois podem imprimir o mesmo pedido. Hoje não há tela para escolher qual computador imprime.

## Perguntas comuns

- **Por que não acho a Cozinha no menu do computador?** Ela foi tirada do menu. Entre pelo endereço /app/cozinha e salve nos favoritos. No celular está em "Mais" → "Cozinha".
- **O garçom fica sabendo quando eu marco pronto?** Não. Marcar pronto só muda a tela da Cozinha. Avise o salão.
- **Quando o pedido some da coluna Pronto?** Quando a comanda é fechada no caixa.
- **Marquei pronto sem querer. Como volto?** Não tem como voltar a etapa. O pedido fica em "Pronto".
- **O pedido sai sozinho na impressora quando o garçom lança?** Sim, a via de produção sai sozinha no lançamento, desde que o sistema esteja aberto no computador do caixa e a impressora configurada.
- **Preciso de internet para imprimir?** Não. Com o Kora Printer, a impressão é dentro do computador. Com a internet fora, o garçom lança pelo Wi-Fi do caixa.
- **Posso ter uma impressora na cozinha e outra no bar?** Pode. Crie uma área para cada uma no Kora Printer e diga para onde vai cada categoria.
- **A bebida precisa sair no papel da cozinha?** Mande a categoria de bebidas para a área do bar. Para tirar um produto da produção, hoje só dá ao criar produto novo dentro do combo ("Vai para a cozinha preparar").
- **O Kora Printer funciona no Mac ou no celular?** Não. Só no Windows.
- **Fechei a janela do Kora Printer. Parou de imprimir?** Não. Ele continua ligado perto do relógio. Só para com "Sair do Kora Printer".
- **Apareceu "O Windows protegeu o seu computador" na instalação. É vírus?** Não. Clique em "Mais informações" e em "Executar assim mesmo".
- **Qual largura de papel escolho?** A da bobina da impressora: 58 mm ou 80 mm. Na dúvida, meça a bobina.
- **Quem pode mexer na impressão?** No sistema, só o cargo "Administrador" vê a aba "Impressão". A janela do Kora Printer qualquer pessoa no computador do caixa consegue abrir.
- **O pedido do delivery aparece na Cozinha?** Aparece quando vira comanda no sistema. O delivery também tem botão próprio de reimprimir na tela "Delivery".
- **Um garçom saiu da equipe. O celular dele ainda manda pedido?** Manda até você desligar. Use "Desligar" ao lado do celular dele na janela do Kora Printer.
- **Acabou a picanha. Como tiro do caixa sem chamar o gerente?** Na Cozinha, toque no item de picanha de qualquer pedido e escolha "Acabou, só hoje" ou "Acabou, até eu avisar". Sai na hora do caixa, do celular e do cardápio online.
- **Avisei que acabou por engano. Como desfaço?** Na faixa "Acabou hoje", toque em "Voltou" na linha do prato.
