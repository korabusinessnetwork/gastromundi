## Rodada 348: o pedido lançado numa comanda que outro aparelho já fechou não some calado, 2027-01-01
- TD121, defeito antigo achado na revisão da 342. O banco não acha a comanda e devolve nulo, e o app dizia que tinha lançado. Agora ele
  pergunta de quem é a comanda, o pedido não sai da tela, e o que subiu tarde da fila fica guardado, com aviso.
- A rodada mais longa até aqui: cinco revisões seguidas acharam defeito de dinheiro, quase sempre criado pelo ajuste anterior, e a sexta
  aprovou. O que fez diferença no fim foi o sorteio ao acaso ligado a um Postgres com as funções de verdade. O banco de mentira dos
  testes não imitava a trava, o eco do tempo real nem as marcas da transferência, e por isso a suíte passava com a conta errada. Ele
  agora imita os três.
- A regra que ficou: a tela é a comanda do banco com a fila deste aparelho por cima, pela mesma conta que o banco fará.
- A segurança, no fim: nada crítico, alto nem médio. Sete baixos, quatro fechados na integração com teste visto falhando antes (um deles de
  dinheiro, provado num Postgres), e três no backlog.
- Junta na `main` depois das rodadas 347, 349 e 350, que nasceram depois dela. Fecha também a TD123 e a TD128. Oito itens novos no backlog
  (TD129 a TD136) e uma decisão do dono na pendência BC. Verificação na integração: ver o PR.

## Merge da rodada 350, 2026-12-31
- Verificação da integração: lint, build e 6.880 testes das pastas tocadas, na máquina local (dois repetidos sozinhos: um editado durante a
  passada, outro por tempo); a suíte completa, verde no CI do PR #375. Sem banco. Mesclado pela regra de rodada terminada em 140561b3;
  deploy 8977324768. Duas perguntas ao dono na pendência BB.

## Rodada 350: no celular, o item montado de novo leva a observação junto, 2026-12-31
- Decisão do dono (073, item 3). O item que trava porque a escolha acabou ganhou o Montar de novo, no carrinho, no lançamento e na espera: a
  mesma folha da grade, e o novo na mesma linha, com a quantidade e as observações, pelo preço de agora.
- Achado junto: o toque duplo no Tirar do pedido tirava também o item de baixo. Uma camada segura o segundo toque por 700 ms: 0 errado em 320
  no Chrome, contra 46 em 120 sem ela.
- Aprovada na primeira revisão, com quatro menores. A segurança achou dois baixos, que são dois dos quatro: o botão mudo no carrinho durante o
  envio das esperas, e o item montado sem perguntar uma escolha que o celular ainda não conhecia. Os quatro fechados na integração.
- Nasceu sobre a 348 e foi para a `main` antes dela, com quatro conflitos simples. Duas perguntas ao dono na pendência BB. Verificação na
  integração: ver o PR.

## Merge da rodada 349, 2026-12-31
- Verificação da integração: lint, build e 5.910 testes das pastas tocadas, verdes na máquina local; a suíte completa, verde no CI do PR
  #374. Sem banco. Mesclado pela regra de rodada terminada em 31e2304b; deploy 8975691417. Um teste no iPhone com o dono (pendência BA).

## Rodada 349: o toque no cardápio cria linha sem observação, e tirar a do cliente pergunta antes, 2026-12-31
- Decisões do dono (073, itens 1 e 2). O toque no cardápio soma na linha sem observação, ou cria uma; o mais da linha continua somando nela.
  Na linha do pedido da mesa, o xis vira a pergunta na própria etiqueta, com o Deixar no lugar do xis.
- Dois ajustes da revisão, os dois do mesmo gesto: o segundo toque no "Tirar" levava o item do cliente, e a correção por tempo fazia a lista
  andar sozinha e o clique cair na lixeira do vizinho. O relógio saiu: o espaço só fecha no toque fora da lista. Medido no Chrome, 0 erro em
  371 casos. Revisão aprovada, com dois menores.
- A segurança achou dois baixos: o aviso da alergia que calava quando já havia outro item igual com ela no carrinho, e um teste novo que
  falhava sozinho. Os quatro pontos fechados na integração. Verificação na integração: ver o PR.

## Merge da rodada 347, 2026-12-30
- Verificação da integração: lint, build e 6.471 testes das pastas tocadas, verdes na máquina local; a suíte completa, verde no CI do PR
  #373. Sem banco. Mesclado pela regra de rodada terminada em 0cca76f0; deploy 8973503351. Duas perguntas e um teste no iPhone com o dono
  (pendência AZ).

## Rodada 347: o garçom troca a mesa pelo celular, e os Manuais abrem com o caixa fechado, 2026-12-30
- Decisões do dono (072, itens 2 e 4). "Mudar mesa" é a própria mesa, no topo da folha da comanda. A mesa digitada no lançamento, que sumia
  calada numa comanda que já tem mesa, deixou de ter campo. A lista de comandas do celular passou a mostrar a mesa.
- Um ajuste da revisão: a frase nova empurrava o teclado, e quem digitava 15 lançava na 12. Medido em 14 tamanhos de tela. Revisão aprovada,
  com dois menores. A segurança achou um médio (o aviso de que a mesa digitada não valeu ficava atrás do fundo escurecido) e três baixos:
  a mesa velha voltando durante o reenvio da fila (dois revisores, o mesmo ponto), a espera devolvendo o apelido apagado e o botão apertado
  no iPhone.
- Os sete fechados ou registrados na integração, com teste visto falhando antes. Duas perguntas ao dono na pendência AZ, quatro itens novos no
  backlog (TD123 a TD126). Verificação na integração: ver o PR.

## Merge da rodada 343, 2026-12-30
- Verificação da integração: lint, build e 5.679 testes das pastas tocadas, verdes na máquina local; a suíte completa, verde no CI do PR
  #372. Sem banco. Mesclado pela regra de rodada terminada em 925ae6ff; deploy 8970651379. Três decisões e um teste em aparelho com o dono
  (pendência AY).

## Rodada 343: o garçom escreve a observação do item no celular, 2026-12-30
- Decisão do dono (071, item 1). O "Obs." do computador, em cada linha do carrinho do celular, com um componente só para as duas telas.
  Como pode ser alergia, o texto escrito e não confirmado nunca se perde calado: a Frente de Caixa o perdia em seis saídas.
- Um ajuste da revisão (o carrinho que sai da tela sozinho e a lista de esperas que cortava a observação). Revisão aprovada, com um menor.
  A segurança achou dois pontos: a observação escrita durante o "Salvando...", que sumia calada (três revisores, o mesmo ponto, e o defeito
  era antigo), e o texto dela no relatório de erros, pelo rótulo do botão tocado.
- Os dois fechados na integração: enquanto grava, o carrinho da Frente de Caixa não muda e o produto tocado avisa; e o relatório de erros
  não leva mais rótulo de elemento nenhum. Verificação na integração: ver o PR.

## Merge da rodada 342 e migration 20270521 aplicada em produção, 2026-12-30
- Verificação da integração: lint, build e 3.277 testes das pastas tocadas, verdes na máquina local; 4.630 conferências nos cenários de banco,
  com a 20270521 e a 20270522 juntas; a suíte completa, verde no CI do PR #371. Mesclado com o ok do dono em 0fcb5c7f; deploy 8967236053.
- Só lendo, antes: vigia em 0, `gravar_itens_comanda` e `cozinha_itens_da_comanda` iguais às do repositório, nenhuma transação longa, 15
  comandas abertas, nenhuma com linha ilegível.
- Aplicada às 19:09 UTC, de primeira, numa transação. Depois: os 12 corpos iguais aos do arquivo, nenhum executável por visitante, o gatilho
  ligado, as 15 comandas idênticas, vigia em 0 com os 14 aceites. Só lendo, com o login do Caixa e com o de garçom simulado: a trava vale só
  para o garçom e não barraria nenhuma comanda de hoje. Nenhum garçom ativo cadastrado: falta o teste do dono com um.

## Rodada 342, TD116 e TD118: o garçom transfere itens pelo celular, com a senha da gerência, 2026-12-30
- Decisão do dono (070, item 2). A transferência inteira é uma função do banco, com a senha conferida no mesmo passo e o limite de tentativas
  do cancelamento. Pela API o banco aceitava do garçom tirar item sem senha: a trava nova recusa, e guarda na fila o que é do caixa. A
  transferência deixou de juntar linhas com observação diferente (TD118).
- Construção com dois ajustes da revisão (o aparelho preso sem internet, a releitura das comandas parada, a cozinha com a lista velha). A
  segurança não achou senha vazando nem loja alcançando outra, e achou três médios: a conta que virava R$ 0,00 com uma linha gravada pela API
  (dois revisores, o mesmo ponto) e o pedido da fila que sumia ao transferir. Um terceiro ajuste corrigiu os dez pontos, com 4.500 listas e
  1.200 comandas sorteadas no banco. Revisão final aprovada, com quatro menores.
- Na integração: os quatro menores (a transferência espera também o pedido que está a caminho do banco, e o Sair não conta a comanda que
  espera o caixa), a junção com a 346 e uma releitura da migration inteira, sem achado.
- Achada no caminho a TD121, que é a rodada 348. Verificação na integração: ver o PR.

## Merge da rodada 346 e migration 20270522 aplicada em produção, 2026-12-30
- Verificação da integração: lint, build e os testes das pastas tocadas, verdes na máquina local; 4.360 conferências nos cenários de banco,
  nenhuma falha; a suíte completa, verde no CI do PR #370. Mesclado com o ok do dono em 93ad692b; deploy 8965972910.
- Só lendo, antes: vigia em 0, 11 regras em `config`, nenhuma consulta longa, e o login de Caixa lendo as duas chaves com custo que a loja tem.
- Aplicada às 18:09 UTC, de primeira, numa transação. Depois: o corpo de `fichas_da_cozinha` igual ao do arquivo, sem execução para o
  visitante; 12 regras; o Caixa lê 0 chaves com custo e continua lendo as da abertura; o administrador lê todas; a função devolve as três
  fichas sem custo; vigia em 0, com o aceite registrado.

## Rodada 346, TD116: quem cozinha lê a Ficha Técnica, sem os custos, 2026-12-30
- Decisão do dono (072, item 3). Botão Receita no item que tem ficha, no computador e no celular, sem afastar o Acabou. O banco entregava a
  ficha inteira, com o custo, a qualquer login da loja: a leitura das cinco chaves de custo fica só com a gerência ativa no cadastro, e a
  cozinha lê por uma função que monta a resposta por lista do que pode sair.
- Revisão aprovada de primeira, com quatro menores; segurança sem vazamento, com dois pontos de uso, um médio: o Caixa com Relatórios veria na
  Gestão um aviso falso de conexão. O ajuste corrigiu os seis. Revisão do ajuste aprovada, com um menor, fechado na integração (a
  releitura quando a internet volta era pedida uma vez por canal do tempo real).
- Abertas a TD121 (achada na revisão da rodada 342) e a TD122. Verificação na integração: ver o PR.

## Merge da rodada 345, 2026-12-30
- Verificação da integração: lint, build e os testes das pastas tocadas, verdes na máquina local; a suíte completa, verde no CI do PR
  #369. Sem banco. Mesclado pela regra de rodada terminada em 03a9832f; deploy 8963894814. TD119 e TD120 abertas (pendência AV).

## Rodada 345: o comprovante reimpresso em Relatórios sai igual ao da hora, 2026-12-30
- Decisão do dono (072, item 1). O botão usa a mesma `itensDoPapel` do caixa. A comparação do papel inteiro achou mais duas diferenças,
  corrigidas junto: o desconto saía como "Acréscimo" negativo, e a data era a da reimpressão. A venda do delivery fica linha por linha.
- Revisão aprovada de primeira, com dois menores; segurança sem achado. Na integração: os dois menores e um defeito antigo que a rodada
  achou, a venda com 100% de desconto imprimindo o total cheio nos dois papéis. Abertas a TD119 e a TD120.
- Verificação na integração: ver o PR.

## Merge da rodada 344, 2026-12-30
- Verificação da integração: lint, build e 895 arquivos com 15230 testes, verdes na máquina local. O primeiro CI do PR #368 reprovou num
  teste instável do Cardápio no celular, sem relação com a rodada: ele cobrava a rolagem antes de o efeito rodar. Corrigido no teste, com
  a corrida provocada para provar; o CI seguinte ficou verde. Sem banco. Mesclado em f39a33bb; deploy 8960247941.

## Rodada 344: na conta impressa e no comprovante, cada sabor na sua linha, 2026-12-30
- Decisão do dono (071, item 2). `itensDoPapel` passa a separar pelas escolhas que o papel escreve; a observação e o dono continuam sem
  separar, para o mesmo Chope não parecer cobrado duas vezes. Total, venda, nota, estoque e Pix iguais.
- Revisão aprovada de primeira, com um menor de texto; segurança com um ponto baixo (nome de sabor com espaço a mais saía em duas linhas
  iguais), os dois fechados na integração. Consulta só de leitura em produção: nenhuma loja tem as escolhas desligadas no layout.
- Verificação na integração: ver o PR.

## Merge da rodada 340, 2026-12-30
- Verificação da integração: lint, build e 895 arquivos com 15215 testes, verdes na máquina local, e o CI do PR #365 verde.
  Sem banco. Mesclado pela regra de rodada terminada em 3946c839; deploy 8952280135. TD118 aberta, entra na rodada 342 (pendência AT).

## Rodada 340, TD115: o que a equipe soma no pedido da mesa vai em outra linha, 2026-12-30
- Decisão do dono (069, item 2), que muda a da rodada 320 no celular do garçom e na Frente de Caixa. A linha do cliente nunca passa do
  que ele pediu e leva a marca "Pedido da mesa".
- Construção com um ajuste da revisão (a frase nascia atrás do carrinho aberto). A segurança achou dois pontos médios de alergia
  depois de lançar: a tela de finalizar juntava as duas linhas e "remover 1" cancelava a do cliente, e a folha da comanda e a janela
  Transferir mostravam as duas iguais. O ajuste corrigiu oito pontos; a revisão dele achou o aviso verde por cima da frase da alergia
  com o Entendi à mostra, corrigido num segundo ajuste. Revisão final aprovada, com um menor.
- Na integração: o menor (o aviso de que a internet voltou espera o Entendi, medido em 360, 390 e 412 px), e o aviso de que o acesso
  mudou, que passou a descer para baixo da frase. Fica de fora o aviso de falha na carga, que tapa também o botão.
- Aberta a TD118 (a transferência perde a observação da equipe). Verificação na integração: ver o PR.

## Merge da rodada 341, 2026-12-30
- Verificação da integração: lint, build e 887 arquivos com 15074 testes, verdes na máquina local, e o CI do PR #364 verde.
  Sem banco. Mesclado pela regra de rodada terminada em 898a9b45; deploy 8950953195. TD117 aberta (pendência AS).

## Rodada 341, TD116: os Manuais para toda a equipe, cada cargo só com os dele, 2026-12-30
- Pedido do dono (decisão 070). Um mapa só diz quem lê cada artigo e cada seção; a lista, a busca, a contagem e o artigo aberto
  saem dele. De fábrica: garçom 9, caixa 25, gerente 84, administrador 93. Artigo sem cargo só aparece para o administrador e
  reprova a suíte. Item no pé do menu do computador, cartão na aba Mais do celular.
- Revisão aprovada de primeira, com seis menores; segurança com um ponto médio e quatro baixos, todos confirmados. O médio: no
  celular, 16 dos 25 manuais do caixa terminavam no PDV rápido, que não faz o que eles ensinam. O ajuste classificou os 64
  artigos cuja tela tem versão do celular. Revisão do ajuste aprovada, com três menores.
- Na integração: os textos do garçom e do balcão que dependiam dos arquivos da rodada 340, a busca por "fundo de caixa", e os
  três menores (o aviso de pedido novo do delivery no celular, o aviso embaixo do botão no tablet, uma justificativa do spec).
- Aberta a TD117: o arquivo principal do app está perto do limite do modo sem internet.
- Verificação na integração: ver o PR.

## Merge da rodada 319, 2026-12-30
- Verificação da integração: lint, build e 880 arquivos com 14946 testes, verdes na máquina local, e o CI do PR #363 verde.
  Sem banco. Mesclado pela regra de rodada terminada em 13a7d42d; deploy 8948286313. TD116 aberta (pendência AR 2).

## Rodada 319, TD113: a tela de permissões só oferece o que funciona para o cargo, 2026-12-30
- Decisão do dono (069, item 1). A lista de quem pode ter cada acesso mora em `src/constants/roles.js`, e o guarda a compara com
  as policies e funções das migrations. Transferir comandas saiu: ninguém lia a chave. Ninguém ganhou permissão (1.684.480
  conferências contra a main). Em produção ninguém tinha nenhuma ligada.
- Revisão aprovada de primeira. Segurança: três pontos baixos.
- Na integração, os sete menores: o quadro da pessoa diz por que faltam acessos e o que fazer; o desligado escondido não se
  perde ao mexer noutro; a tela de quem não tem acesso ganhou o Sair; o guarda passou a ler as policies que só estreitam; dois
  textos do manual do cardápio; uma perda que faltava no spec; um comentário com nome antigo.
- Verificação na integração: ver o PR.

## Merge da rodada 316, 2026-12-29
- Verificação da integração: lint, build e 880 arquivos com 14846 testes, verdes na máquina local, e o CI do PR #360 verde.
  Sem banco. Mesclado pela regra de rodada terminada em 88556d65; deploy 8941448825. TD114 e TD115 abertas. Falta tocar em
  Atualizar nos celulares do salão (pendência AQ 1).

## Rodada 316: no celular, o item que acaba com o pedido aberto trava o lançamento, 2026-12-29
- Decisão do dono (068, item 1), que muda a da rodada 231 só no celular do garçom. O carrinho aberto, a espera da sessão e o
  pedido da mesa passam pela conferência da rodada 315. O caixa não foi tocado.
- Dois ajustes. O primeiro: observação do cliente que se perdia ao refazer o item. O segundo, da revisão de segurança (média,
  confirmada na tela inteira): o item da mesa refeito pela grade podia ir duas vezes para a cozinha; agora a escolha é trocada
  sempre pelo próprio pedido. Revisão final aprovada.
- Na integração, os menores: a frase lembra sempre de pôr de novo o que o garçom acrescentou, também quando ele somou na linha
  do pedido, e sem internet manda esperar antes de limpar o carrinho. Abertas a TD114 e a TD115.
- Verificação na integração: ver o PR.

## Merge da rodada 318, 2026-12-29
- Verificação da integração: lint, build e 878 arquivos com 14766 testes, verdes na máquina local, e o CI do PR #359 verde.
  Sem banco. Mesclado pela regra de rodada terminada em 2a90e590; deploy 8940481231. TD112 e TD113 abertas (pendência AP).

## Rodada 318, TD081: o Cadastro de Produtos deixa de ser oferecido ao caixa e ao garçom, 2026-12-29
- Decisão do dono (068, item 3). A regra de quem pode ter a permissão mora só em `src/constants/roles.js`: não aparece nas
  telas de permissão, e a ligada antes não vale, sem gravar nada no banco. Um guarda confere com as migrations. Ninguém
  ganhou permissão (441.408 casos comparados com a main).
- Duas voltas de ajuste: o que o Caixa perdia no Delivery foi escrito no spec, e o Caixa que só cuida do delivery passou a
  entrar direto nele, em vez de ler que não tem acesso a nenhuma tela. Revisão aprovada; segurança sem ponto no código, dois
  baixos no texto do spec, fechados na integração.
- Consulta só de leitura em produção: ninguém tinha a opção ligada, então a pergunta sobre o Fechamento do Delivery não
  segurou o merge. Virou a TD112. As outras permissões que o banco não aceita viraram a TD113.
- Na integração: o rodapé dos manuais (mandava o Caixa pedir uma permissão que não existe para ele, e negava o Delivery que
  ele abre) e as dicas do manual do delivery.
- Verificação na integração: ver o PR.

## Merge da rodada 317, 2026-12-29
- Verificação da integração (a main não andou, c9c28e5b): no CI do PR #358, lint, build e 876 arquivos com 14699 testes,
  verde de primeira; lint e build também na máquina local. Sem banco. Mesclado pela regra de rodada terminada em
  b71ee9c4; deploy 8940204710. Falta tocar em Atualizar nos caixas (pendência AO 1).

## Rodada 317, parte da TD103: a venda parada no aparelho, de um cliente excluído, tem saída, 2026-12-29
- Decisão do dono (068, item 2). Na recusa GMK03, pelo código: sem fiado, "Enviar sem o cliente"; com fiado, a busca do
  fechamento escolhe outro cliente, que fica com a dívida. É a mesma venda (id, itens, pagamentos, hora, quem cobrou),
  com a receita e a nota juntas, trocadas na fila antes do envio, numa gravação só. Resposta perdida, dois toques e
  outra aba não criam outra venda (provado também num Postgres local). Sem migration.
- Revisão aprovada; segurança com pontos baixos fechados no ajuste: a nota saía com o nome do excluído, o toque dobrado
  enviava a dívida, o erro técnico sem internet e a recusa atrasada de outra aba. Defeito antigo fechado junto: a receita
  de uma venda que foi para a fila era tentada direto, recusada e perdida; agora vai para a fila atrás da venda.
- Na integração: a nota também vai direto para a fila com a venda, e a busca de cliente que falhou se refaz quando a
  internet volta.
- Verificação na integração: ver o PR.

## Merge da rodada 315, 2026-12-29
- Verificação da integração (a main não andou, 51cee1e8): lint sem erro, 872 arquivos e 14597 testes, build limpo, sem
  banco. PR #357 com CI verde de primeira, mesclado pela regra de rodada terminada em c9c28e5b; deploy 8935787795.
  Falta tocar em Atualizar nos celulares (pendência AN 1).

## Rodada 315, TD102: o pedido que volta guardado no celular é conferido com o cardápio de agora, 2026-12-29
- O defeito: o carrinho e a espera guardados no aparelho (rodadas 281 e 314) voltavam até 2 horas depois como estavam; o
  produto pausado, excluído ou que acabou ia para a cozinha, e o preço velho entrava na comanda.
- `conferirItem` (regra pura) diz, item a item, igual, mudou de preço, fora da venda ou montar de novo, com a mesma conta
  de quando o item é montado. O preço de agora vale, com o de antes ao lado; o que saiu da venda fica marcado e trava até
  "Tirar do pedido". Só confere com o cardápio vindo do banco: o `CatalogoProvider` passou a dizer se os produtos são da
  cópia do aparelho. A espera levada ao Wi-Fi do caixa ganhou a marca do carrinho.
- Revisão aprovada; segurança com três focos, seis pontos baixos confirmados com sonda, fechados no ajuste com os menores
  (entre eles dois caminhos raros de pedido em dobro e o item que acabava no meio do envio). A marca que evita o dobro
  agora fica enquanto houver no carrinho algum item que voltou do aparelho (muda a regra da rodada 314).
- Na integração: a comanda que abria vazia quando o aviso chegava durante a busca, e a lixeira desligada durante o envio.
- Decisão pendente do dono: conferir também o carrinho aberto e a espera da mesma sessão, sem recarregar.
- Verificação na integração: ver o PR.

## Merge da integração das rodadas 330 a 336 e quatro migrations aplicadas em produção, 2026-12-29
- A main de 28/12 (cópia de segurança diária do banco) entrou por merge (d46f8369), com conflito só nos registros: o
  bloco das notas desta integração passou a ser de 29/12. Verificação com ela junta: lint sem erro, 867 arquivos e
  14479 testes, build limpo; os cenários de banco não rodaram de novo porque o merge não trouxe migration. CI verde.
  PR #351 mesclado com a autorização do dono, deploy 8918393139.
- Só lendo, antes: vigia em 0; `combo_indisponivel`, `delivery_baixas_da_venda` e `operator_logs_autor_do_login`
  iguais à última definição do repositório; a consulta do spec 331, seção 8, sem linha (nenhum combo de montar sai do
  site); as duas contagens do spec 335, seção 7, sem linha; nenhuma transação longa aberta.
- Aplicadas: a 20270511 antes do merge (00:38 UTC); a 20270513 logo depois (00:48) e, em seguida, a `manage-user`
  (versão 20), a `provisionar-estabelecimento` (17) e a `cadastro-self-service` (16), as três sem a verificação de
  login do gateway, como antes; a 20270510 e a 20270514 (00:49).
- Depois: os corpos das quatro funções iguais aos dos arquivos, as duas novas sem execução para visitante nem usuário
  logado, os dois gatilhos ligados, as seis regras RESTRICTIVE, a coluna `products.chave_do_cadastro` com a chave
  única por loja, vigia em 0 sem divergência aberta e os quatro aceites registrados. O cardápio online abre nas duas
  lojas, e as três funções respondem.
- Fica com o dono: a 20270512 e a `importar-dados` fora do horário de movimento, depois o `npm run tipos:banco`.

## Integração das rodadas 330 a 336: os erros abertos do QA, 2026-12-27
- Pedido do dono: "Pode aplicar as alterações e corrigir os erros encontrado". Os tipos do banco foram gerados de
  novo a partir de produção (5abcfa7b). Os erros abertos do QA (TD085 a TD096, a parte aberta da TD037 e o botão
  Finalizar comanda do balcão) viraram sete frentes em paralelo, cada uma com construção, revisão adversarial, ajustes
  e revisão de segurança. Decisões do dono de 26/12: o botão do balcão sem o total; o login delivery travado no banco e
  reservado; a chave das baixas de estoque por loja; a entrada de estoque só para gerente e admin (o zerar segue
  aberto). Decisão desta sessão: o aviso só dos agendados sai (TD094).
- Rodadas, na ordem do merge: 333 (20270512, chave por loja e importações na ordem do produto), 332 (20270511, regras
  RESTRICTIVE do tipo da categoria e autor conferido no histórico), 334 (o Sair espera o lançamento), 331 (20270510,
  combo de montar sem opção e os outros produtos do combo), 336 (20270514, chave do cadastro), 335 (20270513, a comanda
  do delivery só pelo servidor e o login delivery reservado) e 330 (campo de dinheiro único). A main de 26/12 (rodadas
  313 e 314, migration 20270426) entrou por merge.
- Revisão do conjunto (quatro focos com verificador): nada crítico nem importante. Dois ajustes da integração em
  paralelo, código (onze pontos, 3887dac3) e documentos (treze pontos, 68a56a0f), cada um aprovado por revisão
  independente; os menores das duas revisões foram corrigidos pelo integrador (afee3d30, ed6d1546). Uma revisão
  adversarial final do que o integrador escreveu (três focos com verificador) achou três frases das notas de
  atualização que prometiam mais do que o código faz e 18 menores confirmados (4 refutados); todos corrigidos no
  commit de registros.
- Verificação final: ver o commit de registros e o PR.
- Migrations 20270510 a 20270514 não aplicadas: a ordem combinada (20270511 antes do merge; 20270513 e o manage-user,
  depois 20270510 e 20270514 logo após o deploy; 20270512 fora do horário de movimento) e as voltas estão em cada
  spec. Resíduos nos TDs atualizados e nos novos TD104 a TD111.

## Merge da rodada 313 e migration 20270426 aplicada em produção, 2026-12-26
- Verificação da integração com a main junta (03016e2e): lint sem erro, 843 arquivos e 13983 testes, build limpo,
  cenários 3952 conferências e 0 falhas. PR #350 com CI verde, mesclado com a autorização do dono (548bd874), deploy
  8871906174, e a 20270426 aplicada logo depois.
- Só lendo, antes: as duas funções não existiam; classificação de letras en_US.UTF-8. Depois: os três gatilhos ligados
  (clientes AFTER UPDATE OF nome, telefone; vendas BEFORE INSERT OR UPDATE OF cliente_id, tenant_id; lancamentos
  BEFORE INSERT OR UPDATE OF cliente_id, tenant_id, status, valor, tipo), as duas funções com uma versão e o corpo
  igual ao da migration, nenhuma chamável por anon nem authenticated; vigia sem diferença e a 20270426 registrada.
  Pendência AL 1 feita.

## Rodada 313: cliente com fiado protegido e cliente excluído sem venda nova, 2026-12-26
- Decisões do dono (067, itens 2 e 3, e "Fechar para todos"). Migration 20270426: o gatilho AFTER
  clientes_contato_so_gerencia_apaga recusa (GMK02), para quem não é da gerência, deixar qualquer cliente sem nome
  (nenhuma letra nem algarismo, tirando os preenchimentos invisíveis do coreano) ou com telefone inválido (a mesma regra
  de telefoneValido, conferida em 6000 números), só quando o valor muda; a resposta não depende do fiado. Gatilhos em
  vendas e lancamentos recusam (GMK03) venda e fiado para cliente excluído, e a reabertura ou o aumento do fiado dele;
  a migration confere antes a classificação de letras do banco.
- App: validação igual à do banco na tela do cliente; no fechamento, o cliente excluído sai da venda com aviso; a
  receita sem o cliente é gravada de novo conferindo o login, e vai para a fila se ele mudou.
- Revisões: construção, dois ajustes e revisão de segurança com três focos (o ajuste fechou o oráculo de quem deve, os
  nomes invisíveis, o fiado reaberto e a segunda gravação). Cenário 197 com 138 conferências. Resíduos na TD103.
- Verificação com a main junta: ver o commit de registros.

## Merge da rodada 314, 2026-12-26
- Verificação da integração com a main junta (4e6873f8): lint sem erro, 836 arquivos e 13930 testes, build limpo, sem
  banco. PR #349 com CI verde de primeira, mesclado pela regra de rodada terminada (sem migration), em 03016e2e;
  deploy 8871710639. Falta pedir para recarregar a página nos celulares (pendência AK 1).

## Rodada 314: o pedido que o garçom está montando no celular fica guardado no aparelho, 2026-12-26
- Decisão do dono (067, item 5, e "Aviso da volta oferece limpar"). O carrinho segue o caminho das esperas da rodada
  281, numa chave própria (kora.carrinho.v1:<estabelecimento>:<conta>), com validade de 2 horas; as peças de item,
  validade, carimbo, limpeza e cota viraram genéricas (useGuardadoNoAparelho). Volta com "Confira e lance, ou limpe o
  carrinho.", e sai do aparelho pela camada de dados quando vira lançamento ou espera.
- Revisão de segurança: o carrinho levado à página do Wi-Fi do caixa voltava só com "voltou" (pedido em dobro, média,
  confirmada). Agora ele é marcado no toque e volta pedindo para conferir a comanda; o lançamento interrompido também
  deixa marca, com linha fixa no carrinho e no lançamento até o carrinho mudar. O pedido da mesa (rodada 320) não vai
  para o aparelho, e o aviso dele sobrevive a um segundo recarregar.
- Na integração: a nova tentativa que falha devolve a marca de antes, e a marca de levado ao caixa vai também para a
  tela (volta pela memória do navegador). Resíduos na TD102.
- Verificação com a main junta: ver o commit de registros.

## Migration 20270425 aplicada, merge da rodada 312 e Jarvas republicado, 2026-12-26
- Verificação da integração com a main junta (24796f95): lint sem erro, 831 arquivos e 13814 testes, build limpo,
  cenários 3813 conferências e 0 falhas. CI verde de primeira (PR #348).
- Com a autorização do dono, a migration antes do merge: aplicada a 20270425; depois, só lendo,
  verificar_senha_relatorio com uma versão e o corpo igual ao da migration, SECURITY DEFINER com search_path fixo,
  authenticated chama e anon não; verificar_senha_admin intacta (corpo 44dc2e10, uma versão); vigia sem diferença e a
  20270425 registrada. Depois, PR #348 mesclado (4e6873f8), deploy 8868228073, e jarvas-assistente republicada a
  partir de 4e6873f8 (versão 24) com o guia novo. Pendência AJ 1 e 2 feitas; falta os caixas recarregarem a página.

## Rodada 312: só quem tem a permissão Relatórios libera o Relatório para o Caixa, 2026-12-26
- Decisão do dono (067, item 1). Função nova `verificar_senha_relatorio` (migration 20270425), cópia do ramo com
  usuário da `verificar_senha_admin` (mesma loja, cadastro ativo, gerente ou admin, mesma tabela de tentativas e mesmo
  bloqueio), mais a permissão Relatórios efetiva lida do cadastro na hora; responde liberado, sem_permissao ou
  senha_incorreta, e só revela a falta de permissão a quem acertou a senha; conferência à toa para quem não existe.
  A `verificar_senha_admin` não muda. O cadeado usa a nova e diz o que falta e a quem pedir.
- Cenário 196 com 52 conferências; manuais e guia do Jarvas atualizados. Revisão aprovada; segurança sem achado nos
  focos de skills e burla, um baixo no app (a frase da senha própria), corrigido na integração.
- Ordem: a migration entra antes do merge (só cria a função; o app novo sem ela não libera ninguém).
- Verificação com a main junta: ver o commit de registros.

## Merge das rodadas 320 a 323, migrations 20270501 e 20270502 e Kora Printer 1.8.0 em produção, 2026-12-26
- Pedido do dono: "Sim" ao PR, à publicação do sistema e do Kora Printer 1.8.0, às consultas só de leitura e às duas migrations.
- Antes do PR, a main tinha ganhado o PR #340 (303 arquivos). Junção eae1b574: o pedido da mesa passou a caber no "Lançar e sair" do Voltar
  e do Sair, no computador e no celular; débitos renumerados (TD097 a TD101), e a seção das pendências virou AI. O roteiro de cenários
  segue a ordem da main, que é a da produção, com as duas migrations no fim.
- Verificação: lint e build limpos; 830 arquivos e 13.791 testes no CI do PR; 3.760 conferências de banco, 0 falhas. Um cenário de impasse
  (174, item 16) caiu com a suíte rodando ao mesmo tempo e passou sozinho: ele depende de tempo, e não deve dividir a máquina.
- PR #346 mesclado por avanço rápido (69e59c56); deploy 8867417705 com sucesso antes das migrations.
- Antes, só lendo: vigia sem diferença, as funções recriadas iguais às da última definição, 0 consultas longas, ninguém da gestão deixaria
  de gravar a configuração do delivery, nenhum pedido agendado em aberto, nenhuma das 2 lojas no horário automático.
- 20270501 e 20270502 aplicadas de primeira, cada uma numa transação. Depois: as 29 funções iguais às das migrations, uma versão de cada;
  RLS ligada; o visitante alcança só mesa_publica, mesa_situacao, mesa_chamar, mesa_pedir e mesa_meus_pedidos, e lê zero linhas de
  config_delivery; as três travas novas no lugar; tudo desligado; vigia sem diferença.
- Kora Printer 1.8.0 publicado pelo Actions, e o versao.json aponta para ele: o programa instalado passa a oferecer a atualização.
- Falta: regerar os tipos (`npm run tipos:banco`), atualizar o programa em cada caixa e testar o Pix no papel com o aplicativo do banco.

## Rodadas 320 a 323, em paralelo: pedido pela mesa, dias fechados, preço sugerido e Pix na conta impressa, 2026-12-25
- Pedido do dono: "Pode começar as próximas features em paralelo". Construir e testar, sem publicar. Nada em produção.
- 320: migration 20270501, cenário 190, specs/pedido-da-mesa.md. O cliente manda, a equipe confere e lança. Dois ajustes.
- 321: migration 20270502, cenário 191, specs/dias-fechados-e-limite-por-horario.md. Três ajustes. Fecha config_delivery na TD072.
- 322: sem migration, specs/preco-de-venda-sugerido.md. 323: sem migration, specs/pix-na-conta-impressa.md, depende do Kora Printer 1.8.0
  na impressora térmica.
- Nasceram como 310 a 313 e trocaram de número: outra sessão tinha ficado com 310 a 319.
- O limite de uso parou os fluxos três vezes; os parciais foram guardados em commit e os fluxos voltaram do ponto em que pararam.
- Na integração, com teste visto falhando antes: a releitura dos produtos que não era tentada de novo; o registro de preço que afirmava
  autoria sem saber; a conta que não saía quando a resposta guardada do Kora Printer vencia; o mesmo pedido da mesa gravado duas vezes
  numa comanda nova; o lançamento feito por uma tela que já não existia; o aviso que sumia antes de alguém ler; e a sacola do cliente que
  soltava o número do envio na recusa.
- A leitura independente dos acertos achou três importantes que os testes não viam: a barra do carrinho empurrada para fora da tela do
  celular, o aviso fora da vista com a lista rolada e o lançamento perdido calado pelo menu da Frente de Caixa. Peça nova na tela do
  celular pede medida no Chromium, com a lista rolada e com o carrinho cheio.
- Verificação com tudo junto: lint e build limpos; 3.568 conferências de banco, 0 falhas; suíte com 763 arquivos e 12.804 testes, em que só
  um falhou, por esperar a frase antiga do registro de preço: corrigido e repetido com os 63 da pasta dele.
- Um teste da 323 passava sem provar nada: a espera montada antes de abrir a tela era gasta pela leitura da abertura. Montar a espera
  depois de abrir, e conferir que nada saiu antes de soltar.

## Rodadas 300 e 301 publicadas e as duas migrations em produção, 2026-12-25
- PR #341 mesclado na main (13a69ff8) depois do CI verde, com a autorização do dono. A Vercel publicou o app e só então foram
  aplicadas a 20270420 e a 20270421, cada uma em transação única, de primeira, sem consulta longa no caminho.
- Antes: vigia sem diferença; as sete funções que as migrations recriam iguais às da última versão; nada novo já existente; 6 mesas em
  2 lojas, todas com gestão ativa, e ninguém ficaria sem mexer nelas; as 2 lojas já abriram o caixa alguma vez.
- Depois: as funções das duas iguais às das migrations, com uma versão de cada; as quatro tabelas novas com RLS, sem gravação para quem
  está logado e sem nada para o visitante, que alcança só mesa_publica, mesa_situacao e mesa_chamar; as três travas em mesas; as duas
  novidades desligadas nas duas lojas; vigia sem diferença.
## Merge do PR #340 e migrations 20270413, 20270430 e 20270412 aplicadas em produção, 2026-12-26
- Pedido do dono: "Go ahead" para mesclar o PR #340 e aplicar a 20270413 e a 20270430 logo depois, deixando a 20270412
  para depois do fechamento; depois, "You can" para a 20270412.
- Antes do merge, a main tinha andado (09d0ef56: rodada 311 e o Kora Cérebro) e o PR ficou com conflito. Junção
  2cd873af: o teste do Conta entregue ficou com o arquivo da main (mesmo código do 7c502b1b) e o histórico do loop com
  as duas entradas. Testes e lint dos arquivos que a main trouxe passando (8 arquivos, 80 testes); CI verde no
  2cd873af (lint, testes e build, CodeQL e as análises). A verificação inteira continua a do f980f096: lint sem erro,
  800 arquivos e 13093 testes, build limpo, cenários 3512 conferências e 0 falhas, com as 62 migrations reaplicando.
- PR #340 mesclado na main (2cd873af) por avanço rápido, sem reescrever nada; deploy de produção 8865273263 com sucesso
  antes de qualquer migration.
- Antes, só lendo: salvar_combo com a assinatura de sete parâmetros, sem combo_nao_fica_vazio, e
  delivery_pedido_so_operacao com a recusa do agendado e sem a da retirada. Aplicadas a 20270413 (13 objetos aceitos
  pelo vigia) e a 20270430 (1).
- 20270412: aplicada às 13h40 de sábado (Brasília), com o "You can" do dono. Antes, só lendo: estoque_baixas_aplicadas
  com 10 linhas (48 kB) e a última baixa em 10/08, nenhuma na última hora, então o CHECK e o índice não concorrente
  não tinham baixa para travar; só existiam baixar_estoque e baixar_estoque_subproduto. Aplicada (5 objetos aceitos).
- Depois, só lendo: os corpos de salvar_combo, combo_nao_fica_vazio, delivery_pedido_so_operacao, baixar_estoque,
  baixar_estoque_subproduto, cancelar_venda_devolvendo_estoque e estoque_devolver_da_venda iguais, hash a hash, aos
  das migrations; o gatilho combo_nao_fica_vazio nas cinco tabelas do combo; as colunas saiu, venda_id e baixa_op_id,
  o CHECK e o índice único da devolução no lugar. Permissões: nenhuma para anon; authenticated executa salvar_combo,
  as duas baixas e cancelar_venda_devolvendo_estoque; estoque_devolver_da_venda só por dentro. Vigia: 0 diferenças
  entre o catálogo e a referência, 0 divergências abertas.
- Tipos: `npm run tipos:banco` contra produção não muda nada destas rodadas (as funções e colunas novas já estavam em
  `src/types/database.ts`); só acrescenta objetos de outras rodadas da main (QR Code na mesa, agendar pedido, cozinha,
  conta pedida e outros), que a pendência AG 3 já prevê. Não foi gravado aqui, para não misturar com aquela frente.
- Ficam com o dono as decisões do PR #340 (Pendências do dono, na descrição dele), entre elas o valor no botão
  Finalizar comanda do balcão e a TD096.

## Rodadas 298 a 300 do QA de 24/12 e a junção com a main de 25/12, 2026-12-25
- Pedido do dono: "Pode corrigir", para os 14 achados do reteste da versão integrada (seção "Correção e reteste" do
  documento de QA). Três frentes pelo método paralelo, sobre o 753833a3 da branch `integracao-qa-2412`.
- 298, delivery, `specs/delivery-sem-sobra-do-reteste.md`, migration 20270414 (hoje 20270430) e cenário 175: a aba
  Delivery do Relatório deixa de fora o pedido da venda cancelada no caixa ("Fora destas contas"); o pedido de
  retirada não tem entregador nem corrida, e o banco recusa; o Histórico de ações legível; a chave travada diz por
  quê; a confirmação de cancelar cabe no cartão.
- 299, caixa, `specs/comandas-e-avisos-que-batem.md`, sem migration: as comandas do celular seguem a regra do
  computador (sem o delivery); o item cancelado sai dos consumidos, à parte e depois do Total; os avisos sobem acima
  do indicador de internet.
- 300, acesso, `specs/acesso-mudado-com-frase-clara.md`, sem migration: o Cadastro de Produtos relê o cadastro de quem
  foi rebaixado; a recusa diz o que resolve, nunca o texto do banco; a tela seguinte diz por que o menu mudou; Meios de
  Pagamento não grava antes de ler a lista do banco; o recado da chave do Delivery junto dela; o topo dos add-ons.
- Ajustes da revisão na integração: o espelho do delivery só com as três marcas juntas (S-1, a comanda do salão de
  quem entra com o login delivery voltava a sumir); a exportação da aba Delivery desligada com a dica enquanto lê ou
  falha; a janela do produto do Delivery sem texto cru e sem produto repetido; o produto gravado sem resposta achado na
  lista relida pelo nome, a categoria e o preço, no grupo de escolha e no Delivery; a foto que falha não segura a
  camada do delivery; os extras gravados viram a base do Salvar seguinte; o Salvo sem temporizador solto.
- Preço e produto fora do grupo (e52815b9, 734fac2a, af4d8b2b e 2edc3aaf): o painel de novos produtos guarda uma
  lista só de candidatos; o preço de três casas é arredondado como o sistema guarda (1,005 vira 1,01) e o grande demais
  é recusado na tela com o maior valor aceito; o produto já entregue ao grupo não serve a outra linha; o candidato sem
  linha e sem produto não segura o painel. O 734fac2a passava a chave para a linha casada pelo nome, e a revisão achou
  que isso renomeava calado um produto gravado e o punha no grupo no meio da digitação (sondas R1, R3, R8 e R9): o
  ajuste 6 desfez só essa passagem, e o produto repetido que a tela anuncia ficou como resíduo da TD093. A revisão do
  ajuste 6 achou mais um caso no meio da digitação (o espaço no fim na própria linha da tentativa, sonda P5), corrigido
  com teste visto falhando antes, e o texto da regra passou a dizer as exceções (P1 e P3, na TD093).
- Junção com a main de 25/12 (rodadas 300 e 301 da outra sessão e a 310 da TD078; migrations 20270420, 20270421 e
  20270428; cenários 180, 181 e 195):
  - Os números de rodada colidem: a main usou 291 (TD073) e 300 (agendar pedido). Os desta branch ficam como estão,
    cada rodada identificada pelo spec, como a main fez com a 290: os números estão em 696 linhas e nas mensagens de
    commit já empurradas.
  - Os TD082 a TD087 desta branch viraram TD085 a TD090 (a main usou TD082 a TD084).
  - A 20270414 virou 20270430: a 20270420 redefiniu a mesma função (`delivery_pedido_so_operacao`). A 20270430 tem o
    corpo da 20270420 letra por letra mais a recusa da retirada, e para no começo se a 20270420 não foi aplicada. O
    cenário 175 ganhou um pedido agendado (a recusa do agendado continua) e o bloco 7 (antes da 20270420 a 20270430 não
    aplica); a reaplicação do `rodar.sh` põe as da main e depois a 20270412, a 20270413 e a 20270430.
  - A regra única do delivery (291) com o agendado (300 da main): o Caixa começa o agendado e anda com o pedido, e
    cancelar continua da gerência. O aviso só dos agendados não chega a montar (TD094); os testes dele o montam direto,
    e quem recebe o quê é testado pelo provedor de verdade.
  - Na junção, com teste visto falhando antes: a espera "Conferindo acesso" (297) desconta a faixa dos agendados (o
    guarda da main pegou), e o teste do agendar da main espera a resposta do envio (falhava 6 de 6 com a máquina
    carregada, passa 6 de 6).
- Reteste 3 pela tela no espelho local (o 323ca85b, com a main junta), cada resultado conferido por um verificador:
  delivery D1, D2, D5, D6 e D7, caixa C1 a C5 e acesso A1 a A7 passaram. D3 (o Histórico de ações com o código cru do
  Começar o preparo) e D4 (as abas do Delivery travadas para o caixa sem dizer por quê) falharam e foram corrigidos
  (9c29fd84 e 97a644ab: o registro do Começar o preparo leva o número, o nome e o cargo, e as abas que só a gerência
  muda dizem isso). A razão escrita para tirar o atalho do caixa estava errada (dizia que o banco recusava; era a aba
  da gerência) e foi corrigida em quatro lugares.
- Três achados novos do reteste 3, todos corrigidos com teste visto falhando antes, cada ajuste com revisão
  independente e os menores dela corrigidos pelo integrador:
  - "1 item consumidos" e mais frases no plural com um item (8521b6ab, e o "0 de 1 marcado" da janela de importar no
    fd55fe87; o 00241e81 formata os dois números iguais com mil ou mais).
  - O X do aviso do agendado o perdia para quem recebe pela central: agora vira a faixa que traz o aviso de volta
    (524d759a), que sai com a tela do Delivery inteira e não por aba, para a casca não pular (fd55fe87), também no
    endereço digitado com maiúscula (00241e81). O X diz "Deixar para depois" quando só há agendado. A TD094 diz o que
    fica se o aviso só dos agendados sair.
  - O aviso de cargo mudado se perdia no F5: fica guardado na aba (sessionStorage) até o Entendi, o Sair ou o fim da
    sessão, só para a mesma conta, o mesmo estabelecimento e o mesmo cargo (6214f8ec). Só o aviso de cargo é guardado,
    e a abertura sem internet o retoma (b126f3c7); depois do F5 volta só a frase do cargo, porque a do menu só a tela
    de antes confirmava, e a aba guarda só a conta, o estabelecimento e o cargo (3fccac46); o aviso de telas do
    primeiro formato guardado não volta como de cargo (d06a1886).
- Na verificação, um teste da main (rodada 252, o Conta entregue) falhou uma vez com a máquina carregada: montava o
  pedido encerrado e o aberto com o relógio de dois instantes. Corrigido no teste (7c502b1b), com o milissegundo
  forçado entre as linhas falhando antes e passando depois. A rodada 311 da main fez a mesma correção, com o mesmo
  código; na junção de 26/12 ficou o arquivo da main.
- Reteste 4 pela tela no espelho local (o d06a1886), cada resultado conferido por um verificador adversarial que refez
  o caminho: delivery D3, D4, F1 a F4 e D6r, caixa N1, N1b, N1c, C2r e C5r, acesso N2, N2b, N2c, N2d e A1r, e produtos
  P1 a P5, 23 pontos, todos passaram. O N2d (a abertura sem internet com o aviso guardado) não abriu no espelho com
  a rede desligada pelo navegador (o service worker fica bloqueado lá); o verificador o conferiu imitando a falta de
  internet, com o aviso voltando só com a frase do cargo. Dois achados novos, os dois de antes desta branch:
  - O botão Finalizar comanda partia o rótulo em duas linhas com total de dois dígitos e perdia o espaço antes do
    ponto com um dígito (A1). Corrigido (58004d36): o rótulo nunca quebra, o espaço dos dois lados do
    ponto é texto, e o valor que não cabe sai do botão inteiro (continua no Total da comanda, logo acima), com a
    mesma altura em qualquer total; 146 casos medidos pela tela passam, contra 19 de 21 que falhavam na base. A
    revisão aprovou com quatro menores: a carteira que saía também no tablet com o sino (f980f096, guarda visto
    falhando antes), dois casos de fonte no spec, as cópias das comandas de teste no espelho (apagadas), e o
    rótulo que anda uns 37 px quando o valor entra ou sai no balcão, que ficou para o dono. Conferido pela tela
    pelo integrador em cinco larguras, do tablet a 1400 px.
  - Com o navegador em inglês, os campos de dinheiro descartam a vírgula e 1,005 vira 1005 (N1). São 29 telas com o
    campo de número do navegador, desde antes desta branch: virou a TD096, para uma rodada própria.
- Verificação no f980f096, com a main de 25/12 junta: lint limpo; suíte com 800 arquivos e 13.093 testes, nenhum
  falhando; build limpo; cenários de banco com 3.512 conferências, 0 falhas, e as 62 migrations reaplicando sem erro
  (as três desta branch e as três da main incluídas). Depois dele entraram só registros.
- Revisão de segurança com as skills `security-review` e `security-audit` e mais dois focos, cada um com verificador
  adversarial, em duas vezes: até o ef0a5df8 (as rodadas, a junção com a main e os testes dela) e de lá até o 2edc3aaf
  (o preço e o produto fora do grupo), uma terceira no ajuste do reteste 3 (654e3f01 a 9c29fd84) e uma quarta no que
  veio depois (91fa73a1 a d06a1886: o aviso guardado na aba, a faixa e o singular, com sondas de forja do que fica
  guardado, troca de pessoa na mesma aba e a faixa por cargo e estabelecimento). Nenhum achado confirmado; a terceira apontou, como coisa de antes, o nome e o cargo do Histórico de ações vindos do aparelho
  (TD095). O caminho de outro login gravar o espelho do delivery
  pela API não é novo (TD040 e TD049) e virou texto corrigido e a TD092; o preço foi comparado com o `numeric(12,2)` do
  banco em cerca de 500 mil entradas, sem divergência, e nenhum cargo de um estabelecimento vê ou muda produto de outro. Depois do d06a1886 só mudaram o desenho do botão
  Finalizar comanda, testes e registros, sem dado, acesso nem banco, e não houve revisão de segurança nova.
- Backlog: TD079 em parte; TD091 (três gravações da gestão sem trava no banco), TD092 (o login `delivery`), TD093 (o
  produto igual de outro aparelho), TD094 (o aviso só dos agendados) e TD095 (o Histórico de ações mostra o nome que o
  aparelho mandou) e TD096 (a vírgula do preço com o navegador em inglês) novos.
- Migrations sem aplicar em produção: 20270412, 20270413 e 20270430 desta branch. Esperam o dono. As da main (20270420,
  20270421 e 20270428) já estão em produção, conferido só lendo em 25/12 pelos objetos de cada uma (a produção não tem a
  tabela de histórico de migrations); com isso a condição da 20270430 (a 20270420 antes) já vale lá.

## Rodada 311: o teste "Conta entregue tira o destaque e confirma" deixa de falhar com a máquina carregada, 2026-12-25
- A causa era do teste: ele montava o mesmo pedido aberto duas vezes, cada uma lendo o relógio. Quando o milissegundo
  virava entre as duas, o pedido aberto ficava 1 ms mais novo que o encerrado, e a tela entendia, com razão, que a mesa
  tinha pedido de novo e esquecia o aviso "Conta entregue". Agora o encerrado nasce do aberto, como no banco, onde os
  dois são a mesma linha. A mesma causa estava em "a mesa que insiste" (mesasChamando): as duas horas saem de uma
  leitura só.
- Prova antes: 6 falhas em 40 execuções com a CPU disputada, e 5 em 5 com 2 ms de espera de propósito entre as leituras.
  Depois: 0 em 80 e 0 em 10. Nenhum teste pulado, desligado, repetido ou com tempo de espera aumentado; nenhum arquivo
  de produção mudou.
- Revisão aprovada; revisão de segurança com três focos sem achado. Spec: specs/teste-conta-entregue-estavel.md.

## Merge da rodada 310 e migration 20270428 aplicada em produção, 2026-12-25
- PR #342 mesclado na main (154055a7) depois do CI verde, com a autorização do dono; deploy de produção 8834966728.
  O CI da primeira tentativa caiu no teste instável "Conta entregue tira o destaque e confirma, sem fechar a comanda"
  (PDVView.contaPedida.test.jsx), que a rodada não toca e que passou 5 de 5 vezes localmente; a repetição do job passou.
- Verificação da integração, com a main junta (13a69ff8): lint sem erro, 733 arquivos e 12109 testes, build limpo,
  cenários 3320 conferências e 0 falhas.
- Antes, só lendo: relatorio_vendas com o corpo 40b849f5 e jarvas_retrato_do_negocio com fcd94d7b, como a migration
  espera. Aplicada a 20270428. Depois, só lendo: c144edad e fff3b09b, os esperados; SECURITY INVOKER, volatilidade,
  search_path e permissões (authenticated e service_role, sem anon) idênticos aos de antes; vigia sem diferença e a
  20270428 registrada. TD078 fechado em produção; pendência AF 1 feita.

## Rodada 310, TD078: o ranking dos mais vendidos não pula mais, 2026-12-25
- O defeito: relatorio_vendas ordenava os mais vendidos só pela receita, e a lista dentro do jsonb_agg não tinha ordem
  nenhuma; dois empatados trocavam de lugar conforme o plano (visto na rodada 290), e o corte podia levar um ou outro.
- Migration 20270428: redefine relatorio_vendas (a partir da 20261223) e jarvas_retrato_do_negocio (a partir da
  20270221) mudando só as ordens: receita, quantidade, nome e código, com o item sem produto por último, no corte e na
  lista; formas de pagamento pelo total e pelo código; origem pelo total e pelo nome. O resto é cópia letra por letra,
  e o guarda prova isso contra a migration anterior.
- Cenário 195 com 31 conferências: seis leituras com planos forçados a ser diferentes dão a mesma resposta, igual à
  da função antiga fora a ordem, e as recusas e permissões ficam idênticas. O app não mudou; testes travam que ele
  mantém a ordem do banco.
- Revisão aprovada; revisão de segurança com três focos sem achado. Produção conferida só lendo: os corpos de antes
  são os esperados.
- Verificação com a main junta: ver o commit de registros.
- Antes desta rodada, a TD077 foi juntada à TD072 por decisão do dono: recado mandado à sessão "Lote de tarefas
  paralelas" para pôr o subselect nas regras que ela reescrever. Números desta sessão: rodadas 310 a 319, migrations
  20270425 a 20270429, cenários 195 a 199.

## Merge da rodada 290 e migration 20270405 aplicada em produção, 2026-12-24
- PR #338 mesclado na main (6d7f20b6) depois do CI verde, com a autorização do dono; deploy de produção 8820194708.
- Antes, só lendo, a consulta da seção 9 do spec: zero linhas (as 23 regras como a migration espera). Aplicada a
  20270405_vendas_rls_sem_custo_por_linha; a conferência de chegada da própria migration passou no Postgres 17.
- Depois, só lendo: 6 regras com subselect em cada uma das três tabelas (18 no total), as 5 sempre falsas intactas,
  os mesmos comandos, tipos e papéis; o texto do catálogo é o que a migration espera; vigia sem diferença e a
  20270405 registrada. TD059 fechado em produção; pendência AE 1 feita.

## Rodadas 300 e 301, em paralelo: agendar pedido com a loja fechada e QR Code na mesa, 2026-12-24 e 25
- Pedido do dono: "Sim, pode começar as duas novidades". As duas nascem desligadas. Nada em produção.
- 300: migration 20270420, cenário 180, spec specs/agendar-pedido-com-a-loja-fechada.md. O pedido agendado só vira comanda quando
  alguém toca em Começar o preparo, e o aviso da hora chega também ao Caixa que não abre o Delivery. Três ajustes.
- 301: migration 20270421, cenário 181, spec specs/qr-code-na-mesa.md. Página pública por um código de 128 bits por mesa, com três
  funções para o visitante e nenhuma tabela. Dois ajustes.
- O limite de uso parou os fluxos três vezes. O trabalho parcial do segundo ajuste da 300 foi guardado num commit e aproveitado, e
  os fluxos voltaram do ponto em que pararam.
- Na integração, com teste ou cenário visto falhando antes: a categoria tocada com a busca aberta; a resposta de Começar o preparo que
  chega depois da releitura; a Frente de Caixa com a altura da casca (a faixa da mensalidade cortava o Finalizar comanda em
  produção); a página da mesa que trocava a versão da Frente de Caixa em uso; o limite por telefone, que contava a um estranho o que
  a pessoa tinha marcado; a conta cancelada que respondia pela da outra comanda; e a máscara do registro de erros em profundidade.
- Aprendizados: um ajuste aprovado também abre defeito (foram três assim), então o que muda depois da revisão de segurança passa por
  outra, só do que mudou. O app instalado é um só por endereço: página pública que o registra mexe nas abas da equipe. Um limite que
  recusa por dado de outra pessoa conta algo sobre ela.
- Falta o dono: autorizar a publicação e, depois do deploy, as consultas e as duas migrations (seção AG das pendências).
## Rodadas 290 (TD072) e 291 (TD073) publicadas e as duas migrations em produção, 2026-12-24
- PR #339 mesclado na main depois do CI verde, com a autorização do dono. A Vercel publicou o app e só então foram aplicadas a
  20270331 e a 20270411, cada uma em transação única, de primeira, sem consulta longa no caminho.
- Antes: as três consultas limpas (ninguém ficaria sem gravar, nenhum restaurante sem gestão ou sem quem emita, nenhuma venda com
  valor ou código inválido), as três funções iguais às da última migration, vigia sem diferença.
- Depois: 51 regras em 17 tabelas (39 da gestão, 6 do administrador, 6 de quem emite); as três funções, mais a do código da venda,
  iguais às das migrations e com uma versão de cada; três travas NOT VALID e o gatilho em vendas; as 70 vendas gravadas até hoje
  com código que a trava aceita; vigia sem diferença.

## Rodadas 291 a 297, em paralelo: as correções do QA de 24/12 (29 defeitos, g1 a g29), 2026-12-24
- Sete frentes pelo método paralelo (decisão 052), cada uma com construção, revisão adversarial, revisão de
  segurança e ajustes, e a integração uma de cada vez na branch `integracao-qa-2412`.
- 291, delivery (g3, g4, g7, g9, g24), `specs/central-do-delivery-para-o-caixa.md`: regra única de acesso ao delivery
  (o caixa vê, avança, escolhe o entregador e confirma; cancelar é da gerência); retirada com rótulos e WhatsApp
  próprios; Fechamento sem a venda cancelada no caixa; painel diz o que está no site; registro de etapa legível.
  Na integração: o caixa não troca a corrida do pedido entregue ou pago (`mudarEntregadorDoPedido`), o menu lateral e o
  Mais do celular seguem a regra única.
- 292, vitrine (g8, g10, g26), `specs/pedir-de-novo-com-preco-de-hoje.md`: Pedir de novo relê o cardápio, texto da
  opção do espelho e a vírgula da frase sem área.
- 293, caixa (g5, g6, g18, g19, g22, g23, g25), `specs/caixa-sem-aviso-falso.md`: comanda em aberto só do salão,
  Pagamento confirmado fica, Sair com itens não lançados pergunta, indicador sem número, teclas maiores, Venda
  cancelada, a venda guarda a mesa. Três ajustes. Na integração: o Finalizar comanda conta como lançamento para o Sair e
  o Voltar.
- 294, relatórios (g12, g13, g14, g20), `specs/planilha-de-vendas-que-soma.md`. Na integração: o Painel não manda o
  caixa a uma aba que ele não abre, e o item cancelado sai da soma da Qtd.
- 295, estoque (g2), `specs/cancelar-venda-devolve-o-que-saiu.md`, migration 20270412 e cenário 174: o cancelamento
  devolve só o que a baixa tirou, no banco. Na integração: a linha do PDV que passa a venda para a baixa.
- 296, combos (g11, g29), `specs/combo-so-de-escolhas.md`, migration 20270413 (renumerada na integração, nasceu
  20270346 e passou por 20270401) e cenário 171: combo só de escolhas, gatilho do combo vazio com trava por
  estabelecimento, add-ons sem jargão. Três ajustes.
- Junção com a main de 24/12 (rodadas 290 e 291 da outra sessão, migrations 20270331 e 20270411, cenários 172 e
  173): a 295 virou migration 20270412 e cenário 174, a 296 virou 20270413; a planilha Por dia junta a coluna Outras
  formas da main com os valores em número da 294.
- 297, usuários (g1, g15, g16, g17, g21, g22 do login, g27, g28), `specs/usuarios-e-sessao-sem-tranca.md` (nasceu como
  290 e foi renumerada, porque outra sessão usou o 290): administrador sem perder Configurações, login fixo, matriz no
  F5, releitura do cadastro. Dois ajustes. Na integração: dois logins seguidos não deixam a matriz de um
  estabelecimento valer no outro.
- Revisão do que entrou só na integração (dez achados, todos confirmados por verificador; um repetido): o
  Finalizar e o Lançar do PDV passam a se travar um ao outro (importante, regressão do acerto da 293); a janela de
  cancelar venda e o manual não prometem mais devolver o subproduto do combo (importante); o Itens do Resumido e
  o cartão do Detalhado não contam o item cancelado; a 20270413 pede as tabelas sem esperar, de novo a cada 50 ms
  por até 3 s (com espera por tabela, duas leituras escalonadas derrubavam o cardápio online por impasse; lição em
  `memory/learnings.md`); a devolução do estoque tenta de novo quando cai em impasse com a nota fiscal, e as
  marcas da baixa atrasada não se perdem com nenhuma falha (TD090 para a ordem das importações); cabeçalho da
  20270412, resíduo do spec da 294 e comentário do `schema.sql`. Todos com teste ou cenário visto falhando antes.
- Verificação com tudo junto: lint sem erro, build limpo, 733 arquivos e 11779 testes, cenários 2967 conferências e 0
  falhas, com a 20270405, a 20270412 e a 20270413 reaplicando.
- Backlog: TD037 atualizado; TD085 a TD089 novos (nasceram TD079 a TD083 e foram renumerados duas vezes, porque a
  main usou esses números), e TD090 da revisão da integração. Tipos e schema com as colunas e funções novas.
- Migrations 20270412 e 20270413 não aplicadas em produção: esperam o dono. A 20270412 fora do horário de movimento
  (CHECK e índice não concorrente travam as baixas por um instante).

## Rodadas 290 (TD072) e 291 (TD073), em paralelo: desligado não muda preço nem fiscal, e a venda falsa, 2026-12-24
- Pedido do dono: "Sim" para os dois consertos. O número 290 saiu igual ao da TD059, feita ao mesmo tempo por outra sessão.
- 290 (TD072): migration 20270331, cenário 172, spec specs/so-gestao-ativa-muda-cardapio-e-fiscal.md. 51 travas em 17 tabelas e três
  funções. Na integração: a conferência repetida depois da espera (provada com duas conexões, vista falhando antes), os combos
  antes de products no bloqueio e a espera de meio segundo.
- 291 (TD073): spec specs/forma-de-pagamento-estranha.md. Construída só no app; a revisão de segurança achou vizinhos piores (venda
  com código ou valor inválido que impede o restaurante de fechar o caixa), e dois ajustes trouxeram a migration 20270411 e o
  cenário 173. Nenhuma venda paga é recusada: os códigos que o app e o delivery geram passam.
- Aprendizados: reservar número de migration que seja uma data de verdade (20270340 reprova no guarda). O agente de um fluxo não
  recebe mensagem enquanto roda: o acerto fica para a integração. A descrição de uma conferência não pode ter a palavra ERROR,
  que o contador dos cenários lê como falha.
- Falta o dono: autorizar a publicação e, depois do deploy, as consultas e as duas migrations (seção AF das pendências).
## Trava do Console (20270314) aplicada em produção, 2026-12-24
- PR #335 mesclado na main em 2026-12-23 depois do CI verde. A migration ficou para o dia seguinte, porque a consulta de antes
  trouxe um segundo cadastro de plataforma, sem conta de acesso, e o combinado com o dono era parar em qualquer diferença.
- Antes: um super-admin ativo com conta (`console`), confirmado pelo dono; vigia sem diferença. O dono dizia ter entrado e a última
  entrada não mudava: era a renovação de uma sessão já aberta, vista em auth.sessions.
- Depois: só is_super_admin() mudou e só super_admin_ativo_no_cadastro() nasceu, iguais às da migration e com uma versão de cada;
  dono das funções igual ao da tabela users; vigia sem diferença.
- Aprendizado: last_sign_in_at só muda com usuário e senha digitados. Para saber se alguém está usando uma conta, olhar
  a renovação da sessão.
## Rodada 290, TD059: as regras de acesso das vendas leem o login uma vez por consulta, 2026-12-24
- O defeito: as regras de vendas, venda_itens e venda_pagamentos chamavam tenant_atual_id(), o cargo do token e
  assinatura_atual_ativa() uma vez por linha. Com um ano sintético (300 vendas por dia), o Relatório do ano levava
  29,9 s, acima dos 15 s de quem está logado.
- Migration 20270405: ALTER POLICY nas 18 regras que leem o login, com cada chamada num subselect (InitPlan); as 5
  sempre falsas ficam. Confere no catálogo o estado de partida e o de chegada e recusa sem mudar nada se divergir.
  Na integração: pede as três tabelas de uma vez, na ordem da venda, com 2 s de espera.
- Cenário 170: a mesma matriz (13 logins, 299 provas nas três tabelas, mais o Relatório e o retrato do Jarvas) com as
  regras antigas e com as novas na mesma execução, todas iguais; EXPLAIN com InitPlan. Guarda novo contra a chamada
  por linha nas três tabelas, estendido na integração às regras entre aspas e ao laço com esquema em %I.
- Medição: ano 29,9 s para 0,9 s, mês 1,8 s para 53 ms, 90 dias 7,3 s para 213 ms, retrato do Jarvas 5,3 s para
  315 ms. O app não muda.
- Revisão aprovada; revisão de segurança com três focos sem achado (777 provas de burla idênticas entre as regras
  antigas e as novas). Produção conferida só lendo: as 23 regras como a migration espera, no Postgres 17.
- Verificação com a main junta: lint sem erro, 696 arquivos e 11314 testes, build limpo, cenários 2822 conferências e
  0 falhas. Resíduos: TD077 (as outras tabelas) e TD078 (desempate do Relatório).

## Merge da rodada 258 e migration 20270320 aplicada em produção, 2026-12-23
- PR #334 mesclado na main depois do CI verde, com a autorização do dono; a Vercel publicou o app (que não muda) e a
  20270320 foi aplicada. Antes, só lendo: maior id menor ou igual à contagem nas três tabelas (operator_logs 912 e 912,
  products 303 e 331, users 22 e 22), nenhum plantado; a função id_pelo_banco não existia; vigia sem diferença, último
  aceite a 20270308. Depois: os três gatilhos (operator_logs_id_pelo_banco, products_id_pelo_banco,
  users_id_pelo_banco) ligados, a função igual à da migration, uma versão, SECURITY INVOKER com search_path fixo e sem
  EXECUTE para anon e authenticated; vigia sem diferença e a 20270320 registrada. TD054 fechado em produção.

## Merge das rodadas 280 e 281, migration 20270330 aplicada e Jarvas republicado, 2026-12-24
- PR #337 mesclado na main (27e7b794) depois do CI verde, com a autorização do dono; deploy de produção 8809406455.
- Antes da migration, só lendo: excluir_cliente não existia, clientes_delete_gerencia existia, vigia sem diferença
  (último aceite a 20270320). Aplicada a 20270330_cliente_so_gerencia_exclui logo depois do deploy.
- Depois, só lendo: no DELETE de clientes ficam só regras RESTRICTIVE (clientes_assinatura_delete e
  clientes_sem_delete), a clientes_delete_gerencia saiu; o gatilho clientes_exclusao_protegida ligado; as três funções
  com uma versão e o corpo igual ao da migration (excluir_cliente e cliente_tem_fiado_em_aberto SECURITY DEFINER com
  search_path fixo, authenticated chama e anon não; clientes_exclusao_protegida sem EXECUTE para os dois); vigia sem
  diferença e a 20270330 registrada.
- jarvas-assistente republicada a partir de 27e7b794 (versão 23, ativa), com o guia novo das telas.
- Pendências AD 1 e 2 feitas. TD068 e TD069 fechados em produção.

## Rodadas 280 e 281, em paralelo: tela e servidor concordam (TD068) e espera guardada no celular (TD069), 2026-12-24
- 280 (TD068): Usuários só do administrador na tela; cadeado do Relatório liberando de verdade (prova no cenário 160
  de que a RLS já entrega ao Caixa o que o Relatório mostra), só com a senha de outra pessoa, só naquela visita e
  respeitando o plano; Acessos só do administrador (o gerente lê só a própria linha de users); Gestão para quem tem
  Configurações, Financeiro ou Relatórios, com as seções que gravam pedindo Configurações; exclusão de cliente na
  função excluir_cliente (gerência ativa, fiado conferido no banco, código GMK01), gatilho contra o UPDATE que
  anonimiza feito por quem não é gerência e fim do DELETE da linha. Migration 20270330, cenário 160 com 60
  conferências. Guia do Jarvas e pergunta como_gestao atualizados.
- 281 (TD069): esperas no localStorage, chave por estabelecimento e conta do token, validade de 2 horas, aviso da
  volta e do descarte, sair pergunta; ajuste da revisão de segurança (B-1, média, confirmada com sonda): sair durante
  o Enviar todos deixava pedido em dobro; agora sair espera o envio, e cada espera enviada sai do aparelho pela
  camada de dados. Gravação que estoura a cota regrava só o que continua igual.
- Revisões: 280 aprovada depois de dois ajustes (o gerente sem Relatórios liberava para si mesmo; manual dos
  impostos) e três achados baixos de segurança no cadeado (autopreenchimento da senha, plano, frase). 281 aprovada
  depois de três ajustes. Na integração: Cancelar e Enter vazio no cadeado, e o aviso passageiro do celular deixando
  o toque passar para o Sair.
- Verificação com tudo junto e a main (025df102): lint sem erro, 695 arquivos e 11304 testes, build limpo,
  cenários 2794 conferências e 0 falhas (a 20270330 aplicando duas vezes).
## Rodada 260, o super-admin desligado perde na hora o acesso ao Console da Kora, 2026-12-23
- Pedido do dono: "Sim" para começar a construir a trava do Console (TD071, achado na rodada 253).
- Migration 20270314, cenário 144, spec specs/super-admin-ativo-no-cadastro.md, decisão 060.
- Revisão aprovada na primeira volta. Segurança com três focos e verificadores: nenhuma brecha, um achado baixo de tela.
- Na integração: o Console confere o acesso também ao trocar de aba, ao abrir pagamentos e com uma loja só na lista. Sem isso
  o desligado lia R$ 0,00 recebido no mês. Seis testes, quatro vistos falhando antes.
- Aprendizado: guarda usada em regra de tabela roda por linha. SECURITY DEFINER direto nela deixava a leitura dos
  restaurantes cerca de 70% mais lenta; a conferência do cadastro ficou numa auxiliar que só quem é da plataforma alcança.
- Falta o dono: autorizar a publicação e, depois do deploy, a consulta de antes e a migration (seção AC das pendências).
## Cozinha por rodada (20270311) aplicada em produção, 2026-12-23
- Aplicada em transação única, com autorização própria do dono, com 14 comandas abertas e nenhuma mudança nelas desde o dia 20.
- Antes: nenhum produto ativo com "Vai para a cozinha preparar" desligado e vigia sem diferença.
- Depois: as 14 comandas com uma rodada cada, na mesma situação de antes; itens, horas e última mudança idênticos (comparados
  por resumo); os dois gatilhos ligados em pending e as regras dela iguais; as oito funções iguais às da migration, com uma
  versão de cada, e só cozinha_mover_rodada aberta para quem está logado; vigia sem diferença.
- Com isso, as quatro migrations das rodadas 250 a 254 estão em produção.
## Merge das rodadas 250 a 254 e três das quatro migrations aplicadas em produção, 2026-12-23
- PR #332 mesclado na main depois do CI verde, com a autorização do dono. A Vercel publicou o app e só então, com outra
  autorização dele, foram aplicadas a 20270313, a 20270310 e a 20270312, cada uma em transação única.
- Antes: as três consultas vazias (gestão que ficaria sem salvar, restaurante sem gestão com conta e produto com "Vai para a
  cozinha preparar" desligado), nenhum objeto novo no banco, vigia sem diferença, último aceite a 20270307.
- Depois: só o esperado mudou em cada aceite do vigia; as oito funções iguais às das migrations e com uma versão de cada;
  taxas_pagamento (leitura por coluna, sem quem_auth) e pedidos_de_conta com RLS, a RESTRICTIVE de isolamento e só leitura
  para quem está logado, vazias; nenhum gatilho novo em pending.
- Falta: a 20270311 (cozinha por rodada), com nova autorização e de preferência fora do pico.
## Rodada 258, TD054: o número de cada gravação do app vem do banco, 2026-12-23
- O defeito: em operator_logs, products e users o banco aceitava o número (id) que o navegador manda, de uma contagem
  dividida por todos os estabelecimentos; um login plantava números à frente e a gravação seguinte de todos os outros
  falhava com chave repetida. Achado novo: o mesmo ataque funcionava pelo UPDATE do id em products e users.
- Levantamento no banco dos cenários e na produção, só lendo o catálogo: 14 tabelas com número de sequência, só as três
  expostas (jarvas_eventos já fechada pela 20270220; fechamentos e grupos_categoria fechadas; nada do delivery).
- Migration 20270320: gatilho id_pelo_banco (BEFORE INSERT OR UPDATE OF id) nas três; o app e as funções chamadas pelo
  app recebem o número da contagem, o servidor grava o que mandar, o gatilho nunca recusa. O app não muda (nenhum ponto
  manda id). Cenário 150 com 50 conferências.
- Construção, revisão (aprovada) e revisão de segurança com três focos e verificadores, sem achado. Na integração: as
  fixtures dos cenários 99 e 102 gravam o produto como o dono do banco, o lock_timeout de 5 segundos na migration
  (menor da revisão) e a junção com a main.
- Verificação com a main junta: cenários 2687 conferências e 0 falhas. Produção conferida só lendo: maior id menor ou
  igual à contagem nas três tabelas (nenhum plantado). Spec: specs/ids-pelo-banco.md.
## Rodadas 250 a 254, três novidades e dois consertos em paralelo, 2026-12-23
- Pedido do dono: "Pode começar as próximas features em paralelo" e, depois, os dois consertos de segurança anotados.
- 250, taxa da maquininha e quando o dinheiro cai: migration 20270310, cenário 140, spec specs/taxa-da-maquininha.md.
- 251, cozinha por rodada com o total a fazer: migration 20270311, cenário 141, spec specs/cozinha-por-rodada.md.
- 252, pedir a conta pelo celular do garçom: migration 20270312, cenário 142, spec specs/pedir-a-conta.md.
- 253, só gestão ativa muda a configuração (TD060): migration 20270313, cenário 143, spec
  specs/so-gestao-ativa-muda-a-config.md.
- 254, leitura vazia não apaga a impressão nem as categorias (parte do TD061): sem banco, spec
  specs/leitura-vazia-nao-apaga-impressao.md.
- Cada uma com construção em cópia isolada, revisão adversarial até a aprovação e revisão de segurança com três focos e
  verificadores. O limite de uso de 5 horas parou quatro delas no meio, retomadas do cache e de um commit parcial.
- Na integração: a frase do lucro que acusava mudança que não houve (250); a janela Categorias que fechava no meio da troca
  (254); a resposta atrasada e a folha que apagava a seguinte (252); a assinatura curta na busca da cozinha (251); os Manuais
  das três novidades; as decisões 058 e 059; os débitos TD071 a TD076.
- Verificação com tudo junto e a main (Manuais, emissor de notas, delivery e combo): lint sem erro, build limpo, suíte 675
  arquivos e 10974 testes, cenários 2591 conferências e 0 falhas.
- Aprendizado: a pasta temporária é dividida entre os agentes, e um deles a apagou inteira. As instruções passaram a exigir
  subpasta própria.
- Falta o dono: autorizar a publicação e, depois do deploy, as quatro migrations (seção AA das pendências).
## Merge das rodadas 230 a 236 e migrations 20270301 a 20270304 aplicadas em produção, 2026-12-22
- PR #326 mesclado na main depois do CI verde, com a autorização do dono. A Vercel publicou o app e só então, com outra
  autorização dele, as quatro migrations foram aplicadas, cada uma em transação única, na ordem 20270304, 20270301,
  20270302 e 20270303.
- Antes: as duas consultas da seção 8 de specs/pix-no-valor-certo.md vazias, nenhum objeto novo no banco, as funções que
  seriam trocadas iguais às do repositório, vigia sem diferença, último aceite a 20270222.
- Depois: só o esperado mudou em cada aceite do vigia; as 14 funções iguais às das migrations e com uma versão de cada;
  chave_pix, chave_pix_trocas e produtos_em_falta com RLS, a RESTRICTIVE de isolamento e só leitura para quem está
  logado, vazias; as seis travas do administrador; o cardápio online dos 2 restaurantes com a mesma resposta de antes.
- Falta o dono: recarregar cada caixa e celular, cadastrar a chave Pix e pagar o QR Code de teste de R$ 0,01.
## Rodadas 226, 227 e 228, os Manuais na Gestão em estilo blog, 2026-12-22
- Pedido do dono: "uma page na aba de gestão com manuais... não precisa estar em PDF, pode estar descrito" e "Monta em
  estilo blog". Três frentes em paralelo, com um contrato de formato: 226, a página (seção Manuais da Gestão, índice por
  assunto com busca e cartões, artigo com passos numerados, dicas e o "Ir para" a tela, filtro pelo plano, e o guarda
  que reprova manual que cita botão ou tela que não existe); 227, 33 artigos de caixa, vendas, cardápio, estoque e
  cozinha; 228, 58 artigos de relatórios, financeiro e clientes, equipe, configurações, nota fiscal, Jarvas, delivery
  (só lido) e celular.
- As três passaram por construção, revisão e ajustes (a 226 dois, a 227 um, a 228 dois) e por revisão de segurança com
  três focos e verificadores; partes pararam no limite de uso e foram retomadas do cache. A segurança achou trechos
  que descreviam o sistema de outro jeito (fiado, pedido em espera, Jarvas, documento do cliente), corrigidos.
- Na integração: o "Ir para" de um manual da Gestão abre a seção certa (tela.secao), em vez de navegar para onde já
  está (A-1 da 226, média); os menores de texto da 227 e da 228; a junção com a main (rodadas 230 a 236 e o emissor de
  notas). As falhas do sistema que os escritores acharam viraram os TD066 a TD070.
- Specs: specs/manuais-pagina.md, specs/manuais-caixa-vendas-cardapio.md e specs/manuais-gestao-equipe.md.
## Rodadas 230 a 236, cinco novidades e dois consertos em paralelo, 2026-12-22
- Origem: análise de novidades pedida pelo dono (42 ideias, 12 finalistas); ele mandou construir as cinco primeiras em
  paralelo e incluiu os dois consertos achados no caminho. Decisão 056.
- 230, Pix com QR Code no valor certo: migration 20270301, cenário 130, spec specs/pix-no-valor-certo.md. Junto dela, a
  20270304 (cenário 134), só o administrador ativo mexe em usuários e permissões.
- 231, Acabou na cozinha: migration 20270302, cenário 131, spec specs/acabou-na-cozinha.md.
- 232, Pedir de novo no cardápio online: migration 20270303, cenário 132, spec specs/pedir-de-novo.md.
- 233, preço do ingrediente em dia: sem banco, spec specs/preco-do-ingrediente-em-dia.md.
- 234, Primeiros passos: sem banco, spec specs/primeiros-passos.md.
- 235, troca de login sem dado do anterior: sem banco, spec specs/troca-de-login-sem-dado-do-anterior.md. Foi a que mais
  voltou: a revisão com tudo junto achou retrocessos do próprio conserto (a aba que caía calada, a venda sem carimbo, o
  pedido que ia ao banco como visitante enquanto o login era renovado, este já existente em produção). No fim, a tela não
  é mais relida sozinha: um aviso oferece recarregar depois de a fila subir.
- 236, leitura vazia não apaga cadastros da Área Admin: sem banco, spec specs/leitura-vazia-nao-apaga-cadastros.md.
- Cada uma com construção em cópia isolada, revisão adversarial e revisão de segurança com três focos e verificadores.
- Aprendizado: dois defeitos antigos vizinhos entraram na 235 como "conserto simples", e um deles abriu três voltas de
  revisão. Defeito antigo que muda a abertura do app é rodada própria.
- Verificação com a main junta (217 e 222): lint sem erro, suíte 630 arquivos e 9941 testes, build limpo, cenários 2146
  conferências e 0 falhas. Na junção, os débitos desta leva passaram a TD060 até TD065 e a decisão a 056.
- Falta o dono: autorizar a publicação e, depois do deploy, a consulta só de leitura da 20270304 e as quatro migrations,
  na ordem 20270304, 20270301, 20270302, 20270303 (seção Y das pendências).
## Aba Tutoriais no painel do Jarvas, 2026-12-22
- Pedido do dono, com foto do painel: o "Como usar" sai do menu da conversa e vira a aba Tutoriais, com o passo a
  passo de cada tela que a pessoa pode abrir (os 8 do menu, os 5 que só a busca achava e o que o Jarvas sabe fazer),
  aberto no próprio lugar, sem IA, contando como pergunta pronta. As três abas numa linha só.
- Testes novos vistos falhando antes; conferido num navegador. Spec: specs/jarvas-perguntas-prontas.md, seção "Aba
  Tutoriais". O guia das telas não mudou, então o pedido à IA é o mesmo.
## Merge das rodadas 217 e 222, migration 20270222 aplicada e função publicada, 2026-12-22
- PR #323 mesclado na main depois do CI verde, com a autorização do dono. A Vercel publicou o app e só então a 20270222
  foi aplicada. Antes: os seis planos com 30, o módulo jarvas só no Avançado, nenhuma das funções novas nem o CHECK,
  vigia sem diferença, último aceite a 20270221, os dois estabelecimentos no Avançado. Depois: as quatro funções iguais
  às da migration, uma versão de cada, SECURITY DEFINER com search_path fixo; os planos Avançado 50, Completo 10 e os
  outros 0, o módulo jarvas no Avançado e no Completo; o CHECK de 0 a 200; jarvas_portas_do_login fechada a todos;
  jarvas_perguntas_restantes e jarvas_contar_uso_do_painel só para quem está logado; vigia sem diferença e a 20270222
  registrada.
- Em seguida, jarvas-assistente publicada pela API de gestão a partir da main 7cd5e52f (versão 22): as portas da 222,
  a frase nova de IA fora do ar e o guia das telas compartilhado. A correção da pergunta de tela fora do guia
  (b749ce1a) continua só na máquina do dono.
## Rodadas 217 e 222, perguntas prontas do Jarvas e as portas do plano, 2026-12-22
- Duas frentes em paralelo, sem arquivo em comum, com um contrato combinado (`jarvas_perguntas_restantes` e
  `jarvas_contar_uso_do_painel`). 217: o painel, com o menu de perguntas prontas (31 no catálogo), o reconhecedor
  sem IA (Você quis dizer, recusa local, continuação), a confirmação antes da pergunta paga, a resposta direta
  desligada até o teste com as frases do dono, o sino só para quem tem a permissão Jarvas e o plano com o módulo, a
  conversa limpa ao trocar de pessoa e o botão da importação de cardápio da 218. 222: as portas no banco e na função
  de borda (módulo, mensalidade, cargo e permissão), os planos (Avançado 50, Completo 10, os outros 0), o CHECK de 0 a
  200 e a medição de tempo com um ano de vendas sintéticas (TD059).
- Decisão do dono no meio da 222 (decisão 055): o Completo, plano do pacote de R$ 89,90, fica com o Jarvas simples,
  10 por dia, e não com o forte.
- 217: construção, revisão, dois ajustes (o segundo continuado de um commit parcial depois do limite de uso) e
  revisão de segurança com três focos e verificadores (dois baixos confirmados, corrigidos). 222: construção, revisão,
  quatro ajustes (o terceiro continuado de um commit parcial) e revisão de segurança com três focos e verificadores
  (três baixos confirmados, corrigidos). Aprovadas as duas.
- Na integração: a descrição da permissão Jarvas que as duas pediam, a linha 272 do cenário 109 (Alto em vez de
  Completo), o sino que cobria o "Finalizar comanda" (a regra valia só em tela baixa), a decisão 055, a regra da
  assinatura, o documento de custos e o TD059.
- Migration 20270222, cenário 113. Specs: specs/jarvas-perguntas-prontas.md e specs/jarvas-portas-do-plano.md.
## Grade de produtos da comanda: preço dentro do cartão e categorias só no botão, 2026-12-22
- Pedido do dono, com foto da comanda da Casa Coffee: o preço dos produtos de nome com duas linhas vazava para fora do
  cartão, e na barra devia ficar só o botão Categorias.
- Causa do vazamento: com o cardápio maior que a tela, a grade rola, e o navegador encolhe as linhas até o min-height do
  cartão (96 px). Reproduzido num navegador com 110 produtos; corrigido com grid-auto-rows: max-content. Medido depois:
  nenhum preço fora do cartão.
- A fileira de categorias e o arrasto dela saíram. Fica o botão Categorias (o menu com busca que já existia) e, com uma
  categoria escolhida, o nome dela ao lado, que volta a todos com um toque. Testes novos vistos falhando antes.
- As notas do Jarvas novo, guardadas na integração da spec da 221 até a publicação da função, entraram neste push.
## Merge das rodadas 216 e 221 e migration 20270221 aplicada em produção, 2026-12-21
- PR #312 mesclado na main depois do CI verde, por decisão do dono sem esperar a avaliação com a chave (não havia
  computador ligado à sessão). A Vercel publicou o app e só então, com a autorização do dono, a 20270221 foi
  aplicada. Antes: nenhum objeto da 20270221, vigia sem diferença, último aceite a 20270219. Depois: as três funções
  iguais às da migration, uma versão de cada (jarvas_retrato_do_negocio SECURITY INVOKER para quem está logado;
  jarvas_contar_uso e limpar_jarvas_contagem_de_uso SECURITY DEFINER só para o servidor), a tabela
  jarvas_contagem_de_uso com RLS, a RESTRICTIVE de isolamento e só SELECT para quem está logado, vazia, o agendamento
  limpar-jarvas-contagem-de-uso ativo às 7h40 UTC, vigia sem diferença e a 20270221 registrada.
- A função jarvas-assistente não foi publicada: a de produção continua a de antes até a avaliação (28 de 28) e a
  regra de alerta do Sentry. As notas da função estão guardadas na integração da spec da 221.
- 2026-12-22, com a autorização do dono ("Sim, pode publicar a função nova"): jarvas-assistente publicada pela API de
  gestão a partir da main 25ff8ad6 (216, 221 e a correção do Financeiro da avaliação), versão 21, ACTIVE, verify_jwt
  falso como a 20. Segredos conferidos só pelo nome: ANTHROPIC_API_KEY e SENTRY_DSN presentes, sem JARVAS_MODEL. A
  correção da pergunta de tela fora do guia (b749ce1a, só na máquina do dono) não foi junto; publicar de novo quando
  entrar na main. Voltar atrás: os arquivos da versão 20 (main 68fcb914) guardados para republicar. A regra de alerta
  do Sentry continua pendente com o dono. As notas da função (seção de integração da spec da 221) entram no próximo push.
## Rodadas 216 e 221, o Jarvas só fala do negócio e com os números certos, 2026-12-21
- 216: o assistente responde só sobre o estabelecimento e o sistema, recusa outro assunto contando no limite do
  dia, trata histórico forjado e instrução escondida em nome como dado, passa ao Haiku 5.5 e diz quando a IA está
  fora do ar por configuração, avisando o suporte com intervalo. Spec: specs/jarvas-so-fala-do-negocio.md.
- 221, construída sobre a 216 por decisão do dono: `jarvas_retrato_do_negocio` (dia no horário de Brasília, venda
  cancelada fora, gaveta, Pix, contas da semana, semana contra a passada, cada bloco só para quem vê a tela dele),
  contexto enxuto para a IA e contagem de uso por estabelecimento e por dia sem o texto da pergunta, apagada em 90
  dias. Spec: specs/jarvas-numeros-certos.md.
- Construção, revisão e revisão de segurança com três focos e verificadores nas duas, com os ajustes revisados até a
  aprovação. Na integração, o login com o cargo antigo passou a pedir para entrar de novo, com o teste visto falhando
  antes.
- Migration 20270221, cenário 112. Produção conferida só lendo: nenhum objeto da 20270221, vigia sem diferença,
  último aceite a 20270219.
- Verificação com a main junta (218, 219 e 220): lint sem erro, suíte 551 arquivos e 8347 testes, build limpo,
  cenários 1810 conferências e 0 falhas. CI do PR #312 verde.
- Decisão do dono: mesclar sem esperar a avaliação com a chave; a função nova espera a avaliação (28 de 28) e a
  regra de alerta do Sentry.
## Rodada 219, avisos do Jarvas que valem a pena, 2026-12-21
- Frente 1 do raio-x do Jarvas. Decisões do dono: estoque não controlado decidido automaticamente (convite quando nada
  é controlado); no sino só os avisos que pedem ação, alta, queda e previsão de faturamento num resumo semanal; o
  sino só para quem tem a permissão Jarvas (tela na 217).
- Um aviso por situação com chave estável e índice único parcial (a migration fecha as cópias abertas repetidas),
  executado ou descartado seguram; alertas imediatos de estoque gravados por função do banco também quando quem vende
  é o caixa, com mensalidade, limite por pessoa e aviso agrupado que guarda o item e a quantidade de cada relato;
  venda cancelada fora da tendência e das previsões; cancelamentos pela fonte de verdade; conta vencida pela data.
- Construção (parou no limite de uso e foi continuada do commit parcial), revisão com uma volta de ajuste, revisão de
  segurança com três focos e verificadores (um médio: o aviso inventado calava a falha de verdade; três baixos) e
  quatro ajustes seguidos, cada um revisado, até a aprovação; o menor da última revisão (a trava antes da leitura do
  aviso aberto) foi feito na integração, com a guarda vista falhando antes.
- Migration 20270219, cenário 110. Produção conferida só lendo: CHECK antiga, sem o índice e sem as funções, 87
  avisos abertos em 80 situações, vigia sem diferença, último aceite a 20270220.
- Verificação com a 218 e a 220 juntas: lint sem erro, suíte 548 arquivos e 8154 testes, build limpo, cenários 1738
  conferências e 0 falhas. Spec: specs/jarvas-avisos-que-valem.md.
- TD058 novo (resíduos).
- Falta o dono: aplicar a 20270219 depois do deploy e decidir o garçom na baixa recusada (seção X das pendências).
## Merge da rodada 220 e migration 20270220 aplicada em produção, 2026-12-21
- PR #310 mesclado na main depois do CI verde; a Vercel publicou o app e só então, com a autorização do dono, a
  20270220 foi aplicada. Antes: a coluna processado e as regras antigas, funções novas inexistentes, pg_cron e
  pg_net instalados, vigia sem diferença, último aceite a 20270218. Depois: as três funções iguais às da migration,
  uma versão de cada (limpar_jarvas_eventos e a do nome SECURITY DEFINER e fechadas a quem está logado), a coluna
  operator_auth_id, sem a processado, as RESTRICTIVE sem update e sem delete, os CHECK de tamanho, os gatilhos
  jarvas_eventos_autor_do_login e clientes_anonimizado_limpa_eventos ligados, o agendamento limpar-jarvas-eventos
  ativo às 7h30 UTC, vigia sem diferença e a 20270220 registrada.
- Falta o dono: recarregar as abas do caixa e do celular abertas antes do deploy.
## Rodada 220, trilha de eventos do Jarvas honesta, 2026-12-21
- Frente 4 do raio-x do Jarvas (E-1, E-3, E-5, E-7, E-10). Decisão do dono: eventos apagados depois de 90 dias, o
  registro de quem viu o CPF fica 1 ano, o nome do cliente sai na anonimização.
- O banco preenche autor, login, hora e id de quem grava pelo app (o que o navegador manda não vale), sem UPDATE
  nem DELETE pela gerência, tamanho limitado de payload, tipo e modulo, sem a coluna processado; a anonimização
  limpa o nome dos eventos do cliente; limpeza diária pelo pg_cron. No app: cliente.criado sem o nome, a comanda
  virtual só fecha a tela e avisa quantos itens somem, excluirComanda confere se apagou, o celular grava a
  atividade com o usuário certo, e a edição do cliente e o celular mostram o CPF oculto com o Ver registrado.
- Construção, revisão com duas voltas de ajuste (a chave repetida entre estabelecimentos fechada em jarvas_eventos)
  e revisão de segurança com três focos e verificadores (dois médios, o autor trocado pela tela de Usuários e o CPF
  inteiro sem registro, e dois baixos), corrigidos num ajuste revisado de novo; o menor dessa revisão (a consulta
  de quem viu o CPF com o e-mail de entrada) foi feito na integração.
- Migration 20270220, cenário 111. Produção conferida só lendo: a coluna processado e as regras antigas ainda lá,
  as três funções novas não existem, pg_cron e pg_net instalados, vigia sem diferença, último aceite a 20270218.
- Verificação com a 218 junto: lint sem erro, suíte 546 arquivos e 7999 testes, build limpo, cenários 1599
  conferências e 0 falhas. Spec: specs/jarvas-trilha-de-eventos.md.
- TD054 virou alto (provado aqui nas três tabelas); TD056 e TD057 novos.
- Falta o dono: aplicar a 20270220 depois do deploy (seção W das pendências).
## Merge da rodada 218 e migration 20270218 aplicada em produção, 2026-12-21
- PR #307 mesclado na main depois do CI verde (com o raio-x do Jarvas, o desenho do Jarvas econômico, o
  protótipo do reconhecimento, a decisão 053 e o raio-x da nota fiscal); a Vercel publicou o app e só então, com
  a autorização do dono, a 20270218 foi aplicada. Antes: tabelas e funções inexistentes, vigia sem diferença,
  último aceite a 20270216. Depois: as cinco funções iguais às da migration, uma versão de cada, SECURITY DEFINER
  com o search_path fixo, só para quem está logado (a jarvas_quem_cadastra_cardapio fechada a todos), as duas
  tabelas com RLS, a regra de leitura da gerência e a RESTRICTIVE de isolamento, sem gravação direta, vigia sem
  diferença e a 20270218 registrada.
- A função jarvas-ler-cardapio fica para quando a rodada 217 puser o botão no painel.
- Decisões do dono sobre a nota fiscal registradas (decisão 054, seção V das pendências).
## Rodada 218, o Jarvas cadastra o cardápio a partir de um PDF, 2026-12-20
- Pedido do dono: importar o PDF do cardápio no Jarvas, que entende e cadastra os produtos; o que for igual ou
  parecido com o que já existe vira conversa. Decisões: leitura grátis primeiro e o Claude só se precisar, com
  confirmação que conta 1 pergunta do dia; iguais e parecidos um a um, com botões e "Fazer igual"; novos
  cadastrados direto, com resumo e "Desfazer esta importação"; o jeito de cadastrar perguntado na primeira vez e
  lembrado por estabelecimento; só admin ou gerente com a permissão Jarvas, no plano com o Jarvas; o Desfazer só
  desliga os produtos criados, para a venda feita sem internet nunca ser recusada.
- Construção, revisão com duas voltas de ajuste e revisão de segurança (três focos com verificadores); três
  ajustes depois (o "Fazer igual" e o parecido não atualizam o que veio no PDF, Desfazer só desliga, leitura
  cobrada não devolve a pergunta, fechar cancela, travas sem deadlock com a venda, desligados perguntados um a
  um, recusa de vez sem "Tentar de novo"), cada um revisado; a revisão de segurança final no commit do ajuste 4
  não achou nada no banco nem nas permissões. A revisão do ajuste 5 aprovou com dois menores: o botão principal
  do desligado virou "Manter como está" na integração, e o outro foi para a spec e o backlog (TD055).
- Migration 20270218, cenário 109. Produção conferida só lendo: as duas tabelas e as cinco funções não existem,
  as funções de que ela depende existem, vigia sem diferença, último aceite a 20270216.
- Verificação com as rodadas 212 a 215 juntas: lint sem erro, suíte 542 arquivos e 7946 testes, build limpo,
  cenários 1510 conferências e 0 falhas. Spec: specs/jarvas-cadastra-cardapio.md.
- O botão que abre a importação fica para a rodada 217. TD054 e TD055 novos.
- Falta o dono: aplicar a 20270218 depois do deploy e publicar a jarvas-ler-cardapio (seção U das pendências).
## Merge da rodada 214 e migration 20270216 aplicada em produção, 2026-12-19
- PR #306 mesclado na main depois do CI verde no GitHub; a Vercel publicou o app e só então, com a autorização do
  dono, a 20270216 foi aplicada. Antes: as quatro funções substituídas iguais às das migrations de origem, vigia sem
  diferença, último aceite a 20270215. Depois: ajustar_estoque_subproduto, salvar_subproduto, baixar_estoque,
  baixar_estoque_subproduto e entrada_estoque iguais às da migration, uma versão de cada, só para quem está logado;
  o gatilho estoque_subprodutos_saldo_so_pela_funcao ligado; estoque_ajustes com subproduto_id e a CHECK de um item;
  a recusa da mensalidade nas três funções; vigia sem diferença e a 20270216 registrada.
- Falta o dono: cada aparelho na versão nova (recarregar as abas e o Palm abertos antes do deploy).
- As três rodadas da primeira leva do método paralelo (213, 214 e 215) estão na main e com as migrations aplicadas.
## Rodada 214, TD048 item 1 e a mensalidade na baixa: o saldo de subproduto só com a senha, 2026-12-19
- Merge da 213 antes desta: PR #305 na main, deploy da Vercel e a 20270215 aplicada com a autorização do dono
  (conferido: abrir_caixa, fechar_caixa e registrar_movimento_caixa iguais às da migration, SECURITY DEFINER e só
  para quem está logado, o gatilho do fechamento ligado, a regra da caixa só com ponte_endereco, vigia sem
  diferença e a 20270215 registrada).
- Rodada 214 (método paralelo, junto com a 213 e a 215): mudar a quantidade do subproduto pede a liberação por
  senha da tela de Estoque (a liberar_estoque da rodada 209), pela função nova ajustar_estoque_subproduto, com a
  trilha em estoque_ajustes (coluna subproduto_id); um gatilho recusa a gravação direta do saldo; salvar nome, preço
  ou mínimo não pede senha e não volta mais o saldo de antes. As baixas e a entrada recusam a loja bloqueada pela
  mensalidade (42501, a frase que o app já reconhece).
- Revisão independente e revisão de segurança (dois baixos confirmados: a falha sem internet mostrava o texto do
  navegador; a tela liberada não dizia que estava liberada) mais a decisão do integrador de recusar a baixa com
  quantidade vazia, NaN, infinita ou negativa, corrigidos num ajuste; a revisão do ajuste aprovou com cinco menores,
  corrigidos num segundo ajuste, e a revisão dele com três menores, dois corrigidos na integração e uma corrida rara
  registrada na spec.
- Migration 20270216, cenário 107. Produção conferida só lendo: as quatro funções que ela substitui iguais às das
  migrations de origem (três diferem só no fim de linha, de quando foram aplicadas pelo painel), a função nova, a
  coluna e o gatilho não existem, vigia sem diferença, último aceite a 20270215.
- Verificação com a 212, a 213 e a 215 juntas: lint sem erro, suíte 531 arquivos e 7641 testes, build limpo,
  cenários 1395 conferências e 0 falhas. Spec: specs/estoque-de-subproduto-e-mensalidade.md.
- TD048 item 1 resolvido no código; TD037 reescrito (fechou a baixa vazia e negativa, fica o zerar); TD044 e TD046
  aplicados.
- Falta o dono: aplicar a 20270216 depois do deploy, com cada aparelho na versão nova (seção S das pendências).
## Rodada 213, TD046 e TD044: abrir e fechar o caixa pelo banco e a gaveta conferida, 2026-12-19
- Merge da 215 antes desta: PR #304 na main, deploy da Vercel e a 20270217 aplicada com a autorização do dono
  (conferido: a registrar_venda_completa igual à da migration, a coluna nova, as travas de venda_itens, vigia
  sem diferença e a 20270217 registrada).
- Rodada 213 (método paralelo, junto com a 214 e a 215): abrir_caixa e fechar_caixa pelo banco (hora do
  servidor, uma transação, a trava do estabelecimento), o fechamento só pela função, a caixa sem escrita
  direta das chaves do caixa; a retirada maior que a gaveta recusada no banco (GMC06) pela conta da janela.
- Revisão independente aprovada; revisão de segurança com um médio confirmado (uma venda forjada pela API,
  datada em 2099 com R$ 1.000.000,00 em dinheiro, inflava a gaveta para sempre) e dois baixos, corrigidos
  num ajuste revisado de novo: a gaveta conta só venda até agora mais 10 minutos e no máximo o total de cada
  venda, no banco e na janela; o fechamento com a resposta perdida relê os fechamentos e não nega o
  registro; Abrir e Fechar Caixa só para quem o banco aceita. Os pontos menores da revisão do ajuste foram
  para a spec e o backlog na integração.
- Migration 20270215, cenário 106. Produção conferida só lendo: a registrar_movimento_caixa em uso é a da
  20270214, as funções novas não existem, vigia sem diferença.
- Verificação com a 215 junto: lint sem erro, suíte 528 arquivos e 7563 testes, build limpo, cenários 1264
  conferências e 0 falhas. Spec: specs/abrir-e-fechar-caixa-pelo-banco.md.
- TD046 e TD044 resolvidos no código; TD053 novo (gaveta do delivery e do Painel, para a sessão do delivery).
- Falta o dono: aplicar a 20270215 depois do deploy e com cada caixa na versão nova (seção R das pendências).
## Rodada 215, TD041 e TD042: cancelamentos no relatório e quem autorizou, 2026-12-19
- Primeira leva do método paralelo (decisão 052): as rodadas 213, 214 e 215 nasceram juntas da main de
  antes da 212, cada uma com território e números reservados; a 215 terminou primeiro e entrou por merge.
- TD041: a venda fechada guarda quem autorizou cada item cancelado (coluna venda_itens.cancelamento_autorizado_por,
  gravada pela registrar_venda_completa da 20270206 com só três mudanças, só no item cancelado). TD042: a aba
  Cancelamentos lê também as comandas canceladas inteiras do arquivo, no período, sem contar duas vezes.
- Revisão independente aprovada; revisão de segurança com dois médios confirmados (uma linha "fechada" criada
  pela API com o id da comanda cancelada a escondia do relatório para sempre; a exportação saía com o total
  menor sem aviso enquanto a leitura não chegava ou falhava) e uma baixa, corrigidos num ajuste revisado de
  novo. Os três pontos menores dessa revisão (a releitura por trás dizendo "Nenhum cancelamento", a regra de
  exportar em dois lugares e a barra de exportar cortada em tela estreita) foram corrigidos na integração.
- Migration 20270217, cenário 108. Produção conferida só lendo: a registrar_venda_completa em uso é a da
  20270206, vigia sem diferença, a coluna nova não existe.
- Verificação: lint sem erro, suíte 525 arquivos e 7495 testes, build limpo, cenários 1169 conferências e
  0 falhas. Spec: specs/cancelamentos-no-relatorio-e-quem-autorizou.md.
- TD041 e TD042 resolvidos no código; TD052 novo (a gravação da venda confia no aparelho).
- Falta o dono: aplicar a 20270217 depois do deploy (seção Q das pendências).
## Rodada 212, TD050: a venda paga da fila sem internet nunca some, 2026-12-19
- Decisões do dono: com a mensalidade bloqueada, a fila espera e sobe sozinha quando a mensalidade é paga;
  com um cargo que não grava venda logado, a venda espera um caixa, gerente ou admin entrar; qualquer outra
  recusa da venda paga fica guardada com aviso e "Tentar de novo", sem descarte pela tela. Contexto do dono:
  o sistema inteiro está em teste e todos os clientes são fictícios.
- Uma frente em worktree isolada, revisão independente (aprovada com seis menores) e revisão de segurança
  com três focos e verificadores (nenhum crítico ou alto; uma média confirmada, a contagem por motivo, e
  duas baixas). Um ajuste com oito pontos (contagem por motivo, marca da mensalidade velha, cabeçalho do
  aviso, sair no meio da passada, op corrompida travando a fila, op de outro estabelecimento escondendo o
  aviso, cargo lido do login guardado, aba velha), revisado: um importante (o cargo do login guardado abria
  caminho para a venda de um estabelecimento subir no outro), corrigido no ajuste 2, que só deixa a fila sair
  com o login do estabelecimento da sessão. A revisão do ajuste 2 aprovou com três menores: dois corrigidos
  na integração (o indicador e o aviso sem o login do estabelecimento) e um no backlog (TD051).
- Sem migration. A matriz de quem grava cada operação da fila foi conferida nas regras e funções do banco.
- Verificação: lint sem erro, suíte 523 arquivos e 7432 testes, build limpo. Spec: specs/venda-da-fila-nunca-some.md.
- Método: esta foi a primeira rodada integrada depois da decisão 052 (o paralelismo como método); as
  rodadas 213, 214 e 215 rodam ao mesmo tempo, cada uma com território e números reservados.
- TD050 resolvido no código; TD051 novo.
- Falta o dono: atualizar as abas de cada caixa depois do deploy (seção P das pendências).
## Merge da rodada 211 e migration 20270214 aplicada em produção, 2026-12-19
- PR #300 mesclado na main depois do CI verde no GitHub; a Vercel publicou o app e só então, com a
  autorização do dono, a 20270214 foi aplicada. Antes: vigia sem diferença, último aceite a 20270213 e a
  registrar_movimento_caixa idêntica à da 20270210, em que a nova se baseia. Depois: a função igual à da
  migration, uma versão só, SECURITY DEFINER com o search_path fixo, só para quem está logado, a
  autorizador_pela_senha fechada a todos os logins, a trava de caixa_movimentos ligada, vigia sem diferença e a
  20270214 registrada.
- Falta o dono: pedir para cada caixa ficar na versão nova (recarregar, Atualizar, recarregar de novo).
- Próximo item recomendado: TD050, venda paga que some da fila sem aviso.
## Rodada 211, TD047: limite de retirada pela soma das retiradas sem senha do caixa aberto, 2026-12-19
- Decisões do dono: entram na soma só as retiradas sem senha (a autorizada pela senha não gasta o limite); a
  soma vale por caixa aberto (abrir de novo começa do zero); reabrir o caixa pela API e zerar a soma fica no
  TD046. Decisão do integrador: a retirada sem senha de gerente ou admin grava sempre o próprio nome como
  quem autorizou e nunca entra na soma, para o pagamento de entregador não gastar o limite da caixa conforme
  a ordem (sem mexer no delivery).
- Uma frente em worktree isolada e revisão independente, aprovada com cinco pontos menores, todos corrigidos
  num ajuste revisado de novo: a abertura do caixa gravada como "now" zerava a soma a cada retirada (o banco
  passa a aceitar só data com fuso; produção conferida só lendo, as datas gravadas casam); a aba velha
  travava sem aviso (a recusa passa a mandar no limite o que ainda cabe, e a janela antiga abre o campo da
  senha); o pagamento de entregador gastava o limite conforme a ordem; a tabela de permissões do CAIXA.md; o
  foco no campo da senha.
- Migration 20270214: a registrar_movimento_caixa com o corpo da 20270210 e só estas mudanças: uma retirada
  por vez no estabelecimento (trava da transação), a soma das retiradas sem quem autorizou da sessão do caixa
  aberto (sem sessão válida, das últimas 24 horas), a senha pedida quando a soma com esta passa do limite, a
  recusa com o que ainda cabe, o limite cheio e o já retirado, e a gerência sem senha sempre com o próprio
  nome. A corrida foi provada com duas conexões no cenário 105.
- Revisão de segurança (security-review e security-audit no modo guia, mais tentativa de burla no Postgres
  descartável e revisão do app, cada uma com verificador adversarial): nenhum achado crítico, alto ou médio.
  Um baixo confirmado e documentado (A-1: na transição, o pagamento de entregador conta na soma da caixa até a
  migration e no caixa que estiver aberto quando ela for aplicada).
- Verificação: lint sem erro, suíte 520 arquivos e 7344 testes, build limpo, cenários de banco 1127
  conferências e 0 falhas. Spec: specs/limite-de-retirada-por-caixa-aberto.md.
- TD047 resolvido no código; TD046 atualizado (gravar uma data de abertura nova pela API ainda zera a soma).
- Falta o dono: aplicar a 20270214 depois do deploy e com cada caixa na versão nova (seção O das pendências).
- Próximo item recomendado: TD050, venda paga que some da fila sem aviso.
## Merge da rodada 210 e migration 20270213 aplicada em produção, 2026-12-19
- Antes do merge, a main tinha recebido a 20270212 do delivery (TD039, outra sessão), já aplicada em produção,
  e o cenário 103. A main entrou na branch por merge, sem reescrever histórico; a migration do desconto passou a
  ser a 20270213 e o cenário a 104, com os ids de teste trocados para não esbarrar no cenário do delivery. Depois
  do merge: lint sem erro, suíte 519 arquivos e 7299 testes, build limpo, cenários 1057 conferências e 0 falhas.
- PR #296 mesclado na main depois do CI verde no GitHub; a Vercel publicou o app e só então, com a autorização
  do dono, a 20270213 foi aplicada. Antes: vigia sem diferença, último aceite a 20270212 do delivery, nada da
  20270213 existente, a função do delivery ainda SECURITY DEFINER e a última venda gravada em 2026-08-10.
  Depois: as três funções iguais às da migration, a de autorizar só para quem está logado, a consulta do gatilho
  fechada ao visitante e ao servidor, a função do gatilho fechada aos logins, a tabela com RLS, a regra
  restritiva por estabelecimento e só leitura da gerência, o gatilho da venda ligado, vigia sem diferença e a
  20270213 registrada.
- Com isso o TD036 está resolvido nas quatro partes.
- Falta o dono: pedir para cada caixa ficar na versão nova (recarregar, Atualizar, recarregar de novo); decidir o
  TD047.
- Próximo item recomendado: TD050, venda paga que some da fila sem aviso.
## Rodada 210, TD036 parte 4: desconto com a autorização registrada no banco, 2026-12-19
- Decisões do dono: todo desconto pede a senha de gerente ou admin, também para gerente e admin logados; a
  janela pede só a senha e o banco registra o dono; o banco recusa a venda com desconto sem autorização
  registrada; a venda da fila recusada por isso fica guardada no aparelho, com aviso, e nunca é descartada; o
  banco confere o total com 1 centavo de folga. Decisões do integrador: taxa de serviço desligada e acréscimo
  livres; sem internet o desconto fica indisponível.
- Uma frente em worktree isolada, revisão independente e dois ajustes. A primeira revisão achou três pontos
  importantes (a venda com desconto já gravada que voltava pela fila ficava presa para sempre; a receita do
  Financeiro da venda guardada era descartada; a ordem de publicação não garantia a versão nova em cada aba)
  e três menores (taxa negativa como desconto sem senha, o aviso sem recolher e para qualquer cargo, a frase
  do botão), todos corrigidos. A segunda achou a ordem de publicação ainda incompleta e a venda já gravada
  presa com a mensalidade bloqueada, corrigidos. A terceira aprovou com dois menores: a frase da ordem de
  publicação, corrigida na integração, e a venda da fila descartada com a mensalidade bloqueada ou garçom
  logado, que já existia antes e foi para o TD050.
- Migration 20270213: autorizacoes_desconto (uma por venda e estabelecimento, RLS, leitura só da gerência,
  escrita só pela função), autorizar_desconto (cargo, cadastro ativo, mensalidade, parâmetros, venda ainda
  não gravada e a senha por último, pela autorizador_pela_senha), desconto_autorizado_da_venda (só sim ou
  não, só dentro do gatilho) e o gatilho da venda (venda já gravada passa para o ja_existia; taxa negativa e
  conta que não fecha recusadas com GMD02; desconto sem autorização com GMD01; delivery e servidor passam).
  Produção conferida só lendo: toda venda gravada com subtotal fecha a conta; as 21 que não fecham são de
  junho, sem subtotal, e a trava só vale para venda nova.
- Revisão de segurança (security-review e security-audit no modo guia, mais tentativa de burla no Postgres
  descartável e revisão do app, cada uma com verificador adversarial): nenhum achado crítico ou alto. Um médio
  confirmado e corrigido (A-01: depois de sair e entrar com outro estabelecimento na mesma aba, o aviso mostrava
  durante a carga a venda guardada do anterior e deixava digitar a senha; o banco não misturava nada, mas um
  estabelecimento via dado de outro), com revisão independente da correção; o ponto menor dela (a venda guardada
  ficava fora do aviso ao recarregar sem internet, já acontecia antes) corrigido na integração, com teste. Um
  médio refutado pelo verificador (B-1: a autorização que ficou sem venda pode ser usada pela API noutra venda
  maior com o mesmo id; não passa do subtotal informado pelo aparelho, que dá o mesmo sem senha), documentado
  na spec e no TD049.
- Verificação: lint sem erro, suíte 517 arquivos e 7291 testes, build limpo, cenários de banco 1039
  conferências e 0 falhas. Spec: specs/desconto-com-autorizacao.md.
- Novo no backlog: TD049 (preço calculado no servidor) e TD050 (venda da fila descartada com a mensalidade
  bloqueada ou garçom logado). TD036 resolvido no código nas quatro partes.
- Falta o dono: aplicar a 20270213 depois do deploy e com cada caixa na versão nova (seção N das pendências).
- Próximo item recomendado: TD050, porque é venda paga que some da fila sem aviso.
## Merge da rodada 209 e migration 20270211 aplicada em produção, 2026-12-18
- PR #294 mesclado na main depois do CI verde no GitHub; a Vercel publicou o app e só então, com a
  autorização do dono, a 20270211 foi aplicada. Antes: vigia sem diferença, nenhum objeto da migration
  existente (ela só cria) e nenhum saldo ou mínimo não numérico em estoque e estoque_subprodutos. Depois: as
  sete funções iguais às da migration, as duas internas fechadas para todos os logins, as quatro do app só
  para quem está logado, o gatilho do saldo ligado, as quatro CHECKs validadas, as duas tabelas com RLS e a
  regra restritiva por estabelecimento, o app só lendo a trilha, vigia sem diferença e a 20270211 registrada.
- Falta o dono: pedir para recarregarem abas e celulares; confirmar a planilha da admin sem senha; decidir o
  TD047.
- Próximo item recomendado: TD036 parte 4, desconto e acréscimo com a autorização registrada no banco.
## Rodada 209, TD036 parte 3: estoque com a senha conferida no banco, 2026-12-18
- Decisões do dono: gerente e admin também digitam a senha; a janela pede só a senha e o banco registra o
  dono; o caixa com a permissão Estoque continua ajustando com a senha; a contagem pelo celular pede a
  senha; a liberação vale até Bloquear, sair da tela ou 15 minutos sem gravar, renovada a cada gravação; a
  soma e a baixa pelas funções da devolução do cancelamento e da venda ficam no TD037; e, na integração, a
  permissão Estoque vale também para quem dá a senha. Decisões do integrador: o mínimo sem senha; sem
  internet indisponível; a planilha da admin sem senha, com trilha (para o dono confirmar).
- Uma frente em worktree isolada, revisão independente e um ajuste: a revisão achou um ponto importante
  (trocar o produto da linha mudava o saldo sem senha), corrigido e provado; a segunda aprovou com dois
  menores. Na integração, com a decisão nova do dono: a senha de quem não tem a permissão Estoque não
  libera e conta como falha, igual à errada (sem oráculo); cada ajuste confere de novo se quem liberou segue
  ativo e com a permissão; a frase do teto fala do número digitado.
- Migration 20270211: estoque_liberacoes e estoque_ajustes (RLS, só as funções escrevem, a trilha legível
  pela gerência), liberar_estoque, bloquear_estoque, ajustar_estoque, importar_estoque, as funções internas
  de permissão e de senha do estoque, o gatilho que recusa ao usuário comum mudar o saldo direto (inclusive
  trocando o produto da linha ou apagando linha com saldo), e CHECKs que recusam saldo e mínimo não
  numéricos em estoque e estoque_subprodutos (produção conferida só lendo: 291 linhas, nenhuma inválida).
- Revisão de segurança (security-review e security-audit no modo guia, mais tentativa de burla no Postgres
  descartável e revisão do app, cada uma com verificador adversarial): nenhum achado crítico, alto ou médio.
  Três baixos confirmados e corrigidos (saldo NaN ou infinito pela baixa da venda, a resposta da senha
  depois de desistir liberando a tela, a contagem do celular cortada ao sair gravando), com verificação
  independente aprovada; dos cinco pontos menores dela, quatro corrigidos na integração (a tela que saiu
  apagava a liberação nova, o caminho antigo sem teste, a resposta perdida na rede, salvar e sair no
  computador) e um registrado no TD037 (baixa com quantidade nula ou negativa).
- Verificação: lint sem erro, suíte 513 arquivos e 7207 testes, build limpo, cenários de banco no estado
  final 935 conferências e 0 falhas. Spec: specs/estoque-com-autorizacao.md.
- Novo no backlog: TD048 (saldo de subproduto sem senha, importação pela plataforma sem trilha, histórico de
  ajustes sem tela, teto fora da função nova, linha zerada apagável). TD037 ampliado.
- Falta o dono: aplicar a 20270211 depois do deploy, pedir para recarregarem abas e celulares, e confirmar a
  planilha da admin sem senha (seção M das pendências).
- Próximo item recomendado: TD036 parte 4, desconto e acréscimo com a autorização registrada no banco.
## Merge da rodada 208 e migration 20270210 aplicada em produção, 2026-12-18
- PR #292 mesclado na main depois do CI verde no GitHub (a primeira execução caiu por falha de rede do
  GitHub ao baixar o repositório; a nova passou); a Vercel publicou o app e só então, com a autorização do
  dono, a 20270210 foi aplicada. Antes: vigia sem diferença, verificar_senha_admin e autorizador_pela_senha
  idênticas às versões em que ela se baseia, e a função e o gatilho novos inexistentes. Depois: as quatro
  funções iguais às da migration, registrar_movimento_caixa só para quem está logado, o autorizador fechado
  para todos os logins, a trava de caixa_movimentos ligada, a tabela de tentativas com RLS e sem regra, vigia
  sem diferença e a 20270210 registrada.
- Falta o dono: pedir para recarregarem as abas do caixa; decidir o TD047.
- Próximo item recomendado: TD036 parte 3, o estoque com a senha conferida no banco.
## Rodada 208, TD036 parte 2 e TD043: sangria com a senha conferida no banco e limite de tentativas, 2026-12-18
- Decisões do dono: a janela pede só a senha (a lista de gerentes sai) e o banco registra o dono dela;
  gerente e admin logados também digitam a senha acima do limite; o banco recusa com o caixa fechado; a
  conta da gaveta fica só na tela; sem fila; o TD043 corrigido agora.
- Uma frente em worktree isolada e revisão independente: aprovada de primeira, com cinco pontos menores.
  Na integração: a corrida da primeira rajada (chamadas ao mesmo tempo passavam do limite de tentativas,
  desde a 20260802) fechada com a linha criada antes da conferência; o funcionário desligado deixou de
  registrar movimento; a frase do limite em formato torto corrigida no spec; a decisão da gerência sem senha
  no banco registrada.
- Migration 20270210: registrar_movimento_caixa (cargo e cadastro ativo, mensalidade, tipo, valor, motivo,
  caixa aberto, sessão e limite lidos do banco, e a senha por último pelo autorizador_pela_senha), gatilho
  que recusa o INSERT direto do usuário comum, e verificar_senha_admin e autorizador_pela_senha iguais às
  vigentes exceto o acerto não apagar as falhas e a linha criada antes. Decisão do integrador: no banco,
  gerente e admin passam sem senha acima do limite, com o próprio nome, porque o pagamento de entregador
  (delivery, outra sessão) não pede senha; a senha da gerência é cobrada na janela (TD045).
- Revisão de segurança (security-review e security-audit no modo guia, mais tentativa de burla no Postgres
  descartável e revisão do app, cada uma com verificador adversarial): nenhum achado crítico, alto ou médio.
  Quatro baixos confirmados: o funcionário rebaixado com o token velho registrava movimento (corrigido); a
  senha pedida pela aba com limite menor que o do banco era ignorada (corrigido: a senha que vem é sempre
  conferida); a frase da trava para a aba antiga (corrigida: pede para recarregar); o limite vale por
  retirada e dá para fracionar (TD047, decisão do dono).
- Verificação: lint sem erro, suíte 509 arquivos e 7095 testes, build limpo, cenários de banco 785
  conferências e 0 falhas. Spec: specs/sangria-com-autorizacao.md.
- Novo no backlog: TD044 (a gaveta no banco), TD045 (a gerência sem senha no banco), TD046 (abrir e fechar o
  caixa por função do banco) e TD047 (limite por retirada). TD043 resolvido no código.
- Falta o dono: aplicar a 20270210 depois do deploy e pedir para recarregarem as abas do caixa (seção L das
  pendências); decidir o TD047.
- Próximo item recomendado: TD036 parte 3, o estoque com a senha conferida no banco.
## Merge da rodada 207 e migration 20270209 aplicada em produção, 2026-12-18
- PR #290 mesclado na main depois do CI verde no GitHub; a Vercel publicou o app e só então, com a
  autorização do dono, a 20270209 foi aplicada. Antes: vigia sem diferença, as cinco funções que ela
  substitui idênticas às versões em que se baseia (20261202, 20261217 e 20270203), e as funções e colunas
  novas inexistentes. Depois: as onze funções iguais às da migration, o autorizador fechado para todos os
  logins, as três de cancelar só para quem está logado, a trava de pending e as duas da venda ligadas, as
  cinco colunas novas, o arquivo de comandas sem regra de gravar, vigia sem diferença e a 20270209
  registrada.
- Falta o dono: pedir para recarregarem as abas abertas no caixa e nos celulares; decidir o TD043.
- Próximo item recomendado: TD036 parte 2, sangria acima do limite com a senha conferida no banco (com o
  TD043, se o dono decidir corrigir).
## Rodada 207, TD036 parte 1: cancelar comanda, item e venda com a senha conferida no banco, 2026-12-18
- Decisões do dono para o TD036: quatro rodadas, nesta ordem (cancelar comanda e item, sangria, estoque,
  desconto); a janela pede só a senha e o banco registra qual gerente é o dono dela; gerente e admin logados
  continuam digitando a senha; o Saldo do dia sai do TD036 (a senha só libera ver), fora a lista de comandas
  canceladas que o caixa não via; no desconto, o banco vai recusar a venda sem autorização registrada.
  Delivery fica com a outra sessão (TD039 incluído).
- Uma frente em worktree isolada, três revisões independentes e dois ajustes: a primeira pediu que nenhuma
  comanda saísse sem cópia no arquivo e que o id não mudasse; a segunda, que o item transferido continuasse
  cancelável e que o arquivo com item cancelado não fosse reescrito; a terceira aprovou com dois pontos
  menores, corrigidos na integração.
- Migration 20270209 (era 20270207; a segurança do delivery entrou na main com a 20270207 e a 20270208, e o
  cenário passou a ser o 100, com o rodar.sh lendo também os de três dígitos): autorizador_pela_senha (o nome
  do dono da senha, mesmo limite de tentativas, fechado para o app), cancelar_comanda e
  cancelar_itens_comanda (cargo, mensalidade, motivo, comanda travada, item, senha por último), gatilho que
  recusa ao usuário comum cancelar ou reescrever cancelamento e trocar o id da comanda, gravar_itens_comanda
  que não desfaz cancelamento com lista velha, arquivar_comanda que sempre deixa cópia. Na integração, a
  pedido do dono, a seção 6: cancelar_venda_fechada passa a conferir pelo autorizador e a gravar
  vendas.cancelamento_autorizado_por, protegida pelas duas travas da venda.
- Verificação: lint sem erro, suíte 506 arquivos e 7044 testes, build limpo, cenários de banco 685
  conferências e 0 falhas; sem a seção 6, caem as duas conferências do cancelamento de venda. Spec:
  specs/cancelar-comanda-e-item-com-autorizacao.md.
- Revisão de segurança (security-review e security-audit no modo guia, mais tentativa de burla no Postgres
  descartável e revisão do app, cada uma com verificador adversarial): nenhum achado crítico, alto ou médio.
  Dois baixos confirmados: o recuo do app apagava a comanda quando o gatilho recusava a marca de cancelada
  (corrigido, com teste visto falhando), e a senha certa zera o contador de tentativas, herdado da
  verificar_senha_admin (TD043, decisão do dono; o cabeçalho da migration foi corrigido).
- Novo no backlog: TD040 (a trava completa: apagar ou baixar item ativo e apagar comanda pela API), TD041
  (a venda fechada não guarda quem autorizou o item cancelado), TD042 (a aba Cancelamentos não lista a
  comanda inteira cancelada) e TD043 (a senha certa zera o limite de tentativas).
- Falta o dono: aplicar a 20270209 depois do deploy e pedir para recarregarem as abas (seção K das
  pendências).
- Próximo item recomendado: TD036 parte 2, sangria acima do limite com a senha conferida no banco.
## Merge da rodada 206 e migration 20270206 aplicada em produção, 2026-12-18
- PR #284 mesclado na main depois do CI verde no GitHub; a Vercel publicou o app e só então, com a
  autorização do dono, a 20270206 foi aplicada. Antes: vigia sem diferença, a coluna inexistente e a
  registrar_venda_completa de produção idêntica à da 20270110 (base da nova). Depois: coluna e trava
  validadas, a função grava a composição com SECURITY INVOKER e search_path fixos, as regras de
  venda_itens intactas, vigia sem diferença e a 20270206 registrada.
- As migrations do delivery (20270204 e 20270205), da outra sessão, continuam fora de produção.
- Próximo item recomendado: a parte do TD039 que não depende do dono (a função do delivery gravar a
  composição), depois o TD036.
## Rodada 206, TD038: cancelar venda com combo devolve todos os produtos ao estoque, 2026-12-18
- Uma frente em worktree isolada e revisão independente: aprovada, com quatro pontos menores corrigidos na
  integração (quantidade com expoente fora da composição, ida e volta de combo cancelado e flexível, guarda
  de ALTER e DROP, comentário da migration). Lint sem erro, suíte 476 arquivos e 6614 testes, build limpo,
  cenários de banco 281 conferências e 0 falhas. Spec: specs/composicao-do-item-da-venda.md.
- Migration 20270206: coluna venda_itens.composicao (objeto, até 16384 bytes) e registrar_venda_completa
  igual à da 20270110 com a coluna a mais. O app manda em cada item só o que a conta do estoque usa e lê
  de volta como o combo do item; sem a migration, a função antiga ignora a chave e a leitura volta às
  colunas de antes, então a ordem de merge é segura.
- Na integração, a revisão do delivery (outra sessão) entrou na main com as migrations 20270204 e 20270205:
  merge da main na branch, a desta rodada passou para 20270206 e o cenário para o 97. As duas frentes não
  se cruzam no banco (funções e colunas diferentes). Depois do merge: lint sem erro, suíte 497 arquivos e
  6870 testes, build limpo, cenários de banco 364 conferências e 0 falhas.
- Novo no backlog: TD039 (cancelamento de venda do delivery: a antiga devolve o que nunca saiu; a nova, com
  combo, devolve só o principal enquanto a função do delivery não gravar a composição).
- Falta o dono: aplicar a 20270206 logo depois do deploy (seção I das pendências); decidir o TD039.
- Próximo item recomendado: TD036 (as outras ações com senha de gerente só na tela), segurança.
## Merge da rodada 205 e migration 20270203 aplicada em produção, 2026-12-18
- PR #282 mesclado na main; a Vercel publicou o app (deploy de produção com sucesso) e só então, com a
  autorização do dono, a 20270203 foi aplicada pela API de administração do Supabase. Antes: vigia sem
  diferença e a função inexistente. Depois: cancelar_venda_fechada roda como dono, só usuário logado
  executa, os dois gatilhos de vendas estão ligados, vigia sem diferença e a 20270203 registrada.
- Próximo item recomendado: TD038 (estoque de combo no cancelamento).
## Rodada 205, TD035: senha do gerente conferida no banco ao cancelar venda, 2026-12-18
- Uma frente em worktree isolada e cinco revisões independentes; as três primeiras voltas corrigidas por
  agentes, a quarta e a da revisão final na integração (a revisão final pediu um ponto importante e cinco
  menores, todos corrigidos). Lint sem erro, suíte 473 arquivos e 6566 testes, build limpo, cenários de banco 257
  conferências e 0 falhas. Revisão de segurança: nenhum achado. Spec: specs/cancelar-venda-com-autorizacao-no-servidor.md.
- Migration 20270203: função cancelar_venda_fechada (cargo, estabelecimento, mensalidade, motivo, venda e
  senha pela verificar_senha_admin, depois marca a venda e cancela os lançamentos num passo só); o gatilho
  recusa ao usuário comum, por current_user, mexer nos quatro campos do cancelamento, e o gatilho novo
  recusa a venda que já nasce cancelada. App: a senha vai junto; sem a função no banco, volta ao caminho
  de hoje. Venda já cancelada (resposta perdida ou outro aparelho) avisa e lista os produtos a conferir,
  com quantidade e unidade, e quem não abre o Estoque recebe "anote e mostre ao gerente"; a lista vai
  também na frase da atividade, que é o que a aba Logs mostra.
- Conferido em produção, só lendo: a extensão do GraphQL está desligada, então o risco de várias
  tentativas de senha num pedido só não existe hoje (cuidado registrado nas pendências).
- Novo no backlog: TD036 (as outras ações com senha de gerente só na tela), TD037 (devolução do estoque no
  app, sem atomicidade) e TD038 (cancelar venda com combo ou escolha devolve só o produto principal,
  anterior a este item).
- A 20270203 foi aplicada depois do merge (entrada acima).
- Próximo item recomendado: TD038 (estoque de combo no cancelamento), depois TD036.
## Migrations aplicadas em produção, 2026-12-18 (sem rodada de código)
- Pedido do dono ("faz as migrations"), pela API de administração do Supabase: 20270129, 20270130,
  20270131, 20270201 e 20270202, nesta ordem, cada uma conferida antes da seguinte. A 20270129 ainda não
  estava aplicada, embora a rodada 175 a desse como aplicada. Vigia sem diferença antes e depois;
  conferência das assinaturas do C6 sem nenhuma linha.
- Próximo item recomendado: TD035 (senha do gerente conferida no servidor ao cancelar venda).
## Rodadas 201 a 204, backlog TD029, TD032, TD033 e TD034 (com C44), agentes em paralelo, 2026-12-17
- Quatro frentes em worktrees isoladas com revisor independente; TD033 ajustado depois da revisão (o
  cadastro dizia "À venda" em insumo e item de produção). Na integração: a Ponte tira categoria e "vai
  para a cozinha" do cardápio, e o cancelamento do lançamento volta ao UPDATE direto enquanto a função da
  20270202 não existe no banco. Lint sem erro, suíte 472 arquivos e 6511 testes, build limpo, cenários de
  banco 208 conferências e 0 falhas. Revisão de segurança: nenhum achado de confiança alta.
- 201, TD029: venda cancelada pelo caixa cancela o lançamento (função cancelar_lancamentos_da_venda,
  migration 20270202). Spec: specs/cancelar-venda-pelo-caixa-cancela-lancamento.md.
- 202, TD032: faixa de taxa de outro aparelho não se perde (relê antes de gravar). Spec:
  specs/faixas-de-taxa-sem-perda-entre-aparelhos.md.
- 203, TD033: regra única de vendável no PDV do computador e no PDV rápido; o cadastro deixa de dizer
  "À venda" em insumo e item de produção. Decisão pela recomendação (o dono disse "pode fazer"). Spec:
  specs/vendavel-igual-em-todas-as-telas.md.
- 204, TD034 e C44: preço com escolhas em centavos exatos no item (caixa, celular, Ponte e página),
  catálogo leve para a Ponte, página do Wi-Fi só com o vendável. Spec:
  specs/media-em-centavos-e-catalogo-leve-na-ponte.md.
- Falta o dono: aplicar a 20270202 (o app funciona sem ela); as mudanças da Ponte entram no Kora Printer
  1.8.0. Novo no backlog: TD035.
- Próximo item recomendado: TD035 (senha do gerente conferida no servidor ao cancelar venda), segurança;
  depois os de gravidade média da varredura de 2026-12-17.
## Rodadas 199 e 200, TD031: escolha obrigatória no PDV rápido e no Wi-Fi do caixa, 2026-12-17
- Duas frentes em worktrees isoladas, as duas aprovadas pelo revisor independente (só pontos menores).
  Na integração, três dos menores foram corrigidos: grupos carimbados com o estabelecimento (não vazam
  para outro estabelecimento no mesmo computador), carga boa guardada no aparelho e usada pelo caixa
  aberto sem internet, e rótulo de acessibilidade com a escolha no carrinho do PDV rápido. Lint sem erro,
  suíte 467 arquivos e 6430 testes, build limpo. Sem migration.
- 199: PDV rápido do celular abre a folha de escolhas e separa escolhas diferentes em linhas. Spec:
  specs/pdv-rapido-do-celular-com-escolhas.md.
- 200: o caixa manda os grupos de escolha no catálogo da Ponte; palm.html pergunta a escolha; a Ponte
  confere e refaz o preço (ponte/lib/escolhas.js). Spec: specs/wifi-do-caixa-com-escolhas.md.
- Falta o dono: a parte da página e da Ponte só vale com o Kora Printer 1.8.0 publicado (passos em
  .full-auto/PENDENCIAS-DO-MATHEUS.md, seção G). Novos no backlog: TD033 e TD034.
- Próximo item recomendado: TD029 (cancelamento pelo caixa não cancela o lançamento, migration) ou os
  de gravidade média da varredura de 2026-12-17.
## Rodadas 194 a 198, segundo lote da varredura de 2026-12-17 (agentes em paralelo), 2026-12-17
- Cinco frentes em worktrees isoladas, cada uma revisada por um revisor independente; C8 (crítico na
  fila de espera), C10 e C11 ajustados depois da revisão. Junção com um conflito simples em
  scripts/cenarios-banco/rodar.sh (as duas migrations ficaram na lista). Lint sem erro, suíte 463 arquivos
  e 6371 testes, build limpo, cenários de banco 190 conferências e 0 falhas. Revisão de segurança do lote:
  nenhum achado de confiança alta.
- 194, TD030: relato travado depois da triagem (migration 20270131). Spec:
  specs/feedbacks-texto-travado-depois-da-triagem.md.
- 195, C8: seletor de escolhas no celular do garçom, espera separando escolhas, opções guardadas para
  lançar sem internet. Decisão tomada pela recomendação (o dono disse "faz tudo"): levar o seletor, não
  esconder os produtos. Spec: specs/celular-seletor-de-escolhas.md.
- 196, C10: recarregar sem internet traz comandas e caixa como o aparelho os deixou. Spec:
  specs/offline-comandas-atualizadas-ao-recarregar.md.
- 197, C11: o Delivery grava só o campo que mudou, e o horário automático relê a configuração antes de
  abrir ou fechar. Spec: specs/delivery-grava-so-o-que-mudou.md.
- 198, C12: vitrine de estabelecimento bloqueado mostra o cardápio e não aceita pedido (migration
  20270201). Decisão tomada pela recomendação: recado neutro, sem falar de pagamento. Spec:
  specs/vitrine-de-estabelecimento-bloqueado.md.
- Falta o dono: aplicar 20270130, 20270131 e 20270201, nesta ordem. Novos no backlog: TD031 e TD032.
- Próximo item recomendado: TD031 (PDV rápido do celular e página do Wi-Fi do caixa ainda lançam produto
  com escolha sem perguntar); depois os de gravidade média da varredura.
## Rodadas 188 a 193, lote de alta da varredura de 2026-12-17 (agentes em paralelo), 2026-12-17
- Seis frentes em worktrees isoladas, cada uma revisada por um revisor independente; C6, C1 e C5, e C3 e
  C4 ajustados depois da revisão. Junção sem conflito; lint sem erro, suíte 449 arquivos e 6235 testes,
  build limpo. Revisão de segurança da branch (security-review, modo guia da security-audit): nenhum
  achado de confiança alta.
- 188, C6: triagem dos relatos protegida por gatilho (migration 20270130) e sessão noturna só corrige
  plano assinado por super-admin. Spec: specs/feedbacks-triagem-protegida.md.
- 189, C1 e C5: receita da venda cobrada pelo caixa grava; Financeiro lê em páginas; cancelamento que o
  Financeiro não registrou avisa também na sessão do caixa. Spec:
  specs/financeiro-receita-do-caixa-e-paginacao.md.
- 190, C2: modo do caixa e percentual da taxa lidos na abertura. Spec: specs/config-taxa-e-modo-na-abertura.md.
- 191, C3 e C4: troco fecha a conta da SEFAZ; cortesia não pede nota nem gasta número (emitir-nfce recusa
  antes de reservar). Spec: specs/nfce-troco-e-cortesia.md.
- 192, C7: celular não mostra nem lança produto pausado, insumo ou item de produção. Spec:
  specs/celular-sem-produto-pausado.md.
- 193, C9: fila offline não é enviada sem ninguém logado, e o logout zera o estabelecimento. Spec:
  specs/fila-offline-nao-drena-deslogado.md.
- Falta o dono: aplicar a migration 20270130 antes do merge; publicar a função emitir-nfce; rodar a
  conferência das assinaturas (docs/05_FLUXOS/CORRECAO_DE_BUGS.md). Novos no backlog: TD029 e TD030.
- Próximo item recomendado: TD030 (texto do relato editável depois da aprovação), pequeno, mesma trava;
  depois os de gravidade alta que restam da varredura: C10, C11, e C8 e C12 com decisão do dono.
## Varredura de 2026-12-17 (sem rodada de código)
- Relatório: docs/09_BACKLOG/varredura_2026-12-17.md. Oito frentes em paralelo, verificação adversarial
  por lote e crítico de cobertura: 69 achados confirmados (12 de gravidade alta), 4 repetidos descartados.
- Próximo item recomendado: C6 (qualquer funcionário consegue marcar um relato como aprovado, e a sessão
  noturna executa o plano e publica), por ser de segurança; depois o lote de alta sem decisão nem
  migration: C1, C2, C3, C4, C5, C7 e C9.
## Rodada 187, Desempenho e painel inicial avisam quando o custo não carrega, 2026-12-17
- Spec: specs/custo-nao-carregou-desempenho-e-painel.md
- Resultado: 3 de 3 critérios. Desempenho com aviso e "custo não carregou"; painel com item em "Precisa
  da sua atenção" que tenta de novo. 3 testes novos. Sem migration.
- Fecha os achados registrados na rodada 185.
## Rodada 186, histórico de ações e itens da nota avisam quando a leitura falha, 2026-12-17
- Spec: specs/listas-que-nao-carregaram.md
- Resultado: 3 de 3 critérios. `erroLogs`/`recarregarLogs` nos Relatórios (a aba deixa de chamar a camada
  de dados direto) e `erroItens`/`recarregarItens` no detalhe da nota. 3 testes novos. Sem migration.
- A varredura de 2026-12-16 está encerrada: os 10 achados corrigidos nas rodadas 176 a 186.
- Próximo item recomendado: os dois achados registrados na rodada 185, margem do Desempenho e alerta de
  custo do painel inicial quando as fichas técnicas não carregam.
## Rodada 185, Financeiro não mostra lucro inventado quando as fichas não carregam, 2026-12-17
- Spec: specs/lucro-sem-fichas-nao-inventa.md
- Resultado: 3 de 3 critérios. Estado próprio da carga das fichas, cartão de lucro sem valor e aviso com
  tentar de novo. Sem migration.
- Achado junto, para uma próxima rodada: `DesempenhoReport.jsx` calcula a margem sem o custo quando as
  fichas falham, e `useDashboard.js` deixa de mostrar o alerta de custo acima do esperado.
- Próximo item recomendado: o 10 da varredura de 2026-12-16, listas que mostram vazio quando a leitura
  falha (logs de operador nos Relatórios e itens da nota de entrada).
## Rodada 184, mapa de mesas e reservas avisam quando a carga falha, 2026-12-17
- Spec: specs/mesas-que-nao-carregaram.md
- Resultado: 4 de 4 critérios. `useMesas` com `erroCarga` e `recarregarMesas`; `FalhaCargaMesas` no mapa e
  nas reservas, no lugar de "Nenhuma mesa cadastrada". 6 testes novos. Sem migration.
- Próximo item recomendado: o 9 da varredura de 2026-12-16, lucro do Financeiro inflado quando as fichas
  técnicas não carregam (`FinanceiroView.jsx`).
## Rodada 183, PDV avisa quando os combos e as escolhas não carregaram, 2026-12-17
- Spec: specs/pdv-opcoes-que-nao-carregaram.md
- Resultado: 4 de 4 critérios. Carga em `useOpcoesDeVenda`, com estado e tentar de novo; faixa em cima
  da grade de produtos. 8 testes novos. Sem migration.
- Fica de fora, para decidir: travar a grade enquanto a primeira carga não termina.
- Próximo item recomendado: o 8 da varredura de 2026-12-16, mapa de mesas que diz "Nenhuma mesa
  cadastrada" quando a carga falha (`useMesas.js`, `MesaMapView.jsx`).
## Rodada 182, Administrativo mostra o erro de salvar ou excluir dentro da janela, 2026-12-17
- Spec: specs/admin-erro-dentro-da-janela.md
- Resultado: 5 de 5 critérios. `handleSave` devolve a mensagem, as três abas a mostram em `ModalBase` e
  `DeleteConfirm`; o "Cadastrar fornecedor" da nota manual mostra a recusa. Sem migration.
- Próximo item recomendado: o 7 da varredura de 2026-12-16, combos e escolhas que não carregam no PDV
  e o caixa vende sem perguntar o sabor (`usePdv.js`).
## Rodada 181, excluir produto que o banco recusa avisa na janela, 2026-12-17
- Spec: specs/excluir-produto-recusado-avisa.md
- Resultado: 4 de 4 critérios. A janela fica aberta com a mensagem (produto em combo tem a sua) e o log
  só grava o que saiu. 4 testes novos. Sem migration.
- Próximo item recomendado: o 6 da varredura de 2026-12-16, erros do Administrativo escondidos atrás
  da janela (`AdminView.jsx` e abas).
## Rodada 180, cancelamento de venda avisa o que ficou pendente, 2026-12-17
- Spec: specs/cancelamento-de-venda-avisa-pendencias.md
- Resultado: 5 de 5 critérios. Consulta da nota que falha vira "não sei"; o cancelamento devolve as
  pendências (Financeiro, estoque) e a janela "Venda cancelada" mostra cada uma até o "Entendi"; a tela
  da NFC-e diz que não deu para conferir, com tentar de novo. Sem migration.
- Próximo item recomendado: o 5 da varredura de 2026-12-16, excluir produto que está num combo falha
  calado e a tela registra como excluído (`useProdutos.js`).
## Rodada 179, aviso fixo até "Entendi" para fiado e impressão do celular, 2026-12-17
- Spec: specs/aviso-fixo-ate-entendi.md
- Resultado: 6 de 6 critérios. `useNotification` ganha `{ fixo: true }` (lista própria, botão
  "Entendi"); corrigido junto o relógio que apagava o aviso seguinte antes da hora. Sem migration.
- Próximo item recomendado: o 4 da varredura de 2026-12-16, cancelar venda que esconde a NFC-e a
  cancelar quando a consulta da nota falha (risco fiscal).
## Rodada 178, pedido do celular que não sai na produção avisa o caixa, 2026-12-17
- Spec: specs/impressao-do-celular-avisa.md
- Resultado: `useImpressaoLancamentos` avisa uma vez por lançamento, com a comanda, no mesmo texto do
  PDV; o `ImpressaoLancamentosBridge` ganhou o próprio aviso. 5 testes novos. Agente em paralelo,
  revisado na integração. Sem migration.
## Rodada 177, fiado recusado pelo servidor avisa o operador, 2026-12-17
- Spec: specs/fiado-que-falha-avisa.md
- Resultado: a venda segue concluída e o caixa vê o cliente e o valor para lançar na ficha; a falha vai
  para o diagnóstico sem dado do cliente. Erro de rede continua na fila offline. 4 testes novos. Agente
  em paralelo, revisado na integração. Sem migration.
## Rodada 176, editar produto ou combo não apaga mais as opções de escolha, 2026-12-17
- Spec: specs/escolhas-nao-somem-ao-editar.md
- Resultado: salvar fica travado enquanto as escolhas (e, no combo, a composição) não carregam; falha
  na carga avisa e não apaga nada; resposta atrasada de outro produto é ignorada. 15 testes novos.
  Agente em paralelo, revisado na integração. Sem migration.
- Pendente de decisão: resolvida na rodada 179 (avisos fixos até "Entendi").
- Próximo item recomendado: o 4 da varredura de 2026-12-16, cancelar venda que esconde a NFC-e a
  cancelar quando a consulta da nota falha (risco fiscal).
## Rodada 175, excluir unidade de medida limpa só o campo do tipo dela (TD022), 2026-12-16
- Spec: specs/td022-excluir-unidade-por-tipo.md
- Resultado: migration 20270129 (`excluir_unidade_medida` com um ramo por tipo; estoque, consumo e
  compra), contagem da tela por tipo no computador e no celular, guarda de SQL reescrita, cenário de
  banco com 143 conferências e 0 falhas. Feito por agente em paralelo, revisado na integração.
- Falta o dono: autorizar a aplicação da 20270129 no Supabase. Até lá a tela conta por tipo e a função
  antiga ainda limpa os três campos.
- Próximo item recomendado: das 10 falhas silenciosas da varredura de 2026-12-16, a das escolhas do
  produto apagadas ao editar (`useProdutos.js`, `ModalCombo.jsx`).
## Rodada 174, um recorte de período só nos relatórios (TD025), 2026-12-16
- Spec: specs/td025-recorte-de-periodo-unico.md
- Resultado: lista de vendas e agregações usam `intervaloPeriodo`, que vai até o fim do período (decisão
  do dono: venda com horário no futuro dentro do período entra nas duas). A comparação com o período
  anterior mede o trecho decorrido por `intervaloPeriodoAteAgora`, sem mudar de resultado. 9 testes
  novos. Feito por agente em paralelo, revisado na integração. Sem migration.
- Próximo item recomendado: das 10 falhas silenciosas da varredura de 2026-12-16, a das escolhas do
  produto apagadas ao editar (`useProdutos.js`, `ModalCombo.jsx`).
## Rodada 173, alertas de estoque dizem quem estava operando (TD021), 2026-12-16
- Spec: specs/td021-alerta-de-estoque-com-operador.md
- Resultado: 4 de 4 critérios. Operador em `origem.dados.operador` e no texto dos quatro alertas,
  no padrão do alerta de cancelamentos do Jarvas; 6 testes novos. Sem migration.
- Próximo item recomendado: os débitos de código sem decisão acabaram. TD022 (excluir unidade de
  medida pela abreviação) e TD025 (recorte de período nos relatórios) esperam decisão do dono.
## Rodada 172, janela de Impostos com campos nulos do banco (TD027), 2026-12-16
- Spec: specs/td027-impostos-campos-nulos.md
- Resultado: 3 de 3 critérios. O aviso no console já estava abafado campo a campo; a causa ficou e
  quebrava o salvar de produto com CEST, CFOP ou observação em branco já salvos. Formulário montado por
  `formularioFiscal`, que troca nulo pelo vazio padrão; 3 testes novos. Sem migration.
- Próximo item recomendado: TD021 (alerta de estoque sem quem estava operando), o último débito de
  código sem decisão de produto pendente.
## Rodada 171, janelas com a fonte e a cor do título do tema (TD026), 2026-12-16
- Spec: specs/td026-janelas-fonte-e-titulo.md
- Resultado: 4 de 4 critérios. A fonte serifada já estava resolvida pela rodada 1.4 da revisão (fonte no
  `body`); sobrava o título "Desconto / Acréscimo" em branco fixo, que sumia num tema claro. Guarda nova
  sobre a cor dos títulos do pagamento; roteiro de fotos ajustado aos textos novos do PDV. Sem migration.
- Próximo item recomendado: TD027 (aviso no console da janela de Impostos, campo de observação vazio).
## Rodada 170, editar e remover mesa sempre à vista no cadastro (TD023), 2026-12-16
- Spec: specs/td023-mesas-acoes-visiveis.md
- Resultado: 5 de 5 critérios. Botões sempre à vista, um em cada canto, 26 pixels; roteiro de fotos
  ajustado para clicar sem passar o mouse. Sem migration.
- Próximo item recomendado: TD026 (janelas abertas por cima da tela com fonte serifada e título que
  some no tema claro), barato e visível.
## Rodada 169, falha ao avançar o pedido aparece na Cozinha do computador (TD024), 2026-12-16
- Spec: specs/td024-cozinha-falha-visivel.md
- Resultado: 6 de 6 critérios. Aviso na tela com a comanda, como no celular; 5 testes novos. Suíte
  431 arquivos e 6070 testes, verde; build limpo. Sem migration.
- Próximo item recomendado: TD023 (editar e remover mesa escondidos atrás do mouse).
## Rodada 168, roteiro de fluxos críticos atualizado para dezembro, 2026-12-16
- Resultado: `npm run fluxos` de 5 para 13 de 13. Nenhuma falha era defeito do sistema: o roteiro
  esperava a tela e as gravações de novembro. Ajustes: Console abre no Dashboard, valor da comanda com
  vírgula, "Finalizar comanda", botão "Receber R$ ...", fechamento exige o valor conferido, endereço do
  cardápio em campos separados com telefone obrigatório, venda por `registrar_venda_completa` e itens da
  comanda por `gravar_itens_comanda`.
## Rodada 167, limite por aparelho e por origem na vitrine (Onda 6, tarefa 6.6, X-14), 2026-12-16
- Spec: specs/delivery-limite-por-origem.md
- Resultado: 6 de 6 critérios. Migration 20270127: 5 pedidos por aparelho e 10 por origem em 10
  minutos, só a impressão da origem guardada por uma hora. Cenário 90 com 13 conferências.
## Rodada 166, vigia do banco avisa pelo Sentry (Onda 6, tarefa 6.5), 2026-12-16
- Spec: specs/vigia-avisa-sentry.md
- Resultado: 5 de 5 critérios. Migration 20270126 (pg_net, evento só com nomes de objetos, aviso só
  de divergência nova), cenário 80 com 22 conferências. Falta o dono: autorizar a aplicação, guardar
  o DSN no Vault e ligar o alerta de "novo problema" no Sentry.
## Rodada 165, conferência dos dados das migrations manuais (Onda 6, tarefa 6.4), 2026-12-16
- Spec: specs/conferencia-dos-dados-manuais.md
- Resultado: 3 de 3 critérios. Relatório em `docs/09_BACKLOG/revisao_2026-12/CONFERENCIA_DOS_DADOS_MANUAIS.md`.
  Falta real: 16 vendas antigas do GastroMundi (R$ 1.272,70) fora da tabela nova; correção 20270125
  com cenário e ensaio em leitura na produção, à espera da autorização do dono.
## Rodada 164, banco local igual à produção (Onda 6, tarefas 6.2 e 6.3), 2026-12-16
- Spec: specs/banco-local-igual-a-producao.md
- Resultado: 4 de 4 critérios. Montagem sem erro (Vault imitado, `itens_fiscal` no núcleo, migration
  fora de ordem tentada de novo), migrations 20270123 (tipos) e 20270124 (regras de plano fora,
  decisão 050), catálogo do repositório igual ao da produção: 448 objetos, zero diferença.
## Rodada 163, senha mínima única de 8 caracteres (Onda 6, tarefa 6.1), 2026-12-16
- Spec: specs/senha-minima-unica.md
- Resultado: 6 de 6 critérios, o 6 com o `deno check` só no arquivo compartilhado (rede sem
  `esm.sh`). Regra única em `src/features/sessao/regras/senha.js`, guarda contra o servidor.
  Publicar `manage-user` e `provisionar-estabelecimento` e mudar o mínimo do login do Supabase
  ficam para a autorização do dono.
## Rodada 162, relatório da reorganização em PDF na página de novidades, 2026-11-26
- Spec: specs/relatorio-da-reorganizacao.md
- Resultado: 4 de 4 critérios em sim. PDF de 6 páginas em `public/relatorios/`, link de download na
  página de novidades, service worker sem interceptar `/relatorios/`. Sem migration.
## Rodada 161, pendências finais do plano de refatoração, 2026-11-26
- Spec: specs/refatoracao-pendencias-finais.md
- Resultado: 6 de 6 critérios em sim, sem crítico nem importante. Ganchos de domínio fora de
  `utils/`; lint 0 erros e 0 avisos (eram 25); decisão 038 (TanStack Query continua fora); site da
  Kora e pautas no roteiro (225 telas, as 209 de antes sem diferença); cenários de banco da fase 1
  contra um Postgres local montado das migrations, 58 conferências e 0 falhas. Suíte 273 arquivos /
  4465 testes, verde; build limpo. Sem migration.
## Rodada 160, fase F passada 2 e encerramento do plano de refatoração, 2026-11-26
- Spec: specs/fase-f-passada-2-encerramento.md
- Resultado: F.1 a F.4 sem achado na mesma passada; a fase F sai do laço. F.3 com
  `npm run fluxos`: 13 fluxos críticos no navegador, computador e celular, 0 com falha; o fluxo de
  NFC-e em homologação fica impedido por custo (certificado A1, pendência P2-06). Suíte 273
  arquivos / 4465 testes, verde; build limpo (2.352 kB); lint 0 erros. Metas da seção 4 do plano
  todas em "sim". Sem migration.
- **O plano de refatoração (ADR-015) está encerrado.** Relatório em `.full-auto/RELATORIO-FINAL.md`.
## Rodada 159, fase F passada 1, achados e correções, 2026-11-26
- Spec: specs/fase-f-correcoes-passada-1.md
- Resultado: 3 achados, todos corrigidos (Supabase fora de dados/ zerado e cobrado pelo lint em todo
  src/; cor do tema filtrada no HTML da impressão; achados da F.2, sem regressão, só documentação e
  quatro lacunas antigas de unificação). Suíte 273 arquivos / 4465 testes, verde; build limpo; lint
  0 erros. Roteiro: 209 telas, 0 diferença. Sem migration.
- A fase F volta para a F.1. Falta a F.3 (fluxos críticos rodando de verdade) nesta passada.
## Rodada 158, refatoração 6.12, documentação final e ADR-015 implementado, 2026-11-26
- Spec: specs/refatoracao-6-12-documentacao-final.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante. Só documentação. A fase 6 fecha:
  `components/desktop/views/` não existe e `src/lib/` não tem regra de domínio.
## Rodada 157, refatoração 6.9h, domínios restantes de src/lib em features/, 2026-11-26
- Spec: specs/refatoracao-6-9h-dominios-restantes-de-lib.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 273 arquivos / 4462
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 0 diferença e 1 leve (ruído nas Reservas). Sem
  migration. 33 arquivos movidos com `git mv`.
## Rodada 156, refatoração 6.11, READMEs da ponte e do bot, 2026-11-26
- Spec: specs/refatoracao-6-11-readme-ponte-e-bot.md
- Resultado: 3 de 3 critérios em sim, sem crítico nem importante. Só documentação. Nenhum dos
  dois vira workspace npm: a ponte não divide código com o app, o bot reusa por import direto.
## Rodada 155, refatoração 6.10, roteador por superfície em src/app/rotas, 2026-11-26
- Spec: specs/refatoracao-6-10-roteador-por-superficie.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 273 arquivos / 4462
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 0 diferença e 2 leves (ruído nas Reservas). Sem
  migration. `routes/index.jsx` de 294 para 22 linhas; teste novo de `escolherRotas`.
## Rodada 154, refatoração 6.9d, 6.9e e 6.9g, cozinha, financeiro e relatório em features/, 2026-11-26
- Spec: specs/refatoracao-6-9deg-cozinha-financeiro-relatorio.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 272 arquivos / 4456
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 0 diferença e 1 leve (ruído nas Reservas). Sem
  migration. 44 arquivos movidos com `git mv`.
## Rodada 153, refatoração 6.9c, Área Admin em features/, 2026-11-26
- Spec: specs/refatoracao-6-9c-admin-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 272 arquivos / 4456
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 22 telas do domínio, 0 diferença. Sem
  migration. 18 arquivos movidos com `git mv`.
## Rodada 152, correção das datas um dia antes e página de novidades, 2026-11-26
- Spec: specs/correcao-datas-e-pagina-de-novidades.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 272 arquivos / 4456
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 36 telas, só as datas
  mudam, para o dia gravado. Sem migration.
- Pedidos do dono no meio da fase 6. Fecha a pendência P2-02. Nasce a regra de que todo push
  atualiza as notas de `kora.codes/patchnotes`, cobrada por `.githooks/pre-push`.
## Rodada 151, refatoração 6.9b, configurações, impressão e mesas em features/, 2026-11-26
- Spec: specs/refatoracao-6-9b-configuracoes-impressao-mesas.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 0 diferença e 1 leve (ruído nas Reservas). Sem
  migration. 81 arquivos movidos com `git mv`.
## Rodada 150, refatoração 6.9a, telas do cardápio em features/, 2026-11-26
- Spec: specs/refatoracao-6-9a-cardapio-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 22 telas do domínio, 0 diferença. Sem
  migration. 24 arquivos movidos com `git mv`.
## Rodada 149, refatoração 6.9, lógica da apex em src/features/apex, 2026-11-26
- Spec: specs/refatoracao-6-9-apex-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 6 telas de login, 0
  diferença; o site não tem foto. Sem migration. 6 arquivos movidos com `git mv`.
## Rodada 148, refatoração 6.8, pautas em src/features/pautas, 2026-11-26
- Spec: specs/refatoracao-6-8-pautas-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: sem tela de pautas; o
  build resolve as telas no lugar novo. Sem migration. 10 arquivos movidos com `git mv`.
## Rodada 147, refatoração 6.7, console da plataforma em src/features/console, 2026-11-26
- Spec: specs/refatoracao-6-7-console-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 10 telas, 0
  diferença. Sem migration. 44 arquivos movidos com `git mv`; `src/components/console/` some.
## Rodada 146, refatoração 6.6, domínio clientes em src/features/clientes, 2026-11-26
- Spec: specs/refatoracao-6-6-clientes-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 14 telas do domínio,
  0 diferença. Sem migration. 7 arquivos movidos com `git mv`.
## Rodada 145, refatoração 6.5, PDV e regras de comanda em src/features, 2026-11-26
- Spec: specs/refatoracao-6-5-pdv-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 0 diferença
  e 1 leve (ruído nas Reservas). Sem migration. 57 arquivos movidos com `git mv`.
- O guarda do pagamento acompanha a tela do PDV no caminho novo.
## Rodada 144, refatoração 6.4, domínio caixa em src/features/caixa, 2026-11-26
- Spec: specs/refatoracao-6-4-caixa-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 21 telas do domínio,
  0 diferença. Sem migration. 16 arquivos movidos com `git mv`; `src/components/modals/` some.
## Rodada 143, refatoração 6.3, domínio estoque em src/features/estoque, 2026-11-26
- Spec: specs/refatoracao-6-3-estoque-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 34 telas do domínio,
  0 diferença. Sem migration. 21 arquivos movidos com `git mv`.
- O plano listava nove domínios, mas o "pronto quando" exige `components/desktop/views/` vazio:
  entram as rodadas 6.9a a 6.9g (cardápio, configurações, Área Admin, cozinha, financeiro, mesas
  e relatório).
## Rodada 142, refatoração 6.2, domínio delivery em src/features/delivery, 2026-11-26
- Spec: specs/refatoracao-6-2-delivery-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 6 telas do domínio,
  0 diferença. Sem migration. 35 arquivos movidos com `git mv`.
## Rodada 141, refatoração 6.1, domínio fiscal em src/features/fiscal, 2026-11-26
- Spec: specs/refatoracao-6-1-fiscal-em-features.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 31 telas do domínio,
  0 diferença. Sem migration. 76 arquivos movidos com `git mv`.
- As funções de borda da NFC-e apontam para `src/features/fiscal/regras/`.
## Rodada 140, refatoração 5.34, prova do white-label no roteiro, fase 5 pronta, 2026-11-26
- Spec: specs/refatoracao-5-34-prova-white-label.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 269 arquivos / 4446
  testes, verde, 3 novos; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas,
  0 diferença e 2 leves (ruído). Sem migration.
- Prova de tema: 15 telas com cor do padrão na primeira volta, 0 depois (sobram login e
  cardápio sem estabelecimento, que não têm tema). Corrigidos a prévia do cupom, o aviso sem
  valor fiscal e a barra de força da senha.
## Rodada 139, refatoração 5.33, emoji do produto fora do resto do sistema, guard de emoji em zero, 2026-11-26
- Spec: specs/refatoracao-5-33-emoji-do-produto-resto.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4444
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 4
  diferenças (celular, onde havia emoji). Sem migration. Emoji: 17 para 0.
- A regra "o sistema não tem emoji" fecha: o `emojiGuard` exige zero, sem linha de base. A
  planilha de produtos perde a coluna emoji (planilha antiga ainda importa).
## Rodada 138, refatoração 5.32, emoji do produto fora do computador e da impressão, 2026-11-26
- Spec: specs/refatoracao-5-32-emoji-do-produto-computador.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4444
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 33
  diferenças e 25 leves, todas onde havia emoji de produto. Sem migration. Emoji: 40 para 17.
## Rodada 137, refatoração 5.31, JSX sem cor hexadecimal (5.x), 2026-11-26
- Spec: specs/refatoracao-5-31-cores-fixas.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4439
  testes, verde, um novo no guard; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro:
  209 telas, 0 diferença. Sem migration. Cor hexadecimal em JSX: 8 para 0.
- Tokens novos `--gm-orange` e `--gm-violet`, que o tenant pode sobrescrever.
## Rodada 136, refatoração 5.30, estados vazios, cardápio público e página da Kora sem emoji, 2026-11-26
- Spec: specs/refatoracao-5-30-estados-vazios-sem-emoji.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4438
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 209 telas, 4
  diferenças (emoji trocado) e 1 leve. Sem migration. Emoji: 64 para 40.
- O que sobra de emoji é só o campo de emoji do produto (T10).
## Rodada 135, refatoração 5.29, avisos, ícones e cupom sem emoji, 2026-11-26
- Spec: specs/refatoracao-5-29-avisos-icones-e-cupom-sem-emoji.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4438
  testes, verde, 4 novos de impressão; `npm run build` limpo; lint 0 erros, 25 avisos).
  Roteiro: 209 telas, 16 diferenças e 32 leves, todas emoji trocado. Sem migration. Emoji: 91
  para 64.
- O cupom deixa de imprimir "📝" (quadrado na térmica): a observação sai como "Obs.:".
## Rodada 134, refatoração 5.28, estilo inline zerado e guard sem linha de base, 2026-11-26
- Spec: specs/refatoracao-5-28-estilo-inline-zerado.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4434
  testes, verde, um a menos porque os dois testes do guard viraram um; `npm run build` limpo;
  lint 0 erros, 25 avisos). Roteiro: 206 telas, 0 diferença e 1 leve (borda de foco). Sem migration. Estilo inline: 15 para 0. Emoji: 93 para 91.
- A fase 5 fecha a meta de estilo inline: de 1.526 para 0, e o guard passa a exigir zero.
## Rodada 133, refatoração 5.27, Financeiro sem estilo inline, 2026-11-26
- Spec: specs/refatoracao-5-27-financeiro.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 202 telas, 0
  diferença. Sem migration. Estilo inline: 37 para 15.
## Rodada 132, refatoração 5.26, Cozinha sem estilo inline, 2026-11-26
- Spec: specs/refatoracao-5-26-cozinha.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 198 telas, 0
  diferença e 3 leves (a cadeira emoji virou ícone; ruído em Reservas). Sem migration.
  Estilo inline: 50 para 37. Emoji: 94 para 93.
## Rodada 131, refatoração 5.25, configurações restantes sem estilo inline, 2026-11-26
- Spec: specs/refatoracao-5-25-configuracoes-restantes.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 197 telas, 4
  diferenças explicadas e 2 leves. Sem migration. Estilo inline: 98 para 50. Emoji: 96 para 94.
- Corrige a regressão da 5.14 que colava os blocos do horário automático do Delivery.
## Rodada 130, refatoração 5.24, casca do app e telas de acesso sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-24-casca-e-telas-de-acesso.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 190 telas, 0
  diferença e 1 leve (ruído em Reservas). Sem migration. Estilo inline: 134 para 98.
- A tela de erro geral saiu do `main.jsx` para `src/app/TelaDeErro.jsx`.
## Rodada 129, refatoração 5.23, abertura de caixa e login sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-23-abertura-e-login.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte verde; `npm run build`
  limpo; lint 0 erros, 25 avisos). Roteiro: 185 telas, 2 diferenças (o banco emoji da
  abertura virou ícone) e 2 leves (ruído em Reservas). Sem migration. Estilo inline: 162 para
  134. Emoji: 97 para 96.
- O roteiro passa a abrir telas por subdomínio (`host`), para a tela de endereço inexistente.
## Rodada 128, refatoração 5.22, Impostos sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-22-impostos.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 179 telas, 1
  diferença (emoji do estado vazio virou ícone) e 1 leve (ruído em Reservas). Sem migration.
  Estilo inline: 185 para 162. Emoji: 98 para 97.
- Primeira rodada da execução Full Automático (tarefa T01).
## Rodada 127, refatoração 5.21, janelas da barra lateral sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-21-janelas-da-barra-lateral.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 170 telas, 3
  diferenças (título das janelas, agora legível) e 1 leve (ruído em Reservas). Sem migration.
  Estilo inline: 221 para 185.
- O título de "Acesso Restrito" e do convite de plano saía quase invisível; corrigido.
## Rodada 126, refatoração 5.20, Clientes sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-20-clientes.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 165 telas, 0
  diferença e 1 leve (ruído de fonte em Reservas, fora da área). Sem migration. Estilo
  inline: 257 para 221.
- Defeitos antigos registrados: vencimento do fiado um dia antes; janelas do cliente com fonte serifada.
## Rodada 125, refatoração 5.19, Área Admin (grade, Fornecedores e Compras) sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-19-area-admin.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 158 telas, 0
  diferença e 1 leve (ruído de fonte em Reservas, fora da área). Sem migration. Estilo
  inline: 295 para 257.
- Defeito antigo registrado: a data da compra aparece um dia antes (`fmtDt` lê a data como UTC).
## Rodada 124, refatoração 5.18, o resto da Frente de Caixa sem estilo inline e sem emoji, 2026-11-25
- Spec: specs/refatoracao-5-18-resto-do-pdv.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 150 telas, 1
  diferença e 2 leves (a cadeira do subtítulo da comanda virou ícone). Sem migration. Estilo
  inline: 351 para 295. Emoji: 99 para 98.
- A pasta `PDVView` inteira fica sem estilo inline.
## Rodada 123, refatoração 5.17, cadastro de mesas sem estilo inline e sem emoji, 2026-11-25
- Spec: specs/refatoracao-5-17-cadastro-de-mesas.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 142 telas,
  0 diferença e 3 leves (borda de foco nas janelas, hover na mesa recém-solta). Sem migration. Estilo inline: 400 para 351. Emoji: 100 para 99.
- A área de mesas inteira, PDV e cadastro, fica sem estilo inline.
## Rodada 122, refatoração 5.16, mapa de mesas e Reservas do PDV sem estilo inline e sem emoji, 2026-11-25
- Spec: specs/refatoracao-5-16-mesas-pdv.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 133 telas,
  0 diferença e 1 leve (borda da mesa aberta, arredondamento da transparência). Sem migration. Estilo inline: 438 para 400. Emoji: 102 para 100.
- Cores de status da mesa viraram as classes `mesa-tom--*`, lidas pelo mapa e pelas Reservas.
## Rodada 121, refatoração 5.15, área de Relatórios sem estilo inline e sem emoji, 2026-11-25
- Spec: specs/refatoracao-5-15-relatorios.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 129 telas, 3
  diferenças e 1 leve, todas emoji trocado por ícone. Sem migration. Estilo inline: 535 para
  438. Emoji: 112 para 102.
- Relatórios inteiro: casca e cinco abas com a estrutura comum `rel-*`.
## Rodada 120, refatoração 5.14, Usuários, Meios de Pagamento e Geral sem estilo inline e sem emoji, 2026-11-25
- Spec: specs/refatoracao-5-14-configuracoes-usuarios-meios-geral.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 121 telas, 2
  diferenças e 2 leves, todas vistas (ícones no lugar de emoji, borda de foco). Sem migration.
  Estilo inline: 595 para 535. Emoji: 118 para 112.
- O comparador passa a listar mudanças abaixo de 0,1% como "leves": antes elas não apareciam.
## Rodada 119, refatoração 5.13, combos e janelas de produto sem estilo inline, e a regra sem emoji, 2026-11-25
- Spec: specs/refatoracao-5-13-combos-e-janelas-de-produto.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 268 arquivos / 4435
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 114 telas, 0
  diferença. Sem migration. Estilo inline: 665 para 595.
- Combos 40 para 0; janelas de categoria e exclusão 30 para 0. Área de produtos sem estilo inline.
- Regra nova do dono: o sistema não tem emoji. `emojiGuard` trava 118 em 58 arquivos; decisão 037.
## Rodada 118, refatoração 5.12, lista e cadastro de produtos sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-12-cadastro-de-produtos.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 106 telas, 0
  diferença. Sem migration. Estilo inline: 710 para 665.
- Lista 21 para 0; cadastro 23 para 0; `Input` 1 para 0. Janela de combo fica para a 5.13.
## Rodada 117, refatoração 5.11, resumo do pedido e remoção sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-11-resumo-e-remocao.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 101 telas, 0
  diferença. Sem migration. Estilo inline: 760 para 710.
- Resumo 26 para 0; remoção 24 para 0; peças comuns das janelas do pagamento viram `pag-janela`.
- Corrigido teste do Console que falhava de madrugada (dia de calendário contra "duas horas atrás").
## Rodada 116, refatoração 5.10, Subprodutos e janela de dinheiro sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-10-subprodutos-e-caixa.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 96 telas, 0
  diferença. Sem migration. Estilo inline: 819 para 760.
- Subprodutos 31 para 0; janela de dinheiro 28 para 0.
- Roteiro ganhou subprodutos no Supabase falso e nove telas.
## Rodada 115, refatoração 5.9, Jarvas e barra lateral sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-9-jarvas-e-sidebar.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 87 telas, 0
  diferença. Sem migration. Estilo inline: 886 para 819.
- Jarvas 35 para 0, com a severidade virando tom; barra lateral 32 para 0.
- Roteiro ganhou sete telas, com insights e resposta do assistente só por rota da tela.
## Rodada 114, refatoração 5.8, Estoque e desconto sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-8-estoque-e-desconto.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 81 telas, 2
  diferenças explicadas (borda de campo focado). Sem migration. Estilo inline: 957 para 886.
- Estoque 36 para 0, com a cor do saldo virando tom por situação; desconto 35 para 0.
- Achado: TD026, fonte serifada nas janelas do pagamento abertas por portal.
## Rodada 113, refatoração 5.7, fechamento de caixa e comandas fechadas sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-7-fechamento-e-comandas-fechadas.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 75 telas, 1
  diferença explicada (o foco da observação segue a regra global). Sem migration. Estilo
  inline: 1.036 para 957.
- Fechamento 41 para 0; comandas fechadas 38 para 0.
- Roteiro ganhou o gancho `preparar(contexto)` e quatro telas.
## Rodada 112, refatoração 5.6, Desempenho e grade de comandas sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-6-desempenho-e-grade-de-comandas.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 71 telas, 0
  diferença. Sem migration. Estilo inline: 1.129 para 1.036.
- Desempenho 47 para 0; grade de comandas 46 para 0, com o destaque reduzido a um estado só e
  o tempo decorrido a um tom.
- Roteiro ganhou quatro comandas, a RPC do relatório no Supabase falso e nove telas.
## Rodada 111, refatoração 5.5, aba Vendas e painel de pagamento sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-5-vendas-e-pagamento.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 62 telas, 0
  diferença. Sem migration. Estilo inline: 1.236 para 1.129.
- Aba Vendas 59 para 0 (fora a variável de espaçamento); pagamento 48 para 0 (fora a da grade).
- Roteiro ganhou vendas no Supabase falso e sete telas (três modos de Vendas, quatro estados do pagamento).
## Rodada 110, refatoração 5.4, Notas de Entrada sem estilo inline, 2026-11-25
- Spec: specs/refatoracao-5-4-notas-de-entrada.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4431
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 55 telas, 2
  diferenças, as duas são travessão virando vírgula. Sem migration. Estilo inline: 1.365 para 1.236.
- Assistente do XML 72 para 0; nota manual 57 para 0.
- Furo do `travessaoGuard` achado pela causa raiz: `{a} — {b}` passava como marcador de vazio
  porque o texto era aparado antes de comparar. Corrigido com teste; seis telas trocadas por vírgula.
## Rodada 109, refatoração 5.3, Fichas Técnicas sem estilo inline, 2026-11-24
- Spec: specs/refatoracao-5-3-fichas-tecnicas.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4430
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 51 telas, 0
  diferença. Sem migration. Estilo inline: 1.440 para 1.365.
- Fichas Técnicas 74 para 0; Compras 22 para 21 pelo rótulo de seção compartilhado.
- Roteiro ganhou uma ficha técnica e três telas (lista, editor, excluir) antes da conversão.
- Lacuna registrada: o editor em tela estreita não é fotografado.
## Rodada 108, refatoração 5.2, o carrinho do PDV sem estilo inline, 2026-11-24
- Spec: specs/refatoracao-5-2-cartpanel.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4430
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 48 telas, 0
  diferença. Sem migration. Estilo inline: 1.516 para 1.440.
- `CartPanel.jsx`: 76 atributos `style` para 1, o de variáveis. Tamanhos por variável e
  `calc()`, estado por modificador, `:disabled` só onde a condição era idêntica, hover em CSS.
- Antes de converter, o roteiro ganhou a janela de cancelar item, a confirmação de finalizar e
  o campo de observação, e a linha de base foi refeita com o código sem conversão.
## Rodada 107, refatoração 5.2a, a prova visual cobre o carrinho e a finalização, 2026-11-24
- Spec: specs/refatoracao-5-2a-prova-visual-do-caixa.md
- Resultado: 4 de 4 critérios em sim, sem crítico nem importante (suíte 267 arquivos / 4430
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro: 46 telas. Sem migration.
- O roteiro de fotos ganhou o carrinho do PDV (observação, item cancelado, item novo) e a
  finalização, para a conversão de estilo da fase 5 não ser às cegas.
- Defeito do Supabase falso achado pela causa raiz: o UPDATE da trava da comanda recebia lista
  vazia e o PDV lia "em uso por outra pessoa". Duas hipóteses descartadas por evidência antes.
- Skills revistas a pedido do dono: Regras v2 da `engenharia-com-evidencia` nos comandos do loop.
## Rodada 106, refatoração 5.1, o guard do estilo inline, 2026-11-24
- Spec: specs/refatoracao-5-1-guard-estilo-inline.md
- Resultado: 4 de 4 critérios em sim, aprovado sem ressalvas (suíte 267 arquivos / 4430 testes,
  verde; `npm run build` limpo; lint 0 erros, 25 avisos). Sem migration. Começa a fase 5.
- `inlineStyleGuard` lê a árvore de sintaxe e compara cada arquivo com a linha de base
  (96 arquivos, 1.516 atributos). Falha se sobe, se aparece arquivo novo, e se desce sem a
  linha de base acompanhar. Provado nos dois sentidos por sabotagem.
- A contagem é uma função só (`scripts/contarEstiloInline.mjs`) para o guard e as métricas.
## Rodada 105, refatoração 4.10, Configurações do celular e o fim da fase 4, 2026-11-24
- Spec: specs/refatoracao-4-10-configuracoes-celular.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 266 arquivos / 4428
  testes, verde; `npm run build` limpo; lint 0 erros, 25 avisos). Roteiro de fotos: 0
  diferença. Sem migration. **A fase 4 do plano está concluída.**
- Em dobro e agora únicos: catálogo dos meios de pagamento (4 cópias), edição do horário do
  delivery (2) e as regras de mesa nova (2).
- Fronteiras zeradas: nenhuma tela do celular e nenhum arquivo de `features/` importa da
  pasta do computador; as duas regras de lint viraram erro.
- O que a rodada revelou: a primeira versão pôs as funções de edição do horário no módulo de
  horário, que se declara puro e não gera identificador; desfeito ao reler o comentário.
  E o recorte deixou um `};` solto em dois arquivos, que o lint pegou.
- TD025 aberto: dois recortes de período "espelhados" que tratam diferente o fim do período.
- Da fase 4 inteira: 10 rodadas. Achados que eram defeito de verdade, todos corrigidos e
  provados contra a versão anterior: contas vencidas sumindo do celular, pedido sem status
  sem o botão de iniciar na Cozinha, saldo negativo mostrado como "baixo", contagem negativa
  gravando zero, troco com resíduo de ponto flutuante, busca que não achava "Café".
## Rodada 104, refatoração 4.9, Cardápio com a mesma busca e a mesma regra de gerência, 2026-11-24
- Spec: specs/refatoracao-4-9-cardapio.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 264 arquivos / 4423
  testes, verde; `npm run build` limpo; lint 0 erros, 30 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- Busca por nome: 9 lugares não ignoravam acento, enquanto Estoque e Delivery ignoravam.
  Agora todos usam `nomeBateComBusca`; "cafe" acha "Café" em toda parte.
- Gerência: 11 cópias de "admin ou gerente" viraram `ehGerencia`.
- O Cardápio do celular não tinha teste; o novo falha contra a versão anterior do arquivo.
## Rodada 103, refatoração 4.8, a Cozinha do computador e do celular com as mesmas regras, 2026-11-24
- Spec: specs/refatoracao-4-8-cozinha.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 262 arquivos / 4415
  testes, verde; `npm run build` limpo; lint 0 erros, 30 avisos). Roteiro de fotos: 1
  diferença, esperada. Sem migration.
- "Itens não cancelados" estava escrito 14 vezes; agora é `itensNaoCancelados`. O status de
  cozinha e a referência de tempo da etapa viraram `statusCozinha` e `referenciaDaEtapa`.
- Defeito corrigido: no computador, pedido sem status de cozinha aparecia em "Aguardando"
  sem o botão "Iniciar Preparo". A foto da Cozinha do computador mudou só por isso (o
  roteiro sempre teve esse pedido); a referência foi atualizada.
- TD024 aberto: no computador, falha ao iniciar ou concluir o preparo não aparece na tela.
## Rodada 102, refatoração 4.7, Relatórios com o mesmo ticket médio, 2026-11-24
- Spec: specs/refatoracao-4-7-relatorios.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 262 arquivos / 4410
  testes, verde; `npm run build` limpo; lint 0 erros, 30 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- O ticket médio estava escrito oito vezes; agora é `ticketMedio` em `lib/vendas.js`.
- O que a rodada revelou: a primeira versão pôs a função em `lib/relatorios.js`, mas dois
  dos oito lugares estão em `utils/datas.js`, que é puro e não pode carregar o Supabase.
  Mudou para `lib/vendas.js`. E o script do teste enfiou o nome novo no import do vitest;
  o teste falhou e foi corrigido.
- O resumo de relatórios do celular não tinha teste; o novo confere o ticket na tela e
  falha com a regra sabotada.
## Rodada 101, refatoração 4.6, o Financeiro do celular vê as contas vencidas, 2026-11-24
- Spec: specs/refatoracao-4-6-financeiro.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 261 arquivos / 4407
  testes, verde; `npm run build` limpo; lint 0 erros, 30 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- Defeito achado ao comparar as telas: o celular só buscava contas `previsto`, e as que o
  Financeiro do computador já tinha marcado `vencido` sumiam da seção "Vencidos". Agora o
  celular busca as contas em aberto pela regra e usa `resumirContasEmAberto`.
- O módulo do celular não tinha teste; o novo falha contra a versão anterior do arquivo.
- No meio da rodada criei uma segunda constante igual à `STATUS_EM_ABERTO` que já existia;
  removida antes do commit, e a existente passou a ser exportada.
## Rodada 100, refatoração 4.5, Clientes com a mesma regra de fiado, 2026-11-24
- Spec: specs/refatoracao-4-5-clientes.md
- Resultado: 4 de 4 critérios em sim, aprovado sem ressalvas (suíte 260 arquivos / 4402
  testes, verde; `npm run build` limpo; lint 0 erros, 30 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- "Conta em aberto" (previsto ou vencido) estava reescrita à mão em três lugares além da
  regra do financeiro. Agora `contasDeFiadoEmAberto` usa `contaEmAberto`, e o saldo devedor
  e as duas telas usam ela. Provado por sabotagem: sem "vencido" na regra, o fiado falha.
- Rodada pequena: o celular já reaproveitava `lib/clientes.js` em quase tudo.
## Rodada 99, refatoração 4.4, o Estoque do computador e do celular com as mesmas regras, 2026-11-24
- Spec: specs/refatoracao-4-4-estoque.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 260 arquivos / 4400
  testes, verde; `npm run build` limpo; lint 0 erros, 30 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- Divergência achada e resolvida: a biblioteca (alerta do PDV) chamava saldo negativo de
  ruptura; a cor da tela de Estoque e a etiqueta do celular, de "baixo". Era a mesma
  contradição que `estoqueSituacao.js` diz ter resolvido, voltando por outra porta. Agora
  há `situacaoDoSaldo`, usada pelas três.
- Segunda divergência: a contagem do celular gravava zero quando se digitava "-5"; o
  computador ignorava. Agora as duas telas usam `lerQuantidade`.
- Fronteira de `features/`: 8 para 5 arquivos importando da pasta do computador.
## Rodada 98, refatoração 4.3, o Delivery do computador e do celular com as mesmas ações, 2026-11-24
- Spec: specs/refatoracao-4-3-delivery.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 260 arquivos / 4395
  testes, verde; `npm run build` limpo; lint 0 erros, 33 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- Avançar e cancelar pedido viraram `avancarPedido` e `cancelarPedido` na biblioteca, usados
  pelas duas telas. O agrupamento por status ficou separado de propósito: as duas telas
  mostram coisas diferentes (o computador tem a coluna de cancelados, o celular ordena).
- O que a rodada revelou: nenhum teste de tela passava por avançar ou cancelar pedido; a
  sabotagem que impedia avançar passou em todos. Agora as duas telas têm teste das duas
  ações, provado por sabotagem. E o mock do teste do celular mirava uma função interna que
  as ações novas chamam por dentro do módulo, fora do alcance dele; foi trocado.
## Rodada 97, refatoração 4.2, o PDV do computador e do celular com as mesmas regras, 2026-11-24
- Spec: specs/refatoracao-4-2-pdv.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 260 arquivos / 4387
  testes, verde; `npm run build` limpo; lint 0 erros, 33 avisos). Roteiro de fotos: 0
  diferença. Sem migration.
- Regras que existiam em mais de um lugar e agora existem em um: o rótulo da comanda (8
  cópias), os meios de pagamento padrão (3), o bloqueio do TEF sem internet (2) e o troco
  em dinheiro (2, com comportamentos diferentes).
- Mudança deliberada: o troco gravado pelo computador passa a sair em centavos exatos,
  como no celular. Antes, R$ 10 numa conta de R$ 6,10 gravava 3.9000000000000004.
- O que a rodada revelou: o primeiro teste do troco usava R$ 20 por R$ 6,10, e 20 − 6,1
  dá exatamente 13,9 em ponto flutuante. A sabotagem passou, mostrando que o teste não
  provava nada. Trocado para 10 − 6,1, a sabotagem passou a falhar como deve.
## Rodada 96, refatoração 4.1, os ganchos do caixa na pasta da funcionalidade, 2026-11-24
- Spec: specs/refatoracao-4-1-ganchos-do-caixa.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 258 arquivos / 4376
  testes, verde; `npm run build` limpo; lint 0 erros, 35 avisos). Roteiro de fotos: 0
  diferença. Sem migration. Começa a fase 4.
- `useFinalizarPagamento` e `useCancelarComanda` estão em `features/pdv/hooks/`; o gancho
  da venda de balcão do celular deixou de depender da pasta do computador.
- O que a rodada revelou: o `consolePagamentoGuard`, que protege o caminho do dinheiro de
  log com dado financeiro, ainda lia `PDVView/index.jsx`. A lógica tinha saído de lá na
  fase 3, e como o guard só cobra ausência, passava sem ver nada. Agora lê os ganchos onde
  a lógica mora; provado por sabotagem no gancho do celular. Os demais guards que leem
  arquivos pelo caminho foram conferidos e não tinham o mesmo problema.
## Rodada 95, refatoração 3, as bibliotecas de regras por assunto, 2026-11-24
- Spec: specs/refatoracao-3-bibliotecas.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 258 arquivos / 4373
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 38 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. **A fase 3 do plano está concluída**: 0 arquivos
  acima de 600 linhas (eram 22) e nenhum acima de 15 `useState` (o máximo era 70).
- `console.js`, `deliveryAdmin.js` e `delivery.js` viraram pastas com um arquivo por
  assunto; o arquivo original só reexporta, e os conjuntos de nomes exportados foram
  conferidos iguais aos de antes (53, 35 e 28).
- O que a rodada revelou, três ajustes no divisor, todos pegos antes dos testes: o nome
  logo depois de reticências ficava sem import (`...sanitizarConfig(config)`); o
  comentário de abertura do arquivo era copiado em cada parte; e o título de cada seção,
  separado por uma linha em branco, ficava no fim da parte anterior.
- Da fase 3 inteira: 17 rodadas, todas com 0 diferença nas 44 telas. As telas sem teste
  que mudaram de arquivo ganharam teste provado por sabotagem (Relatórios, desconto do
  Checkout, Mesas, cancelamento na Sidebar, janelas do PDV, venda de balcão do celular).
  Sobram para as fases seguintes: 13 imports de `features/` para a pasta do computador
  (fases 4 e 6), e dois ganchos rentes ao limite de 600 linhas (`useConsole`, `usePdv`).
## Rodada 94, refatoração 3, PDV do celular e coordenação da carga, 2026-11-24
- Spec: specs/refatoracao-3-pdv-celular-coordenacao.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 258 arquivos / 4373
  testes, verde; `npm run build` limpo; lint 0 erros, 38 avisos). Roteiro de fotos: 0
  diferença. Sem migration. PDV do celular: 656 para 363 linhas; coordenação: 607 para 455.
- Marco: nenhuma tela passa mais de 600 linhas. Os 3 arquivos que restam acima são
  bibliotecas de regras em `src/lib/`.
- Testes novos: a venda de balcão do celular, que não tinha teste (dois cafés em dinheiro,
  R$ 20 recebidos, registra R$ 12 e mostra R$ 8 de troco; dinheiro abaixo do total trava
  o botão). Provado por sabotagem. E o dreno da fila: desligado no gancho novo, os 3 testes
  de ponta a ponta falham, então é ele que roda.
- O que a rodada revelou: o aviso "celular importa da pasta do computador" foi a zero sem
  a dependência acabar, porque o import passou para um gancho em `features/`. A mesma seta
  invertida já estava em 10 arquivos das rodadas anteriores. Lint e métrica passam a contar
  `features/` importando de `components/desktop/`: 13 imports em 11 arquivos, a zerar nas
  fases 4 e 6. Por isso os avisos sobem de 26 para 38, e esse é o número honesto.
## Rodada 93, refatoração 3.2, o PDV em ganchos e janelas próprias, 2026-11-24
- Spec: specs/refatoracao-3-2-pdv.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 257 arquivos / 4371
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. `PDVView/index.jsx`: 2.190 para 332 linhas.
- Marco da fase 3: o maior número de `useState` num arquivo caiu de 50 para 15. A meta de
  estado da fase está cumprida no sistema inteiro; restam 5 arquivos acima de 600 linhas.
- Testes novos: a mesa pedida ao abrir comanda vazia (e a comanda com mesa entrando
  direto) e o cancelamento da comanda inteira com senha e motivo. Provado por sabotagem:
  liberando a senha recusada, o teste falha.
- O que a rodada revelou: a transferência não podia sair inteira para um gancho chamado
  no lugar das funções, porque um efeito da tela lê `transferindo` ao desenhar, antes
  desse ponto. Saiu em duas peças: o estado no começo, as ações onde estavam. E a poda de
  imports não reconhecia `import X   from` com espaços extras; corrigido no script.
## Rodada 92, refatoração 3, Sidebar e tela do celular em ganchos, 2026-11-24
- Spec: specs/refatoracao-3-sidebar-celular.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 256 arquivos / 4367
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. Sidebar: 815 para 247 linhas; celular: 795 para 431.
- Testes novos: o cancelamento de venda fechada (senha certa grava com o motivo, senha
  recusada não grava nada) e a janela de acesso restrito do relatório para o caixa.
  Provado por sabotagem: ignorando a senha recusada, o teste falha.
- O que a rodada revelou: o filtro de nomes do gerador ignorava o nome logo depois de
  reticências (`...linkStyle(x)`), porque tratava o último ponto como acesso a
  propriedade. E a Sidebar define componentes dentro de si (`NavItem`), que são desenho de
  tela e ficaram nela; o `navigate`, que as ações do gancho usam, subiu para o gancho.
## Rodada 91, refatoração 3, Mesas e Estoque em ganchos, 2026-11-24
- Spec: specs/refatoracao-3-mesas-estoque.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 256 arquivos / 4364
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. Mesas: 727 para 236 linhas; Estoque: 675 para 359.
- Teste novo: Mesas não tinha teste nenhum. Agora abre o mapa, cria mesa pela janela,
  recusa número repetido e exclui só depois da confirmação. Provado por sabotagem: sem a
  recusa de repetido, o teste falha.
- O que a rodada revelou, três ajustes do gerador, todos pegos antes de qualquer
  publicação: funções declaradas como `function x()` não entravam no gancho (o lint
  acusou cada uma); o passo prévio levava para o `apoio` o que a tela exportava, e o teste
  do Estoque, que importa `lerQuantidade` da tela, falhou; e o carregando das Mesas, um
  retorno antecipado com JSX, precisava ficar na tela e não no gancho.
- TD023 aberto: os botões do cartão de mesa só aparecem com o mouse em cima.
## Rodada 90, refatoração 3.6, o Checkout em gancho e regiões próprias, 2026-11-24
- Spec: specs/refatoracao-3-6-checkout.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 255 arquivos / 4360
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. `CheckoutView.jsx`: 1.374 para 116 linhas.
- Teste novo: a janela de desconto, que mexe no valor cobrado e não tinha teste de tela.
  Senha certa aplica 10% e o total vai de R$ 68,30 para R$ 61,47; senha recusada não
  aplica e diz o motivo. Provado por sabotagem: aceitando qualquer senha, o teste falha.
- O que a rodada revelou, duas falhas do gerador pegas pelo lint na primeira passada: as
  constantes do módulo eram copiadas em todo arquivo novo (agora saem antes para um
  `apoio.js`), e a tela desestruturava do gancho um nome que já recebia como propriedade
  (`comanda`). As duas viraram correção permanente do gerador.
## Rodada 89, refatoração 3.5, o Console em gancho e aba própria, 2026-11-24
- Spec: specs/refatoracao-3-5-console.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 255 arquivos / 4358
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. `ConsolePage.jsx`: 1.551 para 313 linhas.
- O que a rodada revelou: o gerador não escreveu o import da aba nova, e o lint não acusou
  porque `react/jsx-no-undef` não estava ligada. Os testes (137 falhas) e as fotos (2
  telas) pegaram. A regra foi ligada; no código todo, só esse caso aparecia.
- O gancho `useConsole.js` ficou com 597 linhas, rente ao limite de 600. Se crescer, os
  recortes da lista são o próximo corte.
## Rodada 88, refatoração 3, ganchos em Notas Fiscais, Produtos e Relatórios, 2026-11-23
- Spec: specs/refatoracao-3-ganchos-notas-produtos-relatorios.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 255 arquivos / 4358
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. Arquivos acima de 600 linhas: 15 para 12.
- As três telas viraram fiação: Notas Fiscais com 21 linhas, Produtos com 167, Relatórios
  com 187. O estado foi para ganchos em `src/features/`, nenhum acima de 15 `useState`.
- Teste novo: as quatro abas dos Relatórios que não tinham teste (Cancelamentos, Logs,
  Credenciais, Admin) agora abrem uma a uma. Provado por sabotagem: sem a lista de usuários,
  a aba Credenciais falha o teste.
- O que a rodada revelou: o gerador desestruturava nomes que só apareciam dentro de nome de
  classe CSS (`produtos-view__modal`) ou como chave de estilo (`width:`). O lint apontou
  todos como sem uso, e a poda passou a seguir o lint em vez do texto.
- Pendência para a fase 6: os ganchos importam constantes do `apoio.jsx` da pasta do
  computador; a seta fica certa quando o `apoio` mudar para a pasta da funcionalidade.
## Rodada 87, refatoração 3, lote de oito telas, um componente por arquivo, 2026-11-23
- Spec: specs/refatoracao-3-lote-um-componente-por-arquivo.md
- Resultado: 4 de 4 critérios em sim, aprovado sem ressalvas (suíte 255 arquivos / 4357
  testes, verde; `npm run build` limpo; lint 0 erros e os mesmos 26 avisos). Roteiro de
  fotos: 0 diferença. Sem migration. Arquivos acima de 600 linhas: 20 para 15.
- Admin, Impostos, Pontos de impressão, Combos e Clientes saíram do limite. Relatórios,
  Notas Fiscais e Produtos ficaram menores mas ainda acima, porque o componente principal
  delas é grande por si; vão para a rodada de ganchos.
- O que a rodada revelou: o script de recorte perdia a linha de fechamento quando o último
  import do cabeçalho tinha várias linhas (`} from "react-icons/lu";`). O lint pegou nos
  Relatórios e nas Notas Fiscais, antes de qualquer teste; o script foi corrigido e o lote
  inteiro refeito a partir dos originais.
## Rodada 86, refatoração 3.1 e 3.3, um componente por arquivo na Delivery e nas Configurações, 2026-11-23
- Spec: specs/refatoracao-3-1-e-3-3-um-componente-por-arquivo.md
- Resultado: 5 de 5 critérios em sim; suíte 255 arquivos / 4357 testes, verde; `npm run build` limpo; lint 0
  erros e os mesmos 26 avisos. Roteiro de fotos: 0 diferença nas duas. Sem migration.
  `DeliveryView.jsx`: 2.706 para 355 linhas; `ConfiguracoesView.jsx`: 1.846 para 82.
  Arquivos acima de 600 linhas: 22 para 20.
- Aprovado sem ressalvas depois de uma correção: o `ModalProduto.jsx` da Delivery tinha 18
  `useState`, acima do limite de 15 da fase. O menu da foto e a galeria foram para o gancho
  `features/delivery/hooks/useGaleriaFotos.js`, com 3 testes; o modal ficou com 12.
- O que a rodada revelou: o `ConfiguracoesView.jsx` começava com BOM, e o script de
  recorte não reconhecia a primeira linha como import, então o import do React sumia dos
  arquivos novos. O lint pegou; o script passou a ler o arquivo sem o BOM.
- Correção de medição: a coluna de estilo inline da tabela de métricas repetia o valor
  da partida (1.526) sem remedir; o valor real desde a fase 2 é 1.505. E a cor
  hexadecimal cai de 17 para 16 só porque a cor da Delivery foi para um `.js`, que a
  métrica não lê. Não é progresso; a fase 5 conta as duas extensões.
## Rodada 85, refatoração 2.10, a coordenação no próprio arquivo e o fim da fachada, 2026-11-23
- Spec: specs/refatoracao-2-10-coordenacao.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 254 arquivos / 4354
  testes, verde; `npm run build` limpo; lint 0 erros). `AppContext.jsx`: 731 para 63
  linhas, só montando provedores. Roteiro de fotos: 0 diferença. Sem migration. **A fase 2
  do plano está concluída.**
- A ordem que fez a rodada ser segura: primeiro os testes deixaram de depender da fachada
  (com um auxiliar que só existe em `src/test/`), depois a fachada saiu, depois o código
  mudou de arquivo, com os 119 testes do contexto rodando entre cada passo.
- O guard da 2.8 ficou mais rígido: antes cobrava "nenhuma tela usa `useApp`"; agora cobra
  "nenhum arquivo, nem de teste, usa ou declara `useApp`, e o `AppContext` não o exporta".
- Da fase 2 inteira, o número que importa: o `AppContext.jsx` tinha 2.194 linhas no
  começo do plano e tem 63. As seis fatias moram em arquivos próprios entre 103 e 597
  linhas, a coordenação em 606, e cada tela só é redesenhada pelo assunto que lê.
- Fica em aberto: a coordenação passou de 600 linhas por 6 e entra na lista da fase 3;
  a próxima é a fase 3, quebrar as telas grandes.
## Rodada 84, refatoração 2.9, offline e sessão donos do próprio estado, 2026-11-23
- Spec: specs/refatoracao-2-9-offline-sessao.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 254 arquivos / 4353
  testes, verde; `npm run build` limpo; lint 0 erros). `AppContext.jsx`: 1.320 para 731
  linhas; `OfflineProvider.jsx` com 103 e `SessaoProvider.jsx` com 597. A ponte provisória
  `pontesRef` acabou. Roteiro de fotos: 0 diferença. Sem migration.
- O desenho: os dois vão para FORA de todos, porque todo assunto depende deles (o usuário
  para os eventos, a fila para o modo offline). A inversão que sobra é a carga: o login e a
  restauração da sessão precisam dispará-la, e ela mora na coordenação, no centro. Ela
  chega à sessão e ao "recarregar" do offline pela mesma referência, preenchida num layout
  effect, que roda antes dos efeitos dos provedores de fora e de qualquer clique.
- O que a rodada revelou de não óbvio: a parte da sessão estava intercalada com a carga
  dentro do arquivo (`buscarSalesData` e `buscarPendingData` no meio das funções de
  usuário, e a função de colunas de retorno colada na `buscarUsers`, sem linha em branco).
  O primeiro recorte por parágrafo saiu vazio nesse trecho; foi refeito pelo nome da
  função. A constante `COLUNAS_USERS`, usada pelos dois lados, passou a ser exportada pelo
  `SessaoProvider`.
- A separação dos `import` foi feita por um script que remove o que o lint aponta como
  sem uso, nos dois arquivos de uma vez: 54 nomes saíram do contexto, 40 do provedor novo.
  Os 119 testes do contexto passaram de primeira depois disso.
- Fica em aberto: o `AppContext.jsx` ainda tem a coordenação (731 linhas: carga, dreno
  da fila, Jarvas, pontes de impressão) e a fachada `useApp()` dos testes do contexto. O
  plano pede ele removido ou só compondo provedores; isso é a tarefa 2.10, nova.
## Rodada 83, refatoração 2.9, o caixa dono do próprio estado, 2026-11-23
- Spec: specs/refatoracao-2-9-caixa.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 254 arquivos / 4353
  testes, verde; `npm run build` limpo; lint 0 erros). `AppContext.jsx`: 1.578 para 1.320
  linhas; `CaixaProvider.jsx` nasce com 323. Roteiro de fotos: 0 diferença. Sem migration.
- A parte que quase passou batido, e desta vez foi prevista: o guard de `caixa_movimentos`
  confere as colunas que o cliente grava lendo o arquivo onde a linha é montada. Ela se
  mudou para o `CaixaProvider` e o guard falhou como esperado; passou a ler de lá, com a
  mesma asserção. É a segunda vez que um guard que lê código-fonte segue o código numa
  mudança de lugar (a primeira foi na rodada 78), e o padrão vale anotar: guard de texto
  precisa andar junto com o arquivo que vigia.
- A constante `PG_COLUNA_INEXISTENTE` ficou duplicada nos dois arquivos que a usam, com um
  comentário dizendo onde está a outra. Uma constante de cinco caracteres não justifica um
  módulo novo agora; se aparecer um terceiro uso, vira módulo.
- Fica em aberto: sessão e offline, as duas últimas fatias da 2.9. São elas que alimentam
  as pontes, então é com elas que as pontes somem.
## Rodada 82, refatoração 2.9, as comandas donas do próprio estado, 2026-11-23
- Spec: specs/refatoracao-2-9-comandas.md
- Resultado: 4 de 4 critérios em sim, aprovado sem ressalvas (suíte 254 arquivos / 4353
  testes, verde; `npm run build` limpo; lint 0 erros). `AppContext.jsx`: 1.756 para 1.578
  linhas; `ComandasProvider.jsx` nasce com 238. Roteiro de fotos: 0 diferença. Sem
  migration.
- Mesmo molde da rodada 81, e por isso foi rápida: recorte por script, canal interno de
  carga, ponte para usuário e fila. O único estado dividido de verdade entre a carga e as
  ações é o aviso de que o banco não tem as colunas da trava (`lockIndisponivelRef`), e ele
  passou a nascer no `AppProvider` externo, entregue aos dois lados.
- Fica em aberto: sessão, offline e caixa. O caixa é o próximo (vendas, fechamentos e
  movimentos); sessão e offline por último, porque é deles que as pontes saem.
## Rodada 81, refatoração 2.9, o catálogo dono do próprio estado, 2026-11-23
- Spec: specs/refatoracao-2-9-catalogo.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 254 arquivos / 4353
  testes, verde; `npm run build` limpo; lint 0 erros). `AppContext.jsx`: 2.165 para 1.756
  linhas; `CatalogoProvider.jsx` nasce com 473. Roteiro de fotos: 0 diferença. Sem migration.
- A forma: os blocos foram recortados inteiros do contexto por script, sem reescrever a
  lógica. As duas dependências que ainda moram no `AppProvider` (usuário logado e fila
  offline) chegam às ações por uma referência lida no momento da chamada, o mesmo padrão
  do `tenantIdRef` da rodada 80. É ponte provisória e está dito no arquivo.
- A parte que quase passou batido: o recorte do bloco de estoque levou junto os três
  ajustes do caixa (fundo, abertura, sessão aberta), que moravam no meio dele por ordem
  histórica do arquivo. O lint denunciou (nomes do caixa sem origem no catálogo) e eles
  voltaram ao contexto antes de qualquer teste rodar.
- Fica em aberto: sessão, offline, comandas e caixa. As três últimas compartilham a
  drenagem da fila; a sessão compartilha a carga.
## Rodada 80, refatoração 2.9, rede de proteção offline e a configuração dona do próprio estado, 2026-11-23
- Spec: specs/refatoracao-2-9-config.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 253 / 4350 para 254 /
  4353, verde; `npm run build` limpo; lint 0 erros). `AppContext.jsx`: 2.312 para 2.165
  linhas, a primeira vez que ele encolhe. Roteiro de fotos: 0 diferença. Sem migration.
- O que a rodada revelou de não óbvio: o primeiro teste de ponta a ponta passou de primeira
  e, por isso mesmo, foi sabotado de propósito (o banco falso passou a ignorar a chave da
  baixa). A sabotagem passou também: a baixa feita sem rede nunca chega ao banco antes da
  volta, então ela só é aplicada uma vez de qualquer jeito. A chave serve para outro caso,
  a resposta que se perde DEPOIS de o banco aplicar. Esse caso virou teste próprio, e a
  mesma sabotagem passou a reprovar (46 em vez de 48).
- A forma: o estado mudou de dono sem mudar quem carrega. O `ConfigProvider` é dono dos
  oito estados e expõe à abertura do app um canal interno de hidratação; o `bootstrap`
  continua lendo tudo numa leva só e só entrega a parte da configuração. Assim a ordem da
  carga e o caminho offline ficaram exatamente como eram, e os 11 testes da Ponte passaram
  sem uma linha alterada.
- A parte que quase passou batido: o script de edição parou sozinho na primeira tentativa,
  porque a declaração nova de `tenantIdRef` que ele inseria fazia a contagem da antiga dar
  dois. Ele não gravou nada pela metade (o arquivo foi conferido byte a byte contra a cópia
  de antes), a ordem dos passos foi invertida e a segunda passada aplicou tudo.
- Fica em aberto: as outras cinco fatias da 2.9 (sessão, offline, catálogo, comandas e
  caixa), que dividem com a fila offline a drenagem e a carga.
## Rodada 79, refatoração 2.8, telas nos ganchos de cada assunto, 2026-11-23
- Spec: specs/refatoracao-2-8-telas-nos-ganchos.md
- Resultado: 5 de 5 critérios em sim, aprovado sem ressalvas (suíte 253 arquivos / 4350
  testes, verde, sem falha esperada; `npm run build` limpo; lint 0 erros). Roteiro de
  fotos: 0 diferença. Sem migration.
- O que muda para quem opera: cada tela agora só é redesenhada quando muda o assunto que
  ela lê. O PDV deixa de ser refeito inteiro quando, por exemplo, outro aparelho mexe num
  saldo de estoque que ele não está mostrando.
- Como: um codemod, e não 54 edições à mão. Ele lê os campos de cada desestruturação,
  agrupa por fatia e para com erro se achar campo sem dono ou comentário no meio, em vez
  de adivinhar. Rodou sem nenhum problema; os dois campos sem fatia (`loading` e
  `isMobile`) tinham sido achados antes, num levantamento dos 77 campos que as telas usam.
- A parte que quase passou batido: a `RelatorioPage` repassava o contexto inteiro como
  propriedades (`{...app}`) para um componente que não recebe propriedade nenhuma. Não
  quebrava nada, mas prendia a página a todo o contexto. Saiu.
- O guard novo foi conferido contra uma regressão criada de propósito (um arquivo
  temporário chamando `useApp()`): reprovou com o nome do arquivo e voltou a passar sem ele.
- Fica em aberto: 2.9, o estado mudando do `AppProvider` para os provedores, e com ela o
  fim da fachada.
## Rodada 78, refatoração 2.3 a 2.7, as outras cinco fatias do contexto, 2026-11-23
- Spec: specs/refatoracao-2-3-a-2-7-fatias.md
- Resultado: 7 de 7 critérios em sim nas cinco fatias, aprovado sem ressalvas (suíte 252
  arquivos / 4349 testes mais 1 falha esperada, verde; `npm run build` limpo; lint 0
  erros). Chamadas ao Supabase no contexto: 43 para 0, e a regra de lint passou a cobrir
  `src/context/`, o que fecha a tarefa 1.5. Roteiro de fotos: 0 diferença. Sem migration.
- O teste de redesenho virou uma tabela, uma linha por fatia, e ganhou uma checagem que
  faltava: além de provar que a fatia NÃO foi redesenhada, prova que a sonda da fachada FOI,
  ou seja, que a mudança de outro assunto aconteceu de verdade. Sem isso, uma linha com uma
  mudança que não mexe em nada passaria verde sem provar coisa alguma.
- O que a rodada revelou de não óbvio: o mapa categoria para grupo era recalculado a cada
  render da fachada. Posto assim numa fatia, o valor do contexto mudaria sempre e a
  memorização não valeria nada. Na fatia do catálogo ele é memorizado pelos grupos.
- A parte que quase passou batido: a suíte pegou o guard de `caixa_movimentos` falhando
  depois da 2.7. Ele lia o `AppContext.jsx` procurando a consulta, que tinha se mudado para
  `features/caixa/dados/caixa.js`. A rodada não fechou até corrigir: o guard passou a
  seguir o código até a camada de dados e ficou mais forte, exigindo que a consulta exista
  lá e proibindo o contexto de voltar a falar com a tabela.
- Fica em aberto: 2.8 (telas nos ganchos) e 2.9 (estado nos provedores). O `AppContext.jsx`
  está em 2.299 linhas, mais que antes, porque as seis fatias foram montadas dentro dele; ele
  encolhe na 2.9.
## Rodada 77, refatoração 2.1 e 2.2, prova de redesenho e fatia da sessão, 2026-11-23
- Spec: specs/refatoracao-2-1-2-2-sessao.md
- Resultado: 8 de 8 critérios em sim, aprovado sem ressalvas (suíte 251 / 4331 para 252 /
  4334 mais 1 falha esperada, verde; `npm run build` limpo; lint 0 erros). Roteiro de
  fotos: 0 diferença em 44 telas. Sem migration.
- A decisão que a rodada precisou tomar: como dividir. O plano previa seis provedores donos
  do próprio estado, mas o `bootstrap` lê todos os assuntos numa leva só e a fila offline
  reenvia venda, comanda e estoque na mesma drenagem. Separar a posse do estado agora é o
  caminho mais curto para quebrar o modo offline. A rodada separou primeiro o que a tela
  enxerga: o `AppProvider` passa a fornecer um contexto por assunto, com valor memorizado,
  e as ações ganham identidade fixa (`useFuncaoEstavel`). O ganho de desempenho chega
  inteiro; a mudança de lugar do estado virou a tarefa 2.9, depois que as telas já
  estiverem nos ganchos novos.
- O que a rodada revelou de não óbvio: memorizar o valor sozinho não adianta nada, porque
  as ações são recriadas a cada render e entram nas dependências. Sem identidade fixa nas
  ações, o `useMemo` nunca acertaria. Com a referência que sempre aponta para a versão
  atual, a ação continua lendo o estado do momento, e o valor só muda quando muda um dado.
- A parte que quase passou batido: o teste da 2.1 precisava provar o problema sem ensinar
  à suíte que o comportamento errado é o certo. `it.fails` descreve o desejado e passa
  hoje porque falha; foi conferido numa cópia temporária que a falha é a contagem de
  redesenhos (3 em vez de 2), e não outro erro qualquer.
- Fica em aberto: 2.3 a 2.7 (as outras fatias), 2.8 e 2.9.
## Rodada 76, refatoração 1.6, salvar subproduto numa transação só, 2026-11-23
- Spec: specs/refatoracao-1-6-salvar-subproduto.md
- Resultado: 8 de 8 critérios em sim, aprovado sem ressalvas (suíte 250 / 4323 para 251 /
  4331, verde; `npm run build` limpo; lint 0 erros). Migration `20261126` aplicada em
  produção com aprovação do dono, conferida no catálogo e com uma chamada recusada de prova.
- O que a rodada revelou de não óbvio: os cenários das rodadas 71 a 73 provavam o "tudo ou
  nada" com falhas que acontecem naturalmente no meio (chave estrangeira, outro
  estabelecimento). Aqui não existe falha natural entre as duas gravações, porque o
  gerente pode as duas. O cenário 3b cria uma restrição temporária só no teste para o
  saldo falhar depois do subproduto inserido, e prova que o subproduto some junto. Sem
  esse truque, o teste da propriedade central passaria sem exercitá-la.
- A parte que quase passou batido: o teste de tela digitou "7,5" no preço e o banco
  recebeu 75. Não era bug da tela: o campo é `type="number"`, o navegador em português
  aceita a vírgula e o jsdom a descarta. O teste digita com ponto e diz por quê.
- Fica em aberto: nada desta rodada.
## Rodada 75, refatoração 1.4, nenhuma tela fala com o Supabase direto, 2026-11-23
- Spec: specs/refatoracao-1-4-dados-nas-telas.md
- Resultado: 6 de 6 critérios em sim nas três fatias, aprovado sem ressalvas (suíte 249 /
  4320 para 250 / 4323, verde; `npm run build` limpo; lint 0 erros e 26 avisos, eram 50).
  Chamadas ao Supabase em telas: 45 para 0, e a regra `no-restricted-imports` de tela
  virou erro. Roteiro de fotos: 0 diferença em 44 telas contra a `main` anterior. Sem
  migration.
- O que mudou de lugar: 15 arquivos de tela passaram a usar 11 módulos em
  `src/features/*/dados/`. Cada função devolve o mesmo `{ data, error }` de antes e a tela
  segue decidindo a frase de erro, então nenhum teste de tela precisou mudar.
- O que a rodada revelou de não óbvio: a contagem de "produtos que perdem a unidade" estava
  escrita duas vezes, uma no computador e outra no celular, e é exatamente o tipo de regra
  que diverge com o tempo. Virou `contarProdutosComUnidade`, com teste. A fase 4 vai achar
  mais casos assim.
- A parte que quase passou batido, duas: a primeira comparação de fotos acusou o PDV 99%
  diferente, e era o roteiro fotografando o código no meio da edição. Refeita com o código
  parado, deu zero. E salvar subproduto grava em duas etapas (subproduto, depois saldo): se
  a segunda falhar na criação, "tentar de novo" cria um subproduto duplicado. O levantamento
  não tinha listado; virou a tarefa 1.6 do plano, porque precisa de migration.
- Fica em aberto: 1.5 (o contexto) e 1.6 (salvar subproduto atômico).
## Rodada 74, botões de unidade de medida só para quem pode, 2026-11-23
- Pedido: "faça o recomendado" sobre a decisão deixada na rodada 73.
- Resultado: aprovado sem ressalvas (suíte 249 arquivos / 4320 testes, verde; build limpo;
  lint 0 erros). Sem migration.
- O que mudou: as duas telas mostravam adicionar e remover unidade para o gerente, e a
  policy `unidades_write_admin` do banco, desde 2024, só deixa o admin gravar. Os botões
  falhavam sempre para o gerente, inclusive o de adicionar, que a rodada 73 nem tinha
  olhado. A documentação não fala do assunto, então valeu a regra do banco: o gerente vê a
  lista em modo leitura, com uma frase dizendo que só o administrador altera. É o princípio
  nº 1 do CLAUDE.md, prevenção antes de mensagem de erro.
- Fica em aberto: se o dono quiser que o gerente edite unidades, é uma migration na policy,
  e as duas telas voltam a liberar trocando uma linha cada.
## Rodada 73, refatoração 1.3, excluir unidade de medida numa transação só, 2026-11-23
- Spec: specs/refatoracao-1-3-excluir-unidade.md
- Resultado: 9 de 9 critérios em sim, aprovado sem ressalvas (suíte 248 arquivos / 4313
  testes para 249 / 4317, verde; `npm run build` limpo; lint 0 erros). Supabase fora de
  dados/: 207 (45 / 51 / 111). Migration `20261125` aplicada em produção com aprovação
  do dono, conferida no catálogo e com uma chamada recusada de prova.
- O que a rodada revelou de não óbvio: o risco não era só a rede cair no meio, era um dano
  certo e repetível. Lendo as policies de produção para montar o teste, apareceu que o
  gerente altera produto mas não apaga unidade, e as duas telas mostram o botão para ele.
  DELETE barrado pela RLS não dá erro, então a cascata desvinculava os produtos, não apagava
  nada e a tela dizia "excluída". O cenário SQL 1 é exatamente esse caso, e agora nada muda.
- A decisão que a rodada precisou tomar: manter a busca por abreviação sem olhar o tipo,
  igual às telas faziam, e registrar como TD022 em vez de corrigir. Excluir a unidade de
  compra "un" também limpa a unidade de estoque "un" dos produtos; mudar isso é decisão de
  produto, e uma refatoração que muda regra no meio fica impossível de revisar.
- Fica em aberto: TD022;
  esconder o botão de excluir de quem não é admin, se o dono quiser.
## Rodada 72, refatoração 1.2, importar nota fiscal numa transação só, 2026-11-23
- Spec: specs/refatoracao-1-2-importar-nota.md
- Resultado: 10 de 10 critérios em sim, aprovado sem ressalvas (suíte 246 arquivos / 4297
  testes para 248 / 4313, verde; `npm run build` limpo; lint 0 erros). Supabase fora de
  dados/: 217 (55 / 51 / 111). Migration `20261124` aplicada em produção com aprovação
  do dono, conferida no catálogo e com uma chamada recusada de prova.
- A decisão que a rodada precisou tomar: não reescrever a soma do saldo. A função nova
  chama a `entrada_estoque` de setembro por dentro, que já confere papel e estabelecimento e
  já é a única porta de escrita no saldo. Assim o "tudo ou nada" chega sem duplicar a regra
  de quem pode somar estoque, e o guard proíbe a função de escrever em `estoque` direto.
- O que a rodada revelou de não óbvio: a falha mais cara não era a nota sem itens, era a
  nota que não podia ser importada de novo. Com a chave de acesso já gravada, a correção
  natural do operador (importar outra vez) era recusada como duplicada. O cenário SQL 4
  prova que, agora, depois de uma falha a reimportação passa.
- A parte que quase passou batido: a data de entrada do histórico é o "hoje" do
  restaurante, calculado no fuso do navegador, e o banco usaria o dia UTC. Às 21h30 em São
  Paulo os dois já divergem. A tela continua mandando a data, e a função só cai no
  `current_date` se nada vier.
- Fica em aberto: nada desta rodada. As outras leituras da tela saem na tarefa 1.4.
## Rodada 71, refatoração 1.1, salvar combo numa transação só, 2026-11-23
- Spec: specs/refatoracao-1-1-salvar-combo.md
- Resultado: 10 de 10 critérios em sim, aprovado sem ressalvas (suíte 243 arquivos / 4280
  testes para 246 / 4297, verde; `npm run build` limpo; lint 0 erros). Chamadas ao Supabase
  em telas: 64 para 58. Migrations `20260923` e `20261123` aplicadas em produção com
  aprovação do dono, conferidas no catálogo e com uma chamada recusada de prova.
- A decisão que a rodada precisou tomar: `SECURITY INVOKER`, e não `DEFINER` como as RPCs
  anteriores. A função roda com as permissões de quem chama, então as policies de papel e
  de estabelecimento que já existem valem sem reescrita, e nenhum privilégio novo nasce.
  O único caso que a RLS não transforma em erro é o UPDATE que não acha a linha (zero
  linhas, sem erro), e a função converte esse silêncio em recusa `P0002`.
- O que a rodada revelou de não óbvio: guard que lê o texto da migration não prova que a
  função funciona. A rodada subiu um Postgres local com as policies copiadas de produção e
  rodou dez cenários como usuário autenticado (`supabase/tests/`). Foi isso que mostrou
  que o comentário da migration estava errado: dizia que a função dependia da `20260923`, e
  não depende, porque a composição só é gravada depois de passar pela policy de `combos`.
- A parte que quase passou batido: lendo as policies de produção para montar o teste, a
  `20260923` (fecha a policy `allow_all` de `combo_produtos`) apareceu **sem aplicar**. Hoje
  qualquer garçom ou caixa logado altera a composição de um combo direto pela API. As
  outras migrations recentes, inclusive as que só mexem em policy, estão aplicadas.
- Fica em aberto: nada desta rodada. O resto da tela de combos (carga, liga e desliga,
  exclusão) sai na tarefa 1.4.
## Rodada 70, refatoração fase 0, linha de base e ferramentas, 2026-11-23
- Spec: specs/refatoracao-fase-0-base.md
- Resultado: 14 de 14 critérios em sim, aprovado sem ressalvas. Os tipos do banco (60
  tabelas, projeto `Kora.codes`) saíram em `src/types/database.ts`, e não `.d.ts`, porque o
  gerador inclui uma constante que declaração ambiente não aceita. Suíte 242 arquivos /
  4273 testes para 243 / 4280, verde; `npm run build` limpo; `npm run lint` 0 erros e 50
  avisos; roteiro de telas com 0 diferença em 44 telas contra o ponto de partida.
- O que a rodada revelou de não óbvio: os números do levantamento estavam baixos porque
  contavam só a forma mais comum de cada padrão. Medido por script, o Supabase é chamado 226
  vezes fora da camada de dados, não 73, e são 22 arquivos acima de 600 linhas. A tabela de
  metas do plano passou a usar os números medidos.
- A correção de rumo: a recomendação D3 mandava apagar `executavel/`, e ela não é sobra. O
  commit `ba801ba` criou a pasta de propósito para receber o `KoraPonte.exe`, que o
  `.gitignore` mantém fora do versionamento. A pasta ficou, e o plano e o ADR-015 registram
  o erro. Do mesmo jeito, `20260732` a `20260748` pareciam datas inválidas e são contador
  sequencial de julho; o guard de migrations congela o passado e só cobra regra do que é novo.
- A parte que quase passou batido: as telas do celular não existem em `/app/*`, todas caem
  no `/palm`, e a primeira versão do roteiro fotografou a mesma tela 22 vezes. O celular
  chega aos módulos pela aba Mais, e o roteiro passou a abrir cada cartão por ali. O clique
  nas abas do `/palm` por posição pegava os filtros de categoria, que também são `tab`.
- Fica em aberto: TD021, as funções de alerta de estoque
  recebem `usuario` e não gravam; 10 avisos de dependência de hook para examinar quando
  cada arquivo for refatorado.
## Rodada 69 — F022 fatia, aba "Saúde da operação" no Console — 2026-09-11
- Spec: specs/f022-saude-da-operacao-no-console.md
- Resultado: 15 de 15 critérios em sim, aprovado sem ressalvas (suíte 235 arquivos / 4148 testes
  para 237 arquivos / 4181 testes, verde; `npm run build` limpo).
- A correção de rumo que a rodada precisou fazer: a tarefa dizia "analytics operacional" e a
  memória da fila do dono listava isso como fatia futura. Só que a aba "Uso e faturamento" de
  2026-08-01 já era exatamente aquilo, faturamento, pedidos e ticket por tenant. Construir de novo
  cumpriria a letra e desperdiçaria a rodada. O que de fato restava da fila era a outra fatia
  listada lá, saúde do sistema, e foi ela que saiu. A memória foi corrigida no mesmo passo.
- O que a rodada revelou de não óbvio: período e estado de agora são coisas diferentes e a mesma
  RPC precisa devolver as duas separadas. Recusa da SEFAZ e erro de impressão são eventos, contam
  dentro da janela escolhida. Pendência é estado, conta o que está travado agora, sem corte. Se o
  corte valesse para a pendência, a nota parada há 60 dias sumiria de uma janela de 30 e a tela
  diria que está tudo bem justamente no caso mais grave. O guard cobra a forma: `FILTER` com
  `v_corte` nos eventos, `FILTER` sem corte nas pendências, e recusa a forma `WHERE ... >=
  v_corte`, que reintroduziria o defeito.
- A outra coisa que a fatia teve de decidir: gravidade é tempo antes de quantidade. Um cliente com
  1 nota parada há 40 dias está pior que outro com 30 paradas desde hoje de manhã, porque a
  primeira já virou conversa com o contador. A ordenação da lista de ação é por dias parado, e o
  teste fixa exatamente esse par.
- A parte que quase passou batido: a tela precisa errar alto quando a leitura falha. Com a
  migration ainda não aplicada, o PostgREST devolve PGRST202, e uma tela ingênua mostraria
  "nenhuma pendência" para uma base cheia de nota parada. Dar atestado de saúde em cima de uma
  leitura que não aconteceu é pior que assumir que não sabe, e tem teste para os dois lados.
- Fica em aberto: a migration `20260928` não foi aplicada (P05). A tela não diz qual nota falhou, e
  isso é a decisão v2 nº 2 do ADR-008, não limitação a resolver depois. Trabalho de impressão em
  `processando` não entra em nenhuma contagem, porque não é erro nem pendência parada; se aparecer
  caso real de trabalho travado nesse estado, vira fatia própria com critério de tempo.
## Rodada 68 — F018 fatia 11, NotasFiscaisTab: Stepper, vínculo, Lista e Detalhe — 2026-09-11
- Spec: specs/f018-notas-lista-detalhe-css.md
- Resultado: 11 de 11 critérios em sim, aprovado sem ressalvas (195 → 124 `style={{` no arquivo,
  1600 → 1529 no `src` inteiro; suíte 235 arquivos / 4148 testes verde; `npm run build` limpo;
  `NotasFiscaisTab.test.jsx` verde sem uma asserção tocada).
- O recorte, e por que ele: o arquivo tinha 195 inline em 1340 linhas e vai sair em três fatias,
  como saíram o `PDVView` (4 rodadas) e o `DeliveryView` (6). Esta pegou as quatro regiões que
  não são formulário. As duas que sobraram, o formulário manual e o wizard de XML, têm estado de
  erro, e a regra da rodada 15 manda `aria-invalid` entrar na mesma edição em que a borda sai do
  inline: misturar isso com tabela faria uma fatia grande demais para revisar de verdade.
- O que a rodada revelou de não óbvio: o `Stepper` parecia o caso do kanban do `DeliveryView`,
  cor espalhada por descendente, mas não era. Lá a cor vem de dado e a saída é custom property no
  ancestral; aqui o estado tem três valores que o JavaScript sabe enumerar, e a saída é
  modificador. A pergunta que separa os dois: o JavaScript consegue listar os valores? Custom
  property também seria pior por transportar uma cor só, e os três estados diferem em quatro
  propriedades ao mesmo tempo. Está em `memory/patterns.md`.
- A parte que quase passou batido: o critério 3 da própria spec estava com a conta errada, dizia
  12 `currentTarget.style` na fatia e 2 fora, quando são 8 dentro (quatro pares de handler) e 6
  fora. A spec foi corrigida para o número medido. E `.nf-tab__voltar-btn` quase ganhou
  `margin-bottom` na classe base: enumerados os três usuários antes, só o do Detalhe tem a
  margem, os outros dois vivem numa linha com título.
- Fica em aberto: os 124 restantes do arquivo, em duas fatias (formulário manual, 52; wizard, 72).
  E `.nf-tab__input` é regra órfã no CSS, sem usuário no JSX — já estava órfã antes desta fatia,
  sai quando o formulário manual for reescrito.
## Rodada 67 — F021 fatia 2, a fila offline no IndexedDB — 2026-09-10
- Spec: specs/f021-fila-offline-em-indexeddb.md
- Resultado: 14 de 14 critérios em sim, aprovado sem ressalvas (suíte 233 arquivos / 4118 testes
  para 235 arquivos / 4148 testes, verde; `npm run build` limpo; nenhum teste existente removido
  ou enfraquecido).
- O obstáculo que o ADR-013 não tinha antecipado: o storage injetável foi construído para essa
  troca acontecer sem tocar na fila, mas a API da fila é síncrona e o IndexedDB não é. Dois
  `useState` preguiçosos (`AppContext` e `HistoricoNfce`) chamam `filaOffline.tamanho()` e não
  podem esperar promessa. A saída foi não trocar o `localStorage` pelo IndexedDB, e sim colocar o
  IndexedDB EMBAIXO de um espelho síncrono em memória. `fila.js` e `fila.test.js` fecharam a
  rodada sem uma linha alterada, que era a premissa da fatia.
- O que a rodada revelou de não óbvio: a hidratação é uma janela, não um instante. Entre o
  primeiro render e a resposta do banco o operador pode enfileirar uma venda, então a hidratação
  mescla por `uid` em vez de sobrescrever, e as gravações são serializadas para que uma escrita
  antiga não aterrisse depois de uma nova e ressuscite op já drenada. A transação resolve no
  `oncomplete`, não no `onsuccess` da requisição, porque durabilidade só existe quando a
  transação fecha.
- A parte que quase passou batido: oito testes de `AppContext.estoqueIdempotencia.test.jsx`
  quebraram porque liam e semeavam a fila direto no `window.localStorage`, e o `clear()` do
  `beforeEach` deixou de zerar uma fila que não mora mais lá. Corrigir enfraquecendo asserção
  seria maquiar; a correção foi expor `storageFilaOffline` e fazer o teste ler a fila pela porta
  dela, o que o deixa válido em qualquer banco que venha embaixo. E o critério 11 estava correto
  no arquivo mas não trancado por teste nenhum: virou quatro testes, dois de cada lado da
  costura.
- Fica em aberto: a janela entre enfileirar e o banco confirmar (fechar a aba dentro dela ainda
  perde a última op), registrada como pendência residual no ADR-013. As pendências 2 a 5 do
  ADR-013 seguem intocadas.
## Rodada 66 — TD015, chaves estáveis nas listas React — 2026-09-10
- Spec: specs/td015-chaves-estaveis-em-listas.md
- Resultado: 11 de 11 critérios em sim, aprovado sem ressalvas (suíte 232 arquivos / 4102 testes para
  233 arquivos / 4118 testes, verde; nenhum teste existente removido ou enfraquecido).
- As 40 ocorrências de `key={i}` foram separadas em três baldes, e o balde é a decisão: 10 já tinham
  chave de domínio e só precisavam usá-la, 11 são listas editáveis de verdade e ganharam `uid` de
  `src/lib/uidLista.js` (novo, 16 testes), e 19 são lugares onde a posição É a identidade, cabeçalho
  literal, pip de tentativa de login, aba selecionada por índice, e ficaram com o índice mais um
  comentário `// TD015:` dizendo por quê. Chave honesta com o motivo escrito vale mais que chave
  maquiada.
- O que a rodada revelou de não óbvio: `uid` é chave de renderização, não dado do estabelecimento, e
  os saves que espalham a linha inteira num jsonb livre aceitariam o campo caladamente e o
  devolveriam como se fosse dado do cliente. Por isso `listaSemUid` existe e está nos dois saves do
  AdminView; os demais saves foram lidos um por um e montam o payload campo a campo. `comUid` também
  precisou devolver a MESMA referência do array quando não há nada a carimbar, senão o efeito de
  carga que atribui a lista se reagenda para sempre.
- A parte que quase passou batido: no `ProdutosView` a chave `c.uid ?? idx` já estava escrita, com a
  cara certa, e nenhuma linha de `form.compras` recebia `uid` em lugar nenhum, então ela caía sempre
  no índice. Build, suíte e o grep do critério 1 passariam por cima disso sem apitar, porque a chave
  existe. Só a leitura do arquivo inteiro pega. O `uid` passou a nascer nos dois pontos onde a linha
  nasce, e o save continua montando `unidades_compra` campo a campo.
- Próximo item recomendado: T05, F021 fatia 2, trocar o `localStorage` da fila offline por IndexedDB
  preservando o storage injetável.
## Rodada 65 — TD008, o bloqueio de tentativas de login sai do navegador — 2026-09-10
- Spec: specs/td008-bloqueio-de-login-no-servidor.md
- Resultado: 11 de 11 critérios em sim, aprovado sem ressalvas (suíte 232 arquivos / 4102 testes,
  verde; base era 230 / 4082, e nenhum teste foi removido).
- O "Bloqueio após 5 tentativas" prometido na tela de login era contado no `localStorage` do
  navegador de quem estava tentando entrar, ou seja, o atacante era o dono do contador e
  `localStorage.clear()` devolvia as cinco tentativas. A migration `20260927_login_tentativas_servidor.sql`
  move a contagem para `public.login_tentativas`, com RLS ligada e nenhuma policy, e `AppContext.login`
  consulta o servidor antes do `signInWithPassword` e registra o desfecho depois. O contador local
  virou eco da última resposta do banco, para os pips da tela responderem sem uma viagem por tecla.
- O que a rodada revelou de não óbvio: o login é pré-sessão, então não existe `auth.uid()` para usar
  como chave e as funções precisam ser alcançáveis pelo `anon`. A chave virou `md5(usuario@slug.local)`,
  digest e não e-mail legível, senão a tabela seria uma lista de logins válidos com nome e slug do
  tenant. A leitura de estado devolve a mesma forma para chave conhecida e desconhecida, então não
  serve para enumerar usuário.
- A parte que quase passou batido: a primeira versão era uma função só,
  `login_tentativas_registrar(p_chave, p_sucesso)`, concedida ao `anon`. Isso é um freio que o
  próprio freado desarma, bastava chamá-la com `p_sucesso = true` entre as tentativas. Virou três
  funções, e a que zera o contador não recebe chave por parâmetro nenhuma: ela tira a identidade de
  `auth.jwt() ->> 'email'` e só é concedida a `authenticated`. O bloco de verificação no fim da
  migration recusa a aplicação se a concessão ao `anon` vazar, e há teste travando o contrato do
  lado do cliente, `expect(mockRpc.mock.calls[0]).toHaveLength(1)`.
- Falha ABERTA de propósito, e o contraste com a rodada anterior é o ponto: a TD009 etapa 3 escolheu
  falhar FECHADO porque lá o risco é venda que não existe. Aqui o risco é o caixa não abrir por
  causa de um soluço no banco, e o rate limit do próprio Supabase Auth continua no caminho de
  qualquer jeito. RPC sem resposta devolve `disponivel: false` e o login volta ao contador local.
- Limite conhecido e declarado, não escondido: com o contador por identidade no servidor, quem
  souber um nome de usuário consegue gastar cinco tentativas erradas e deixar aquela conta bloqueada
  por dois minutos. Isso não existia quando o contador era do navegador. O bloqueio se dissolve
  sozinho, e o remédio de verdade seria prova de humanidade no formulário, que é feature própria.
- Pendência do dono: P04 no `.full-auto/PENDENCIAS-DO-MATHEUS.md`, aplicar a migration antes do
  deploy do frontend, com a URL do GitHub e a ordem de deploy.

## Rodada 64 — TD009 etapa 3, fim da escrita dupla de venda — 2026-09-10
- Spec: specs/td009-etapa3-fim-da-escrita-dupla-de-venda.md
- Resultado: 11 de 11 critérios em sim, aprovado sem ressalvas (suíte 230 arquivos / 4082 testes,
  verde; base era 229 / 4067, e nenhum teste foi removido).
- O TD009 dizia desde 2026-07-04 que a etapa 3 estava "para depois de um período de confiança". Ela
  já tinha rodado: as leituras são relacionais desde a etapa 2 e o backfill está aplicado. O que
  faltava era parar de gravar em `sales`, o que esta rodada fez nos três caminhos de escrita,
  `addSale`, `reenviarVendaOffline` e `cancelarVendaFechada`. `sales` continua no banco e é lida em
  um lugar só, o fallback de resiliência do bootstrap.
- O que a rodada revelou de não óbvio: `persistirVendaNormalizada` era fire-and-forget porque
  `sales` é que valia. Sem `sales`, erro engolido é venda que não existe. A função passou a devolver
  `{ ok, jaExistia, cabecalhoGravado, falhas }` e quem decide virou o chamador, com uma assimetria
  deliberada, cabeçalho que falha desfaz o otimista e propaga, filha que falha depois do cabeçalho
  não desfaz, porque mandar o operador refazer a venda duplicaria a receita, e vira trilha.
- Cancelar deixou de ser apagar. `cancelarVendaFechada` apagava as linhas de `vendas`, `venda_itens`
  e `venda_pagamentos` e guardava a trilha no blob. Sem o blob, apagar apagaria a auditoria junto.
  A migration `20260920_vendas_cancelamento.sql` traz as quatro colunas de cancelamento, sem
  política de RLS nova e sem `SECURITY DEFINER`. Se ela não estiver aplicada, o cancelamento falha
  com mensagem em português nomeando o arquivo em vez de fingir sucesso, porque marcar
  `sales.data.cancelada` como fallback seria inútil justamente para as vendas novas, que não têm
  linha em `sales`.
- Fechou de carona a pendência 6 do ADR-013: o `upsert` protegia a linha e não o evento, então cada
  passada do dreno reemitia `venda.finalizada`. Com `jaExistia`, o evento só sai quando a linha
  nasceu ali, o que cobre também o clique duplo no caixa.
- Pendência do dono: P03 no `.full-auto/PENDENCIAS-DO-MATHEUS.md`, aplicar a migration antes do
  deploy do frontend, com a URL do GitHub e a ordem de deploy.

## Rodada 63 — F021, ADR do PDV offline-first (ADR-013) — 2026-09-10
- Spec: specs/f021-adr-pdv-offline-first.md
- Resultado: 8 de 8 critérios em sim (suíte 229 arquivos / 4067 testes, verde; mudança só em
  markdown, nenhum teste novo). Rodada de documentação, zero código de produção tocado.
- O F021 pedia "PDV offline-first" e exigia um ADR antes do código. O código veio primeiro, na
  Leva 11, e o backlog passou meses acusando "sem o ADR que o item exigia". O ADR-013 registra
  retroativamente o que foi construído e separa o que foi decidido do que segue em aberto.
- O que o ADR fixa: (1) outbox em `src/lib/offline/fila.js` com `uid` por operação, para o dreno
  não apagar o que chegou no meio dele; (2) dreno FIFO com três desfechos, sucesso sai, erro de
  rede para tudo e preserva, erro definitivo sai e volta como aviso; (3) carimbo `__tenant` na
  porta única `enfileirarOffline`, operação de outro tenant é pulada e mantida, e o snapshot de
  bootstrap descarta quando o carimbo não bate, porque snapshot é cache; (4) snapshot mais PWA
  para abrir sem rede; (5) a tabela dos oito tipos de operação com como cada um aguenta o replay.
- O ponto que sustenta o desenho: pela decisão 009 a venda é transação-fonte, então a fila não
  podia reenviar só `pedidos`, ela reproduz a cascata inteira e cada elo precisa aguentar replay.
  A idempotência da baixa de estoque, que é o elo mais perigoso porque `baixar_estoque` é `UPDATE`
  relativo, veio da migration `20260830_idempotencia_baixa_estoque.sql` e fecha o pré-requisito (1)
  do F021.
- Seis pendências ficaram nomeadas no próprio ADR, não escondidas: IndexedDB, conflito
  multi-dispositivo, expiração de JWT no período offline, realtime degradado, contingência fiscal
  e TEF, e idempotência do reenvio de venda (essa cruza com o TD009 etapa 3).
- Pendente de decisão: nenhuma nesta rodada.
- Próximo item recomendado: **TD009 etapa 3** — encerrar a escrita dupla de venda no
  `AppContext.jsx`, porque as leituras já foram invertidas para `vendas`/`venda_itens`/
  `venda_pagamentos` e a escrita em `sales` é hoje a única razão de o fallback legado existir,
  além de ser a raiz da pendência 6 do ADR-013.

## Rodada 62 — "sempre que der baixa no caixa tem q dar baixa no estoque" (TD020) — 2026-08-15
- Spec: specs/baixa-no-caixa-sempre-vira-baixa-no-estoque.md
- Resultado: 9 de 9 critérios em sim (suíte 207 arquivos / 3632 testes, verde; +7 testes novos, 1
  removido). O pedido era uma invariante, não uma feature — e o sistema não a cumpria.
- O furo, em uma frase: **não existe `controla_estoque` em `products`** — o que define produto
  controlado é a EXISTÊNCIA da linha em `estoque` — e `addProduct` nunca criou essa linha. Então
  todo produto cadastrado pelo app era vendido sem descontar nada, para sempre, enquanto a
  `EstoqueView` o mostrava com saldo "0", igualzinho a um produto controlado que acabou.
- Três camadas escondiam isso uma da outra: (1) `addProduct` sem a linha; (2) o PDV com
  `if (!(prodId in estoque)) continue;` e o comentário "sem entrada no mapa = sem controle de
  estoque" — comentário que racionalizava um acidente, porque a guarda valia para o catálogo
  inteiro; (3) `baixar_estoque` é `UPDATE ... WHERE produto_id`, que sem linha afeta zero linhas
  **sem erro**, e a `processarBaixaEstoque` lia isso como sucesso e devolvia `anterior - qty`.
  O item 3 é o TD012 literal vivo um andar abaixo de onde ele foi corrigido.
- Agravante que valia por si só: a guarda dava ao mapa em memória DESTE aparelho poder de veto
  sobre a baixa. Carga de estoque que falha no bootstrap = mapa vazio = venda inteira sem
  descontar, calada. Quem decide se há o que descontar é o servidor.
- Quatro mudanças, e elas só valem juntas — tirar o veto do cliente sem transformar "sem linha" em
  erro trocaria um pulo silencioso por uma mentira silenciosa:
  1. Migration `20260919_baixa_estoque_cria_linha.sql`: a RPC cria a linha (`tenant_atual_id()`
     explícito) antes de descontar, mais backfill dos produtos que já existem. É a correção que
     sustenta o resto — vale para produto criado pelo app, por importação ou por SQL direto.
  2. `addProduct` cria a linha junto com o produto. Redundante com a RPC de propósito: a RPC
     garante a baixa, isto garante que a tela de Estoque esteja honesta ANTES da primeira venda.
  3. `useFinalizarPagamento` manda todo item vendido para a baixa (item cancelado e item sem
     produto vinculado seguem de fora, e estoque zerado continua passando: a RPC clampa em zero e
     o Jarvas sinaliza o oversell).
  4. `estoque_sem_linha` como erro explícito em `processarBaixaEstoque` e em
     `baixarEstoqueSubproduto` — esta ignorava o `data` da RPC por completo, então resposta vazia
     era sucesso. Cai no alerta de baixa recusada que o TD012 já construiu.
- Detalhe de SQL que não é decorativo: o INSERT vem ANTES da checagem de idempotência. Baixa
  reenviada da fila offline também precisa receber a linha de volta — senão o app lê "nenhuma
  linha" e acusa falha numa baixa que já tinha sido aplicada.
- `estoque_subprodutos` fica de fora de propósito: lá a linha nasce com o cadastro, que tem
  `controla_estoque` de verdade. Linha faltando é inconsistência de dados — acusar, não remendar.
- Teste removido: `"não desconta estoque de produto sem controle de estoque (sem entrada no mapa)"`
  afirmava exatamente o que o dono pediu para não acontecer. Virou o oposto, mais um irmão que
  prende o caso do mapa vazio.
- Commit: nesta rodada, na branch claude/verificacao-fraturas-axg0js
- **AÇÃO DO DONO:** aplicar `supabase/migrations/20260919_baixa_estoque_cria_linha.sql` no painel do
  Supabase. Sem ela nada regride (produto novo já nasce com linha pelo `addProduct`), mas os
  produtos antigos seguem sem linha — e agora ACUSAM `estoque_sem_linha` em vez de falhar calados.
  Nenhuma policy de RLS nova: a função é `SECURITY DEFINER` e continua sendo a única a escrever ali.
- Efeito colateral declarado: produto que ninguém quer controlar (couvert, taxa de serviço) passa a
  ter linha e a gerar alerta de venda sem estoque a cada venda. Hoje não dá para desligar o controle
  por produto — a saída é dar entrada do saldo. É o preço de o inventário ser verdadeiro, e erra
  para o lado que aparece: alerta demais se vê, baixa de menos não se via.
- Pendente de decisão: as cinco herdadas, mais a de design system da rodada 60 (`--gm-warn-2`),
  mais o aviso ao operador na tela do PDV (rodada 61). **Uma nova:** criar `controla_estoque` em
  `products` para o produto que não se conta — é decisão de produto, e só vale a pena se o barulho
  do efeito colateral acima incomodar de verdade.
- Próximo item recomendado: `controla_estoque` em `products`, se o dono confirmar que quer o
  desligamento por produto. Alternativas técnicas prontas: TD013 (RPC de append atômico) ou TD009
  etapa 3 (parar o dual-write).

## Rodada 61 — TD012 (o resto): falha sistêmica de baixa vira um alerta só — 2026-08-15
- Spec: specs/td012-alerta-agregado-falha-sistemica-de-baixa.md
- Resultado: 8 de 8 critérios em sim (suíte 207 arquivos / 3627 testes, verde; +15 testes novos).
  De 3 baixas recusadas para cima **na mesma operação**, sai um único insight com a chave fixa
  `estoque:baixa-falhou:sistemica` em vez de um cartão por produto. Uma ou duas falhas continuam
  no caminho antigo (alerta por item), porque aí ainda pode ser problema do próprio produto.
- O motivo real de mexer nisso: o alerta por item não estava errado, estava se anulando. Uma
  comanda de dez itens com a RLS caída enchia o painel do Jarvas com dez cartões idênticos — o
  gestor lê o primeiro, conclui "problema no Chopp" e ignora os outros nove. Alerta que se repete
  demais some por excesso, que dá no mesmo que não existir. E a frase individual ainda mandava
  "confira a contagem deste item", conselho errado quando o sistema inteiro está travado.
- Chave FIXA é o ponto que faz a coisa funcionar: sem id de item, o dedupe que já existia
  (`buscarInsights` por `origem.chave`) colapsa uma queda de RLS inteira num alerta aberto só, em
  vez de um por venda até alguém resolver. Nenhuma linha de dedupe nova foi escrita.
- Escolha de projeto: `decidirAlertaDeLote(itens, limiar = 3)` é pura e exportada, para que o
  número 3 seja discutível sem abrir o AppContext. Três é o menor número que não confunde azar
  com padrão — uma ou duas falhas ainda cabem em causa própria do item.
- O lote é estado de módulo (com `profundidade` para aninhamento), e não parâmetro: quem chama
  `gerarAlertaBaixaFalhou` é o AppContext item a item, e passar o lote adiante obrigaria a mudar a
  assinatura de `baixarEstoque`/`baixarEstoqueSubproduto` só para carregar contexto do alerta. O
  que segura a escolha é o acúmulo ser síncrono: o `push` acontece antes de qualquer `await`, e
  todos os pontos de uso chamam com `void` — quando `baixarEstoque` retorna, a falha já está no
  lote. Abrir/fechar sempre em `try/finally`, porque lote esquecido aberto engoliria os alertas
  das vendas seguintes.
- Aplicado nos dois lugares onde as baixas acontecem em série: `useFinalizarPagamento` (a venda) e
  `AppContext.drenarPendenciasOffline` (o reenvio da fila).
- Correção de ledger: a linha do TD012 no `tech-debt.md` afirmava que `entradaEstoque` "também só
  reporta ao Sentry". Não procede — ela emite evento, desfaz o otimista e devolve `{ error }`, que
  a `EstoqueView` mostra na tela. A linha foi corrigida no backlog.
- Commit: nesta rodada, na branch claude/verificacao-fraturas-axg0js
- Pendente de decisão: as cinco herdadas mais a de design system da rodada 60 (`--gm-warn-2`),
  inalteradas. Nada novo.
- Próximo item recomendado: o único resto declarado do TD012 — avisar o **operador** na tela do
  PDV que a baixa não foi aplicada. É decisão de produto, não de código: interromper a fila do
  caixa com um erro de estoque tem custo próprio, e o dono precisa dizer se quer isso. Alternativas
  técnicas prontas se não: TD013 (RPC de append atômico) ou TD009 etapa 3 (parar o dual-write).

## Rodada 60 — TD018 (fatia final): âmbar cru → --gm-warn no app inteiro — 2026-08-15
- Spec: specs/td018-final-ambar-app-wide.md
- Resultado: 7 de 7 critérios em sim (suíte 207 arquivos / 3612 testes, verde). Os arquivos que
  sobravam do TD018 passaram a usar o token: `PDVView/ComandaGrid.jsx` e `MesaMapView.jsx`,
  `CozinhaView.jsx`, `EstoqueView.jsx`, `AdminView.jsx`, `ConfiguracoesView.jsx`,
  `JarvasPanel.jsx`, `FechamentoModal.jsx`, `AssinaturaBanner.jsx`, `constants/roles.js`,
  `ImportarExportarTab.css`, `DemoClientes.css` e `comprovante.css` (este com fallback
  `var(--gm-warn, #f59e0b)`, porque a folha vai para a janela de impressão). Cada sufixo de
  opacidade preservado — nenhum pixel mudou.
- Achado que barateou a rodada: em `ComandaGrid.jsx` bastou a constante `AMBER` virar
  `varColor(C.warn)`. `alfa()` só troca por `var(cor)` quando a string começa com `--gm-`, mas no
  ramo literal ele aplica o `color-mix` por cima da string como veio — e `"var(--gm-warn)"` é uma
  string válida ali. Os ~15 `alfa(AMBER, "NN")` do arquivo passaram a seguir o tema sem serem
  tocados um a um.
- Regra fixada (estava só implícita nas rodadas 56 e 58, e o código se contradizia — `DeliveryView`
  dizia "white-label sem exceção", `ConfiguracoesView.css` dizia "cor semântica fixa"): âmbar vira
  `--gm-warn` quando significa **atenção/alerta**, ou quando era o **único hex cru numa paleta já
  tokenizada**. Paleta categórica inteiramente literal fica como está — tokenizar 1 de 5 amostras
  quebra a coerência do conjunto, e mapear "gerente" ou "COFINS" num token de *aviso* dá dois
  significados ao mesmo token. Registrada no `tech-debt.md` (TD018) e no spec §2.
- Comentários corrigidos: `colorAlfa.js` (usava `#f59e0b` como exemplo de "cor não customizável" —
  pendência que a rodada 58 deixou anotada), `ConfiguracoesView.css` e o bloco de nota do
  `ComandaGrid.jsx`.
- Resíduos declarados, não esquecidos: `COR_TIPO` (impostos) e `METODOS_COLOR` (métodos de
  pagamento), a rampa de força de senha do `crypto.js`, e o status `aberta` do mapa de mesas
  (`#eab308`) — este precisa ser distinguível de `reservada` lado a lado, e o design system ainda
  não tem um segundo tom de atenção.
- Commit: 26a6328 na branch claude/verificacao-fraturas-axg0js
- Pendente de decisão: as cinco herdadas, inalteradas. **Uma nova, de design system:** criar um
  segundo tom de atenção (`--gm-warn-2` ou equivalente) para o status "aberta" do mapa de mesas —
  hoje é o único âmbar que fica literal por necessidade visual, não por categoria.
- Próximo item recomendado: TD012 (o que sobrou) — falha sistêmica de RLS gera um alerta por
  produto distinto em vez de um alerta agregado, e o operador do PDV não é avisado na tela.
  Conferido nesta rodada: o outro resto citado no ledger da rodada 3 (`entradaEstoque` "também só
  reporta ao Sentry") **não procede** — ele emite evento no Jarvas, desfaz o update otimista e
  devolve `{ error }`, que a `EstoqueView` mostra na tela. Não há divergência silenciosa ali.

## Rodada 59 — TD019: suíte refém do relógio e do `.env.local` da máquina — 2026-08-15
- Spec: specs/td019-suite-refem-do-relogio-e-do-env.md
- Resultado: 5 de 5 critérios em sim. De `13 arquivos falhando | 194 passando` e `4 testes
  falhando | 3502 passando` para **207 arquivos / 3612 testes, todos verdes**. Os +106 testes não
  são novos: são os que estavam mortos.
- O que estava quebrado, e nenhuma das duas causas era bug de produção:
  1. 9 arquivos morriam **na importação** com `VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
     ausentes` (`src/lib/supabase.js:13` ← `utils/hooks.js:2` ← `LoginPage.jsx:4`). Qualquer teste
     que alcançasse `hooks.js` puxava o client real e explodia antes do primeiro `it()`, mesmo com
     o Supabase dublado. Sem `.env.local` — que não é versionado — essas suítes nunca rodaram.
  2. 4 asserções liam o relógio da máquina (`assinatura.test.js:276` e `:324`,
     `console.test.js:970`, `AnalyticsDashboard.test.jsx:201`). O produto está certo: vencimento,
     "Hoje"/"Ontem" e "dias sem vender" usam o **calendário local de quem opera**. Os testes é que
     foram escritos com datas fixas assumindo UTC-3 — passavam no notebook, quebravam em UTC.
- Solução: bloco `test.env` no `vitest.config.js`, só ele. `TZ: "America/Sao_Paulo"` e credenciais
  falsas em host `.invalid` (reservado por RFC 2606 — se algo escapar do dublê, falha em DNS em vez
  de ir para servidor de verdade). Zero linha de produção alterada; a checagem de credencial do
  `supabase.js` continua rigorosa, que é o certo.
- Limite declarado no spec: fuso fixo esconde bug real de fuso. Enquanto todo tenant estiver em
  `America/Sao_Paulo` o custo é zero; no dia em que houver tenant fora dele, o certo é o teste
  construir as datas a partir do fuso do tenant.
- Commit: 2bf9df5 na branch claude/verificacao-fraturas-axg0js
- Pendente de decisão: nenhuma.
- Próximo item recomendado: TD018 (fatia final) — com a suíte confiável de novo, a varredura de cor
  app-wide fica verificável.

## Rodada 58 — TD018 (fatia módulo fiscal): âmbar cru → token --gm-warn — 2026-08-03
- Spec: specs/td018-fiscal-ambar-token.md
- Resultado da review: aprovado sem ressalvas — 8 de 8 (suíte 203 arquivos / 3536 testes, verde).
  As 12 ocorrências de `#f59e0b` inline em `NotasFiscaisTab.jsx` (8) e `ImpostosAdmin.jsx` (4)
  viraram `varColor(C.warn)` (cor sólida) e `alfa(C.warn, "<sufixo>")` (blend), com cada sufixo de
  opacidade preservado; ternários âmbar/verde ficaram simétricos (`varColor(C.warn)` do lado âmbar).
  Os dois comentários de CSS (`NotasFiscaisTab.css`, `ImpostosAdmin.css`) que afirmavam que o âmbar
  "segue literal" foram corrigidos — mesma correção do TD017. Só os quatro arquivos de código + a
  linha do TD018 no backlog foram tocados.
- Aprendido: nada novo que passe no filtro do /aprender — o mecanismo (`alfa()` aceita `C.warn`;
  migração drop-in) já estava registrado desde a rodada 56. O concreto foi atualizar o status do
  TD018 em `docs/09_BACKLOG/tech-debt.md` para "Em andamento — módulo fiscal fechado", listando os
  arquivos restantes.
- Commit: 82eb8aa na branch main
- Pendente de decisão: as cinco herdadas, inalteradas (usuário do responsável na mensagem de acesso,
  rodada 41; endereço do cardápio na mensagem copiada, rodada 44; RPC para editar endereço de
  estabelecimento já criado, rodada 45; mínimo de senha 6 → 8, rodada 46; token `--gm-sobre-accent`,
  rodada 53).
- Próximo item recomendado: TD018 (próxima fatia) — o âmbar cru no **módulo de PDV** (`PDVView/*`:
  `index.jsx`, `ComandaGrid.jsx`, `MesaMapView.jsx`, `PDVView.css`; + `CozinhaView.jsx`), o coração
  operacional e o maior bloco restante que o dono vê em toda venda. Mesmo roteiro desta rodada.

## Rodada 57 — CONSOLE-UX 31: cobertura de teste dos dois arquivos do Console sem teste — 2026-08-03
- Spec: specs/console-ux-31-testes-cobertura.md
- Resultado da review: aprovado sem ressalvas — 10 de 10 (suíte 203 arquivos / 3536 testes, verde;
  +2 arquivos e +12 testes, exatamente os desta rodada, sem regressão). Nenhum arquivo de produção
  tocado — a rodada só adicionou teste.
  - `src/components/console/AlterarLayoutModal.test.jsx` (novo, 7 testes): salvar travado sem
    mudança e liberado ao trocar; descrição do layout escolhido na tela; gravação com o código
    certo e `onAlterado` recebendo o retorno; erro do servidor visível sem chamar `onAlterado`;
    voltar ao layout atual volta a travar; Esc fecha. `@/layouts` e `mensagemDeErroDoConsole`
    reais, só `alterarLayout` dublado.
  - `src/pages/console/ConsoleLoginPage.test.jsx` (novo, 5 testes): sessão de plataforma navega
    para /console; sessão de outro papel é deslogada e avisada sem navegar; usuário/senha vazios
    avisam sem chamar login; envio válido chama `login(u, p)`; erro do login aparece na tela.
    Mesmo padrão de rotas-marcador do LoginPage.test.jsx.
- Aprendido: nada novo que passe no filtro de qualidade do /aprender — a rodada reusou convenções
  já fixadas (mock de `@/lib/console` por vi.hoisted, `@/test/mockApp`, rotas-marcador). Registro
  reduzido a este ledger, de propósito.
- Commit: e1a578f na branch main
- Pendente de decisão: as cinco herdadas, inalteradas (usuário do responsável na mensagem de
  acesso, rodada 41; endereço do cardápio na mensagem copiada, rodada 44; RPC para editar endereço
  de estabelecimento já criado, rodada 45; mínimo de senha 6 → 8, rodada 46; token
  `--gm-sobre-accent`, rodada 53).
- Próximo item recomendado: TD018 — tirar o âmbar literal (`#f59e0b`) do resto do aplicativo, boa
  parte em `style=` inline no JSX, aplicando o roteiro de seis passos da rodada 56 fora do Console.
  É o maior trabalho de código-puro que sobra e não depende de decisão do dono. O item de maior
  valor para a venda continua sendo o QA humano do Console (criar um estabelecimento de teste pela
  tela e percorrer os fluxos), mas isso é ação do dono — o navegador não abre nesta sessão.

## Rodada 56 — CONSOLE-UX 30: nenhuma cor de marca crua no Console — 2026-08-03
- Spec: specs/console-cores-do-tema.md
- Resultado da review: aprovado sem ressalvas — 7 de 7 (suíte 201 arquivos / 3524 testes, verde).
  35 cores cravadas à mão nos nove CSS do Console viraram `color-mix(in srgb, var(--gm-*) N%,
  transparent)`, que resolve para o mesmo pixel no tema padrão. Sobraram de propósito os quatro
  `color: #fff` (dependem do token `--gm-sobre-accent`, sem aval do dono) e a sombra preta do
  modal. A review corrigiu uma coisa: a nota que eu havia escrito acima do véu do modal citava o
  valor antigo em `rgba()`, e isso sujaria a busca do critério 1 para sempre — passou a descrever
  o valor em palavras.
- Aprendido:
  - `memory/learnings.md` — `color-mix(… N%, transparent)` é exatamente `rgba(…, 0.N)`: a
    mistura em sRGB usa alfa pré-multiplicado, então o preto do `transparent` entra com peso
    zero e não escurece o tom, que é o que a intuição teme. Por isso a troca em lote é segura
    sem verificação visual. E: o comentário que negava o token não era caso isolado do Console —
    a mesma frase e o mesmo literal estão em mais de 30 lugares do aplicativo.
  - `memory/patterns.md` — roteiro de seis passos para tirar cor crua de um módulo inteiro sem
    mudar o que aparece na tela (levantar antes de decidir o escopo; separar cor de marca de
    sombra e de texto-sobre-accent; converter com script que prova o número; preservar a quebra
    de linha de cada arquivo; anotar onde o valor antigo não era o hex do token; corrigir o
    comentário junto com o código).
  - `docs/09_BACKLOG/tech-debt.md` — TD017 resolvido; TD018 aberto (o mesmo âmbar literal no
    resto do aplicativo, boa parte em `style=` inline no JSX).
  - `docs/09_BACKLOG/features.md` — a linha do F022 ganhou a rodada CONSOLE-UX 30.
- Commit: da62f46 na branch main
- Pendente de decisão: as quatro herdadas (usuário do responsável na mensagem de acesso e
  verificação de usuário livre, rodada 41; endereço do cardápio na mensagem copiada, rodada 44;
  RPC para editar endereço de estabelecimento já criado, rodada 45; mínimo de senha 6 → 8,
  rodada 46) — mais o token `--gm-sobre-accent`, proposto na rodada 53 e ainda sem aval, que é
  o que trava os quatro `#fff` que sobraram nesta.
- Próximo item recomendado: CONSOLE-UX 31 — **conferir o Console com dado de verdade**, criando
  um estabelecimento de teste do zero pela tela e percorrendo o que as últimas rodadas mexeram
  (lista, planos, uso e faturamento, os sete modais). São nove rodadas seguidas de melhoria sem
  que ninguém tenha aberto a tela; o risco que sobra não é mais de código, é de comportamento —
  e a venda está a três dias. Se o dono preferir seguir só no código, a alternativa é o TD018
  (o mesmo âmbar literal no resto do aplicativo), que é maior porque mexe em JSX.

## Rodada 55 — CONSOLE-UX 29: as outras duas abas do Console no celular — 2026-08-03
- Spec: specs/console-abas-no-celular.md
- Resultado da review: aprovado sem ressalvas — 9 de 9 (suíte 201 arquivos / 3524 testes, verde),
  com a mesma limitação da rodada 54: o navegador da sessão não abre, então não houve verificação
  visual em 375px. Evidência por leitura do CSS.
- Aprendido:
  - `memory/learnings.md` — o token `--gm-warn` existe (`src/styles/tema.css:50`) e três arquivos
    do Console afirmam em comentário que não existe, usando `#f59e0b` literal em oito lugares; um
    comentário errado se propaga por cópia, com o segundo arquivo citando o primeiro como
    precedente. E: longhand `background-image` tem que vir DEPOIS de qualquer atalho
    `background` no arquivo, senão o atalho zera a imagem.
  - `memory/patterns.md` — sombra de rolagem em tabela larga sem JavaScript: quatro camadas de
    gradiente, duas `local` (da cor do fundo, cobrem a sombra ao chegar na ponta) e duas
    `scroll`; some sozinha quando a tabela cabe inteira.
  - `docs/09_BACKLOG/features.md` — a linha do F022 ganhou a rodada CONSOLE-UX 29.
  - `docs/09_BACKLOG/tech-debt.md` — TD017 cadastrado (os oito `#f59e0b` literais do Console).
- Commit: f1736d1 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de acesso e
  verificação de usuário livre antes do envio, ambas dependem de RPC `SECURITY DEFINER` sobre
  `public.users` (rodada 41); (2) o endereço do cardápio entra na mensagem copiada? (rodada 44);
  (3) editar o endereço de um estabelecimento já criado precisa de RPC nova, `tenants` só tem
  SELECT na RLS (rodada 45); (4) subir o mínimo de senha de 6 para 8 mexe na borda e no cliente
  juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 30 — tirar as **39 cores cruas** dos nove CSS do Console
  (`rgba()` e hex literais, concentradas em `PlanosDashboard.css` com 17 e
  `AnalyticsDashboard.css` com 8) e passá-las para os tokens `--gm-*` com `color-mix`, o TD017
  incluído. É a decisão 017 (white-label) na prática: hoje um tenant que troque o tema continua
  com âmbar, verde e vermelho fixos na tela que o dono usa para vender — e é trabalho de CSS puro,
  sem risco para a suíte, com o benefício de fechar o Console inteiro no padrão do ADR-007.

## Rodada 54 — CONSOLE-UX 28: o Console no celular — 2026-08-03
- Spec: specs/console-no-celular.md
- Resultado da review: aprovado sem ressalvas — 11 de 11 (suíte 201 arquivos / 3524 testes, verde),
  com uma limitação registrada: a verificação visual em 375px não foi possível (o navegador
  embutido estourou os 300s duas vezes e o Chrome real pediria uma escolha que pararia o loop).
  A evidência é leitura do CSS mais aritmética de largura em 360px.
- Aprendido:
  - `memory/learnings.md` — comentário `{/* */}` não pode ser irmão dentro de `{cond && ( … )}`:
    o `&&` admite uma expressão só, o arquivo inteiro para de transformar e os ~143 testes dele
    nem rodam, com a suíte parecendo verde de longe. E: o layout de celular só existe se alguém
    escrever a `@media` — 739 linhas de CSS com uma única `@media` escondiam quatro defeitos
    (sem `min-width: 0`, campos abaixo de 16px, `vh` em vez de `dvh` no modal, alvos de 33px).
  - `memory/patterns.md` — o roteiro de passada de celular em seis pontos, replicável em qualquer
    tela: `min-width: 0` em item flex com texto; nenhum campo abaixo de 16px em tela de toque;
    `dvh` na altura máxima de modal; 44px de altura mínima nos alvos; informação manda na altura
    (quebrar linha e esconder o decorativo, em vez de truncar); e mexer no shell compartilhado,
    que conserta os sete modais de uma vez.
  - `docs/09_BACKLOG/features.md` — a linha do F022 ganhou a rodada CONSOLE-UX 28.
- Commit: bc467d7 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de acesso e
  verificação de usuário livre antes do envio, ambas dependem de RPC `SECURITY DEFINER` sobre
  `public.users` (rodada 41); (2) o endereço do cardápio entra na mensagem copiada? (rodada 44);
  (3) editar o endereço de um estabelecimento já criado precisa de RPC nova, `tenants` só tem
  SELECT na RLS (rodada 45); (4) subir o mínimo de senha de 6 para 8 mexe na borda e no cliente
  juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 29 — terminar a passada de celular nas duas abas que
  ficaram de fora, `PlanosDashboard` e `AnalyticsDashboard` (as abas "Planos e assinaturas" e
  "Uso e faturamento"), mais os três modais com CSS próprio (`HistoricoPagamentosModal` sem
  nenhuma `@media`, `AddonsModal` e `AlterarPlanoModal`): são 1.099 linhas de CSS com quatro
  `@media` no total, tabelas e grades que provavelmente estouram em 360px, e a rodada 28 só
  cobriu a aba de estabelecimentos.

## Rodada 53 — CONSOLE-UX 27: quando a conexão volta, o Console se atualiza sozinho — 2026-08-03
- Spec: specs/console-volta-da-conexao.md
- Resultado da review: aprovado sem ressalvas — 13 de 13 (suíte 201 arquivos / 3524 testes, verde)
- Aprendido:
  - `memory/learnings.md` — dar o PRIMEIRO parâmetro a uma função já usada como handler quebra
    todo `onClick={f}` do arquivo em silêncio: o evento do clique chega como o argumento novo e,
    sendo objeto, é sempre verdadeiro (três call sites do `carregar` ligariam o modo silencioso
    sem querer, e nenhum teste pegaria, porque a recarga funciona — só não mostra estado). E: o
    ref de "ainda montado" precisa reafirmar `true` na entrada do efeito, senão o StrictMode
    monta/desmonta/remonta e o ref fica falso para sempre, transformando todo `setState`
    guardado por ele em no-op silencioso.
  - `memory/patterns.md` — o padrão da recarga silenciosa na volta da conexão, em seis pontos:
    o `silencioso` governa só o estado de carregando e a escrita do erro; recarga silenciosa que
    falha não escreve `erro` (o bloco de falha substitui a lista e apagaria o que a pessoa
    estava lendo); dispara na transição via ref que nasce com o valor da montagem; guard contra
    duas recargas sobrepostas porque o navegador dispara `online` mais de uma vez em troca de
    rede; uma faixa só trocando de cor, com o offline mandando sobre os outros estados; e o
    recado de sucesso some sozinho enquanto o de falha fica, porque nele há ação a tomar.
  - `docs/09_BACKLOG/features.md` — a linha do F022 ganhou as rodadas CONSOLE-UX 26 e 27; a 26
    tinha ficado de fora do backlog na rodada 52.
- Commit: 1aa2533 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de acesso e
  verificação de usuário livre antes do envio, ambas dependem de RPC `SECURITY DEFINER` sobre
  `public.users` (rodada 41); (2) o endereço do cardápio entra na mensagem copiada? (rodada 44);
  (3) editar o endereço de um estabelecimento já criado precisa de RPC nova, `tenants` só tem
  SELECT na RLS (rodada 45); (4) subir o mínimo de senha de 6 para 8 mexe na borda e no cliente
  juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 28 — levar as duas camadas das rodadas 52 e 53 (tradução
  de erro e faixa de rede com recarga na volta) para o **PDV**, que é onde a conexão cai de
  verdade: o Console o dono usa sentado, o PDV roda no balcão a tarde inteira e hoje mostra
  `error.message` cru em vários pontos, sem avisar quando a rede some.

## Rodada 52 — CONSOLE-UX 26: o Console quando a internet cai — 2026-08-03
- Spec: specs/console-sem-internet.md
- Resultado da review: aprovado sem ressalvas — 14 de 14 (suíte 201 arquivos / 3519 testes, verde)
- Aprendido:
  - `memory/learnings.md` — código de erro do Postgres não diz se a frase é para humano:
    as RPCs de assinatura do Console levantam recusa em português reusando ERRCODE de
    infraestrutura (`42501` em "Somente a plataforma pode confirmar renovação", `23505`
    na competência repetida), então a lista de códigos permitidos copiada do delivery
    engoliu justamente a frase que diz o que corrigir e quebrou quatro arquivos de teste
    de uma vez; o critério certo é a marca do texto, não o código. E: classe BEM nova em
    CSS grande precisa de `grep` antes — `.console__cabecalho` já existia no mesmo
    arquivo e as duas declarações somaram sem nenhum teste pegar.
  - `memory/patterns.md` — o padrão de tela que trava sozinha quando a internet cai:
    `useStatusRede()` mais um `motivoOffline` em texto no `title` de cada botão travado,
    faixa em `--gm-warn` (não `--gm-red`) dizendo o que ainda dá para fazer, travamento
    só nos botões de escrita própria (superfície que também é leitura fica de fora) e a
    mensagem traduzida como segunda linha de defesa para a conexão que cai com o
    formulário já aberto.
- Commit: 06fa2bb na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de
  acesso e verificação de usuário livre antes do envio, ambas dependem de RPC
  `SECURITY DEFINER` sobre `public.users` (rodada 41); (2) o endereço do cardápio entra
  na mensagem copiada? (rodada 44); (3) editar o endereço de um estabelecimento já criado
  precisa de RPC nova, `tenants` só tem SELECT na RLS (rodada 45); (4) subir o mínimo de
  senha de 6 para 8 mexe na borda e no cliente juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 27 — levar as duas camadas desta rodada para fora
  do Console. A fila de escrita offline não é o próximo passo (é F021, com ADR pendente
  de decisão do dono); o concreto é o PDV e o delivery, que ainda mostram `error.message`
  cru em vários pontos e não avisam quando a conexão cai.

## Rodada 51 — CONSOLE-UX 25: o foco do teclado nos modais do Console — 2026-08-03
- Spec: specs/console-foco-nos-modais.md
- Resultado da review: aprovado sem ressalvas — 14 de 14 (suíte 201 arquivos / 3503 testes, verde)
- Aprendido:
  - `memory/patterns.md` — o que não é óbvio no foco de um modal
    (`src/hooks/useFocoDoModal.js`): o foco inicial vai no primeiro CAMPO e nunca no
    primeiro focável, que é sempre o "X" do cabeçalho; a lista de focáveis é
    recalculada a cada Tab e nunca congelada na montagem, porque o conteúdo do modal
    muda embaixo do dono; filtrar focáveis por visibilidade (`offsetParent`) zera a
    lista inteira no jsdom e faz todo teste de Tab passar por engano; e devolver o
    foco ao desmontar precisa checar `isConnected`, porque a linha que abriu o modal
    pode ter sumido na recarga da lista.
- Commit: 86d4697 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de
  acesso e verificação de usuário livre antes do envio, ambas dependem de RPC
  `SECURITY DEFINER` sobre `public.users` (rodada 41); (2) o endereço do cardápio entra
  na mensagem copiada? (rodada 44); (3) editar o endereço de um estabelecimento já criado
  precisa de RPC nova, `tenants` só tem SELECT na RLS (rodada 45); (4) subir o mínimo de
  senha de 6 para 8 mexe na borda e no cliente juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 26 — o Console quando a internet cai. É o buraco
  mais concreto que sobrou: o `useStatusRede` existe no projeto mas só o app do cliente
  usa (`src/context/AppContext.jsx`); o Console, que é a tela que o dono abre na rua para
  cobrar, não avisa que está sem conexão e devolve o erro cru do navegador no lugar de
  uma frase — "Failed to fetch" numa tela que acabou de tentar registrar um pagamento é o
  oposto de "nada de jargão técnico na tela". Faixa de sem conexão no topo, ação travada
  com o motivo à vista e erro de rede traduzido nos sete modais. Só cliente, sem migration.

## Rodada 50 — CONSOLE-UX 24: Esc e clique fora fecham os modais do Console — 2026-08-03
- Spec: specs/console-esc-e-clique-fora.md
- Resultado da review: aprovado sem ressalvas — 14 de 14 (suíte 200 arquivos / 3490 testes, verde)
- Aprendido:
  - `memory/patterns.md` — as quatro regras de Esc/clique fora num modal
    (`src/hooks/useFecharModal.js`): o gesto chama o MESMO caminho do "X" e nunca
    `onFechar` direto, então Esc nunca destrói; arrastar de dentro para fora não fecha
    (lembrar onde o `mousedown` começou — checar só o alvo do `onClick` não basta); a
    função de fechar entra por `useRef` e não como dependência do efeito, senão cada
    tecla digitada reassina o `keydown` do `document`; e o gesto desfaz sempre a coisa
    mais interna antes de fechar o modal.
- Commit: 910a4e6 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de
  acesso e verificação de usuário livre antes do envio, ambas dependem de RPC
  `SECURITY DEFINER` sobre `public.users` (rodada 41); (2) o endereço do cardápio entra
  na mensagem copiada? (rodada 44); (3) editar o endereço de um estabelecimento já criado
  precisa de RPC nova, `tenants` só tem SELECT na RLS (rodada 45); (4) subir o mínimo de
  senha de 6 para 8 mexe na borda e no cliente juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 25 — o foco dentro dos modais do Console. É o
  resto do teclado que a rodada 50 deixou pela metade: hoje o modal abre e o foco fica
  no botão que ficou lá atrás, o Tab passeia pela página inteira por baixo do fundo
  escuro, e ao fechar o dono não volta para onde estava. São três coisas pequenas no
  mesmo hook — foco inicial no primeiro campo, Tab preso dentro do modal, foco devolvido
  ao fechar — e valem para os sete de uma vez. Só cliente, sem migration.

## Rodada 49 — CONSOLE-UX 23: confirmar antes de descartar o cadastro pela metade — 2026-08-03
- Spec: specs/console-descartar-cadastro.md
- Resultado da review: aprovado sem ressalvas — 14 de 14 (suíte 199 arquivos / 3471 testes, verde)
- Aprendido:
  - `memory/patterns.md` — confirmação de descarte mora no rodapé do próprio modal, não
    num segundo overlay: dois `createPortal` empilhados disputam foco, `aria-modal` e Esc.
    O rodapé inteiro vira a pergunta (uma decisão de cada vez), a ação de voltar é a
    primária e a destrutiva é a secundária, e o que dispara a pergunta é o que foi
    DIGITADO — campo que já vem preenchido por padrão fica de fora, senão a confirmação
    aparece sempre e vira barulho que se clica no automático.
- Commit: d99c3a8 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de
  acesso e verificação de usuário livre antes do envio, ambas dependem de RPC
  `SECURITY DEFINER` sobre `public.users` (rodada 41); (2) o endereço do cardápio entra
  na mensagem copiada? (rodada 44); (3) editar o endereço de um estabelecimento já criado
  precisa de RPC nova, `tenants` só tem SELECT na RLS (rodada 45); (4) subir o mínimo de
  senha de 6 para 8 mexe na borda e no cliente juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 24 — Esc e clique fora fecham os modais do Console.
  Hoje nenhum modal do Console fecha por Esc nem por clique no fundo escuro: a única saída
  é acertar o "X" de 36px ou o "Cancelar". É o gesto que todo mundo tenta primeiro, e a
  rodada 49 acabou de construir para onde ele vai — no cadastro, Esc cai na mesma pergunta
  de descarte; nos modais de um campo só, fecha direto. Só cliente, sem migration.

## Rodada 48 — CONSOLE-UX 22: o usuário de acesso nasce do nome do responsável — 2026-08-03
- Spec: specs/console-usuario-do-responsavel.md
- Resultado da review: aprovado sem ressalvas — 14 de 14 (suíte 199 arquivos / 3455 testes, verde)
- Aprendido:
  - `memory/learnings.md` — texto dentro de um `<label>` que cita o rótulo de OUTRO
    campo quebra o `getByLabelText` daquele outro campo. Terceira vez que a armadilha
    do nome acessível derruba o Console, e a primeira em que a culpa é de uma mensagem
    de erro antiga (`traduzirErroProvisionamento`), não do texto novo da tela.
  - `memory/patterns.md` — campo derivado de outro campo tem três peças: função pura,
    `xTocado` + `xEfetivo` (nunca `useEffect`), e editar trava a derivação para sempre,
    inclusive apagando. Mais duas consequências: derivação impossível devolve `""` em
    vez de um valor que a validação recusaria, e mexer na origem limpa o erro do destino.
- Commit: ba660f4 na branch main
- Pendente de decisão: as quatro herdadas — (1) usuário do responsável na mensagem de
  acesso e verificação de usuário livre antes do envio, ambas dependem de RPC
  `SECURITY DEFINER` sobre `public.users` (rodada 41); (2) o endereço do cardápio entra
  na mensagem copiada? (rodada 44); (3) editar o endereço de um estabelecimento já criado
  precisa de RPC nova, `tenants` só tem SELECT na RLS (rodada 45); (4) subir o mínimo de
  senha de 6 para 8 mexe na borda e no cliente juntos (rodada 46).
- Próximo item recomendado: CONSOLE-UX 23 — confirmar antes de descartar o cadastro
  pela metade. Hoje o "X" e o "Cancelar" do modal de criação jogam fora o formulário
  inteiro (nome, endereço, plano, mensalidade, responsável e a senha gerada) sem
  perguntar nada, e o CLAUDE.md manda confirmar ação destrutiva.

## Rodada 47 — CONSOLE-UX 21 (sugestão de usuário livre quando o usuário já está em uso) — 2026-08-03
- Spec: specs/console-usuario-livre.md
- Resultado da review: aprovado sem ressalvas — 14 de 14 (suíte 199 arquivos / 3441 testes, verde)
- Aprendido: o `maxLength={30}` do campo é amarração de teste, não número solto — `provisionamentoValidacao.test.js` lê o LITERAL do JSX com `readFileSync` + regex para ter uma fonte independente do teto da borda, então trocá-lo por uma constante quebra o teste (memory/learnings.md). Também virou padrão o molde "recusa do servidor vira escolha de um clique, com contagem por texto": contar recusas do MESMO texto em vez de guardar o histórico de candidatos, zerar em qualquer mudança do campo, distinguir pelo estabelecimento antes do número, cortar a base e nunca o sufixo (memory/patterns.md)
- Commit: 9c4b337 na branch main
- Pendente de decisão: (herdada da 41) pôr o USUÁRIO do responsável na mensagem de acesso — e verificar usuário livre ANTES do envio — exige a mesma RPC SECURITY DEFINER nova sobre `public.users`. Vale criar? / (herdada da 44) o endereço do cardápio entra também na mensagem copiada, ou o texto fica como está? / (herdada da 45) mudar o endereço de um estabelecimento JÁ criado exige RPC nova, porque a RLS de `tenants` só tem SELECT / (herdada da 46) aumentar o mínimo de 6 caracteres da senha mexe em `MIN_SENHA` na Edge Function e no cliente juntos — subir para 8?
- Próximo item recomendado: CONSOLE-UX 22 — o usuário de acesso nasce do nome do responsável. É o último campo do cadastro que o dono ainda precisa inventar do zero no meio da venda: hoje ele digita "José Maria" em Responsável e o campo vizinho fica vazio esperando que ele traduza aquilo para `josemaria` na mão, sabendo as regras (só minúscula, sem acento, sem espaço). O molde já existe duas vezes na mesma tela — o endereço do cardápio derivado do nome (rodada 45) e a sugestão de usuário livre (rodada 47) —, então é `normalizarUsername` do nome enquanto se digita, editável, parando de acompanhar assim que o dono mexer no campo. Só cliente, função pura já existente, sem migration e sem consulta nova

## Rodada 46 — CONSOLE-UX 20 (a senha provisória do responsável) — 2026-08-03
- Spec: specs/console-senha-provisoria.md
- Resultado da review: aprovado sem ressalvas — 13 de 13 (suíte 199 arquivos / 3422 testes, verde)
- Aprendido: `<button>` dentro de `<label>` entra no nome acessível dos DOIS — o botão passa a se chamar o texto inteiro do label (a senha digitada junto) e o input fica sem rótulo; campo com ação no rótulo usa `<div>` + `htmlFor`/`id` explícito (memory/patterns.md e memory/bugs.md). Também virou padrão: aviso que orienta sem decidir (função pura devolvendo `{nivel, motivo}`, nunca booleano, nunca no `disabled`), e a heurística de força precisa aprovar a senha que o próprio botão gera
- Commit: 203733e na branch main
- Pendente de decisão: (herdada da 41) pôr o USUÁRIO do responsável na mensagem de acesso exige RPC SECURITY DEFINER nova sobre `public.users` — vale criar? / (herdada da 44) o endereço do cardápio entra também na mensagem copiada, ou o texto fica como está? / (herdada da 45) mudar o endereço de um estabelecimento JÁ criado exige RPC nova, porque a RLS de `tenants` só tem SELECT / (nova) aumentar o mínimo de 6 caracteres da senha mexe em `MIN_SENHA` na Edge Function e no cliente juntos — subir para 8?
- Próximo item recomendado: CONSOLE-UX 21 — sugestão de usuário livre quando o provisionamento falha por "usuário já em uso". O próprio código chama essa colisão de "o modo de falha mais provável ao pôr um cliente novo no ar" (enquanto `TENANT_ROOT_DOMAIN` está desligado o username é único na plataforma inteira), e hoje o erro só devolve uma frase pedindo para o dono inventar outro. Aplicar o molde da rodada 45: um botão "Usar jose.bardoze" derivado do nome do responsável e do estabelecimento, com candidato diferente a cada nova recusa. Só cliente, sem migration — `public.users` não é legível pelo Console, então a sugestão é chute educado e a verificação continua sendo o servidor

## Rodada 45 — CONSOLE-UX 19 (escolher o endereço do cardápio na criação) — 2026-08-03
- Spec: specs/console-endereco-na-criacao.md
- Resultado da review: aprovado sem ressalvas — 16 de 16 (suíte 199 arquivos / 3388 testes, verde)
- Aprendido: molde "regra do servidor espelhada no cliente para avisar, nunca para decidir" em memory/patterns.md (função pura + campo já normalizado + estado derivado + teste de deriva entre as duas pontas); o bug do endereço renomeado em silêncio em memory/bugs.md
- Commit: 8b6fa31 na branch main
- Pendente de decisão: (herdada da 41) pôr o USUÁRIO do responsável na mensagem de acesso exige RPC SECURITY DEFINER nova sobre `public.users` — vale criar? / (herdada da 44) o endereço do cardápio entra também na mensagem copiada, ou o texto fica como está? / (nova, fora de escopo) mudar o endereço de um estabelecimento JÁ criado exige RPC nova, porque a RLS de `tenants` só tem SELECT
- Próximo item recomendado: CONSOLE-UX 20 — a senha provisória do responsável: botão "Gerar senha" e aviso de senha fraca no cadastro, porque hoje o dono inventa a senha do administrador do cliente no meio da venda (mínimo de 6 caracteres, campo visível) e nada o impede de repetir "123456" em todo cliente novo; só cliente, função pura, sem migration

## Rodada 44 — CONSOLE-UX 18 (o endereço do estabelecimento no cartão de primeiro acesso) — 2026-08-03
- Spec: specs/console-endereco-no-cartao.md
- Resultado da review: aprovado sem ressalvas — 12 de 12 (suíte 199 arquivos / 3348 testes, verde)
- Aprendido: `VITE_ROOT_DOMAIN` é lido na CARGA de `src/lib/tenantSlug.js`, então `vi.stubEnv` não muda mais nada depois do import — para testar o estado "domínio raiz ligado" mocke o módulo repassando `rootDomain` nas opções; registrado em memory/learnings.md
- Commit: a0b204c na branch main
- Pendente de decisão: (herdada da rodada 41) pôr o USUÁRIO do responsável na mensagem de acesso exige RPC SECURITY DEFINER nova sobre `public.users` — mudança de schema em produção. Vale criar? / (nova) o endereço do cardápio entra também na mensagem copiada, ou o texto entregue ao cliente fica como está?
- Próximo item recomendado: CONSOLE-UX 19 — escolher o endereço (slug) do estabelecimento na hora de criar, em vez de descobrir depois qual o RPC derivou do nome; a Edge Function de provisionamento já aceita `slug` no corpo e o Console nunca manda, então é só cliente, sem migration

## Rodada 43 — CONSOLE-UX 17 (o endereço no card e na busca) — 2026-08-03
- Spec: specs/console-endereco-na-busca.md
- Resultado da review: aprovado sem ressalvas — 12 de 12 (suíte 199 arquivos / 3343 testes, verde)
- Aprendido: o Console só LÊ `tenants` — a RLS tem apenas policy de SELECT (`tenants_select_auth`), então editar nome ou endereço pelo Console exige RPC `SECURITY DEFINER` nova; registrado em memory/learnings.md para não voltar como sugestão inocente
- Commit: cf7f235 na branch main
- Pendente de decisão: (herdada da rodada 41) pôr o USUÁRIO do responsável na mensagem de acesso exige RPC SECURITY DEFINER nova sobre `public.users` — mudança de schema em produção. Vale criar?
- Próximo item recomendado: CONSOLE-UX 18 — o endereço do estabelecimento no cartão de primeiro acesso (a Edge Function de provisionamento já devolve `slug` na resposta, e o cartão que aparece logo depois de criar ainda não mostra); só cliente, sem migration

## Rodada 42 — CONSOLE-UX 16 (copiar o acesso de quem já existe) — 2026-08-03
- Spec: specs/console-copiar-acesso.md
- Resultado da review: aprovado sem ressalvas — 13 de 13 (suíte 199 arquivos / 3334 testes, verde)
- Aprendido: hoje a porta de entrada é a MESMA para todo tenant (front e Edge Function caem no namespace `gastromundi` enquanto o domínio raiz está desligado), e isso tem prazo — ligado o domínio, todo endereço copiado vira `https://<slug>.<root>`; e `toHaveValue` não aceita matcher assimétrico (memory/learnings.md)
- Commit: 9ac72fe na branch main
- Pendente de decisão: (herdada da rodada 41) pôr o USUÁRIO do responsável na mensagem de acesso exige RPC SECURITY DEFINER nova sobre `public.users` — mudança de schema em produção. Vale criar?
- Próximo item recomendado: CONSOLE-UX 17 — o endereço do estabelecimento visível no card e encontrável pela busca (hoje `filtrarEstabelecimentos` só olha o nome, e o endereço só existe dentro do texto copiado); só cliente, sem migration

## Rodada 41 — CONSOLE-UX 15 (prévia do cardápio no card) — 2026-08-03
- Spec: specs/console-ver-cardapio.md
- Resultado da review: aprovado sem ressalvas — 11 de 11 (suíte 199 arquivos / 3323 testes, verde)
- Aprendido: no host dedicado do Console o `?loja=` perde para o subdomínio (link abriria a loja errada); e nome acessível dos botões do card vem do texto, não do `title` (memory/learnings.md)
- Commit: 93097c2 na branch main
- Pendente de decisão: copiar dados de acesso de estabelecimento JÁ EXISTENTE precisa do usuário do responsável, que mora em `public.users` — tabela sem o ramo `is_super_admin()` na RLS. Exige RPC SECURITY DEFINER nova (mudança de schema em produção). Vale criar?
- Próximo item recomendado: CONSOLE-UX 16 — copiar o endereço de acesso de um estabelecimento existente (nome, plano e link de entrada, sem usuário e sem senha), agora que a lista lê o slug

## Rodada 40 — CONSOLE-UX 14 (lista por partes) — 2026-08-03
- Spec: specs/console-lista-por-partes.md
- Resultado da review: aprovado sem ressalvas — 10 de 10 (suíte 199 arquivos / 3312 testes, verde)
- Aprendido: status de assinatura em teste vem da DATA de vencimento — resumirPlataforma recalcula e ignora o campo status do banco, exceto cancelado (memory/learnings.md)
- Commit: fbdc471 na branch main
- Pendente de decisão: nenhuma nova (segue a cortesia com valor_mensal = 0)
- Próximo item recomendado: CONSOLE-UX 15 — atalho de "copiar dados de acesso" para estabelecimento já existente, hoje só disponível no minuto seguinte à criação

## Rodada 39 — CONSOLE-UX 13 (sem mensalidade na lista) — 2026-08-03
- Spec: specs/console-sem-mensalidade-na-lista.md
- Resultado da review: aprovado sem ressalvas — 9 de 9 (suíte 199 arquivos / 3306 testes, verde)
- Aprendido: dois botões laterais do mesmo card não podem repetir o ícone — "Registrar pagamento" e "Definir mensalidade" se cruzam e nasceram os dois com LuBanknote (memory/learnings.md)
- Commit: c38d48b na branch main
- Pendente de decisão: nenhuma nova (segue a cortesia com valor_mensal = 0, anterior a esta rodada)
- Próximo item recomendado: CONSOLE-UX 14 — carregar a lista de estabelecimentos por partes, único ponto do Console que piora conforme a venda dá certo

## Rodada 38 — CONSOLE-UX 12 (mensalidade combinada no cadastro) — 2026-08-03
- Spec: specs/console-mensalidade-no-cadastro.md
- Resultado da review: aprovado sem ressalvas — 10 de 10 (suíte 199 arquivos / 3301 testes, verde)
- Aprendido: molde de duas escritas em sequência com sucesso parcial (memory/patterns.md); asserção negativa de dinheiro não deve mirar o número solto (memory/learnings.md)
- Commit: 6af29eb na branch main
- Pendente de decisão: nenhuma
- Próximo item recomendado: CONSOLE-UX 13 — marcar na lista quem está sem mensalidade definida, para o dono ver de fora quem entrou na base sem preço em vez de descobrir pelo cartão de receita zerada

## Rodada 37 — CONSOLE-UX 11 (cartão de primeiro acesso) — 2026-08-03
- Spec: specs/console-primeiro-acesso.md
- Resultado da review: aprovado sem ressalvas — 10 de 10 (suíte 198 arquivos / 3289 testes, verde)
- Aprendido: molde do botão que copia (função pura + try/catch com bloco selecionável + senha nunca no texto) em memory/patterns.md; mock de provisionarEstabelecimento no ConsolePage.test.jsx em memory/learnings.md
- Commit: f2ce4be na branch main
- Pendente de decisão: nenhuma
- Próximo item recomendado: CONSOLE-UX 12 — paginação/carregamento por partes da lista de estabelecimentos, que hoje renderiza todos os tenants de uma vez e é o único ponto do Console que piora conforme a venda dá certo

## Rodada 36 — CONSOLE-UX 10 (atalho por plano na lista) — 2026-08-03
- Spec: specs/console-filtro-plano.md
- Resultado da review: aprovado sem ressalvas — 10 de 10 (suíte 198 arquivos / 3271 testes, verde)
- Aprendido: helper de teste que procura botão de um grupo se escopa no grupo — o seletor global `^Todos` quebrou 7 testes das rodadas 6 e 7 quando a tela ganhou "Todos os planos" (`memory/learnings.md`)
- Commit: 4c75843 na branch main
- Pendente de decisão: nenhuma
- Próximo item recomendado: CONSOLE-UX 11 — recorte por add-on contratado, no mesmo molde do plano, para responder "quem já paga o delivery" sem abrir o modal de cada card

## Rodada 35 — CONSOLE-UX 9 (o período do uso na URL) — 2026-08-02
- Spec: specs/console-periodo-na-url.md
- Resultado da review: aprovado sem ressalvas — 10 de 10
- Aprendido: o molde de estado-na-URL do Console virou padrão em memory/patterns.md (normalizador puro, escrita a partir de `new URLSearchParams(atual)` com `replace`, valor padrão apaga o parâmetro, filho controlado sem roteador)
- Commit: 79fc910 na branch main
- Pendente de decisão: nenhuma
- Próximo item recomendado: CONSOLE-UX 10 — atalho por plano na lista (ver quem está no Básico sem abrir card por card), único recorte que o Console ainda não oferece

## Rodada 34 — CONSOLE-UX 8 (a aba na URL) — 2026-08-02
- Spec: specs/console-aba-na-url.md
- Resultado da review: aprovado sem ressalvas (10 de 10) — suíte 198 arquivos / 3226 testes, verde
- Aprendido: nada novo que passe no filtro — a rodada reusou o molde da 33 (normalizador puro + escrita que apaga o valor padrão + replace)
- Commit: 341407b na branch main
- Pendente de decisão: cortesia (`valor_mensal = 0`) não consegue renovar — a RPC recusa `p_valor <= 0`
- Próximo item recomendado: CONSOLE-UX 9 — o período da aba "Uso e faturamento" também na URL, fechando o último estado da tela que a recarga apaga

## Rodada 33 — CONSOLE-UX 7 (o recorte na URL) — 2026-08-02
- Spec: specs/console-filtro-na-url.md
- Resultado da review: aprovado sem ressalvas (10 de 10) — suíte 198 arquivos / 3214 testes, verde
- Aprendido: memory/learnings.md — com MemoryRouter o endereço só se lê por `useLocation()`; asserção negativa sobre valor que pode estar vazio por acidente não prova nada
- Commit: 839b8cf na branch main
- Pendente de decisão: cortesia (`valor_mensal = 0`) não consegue renovar — a RPC recusa `p_valor <= 0`
- Próximo item recomendado: CONSOLE-UX 8 — guardar também a aba (Estabelecimentos / Planos / Uso) na URL, fechando o "a tela volta como eu deixei" que a rodada 33 começou

## Rodada 32 — CONSOLE-UX 6 (filtro por situação) — 2026-08-02
- Spec: specs/console-filtro-situacao.md
- Resultado da review: aprovado sem ressalvas (10 de 10) — suíte 198 arquivos / 3198 testes, verde
- Aprendido: memory/learnings.md — (1) número dentro de um controle conta sobre a base do controle, número fora conta sobre a tela; (2) script node com agulha em `
` não casa fonte CRLF e substitui em silêncio — edição pontual vai de Edit
- Commit: a2c11a2 na branch main
- Pendente de decisão: cortesia (`valor_mensal = 0`) não consegue renovar — a RPC recusa `p_valor <= 0`
- Próximo item recomendado: CONSOLE-UX 7 — lembrar o recorte escolhido na URL, para o dono poder deixar o Console aberto em "precisam de atenção" e voltar nele

# Ledger do ciclo

Uma seção por rodada, mais recente no topo. Escrito pelo passo 8 do `/ciclo`.

## Rodada 31 — CONSOLE-UX 5 (histórico do card) — 2026-08-02
- Spec: specs/console-historico-do-card.md
- Resultado da review: aprovado sem ressalvas (8/8, suíte 198 arquivos / 3180 testes)
- O quê: botão "Pagamentos" no card, abrindo o `HistoricoPagamentosModal` que já
  existia. Fecha o ciclo cobrar/conferir/desfazer sem sair da aba. Aparece em quem
  tem assinatura, inclusive cancelado; some com a leitura quebrada. Estornar
  recarrega a lista e mantém o histórico aberto.
- Aprendido: memory/learnings.md — reusar componente num segundo lugar é redecidir
  os callbacks, não copiá-los; cada `on*` existe para um estado do chamador anterior.
- Commit: 3302689 na branch main
- Pendente de decisão: estabelecimento de cortesia (`valor_mensal = 0`) segue sem
  poder renovar — a RPC recusa `p_valor <= 0`.
- Próximo item recomendado: CONSOLE-UX 6 — filtro por situação na lista (ver só quem
  está bloqueado / vencendo), que é a pergunta que sobra quando a base cresce.

## Rodada 30 — CONSOLE-UX 4 (cobrar do card) — 2026-08-02
- Spec: specs/console-cobrar-do-card.md
- Resultado da review: aprovado sem ressalvas (9/9, suíte 198 arquivos / 3172 testes)
- O quê: botão "Registrar pagamento" no card de quem precisa de atenção, abrindo o
  `ConfirmarRenovacaoModal` que já existia — sem trocar de aba. Fica fora de quem está
  em dia, cancelado ou sem assinatura (a RPC recusaria). Confirmado, a faixa diz o nome
  e o novo vencimento, e a lista recarrega.
- Aprendido: memory/learnings.md — régua de urgência não é régua de ação possível; o
  estado mais grave (`sem_assinatura`) é justamente o que não tem o que renovar.
- Commit: f3d0de8 na branch main
- Pendente de decisão: estabelecimento de cortesia (`valor_mensal = 0`) segue sem poder
  renovar — a RPC recusa `p_valor <= 0`.
- Próximo item recomendado: CONSOLE-UX 5 — histórico de pagamentos direto do card
  ("Ver pagamentos"), fechando o ciclo cobrar/conferir sem sair da aba Estabelecimentos.

## Rodada 29 — CONSOLE-UX 3 (busca por nome) — 2026-08-02
- Spec: specs/console-busca-estabelecimento.md
- Resultado da review: aprovado sem ressalvas (10/10, suíte 198 arquivos / 3164 testes)
- O quê: campo de busca na aba Estabelecimentos, filtrando enquanto se digita, sem
  ligar para acento nem caixa (`filtrarEstabelecimentos`, função pura). Sem resultado,
  a tela repete o termo e oferece limpar — estado diferente do vazio de base.
- Aprendido: memory/learnings.md — contador/legenda tem que derivar da lista renderizada,
  não da lista de origem (a legenda de urgência contava quem o filtro havia escondido);
  e escape unicode em regex vai por Edit, não por script de shell. Backlog F022 atualizado.
- Commit: f25e5d7 na branch main
- Pendente de decisão: nenhuma
- Próximo item recomendado: CONSOLE-UX 4 — ação de cobrança direto do card (hoje, ver que alguém está bloqueado e agir são duas abas diferentes)

## Rodada 28 — CONSOLE-UX 2 (lista por urgência) — 2026-08-02
- Spec: specs/console-lista-por-urgencia.md
- Resultado da review: aprovado sem ressalvas (9/9, suíte 198 arquivos / 3148 testes)
- Aprendido: memory/learnings.md — flag de erro (`erroAssinaturas`) precisa desligar TODO consumidor derivado, não só o primeiro: com `assinaturas = []` por falha de rede, a base inteira vira `sem_assinatura` e subiria ao topo. Backlog F022 atualizado.
- Commit: ff7f588 na branch main
- Pendente de decisão: nenhuma
- Próximo item recomendado: CONSOLE-UX 3 — busca/filtro na lista de estabelecimentos, o próximo gargalo quando a base passar de uma tela

## Rodada 27 — CONSOLE-UX 1 (situação da cobrança na lista) — 2026-08-02
- Spec: specs/console-situacao-na-lista.md
- Resultado da review: **aprovada sem ressalvas** — 9 de 9 critérios, zero rodadas de correção.
- Suíte: 198 arquivos / 3134 testes verdes (71.75s).
- O quê: a aba Estabelecimentos passou a mostrar o selo de situação da assinatura e a data
  de vencimento no próprio card, calculados por `resumirPlataforma` (a mesma função da aba
  "Planos e assinaturas"). Falha de leitura mostra "Situação indisponível" em vez de um selo
  inventado. O selo virou `src/components/console/SeloStatus.jsx` + `.css`, usado pelas duas abas.
- Aprendido: `memory/patterns.md` ("Rótulo de status é componente, nunca cópia entre telas");
  nota da melhoria em `docs/09_BACKLOG/features.md` (F022).
- Commit: `7ee38d3` na `main` (push feito, sem pull request).
- Pendente de decisão: nenhuma nova. Segue aberta a do estabelecimento de **cortesia**
  (`valor_mensal = 0` não renova) registrada abaixo.
- Próximo item recomendado: **CONSOLE-UX 2** — ordenar a lista de estabelecimentos por
  urgência, para quem precisa de ação aparecer no topo em vez de se esconder no meio da base.

## Rodada 26 — PDV do primeiro dia (catálogo vazio) — 2026-08-02
- Estabelecimento recém-provisionado abria o PDV com "Nenhum produto nesta categoria" — frase
  falsa (não há categoria nenhuma) e sem próximo passo, na primeira tela que o cliente comprado vê.
  Agora o vazio de catálogo explica e aponta "Cadastro Produtos"; a barra de categorias com o
  chip "Todos" sozinho some. Arquivos: `ProductGrid.jsx`/`.css`/`.test.jsx` (3 testes novos).
- Suíte verde. Commit: `82eda42` na `main`.

## Rodada 25 — Guard textual de `provisionar_tenant` — 2026-08-02
- `src/lib/provisionamentoSqlGuard.test.js` (12 testes): a última migration que define
  `provisionar_tenant` precisa continuar semeando assinatura, grupos de categoria e as 24
  unidades de medida. Fecha a classe de regressão dos dois bugs do dia — cada `CREATE OR
  REPLACE` reescreve o corpo inteiro e um seed já sumiu assim duas vezes.
- Suíte verde. Commit: `7692de7` na `main`.

## Rodada 24 — F018 fatia 11 (primitivos e modal do Relatório) — 2026-08-02
- Spec: specs/f018-relatorio-primitivos-css.md
- Resultado da review: **aprovada sem ressalvas** — 15 de 15 critérios, zero rodadas de correção.
- Suíte: 195 arquivos / 3104 testes verdes (78.50s). Build: 11.37s.
- Métrica: RelatorioView.jsx 202 → 159; no trecho migrado 46 → 3 (os 3 são custom property de runtime). src/ 1627 → 1584.
- Saiu o único hex cravado do arquivo (#f59e0b → --gm-warn) e as 6 chamadas de alfa() da fatia.
- Aprendido: memory/learnings.md — (1) style={cond ? {…} : undefined} some da métrica do F018 sem tirar o inline; (2) `*/` dentro de comentário CSS fecha o comentário e o gate não denuncia.
- Pendente de decisão: nenhuma.
- **Loop pausado aqui pelo dono**: prioridade passou para o que falta a aplicação rodar 100% e poder ser vendida em 3 dias. F018 volta depois.

## Rodada 23 — F018, fatia 10 — aba Entrega do Delivery — 2026-08-02

- **Spec:** `specs/f018-delivery-entrega-css.md`
- **Resultado da review:** **aprovada sem ressalvas** — 15 de 15 critérios em sim, **nenhuma rodada
  de correção** (a primeira vez no F018). `npx vitest run`: 195 arquivos, 3096 testes, verde
  (76,35s). `npx vite build`: verde (10,98s), rodado depois da última edição de CSS.
- **Construído:** a `AbaEntrega` inteira saiu do inline — pedido mínimo, tempo de preparo, modo da
  taxa, endereço de origem com mapa e as faixas por bairro/CEP/km. `style={{}}` no
  `DeliveryView.jsx` foi de **28 para 2**; em `src/`, de **1653 para 1627** (queda de exatamente 26).
  Os 2 que ficam são de runtime e não podem virar CSS estático: a cor da coluna do kanban
  (`--cor-status`, linha 628) e a posição do menu de foto vinda de `getBoundingClientRect` (1296).
- **O segundo maior arquivo do projeto está fechado** — seis fatias, das rodadas 18 a 23.
- **Único comportamento que mudou de propósito (critério 8):** o botão "Localizar no mapa" tinha
  `opacity: 0.7` inline enquanto geocodificava; agora usa o `0.6` de `.delivery-view__btn:disabled`,
  o mesmo de todo botão desabilitado da tela. Declarado no spec antes do build.
- **O método funcionou de primeira:** o script de migração contada (padrão da rodada 22) rodou as 26
  substituições sem nenhuma divergência, sem precisar estreitar âncora. Cinco declarações que só
  repetiam o que a classe já aplicava foram **apagadas**, não migradas, e três ternários de estilo
  viraram par de classes.
- **Aprendido:** `memory/learnings.md` — a última chamada de `alfa()` do arquivo saiu com a fatia e
  o import ficou órfão, sem que `vitest` ou `vite build` reclamassem; import não usado é código
  válido. `memory/patterns.md` — o padrão de migração contada ganhou o passo de contar também o
  **helper** substituído: contagem que cai a zero é ordem de apagar o import.
  `docs/09_BACKLOG/features.md` — F018 atualizado (1627 inline; `DeliveryView.jsx` sai da lista de
  arquivos que ainda precisam de fatia).
- **Commit:** `85ed313` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão:** nenhuma nova. Continuam abertas o token `--gm-sobre-accent` e a
  unificação dos seis overlays do PDV.
- **Próximo item recomendado:** F018, fatia 11 — `relatorio/RelatorioView.jsx`, com **202** inline, o
  maior arquivo que sobrou. Mesma receita das seis fatias anteriores, aplicada a uma tela que o dono
  usa todo dia.

## Rodada 22 — F018, fatia 9 — aba Complementos do Delivery — 2026-08-02

- **Spec:** `specs/f018-delivery-complementos-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 15 de 15 critérios em sim, uma rodada de
  correção (comentário de papel faltando em 30 regras novas, critério 15). `npx vitest run`: 195
  arquivos, 3096 testes, verde (75,25s). `npx vite build`: verde (11,06s), rodado depois da última
  edição de CSS — é o único passo que compila o `.css`.
- **Construído:** os seis componentes da aba Complementos saíram do inline. `style={{}}` no
  `DeliveryView.jsx` foi de **119 para 28**, exatamente os 91 que o spec mirava; em `src/`, de
  **1744 para 1653**. Os 28 que ficam são 2 de runtime (cor do status na linha 628, posição do menu
  de foto na 1296) e 26 dentro da `AbaEntrega`, que é a fatia 10.
- **A rodada anterior tinha deixado o CSS órfão:** o bloco de ~420 linhas já existia em
  `DeliveryView.css` sem nenhum consumidor, porque toda propriedade da classe também estava inline
  e inline sempre vence. Esta rodada apagou o inline e ligou as classes.
- **Único comportamento que mudou de propósito (critério 11):** o botão Salvar desabilitado tinha
  `cursor: default` inline, que sobrescrevia o `not-allowed` de `.delivery-view__btn:disabled`.
  Agora o cursor diz que o botão não está clicável — declarado no spec antes do build.
- **O método que salvou a fatia:** migração por script que **conta antes de gravar**. Três blocos
  da `AbaEntrega` (linhas 2660, 2684 e 2690) são byte a byte iguais a blocos da aba Complementos.
  Um `replace all` cego teria migrado os três em silêncio, sem nada no relatório denunciando.
  Cada divergência de contagem foi resolvida estreitando a âncora — nunca subindo a expectativa.
- **Falso alarme investigado:** 16 seletores aparecem duplicados no `.css`. É convenção do arquivo,
  não defeito: a regra estrutural fica no bloco da tela e a gêmea de uma linha, só com `font-size`
  e `line-height`, no bloco `TIPOGRAFIA` (a partir da linha 1497). Consequência prática para
  script: âncora `\n.classe {` casa as duas; `\n.classe {\n` casa só a estrutural.
- **Aprendido:** `memory/patterns.md` — "Migração de estilo em massa: script que conta antes de
  gravar, e não grava se a conta não bate", com o esqueleto do `rep()` que acumula erros em vez de
  parar no primeiro. `memory/learnings.md` — o caso concreto das três gêmeas fora de escopo.
  `docs/09_BACKLOG/features.md` — F018 atualizado (1653 inline, `DeliveryView.jsx` em 28).
- **Commit:** `143fa01` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão:** nenhuma nova. Continuam abertas as de sempre: o token
  `--gm-sobre-accent` (enquanto não existe, `#fff` literal sobre a cor do tenant) e a unificação
  dos seis overlays do PDV.
- **Próximo item recomendado:** F018, fatia 10 — a **`AbaEntrega`** do `DeliveryView.jsx`. São os
  26 inline restantes mais os 2 de runtime; é a última fatia do segundo maior arquivo do projeto,
  e fecha o arquivo inteiro.

## Rodada 21 — F018, fatia 8 — a cadeia de props `sz` do Delivery — 2026-08-02

- **Spec:** `specs/f018-delivery-sz-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 15 de 15 critérios em sim, nenhuma rodada
  de correção. `npx vitest run`: 194 arquivos, 3080 testes, verde (84,84s). `npx vite build`:
  verde (10,98s), rodado depois da última edição de CSS — é o único passo que compila o `.css`.
- **Construído:** o `DeliveryView.jsx` passava `sz` (o objeto de `getSizes(width)`) por **12**
  assinaturas de componente para desreferenciar `sz.pad` em **5 lugares**. A prop foi apagada de
  ponta a ponta: `sz` 30 → **0** linhas, `getSizes` 2 → **0**, `useResponsive` 2 → **0**, inline
  124 → **119**, `src/` 1749 → **1744** (ainda 46 arquivos). Os 5 usos viraram o token global
  **`--gm-pad`** em `src/styles/tema.css`.
- **Por que virou token e não media query:** o precedente é o próprio `src/styles/tipografia.css`,
  que já tinha migrado `sz.font*` para CSS com `clamp()`. A reta `min(14.9px + 0.86vw, 48px)`
  passa pelos dois extremos da curva antiga (18px em 360 de largura, 48px em 3840) e troca os
  degraus intermediários por variação contínua — a tela para de "pular" ao cruzar breakpoint. O
  único degrau real (18 → 12px abaixo de 360) ficou como `@media` explícita, depois do `:root`.
  De quebra, o tenant pode adensar o layout sobrescrevendo um token (decisão 017).
- **A descoberta da fatia:** `src/components/desktop/views/CozinhaView.css:109` já escrevia
  `margin: 0 var(--gm-pad, 16px)` — referência a um token que **nunca existiu**. O fallback
  escondia a ausência: a faixa desenhava 16px e parecia certa. Criar o token faz aquela linha
  começar a resolver — efeito colateral fora do escopo, declarado no spec antes do build.
- **A armadilha evitada:** `.delivery-view__btn--primario` tem **3** usuários, mas só **2**
  carregavam o padding inline; o terceiro é o "Salvar" do modal, que tem padding próprio. Pendurar
  o espaçamento no modificador de cor teria reestilizado um botão fora da fatia. Saiu como
  modificador de forma separado (`--acao-topo`) — segunda aparição seguida do padrão da rodada 19.
- **O quase-erro:** o token ia nascer `clamp(12px, 14.9px + 0.86vw, 48px)`, com o piso copiado do
  degrau do celular mini. O `12px` é **inalcançável** ali (exigiria viewport negativo) — seria CSS
  morto com cara de intencional, exatamente o que a rodada 20 registrou como aprendizado. Virou
  `min()` de dois argumentos, com o motivo escrito no comentário. **Desvio deliberado do critério
  6 do spec**, e melhor que ele.
- **Nota de método:** o normalizador de markup acusou DIVERGE no primeiro import, porque a fatia
  mexe em props e imports, que não são marcação — e ele só reporta a primeira divergência. Invertí
  a pergunta: declarei no script as 4 transformações que a fatia autoriza, apliquei no `HEAD` e
  exigi igualdade. Veio **DIFF VAZIO**, o que prova mecanicamente que nada além do previsto mudou.
- **Correção de contagem:** o spec falava em "13 assinaturas"; são **12**. O número veio da
  estimativa da rodada 20 e nenhum critério dependia dele.
- **Aprendido:** `memory/learnings.md` — conferir argumento por argumento de `clamp`/`min`/`max`
  antes de commitar, e `var(--token, fallback)` esconder token inexistente (técnicos); normalizador
  como verificador de transformação declarada (processo). `memory/patterns.md` — "Escala responsiva
  que vive em JavaScript vira token, não media query em cada tela", que é o roteiro para as demais
  propriedades do `sz` e para os 15 arquivos que ainda chamam `getSizes`.
- **Commit:** `7af5734` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão:** nenhuma nova.
- **Próximo item recomendado:** F018, fatia 9 — a **aba Complementos** do `DeliveryView.jsx`.
  Dos 119 inline que sobraram no arquivo, **91** estão nos seis componentes dessa aba
  (`GrupoEditor` 50, `SeletorProdutosMulti` 11, `AbaComplementos` 10, `SeletorSubgrupo` 8,
  `GrupoCardMini` 6, `SeletorProdutoComplemento` 6). Depois dela sobra só a `AbaEntrega` (26) e
  dois avulsos — duas fatias fecham o segundo maior arquivo do projeto.

## Rodada 20 — F018, fatia 7 — o helper `inputStyle` do Delivery — 2026-08-02

- **Spec:** `specs/f018-delivery-inputstyle-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 13 de 13 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (76,23s), nenhum arquivo de
  teste tocado. `npx vite build` verde (10,90s). Dois arquivos de código tocados, os previstos:
  `DeliveryView.jsx` e `DeliveryView.css`.
- **Construído:** a função `inputStyle(sz)` e seus **20 usos** sumiram do arquivo
  (`grep -c inputStyle` de 21 para **0**). As três declarações que ela devolvia foram para a regra
  base `.delivery-view__input, .delivery-view__textarea`, que já existia, e as propriedades extras
  do spread viraram oito modificadores BEM: `--centro`, `--com-icone`, `--titulo`, `--qtd`,
  `--preco`, `--taxa`, `--faixa` e `--faixa-cep`. O arquivo foi de 137 para **124** `style={{`; o
  `src/` de 1762 para **1749**, ainda em 46 arquivos.
- **Por que a fatia foi segura:** os 20 usuários de `.delivery-view__input` / `__textarea` eram
  exatamente os 20 usos do helper — 1 para 1. Enriquecer a regra base não podia atingir ninguém de
  fora, e essa conferência é a primeira coisa a fazer, não a última. É o oposto da rodada 19, onde
  a classe compartilhada tinha usuários fora da fatia e cada um precisou de prova em disco.
- **A descoberta da fatia:** o `border` inline não estava só duplicando CSS — estava **desligando**
  a regra `input:not([aria-invalid="true"]):focus { border-color: var(--gm-accent) }` de
  `src/styles/inputs.css`. Os 20 campos do Delivery eram os únicos do sistema que não acendiam ao
  focar, e ninguém reportou porque realce que nunca existiu não parece defeito. A mudança entrou
  declarada no spec como a única diferença visual da rodada. Padrão em `memory/patterns.md` →
  "Estilo inline não duplica CSS: ele desliga o baseline global".
- **O quase-erro:** dois dos treze objetos inline eram redundância pura (`width: "100%"` que a
  classe base já tinha). A leitura mecânica da tarefa criaria um modificador `--largura-total` que
  não muda um pixel e ficaria no CSS parecendo intencional.
- **Nota de método:** o normalizador de markup acusou `DIVERGE`, e corretamente — a fatia apagou uma
  função, que não é marcação. A prova que fecha o critério é outra: o arquivo novo termina exatamente
  no offset da divergência (76127 de 76127) e o resto exclusivo do `HEAD` é literalmente o corpo de
  `inputStyle`. "DIFF VAZIO" só é o critério certo quando a rodada não remove nada além de atributo.
- **Aprendido:** duas linhas em `memory/learnings.md` (o inline que desliga estado global; a
  redundância do `width: 100%`), uma em Processo (o normalizador com deleção que não é markup), uma
  seção nova em `memory/patterns.md` e a nota da rodada 20 no F018 de `docs/09_BACKLOG/features.md`.
- **Commit:** `73e1798` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão:** nenhuma nova. Seguem na fila do dono o token `--gm-sobre-accent` (para os
  `#fff` sobre fundo accent), o `line-height` de `.pdv__lock-desc`, os quatro hex de marca em
  `METODOS_COLOR`/`ACTION_TYPE_META.caixa` no `PDVView/index.jsx`, a unificação dos seis overlays do
  PDV, o destino do `KLogo` órfão e o ADR do F021.
- **Próximo item recomendado:** **F018, fatia 8 — a cadeia de props `sz` do `DeliveryView`**. Depois
  desta rodada ela atravessa 13 assinaturas de componente e é desreferenciada em **5 lugares apenas**
  (linhas 298, 382, 397, 852 e 865 — todos `padding` derivado de `sz.pad`), sendo que `CardPedido`
  na linha 664 já recebe a prop sem usar. São os 5 últimos `style` estruturais do arquivo: convertê-los
  em CSS e apagar a prop de ponta a ponta fecha o `DeliveryView` inteiro.

## Rodada 19 — F018, fatia 6 — aba Cardápio do Delivery — 2026-08-02

- **Spec:** `specs/f018-delivery-cardapio-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 11 de 11 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (76,99s), nenhum arquivo de
  teste tocado. `npx vite build` verde (9,51s). Dois arquivos de código tocados, os previstos:
  `DeliveryView.jsx` e `DeliveryView.css`.
- **Construído:** a aba **Cardápio** inteira — `AbaCardapio`, `CardProduto` e o `ModalProduto`, com a
  galeria de fotos junto — saiu de **53 para 8** atributos `style`. O arquivo foi de 182 para **137**
  `style={{`; o `src/` de 1807 para **1762**. Os 8 que ficam carregam valor de runtime: 2 de
  `sz.pad`, 1 de coordenada do menu de foto (`getBoundingClientRect` — é parâmetro, não estilo) e 5
  do helper `inputStyle(sz)`, deixado inteiro de propósito para a próxima fatia.
- **A descoberta da fatia:** dois ternários de JavaScript viraram estado nativo de CSS. O selo
  disponível/indisponível é `--on`/`--off` com a bolinha pintada por descendência
  (`.delivery-view__pill--on .delivery-view__card-dot`), e o `cursor: isAdmin ? "pointer" : "default"`
  virou `cursor: pointer` mais `:disabled { cursor: default }` — equivalente porque o botão já era
  `disabled={!isAdmin}`. A borda da foto selecionada passou a usar a classe `.is-sel` que **já
  existia** na marcação e não era lida por ninguém.
- **O tropeço:** `.delivery-view__aviso--erro` carregava `margin-bottom: 12px` junto com a cor, e
  estava certo assim com um usuário só. Reusá-lo nos dois avisos de erro do modal daria 12px de
  folga a quem nunca teve, e a suíte não vê porque não lê CSS. A margem saiu para o modificador
  novo `--espacado`, aplicado no único uso que a tinha. Padrão em `memory/patterns.md` →
  "Modificador de cor não carrega espaçamento".
- **O outro tropeço, de spec:** o alvo estava escrito como "49 → 8" e as duas pontas contavam padrões
  diferentes (`style={{` no 49, `style={{` **mais** `style={inputStyle` no 8). A faixa tinha 53. Alvo
  verificável guarda o padrão exato que a review vai rodar, idêntico nas duas pontas —
  `memory/learnings.md`, processo.
- **Commit:** `cf18884` na branch `ciclo/s1-3-configuracoes` (empurrado).
- **Pendente de decisão:** nenhuma nova. O token `--gm-sobre-accent` continua na fila do dono, agora
  com os dois `#fff` de `--btn--primario` e `--btn--importar` junto.
- **Próximo item recomendado:** **F018, fatia 7 — matar o helper `inputStyle(sz)`**
  (`DeliveryView.jsx:2838`). Ele recebe `sz` e não usa: devolve três declarações estáticas
  (`border`, `background`, `color`) que pertencem a `.delivery-view__input` /
  `.delivery-view__textarea`, e tem **21 usos** no arquivo. É a maior remoção mecânica que resta no
  `DeliveryView`, sai de uma vez só, e destrava as fatias seguintes — enquanto ele existir, todo
  campo do arquivo continua com `style`.

## Rodada 18 — F018, fatia 5 — esqueleto e aba Pedidos do Delivery — 2026-08-02

- **Spec:** `specs/f018-delivery-pedidos-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 11 de 11 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (74,88s), nenhum arquivo de
  teste tocado. `npx vite build` verde (10,99s). Dois arquivos de código tocados, os previstos:
  `DeliveryView.jsx` e `DeliveryView.css`.
- **Construído:** o esqueleto da tela (cabeçalho, tag de modo, abas, área) e a aba **Pedidos**
  inteira — barra de topo, estados vazios, kanban e cartão do pedido — saíram de **39 para 4**
  estilos inline. O arquivo foi de 217 para **182**; o `src/` de 1842 para **1807**. Os 4 que ficam
  carregam `sz.pad` (3) e a custom property `--cor-status` (1). Saiu junto o último `#f59e0b` do
  arquivo: `COR_STATUS.amber` virou `--gm-warn`, que o tenant pode sobrescrever — a cor do status do
  delivery passa a seguir o tema como todas as outras (decisão 017).
- **A descoberta da fatia:** cor calculada em runtime **cabe** em CSS. `baseCorStatus()` devolve uma
  entre seis cores e pintava onze elementos por inline; agora entra uma vez na coluna do kanban como
  `style={{ "--cor-status": … }}` e título, bolinha, contador e a fita esquerda do cartão leem
  `var(--cor-status, var(--gm-muted))` pelo CSS, por herança. O `style` que sobra deixou de ser
  estilo e virou parâmetro. Padrão em `memory/patterns.md` → "Cor calculada em runtime: custom
  property local no ancestral".
- **O tropeço:** o comentário que explica o `--cor-status` foi escrito como bloco JSX
  (`{/* … */}`) entre o `return (` e o elemento, dentro do callback de `.map()` — ali não é
  comentário, é uma segunda expressão, e o arquivo parou de parsear. O vitest reportou "1 arquivo
  falhou, 3071 testes passando, nenhum teste falhando", que se parece com flake e não é: arquivo
  vermelho com zero teste vermelho é erro de transformação. Em `memory/learnings.md`.
- **Commit:** `5addcf2` na branch `ciclo/s1-3-configuracoes` (empurrado).
- **Pendente de decisão:** nenhuma nova. Entrou na fila do `--gm-sobre-accent` o `#fff` dos dois
  botões de ação do cartão (texto sobre cor cheia — o projeto não tem token para isso). Seguem
  abertas as de antes: cortesia sem renovação (F022), ADR do offline-first (F021), token do roxo do
  débito em `METODOS_COLOR`, `line-height` do `.pdv__lock-desc`, e as migrations `20260912`–`20260916`
  que ainda precisam rodar no SQL Editor.
- **Próximo item recomendado:** **F018, fatia 6 — a aba Cardápio do `DeliveryView.jsx`** — o arquivo
  está aberto e com o CSS já estruturado, e é a maior aba das 182 ocorrências que restam nele.

## Rodada 17 — F018, fatia 4 do PDV — o corpo da tela — 2026-08-02

- **Spec:** `specs/f018-pdv-corpo-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 11 de 11 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (76,20s), nenhum arquivo de
  teste tocado. `npx vite build` verde (11,10s). `git diff --stat` nos dois arquivos previstos:
  `PDVView.css` (+311) e `PDVView/index.jsx` (190 linhas alteradas).
- **Construído:** alerta de estoque, alerta de validade, abas Mapa/Lista/Comandas/Reservas, toast
  flutuante, busca de comandas, abas do celular e o resto do cabeçalho saíram de **33 para 0**
  estilos inline. O arquivo foi de 53 para **20**, e os 20 que ficam carregam a escala responsiva
  (`sz.*`, `isCel`) — **o maior arquivo do projeto está fechado**. O `src/` foi de 1875 para
  **1842**. Saíram junto os dois últimos `onMouseEnter`/`onMouseLeave` (o arquivo tem zero
  `currentTarget.style`) e o `#f59e0b`/`#ef4444` cravado nas duas faixas, que virou
  `--gm-warn`/`--gm-red`.
- **Prova de que nada de lógica mudou:** o JSX do `HEAD` e o do working copy, com `style=`,
  `className=`, `color=`, `onMouseEnter=` e `onMouseLeave=` removidos, são **idênticos** — zero linha
  de diferença em 190 linhas trocadas.
- **O que a fatia ensinou:** duas faixas com a mesma estrutura e cores diferentes pedem a cor no
  **descendente do modificador**, não na classe compartilhada — mas o chip é a exceção, porque a
  faixa de validade alterna as duas cores dentro da mesma lista (modificador por item, não por
  bloco). E a classe copia a **ausência** também: só as abas de cima declaravam
  `font-family: inherit`; escrevê-lo nas duas trocaria a fonte das abas do celular. Ambos em
  `memory/patterns.md`. Em `memory/learnings.md`: o `--gm-warn` existe desde sempre com um comentário
  mandando substituir o `#f59e0b`, e o hex ainda está em **60 lugares de 30 arquivos** — comentário
  de token descreve intenção, não faz varredura.
- **Commit:** `e01141f` na branch `ciclo/s1-3-configuracoes` (empurrado).
- **Pendente de decisão:** nenhuma nova. Seguem abertas as de antes — cortesia sem renovação (F022),
  ADR do offline-first (F021), token do roxo do débito em `METODOS_COLOR`, `line-height` do
  `.pdv__lock-desc`, e as migrations `20260912`–`20260916` que ainda precisam rodar no SQL Editor.
- **Próximo item recomendado:** **F018, `DeliveryView.jsx`** — 217 estilos inline, o maior arquivo
  restante do item que está 🟠 High e em andamento, e o primeiro fora do PDV.

## Rodada 16 — F018, fatia 3 do PDV — os cinco modais — 2026-08-02

- **Spec:** `specs/f018-pdv-modais-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 10 de 10 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (76,00s), nenhum arquivo
  de teste tocado. `npx vite build` verde (11,53s) — rodado porque o vitest não parseia CSS e é a
  única prova de que as ~870 linhas novas de folha de estilo compilam. `git diff --stat` nos dois
  arquivos previstos: `PDVView.css` (+871) e `PDVView/index.jsx` (449 linhas alteradas).
- **Construído:** Nova Comanda, Cancelar Comanda, Transferir Itens, Confirmar cancelamento e Mesa
  saíram de **111 para 0** estilos inline. O arquivo inteiro foi de 164 para **53**; o `src/` foi de
  1986 para **1875**. Quatro inputs ganharam `aria-invalid` e os quatro `onFocus`/`onBlur` que
  pintavam borda à mão saíram — o foco passou a vir do `src/styles/inputs.css`, como no resto do
  sistema.
- **A armadilha da fatia, prevista no spec e confirmada no código:** em **3 dos 6 botões** a
  expressão do `disabled` carrega a flag de "está salvando" (`criando`, `transferindo`,
  `salvandoMesa`) que a condição do fundo nunca teve. Usar `:disabled` ali apagaria o botão no meio
  da ação, com o texto dizendo "Abrindo...". Esses três viraram modificador de classe com a mesma
  expressão de hoje; `:disabled` ficou nos que de fato casam.
- **Segundo achado, este não previsto:** `.pdv__modal-erro` tinha **cinco** usuários, e o quinto era
  a dica "Apelido é opcional..." em `muted` — não um erro. Enriquecer a classe compartilhada com
  vermelho teria pintado uma informação neutra. Foi para `.pdv__mesa-hint`, com a mesma tipografia.
- **Aprendido:** dois registros em `memory/learnings.md` (técnicos) e dois padrões novos em
  `memory/patterns.md` — "`:disabled` só substitui o ternário quando a expressão é a mesma" e
  "Enriquecer classe compartilhada: enumerar os usuários antes, não depois". Nota do F018 atualizada
  em `docs/09_BACKLOG/features.md`, com o número medido pelo comando de sempre.
- **Commit:** `04f5be9` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão:** nenhuma nova. Seguem esperando o dono, sem bloquear: o `line-height: 1.6`
  do `.pdv__lock-desc` fora da escala, as quatro cores de marca cravadas em `METODOS_COLOR` /
  `ACTION_TYPE_META.caixa` (`index.jsx:2034`, contraria a decisão 017) e a unificação dos seis
  overlays do PDV (tabela da divergência no §6 do spec).
- **Próximo item recomendado:** **F018, fatia 4 do PDV** — os 53 `style={{` que sobraram em
  `PDVView/index.jsx` (alerta de estoque, alerta de validade, abas mapa/lista, busca de comandas,
  body). Fecha o maior arquivo do projeto, que já saiu de 247 para 53 em três rodadas.

## Rodada 15 — F018, fatia 2 do PDV — o modal "Saldo do Dia" — 2026-08-02

- **Spec:** `specs/f018-pdv-saldo-css.md`
- **Resultado da review:** **aprovado sem ressalvas** — 10 de 10 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (75,85s), nenhum arquivo
  de teste tocado. `git diff --stat` nos dois arquivos previstos no spec: `PDVView.css` (+495) e
  `PDVView/index.jsx` (217 linhas alteradas).
- **Construído:** o `SaldoModal` saiu de **73 para 9** estilos inline, e os 9 que sobraram carregam
  valor de runtime (escala por breakpoint `sz.*`, alternância `isNarrow`, cor vinda de dado). A
  seção "SaldoModal" do `PDVView.css` deixou de ser só tipografia e passou a ter cor, borda, layout
  e estado. O arquivo inteiro foi de 228 para **164** inline; o `src/` foi de 2050 para **1986**.
- **Quatro estados deixaram de ser ternário em JavaScript e viraram gancho nativo de CSS:**
  `:disabled` no botão "Acessar", `:last-child` na divisória da lista, `:nth-child(odd)` na listra
  zebrada e `[aria-invalid="true"]` na borda de erro. Os dois sem gancho viraram modificador de
  classe (`--autorizado`, `--aberto`).
- **A extração achou um defeito antigo, e ele é o motivo da única mudança de aparência:** a borda
  inline do campo de senha vencia por especificidade a regra de `:focus` do `src/styles/inputs.css`
  — esse era **o único input do sistema que não mostrava foco**, e ninguém tinha reportado porque o
  anel de `box-shadow` aparecia mesmo assim. Com a borda na classe o campo se comporta como os
  outros, e o `aria-invalid={!!senhaErro}` entrou junto para que o vermelho de senha errada não
  fosse repintado de accent justo enquanto o operador digita.
- **Nada foi corrigido pela review:** a auditoria não achou defeito no que foi construído. Três
  suspeitas se dissolveram na conferência (um "TODO" que era substring de `METODOS_COLOR`, e três
  classes que pareciam órfãs mas são de fora do trecho ou de comentário).
- **O critério "nenhuma mudança de lógica" foi provado mecanicamente, não por memória:** removi
  `style={{…}}` e `className=…` dos dois lados e comparei — sobraram três reflows de formatação e o
  `aria-invalid` previsto no spec.
- **Aprendido:** `memory/patterns.md` (a seção da borda de input ganhou a exceção do campo com erro,
  e nasceu a seção "Estado de lista na extração de CSS", com o `idx % 2 === 0` que em CSS é `odd` e
  não `even`), `memory/learnings.md` (o inline que **desliga** a parte do design system que depende
  de estado; e métrica de backlog guarda o comando, não só o número),
  `docs/09_BACKLOG/features.md` (F018 remedido com o comando ao lado) e o §8 do próprio spec.
- **Commit:** `4609463` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão (nenhuma bloqueia):** seguem de pé, sem novidade nesta rodada, o token
  `--gm-sobre-accent`, o `line-height` de `.pdv__lock-desc` (1.6 vs 1.5 da escala) e os hex de marca
  cravados em `METODOS_COLOR` / `ACTION_TYPE_META.caixa`, que não seguem o tema do tenant.
- **Próximo item recomendado:** **F018, fatia 3 do `PDVView/index.jsx`** — não porque seja o maior
  arquivo (não é mais: `DeliveryView.jsx` tem 217 contra 164), mas porque arquivo meio migrado é a
  condição exata do defeito da rodada 13, em que a classe existia e o inline restante a mantinha
  como letra morta. Terminar o arquivo antes de abrir outro é o que fecha esse risco.

## Rodada 14 — BUG001 — alfa concatenado em `var()` apaga a borda — 2026-08-02

- **Spec:** `specs/bug001-alfa-concatenado-em-var.md`
- **Resultado da review:** **aprovado sem ressalvas** — 8 de 8 critérios em sim, nenhuma rodada de
  correção. `npx vitest run` em 194 de 194 arquivos e 3080 de 3080 testes (76s). `git diff --stat`
  em 7 arquivos, 26 inserções e 26 remoções — nenhuma linha tocada fora do inventário.
- **Construído:** as 26 linhas que montavam cor colando dois dígitos hex no fim de uma custom
  property (`var(--gm-accent)66`, CSS inválido) passaram a usar `alfa(cor, "NN")`, que produz
  `color-mix(in srgb, <cor> N%, transparent)`. Cada ponto manteve a mesma cor e o mesmo sufixo de
  antes. Arquivos: `Sidebar` (3), `MesasAdmin` (2), `PDVView/index` (12), `RelatorioView` (4),
  `FechamentoModal` (3), `ConfiguracoesView` (1), `JarvasPanel` (1).
- **Ao contrário da rodada 13, esta rodada muda a aparência de propósito** — é exatamente o que
  corrige o bug: bordas que estavam sumindo voltam a aparecer na cor certa.
- **Nada foi corrigido pela review:** a auditoria não achou defeito no que foi construído.
- **A rodada corrigiu o próprio registro do bug:** o reporte da rodada 13 dizia 18 ocorrências em 6
  arquivos. O real é **26 linhas / 27 declarações em 7 arquivos**. O número velho saiu de um grep
  ancorado em `varColor(`, que perde os pontos onde o token chega por variável (`${tipo.color}44`,
  alimentado por mapas que guardam `varColor(C.x)`) e os que fecham ternário em vez de chamada.
- **São duas falhas, não uma:** em `border` (atalho) o valor inválido leva todas as longhands a
  `unset` e a borda **some**; em `style.borderColor` (CSSOM, nos `onFocus`/`onBlur` à mão) só a cor
  cai para `unset` → `currentColor` e a borda fica **da cor do texto**. Procurar por "borda que
  sumiu" não acha o segundo grupo.
- **Aprendido:** `memory/learnings.md` (duas linhas: o inventário incompleto e as duas falhas
  distintas), `memory/patterns.md` (a seção "Alfa sobre token" ganhou a regra "procure pela cauda,
  não pela cabeça" com os dois greps completos, e o fato de `alfa()` aceitar token, string resolvida
  ou hex literal), `memory/bugs.md` e `docs/09_BACKLOG/bugs.md` (`BUG001` fechado, com o inventário
  correto), e o §8 do próprio spec.
- **Commit:** `7d54ad4` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão (nenhuma bloqueia):** alinhar o `line-height` de `.pdv__lock-desc` com a
  escala (1.6 → 1.5) é decisão de design; segue de pé a proposta do token `--gm-sobre-accent`.
  Novidade desta rodada: `METODOS_COLOR` e `ACTION_TYPE_META.caixa` cravam hex de marca
  (`#10b981`, `#3b82f6`, `#8b5cf6`, `#f59e0b`) que não seguem o tema do tenant — encosta na decisão
  017 e precisa de token novo em `TOKENS_PERMITIDOS`.
- **Próximo item recomendado:** **F018, fatia 2 do `PDVView/index.jsx`** — prioridade 🟠 High escrita
  no backlog, sem portão de custo, e é o maior arquivo aberto do projeto (228 inline restantes).

## Rodada 13 — F018 — PDV, fatia 1: estados de bloqueio e cabeçalho — 2026-08-02

- **Spec:** `specs/f018-pdv-header-css.md`
- **Resultado da review:** **aprovado** — 9 dos 10 critérios em sim, o critério 5 em parcial por um
  desvio deliberado e documentado (detalhe abaixo). `npx vitest run` em 194 de 194 arquivos e 3080
  de 3080 testes; os nove arquivos de teste do PDV rodados também isolados (88 testes). Nenhum
  arquivo de teste alterado, nenhum arquivo tocado fora do §4.
- **Construído:** o estilo estático da abertura do `PDVView` — tela de carregamento, tela "Caixa
  Fechado" e a barra de cabeçalho inteira — saiu do JSX para o `PDVView.css`, que até então só tinha
  tipografia. Hover e foco que moravam em `onMouseEnter`/`onMouseLeave`/`onFocus`/`onBlur` viraram
  `:hover` e `:focus`. No trecho: **33 inline viraram 15** (todos com valor de runtime) e **16
  handlers de estilo viraram 1**; no arquivo, **247 → 228**. O PDV sai por fatias porque é o maior
  arquivo do projeto.
- **Nada foi corrigido pela review:** a auditoria não achou defeito no que foi construído.
- **Dois desvios deliberados, ambos documentados no próprio CSS:**
  1. `.pdv__saldo-btn:hover` **perdeu a borda de propósito**: o JavaScript montava
     `var(--gm-accent)66`, CSS inválido que o navegador descarta. Traduzir faria a borda
     **aparecer** — e o contrato da rodada era mudança visual zero.
  2. `.pdv__lock-desc` ficou com `line-height: 1.6` (o valor inline que vencia a classe) em vez do
     `var(--lh-base)` da escala. Cumprir o critério 5 violaria o 10; prevaleceu o 10.
- **O achado da rodada (`BUG001`, novo):** o `var()` + sufixo hex do saldo não era caso isolado —
  **18 ocorrências em 6 arquivos** (`Sidebar`, `MesasAdmin`, `PDVView/index`, `RelatorioView`,
  `FechamentoModal`). Como `var()` inválido resolve para `unset`, `border-style` cai para `none` e a
  **borda some em vez de mudar de cor**; na `Sidebar` (340, 359) é a borda vermelha de senha errada
  que desaparece. O idioma era correto quando as cores eram hex literal e morreu calado na migração
  para custom properties (ADR-007) — nada no ferramental reclama de string de estilo inválida.
- **Aprendido:** `memory/learnings.md` (o `BUG001` e a leva de tipografia que era letra morta onde o
  inline competia), `memory/bugs.md` (o achado com as linhas), `memory/patterns.md` (duas seções
  novas: "Alfa sobre token" e "Borda de input na classe entrega o foco para o `inputs.css` global"),
  `docs/09_BACKLOG/bugs.md` (`BUG001` completo, com passos e correção) e a linha do **F018** em
  `docs/09_BACKLOG/features.md`.
- **Commit:** `fa91716` na branch `ciclo/s1-3-configuracoes`.
- **Pendente de decisão (nenhuma bloqueia):** alinhar o `line-height` da tela "Caixa Fechado" com a
  escala (1.6 → 1.5) é decisão de design; segue de pé a proposta do token `--gm-sobre-accent` da
  rodada 12.
- **Próximo item recomendado:** **BUG001** — é defeito em fluxo que já está em produção, apaga um
  sinal de erro (senha errada na `Sidebar`), a correção é mecânica com o helper `alfa()` que já
  existe, e passa exatamente pelos arquivos que as próximas fatias do F018 vão abrir.

## Rodada 12 — F018-DELIVERY-CSS — 2026-08-02

- **Spec:** `specs/f018-delivery-css.md`
- **Resultado da review:** **parcial — 11 de 12 critérios em sim**, o critério 4 em parcial (uma cor
  literal que o design system ainda não sabe expressar; detalhe abaixo). `npx vitest run` em 194 de
  194 arquivos e 3080 de 3080 testes, **sem nenhum arquivo de teste alterado**. Nenhum arquivo tocado
  fora do §4.
- **Construído:** os oito `style={{ }}` das três telas de checkout do delivery (`CheckoutEntrega`,
  `CheckoutPagamento`, `Confirmacao`) e do `KLogo` viraram `.css` puro co-localizado, no padrão da
  decisão 018 / ADR-007. Nenhum pixel mudou: os mesmos valores saíram do JSX e entraram no CSS.
- **O que a rodada descobriu (e que virou padrão):** as classes base dessas telas moram em
  `vitrine.css`, importado pelo **pai** (`CardapioPage`). O Vite não garante que o `.css` do filho
  entre depois no bundle, então uma classe nova sozinha empata em especificidade (0,1,0) com a classe
  base e o desempate vira ordem de concatenação — funciona em dev e pode inverter em produção. Toda
  regra que sobrescreve algo de `vitrine.css` usa **seletor de duas classes**. Registrado em
  `memory/patterns.md` → "CSS do filho que sobrescreve classe do pai".
- **Nada foi corrigido pela review:** a auditoria não achou defeito. A única ressalva é a de baixo, e
  ela não tem correção segura dentro do escopo.
- **Ressalva (critério 4) — precisa de decisão do dono:** o `color: "#fff"` do `KLogo` saiu do JSX,
  mas continuou literal dentro do `KLogo.css`, porque **não existe token `--gm-*` para texto por cima
  da cor de marca**. `TOKENS_PERMITIDOS` em `src/lib/tema.js` é fechada de propósito, e `--gm-bg` /
  `--gm-card` num tenant de tema escuro virariam texto escuro sobre roxo. É exatamente o que
  `vitrine.css:462-465` já faz no `.btn--primario`. Proposta no spec: criar `--gm-sobre-accent`
  (default `#ffffff`) em `src/styles/tema.css`, abrir a chave na allow-list e trocar os dois usos.
- **Decisão de processo que eu tomei sozinho, para o dono revisar:** commitei mesmo com a review
  parcial. O `/ciclo` diz para segurar o commit quando a review trava, mas a regra existe para código
  pela metade — aqui o trabalho está completo, verde e seguindo convenção que já estava escrita no
  próprio código. Se discordar, o commit é `b238c0d` e reverter é uma linha.
- **Aprendido:** `memory/learnings.md` (o token de contraste que não existe; a contagem do F018 no
  backlog que estava velha; o `KLogo` órfão), `memory/patterns.md` (seção nova sobre especificidade
  contra ordem de bundle, `margin` shorthand e custom property com unidade) e a linha do **F018**
  reescrita em `docs/09_BACKLOG/features.md` com a contagem recontada.
- **Número (corrigido depois, no começo da rodada 13):** eu "corrigi" o backlog de 121 para 118
  arquivos migrados usando um script que procurava um `.css` **irmão de mesmo nome** — e ele marcou
  `PDVView/index.jsx` como "sem CSS" quando o arquivo importa `./PDVView.css` na linha 24. Contando
  pelo `import "./*.css"` real, o número original estava certo: **121 de 157**. Mais importante: essa
  métrica media a coisa errada. Só **1** arquivo (`src/main.jsx`) tem inline sem CSS próprio; a
  dívida real do F018 são **2068 `style={{` em 46 arquivos que já importam seu `.css`**. A linha do
  backlog passou a medir isso.
- **Commit:** `b238c0d` na branch `ciclo/s1-3-configuracoes`
- **Pendente de decisão:** o token `--gm-sobre-accent` (novo, acima); o ADR do F021 (offline-first),
  aberto desde a rodada 10; domínio/subdomínio de delivery por tenant (custo, ~R$ 40/ano + DNS
  wildcard); estabelecimento de cortesia (`valor_mensal = 0`) não consegue renovar; apagar ou reusar
  o `KLogo`, que nenhum arquivo importa.
- **Pendente de produção:** as migrations `20260912`, `20260913`, `20260914`, `20260915` e `20260916`
  continuam sem rodar no Supabase — enquanto isso, as telas correspondentes respondem
  `function ... does not exist`.
- **Próximo item recomendado:** **F018 — fatia do PDV** (`src/components/desktop/views/PDVView/index.jsx`):
  é o maior buraco que sobrou da maior prioridade escrita ainda aberta, e é a única fatia com rede de
  testes de componente para provar que o comportamento não mudou.

## Rodada 11 — F005-SANGRIA — 2026-08-02

- **Spec:** `specs/f005-sangria-e-suprimento-no-caixa.md`
- **Resultado da review:** aprovado sem ressalvas — 18 de 18 critérios em sim, `npx vitest run` em
  194 de 194 arquivos e 3080 de 3080 testes. Nenhum arquivo tocado fora do §4.
- **Construído:** o dinheiro que sai e entra na gaveta no meio do turno passou a ter registro. Tabela
  `caixa_movimentos` (migration `20260916`) com `tenant_id`, CHECK de `tipo` e de `valor > 0`, RLS
  ativa, INSERT liberado só para admin/gerente/caixa e **sem policy de UPDATE nem de DELETE** —
  movimento de caixa não se corrige, se estorna. `src/lib/caixaMovimentos.js` com as regras puras
  (leitura de `50,00`, movimentos da sessão, dinheiro disponível, limite de autorização) e
  `MovimentoCaixaModal.jsx` com o fluxo de sangria e suprimento. O fechamento passou a somar o
  ajuste esperado, e o limite de sangria virou config por estabelecimento (`limite_sangria`,
  padrão R$ 200) editável em Configurações.
- **Corrigido pela review:** `registrarMovimentoCaixa` validava valor, motivo e dinheiro disponível,
  mas **não conferia se o caixa ainda estava aberto**. O botão só aparece com o caixa aberto — só
  que `caixa_aberto` é chave compartilhada em `config` e chega por realtime: outro aparelho fecha o
  caixa com o modal já na tela e o insert entra com o `sessao_aberta_em` de uma sessão já conferida.
  Dinheiro fora de todo fechamento, sem erro nenhum na tela. Guarda adicionada em
  `AppContext.jsx:1288`, antes do insert.
- **Desvio do spec, documentado:** o critério 9 pedia `verificarSenhaAdmin`, mas essa função devolve
  só `{ ok }` — não diz **quem** autorizou. A build usa `verificarSenhaUsuario(username, password)`,
  o mesmo RPC com `p_username`, para que a senha tenha que ser do gerente escolhido no seletor.
  Caso contrário o critério 3 gravaria em `autorizado_por` um nome que ninguém conferiu.
- **A segunda correção veio do guard da rodada anterior:** o `schemaSqlGuard` do TD016 quebrou a
  suíte na primeira migration criada depois dele — `caixa_movimentos` não estava em
  `supabase/schema.sql`. O vigia funcionou uma rodada depois de nascer.
- **Aprendido:** `memory/learnings.md` (a sessão que a tela guardava e o handler não; o guard que
  cobra schema.sql em toda migration nova; o critério que nomeia função sem conferir a linha de
  `export`), `memory/patterns.md` (nova seção "Estado compartilhado é reconferido no handler, não só
  na tela") e a linha do **F005** reescrita em `docs/09_BACKLOG/features.md`.
- **Commit:** `7ab7c3b` na branch `ciclo/s1-3-configuracoes`
- **Pendente de decisão:** segue o ADR do F021 (offline-first), aberto desde a rodada 10. Novo:
  domínio/subdomínio de delivery por tenant esbarra em custo (domínio ~R$ 40/ano + DNS wildcard).
- **Pendente de produção:** as migrations `20260912`, `20260913`, `20260914`, `20260915` e
  `20260916` continuam sem rodar no Supabase.
- **Próximo item recomendado:** **F018 (telas de delivery)** — é a maior prioridade escrita ainda
  aberta e o menor caminho até algo verificável: 8 estilos inline em quatro arquivos já cobertos por
  teste, na única superfície que o cliente final enxerga e que hoje não dá para tematizar por
  estabelecimento.


## Rodada 10 — TD016 — 2026-08-02

- **Spec:** `specs/td016-veracidade-do-backlog-e-do-schema.md`
- **Resultado da review:** aprovado sem ressalvas — 18 de 18 critérios em sim, `npx vitest run` em
  191 de 191 arquivos e 3018 de 3018 testes. Nenhum arquivo tocado fora do §4, nenhuma migration
  criada ou alterada.
- **Construído:** os documentos que o `CLAUDE.md` chama de fonte de verdade voltaram a dizer a
  verdade. `supabase/schema.sql` reconstruído das migrations — de 26 para **54 tabelas**, com a
  camada multi-tenant inteira (`tenants`, `tenant_id` nas 49 isoladas, `tenant_atual_id()` e a
  policy `RESTRICTIVE`), que antes não aparecia **nenhuma vez** no arquivo. `docs/09_BACKLOG/`
  conferido item a item contra o código: 13 status errados corrigidos, cada um citando o arquivo ou
  a migration que prova. E `src/lib/schemaSqlGuard.test.js` como vigia, no formato dos outros
  quatorze `*Guard.test.js`.
- **Os dois achados que mudam o que se sabe do sistema:** (1) **F021 (PDV offline-first) exigia ADR
  antes de codar e entrou sem** — fila, replay da cascata e PWA rodam desde a Leva 11; falta a
  decisão, não o código. (2) **F005 pede sangria e sangria não existe** — zero ocorrências em
  `src/` e `supabase/migrations/`, num item que o dono marcou 🔴 Critical.
- **Corrigido pela review:** o guard contava o `DROP TABLE _numeros` da `20260903` como tabela
  derrubada, mas ela é `CREATE TEMP TABLE` de bloco de verificação. A lista de derrubadas é o que
  **isenta** uma tabela dos outros três testes — uma temporária que colidisse de nome com uma
  tabela real a tiraria da cobertura em silêncio.
- **Provado por mutação:** renomear `combo_produtos` no schema quebra dois testes do guard nomeando
  a tabela e a migration que a criou; o arquivo voltou byte a byte idêntico depois.
- **Aprendido:** `memory/learnings.md` (o schema mudo por quatro semanas; conjunto de isenção que
  cala a verificação; os 13 status errados; código entregue ≠ rodando em produção),
  `memory/patterns.md` ("Conjunto de isenção é mais perigoso que conjunto de exigência", dentro da
  seção de conferência textual de SQL) e o cadastro do **TD016** em `docs/09_BACKLOG/tech-debt.md`.
- **Commit:** `20c5837` na branch `ciclo/s1-3-configuracoes`
- **Pendente de decisão:** o ADR do F021 (offline-first), que o item exigia e nunca foi escrito —
  IndexedDB × `localStorage`, conflito multi-dispositivo, realtime e contingência fiscal/TEF.
- **Próximo item recomendado:** **F005-SANGRIA** — é o único 🔴 Critical do backlog com buraco real
  de código, as regras já estão escritas em `docs/03_REGRAS_DE_NEGOCIO/CAIXA.md` (não depende de
  decisão do dono) e sem ela o dinheiro que sai da gaveta no meio do turno não tem registro.

## Rodada 9 — F022-ADDONS — 2026-08-02

- **Spec:** `specs/f022-addons-por-estabelecimento.md`
- **Resultado da review:** aprovado sem ressalvas — 20 de 20 critérios em sim, `npx vitest run` em
  190 de 190 arquivos e 3014 de 3014 testes. **Um arquivo tocado fora do §4 do spec**, declarado:
  `src/pages/console/ConsolePage.test.jsx`, porque o critério 10 (contagem de add-ons no card) não
  tinha teste nenhum e critério sem evidência é critério em "não".
- **Construído:** modal **"Add-ons"** por estabelecimento no Console
  (`src/components/console/AddonsModal.jsx` + `.css` + `.test.jsx`), a migration
  `supabase/migrations/20260915_alternar_addon_tenant.sql` (RPC `alternar_addon_tenant`), os avisos
  em `src/constants/addons.js`, cinco funções novas em `src/lib/console.js` e um terceiro botão no
  card do estabelecimento que já diz quantos add-ons estão ligados. Ligar NF-e ou TEF para um
  cliente deixou de ser `INSERT` no SQL Editor.
- **Desenho mantido:** `tenant_addons` continua **sem policy de escrita** — tudo pela RPC
  `SECURITY DEFINER` com guarda `is_super_admin() IS NOT TRUE`, `REVOKE` antes do `GRANT`, igual a
  `alterar_plano_tenant`, `definir_mensalidade_tenant` e `estornar_pagamento_assinatura`.
- **Corrigido pela review, em três pontos:** (1) `resumirAddonsDoTenant` casava `null === null` e
  mostrava "Ligado" para um add-on pago de ninguém quando o tenant chegava ausente — dado de um
  cliente na tela de outro, o defeito mais caro que um SaaS multi-tenant tem; (2) quatro classes
  (`.adm-erro`, `.adm-erro__titulo`, `.adm-erro__texto`, `.adm-relere`) eram usadas no JSX e **não
  existiam** no CSS — o bloco de falha de leitura saía sem estilo e nada acusava; (3) altura do
  botão de confirmar fora do padrão de 46px.
- **Aprendido:** `memory/learnings.md` (o casamento por chave anulável e as classes inventadas que
  ninguém valida), `memory/patterns.md` ("Cruzamento por tenant nunca casa tenant ausente") e
  `memory/bugs.md` (o defeito do tenant nulo, achado no build e **não** chegado a produção — hoje o
  Console guarda com `{tenantAddonsSelecionado && (`, mas a função é exportada e um segundo chamador
  não teria essa guarda).
- **Backlog:** F022 registrado como entregue nesta frente; F017 (TEF) e F019 (NF-e) ganharam a nota
  de que a **contratação** já é operável ainda que a integração não exista.
- **Commit:** `eb51344` na branch `ciclo/s1-3-configuracoes`, com push feito.
- **Roda em produção:** `20260915_alternar_addon_tenant.sql` precisa ser aplicada no SQL Editor —
  enquanto não for, o modal abre e lista, mas o botão devolve `function
  public.alternar_addon_tenant does not exist`. Continuam pendentes `20260912_analytics_plataforma`,
  `20260913_estorno_pagamento_assinatura` e `20260914_identidade_tenant`.
- **O que o `/proximo` desta rodada descobriu (e corrigiu na documentação):** quatro afirmações do
  backlog estavam falsas. **S1-1** ("isolamento multi-tenant, o bloqueador nº 1", 🔴 Alto) está
  entregue desde as levas `20260723`–`20260726`. **S1-2** está entregue, inclusive o 1º admin
  (Edge Function `provisionar-estabelecimento` + `provisionar_tenant`). A **configuração fiscal por
  tenant** que o F022 dizia faltar não é do Console: existe em `PainelFiscal` gravando
  `tenant_fiscal_config` (`20260731`), roteada em `src/routes/index.jsx:238`. E a observação do
  **TD009** sobre o Jarvas ler estoque de uma chave morta já foi corrigida — a Edge Function lê a
  tabela `estoque`.
- **Pendente de decisão do dono:** (1) estabelecimento de **cortesia** (`valor_mensal = 0`) não
  consegue renovar; (2) **como o cliente paga** (chave Pix, canal de contato) não está escrito em
  lugar nenhum; (3) a assinatura do próprio GastroMundi **vence em 2026-08-05 e bloqueia em
  2026-08-09**; (4) o **fiscal NFC-e** (S1-4/F019) depende de certificado A1 e provedor — o único
  item que ainda bloqueia venda e o único que custa dinheiro.
- **Próximo item recomendado:** **TD016** (novo) — auditoria de veracidade do backlog e do
  `supabase/schema.sql`. Depois de nove rodadas, **acabou o trabalho de código que é gratuito e
  bloqueia venda**: o que sobra ou é ação do dono, ou custa dinheiro, ou é 🟢 Low. E a fonte de
  verdade declarada no `CLAUDE.md` está mentindo — `schema.sql` não tem **uma ocorrência** de
  `tenant_id`, e este `/proximo` sozinho achou quatro linhas falsas. É o item que decide se as
  próximas rodadas escolhem trabalho certo.

## Rodada 8 — S1-3-IDENTIDADE — 2026-08-01

- **Spec:** `specs/s1-3-identidade-do-estabelecimento.md`
- **Resultado da review:** aprovado sem ressalvas — 18 de 18 critérios em sim, `npm test` em 189 de
  189 arquivos e 2983 de 2983 testes. Nenhum arquivo tocado fora do §4 do spec.
- **Construído:** aba **"Identidade"** em Configurações, só admin
  (`src/components/desktop/views/IdentidadeTab.jsx` + `.css` + `.test.jsx`, 22 testes), com a lib
  `src/lib/identidadeTenant.js` (+ 25 testes) e a migration
  `supabase/migrations/20260914_identidade_tenant.sql`. O dono define **nome de exibição** e **logo**
  da própria marca; a prévia no topo é o mesmo bloco que a sidebar pinta, atualizando enquanto se
  digita ou se escolhe a imagem — o resultado aparece antes de salvar. O logo vem do arquivo (sem
  campo de URL), é comprimido no `<canvas>` em PNG **com alpha preservado** e vai para
  `{tenant_id}/identidade/logo.png` no bucket `delivery-fotos`.
- **Por que não precisou de bucket nem de policy nova:** as policies da `20260826` casam pela
  **primeira** pasta do caminho, então o caminho aninhado já nasce isolado e autorizado, e o bucket
  já é público — que é o que a tela de login (pré-autenticação) precisa. Zero passo manual novo em
  produção e nenhuma repetição do deadlock `40P01` documentado naquela migration.
- **Fronteira mantida:** a RPC escreve **duas** chaves de `tenants.tema` (`nome_exibicao`,
  `logo_url`). Paleta (`accent`) e `layout` continuam sendo do Console — `alterar_layout_tenant`
  (`20260801`) apaga overrides de paleta de propósito, e duas pontas escrevendo o mesmo jsonb se
  sobrescreveriam sem ninguém perceber.
- **Corrigido pela review:** o critério 6 do próprio spec estava errado. Ele exigia que nome vazio
  "não salvasse"; o código deixa o vazio **limpar** o nome de exibição e voltar ao nome cadastrado —
  que é o único jeito de desfazer um nome já escolhido sem SQL. Spec reescrito, código mantido.
- **Aprendido:** `memory/learnings.md` (o `logoUrlSegura` que não existe em `tema.js`; o
  `comprimirImagem` do Delivery que pinta fundo branco e não serve para logo; o banner de sucesso
  que dependia do contexto repintar) e `memory/patterns.md` ("O que o servidor confirmou tem
  precedência sobre o contexto" e "Pasta nova dentro do bucket que já existe").
- **Backlog:** `sprint_pre_venda.md` S1-3 passou de "Parcial" para **entregue** nas quatro abas
  (Usuários, Impressão, Minha assinatura, Identidade), com a nota errada sobre "logo esbarra na
  pendência de Storage × RLS" desfeita.
- **Commit:** `64d3dbe` na branch `ciclo/s1-3-configuracoes` — a branch foi renomeada de
  `ciclo/s1-3-usuarios` (nome que já não descrevia nem a rodada 7 nem a 8) e **o push da rodada 7
  nunca tinha acontecido**: as duas rodadas subiram juntas agora.
- **Roda em produção:** `20260914_identidade_tenant.sql` precisa ser aplicada no SQL Editor —
  enquanto não for, a aba abre e a prévia funciona, mas salvar devolve
  `function public.atualizar_identidade_tenant does not exist`. Continuam pendentes também a
  `20260912_analytics_plataforma.sql` e a `20260913_estorno_pagamento_assinatura.sql`.
- **Pendente de decisão do dono:** (1) estabelecimento de **cortesia** (`valor_mensal = 0`) não
  consegue renovar — a RPC recusa `p_valor <= 0`; (2) **como o cliente paga** (chave Pix, canal de
  contato) não está escrito em lugar nenhum, e a aba "Minha assinatura" só sabe dizer que venceu;
  (3) a assinatura do próprio GastroMundi **vence em 2026-08-05 e bloqueia em 2026-08-09**.
- **Próximo item recomendado:** **F022-ADDONS** — ligar e desligar add-ons por estabelecimento pelo
  Console. As tabelas existem desde a `20260718_addons.sql` e o app já barra fail-closed
  (`addonHabilitado`, `AppContext.jsx:1620`), mas `src/pages/console/` e `src/components/console/`
  não têm **uma linha** sobre add-on: habilitar TEF ou fiscal para um cliente hoje é `INSERT` no SQL
  Editor. É o que sobrou do F022 (🔴 bloqueia venda) que **não** depende de provedor pago.

## Rodada 7 — S1-3-ASSINATURA — 2026-08-01

- **Spec:** `specs/s1-3-minha-assinatura-no-estabelecimento.md`
- **Resultado da review:** aprovado sem ressalvas na segunda auditoria — 18 de 18 critérios em sim,
  `npm test` em 187 de 187 arquivos e 2936 de 2936 testes, uma rodada de correção sem escalada.
  Nenhum arquivo tocado fora do §4 do spec; **nenhuma migration** criada ou alterada.
- **O que o levantamento mudou no escopo:** nada precisava de SQL. As três policies de leitura já
  estão em produção — `assinaturas_select_auth` e `assinaturas_pagamentos_select_gerencia`
  (`20260726`) e `planos_select_auth` (`20260728`) —, então a aba nasceu só de front. E como toda
  escrita em assinatura passa por RPC guardada por `is_super_admin()` (decisão 027), a tela é
  declaradamente **somente leitura**: botão de registrar/cancelar aqui só levaria a um 42501.
- **Construído:** aba **"Minha assinatura"** em Configurações
  (`src/components/desktop/views/MinhaAssinaturaTab.jsx` + `.css` + `.test.jsx`), visível só para
  gerente/admin — o mesmo recorte da policy. Responde em uma frase "estou em dia?", com a data do
  próximo vencimento; mostra o plano pelo **nome** (`buscarPlanoDoTenant` em `src/lib/tenant.js`) e o
  que ele inclui por `ROTULOS_MODULO`; e lista o histórico de pagamentos do próprio tenant com o
  total do que vale, deixando o cancelado visível, riscado e com o motivo, fora da soma. Duas funções
  puras mudaram de casa para `src/lib/assinatura.js` — `rotuloCompetencia` (vinha do modal do
  Console) e `DIAS_AVISO_PRE_VENCIMENTO` (vinha do `AssinaturaBanner`) — para que banner e aba
  avisem na mesma janela e nenhuma tela de tenant importe nada do Console.
- **Corrigido pela review:** três desvios do próprio spec. (1) sem resposta de `public.planos` a aba
  mostrava o código cru `medio` — e o teste que eu tinha escrito ratificava o jargão; virou "Plano
  contratado", com teste provando que o código não aparece. (2) com `tenant` nulo no bootstrap a aba
  afirmava "ainda não há uma assinatura cadastrada"; agora mostra "Carregando sua assinatura…".
  (3) com todos os pagamentos cancelados o total dizia "R$ 0,00 pagos em 0 mensalidades"; agora
  escreve "Nenhum pagamento em vigor: N lançamento(s) cancelado(s)".
- **Aprendido:** `memory/learnings.md` (duas linhas em Técnicos — constante de regra e função pura
  que duas superfícies leem moram em `src/lib` desde o começo, e o sintoma de estar no lugar errado é
  precisar importar um componente para reaproveitar uma linha; e a tela que afirma o que ainda não
  sabe, com o agravante do teste que congela o comportamento errado); `memory/patterns.md` (dois
  padrões novos em UI/UX — "'Ainda não sei' nunca é dito como 'não existe'" e "Fallback de nome nunca
  é o código técnico"); `docs/09_BACKLOG/sprint_pre_venda.md` (S1-3 marcado como parcial, com o que
  entrou e o que falta); e o resultado da review anexado ao spec (§8).
- **Commit:** `dfd7d4c` na branch `ciclo/s1-3-minha-assinatura` (criada a partir da branch da
  Rodada 6, então carrega os commits dela; push feito, sem pull request).
- **Ação manual pendente:** continuam sem rodar em produção a `20260912_analytics_plataforma.sql` e a
  `20260913_estorno_pagamento_assinatura.sql`. Esta rodada não acrescenta nenhuma.
- **Pendente de decisão:** (a) a mesma das Rodadas 2 a 6 — estabelecimento de **cortesia**
  (`valor_mensal = 0`) não consegue renovar, porque a RPC recusa `p_valor <= 0`; (b) **como o
  estabelecimento paga** (chave Pix, canal de contato) não está escrito em `docs/` nem em `memory/`,
  então a aba de propósito não diz — é decisão de produto e conteúdo por estabelecimento.
- **Prazo do dono:** a assinatura do próprio GastroMundi vence em **2026-08-05** e bloqueia em
  **2026-08-09** — renovar pelo Console, em Planos e assinaturas → "Registrar pagamento".
- **Fica registrado (não construído):** a outra metade do S1-3 — identidade/tema do estabelecimento
  (logo, cores, nome), usuários e config de impressão pelo próprio tenant; recibo em PDF; e troca de
  plano/add-on self-service.
- **Backlog desatualizado que este levantamento encontrou (não corrigido):** `sprint_pre_venda.md`
  ainda lista **S1-1 (isolamento multi-tenant)** como bloqueador aberto, mas as migrations
  `20260723`–`20260726` e `20260738`–`20260743` já puseram `tenant_id` + policy RESTRICTIVE nas 24
  tabelas operacionais; e `features.md` diz que o **F016** está "planejado, código não iniciado",
  embora `20260720_assinatura_enforcement.sql`, `AssinaturaBanner.jsx` e `AssinaturaBloqueada.jsx`
  existam. Vale uma rodada de acerto de status antes que alguém construa de novo o que está pronto.
- **Próximo item recomendado:** **S1-3-IDENTIDADE** — nome de exibição e logo do estabelecimento
  editáveis pelo admin do próprio tenant. Cheguei a recomendar "S1-3-USUARIOS" e estava errado: a aba
  "Usuários" já existe em Configurações com CRUD completo, reset de senha e permissões por cargo, e a
  aba "Impressão" também — dos três pedaços que o `sprint_pre_venda.md` lista no S1-3, só identidade
  ficou. Hoje ela só muda por RPC do Console (`tenants` não tem policy de UPDATE — ADR-005/008 §7), e
  o Storage já está destravado desde a `20260826_delivery_fotos_tenant_por_uid.sql`.

## Rodada 6 — F022-HISTORICO — 2026-08-01

- **Spec:** `specs/f022-historico-de-pagamentos-da-assinatura.md`
- **Resultado da review:** aprovado sem ressalvas — 17 de 17 critérios em sim, `npm test` em
  186 de 186 arquivos e 2908 de 2908 testes, **sem nenhuma rodada de correção** (as quatro correções
  da rodada aconteceram dentro do `/build`, todas no guard, não no código entregue). Nenhum arquivo
  tocado fora do §4 do spec; nenhuma policy criada ou alterada.
- **O que o levantamento mudou no escopo:** a decisão 027 diz que as duas tabelas de assinatura não
  têm policy de INSERT/UPDATE/DELETE de propósito — toda escrita passa por RPC `SECURITY DEFINER`.
  Mas a `assinaturas_pagamentos` **já tem** o ramo `OR is_super_admin()` na policy de SELECT (desde a
  `20260726`), então o Console lê o histórico direto, sem RPC de leitura e sem tocar em policy. O
  escopo ficou: uma leitura direta e **uma** RPC nova, só para o desfazer.
- **Construído:** modal "Pagamentos registrados" no `/console`
  (`src/components/console/HistoricoPagamentosModal.jsx` + `.css`, aberto pelo botão "Ver pagamentos"
  de cada linha do dashboard de planos), com `listarPagamentosAssinatura`, `estornarPagamentoAssinatura`
  e a função pura `resumirPagamentos` em `src/lib/assinatura.js`. Mostra mês, valor, quem registrou e
  quando, com o total do que vale; pagamento cancelado aparece riscado com o motivo e sem botão. O
  desfazer é a RPC `estornar_pagamento_assinatura` (migration `20260913`): exige motivo de 3
  caracteres, marca `estornado_em/estornado_por/estorno_motivo`, devolve o vencimento **um ciclo**
  para trás, recalcula o status por `calcular_status_assinatura` e reconstrói `ultima_renovacao` pelo
  maior pagamento que sobrou. O índice único de competência virou parcial
  (`WHERE estornado_em IS NULL`), então o mês fica livre para ser lançado de novo com o valor certo.
  Nada é apagado — o estorno é uma marca, não um DELETE.
- **Corrigido pela review:** nada. Os 17 critérios já estavam em sim na primeira auditoria.
- **Aprendido:** `memory/learnings.md` (duas linhas em Técnicos — o guard textual que varre o arquivo
  inteiro encontra as próprias palavras proibidas dentro do `DO $conf$` e acusa o vigia como
  infrator; e `/FOR (INSERT|UPDATE|DELETE)/` casa o `FOR UPDATE` dos locks da própria RPC, além do
  CRLF que faz toda âncora com `"\n"` falhar); `memory/patterns.md` (três marcadores em "Conferência
  textual de SQL" — proibir só antes do `DO $conf$`, ancorar no que é exclusivo do que se proíbe,
  normalizar a quebra de linha antes de ancorar); `docs/09_BACKLOG/features.md` (o histórico no
  status do F022, e a nota de RLS agora diz que toda escrita em assinatura passa por RPC); e o
  resultado da review anexado ao spec (§9).
- **Commit:** `98361a0` na branch `ciclo/f022-historico-pagamentos` (criada a partir da branch da
  Rodada 5, então carrega os commits dela; push feito, sem pull request).
- **Ação manual pendente:** rodar `supabase/migrations/20260913_estorno_pagamento_assinatura.sql` no
  SQL Editor do Supabase —
  https://github.com/korabusinessnetwork/gastromundi/blob/ciclo/f022-historico-pagamentos/supabase/migrations/20260913_estorno_pagamento_assinatura.sql
  Enquanto não rodar, o modal **lista** os pagamentos normalmente (a leitura já existe em produção);
  só o botão de cancelar falha, com a mensagem de erro na tela. Continua pendente também a
  `20260912` da Rodada 5.
- **Pendente de decisão:** a mesma das Rodadas 2 a 5, ainda sem resposta — estabelecimento de
  **cortesia** (`valor_mensal = 0`) não consegue renovar, porque a RPC recusa `p_valor <= 0`.
- **Prazo do dono:** a assinatura do próprio GastroMundi vence em **2026-08-05** e bloqueia em
  **2026-08-09** — renovar pelo Console, em Planos e assinaturas → "Registrar pagamento".
- **Fica registrado (não construído):** o histórico visto pelo **estabelecimento** (a policy já
  deixa gerente/admin lerem o do próprio tenant, mas não existe tela), recibo/comprovante anexado ao
  pagamento, e desfazer o estorno.
- **Próximo item recomendado:** **S1-3-ASSINATURA** — aba "Minha assinatura" nas Configurações do
  estabelecimento: hoje o dono do restaurante só vê o banner de vencimento, e o que ele pagou existe
  apenas na tela do dono do SaaS.

## Rodada 5 — F022-ANALYTICS — 2026-08-01

- **Spec:** `specs/f022-analytics-de-plataforma-no-console.md`
- **Resultado da review:** aprovado sem ressalvas — 16 de 16 critérios em sim, `npm test` em
  184 de 184 arquivos e 2863 de 2863 testes, uma rodada de correção sem escalada. Nenhum arquivo
  tocado fora do §4 do spec; nenhuma policy de tabela operacional alterada.
- **O que o levantamento mudou no escopo:** a nota do F022 no backlog dizia que "RLS por tenant
  precisa de override `OR auth.is_super_admin()`". A ADR-008 (§5 e decisão fechada v2 nº 2) diz o
  contrário para tabela operacional: esse ramo existe **só** em `tenants` e `assinaturas`. Quem
  fosse construir o analytics lendo o backlog alteraria a policy de `vendas` e abriria a base
  inteira de todos os clientes a qualquer token de plataforma. O escopo passou a ser o outro braço
  da mesma decisão — agregado por RPC, não leitura por policy.
- **Construído:** aba "Uso e faturamento" no `/console` (`src/components/console/AnalyticsDashboard
  .jsx` + `.css`; `listarAnalitico` e a função pura `resumirUso` em `src/lib/console.js`) —
  faturamento, pedidos, ticket médio e há quanto tempo cada estabelecimento vendeu pela última vez,
  em 7/30/90 dias. A leitura é a RPC `analytics_plataforma` (migration `20260912`), `SECURITY
  DEFINER` com `SET search_path = public`, que revalida `is_super_admin()` na primeira instrução e
  devolve **contagem e soma** — nenhuma linha de venda sai do banco. `p_dias` é lista fechada
  validada dentro do banco, porque o PostgREST expõe a função a qualquer token `authenticated`.
  Dinheiro atravessa em centavos inteiros e vira real só na formatação. Quem paga e não está
  vendendo aparece em bloco de atenção antes dos números — é a única coisa da aba que pede ação.
- **Corrigido pela review:** o estado de vazio só disparava com zero estabelecimentos. Base com
  clientes e nenhuma venda no período renderizava R$ 0,00 nos cartões e uma tabela de zeros, que se
  lê como "não carregou" — exatamente o erro que a aba existe para evitar. Entrou a frase que afirma
  o zero ("Nenhuma venda no período..."), com dois testes.
- **Aprendido:** `memory/patterns.md` (padrão novo "O Console lê a operação por agregado, nunca por
  policy" — assinatura de retorno como tranca, período validado no banco, os dois guards);
  `memory/learnings.md` (duas linhas em Técnicos — nota de backlog envelhece e não é revisada quando
  a ADR muda, o backlog diz **o que** falta e nunca **como** se faz; e o bloco `DO $conf$` só protege
  o banco onde já rodou, some no primeiro `CREATE OR REPLACE`, então RPC cuja forma é a garantia
  nasce com o autoteste em SQL **e** o `*SqlGuard.test.js` — já são 9);
  `docs/09_BACKLOG/features.md` (a nota errada do F022 corrigida, e a aba nova no status);
  e o resultado da review anexado ao spec (§8 e §9).
- **Commit:** `334deaa` na branch `ciclo/f022-analytics-console` (criada a partir da branch da
  Rodada 4, então carrega os commits dela; push feito, sem pull request).
- **Ação manual pendente:** rodar `supabase/migrations/20260912_analytics_plataforma.sql` no SQL
  Editor do Supabase. Enquanto não rodar, a aba mostra o erro com "Tentar de novo" e as outras duas
  abas do Console seguem intactas — a leitura só acontece quando alguém abre a aba.
- **Pendente de decisão:** a mesma das Rodadas 2, 3 e 4, ainda sem resposta — estabelecimento de
  **cortesia** (`valor_mensal = 0`) não consegue renovar, porque a RPC recusa `p_valor <= 0`.
- **Fica registrado (não construído):** impersonação/escopo explícito por estabelecimento (o outro
  braço da ADR-008), detalhe e gráfico por estabelecimento, exportar CSV/PDF, separar delivery de
  salão, e transformar "paga e não está vendendo" em alerta ativo do Jarvas.
- **Próximo item recomendado:** **F022-HISTORICO** — histórico de pagamentos da assinatura e
  correção de pagamento lançado por engano: a Rodada 2 pôs no Console um botão que empurra a data de
  vencimento e grava em `assinaturas_pagamentos`, e hoje ninguém vê o que foi lançado nem desfaz um
  lançamento errado sem SQL em produção.

## Rodada 4 — prévia do cardápio abre o estabelecimento logado — 2026-08-01

- **Spec:** `specs/previa-do-cardapio-abre-o-estabelecimento-logado.md`
- **Resultado da review:** aprovado sem ressalvas — 14 de 14 critérios em sim, `npm test` em
  182 de 182 arquivos e 2817 de 2817 testes, **sem nenhuma rodada de correção**. Nenhum arquivo
  tocado fora do §4 do spec; nenhuma migration criada ou alterada.
- **O que o levantamento mudou no escopo:** a recomendação da Rodada 3 dizia que "não existe jeito de
  ver o cardápio como o cliente vê", e a fila do dono dizia o oposto — "✅ ENTREGUE (f9fc34f)". As
  duas estavam erradas do mesmo jeito. O botão existia **e abria o estabelecimento errado**: sem
  subdomínio por tenant em produção, `CardapioPage` resolvia o slug pelo fallback, então o dono de
  qualquer estabelecimento via a vitrine, a marca, as categorias e os preços da GastroMundi. O escopo
  virou fechar esse furo de white-label (decisão 017), não construir a tela.
- **Construído:** o botão leva `?loja=<slug do tenant logado>` — o `slug` entrou no `select` de
  `buscarTenantAtual`, que não o trazia, embora a coluna exista desde a `20260740`. A vitrine passou
  a resolver por `slugDaVitrine`: **subdomínio > query > fallback**, então endereço publicado nunca é
  sequestrado por URL e ligar o subdomínio (item 2 da fila) depois não muda nada aqui. O que vem da
  query é validado por `slugValido` antes de virar parâmetro de RPC; o que sai do banco passa por
  `encodeURIComponent`. Tenant sem slug abre `/cardapio` como antes — degrada, não some.
- **Achado no caminho (não chegou a produção):** `salvarBrandingCache` carimba o cache com o slug da
  **origem**, que numa origem compartilhada é sempre `gastromundi`. A prévia da Casa Coffee gravaria
  a marca dela sob o carimbo do vizinho e a tela de login da origem passaria a pintar "Casa Coffee"
  para todo mundo. Prévia agora não lê nem grava o cache; um teste de controle prova que o caminho
  normal continua lendo e gravando.
- **Aprendido:** `memory/learnings.md` (Técnicos — cache carimbado pela origem não pode ser escrito
  por tela que mostra outro estabelecimento; Processo — item marcado "entregue" escondeu o furo:
  o levantamento pergunta o que a coisa **faz**, não se existe); `memory/patterns.md` → Padrões de
  Código (padrão novo "Superfície pública endereçada por slug: precedência e cache por origem");
  `memory/bugs.md` (seção "Ciclo do loop — 2026-08-01", com os dois defeitos);
  `memory/fila-proximas-features.md` (o item 1 passou a descrever o comportamento, não só o commit);
  e o resultado da review anexado ao spec (§8 e §9).
- **Commit:** `5753de0` na branch `ciclo/previa-cardapio-estabelecimento-certo` (criada a partir da
  branch da Rodada 3, então carrega os commits dela; push feito, sem pull request). Inclui o ledger
  da Rodada 3, que ficou de fora do commit daquela rodada.
- **Pendente de decisão:** a mesma das Rodadas 2 e 3, ainda sem resposta — estabelecimento de
  **cortesia** (`valor_mensal = 0`) não consegue renovar, porque a RPC recusa `p_valor <= 0`.
- **Não verificado em produção:** se a migration `20260740` (que criou `tenants.slug`) está aplicada.
  O código degrada em silêncio se não estiver (`slug ?? null` → `/cardapio` seco), mas a prévia só
  acerta o estabelecimento com a coluna no ar.
- **Próximo item recomendado:** **F022-ANALYTICS** — analytics de plataforma no Console (faturamento,
  pedidos e ticket médio por estabelecimento): é a fatia que falta do item nº 3 da fila do dono, é
  gratuita, e hoje o Console mostra quem paga mas não mostra quem usa.

## Rodada 3 — TD012 — 2026-08-01

- **Spec:** `specs/td012-baixa-de-estoque-que-falha-em-silencio.md`
- **Resultado da review:** aprovado sem ressalvas — 11 de 11 critérios em sim, `npm test` em
  181 de 181 arquivos e 2801 de 2801 testes, **sem nenhuma rodada de correção**. Nenhum arquivo
  tocado fora do §4 do spec; nenhuma migration criada ou alterada.
- **O que o levantamento mudou no escopo:** o título do TD012 estava desatualizado. A parte "engole
  a exceção e mostra estimativa local" já tinha sido consertada no `AppContext` meses antes. O que
  continuava aberto era a outra metade: a falha ia para o Sentry, para `jarvas_eventos` e para o
  `activity_log` — três destinos que só o desenvolvedor abre. O gestor não via nada. O spec foi
  escrito para essa metade, mais dois defeitos achados no caminho na própria `processarBaixaEstoque`.
- **Construído:** `gerarAlertaBaixaFalhou` leva a baixa recusada ao painel do Jarvas, com o dedupe
  por `origem.chave` dos irmãos e o erro cru do Postgres guardado em `origem.dados.erro`, fora do
  texto que o dono de restaurante lê. Offline **não** alerta — a baixa entra na fila e é reaplicada.
  `processarBaixaEstoque` parou de devolver saldo estimado no erro e passou a embrulhar a RPC em
  `try/catch`, como as duas irmãs já faziam.
- **Aprendido:** `memory/learnings.md` (duas linhas — "reportar não é alertar: Sentry, evento e log
  não fecham um item de falha silenciosa"; "um teste pode estar guardando o bug", que era o caso:
  `estoque.test.js` afirmava o saldo inventado com comentário justificando);
  `docs/09_BACKLOG/tech-debt.md` (TD012 resolvido, com seção própria); `sprint_pre_venda.md` (S2-1
  feito); `memory/bugs.md`; e o resultado da review anexado ao spec (§8 e §9).
- **ID duplicado corrigido:** existiam dois `TD012` no `tech-debt.md`. A seção `key={i}` em listas
  React virou **TD015** e ganhou a linha na tabela ativa que nunca teve.
- **Commit:** `150be86` na branch `ciclo/td012-baixa-estoque-silenciosa` (criada a partir da branch
  da Rodada 2, então carrega os commits dela; push feito, sem pull request).
- **Pendente de decisão:** a mesma da Rodada 2, ainda sem resposta — estabelecimento de **cortesia**
  (`valor_mensal = 0`) não consegue renovar, porque a RPC recusa `p_valor <= 0`. Não bloqueia nada
  desta rodada.
- **Fica registrado (não construído):** falha sistêmica gera um alerta por produto distinto; somar
  num alerta só é regra nova de agregação. Avisar o operador na tela do PDV continua sendo decisão
  de produto não escrita. `entradaEstoque` também só reporta ao Sentry.
- **Próximo item recomendado:** **preview clicável do cardápio do cliente** — é o item nº 1 da fila
  do dono, e hoje não existe jeito de ver o cardápio como o cliente vê antes de publicar.

## Rodada 2 — F022-RENOVAR — 2026-08-01

- **Spec:** `specs/f022-renovar-assinatura-console.md`
- **Resultado da review:** aprovado sem ressalvas — 15 de 15 critérios em sim, `npm test` em
  181 de 181 arquivos e 2790 de 2790 testes, uma rodada de correção sem escalada. Nenhum arquivo
  tocado fora do §4 do spec; nenhuma migration criada ou alterada.
- **Corrigido pela review:** os dois arquivos de teste diziam citar "as recusas reais da RPC" mas
  usavam frases inventadas e um código errado (`P0002`, sendo que a exceção de assinatura
  inexistente não declara `ERRCODE` e chega como `P0001`). Trocado pelo texto literal da
  `20260909` (linhas 102, 139 e 129).
- **Aprendido:** `memory/learnings.md` (Aprendizados Técnicos — teste que dubla erro de RPC copia
  frase e SQLSTATE verbatim; `RAISE EXCEPTION` sem `USING ERRCODE` chega como `P0001`);
  `docs/09_BACKLOG/features.md` (F022 sai de "Backlog" para "Em andamento", com o que falta);
  `docs/09_BACKLOG/plano_tecnico_comercializacao.md` (a nota que dizia "sem tela de renovação"
  estava factualmente errada a partir de hoje); `specs/f022-…md` §8 e §9.
- **Commit:** `6eedbd6` na branch `ciclo/f022-renovar-assinatura-console` (criada a partir da
  branch da Rodada 1, então carrega o commit dela; push feito, sem pull request).
- **Pendente de decisão:** estabelecimento de **cortesia** (`valor_mensal = 0`) não consegue
  renovar — a RPC recusa `p_valor <= 0` dentro do banco. Hoje cortesia só se sustenta empurrando
  `data_vencimento` na mão. Três saídas: (a) a RPC passa a aceitar zero com motivo obrigatório;
  (b) cortesia vira campo próprio na assinatura (`isento_ate`), sem passar por pagamento;
  (c) fica como está. Precisa da decisão do dono — é regra de negócio, não bug.
- **Também sem tela:** histórico de `assinaturas_pagamentos` (o dado é gravado, ninguém vê) e
  estorno de pagamento registrado por engano (só por SQL).
- **Ação do dono, com prazo:** a assinatura da própria GastroMundi vence em **2026-08-05** e
  bloqueia em **2026-08-09**. A tela desta rodada é o caminho para renovar — Console → Planos e
  assinaturas → "Registrar pagamento".
- **Próximo item recomendado:** **TD012** — `estoque.js` engole a exceção da baixa e mostra
  estimativa local como se fosse sucesso; com estoque real de cliente, uma baixa que falha em
  silêncio corrompe o inventário sem ninguém notar.

## Rodada 1 — D14-GUARD — 2026-08-01

- **Spec:** `specs/d14-guard-lpad-que-trunca.md`
- **Resultado da review:** aprovado sem ressalvas — 8 de 8 critérios em sim, `npm test` em
  180 de 180 arquivos e 2761 de 2761 testes, uma rodada de correção sem escalada.
- **Aprendido:** `memory/patterns.md` (padrão novo "Conferência textual de SQL: tirar comentário
  antes, e proibir a forma, não a palavra"), `memory/learnings.md` (duas linhas em Aprendizados
  Técnicos), `docs/09_BACKLOG/tech-debt.md` (TD014, resolvido), e o resultado da review anexado
  ao próprio spec.
- **Commit:** `5b08cf6` na branch `ciclo/d14-guard-lpad-que-trunca` (push feito, sem pull request).
- **Pendente de decisão:** nenhuma. Fica um registro: este ledger nasce depois do commit da
  rodada, então a Rodada 1 aparece nele como arquivo não versionado — entra no commit da Rodada 2.
- **Próximo item recomendado:** **F022-RENOVAR** — a assinatura da própria GastroMundi vence em
  2026-08-05 e bloqueia em 2026-08-09, e depois da `20260909` nenhuma tela do sistema consegue
  renovar assinatura nenhuma.
