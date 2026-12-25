# Regras de Negócio — PDV (Ponto de Venda)

## Objetivo
Registrar vendas de forma rápida e confiável no balcão, na mesa ou no delivery. O PDV é a **transação-fonte** da GastroMundi: toda venda finalizada se propaga automaticamente para Pedidos, Caixa, Estoque, Financeiro, Relatórios e Jarvas (decisão 009).

## Contexto
É o módulo mais sensível à operação — não pode travar a fila (princípio "o balcão não pode parar"). Uma venda registrada uma vez alimenta todos os demais módulos via Event Bus (decisão 004); ninguém redigita a mesma informação.

## Regras Gerais
- **Modos de venda:** balcão, mesa/comanda, retirada e delivery.
- Uma venda contém: itens (produto, quantidade, preço unitário), descontos/acréscimos, forma(s) de pagamento e, opcionalmente, um cliente vinculado.
- **Formas de pagamento:** dinheiro, cartão (débito/crédito), Pix e fiado (a receber). Permite **pagamento dividido** (múltiplas formas numa mesma venda).
- **Fiado não gera `pagamento.aprovado`** (não há recebimento imediato): a `venda.finalizada` com forma fiado faz o Financeiro criar uma **conta a receber** (ver `FINANCEIRO.md`).
- Para finalizar venda com movimentação de **dinheiro**, o **caixa deve estar aberto** (ver `CAIXA.md`).
- Desconto e acréscimo respeitam limites por papel (ver Permissões).
- Toda venda finalizada gera um **pedido** (ver `PEDIDOS.md`) e, quando há item produzido, alimenta a **Cozinha** (ver `COZINHA.md`).
- A baixa de estoque ocorre na **finalização** da venda (ver `ESTOQUE.md`).
- **O que se vende é igual em todas as telas de venda** (rodada 203, TD033): o produto ligado no
  cadastro e de categoria de cardápio. Insumo e item de produção não são vendidos, nem pelo toque, nem
  pela busca, nem pelo leitor de código de barras. A regra é uma só, `produtoVendavel`
  (`src/features/cardapio/regras/categoriasProduto.js`), usada pelo PDV do computador, pelo PDV rápido
  do celular e pela aba Pedido do garçom. Preparo da casa vendido inteiro (um bolo, um molho em pote)
  se cadastra como produto comum, numa categoria de cardápio. A página do Wi-Fi do caixa
  (`ponte/palm.html`) segue a mesma regra e a Ponte confere ao receber o pedido (rodada 204), valendo
  depois que o Kora Printer for atualizado.

### Pix com QR Code no valor certo
Com a chave Pix do estabelecimento cadastrada, escolher Pix no caixa do computador ou na venda rápida do
celular mostra um QR Code com o valor exato da conta (rodada 230).

- **O dinheiro vai direto para a conta do estabelecimento.** É o Pix estático com valor (BR Code), montado
  no próprio aparelho (`montarCodigoPix`, em `src/features/caixa/regras/codigoPix.js`): sem gateway, sem
  custo e sem internet, com a última chave lida guardada no aparelho.
- **Quem confirma é a pessoa.** O sistema não sabe se o Pix entrou. A tela manda conferir a entrada no
  aplicativo do banco, nunca no comprovante do cliente, e o botão de receber passa a dizer "Recebi o Pix de
  R$ 47,90", no mesmo lugar e com o mesmo toque.
- **Conta dividida:** cada parte em Pix tem o próprio QR Code, com o valor da parte e "Pagamento 2 de 3" em
  cima, um aberto por vez. Valor zerado não tem QR Code.
- **A chave é lida do banco a cada cobrança**, e não uma vez por turno: a troca feita pelo administrador vale
  na próxima conta de todos os aparelhos. A chave guardada no aparelho só entra quando a rede não responde, e
  a tela avisa ("usando a que está guardada neste aparelho"), porque a chave pode ter sido trocada depois. Se
  a rede volta com o QR Code na tela, ele fica no lugar enquanto o banco responde, e só muda se a chave mudou.
  Erro do servidor no caminho (502, 504) e banco fora do ar ou reiniciando (qualquer resposta 500 ou maior) valem
  como falha de rede; só a recusa do banco tira o código da tela.
- **"Não há chave" só vale para quem podia ler.** O banco responde vazio para o login que não lê a chave (um
  garçom, ou outra aba com o login de outro estabelecimento), e isso não apaga a chave guardada no aparelho. No
  cadastro, quem acabou de mudar de cargo lê "Seu acesso mudou. Saia e entre de novo para ver a chave Pix.", sem um
  "Tentar de novo" que nunca resolveria.
- **Rede lenta:** com o Pix escolhido e uma chave guardada no aparelho, a tela diz "Carregando o QR Code do
  Pix...", e o botão de receber continua valendo. Quem não tem chave não vê recado nenhum.
- **Sem chave cadastrada, ou se a leitura falhar, nada muda:** o Pix é cobrado como sempre foi. Sem chave, o
  administrador vê um convite discreto para cadastrar em Configurações, Meios de Pagamento.
- **Pix pela maquininha:** com o add-on de TEF ligado e o Pix marcado para passar na maquininha, quem mostra
  o QR Code é ela, e o caixa não mostra outro, para o cliente não pagar duas vezes.
- **Só o administrador cadastra, troca ou remove a chave, e quem garante é o banco** (`salvar_chave_pix` e
  `remover_chave_pix`, migration 20270301), porque quem troca a chave desvia o dinheiro. Por isso ela não
  fica na `config`, que o gerente grava. Cada mudança fica registrada com a chave de antes, a de depois, quem
  mudou e quando, e o administrador vê esse registro no próprio cadastro, da última mudança até a primeira.
- **Quem mudou é a conta, e não o texto da hora.** A lista mostra o nome e o usuário de hoje da conta que fez a
  mudança, e avisa quando na hora o cadastro dela dizia outro nome, ou quando a conta foi excluída.
- **O administrador rebaixado ou desligado não recupera o cargo sozinho.** Mesmo com o acesso antigo ainda
  aberto, ele não muda a própria conta, nem a de ninguém, nem as permissões por cargo (migration 20270304), e por isso
  não chega à chave nem libera para si o que o dono tirou.
- **O estabelecimento não fica sem administrador por engano.** Em Configurações, Usuários, o único administrador não
  consegue mudar o próprio cargo, e a tela diz para tornar outra pessoa administradora antes. Quando há outro, mudar o
  próprio cargo pede confirmação, porque só outro administrador devolve. Ninguém exclui a si mesmo.
- **A chave nova só vale pelo toque em "Salvar chave Pix"**, nunca pelo Enter do teclado: o dono lê o QR Code
  de teste antes. Se a resposta do salvar se perde, a tela relê a chave do banco antes de dizer qual vale.
- **A chave fica visível para quem paga.** O cadastro recomenda a chave aleatória ou o CNPJ, em vez do CPF ou
  celular do dono, e mostra um QR Code de teste (R$ 0,01 ou o valor que o dono quiser) para conferir o nome
  no aplicativo do banco antes de salvar.
- Fora desta regra: o delivery (decisão 031). A conta impressa em papel tem a regra dela, logo abaixo.

### QR Code do Pix na conta impressa
"Imprimir conta", a conta que vai para a mesa antes de pagar, pode sair com o QR Code do Pix no valor dela
(rodada 323, `specs/pix-na-conta-impressa.md`). O cliente paga da mesa, e o caixa confere a entrada no
aplicativo do banco, como já conferia.

- **Nasce desligado.** Quem liga é o gerente ou o administrador, em Configurações, Meios de Pagamento, no cartão
  da chave Pix, com "Ver como fica" ao lado. A escolha mora na configuração de impressão (`pixNaConta`, em
  `config_impressao`): não muda para onde o dinheiro vai, e por isso o gerente também pode.
- **O papel e o QR Code dizem o mesmo valor**, o total da tela na hora de imprimir, com taxa, desconto e
  acréscimo. O código é o mesmo da tela (`montarCodigoPix`), e sai logo abaixo do TOTAL.
- **A chave é lida do banco a cada conta impressa,** desde o toque em "Imprimir conta" e junto com o que a impressão já
  esperava. Sem confirmar até 2 segundos depois do toque, ou sem internet, a conta sai sem o QR Code: ela não pode deixar
  de sair por causa do Pix, e o navegador só abre a janela de impressão por poucos segundos depois do toque. A chave
  guardada no aparelho, que a tela aceita com aviso, aqui não serve: o papel fica na mesa sem ninguém para avisar, e a
  chave antiga manda o dinheiro para o lugar errado.
- **Quando a conta sai sem ele:** pagamento dividido (o de cada parte aparece na tela), outra forma já escolhida,
  cargo que não lê a chave (garçom), chave não confirmada, desenho que falhou e programa da impressora antigo. Nesses
  casos a tela diz o motivo embaixo do botão. Pix na maquininha, Pix fora das formas de pagamento, conta zerada e
  loja sem chave não dão recado: é escolha da casa, e ele se repetiria em toda conta.
- **O papel que está na mesa não muda.** Se a conta mudou depois de impressa (mais um item, desconto, divisão) ou a chave
  Pix foi trocada, o QR Code impresso continua com o valor e a chave de antes: recolha o papel antigo antes de levar o novo.
- **A chave Pix nunca sai escrita no papel**, porque pode ser o CPF do dono.
- **O QR Code não vence nem sabe se já foi pago.** O papel diz de qual conta ele é, o dia e a hora, e "Já pagou? Não
  pague de novo.". O comprovante de depois de pagar, a reimpressão feita no Kora Printer, a segunda via do mesmo
  papel, a conta do delivery e a via da cozinha não levam QR Code.
- **Impressora térmica:** precisa do Kora Printer atualizado (ver `PONTE.md`). Com o antigo, a conta sai certa, sem o
  QR Code, e a tela diz que falta atualizar.

### Pedir a conta pelo celular do garçom
Quando a mesa pede a conta, o garçom toca em "Pedir a conta" na comanda aberta do celular, e o caixa vê na
hora quem está esperando e há quanto tempo (rodada 252).

- **Um toque avisa o caixa.** A folha da comanda confirma no lugar ("Conta pedida às 21:14") e o botão vira
  "Cancelar pedido de conta". Não há pergunta nenhuma no caminho.
- **A folha diz como terminou o último pedido,** acima do botão: "Conta entregue às 21:16" ou "Pedido de conta cancelado
  às 21:16". Vale para quem está com a folha aberta e para quem a abre depois, e sai quando a mesa pede de novo.
- **Um pedido aberto por comanda.** Dois celulares na mesma comanda mostram o mesmo pedido, com quem pediu
  primeiro.
- **No caixa, a comanda vai para o começo da lista, em destaque**, com "Pediu a conta há 3 min" e quem avisou,
  quem espera há mais tempo primeiro. Vale na Lista, em Comandas abertas, na busca, no Mapa das mesas e na aba
  Comandas do celular. O cabeçalho da Frente de Caixa conta quantas pediram.
- **O aviso não atrapalha quem cobra.** Na lista e no meio de um lançamento aparece o aviso que some sozinho. Na tela
  de pagamento não aparece nada: o destaque está lá quando a pessoa volta. No celular, o aviso é só de quem tem a
  Frente de Caixa, e o PDV rápido não é interrompido: fica a marca na aba Comandas. Quem pede a conta, ou desfaz a
  entrega, não é avisado do próprio pedido.
- **O som é só para quem já tem som no sistema:** o do delivery, que se desliga na tela Delivery. Toca na Frente de Caixa
  para quem tem acesso a essa tela, e obedece ao mesmo botão. Para os outros (o cargo caixa, a loja sem o módulo
  Delivery), o aviso é só na tela: tocaria sem ter onde desligar.
- **Fechar a comanda encerra o pedido sozinho:** pagar, cancelar ou juntar tira a comanda da lista, e o destaque
  sai com ela. O pagamento não passa por nada do pedido de conta, então nada dele segura uma venda.
- **"Conta entregue" tira o destaque sem fechar a comanda.** É de quem tem a Frente de Caixa. Cancelar o pedido é de
  qualquer pessoa que tira pedidos.
- **Toque errado em "Conta entregue" tem volta.** No computador, o aviso "Conta entregue, Comanda 7." fica uns
  segundos com o botão Desfazer. Desfazer é um pedido novo: a comanda volta para a lista com o tempo contando de agora
  e o nome de quem desfez. O aviso só aparece para quem ainda está na lista ou no mapa, e nunca para um pedido que o
  garçom cancelou: aí a tela diz "Comanda 7: o pedido de conta já tinha sido cancelado.". E, por um instante depois que a
  lista de quem espera muda, o toque em "Conta entregue" não vale, para o segundo toque não tirar o destaque da mesa
  seguinte.
- **Item lançado depois do pedido não tira o destaque:** o cartão passa a dizer "+2 itens depois do pedido", para o
  caixa não entregar a conta antiga.
- **A comanda travada por outro aparelho também pode pedir a conta**, porque o aviso não mexe nela. E a folha da
  comanda que já pediu a conta não a segura mais, nem depois de "Conta entregue", para o caixa conseguir entrar e
  cobrar. A exceção é a janela de excluir item, que muda o total: enquanto ela está aberta, a comanda fica segura. Se
  o caixa entrou antes, a janela fecha e a folha diz por quê. Cancelar o pedido de conta devolve a trava à folha.
- **A comanda que sai da lista fecha a folha** que estava aberta no celular, com o aviso "Comanda 7 saiu da lista de
  comandas abertas.". O aviso não diz que ela foi cobrada, porque a tela não tem como saber. Se a lista inteira some de
  uma vez, com mais de uma comanda nela, a folha fica: pode ser o login vencido ou a mensalidade, e não uma cobrança.
- **Sem internet não há aviso.** O pedido nunca vai para a fila de vendas: a tela diz para ir ao caixa.
- Não têm conta para pedir: comanda sem item ativo e comanda do delivery.
- O pedido fica guardado com quem pediu, quem encerrou, a hora e como terminou (`pedidos_de_conta`, migration
  20270312). Só as funções do banco gravam.
- Fora desta regra: a página do Wi-Fi do caixa (Palm da Ponte) ainda não tem o botão.
- O cliente também pede a conta, pelo QR Code da mesa (abaixo). Entra na mesma lista, e o cartão diz "O cliente pediu pelo
  celular". Esse pedido avisa também o garçom, com ou sem a Frente de Caixa, porque não foi ninguém da equipe que pediu.

### QR Code na mesa
O cliente aponta a câmera para o QR Code da mesa e, sem baixar nada nem fazer cadastro, vê o cardápio do salão, chama o
garçom e pede a conta (rodada 301).

- **O cliente não vê os itens nem o total da conta**: quem tem o código pode ser o cliente anterior. Pedir por ali é uma
  chave à parte, desligada de fábrica (abaixo).
- **Nasce desligado.** Em Configurações, Mesas, o dono ou o gerente marca as categorias que o cliente vê, com a prévia ao
  lado, e só então liga. Nada vem marcado, porque é comum haver produto que é só da equipe. Categoria nova não aparece
  até ser marcada.
- **O cardápio é o do salão**, e não o do delivery: produto ativo e com preço, sem insumo e sem produção, com o combo no
  lugar em que a Frente de Caixa o mostra. A foto e a descrição são as do delivery, quando existem. O que acabou na
  cozinha aparece marcado "Acabou". Custo e estoque nunca saem.
- **Cada mesa tem um código próprio, longo e aleatório.** Ele não é o número da mesa. Trocar o código mata o QR Code
  impresso na hora, e excluir a mesa também. O endereço impresso é o do próprio estabelecimento. Por isso criar, mudar e
  excluir mesa exige ser gerente ou administrador **ativo agora no cadastro**, e não só no login: quem foi desligado ou
  rebaixado perde isso na hora (migration 20270421).
- **Chamar o garçom:** a mesa aparece em destaque na Lista, em Comandas abertas, no Mapa e na aba Comandas do celular,
  com há quanto tempo chamou, quem espera há mais tempo primeiro. O aviso e o som são os da conta pedida, e no celular vale
  para todo garçom. **"Já vou"** tira o destaque de todos os aparelhos, e a mesa vê que o chamado foi visto. Atende quem tira
  pedidos ou tem a Frente de Caixa.
- **Pedir a conta:** com uma comanda na mesa, é o pedido de conta de sempre. Com mais de uma, ou quando a mesa foi
  escrita na comanda de um jeito que serve para duas mesas, o sistema não adivinha: vira um chamado, "Pede a conta", para
  alguém conferir na mesa. Esse chamado sai sozinho quando as comandas de quem pediu são pagas. Comanda sem item não conta.
  "5", "05" e "Mesa 5" são a mesma mesa.
- **O pedido de conta de uma comanda não responde pelas outras da mesa.** Com ele, a página só diz que a conta foi pedida, ou
  entregue, quando todas as comandas da mesa já pediram. Faltando uma, o botão fica livre, e o chamado leva só as que ainda
  não pediram. A página nunca diz quantas comandas a mesa tem.
- **O chamado de conta é da mesa inteira.** Quem chega com outra comanda depois dele vê a conta pedida, porque alguém da equipe
  já vai à mesa conferir, e espera até cinco minutos para insistir (ou dois, depois do "Já vou"). A insistência inclui a
  comanda nova.
- **A comanda que pediu a conta e mudou de mesa** aparece para a equipe na mesa em que está agora. Se as comandas de quem
  pediu se dividiram entre mesas, fica a mesa em que a conta foi pedida.
- **Sem repetir à toa:** um chamado aberto por mesa; repetir mostra o que já está aberto; depois de atendido, dois minutos
  até poder chamar de novo; o que ninguém viu sai sozinho em duas horas; e há limite por lugar de onde vêm os chamados, que
  cresce com o número de mesas, porque o salão costuma sair pelo mesmo Wi-Fi.
- **Sem resposta em cinco minutos, a mesa pode insistir:** o botão vira "Chamar de novo", e a equipe recebe o aviso e o som
  outra vez, no mesmo chamado. **Quem insiste não perde o lugar na fila:** a equipe lê "Chamou de novo, espera há 14 min",
  contado do primeiro toque, e a ordem é por ele. É comum o garçom ir à mesa sem tocar em "Já vou", e o pedido seguinte não
  pode se perder. A
  conta que já está na lista do caixa não se repete: se demorar, a página manda chamar o garçom.
- **Com o caixa fechado** o cardápio abre, mas os botões ficam travados, porque ninguém veria o chamado. Onde o caixa nunca
  foi aberto, a tela que liga o QR Code avisa e leva a abrir.
- **Mudança por gravar não engana o dono:** enquanto as categorias marcadas não foram salvas, a prévia avisa que o cliente
  ainda vê o cardápio de antes, com o botão de salvar ali, e sair da tela pergunta.
- **O cliente não instala o sistema no celular.** O cardápio online e a página da mesa não guardam o aplicativo no aparelho
  dele. A página da mesa vem sempre da internet, na versão mais nova.
- **Depende do plano** (Mesas e comandas) e da mensalidade em dia, conferidos no banco. O QR Code que não vale, por qualquer
  motivo, mostra a mesma frase, sem dizer qual.
- Nada disso passa pela venda: pagar, cancelar e juntar comandas não esperam nem dependem do QR Code.
- No celular, a gestão liga e desliga. Escolher as categorias e imprimir são do computador.

### O cliente pede pela mesa
Na página do QR Code, o cliente escolhe os produtos e manda o pedido (rodada 320). **Nada vai sozinho para a cozinha nem para
a comanda: alguém da equipe confere e lança**, sempre, sem opção de ir direto.

- **Nasce desligado**, e é uma chave separada de ligar o QR Code: "Deixar o cliente pedir pelo celular", em Configurações,
  Mesas, QR Code na mesa, e no celular da gestão. Desligada, a página do cliente é a de antes.
- **O cliente** põe no pedido só o que está à vista e não acabou, com a quantidade e uma observação curta por item, e lê o
  total só do que está escolhendo. O produto que pede opção (sabor, ponto) avisa que o garçom pergunta. O que ele escolheu
  fica guardado no celular dele por seis horas, e recarregar não perde. Se um item acaba antes de ele mandar, o pedido não
  vai, e a linha do item aparece marcada na hora, com o Tirar ao lado.
- **Duas abas do mesmo celular mostram o mesmo pedido**, e vale o que foi mexido por último. O que uma mandou e chegou ao
  restaurante sai do pedido nas duas, mesmo que ele tenha mexido na outra antes da resposta: fica só o que ele pôs a mais, e
  a tela diz isso. O que ele mudou no que já foi (menos um, outra observação) não chega sozinho, e a tela também diz.
- **Depois de mandar ele acompanha só o que mandou daquele celular**: enviado, com a hora; anotado; "O garçom vai falar com
  você"; ou ninguém respondeu, depois de duas horas. Quem senta depois na mesma mesa não vê nada disso.
- **A equipe** vê a mesa na mesma faixa de quem chamou o garçom, com o mesmo aviso e o mesmo som. "Ver pedido" mostra os itens e
  as observações. **"Pôr na comanda"** leva à comanda da mesa com os itens no carrinho, por lançar. Com mais de uma comanda, ou
  quando não dá para ter certeza de qual é, a pessoa escolhe; sem nenhuma, diz o número e a nova abre com a mesa preenchida.
- **O item que pede opção só entra no carrinho depois da escolha**, e o Lançar pedido espera por ele. O que acabou ou saiu da
  venda depois do envio fica de fora, com o aviso para falar com a mesa.
- **O preço é o do Lançar pedido.** O que o cliente viu é o do momento em que ele mandou.
- **O pedido conta como anotado quando um item dele está numa comanda gravada**, e não quando alguém toca num botão. Quem põe no
  carrinho e desiste não perde o pedido: ele continua na faixa.
- **Um aparelho de cada vez.** Quem põe no carrinho segura o pedido por um minuto; depois disso outro pode pegar, lendo quem foi e
  a que horas. Se outro lançou, os itens saem do carrinho e a tela diz em qual comanda estão: na hora em que a comanda do
  outro chega a este aparelho, sem ninguém tocar em nada e também com escolha por fazer, ou ao lançar, quando o sistema
  confere de novo. Vale também sem internet, ou com ela falhando, se a comanda do outro já chegou. Se ela ainda não chegou, o
  lançamento segue, como qualquer outro.
- **Do carrinho sai só o que veio do pedido.** O que a pessoa somou ao item do cliente, tocando na grade ou no "+", fica, sem a
  observação dele, e o aviso diz que ficou. Enquanto está no carrinho, o que ela soma entra na mesma linha, como em qualquer
  item com observação.
- **Só lança o que a pessoa mandou lançar.** Se ela sai e abre outra comanda enquanto o sistema confere, ou volta e pega o mesmo
  pedido outra vez, a resposta atrasada não lança nada sozinha.
- **A comanda escolhida pelo número que ainda não tem mesa** abre a janela da mesa com a do pedido já escrita. No celular do
  garçom, a mesa vai junto no lançamento.
- **"Não vou lançar"** pergunta antes, tira o pedido de todos os aparelhos e avisa o cliente de que o garçom vai falar com ele. Se
  os itens estavam no carrinho deste celular, saem dele.
- **No celular do garçom** o pedido da mesa pede o carrinho vazio e nenhuma espera guardada, e não vai para a espera. Limpar
  carrinho desiste do pedido inteiro; tirar um item só tira aquele, e o que falta escolher continua à vista. Enquanto faltar
  escolher, o pedido de outra mesa espera, com o aviso. A comanda para onde o pedido ia fica em uso por este celular só
  enquanto ele está no carrinho: quando sai, por qualquer motivo, ela é solta. O número que a pessoa digitou fica.
- **Contra abuso:** só com o caixa aberto; até oito pedidos à espera por mesa; limite por lugar de onde vêm os pedidos, que cresce
  com o número de mesas; até 20 itens diferentes, 20 de cada um e 120 letras de observação. As recusas de limite dizem a
  mesma coisa, sem o motivo. Quem tem a foto do QR Code e insiste consegue deduzir quantos pedidos daquela mesa esperam, mas
  não vê os itens nem quem mandou. O que ele deixa acumulado na mesa não atrasa a equipe. Se incomodar, o dono troca o QR
  Code da mesa ou desliga a chave.
- Guardado em `pedidos_da_mesa` (migration 20270501), por três dias. Nada disso passa pela venda.

### Grupos de escolha (combo flexível e produto com seleção)
Um **grupo de escolha** é a peça única por trás de "combo flexível" (o cliente
monta o combo) e "produto com seleção" (o produto pede qual). O mesmo editor
cadastra os dois, e o mesmo seletor do PDV vende os dois.

Cada grupo tem três decisões:

- **Mínimo** — quantas o cliente PRECISA escolher. Zero torna o grupo opcional.
- **Máximo** — teto de UNIDADES, não de opções distintas ("até 2" aceita dois
  cheddar). **Zero é sem limite.**
- **Como cobrar** — o que o grupo faz com o preço das opções escolhidas:

  | Regra | O grupo cobra | Para quê |
  |---|---|---|
  | `soma` (padrão) | cada opção soma o próprio valor | extras: bacon +R$ 4, ovo +R$ 3 |
  | `maior` | só a opção mais cara entre as escolhidas | sabores de pizza: metade de R$ 40 com metade de R$ 60 é uma pizza de R$ 60 |
  | `media` | a média ponderada pelas frações escolhidas | mesma pizza pela outra convenção: R$ 50 |

Regras que valem em todas elas:

- A regra é **de cada grupo**, nunca do produto: "Pizza Grande" tem o grupo de
  SABORES (`maior`) e o de BORDA (`soma`) ao mesmo tempo. **Grupos diferentes
  sempre se somam entre si.**
- Em `maior`, a quantidade **não** multiplica: 2/4 de calabresa continua sendo
  parte de UMA pizza. Em `media` ela pondera.
- Em `soma`, o número de uma opção é um **acréscimo** (vazio = não cobra nada).
  Em `maior`/`media` é o **preço** da opção, e vazio significa "o preço que o
  produto já tem no cadastro" — é o que faz "categoria inteira de Pizzas +
  cobrar a mais cara" funcionar sem digitar preço nenhum.
- **O preço do item com escolhas sai em centavos exatos** (C44 e TD034,
  `precoComEscolhas` em `src/features/cardapio/regras/combos.js`): o preço base
  mais o que cada grupo cobra, contado em centavos inteiros e arredondado uma vez,
  no item, com meio centavo subindo. Só a `media` pode cair entre dois centavos:
  três sabores de R$ 40, R$ 60 e R$ 55 dão R$ 51,67 a pizza, e três pizzas dão
  R$ 155,01 no caixa, na nota e pelo Wi-Fi do caixa. A mesma conta vale no PDV do
  computador, no celular, no total do seletor de escolhas, na Ponte e na página do
  Wi-Fi do caixa.
- A regra usada fica **gravada na escolha** no momento da venda: mudar a
  configuração do grupo amanhã não altera o preço de uma comanda de hoje.
- O padrão de grupo novo é `soma` — o comportamento que o sistema sempre teve.

## Validações
- Caixa aberto para pagamentos em dinheiro; senão, bloquear e orientar abertura.
- Quantidade > 0 e preço unitário ≥ 0; total da venda = soma dos itens − descontos + acréscimos.
- Soma dos pagamentos = total da venda (incluindo troco em dinheiro).
- Todo desconto pede a senha de gerente ou admin, de qualquer valor (`ajusteExigeSenha` em `src/features/caixa/regras/vendas.js`), também para gerente e admin logados. Desde a rodada 210 (TD036, quarta parte) a senha é conferida no banco (`autorizar_desconto`), que registra a autorização ligada ao id da venda, com quem pediu e quem autorizou; o banco recusa a venda com desconto sem essa autorização, a taxa de serviço negativa e a venda cujo total não fecha com subtotal, taxa e ajuste (1 centavo de folga). A venda com desconto que chega pela fila sem autorização fica guardada no aparelho, com aviso, até um gerente autorizar, e a receita e a nota fiscal dela esperam junto; a venda que já estava no banco e volta pela fila sai dela sem recusa. Acréscimo não pede senha. Não há limite de desconto por papel hoje.
- Estoque: por padrão, alertar item sem saldo; **vender mesmo assim** é configurável por estabelecimento (não bloqueia a operação por padrão).

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Registrar venda | ✓ | ✓ | ✓ | ✓ | — |
| Dar desconto | ✓ (com senha) | ✓ (com senha) | (senha de gerente ou admin) | (senha de gerente ou admin) | — |
| Cancelar venda | ✓ | ✓ | (autorização) | — | — |
| Pedir a conta e cancelar o pedido | ✓ | ✓ | ✓ | ✓ (com o Palm) | — |
| Marcar "Conta entregue" (com a Frente de Caixa) | ✓ | ✓ | ✓ | — | — |
| Atender a mesa que chamou pelo QR Code | ✓ | ✓ | ✓ | ✓ (com o Palm) | — |
| Conferir, pôr na comanda ou recusar o pedido que veio da mesa | ✓ | ✓ | ✓ | ✓ (com o Palm) | — |
| Configurar, imprimir e trocar o QR Code das mesas, e deixar o cliente pedir | ✓ | ✓ | — | — | — |
| Criar, mudar e excluir mesa | ✓ | ✓ | — | — | — |
| Cadastrar, trocar ou remover a chave Pix | ✓ | — | — | — | — |
| Cobrar com o QR Code do Pix | ✓ | ✓ | ✓ | — | — |
| Ligar o QR Code do Pix na conta impressa | ✓ | ✓ | — | — | — |
| Imprimir a conta com o QR Code do Pix | ✓ | ✓ | ✓ | — (sai sem ele) | — |
| Mudar preço, produto, combo, subproduto, opções e o cardápio do delivery | ✓ | ✓ | — | — | — |
| Dados fiscais do produto (NCM, impostos) | ✓ | ✓ | — | — | — |
| Configuração fiscal do estabelecimento e inutilizar número de nota | ✓ | — | — | — | — |
| Emitir e reenviar nota fiscal | ✓ | ✓ | ✓ | — | — |

**Preço, cardápio e dados fiscais só mudam por quem está ativo no cadastro com o cargo da tabela**, e o banco confere
isso na hora de gravar (migration 20270331, TD072). Quem foi desligado ou rebaixado com o sistema aberto não muda mais
nenhum deles, mesmo que o acesso antigo ainda valha por até uma hora. Liberar o Cadastro de Produtos para o caixa ou o
garçom em Configurações, Usuários, mostra a tela, mas o banco já não aceitava a mudança e continua não aceitando. Vender,
baixar o estoque e avisar que um produto acabou não dependem desta regra.

## Exceções
- **Modo offline/resiliência** (roadmap): venda registrada localmente e sincronizada depois — não pode parar o balcão.
- Venda sem estoque permitida quando o estabelecimento habilita "venda a descoberto".
- Estorno/cancelamento após pagamento gera lançamento de reversão no Financeiro e Caixa.

## Auditoria
- Registrar: operador, data/hora, itens, descontos/acréscimos (com autorizador, quando houver), formas de pagamento, cliente e cancelamentos/estornos.

## Eventos Disparados
- `venda.iniciada` — venda aberta (ex.: comanda de mesa)
- `venda.item.adicionado` / `venda.item.removido`
- `pagamento.aprovado` / `pagamento.recusado`
- **`venda.finalizada`** — evento-fonte consumido por Pedidos, Estoque, Financeiro, Relatórios e Jarvas (o **Caixa** reage a `pagamento.aprovado`, não a este evento)
- `venda.cancelada` / `venda.estornada`

## Configurações Futuras
- Emissão fiscal (NFC-e/SAT), modo offline com sincronização, divisão de conta avançada, gorjeta/serviço, integração com adquirentes e delivery.

## Casos de Uso
- Venda rápida de balcão com pagamento em dinheiro e troco.
- Comanda de mesa aberta, itens adicionados ao longo do tempo, fechada no fim.
- Pedido de delivery vinculado a um cliente e endereço.

## Critérios de Aceite
- [ ] Venda finalizada emite `venda.finalizada` e gera pedido correspondente
- [ ] Pagamento em dinheiro exige caixa aberto e registra movimento no Caixa
- [ ] Total, descontos, acréscimos e troco calculados corretamente
- [ ] Limites de desconto por papel respeitados
- [ ] Baixa de estoque ocorre na finalização (conforme `ESTOQUE.md`)
