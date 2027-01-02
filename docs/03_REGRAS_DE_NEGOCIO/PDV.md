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

### Formas de pagamento em Configurações (rodada 300)
- **A lista na tela é a do banco.** Configurações, Meios de Pagamento mostra as formas como estão gravadas, também
  quando a aba é aberta pelo endereço ou depois de recarregar a página, antes da configuração chegar. Antes, a aba
  guardava a lista padrão de quando abriu, e a forma personalizada ativa aparecia como "Desativado".
- **Nada se grava antes da leitura.** Enquanto a configuração deste estabelecimento não veio do banco, as formas, o
  Adicionar, a maquininha e o "Salvar Configurações" ficam travados, com "Lendo as formas de pagamento salvas…". Se a
  leitura falhou (ou a tela só tem a cópia guardada no aparelho, de quando abriu sem internet), a tela diz "Não deu para
  ler as formas de pagamento salvas. Para não apagar nenhuma, a lista fica travada. Recarregue a página para tentar de
  novo." Antes, o Salvar nesse estado tirava a forma personalizada das formas aceitas no caixa.
- **A gravação recusada não diz que salvou.** Diz "Não deu para salvar as formas de pagamento. Nada foi alterado, tente
  de novo.", e o que a pessoa marcou continua marcado para a próxima tentativa.
- **Quem perdeu o cargo fica sabendo** (ajuste 2 da integração da rodada 300). O administrador rebaixado a caixa ou a
  garçom, ou desligado, com a aba aberta, tem o Salvar recusado pelo banco (as regras `config_*_so_gestao_ativa`, da
  20270313). A tela não manda mais tentar de novo: diz "Não deu para salvar as formas de pagamento. Nada foi gravado.
  Seu acesso pode ter mudado: saia do sistema e entre de novo." e relê o cadastro, como o Cadastro de Produtos. A
  recusa pela mensalidade diz a frase da mensalidade, sem reler. O administrador rebaixado a gerente ainda grava,
  porque o banco deixa a gestão ativa mudar a configuração (falta a trava, numa rodada com migration); a tela se ajusta
  quando o acesso é renovado.
- **O celular segue a mesma regra** (ajuste da revisão da rodada 300). Mais, Configurações, Meios de pagamento mostra a
  lista do banco, trava as formas, o Adicionar, a maquininha e o "Salvar configurações" até a leitura, com as mesmas
  frases, e não grava a lista padrão por cima da salva. A recusa a quem perdeu o cargo também relê o cadastro e diz a
  frase de acesso, no Salvar, na maquininha, no Adicionar e no Remover (ajuste 2 da integração).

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
- **O administrador nunca perde Configurações** (rodada 297). É por lá que ele cuida da equipe: nem o ajuste por pessoa
  nem a matriz "Permissões por cargo" tiram, e no quadro "Acesso deste funcionário" o botão fica ligado e travado, com o
  motivo. O cadastro de administrador que tinha Configurações desligada volta a seguir o cargo ao ser salvo.
- **O login não muda depois de criado** (rodada 297). O login é o que forma o e-mail da conta de acesso; trocar só o
  cadastro deixava a lista mostrando um login que não entrava. Na edição o campo é só de leitura, com o motivo, e a
  gravação da edição não leva o login. Para outro login, cria-se outro usuário. O formato (letras minúsculas, números,
  ponto, hífen e sublinhado) é conferido só no cadastro novo, o mesmo do Console. Quem pede a troca do login pela
  edição recebe o motivo, e nada é gravado.
- **O login `delivery` é reservado** (rodada 335, TD092). A comanda que o pedido do cardápio online gera leva o autor
  `delivery`, e a comanda do salão leva o login de quem a abriu. No cadastro novo, a tela recusa esse login antes de
  gravar, sem diferença de maiúscula e de espaço: "O usuário delivery é reservado para os pedidos do delivery. Escolha
  outro nome de usuário." A função `manage-user` e o banco (migration 20270513) recusam do mesmo jeito, também a troca
  do login pela API, e o Console não cria o primeiro administrador com ele. Quem já tinha esse login continua entrando
  e sendo editado normalmente; a comanda do salão que ele abre não aparece no QR Code da mesa, não recebe o pedido
  feito pelo QR Code nem aceita o pedido da conta (as três regras reconhecem o delivery pelo autor). Detalhe em
  `DELIVERY.md`, "Só o servidor cria o espelho".
- **Só o servidor cria o espelho do pedido do cardápio online e muda a lista de itens dele** (rodada 335, TD092,
  migration 20270513; a situação, a observação, o preparo e a trava de edição continuam mudando pelo app). O espelho
  do pedido em `pending` (id começando por `dlv_`) não aparece no salão, na Frente de Caixa, na transferência nem no
  celular, e o banco recusa, para todo login do estabelecimento: criar uma comanda com esse id, pôr garçom nele,
  trocar o autor ou o id, e mudar a lista de itens dele de qualquer jeito (acrescentar, tirar, trocar uma linha, mexer
  no uid). Regravar a lista igual passa. Por engano, o pedido do Palm e o lançamento com o nome exato de um espelho
  ainda o acham pelo nome: o PDV e o celular mostram o erro, e a ponte segura o pedido do Palm e tenta de novo. A
  cozinha continua avançando o espelho, e cancelar item com a senha da gerência continua pela função do banco.
  Detalhe em `DELIVERY.md`, "Só o servidor cria o espelho".
- **A matriz "Permissões por cargo" só se edita depois de lida** (rodada 297). Marcar uma célula grava o cargo
  inteiro; se a leitura da matriz falhou, a tela teria só o padrão de fábrica, e a gravação apagaria o que o
  estabelecimento configurou nas outras células daquele cargo. Por isso Usuários diz que não conseguiu ler e trava
  as células até a leitura dar certo. O quadro "Acesso deste funcionário" trava do mesmo jeito: a exceção da pessoa é
  guardada como a diferença para o cargo, e contra o padrão de fábrica a exceção que coincide com ele sumiria ao
  salvar. O resto do cadastro continua podendo ser salvo, com a exceção guardada como estava. A matriz que falha
  também não vira o padrão de fábrica para quem está logado: fica a última lida deste estabelecimento. A de um
  estabelecimento nunca monta a tela de outro, nem quando se entra com outra conta sem sair antes.
- **Uma gravação recusada não tira ninguém do sistema por engano** (rodada 297). Quando o banco recusa uma gravação
  de Usuários, a sessão relê o próprio cadastro, e o cadastro desligado leva ao login. Se outra aba do mesmo navegador
  entrou com outra conta, a releitura não acontece: ela sairia com o login da outra pessoa e derrubaria a conta dela
  em todos os aparelhos. A aba mostra só o erro.
- **Quem perde o cargo com a tela aberta fica sabendo** (rodada 300, `specs/acesso-mudado-com-frase-clara.md`). A
  releitura do próprio cadastro vale também para o Cadastro de Produtos: o produto, o liga e desliga "À venda", a
  exclusão, as categorias, as opções de escolha, o produto novo cadastrado dentro de um grupo de escolha, os
  subprodutos e os combos; e, desde o ajuste 2 da integração, para Meios de Pagamento, no computador e no celular. A falha de internet não pede a releitura, e a recusa pela mensalidade também não (o cadastro
  não mudou). O tipo da categoria (o grupo do Radar) e a lista dos tipos também são recusados pelo banco a quem perdeu
  o cargo, desde a rodada 332 (`specs/grupos-e-historico-com-o-cadastro.md`, migration 20270511): no Cadastro de
  Produtos, dar ou trocar o tipo mostra a frase da rodada 300 e relê o cadastro; em Configurações, aba Radar de
  Oportunidades (computador e celular), o tipo volta ao que era, a aba diz "Não deu para salvar o tipo de "X". Nada foi
  gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo." e a releitura avisa o cargo novo. Escolher
  "Sem tipo" na aba (ou "Outro" no Cadastro de Produtos), que tira o tipo, recusado pelo banco não apaga nada: a tela pede a linha apagada de volta, e zero linhas onde havia
  o tipo é recusa, com o tipo de volta na hora e a mesma frase (integração de 27/12, seção 10 do spec). Quando a releitura
  muda o cargo ou as telas de quem está logado, a tela tira a pessoa de onde ela não pode mais estar, e a tela seguinte
  diz por quê, com o nome do cargo novo: "Seu cargo mudou para Gerente. Algumas telas saíram do seu menu." Quando só as
  telas mudaram, sem mudar o cargo, a frase é "O administrador mudou o seu acesso.", seguida do que mudou no menu. O
  cadastro desligado leva ao login com "Seu acesso a este estabelecimento foi desligado. Para voltar a entrar, fale com
  o administrador." O aviso fica até a pessoa tocar em "Entendi" e some quando a sessão termina: no Sair, na saída feita
  em outra aba e no próximo login. O F5 não apaga o aviso de cargo mudado (reteste 3 pela tela): ele fica guardado
  nesta aba do navegador, só com o cargo novo e de quem é (nada de frase, senha, token, e-mail ou permissão), e volta
  depois do F5 para a mesma pessoa, no mesmo estabelecimento, com o mesmo cargo. Depois do F5, com ou sem internet, ele
  volta só com a frase do cargo, "Seu cargo mudou para Caixa." (segundo ajuste da revisão do reteste 3): o cargo diz se
  essa frase ainda é verdade, mas o que saiu ou entrou no menu só a tela de antes do F5 confirmava, e o administrador
  pode ter mudado as telas da pessoa antes do F5. Antes do F5, a frase continua inteira, e a renovação do login sem
  mudança não a encurta. Só o aviso que muda o cargo é guardado
  (ajuste da revisão do reteste 3): o de telas mudadas sem mudar o cargo ("O administrador mudou o seu acesso.") fica só
  na tela, e o F5 o apaga, com o menu relido, porque o administrador pode ter desfeito a mudança antes do F5 e só o
  cargo não diz se a frase ainda é verdade. Quando ele toma o lugar do aviso de cargo na tela, o de cargo sai da aba
  também. Se o cargo mudou de novo antes do F5, o aviso guardado não volta, e vale o cargo relido. Outra pessoa que entra
  na mesma aba nunca vê o aviso de quem estava. Aberta sem internet (o aparelho desconectado ou o link do provedor caído,
  que volta sem o navegador avisar), a aba não relê o cadastro e segue com o cargo que tinha: o aviso guardado volta já
  na abertura, também só com a frase do cargo, se for dessa pessoa, desse estabelecimento e desse cargo. Quando a
  releitura vier (a internet que volta, a renovação do login ou uma gravação recusada), ela confere o cargo e, se ele mudou de novo, troca o aviso pelo do
  cargo novo. O aviso do cadastro desligado, que aparece na tela de login, não é
  guardado: a sessão já terminou, e a tela de login é de quem vier depois. Fica no alto da tela; quando outro aviso está ali, vai para o lugar livre mais perto:
  desce para baixo dos avisos do alto (o pedido novo do delivery, a internet que voltou, a carga que falhou) ou vai para
  o lado das vendas guardadas e do selo delas, e foge também do aviso do PDV que estiver à vista. Fica inteiro na tela.
  Nas telas pequenas, sem lugar livre, cobre só o texto de outro aviso; em três casos de tela muito pequena com quase
  todos os avisos juntos (`specs/acesso-mudado-com-frase-clara.md`, Resíduos), pode cobrir um botão de outro aviso. Só
  quando não há lugar fora do aviso da impressora ou do indicador de rede, que ficam por cima dele, fica o mínimo
  possível embaixo deles, e ali pode ficar escondido: em 320x568, com o pedido, a versão nova e a impressora, a frase
  fica embaixo do aviso da impressora e só o "Entendi" fica à vista (medido no navegador; a regra não garante o
  "Entendi" livre nesse caso). Quando os outros avisos saem, ele volta ao lugar de sempre. A renovação do login,
  de hora em hora, que também relê o cadastro, mostra o mesmo aviso quando algo mudou, e nada quando não mudou.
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
- **O que a pessoa soma vai em outra linha, sem a observação do cliente.** Vale no celular do garçom e na Frente de Caixa, pela
  grade ou pelo "+" (decisão do dono de 2026-12-30, rodada 340). A linha do cliente nunca passa do que ele pediu, tem a marca
  "Pedido da mesa", e as duas continuam separadas na comanda, na cozinha, na transferência e na tela de finalizar. Na conta
  impressa e no comprovante, a observação e o dono não separam: o mesmo produto, com a mesma escolha, sai numa linha só.
- **A observação do item é escrita do mesmo jeito nas duas telas** (decisão do dono de 2026-12-30, rodada 343): "Obs." na linha
  do carrinho, na Frente de Caixa e no celular do garçom, com até 120 letras, mais de uma por item. O que está escrito vale
  mesmo sem confirmar: no Lançar pedido, no Finalizar comanda, no Lançar e sair, na espera, ao fechar o carrinho do celular,
  no caixa que fecha e abre em outro aparelho, no tablet que vira e, só no celular, na página que recarrega. Na Frente de
  Caixa o carrinho não fica guardado: recarregada a página, o pedido por lançar some inteiro, com a observação.
- **Enquanto a tela diz "Salvando...", o carrinho da Frente de Caixa não muda.** A observação, a quantidade e a lixeira
  esperam, e o produto tocado avisa para esperar: o que mudasse ali não iria para a comanda.
- **Onde duas listas se juntam sozinhas, a observação ou o preço diferente é outra linha**: a transferência entre comandas, a
  espera da mesma comanda e o carrinho que volta do aparelho. A lista "Pedidos em espera" diz a observação inteira ao lado de
  cada item.
- **O toque no cardápio nunca leva a observação que já está escrita** (decisão do dono de 2026-12-30, rodada 349): soma na
  linha da pessoa sem observação, ou cria uma, logo abaixo da última do mesmo item, também com o texto ainda no campo. Para
  mais um igual, com a observação, é o mais da linha. Vale no celular do garçom e na Frente de Caixa, com o sabor e o combo.
- **No celular, o item que trava porque a escolha acabou é montado de novo no mesmo lugar** (decisão do dono de 2026-12-30,
  rodada 350): "Montar de novo", na linha do carrinho, no lançamento e em cada item do pedido em espera, abre as escolhas
  daquele produto, e o novo fica com a quantidade e as observações do antigo, também a que ainda estava no campo, pelo preço
  de agora. Não se junta a outra linha igual, e o item que pode já estar numa comanda continua com o aviso. Quando não dá
  (nenhuma opção à venda, opções por carregar, escolha que o celular ainda não conhece, esperas sendo enviadas), o botão fica
  parado e a tela diz por quê. O item do pedido da mesa continua sendo refeito só por Ver pedido, e o combo, que o celular
  não monta, só sai.
- **Na linha do pedido da mesa, tirar uma observação pergunta antes**, na própria etiqueta, nas duas telas (decisão do dono
  de 2026-12-30, rodada 349): só o "Tirar" tira. O "Deixar", o toque em outro lugar, fechar o carrinho e o caixa que fecha
  mantêm. Na linha da pessoa a observação sai com um toque. O menos e a lixeira continuam tirando o item inteiro, com o aviso
  deles.
- **No pedido da mesa**, quando o item do cliente sai e fica um parecido da pessoa sem a observação dele, a frase diz o que
  escrever em Obs., no celular e na Frente de Caixa, e sai quando a observação é escrita em tantas unidades quantas o cliente
  pediu. A que a pessoa já tinha posto com a mesma observação, para outra pessoa da mesa, não conta. Na dúvida, a tela avisa.
- **Do carrinho sai só o que veio do pedido.** O que a pessoa pôs a mais fica, e o aviso diz isso.
- **A tela avisa quando o carrinho engana.** Tirado o item do cliente com um parecido da pessoa ficando, em qualquer ordem: se o
  pedido saiu inteiro, que ele continua na lista; se ainda vai outro item dele, que o da pessoa está sem a observação, e como
  levá-la. O aviso sai sozinho quando o pedido é lançado ou recusado. No celular, nenhum aviso comum fica por cima dele.
- **Na tela de finalizar, só são uma linha os itens iguais em tudo**: produto, preço, escolha, observação e dono (o pedido da mesa
  ou a equipe). O Refri de Coca e o de Fanta são duas. Na conta impressa e no comprovante também são duas, cada uma com a
  sua quantidade, a sua escolha e o seu valor: ali só são uma linha os itens de mesmo nome, preço e escolha, que o papel
  escreveria iguais (decisão do dono de 2026-12-30, rodada 344). O comprovante reimpresso em Relatórios usa a mesma regra
  (rodada 345). A venda com 100% de desconto sai com o total R$ 0,00.
- **Transferir itens** (rodada 342). A Frente de Caixa transfere itens lançados entre comandas sem senha. Pelo celular, na
  folha da comanda, o garçom também transfere, só com a senha de um gerente ou administrador ativo do estabelecimento,
  conferida no banco no mesmo passo (`transferir_itens_comanda`, migration 20270521). Caixa, gerente e administrador, no
  celular, não precisam dela. A trilha guarda quem transferiu, quem autorizou, as comandas, os itens e a quantidade. No
  destino, só viram uma linha os itens com o mesmo produto, as mesmas escolhas, o mesmo preço, o mesmo dono (o pedido da mesa
  e o da equipe) e as mesmas observações: a regra é a mesma na Frente de Caixa e no banco. O item transferido leva a situação
  da cozinha. A comanda do delivery não entra, e a que está em uso por outro aparelho espera.
- **O garçom muda a mesa e o apelido da comanda pelo celular, sem senha** (decisão do dono de 2026-12-30, rodada 347), em "Mudar
  mesa", no topo da folha da comanda, com as regras da Frente de Caixa: mesa obrigatória, apelido opcional, 40 letras cada. A
  comanda em uso por outro aparelho não muda. Sem internet a mudança espera na fila; se duas pessoas mudam a mesma mesa, vale a
  última que chega ao banco.
- **A mesa mora só na comanda.** O mapa, a cozinha, os próximos papéis e a conta pedida pelo QR Code leem dela, e mudam juntos. O
  papel que já saiu na cozinha continua com a mesa de antes. O pedido que o cliente mandou pelo QR Code e ainda não foi lançado
  continua com a mesa de quando foi mandado: lance antes de mudar.
- **O lançamento não troca a mesa** de uma comanda que já tem uma: a folha de lançar mostra a mesa dela e aponta para o Mudar mesa.
  Só preenche a que está vazia. Se só o banco sabia que ela estava em outra mesa, a folha da comanda diz qual ficou e que a digitada
  não valeu, e quem ia sair lê isso antes. O pedido em espera não leva de volta a mesa nem o apelido que eram da comanda: eles só
  valem para a comanda que a espera vier a abrir.
- **A mudança feita com internet, pelo celular ou pela Frente de Caixa, fica no histórico de ações** (`comanda:mudar_mesa`), com a
  mesa de antes e a nova, sem o apelido, que é nome de cliente. A feita sem internet não deixa registro, como o lançamento.
- **Os Manuais abrem também no aviso Caixa fechado do celular**, com o mesmo filtro por cargo. Com o caixa fechado, o fim do artigo
  não oferece a tela do celular, que o aviso cobre; a do computador continua abrindo.
- **O garçom não tira item já lançado sem a senha** (a parte dele na TD040): o banco recusa baixar quantidade ou preço, tirar
  a linha, fechar e apagar a comanda com item ativo, por qualquer caminho. Lançar, somar, mudar mesa e apelido e marcar o
  preparo continuam livres. Se ele lançou sem internet e outro aparelho mexeu na mesma linha, vale a maior quantidade, e o
  lançamento dele entra. Para tirar, a lixeira do item ou "Transferir itens", com a senha.
- **A comanda cobrada sem internet** sai das abertas quando a fila do aparelho sobe. Se o garçom está nele, ela espera um
  caixa, gerente ou administrador entrar ali, e até lá aparece aberta. Só sai o que o aparelho conhecia ao cobrar: o que foi
  lançado depois continua na comanda, para ser cobrado, sem o cliente nem o pedido de conta de quem já pagou. Até lá, o
  indicador do aparelho diz que há registros esperando.
- **O pedido lançado numa comanda que outro aparelho já fechou não se perde** (rodada 348). O banco não recusa: ele não acha a
  comanda e não grava. Com internet, a tela diz que a comanda foi fechada, o pedido continua no carrinho, e lançar de novo a abre.
  Se ela já foi aberta de novo com o mesmo número, a tela diz de quem é antes de o pedido entrar nela. Mudar a mesa também diz que
  nada foi gravado.
- **Quando o número já é de outro cliente**, a Frente de Caixa mostra no alto do pedido de quem é a comanda, com o botão "Lançar em
  outra comanda": a pessoa diz o número, e o pedido vai junto, com as observações. No celular, o pedido em espera de uma comanda que
  fechou fica fora do "Enviar todos" até a pessoa pôr na comanda, trocar a comanda ou tirar da lista. Posto na que está aberta, ele
  leva só os itens: a mesa e o nome do cliente de antes não vão junto. Trocada a comanda, vão a mesa e o nome que a pessoa escreveu
  para aquele pedido, e não os da comanda de antes. Nas duas telas, o toque seguinte só vale para a comanda que a frase disse: se ela
  mudou de mão nesse meio tempo, a frase muda e espera outro toque. O pedido em espera de uma comanda que mudou de mão também para na
  lista e pergunta.
- **O pedido feito sem internet que chega depois de a comanda fechar** fica guardado no aparelho, com um aviso no celular e no
  computador: a comanda, os itens que faltaram, a hora e quem lançou. Antes, o app confere no arquivo se ele já tinha entrado.
  "Lançar de novo" diz se vai abrir a comanda outra vez ou pôr o pedido na que está aberta com o mesmo número, e de quem ela é.
  "Descartar" pergunta antes e fica no histórico de ações. Se o papel da cozinha já saiu, o aviso diz. Nada é lançado nem descartado
  sozinho, porque o cliente pode já ter ido embora e o número pode estar com outro. Quem vê o aviso é quem entrar naquele aparelho, do
  mesmo estabelecimento.
- **A transferência feita sem internet para uma comanda que fechou não acontece.** Os itens continuam na comanda de onde iam sair, e o
  aparelho mostra "Uma transferência não aconteceu". Se eles já tinham saído dela, o caixa ou a gerência põe de volta ou lança na
  outra. Tirar da conta continua sendo só pelo cancelamento, com senha. O garçom que entrar naquele aparelho lê o quadro e chama o
  caixa.
- **A tela mostra a comanda como ela vai ficar.** Enquanto uma mudança feita sem internet espera na fila, as comandas aparecem já com
  ela feita, neste aparelho, também depois que a internet volta. Quando ela sobe, a tela fica com o que o banco gravou. Com um garçom no
  aparelho, a que só o caixa pode gravar espera, e as comandas aparecem como estão no banco até um caixa entrar. O que um aparelho faz nos itens de uma comanda chega ao banco na ordem
  em que foi feito: com um pedido ainda guardado, o seguinte espera por ele, e cobrar, cancelar ou transferir também.
- **A conta recebida sem internet não volta.** Até ela subir, no máximo um minuto depois de a internet voltar, o número já está livre
  neste aparelho, e a comanda do cliente seguinte nasce nova. O que outro aparelho lançou na paga depois da conta aparece sozinho, para
  ser cobrado, também quando ele soma na mesma linha, e o cliente vinculado a partir daí é o do cliente seguinte. Cancelar a comanda
  inteira espera a conta subir.
- **A senha cancela o que a janela mostra.** Se a comanda muda com a janela de cancelar aberta, ela mostra a linha como está agora. A
  linha que saiu da comanda não é cancelada, e a janela fecha com a frase.
- **O pedido lançado no celular sobe antes de os itens mudarem de comanda.** Enquanto ele não sobe, "Transferir itens" espera
  e diz por quê. A comanda que ainda não sabe se a transferência aconteceu não recebe pedido.
- **A conta é somada de um jeito só**, na tela e no banco: item sem preço vale zero, sem quantidade vale um. Se um preço ou
  uma quantidade não é número, o Receber não acende, e a tela diz qual é o item.
- **Só lança o que a pessoa mandou lançar.** Se ela sai e abre outra comanda enquanto o sistema confere, ou volta e pega o mesmo
  pedido outra vez, a resposta atrasada não lança nada sozinha.
- **A comanda escolhida pelo número que ainda não tem mesa** abre a janela da mesa com a do pedido já escrita. No celular do
  garçom, a mesa vai junto no lançamento.
- **"Não vou lançar"** pergunta antes, tira o pedido de todos os aparelhos e avisa o cliente de que o garçom vai falar com ele. Se
  os itens estavam no carrinho deste celular, saem dele.
- **Quando um item do pedido da mesa acaba com ele no carrinho do celular** (rodada 316), a pessoa tira o item e avisa a mesa;
  o resto vai para a comanda com a marca do pedido. Se era o único, o pedido continua na aba Comandas. A escolha que acabou
  (o sabor) é trocada sempre pelo próprio pedido, em Ver pedido, e nunca pela grade: o item da grade não leva a observação do
  cliente nem a marca, e poderia ir duas vezes para a cozinha. A troca precisa de internet, e a tela diz.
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

### O caixa sem aviso falso (rodada 293)
Sete correções do QA de 24/12/2026 na Frente de Caixa e no celular. Spec: `specs/caixa-sem-aviso-falso.md`.

- **Comanda em aberto é só do salão.** O aviso "N comandas em aberto", o número ao lado de "Frente de Caixa"
  e a trava de "Fechar Caixa" contam só as comandas do salão (`comandasDoSalao`). O pedido de delivery em
  andamento não trava o fechamento do caixa: ele tem o caminho dele, pela tela do delivery.
- **Depois de cobrar, a tela de "Pagamento confirmado!" fica.** O troco e o "Imprimir comprovante" continuam
  na tela até "Concluir". A comanda que este aparelho acabou de cobrar sai da lista de abertas, e isso não é
  mais lido como "encerrada em outro dispositivo". A comanda encerrada de fato em outro aparelho continua com
  o aviso, também quando o pagamento daqui falhou.
- **Sair com itens não lançados pergunta antes**, no computador e no celular, com as mesmas escolhas do
  Voltar: "Lançar e sair", "Sair sem lançar" e "Continuar no pedido". "Lançar e sair" só sai quando o pedido
  foi gravado no banco; se o lançamento falha, a pessoa fica na tela com o carrinho. No celular, "Lançar e
  sair" abre o lançamento, porque falta dizer a comanda. Sem internet, o pedido vai para a fila do aparelho,
  que só sobe com alguém no sistema: nem o computador nem o celular saem, e o aviso diz que o pedido ficou
  guardado e para continuar no sistema, como no envio das esperas (rodada 281). Com pedido em espera, "Sair
  sem lançar" ainda faz a pergunta da espera, e "Lançar e sair" junta o carrinho às esperas e sai quando
  todos forem enviados.
- **O Sair no meio de um lançamento**, tocado na tela de vender do computador, não sai nem pergunta: o aviso
  diz "O pedido está sendo lançado. Espere terminar para sair.", como o celular no meio de um envio. O Voltar
  segue a mesma regra, com "O pedido está sendo lançado. Espere terminar para voltar.": a pergunta dos itens
  não lançados não aparece no meio de um lançamento, porque o pedido já está indo para a cozinha, e a que
  estava aberta fecha quando o "Lançar pedido" é tocado. A gravação do carrinho que o "Finalizar comanda" faz
  antes de abrir a conta segue a mesma regra: no meio dela, o Sair e o Voltar pedem para esperar, e o "Lançar pedido" fica travado em "Salvando...". No meio do "Lançar pedido", o "Finalizar comanda" fica travado, e o "Sim, finalizar" que chega com o lançamento no ar diz "O pedido está sendo lançado. Espere terminar para fechar a conta.": os dois nunca gravam o mesmo carrinho juntos. Sem internet, quando o Sair foi recusado e o pedido desse lançamento
  foi para a fila do computador, o fim dele mostra o aviso fixo do pedido guardado ("Continue no sistema até
  lá"), e não "Pedido lançado!". A saída pedida pelo "Lançar e sair" acontece uma vez só, na volta do
  lançamento gravado, e só se a tela de vender continua desenhada: com o caixa fechado, a tela conectando ao
  caixa ou outra tela do menu, ela desiste, e o lançamento que volta não tira ninguém do sistema (nem quem
  entrou depois neste computador). A pergunta nunca fica aberta com o carrinho vazio.
- **Fora da tela de vender, o Sair também espera o lançamento** desde a rodada 334 (TD086): com o caixa
  fechado ou a tela conectando ao caixa no meio dele, ou em outra tela, o Sair e a troca de tela pelo menu
  pedem para esperar. Ver a seção "O Sair e o menu esperam o lançamento (rodada 334)".
- **Com o caixa fechado não há o que lançar.** No computador (também enquanto a tela conecta ao caixa), o Sair
  não pergunta pelo carrinho; mas, sem internet e com pedido guardado neste computador, ele pergunta pela fila
  também com o caixa fechado ("Continuar no sistema" ou "Sair mesmo assim", rodada 334). No celular, a pergunta
  do carrinho também não vem: o carrinho que sobrou entra na pergunta de sair que conta as esperas, porque fica
  guardado no aparelho (rodada 314), e o pedido na fila não segura o Sair (resíduo da rodada 334). A pergunta
  que estava aberta quando o caixa fechou não volta sozinha quando ele reabre.
- **O indicador de internet não promete número.** Ele diz "Sem internet, há pedidos guardados para enviar" e
  "Enviando os pedidos guardados...". A conta que chega a ele é de operações da fila (uma venda sem internet
  são seis), e não do que a pessoa fez. O aviso do que espera na fila também é sem número: "Há registros
  guardados esperando a mensalidade ser regularizada", ou "esperando o caixa, o gerente ou o admin entrar
  neste aparelho".
- **As chaves 123 e ABC do teclado da mesa** (Lançar pedido, no celular) recebem o toque em 44 por 44 px,
  com a mesma altura da pílula, um pouco mais larga. As telinhas da comanda e da mesa descem 14 px.
- **Cancelar uma venda fechada termina com "Venda cancelada"**, dizendo qual venda saiu e o valor, toda venda,
  inclusive a do delivery (que aparece pelo número do pedido). Se ficou algo para resolver, como a nota
  fiscal, a mesma janela diz o que fazer.
- **A venda guarda a mesa da comanda** em `vendas.mesa`. A venda rápida do celular e a comanda sem mesa
  continuam sem mesa.

### O Sair e o menu esperam o lançamento (rodada 334)
Resíduo da rodada 293 (TD086). Spec: `specs/sair-espera-o-lancamento.md`.

- **Enquanto um pedido está sendo lançado, o Sair espera, em qualquer tela do computador.** Vale para o
  "Lançar pedido", o "Lançar e sair" e a gravação que o "Finalizar comanda" faz antes de abrir a conta, também
  com o caixa fechado ou a tela conectando ao caixa no meio dele, e com a pessoa em outra tela. O Sair não sai
  nem pergunta, e o aviso diz "O pedido está sendo lançado. Espere terminar para sair.", a frase do Voltar da
  rodada 293. A saída recusada não fica guardada: terminado o lançamento, a pessoa toca no Sair de novo. Sem
  internet, se o pedido desse lançamento foi para a fila do computador, o fim dele mostra o aviso fixo do
  pedido guardado ("Continue no sistema até lá"), e não "Pedido lançado!"; na gravação do "Finalizar comanda"
  também, antes de a conta abrir. Quem sabe dos lançamentos em curso
  é o layout do computador, que fica de pé quando a tela de vender sai: a Frente de Caixa avisa ao começar e
  ao terminar cada um.
- **A troca de tela pelo menu também espera o lançamento**, com "O pedido está sendo lançado. Espere terminar
  para trocar de tela.". Vale para todo item do menu, inclusive "Frente de Caixa" tocada de novo e o
  "Relatório" com cadeado (a janela da senha não abre). Na tela estreita, a gaveta do menu fecha para o aviso
  ficar à vista.
- **O menu com itens não lançados pergunta como o Voltar**: "1 item ainda não foi lançado", com "Lançar e
  sair", "Sair sem lançar" e "Continuar no pedido". Aqui "sair" é sair do pedido e abrir a tela tocada, sem
  tirar do sistema. "Lançar e sair" grava e depois troca de tela; se o lançamento falha, fica na Frente de
  Caixa com o item e o aviso de que nada foi salvo. Sem internet, o pedido vai para a fila e a tela troca
  mesmo assim, porque a pessoa continua no sistema e a fila sobe quando a internet voltar. "Frente de Caixa"
  tocada de novo, que antes apagava o carrinho calada, também pergunta. No "Relatório" com cadeado, "Lançar e
  sair" e "Sair sem lançar" abrem a janela da senha. Com o caixa fechado no meio, a pergunta fecha e a troca de
  tela desiste.
- **O "Ver pedido" do aviso de pedido novo do delivery troca de tela como o menu** (integração das rodadas 330
  a 336, resíduo do spec). Com item não lançado na Frente de Caixa, faz a mesma pergunta ("Sair sem lançar"
  abre o quadro de pedidos, "Continuar no pedido" fica com o item); com um lançamento correndo, pede para
  esperar; com o carrinho vazio, abre o quadro de pedidos direto. Antes, o carrinho sumia sem pergunta. O
  aviso fica por fora do layout do computador, que registra nele a guarda do menu; no Palm, o aviso continua
  abrindo o pedido dentro do celular.
- **Com pedido guardado neste computador, o Sair pergunta antes.** Vale sem internet e, com o link de volta,
  depois de um lançamento daqui que foi para a fila, até a fila subir. "Sair com pedidos guardados?",
  com "Há pedidos guardados neste computador que ainda não foram lançados. Eles são enviados assim que a
  internet responder, com alguém no sistema neste computador. Continue no sistema até lá." A frase não afirma
  que está sem internet, porque a pergunta também aparece com o link de volta, antes de a fila subir. A ação mais
  visível é "Continuar no sistema" (o caminho da regra da rodada 281); "Sair mesmo assim" sai, e com item no
  carrinho (posto pelo teclado por trás da pergunta) faz antes a pergunta dos itens, sem repetir a da fila. Esc
  e o toque fora são o mesmo que continuar. Conta como guardado o que está na fila deste computador, do
  estabelecimento da sessão, menos a nota fiscal (não é pedido, e a que insiste na fila, com o certificado
  faltando, fica nela com internet) e menos o que espera outra coisa (a mensalidade, ou alguém do caixa entrar),
  que continuar no sistema não faria subir. Conta como sem internet o navegador sem rede, o computador que abriu
  sem alcançar o banco, ou um lançamento daqui que foi para a fila (o link caído com o navegador dizendo que há
  internet); essa marca só cai quando não há mais pedido guardado por enviar. Um lançamento seguinte gravado no
  banco não a derruba: ele não faz a fila subir, o pedido de antes continua neste computador até a próxima
  passada do reenvio (a de cada minuto, com o link de volta), e depois de sair nada mais sobe até alguém entrar.
  Com internet, sem o computador ter aberto sem alcançar o banco e sem lançamento daqui que tenha ido para a fila,
  o Sair sai sem perguntar: o que estava guardado de antes já está sendo enviado. A nota fiscal guardada sem internet não
  segura o Sair: ela só é transmitida quando alguém entrar de novo neste computador (resíduo do spec). A pergunta vale também depois do "Sair sem lançar" e do "Lançar e sair" da pergunta dos itens, como a
  pergunta da espera no celular depois do "Sair sem lançar".
- **O celular continua com as guardas dele** (rodadas 281 e 293): no meio de um envio o Sair pede para
  esperar, o carrinho pergunta antes, e o "Lançar e sair" sem internet não sai. O Sair comum do celular, sem
  carrinho e sem espera, com pedido na fila, ainda sai sem perguntar (resíduo do spec).

### Comandas e avisos que batem (rodada 299)
Três correções do reteste do QA de 24/12/2026. Spec: `specs/comandas-e-avisos-que-batem.md`.

- **No celular, comanda em aberto também é só do salão.** O número da aba "Comandas" da barra de baixo, a busca
  da grade e o Painel do garçom (o total dele e o Radar de oportunidades) usam `comandasDoSalao`, a regra do
  computador. O espelho do pedido de delivery em `pending` continua existindo para a cozinha ler e a
  impressora imprimir, mas não conta como comanda: com dois pedidos de delivery em "Novo pedido" e nenhuma
  mesa, a aba fica sem número, como a tela diz "0 em uso". O pedido do delivery é acompanhado no "Mais",
  "Delivery", por quem pode ver os pedidos.
- **Em "Comandas fechadas", o item cancelado antes de fechar a conta não é consumo.** A lista conta os itens
  como o Relatório (`quantidadeVendida`) e diz quantos foram cancelados ("1 item, 1 cancelado"). No detalhe,
  "Itens consumidos" traz só o que foi cobrado, e o cancelado aparece à parte, depois do Total, em "Itens
  cancelados", com "Não cobrado", o motivo e quem autorizou, como no carrinho da Frente de Caixa. Venda sem
  item cancelado não mostra a parte dos cancelados. Com tudo cancelado, "Itens consumidos" diz "Nenhum item
  cobrado nesta venda.".
- **O aviso fixo e o indicador de internet ficam os dois legíveis.** Os dois continuam embaixo, no centro, e
  os avisos fixos do computador (como o do pedido guardado, que fica até o "Entendi") ficam logo acima do
  indicador, com 8 px de folga, em vez de ficar por baixo dele. Enquanto está na tela, o indicador diz quanto
  do fundo ocupa (a distância do fundo mais a própria altura, que cresce quando a frase quebra em mais
  linhas), na variável `--indicador-rede-ocupa`, e os avisos sobem para cima disso. Sem o indicador, o aviso
  fica a 24 px do fundo, como antes. Vale em qualquer largura e com mais de um aviso fixo; o "Entendi"
  continua livre para o toque.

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

#### O que um combo precisa ter para ser salvo (rodada 296)
Um combo é salvo quando tem **alguma coisa fixa** (o produto principal, outro
produto ou um subproduto) ou, sem nada fixo, **ao menos uma escolha que garanta
que o cliente leva alguma coisa**: mínimo 1 ou mais e alguma opção para escolher
(a lista com produto, ou a categoria escolhida). Assim valem os três jeitos de
montar um combo:

- **Só o principal**: a promoção de um produto com outro preço, no modo
  "Substituir produto", ou o principal com preço de combo. A vitrine mostra o
  que vem nele, o PDV, a cozinha e a baixa de estoque tratam o principal como
  sempre trataram.
- **O principal com escolhas**: "Hambúrguer + escolha a bebida".
- **Só escolhas** (o combo flexível): "Monte seu lanche", com o lanche e a
  bebida escolhidos pelo cliente. A lista de combos mostra "Sem produto
  principal" e quantas escolhas ele tem.

É recusado o combo **vazio** (nada fixo e nenhuma escolha) e o combo só com
escolhas opcionais ou sem opção, porque ele poderia ser vendido sem nada. A
tela e o banco (`salvar_combo`, migration 20270413) aplicam a mesma regra com
as mesmas frases (`src/features/cardapio/regras/composicaoDoCombo.js`). A regra
vale também para quem grava direto nas tabelas do combo: no fim de cada
gravação, o banco recusa o combo que ficou vazio (gatilho
`combo_nao_fica_vazio`), também com duas gravações ao mesmo tempo na mesma
loja: a conferência de uma espera a outra terminar, e a segunda já enxerga o
que a primeira tirou do combo. Excluir o combo inteiro continua livre, e
excluir do cadastro um produto que era opção também (o combo pode ficar com a
escolha sem opção, e aí vale o que está dito abaixo para a escolha que fica sem
opção no dia).

O preço do combo precisa ser de pelo menos R$ 0,01 depois de arredondado ao
centavo, como fica guardado: R$ 0,004 é recusado como preço zero. O preço
próprio de um produto ou subproduto dentro do combo ("preço para este combo")
pode ficar vazio, e aí o item fica com o preço de catálogo, ou zerado, e aí o
item vai a R$ 0 neste combo (o brinde do combo; desde a rodada 330, antes o
zero voltava ao preço de catálogo enquanto o "Preço total calculado" contava
R$ 0). O total calculado conta cada item como ele vai gravado. O preço próprio
é digitado com vírgula, como todo dinheiro do sistema, e o que não está escrito
como valor não deixa salvar ("Confira os preços dos itens: um deles não está
escrito como valor."). O negativo é recusado no próprio campo, que diz "O valor
não pode ser negativo.", e o salvar diz a mesma frase do que não está escrito
como valor; o banco, chamado sem a tela, recusa o negativo com "Confira os
preços dos itens: nenhum pode ser negativo.". As duas conferências dos itens vêm
antes da do preço do combo: quando um item negativo deixaria o preço total
calculado zerado ou negativo, a frase aponta o item, e não o preço do combo. Ao editar um combo, o preço fixo abre com o
preço que está valendo, e só muda se a pessoa mudar.

**O combo, o que vem nele e as escolhas gravam juntos**, numa transação só: ou
tudo, ou nada, com a migration 20270413 aplicada e a página recarregada. Antes
disso (o app novo com o banco antigo, ou a aba aberta antes da atualização), as
escolhas vão numa segunda gravação, como antes; se ela falhar, a tela avisa que
o combo foi salvo sem as escolhas e o "salvar de novo" atualiza o mesmo combo.

#### O combo de montar que fica sem opção (rodada 331)
O combo de montar (nada fixo, só escolhas) que fica **sem nenhuma escolha
obrigatória com opção à venda agora** sai de venda, no site e no PDV. Chega a
esse estado pelas opções pausadas no site, que acabaram na cozinha, desligadas
na escolha ou desativadas no cadastro, pela categoria da escolha sem produto no
cardápio, pelo produto que era a única opção excluído do cadastro, e pelo combo
vazio gravado antes da migration 20270413. A regra é a do salvar, com a
disponibilidade de agora no lugar do cadastro (`comboDeMontarSemOpcao`, em
`src/features/cardapio/regras/composicaoDoCombo.js`; no banco,
`combo_indisponivel`, migration 20270510):

- **No PDV** (salão e balcão), o cartão do combo trava e diz o porquê no lugar
  do preço (`motivoDoComboDeMontar`). Quando nem o cadastro garante alguma coisa
  (o combo vazio de antes da 20270413, o só com escolhas opcionais): "Combo
  incompleto" e "Complete este combo em Cadastro Produtos, aba Combos."; quando o
  cadastro garante, mas nada está à venda agora: "Sem opção agora" e "Nenhuma
  opção das escolhas está à venda." Antes o toque abria a janela com "Nenhuma
  opção disponível." e o botão travado. As opções contam como na janela de
  escolhas (`resolverOpcoes`). A categoria de uma escolha obrigatória que não
  existe mais no catálogo (renomeada) vem antes do "Sem opção agora", porque não
  volta sozinha (integração das rodadas 330 a 336, a regra do painel do
  delivery): "Categoria não existe mais" e "A categoria Sobremesas não existe
  mais. Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos."
  Existir é ter algum produto com ela no catálogo, ligado ou não; a categoria só
  com produtos desligados ou que acabaram continua "Sem opção agora".
- **No pedido da mesa** (QR na mesa), lançado pela Frente de Caixa, o combo que
  a grade trava fica de fora, com a frase, como o produto que acabou: "Monte seu
  lanche está incompleto. Complete este combo em Cadastro Produtos, aba Combos."
  ou "Monte seu lanche está sem opção agora: nenhuma opção das escolhas está à
  venda." Antes, o combo vazio ia para o carrinho pelo preço cheio, e o só com
  escolha opcional abria a janela, que deixava confirmar sem nada. A categoria
  que não existe mais vem antes, como na grade: "Monte a sobremesa está sem
  opção: a categoria Sobremesas, da escolha obrigatória, não existe mais.
  Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos."
- **No site**, o combo sai da vitrine, e a sacola aberta antes recebe a recusa
  pelo nome ("Monte seu lanche acabou, tire da sacola para continuar."). A aba
  Cardápio do Delivery diz o porquê (veja DELIVERY.md).

O combo com alguma coisa fixa não entra nesta regra: ele segue como antes, e a
escolha obrigatória que fica sem opção nele é recusada no pedido.

#### O estoque do combo sem principal (rodada 331)
O combo sem produto principal **baixa os outros produtos fixos dele, os
subprodutos e as escolhas**, como o combo com principal. Antes ele baixava só as
escolhas: a conta da venda (`estoqueDaVenda`) olhava os outros produtos só dos
itens com o id do principal, e o PDV passava para a baixa de subproduto só esses
itens. A conta soma por produto: o produto que vem fixo no combo, é escolhido e
também é vendido avulso sai numa baixa só, com a soma, pela chave da venda e do
produto. O cancelamento devolve só o que saiu, pela mesma conta. Na venda feita
antes desta correção, os outros produtos do combo sem principal não saíram do
estoque: cancelada depois, o cancelamento lê a resposta do banco e não os põe
na lista a conferir (ajuste da revisão); o histórico diz que não voltaram
porque a venda não os tinha tirado. Nada entra sozinho.

## Validações
- Caixa aberto para pagamentos em dinheiro; senão, bloquear e orientar abertura.
- Quantidade > 0 e preço unitário ≥ 0; total da venda = soma dos itens − descontos + acréscimos.
- Soma dos pagamentos = total da venda (incluindo troco em dinheiro).
- Todo desconto pede a senha de gerente ou admin, de qualquer valor (`ajusteExigeSenha` em `src/features/caixa/regras/vendas.js`), também para gerente e admin logados. Desde a rodada 210 (TD036, quarta parte) a senha é conferida no banco (`autorizar_desconto`), que registra a autorização ligada ao id da venda, com quem pediu e quem autorizou; o banco recusa a venda com desconto sem essa autorização, a taxa de serviço negativa e a venda cujo total não fecha com subtotal, taxa e ajuste (1 centavo de folga). A venda com desconto que chega pela fila sem autorização fica guardada no aparelho, com aviso, até um gerente autorizar, e a receita e a nota fiscal dela esperam junto; a venda que já estava no banco e volta pela fila sai dela sem recusa. Acréscimo não pede senha. Não há limite de desconto por papel hoje.
- Estoque: por padrão, alertar item sem saldo; **vender mesmo assim** é configurável por estabelecimento (não bloqueia a operação por padrão).

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Registrar venda | ✓ | ✓ | ✓ | não (lança o pedido pelo Palm; quem cobra é o caixa) | — |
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
nenhum deles, mesmo que o acesso antigo ainda valha por até uma hora. O Cadastro de Produtos não
é oferecido ao caixa nem ao garçom em Configurações, Usuários (rodada 318, decisão 068), e quem tinha ligado antes deixa
de ver a tela. Eles veem o preço na Frente de Caixa e na aba Pedido do celular. Vender,
baixar o estoque e avisar que um produto acabou não dependem desta regra.

**Configurações, Usuários só oferece o que funciona para o cargo** (rodada 319, decisão 069): Frente de Caixa, Estoque e
Relatórios do caixa para cima; Financeiro, Configurações, Jarvas e Cadastro de Produtos só para gerente e administrador. O
garçom pode ter Palm, Cozinha e Clientes. Transferir itens vem com a Frente de Caixa, e não é uma permissão à parte. O garçom
transfere pelo celular, com a senha de um gerente ou administrador (rodada 342). A regra
mora em `src/constants/roles.js`, e um guarda a compara com as migrations.

**A recusa diz o que resolve, em português** (rodada 300). Quando o banco recusa a gravação do Cadastro de Produtos por
acesso, a tela diz "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.", e nunca o texto
técnico do banco (antes: "Nenhuma linha atualizada, sem permissão ou produto inexistente." no Salvar, e a frase da regra
do banco em inglês no produto novo). O liga e desliga "À venda", a exclusão, as categorias, as opções de escolha e o
produto novo cadastrado dentro de um grupo de escolha, recusados por acesso, não mandam mais tentar de novo nem conferir
a internet, que não resolveriam; a falha de internet continua pedindo outra tentativa. Quando a frase vem depois de outra
que já disse o que foi gravado ("O produto foi salvo, mas as opções de escolha não.", "A categoria “X” foi criada, mas o
tipo dela não foi salvo.", "A categoria virou “X”, mas o grupo dela no Radar não foi atualizado."), ela é só "Seu
acesso pode ter mudado: saia do sistema e entre de novo.", sem o "Nada foi gravado" que a contradiria. A recusa também
pede a releitura do cadastro (ver "Quem perde o cargo com a tela aberta fica sabendo"). No celular (Mais, Cardápio), o
pausar e o reativar recusados por acesso dizem a mesma frase (`Não deu para pausar "X". Nada foi gravado. Seu acesso
pode ter mudado: saia do sistema e entre de novo.`), e os recusados pela mensalidade, a frase da mensalidade; a falha
de internet continua com "Toque de novo." (ajuste 2 da integração da rodada 300).

No Salvar do produto (ajuste da revisão da rodada 300):
- **A mensalidade vencida** com a tela aberta (o banco recusa pela regra da assinatura) mostra a frase do resto do
  sistema: "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha
  assinatura.", sem falar de acesso e sem reler o cadastro. Vale também para o "À venda", a exclusão, as categorias e o
  produto novo dentro de um grupo de escolha.
- **Sem internet**, a tela não afirma que nada foi gravado, porque o pedido pode ter chegado ao banco antes de a
  conexão cair. No produto novo: "Sem internet, não deu para saber se o cadastro foi gravado. Feche a janela e confira a
  lista antes de cadastrar de novo.", e a lista é relida ao fechar a janela (ou quando a internet volta). Na edição, que
  regravar não repete: "Sem internet, não deu para saber se a mudança foi gravada. Confira a internet e salve de novo."
  No produto novo cadastrado dentro de um grupo de escolha (ajustes 2 e 3 da integração), fechar a janela perderia o
  produto ou o combo que está sendo montado: a linha fica, a tela guarda quais produtos estavam na lista deste aparelho
  antes do cadastro, e a lista é relida na hora (ou quando a internet volta). Se a lista relida tem um produto que não
  estava nela antes, com o mesmo nome, a mesma categoria e o mesmo preço tentados, ele é o cadastro que ficou sem
  resposta: entra no grupo e a linha sai, sem cadastrar de novo. Desde a rodada 336 (TD093, migration 20270514), cada
  linha manda junto com o cadastro uma chave da tentativa (`chave_do_cadastro`), a mesma em toda tentativa da linha, e
  o produto sem resposta é achado pela chave, e não pelo nome: o produto igual cadastrado por outro aparelho no mesmo
  intervalo não entra no grupo no lugar dele. A linha cujo produto a lista relida não tem é cadastrada de novo com a
  mesma chave; se o banco terminou de gravar a primeira tentativa depois da releitura, ele recusa a repetida, e a
  releitura seguinte acha o produto pela chave e o põe no grupo, sem cadastrar outro. A lista relida não traz mais de
  1000 produtos: o da tentativa que ficou fora dela é lido direto no banco, pela chave (ajuste da revisão da rodada
  336; antes, na loja com mais produtos, a chave repetida nunca era achada e o "Cadastrar" repetia a recusa sem fim).
  A leitura pela chave que falha só segura a linha no "Cadastrar" com releitura (há tentativa sem produto achado),
  como a releitura que falha. No "Cadastrar" sem releitura (todas as tentativas já achadas), a linha do produto que a
  lista não traz vai com a chave da tentativa, o banco recusa a repetida, e a tela mostra a frase de sem resposta até
  a leitura dar certo, sem cadastrar duas vezes. A chave nasce também no PDV aberto pelo endereço da
  rede local, onde o navegador não tem `crypto.randomUUID` (antes, ali, o painel quebrava ao abrir).
  Sem a coluna no banco (antes da migration), o cadastro vai sem a chave, e a procura é a pelo nome descrita aqui, só
  entre os produtos sem chave (`specs/produto-cadastrado-sem-resposta-pelo-id.md`). Essa conferência vale também para o que entra como
  Insumo ("Vender também avulso" desligado), que a busca do grupo não mostra. O preço vale só para o produto de
  cardápio (o Insumo não tem preço de venda, e o que ficou no campo escondido não conta): ele vai para o banco com duas
  casas, e é esse o preço tentado (desde a rodada 330 o campo de dinheiro recusa a terceira casa, com "Use no máximo
  dois números depois da vírgula. Exemplo: 8,50", em vez de arredondar 1,005 para 1,01 ao gravar); o preço zero
  conta como sem preço; e o preço que não cabe no banco (mais de R$ 9.999.999.999,99) não deixa
  cadastrar, e a tela diz "O preço de “Coca lata” é grande demais: o maior que o sistema guarda é
  R$ 9.999.999.999,99. Confira o preço digitado." (ajuste 5 da integração; antes o banco recusava e a frase mandava
  tentar de novo). Sem a lista relida, a tela diz "Sem internet,
  não deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado,
  entra no grupo sem repetir, com o nome e o preço que estiverem na linha." (no Insumo, "com o nome que estiver na
  linha."; desde a rodada 336, porque o Cadastrar grava no produto já gravado o que estiver na linha) e, no produto de
  cardápio, "Se cancelar, procure o nome na busca do grupo antes de
  cadastrar de novo."; no Insumo, "Não cancele antes: o que entra como Insumo não aparece na busca do grupo, só no
  Cadastro de Produtos." O "Cadastrar" seguinte relê a lista antes de cadastrar, e sem ela não cadastra nada enquanto o
  painel tiver a linha da tentativa (ou uma escrita de novo com o mesmo nome); desde a rodada 336, o produto cuja linha
  foi tirada não segura as outras linhas nem aparece na frase, e é esquecido quando o painel fecha, como no Cancelar.
  Sem internet, a frase começa com "Ainda sem internet."; com a releitura recusada, diz "Não deu para conferir se o
  cadastro foi gravado." e a frase da recusa (do acesso ou da mensalidade); com outra falha, "Toque em Cadastrar de
  novo." O que a pessoa fez com a linha entre as tentativas vale (segundo ajuste da revisão da rodada 300): o nome
  corrigido (ou o preço mudado) é gravado no produto achado antes de ele entrar no grupo, sem um segundo cadastro, e
  isso espera o "Cadastrar" (a releitura sozinha não põe no grupo a linha mudada); se não dá para gravar a mudança, a
  linha fica com "O produto já estava cadastrado, mas não deu para salvar a mudança nele. Tente de novo."; a linha
  tirada não entra no grupo, o painel não fecha por isso, e a tela diz "“Molho da casa” já tinha sido gravado e ficou
  fora do grupo, porque a linha foi tirada. Ele está no Cadastro de Produtos. Para pô-lo no grupo, escreva o nome de
  novo numa linha e toque em Cadastrar: ele entra sem repetir." O produto gravado sem resposta não é esquecido (ajuste
  4 da integração): a tela o guarda até ele entrar no grupo ou o painel ser fechado. A linha cujo nome foi apagado
  para reescrever não conta como tirada; o nome escrito de novo numa linha (o tentado, o gravado ou o que a linha
  tinha quando foi tirada) acha o produto, antes ou depois da releitura e de outro "Cadastrar", sem cadastrar outro.
  Essa linha escrita de novo fica ligada ao produto só enquanto o nome for um desses (ajuste 6 da integração, que
  desfez a regra do ajuste 5 de ela passar a ser a linha do produto na primeira tecla): ela não põe o produto no grupo
  sozinha na releitura, espera o "Cadastrar", porque a pessoa pode estar a caminho de outro nome que começa igual
  ("Coca" a caminho de "Coca zero"); e, com o nome mudado para outro, a ligação se perde, o "Cadastrar" cadastra a
  linha como um produto novo e não mexe no gravado, que fica fora do grupo, com a frase de onde ele está (depois da
  releitura, a frase volta assim que o nome muda; antes dela, a tela não diz nada do gravado até o "Cadastrar", e a
  frase aparece depois dele). Renomear calado um produto já gravado seria pior do que o produto repetido que a tela
  anuncia. O "Cadastrar" que acha o produto e não consegue salvar a mudança nele ("O produto já estava cadastrado, mas
  não deu para salvar a mudança nele. Tente de novo.") deixa a linha no painel, ligada ao produto pelo nome como antes;
  até a rodada 336 a linha escrita de novo passava a ser a do produto, e o nome mudado nela depois renomeava o produto
  calado (resíduo P1, `specs/produto-cadastrado-sem-resposta-pelo-id.md`). Agora, com o mesmo nome, o toque seguinte
  tenta a mudança de novo; com outro nome, é outro produto, e o gravado fica fora do grupo com a frase de onde ele está. Na própria linha da tentativa, o nome mudado também vai
  para o produto no "Cadastrar" (a pessoa corrigiu a linha dele), e o nome com espaço no fim ("Coca " a caminho de
  "Coca zero") espera o toque, sem entrar no grupo sozinho na releitura. Desde o ajuste 5 da integração, o produto que já entrou no grupo não entra de novo nem serve
  a outra linha, e a linha tirada cujo produto a releitura não achou não segura o painel aberto.
  Achado com a linha mudada, a tela diz "“Molho da csa” já foi gravado: toque em Cadastrar para ele entrar no grupo
  como está na linha, sem repetir." (com a linha sem nome, "escreva o nome na linha e toque em Cadastrar para ele
  entrar no grupo, sem repetir."). "Antes" é a lista que este aparelho
  tinha, e não o banco: os produtos não chegam em tempo real, e um produto de mesmo nome, categoria e preço que outro
  aparelho cadastre enquanto este está sem resposta seria tomado pelo da tentativa (resíduo,
  `specs/acesso-mudado-com-frase-clara.md`, resolvido pela chave da tentativa na rodada 336; continua só no banco sem a
  migration 20270514). Um de outro preço, ou que já estava na lista, não conta.
- **O número grande demais** (o preço, ou quanto uma unidade vendida gasta do estoque) diz "Não deu para salvar: um
  número é grande demais. Confira o preço e quanto uma unidade vendida gasta do estoque."
- **Qualquer outro erro do banco** vira "Não deu para salvar. Nada foi gravado, tente de novo."

**Quem não é da gerência só olha** (ajuste da revisão da rodada 300). O caixa ou o garçom com o Cadastro de Produtos
liberado pela matriz vê os produtos, os subprodutos e os combos, sem os botões de criar, editar e excluir, e com o selo
"Ativo" e o "À venda" travados. Quem perde a gerência com a tela aberta e continua nela tem a janela que estava aberta
(produto, categorias, subproduto, combo, confirmação de exclusão) fechada, com o aviso do cargo novo no alto. Desde a
rodada 318 só chega aí quem perde a gerência com a tela aberta e ainda não foi tirado dela.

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
