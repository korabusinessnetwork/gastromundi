# Pedir de novo em um toque, em Meus pedidos do cardápio online (rodada 232)

## 1. Escopo
Em **Meus pedidos**, no cardápio online, cada pedido antigo ganha o botão **Pedir de novo**. Um toque refaz a
sacola com as mesmas quantidades, escolhas e observações, no cardápio e nos preços de hoje, e abre a sacola
para a pessoa conferir. Nada é enviado: o caminho até confirmar é o de sempre.

- **No banco** (migration `20270303_pedir_de_novo.sql`, só a função `meus_pedidos_delivery`): cada item passa a
  devolver também `produto_id`, `combo_id`, `complementos` (sempre `[{id, qtd}]`), `escolhas` (o texto das
  escolhas que o servidor escreveu no pedido) e `obs` (a observação do cliente). `nome` e `qtd` continuam onde
  estavam, e o pedido não ganha chave nenhuma. Cada pedido detalha até 200 escolhas; o item que passa disso volta
  com `complementos` e `escolhas` nulos.
- **Na regra** (`src/features/delivery/regras/pedirDeNovo.js`, funções puras): cada item do pedido, contra o
  cardápio de hoje, termina em um de três lugares. **Pronto** vai para a sacola. **Revisar** espera a pessoa
  conferir. **Fora** é avisado pelo nome.
- **Na tela**:
  - o botão, em cada pedido antigo;
  - a pergunta "Sua sacola já tem 3 itens. Quer juntar ou trocar?", só quando há itens na sacola;
  - no alto da sacola, "Pedido refeito com os preços de hoje. Confira antes de seguir.", o que ficou de fora
    pelo nome, e cada item que falta conferir com o motivo, **Conferir** e **Deixar de fora**;
  - na linha da sacola, o que vem no combo hoje ("Vem no combo: Peixe frito, Suco") e, no produto refeito, a
    descrição de hoje;
  - **Conferir** abre o produto com o que sobrou do pedido já marcado, o motivo no topo e a pergunta que falta
    destacada. Adicionar, ou fechar, volta para a sacola;
  - com nada do pedido disponível, "Nada deste pedido está disponível hoje." e **Ver o cardápio**;
  - com a loja fechada ou sem receber pedidos online, o botão travado com o motivo escrito embaixo.

Por que é intuitivo: a ação mais comum de quem abre a tela é um botão grande dentro do próprio pedido; o
resultado aparece na hora, na sacola que a pessoa já conhece; ela só responde alguma coisa quando a resposta
muda o que ela já montou; e o que não deu certo é dito pelo nome, com o botão que resolve ao lado.

## 2. Fora de escopo
- O último pedido em destaque no topo do cardápio e a mudança do momento da avaliação (próximos passos). A
  `registrar_feedback_cliente` não foi tocada.
- `cardapio_publico`, `criar_pedido_delivery`, `montar_grupo_escolha_delivery` e `src/features/cardapio` (rodada
  231), `CardapioLista.jsx` e a vitrine de combos (PR 286).
- Mostrar em Meus pedidos as escolhas e a observação de cada item: a tela continua com nome e quantidade.
- Aplicar a migration no Supabase, backlog, notas de atualização e histórico do loop: ficam com a integração.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-22, aprovado): só o botão nesta rodada; preço sempre o de hoje; o servidor já
  recalcula.
- `meus_pedidos_delivery` é portadora de segredo (quem tem o id do aparelho lê): o filtro por estabelecimento e
  por impressão do aparelho (20270207), o teto de 20 pedidos e o que fica de fora (telefone, nome, complemento
  do endereço, aparelho, id do pedido e do item) não mudam.
- **Decisões tomadas aqui:**
  - **`escolhas` entra na resposta** (o `escolhas_texto` da 20270204, da própria linha do item). O pedido do
    dono é avisar pelo nome o que saiu do cardápio, e a opção que saiu não está mais no cardápio que a página
    lê: sem o texto, o aviso seria "uma escolha saiu", sem dizer qual. É texto que o servidor escreveu com o que
    essa mesma pessoa escolheu. Buscar o nome pelo id gravado foi descartado: antes da 20270207 o pedido
    gravava qualquer id que chegasse, e a busca viraria um jeito de ler o nome de produto não publicado.
  - **Não sai preço por item.** Nada na tela usa o preço antigo.
  - **Item com qualquer escolha que saiu espera a pessoa, mesmo quando a escolha era opcional.** Numa pizza meio a meio, de 1 a 2 sabores, a metade que saiu deixaria a regra
    satisfeita e viraria uma pizza inteira do outro sabor. Um toque a mais é o preço de nunca montar item errado
    em silêncio, e o resto do pedido entra sem esperar.
  - **"Pedido antigo" é o entregue, o cancelado, ou o que passou de 6 horas.** No pedido a caminho, o botão ao
    lado do status convidaria a mandar o mesmo pedido duas vezes. As 6 horas cobrem a loja que esquece de
    avançar a etapa.
  - **O obrigatório que ficou sem opção conta como "fora"**, igual ao "Indisponível no momento" da vitrine:
    abrir o produto não resolveria.
  - **A conferência do que espera é refeita ao tocar em Conferir**, porque o cardápio se atualiza sozinho. O item
    que saiu vira aviso, e o que voltou a fechar entra na sacola.
  - **A linha da sacola passou a ser montada em um lugar só** (`montarLinhaDaSacola` e
    `complementosDasSelecoes`, em `carrinho.js`), usado pelo produto aberto pelo cardápio e pelo Pedir de novo.
    De quebra, o mesmo subgrupo pendurado em dois grupos do produto conta uma vez, como o servidor conta; antes a
    página contava duas, e o servidor recusava o pedido quando o subgrupo aceitava uma escolha só.
  - **Forma antiga das escolhas: quem normaliza é o banco**, com as mesmas funções da `criar_pedido_delivery`
    (`delivery_opcao_canonica` e `delivery_qtd_do_payload`) e a mesma forma aceita
    (`delivery_complementos_forma_ok`), conferida na mesma passada. O que não tem a forma aceita volta nulo. A página não abre lista crua, que podia ter megabytes.

## 4. Arquivos afetados
- `supabase/migrations/20270303_pedir_de_novo.sql` (nova)
- `scripts/cenarios-banco/132-pedir-de-novo.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (reaplica a migration)
- `scripts/cenarios-banco/98-delivery-seguranca-pedido.sql`: uma conferência comparava o item inteiro com
  `{nome, qtd}`; agora confere que contém os dois. O que ela prova (cada loja vê só o seu pedido) não mudou.
- `src/features/delivery/regras/pedirDeNovo.js` e `escolhasPeloNome.js` (novos) e `carrinho.js`
- `src/pages/delivery/PedirDeNovo.jsx` e `.css`, `PedidoRefeito.jsx` e `.css`, `usePedirDeNovo.js` (novos)
- `src/pages/delivery/MeusPedidos.jsx`, `CardapioPage.jsx`, `SacolaModal.jsx`, `ProdutoModal.jsx` e `.css`
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`
- Testes novos: `pedirDeNovo.test.js`, `PedirDeNovo.test.jsx`, `PedidoRefeito.test.jsx`,
  `CardapioPage.pedirDeNovo.test.jsx`, `src/lib/pedirDeNovoSqlGuard.test.js`, e casos novos em
  `carrinho.test.js`, `ProdutoModal.test.jsx` e `MeusPedidos.test.jsx`.

## 5. Critérios de aceite
1. Um toque, com a sacola vazia, abre a sacola com as mesmas quantidades, escolhas e observação, no preço de
   hoje. Prova: "abre a sacola pronta, com escolhas, observação e o preço de hoje" em
   `CardapioPage.pedirDeNovo`.
2. O que chega ao servidor é o mesmo pedido, e o servidor cobra o preço de hoje. Prova: "o que vai ao servidor é
   o mesmo pedido..." em `CardapioPage.pedirDeNovo`; bloco 4 do cenário 132 (o que a função devolve, mandado de
   volta à `criar_pedido_delivery` depois de o dono mudar dois preços, vira os mesmos itens: 206 vira 220).
3. A linha refeita tem o formato que a sacola espera, com nome, preço, grupo e regra de hoje, inclusive em
   subgrupo e em grupo que cobra o sabor mais caro. Prova: "refazerPedido, o que volta para a sacola" em
   `pedirDeNovo.test.js` e `montarLinhaDaSacola` em `carrinho.test.js`.
4. O que saiu do cardápio é avisado pelo nome e não trava o resto. Prova: "o que saiu é avisado pelo nome e o
   resto segue para a entrega" na página; "refazerPedido, o que saiu do cardápio" na regra.
5. Falta uma escolha obrigatória: o aviso leva ao produto, aberto com o que sobrou, e completar põe o item na
   sacola. Prova: "obrigatório novo: o aviso leva ao produto..." na página; "ProdutoModal aberto a partir de um
   pedido antigo".
6. Nenhuma escolha some calada, nem a opcional; meia pizza não vira inteira. Prova: "escolha opcional que saiu
   também não some calada" e "meia pizza que saiu..." em `pedirDeNovo.test.js`.
7. Com itens na sacola, nada muda até a pessoa responder; juntar mantém, trocar tira. Prova: "Pedir de novo,
   sacola que já tem itens" na página.
8. Nada mais existe: a tela diz, a sacola não muda, e o botão leva ao cardápio. Prova: "nada mais existe..." na
   página.
9. Loja fechada ou sem pedidos online: botão travado, com o motivo escrito e lido junto com ele, e nada entra
   escondido. Prova: "Pedir de novo, quando não dá" na página.
10. Pedido de antes da 20270207: id solto, maiúsculas, zero à esquerda e id repetido voltam normalizados e
    somados; texto, objeto, chave extra, lista gigante e número voltam nulos, e o nulo vira item a conferir.
    Prova: bloco 3 do cenário 132; "escolhas de pedido antigo que o servidor não conseguiu ler..." na regra.
11. A resposta só cresce no que falta para refazer: por item, as cinco chaves novas; no pedido, nenhuma. Não saem
    telefone, nome, complemento do endereço, aparelho, id do pedido nem id do item. Prova: bloco 1 do cenário
    132; `pedirDeNovoSqlGuard`.
12. Outro aparelho, aparelho vazio, loja que não existe e a mesma pessoa em outra loja não veem o pedido. Prova:
    bloco 2 do cenário 132 e item 3 do cenário 98.
13. Página nova com a função antiga: Meus pedidos igual a hoje, sem o botão. Prova: "página nova com o servidor
    antigo..." na página. Página antiga com a função nova: as chaves de antes continuam. Prova: bloco 1 do 132.
14. Combo segue as mesmas regras. Prova: "combo segue a mesma regra, pelo combo_id" e o combo dos blocos 1 e 4
    do cenário 132.
15. O botão é do pedido antigo, não do que está a caminho. Prova: `pedidoAntigo` em `pedirDeNovo.test.js` e
    "aparece no pedido entregue e não no que está a caminho" em `MeusPedidos.test.jsx`.
16. A migration muda só os itens (o objeto de cada um e a conta do teto), repete as permissões e avisa o vigia. Prova: `pedirDeNovoSqlGuard` e a
    reaplicação no fim dos cenários.

## 6. Edge cases
- **Produto renomeado, ou o mesmo cadastro reaproveitado para outra coisa** (o combo do dia): a sacola mostra o nome
  de hoje e o que vem nele hoje, e é isso que a pessoa confere. O aviso do que ficou de fora usa o nome do pedido.
- **Pedido com mais de 200 escolhas somadas:** os itens com menos escolhas entram detalhados, e os maiores, que
  passam do teto, esperam a pessoa conferir. O item sem nenhuma escolha nunca é cortado.
- **A mesma opção em duas perguntas** (dois grupos pela mesma categoria): o id é o mesmo nas duas. As duas voltam em
  branco e o item espera a pessoa.
- **Máximo do grupo menor que o escolhido:** o grupo volta em branco, com "As opções deste item mudaram desde o
  pedido."
- **O cardápio muda com a sacola aberta:** `revisarSacola` continua marcando o que saiu e o preço novo, e o
  Conferir refaz a conta com o cardápio de agora.
- **Juntar passa de 100 linhas:** o servidor recusa no fim, com a frase dele ("Pedido com itens demais"). Um
  pedido só nunca passa de 100.
- **Item igual ao que já está na sacola:** vira outra linha, como quem adiciona pelo cardápio.
- **Recarregar a página:** a sacola fica (é do navegador); os avisos e o que esperava conferência somem, e o botão
  refaz.
- **Sacola fechada só com item esperando:** a barra da sacola não aparece, porque não há item nela. Tocar em
  Pedir de novo traz de volta.
- **A loja fecha com a pergunta aberta:** a pergunta dá lugar ao botão travado com o motivo.
- **Observação antiga com mais de 400 caracteres** (só antes da 20260905, e não pela tela, que para em 200): volta
  cortada nos 400 que o pedido aceita.

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** Com a função antiga, os campos não vêm e o botão não aparece. O resto da tela é o
   mesmo.
2. **Depois, a migration** `20270303_pedir_de_novo.sql`. Depende da 20270207 e recusa aplicar sem ela. A página
   que já estava aberta com o app novo passa a mostrar o botão na próxima leitura de Meus pedidos (45 segundos com
   a tela aberta). A aba aberta antes do deploy ignora os campos novos.
3. A ordem contrária também não quebra nada. Voltar atrás é reaplicar a função da 20270207: o botão some.

## Resultado do build (2026-12-22)
16 de 16 critérios em sim. Vistos falhando antes da correção, pelo motivo certo:

- **Banco:** o cenário 132 contra o banco sem a migration (1810 conferências verdes sem ela) caiu em "FALHOU: 1. o
  produto volta com o id, as escolhas com quantidade...", "FALHOU: 2. o mesmo aparelho vê em cada loja só o pedido
  daquela loja" (a observação não vinha), "FALHOU: 3. id solto..." e, no ciclo, na recusa do próprio servidor por
  item sem produto. A guarda, 5 de 8 com a migration vazia.
- **Regra:** 20 de 23 contra um esqueleto; a linha da sacola, 2 de 2 (a função não existia).
- **Telas:** 25 casos novos (sem botão, sem aviso, produto aberto em branco).
- **Recorte de pedido antigo:** 5 de 5.

A tela foi aberta no navegador, em 390 pixels de largura, com as respostas do servidor simuladas na própria
máquina: lista, sacola com aviso e item a conferir, produto preenchido, pergunta, nada disponível e loja fechada.

## Ajuste 1 da revisão (2026-12-22)
O revisor independente achou um ponto obrigatório e três menores. Os quatro foram confirmados no código e no
banco de teste, e corrigidos; do terceiro menor sobrou o tamanho da resposta, fechado depois, no "Ajuste da revisão".

**1. Id que sumiu não é escolha que saiu (obrigatório).** O cadastro apaga e grava de novo os grupos do produto e
do combo a cada vez que o dono salva (`salvarGrupos`), mesmo mudando só o preço, e a opção de lista ganha outro
id. O pedido guarda o id velho, e a página dizia "não está mais disponível" para uma opção que continuava lá.
- O id que não existe mais passa a ser procurado **pelo nome**, no texto `escolhas` que a resposta já trazia
  (`escolhasPeloNome.js`). Casa quando a pergunta e a opção têm o mesmo nome (sem diferenciar acento, maiúscula e
  espaço), cada uma uma vez só, e o texto conta as mesmas quantidades que a lista do pedido.
- **Casou:** a opção entra marcada, no preço de hoje, e o item vai pronto para a sacola.
- **"Não está mais disponível"** fica só para o nome que não existe mais em pergunta nenhuma do item.
- **Na dúvida**, "As opções deste item mudaram desde o pedido.", com a pergunta em branco: pedido sem o texto das
  escolhas, pergunta que mudou de nome, duas perguntas ou duas opções com o mesmo nome, texto que não bate com a
  lista, e adicional apagado e criado de novo (o texto do adicional não diz a pergunta).
- Opção de categoria (`cat:`) e complemento do delivery continuam achados pelo id, que não muda ao salvar.

**2. "Trocar por este pedido" não apaga mais a sacola sem pôr nada no lugar.** Se o pedido inteiro sai do cardápio
com a pergunta aberta, qualquer resposta leva ao "Nada deste pedido está disponível hoje.", e a sacola não muda.

**3. O que esperava conferência não some calado.** Com a sacola vazia não há pergunta, e pedir outro pedido
descartava o que esperava do primeiro. Agora continua esperando. O mesmo pedido, tocado de novo, volta uma vez só, e
"Trocar" continua tirando tudo, porque a pessoa escolheu.

**4. A leitura do banco ficou mais barata.** A lista de escolhas é aberta uma vez só, conferida e normalizada na
mesma passada. Comparada com a versão anterior em 4.195 listas de formas variadas, a resposta foi igual em todas.
Tempo no mesmo aparelho, com 20 pedidos de 100 linhas (a função de antes da rodada leva 10 ms e devolve 65 KB). É a
medida daquele ajuste; a de hoje, com o teto por pedido, está no "Ajuste da revisão":

| Escolhas por linha | Antes do ajuste | Depois | Tamanho da resposta |
| --- | --- | --- | --- |
| 5 | 0,4 s | 0,17 s | 0,7 MB |
| 30 | 1,5 s | 0,8 s | 2,9 MB |
| 100 | 5,2 s | 2,8 s | 9 MB |

Critérios novos:

17. Dono salva de novo o produto ou o combo, com outro preço: a mesma escolha é achada, o item entra pronto, no
    preço de hoje, e nenhum aviso diz que ela saiu. Prova: "refazerItem, opção que voltou com outro id" em
    `pedirDeNovo.test.js`; "combo salvo de novo pelo dono..." em `CardapioPage.pedirDeNovo`; bloco 5 do cenário 132
    (os grupos apagados e gravados de novo, como o app faz; 74 vira 85).
18. Só o que não existe mais pelo nome é dito como indisponível, e o que sobrou vem marcado. Prova: "a opção que
    saiu de verdade é a única avisada...".
19. Na dúvida a página pergunta, sem afirmar que saiu e sem marcar palpite. Prova: "na dúvida, pergunta sem afirmar
    que saiu" (7 casos) e "uma opção de pergunta que mudou de nome não cai na pergunta anterior".
20. O pedido inteiro sai do cardápio com a pergunta aberta: a sacola não muda. Prova: "trocar não esvazia a sacola"
    na página e "nenhuma das respostas mexe na sacola" em `PedirDeNovo.test.jsx`.
21. Com a sacola vazia, o que esperava de outro pedido continua, sem repetir o do mesmo pedido. Prova: "Pedir de
    novo, o que já esperava conferência" na página (3 casos).
22. A lista de escolhas é aberta uma vez só, e uma entrada ruim anula a lista inteira. Prova:
    `pedirDeNovoSqlGuard` e bloco 3 do cenário 132.
23. O texto das escolhas continua no formato que a página lê. Prova: `pedirDeNovoSqlGuard`, contra a última
    `criar_pedido_delivery`, que é da rodada 231: se o formato mudar lá, a suíte avisa.

Resultado: 23 de 23 em sim. Vistos falhando antes, pelo motivo certo: os 15 casos novos da regra (o item ia para
"revisar" com "não está mais disponível"), o combo salvo de novo, a sacola que esvaziava (2) e a pendência
descartada na página, e a guarda da passada única. A saída real das duas funções, depois de salvar de novo, passou
pela regra: antes, nenhuma linha pronta e os dois itens a conferir; agora, os dois prontos, no preço de hoje.

## Ajuste da revisão (2026-12-22)
Quatro pontos da revisão final e da revisão de segurança, conferidos no código e no banco de teste antes de mexer. Os
quatro procedem.

**1. "Não é você? Limpar deste aparelho" deixava a sacola e os dados digitados.** O botão esquecia o histórico e o
endereço guardado, e a sacola, que o Pedir de novo enche com o pedido e a observação da outra pessoa, continuava lá.
Nome, telefone e rua também ficavam na memória da página até recarregar. Agora sai tudo junto, inclusive a forma de
pagamento e o troco. Vale também para o que foi posto na sacola à mão: não dá para saber de quem é, e a promessa do
botão é limpar.

**2. O combo do dia trocado entrava pronto sem dizer o que vem nele.** Toda linha de combo da sacola passa a dizer
"Vem no combo: Peixe frito, Suco", pelo cardápio de agora, não só a do Pedir de novo: a conta é a mesma
(`revisarSacola`), e o combo trocado com a sacola aberta também aparece. No produto, a descrição de hoje entra só na
linha refeita, em até duas linhas: quem adicionou pelo cardápio acabou de ler. O combo com o conteúdo na tela não
repete a descrição.

**3. Opção com dois pontos no nome, pedida 2 vezes, fora da primeira posição.** Em "Bebida: Coca-Cola, 2x Promoção:
Suco", o "2x Promoção" era lido como uma pergunta que não existe mais, e o item ia para conferência com tudo no
cardápio. O nome sem a quantidade agora é conferido antes. Não montava item errado, só perguntava à toa.

**4. Teto de escolhas detalhadas na leitura pública.** Cada pedido detalha até 200 escolhas (opções diferentes,
somadas por todos os itens).
- Os itens com menos escolhas entram primeiro, para caber o maior número deles; o que não tem nenhuma nunca é
  cortado, e dois itens com o máximo por linha (100) cabem.
- **O item que passa volta inteiro sem a lista, nunca com parte dela.** A lista nula já era item a conferir, então ele
  não entra na sacola sem as escolhas.
- **O texto das escolhas volta nulo junto.** Ele pesa um quarto da resposta no pior caso (4 de 16 MB): cortar só a
  lista deixaria o tamanho sem teto. O recado desse item fica sem o "No pedido era".
- Abaixo do teto, a resposta é igual à de antes do ajuste em 2.000 pedidos de formas variadas (16.000 itens,
  inclusive os formatos antigos).

Medido de novo, as duas versões no mesmo banco e na mesma hora, mediana de 7 leituras com a máquina ocupada por outras
rodadas (os tempos desta tabela não se comparam com os da anterior):

| 20 pedidos de | Sem o teto | Com o teto |
| --- | --- | --- |
| 5 linhas com 3 escolhas (uso normal) | 7 ms, 40 KB | 6 ms, 40 KB |
| 100 linhas com 30 escolhas | 1,3 s, 4,9 MB | 0,09 s, 0,5 MB |
| 100 linhas com 100 escolhas | 3,2 s, 16 MB | 0,1 s, 0,6 MB |
| 100 linhas com 100 escolhas e 400 caracteres de observação em letras comuns | 4,4 s, 17 MB | 0,2 s, 1,4 MB |

Critérios novos:

24. "Limpar deste aparelho" esvazia a sacola, o armazenamento do navegador e o formulário de entrega, sem recarregar.
    Prova: "leva junto a sacola refeita e os dados de entrega digitados..." em `CardapioPage.pedirDeNovo`.
25. Toda linha de combo diz o que vem nele hoje, e acompanha a troca com a sacola aberta. Prova: "toda linha de combo
    diz o que vem nele..." em `carrinho.test.js`; "o combo diz o que vem nele, antes das escolhas" em
    `SacolaModal.test.jsx`; "combo do dia trocado pelo dono..." na página.
26. O produto refeito mostra a descrição de hoje; o adicionado pelo cardápio, não. Sem texto, nada em branco. Prova:
    "a descrição do produto só na linha refeita..." e "sem descrição, sem cardápio ou fora do cardápio..." em
    `carrinho.test.js`; "produto refeito mostra a descrição de hoje..." na página.
27. Opção com dois pontos no nome e quantidade maior que 1 é achada depois de outra escolha e no começo do texto, e a
    pergunta que não existe mais continua reconhecida. Prova: os três casos em "refazerItem, opção que voltou com
    outro id".
28. Cada pedido detalha até 200 escolhas, inteiro ou nada por item, e o pior caso, com observação em letras comuns, fica abaixo de 1,5 MB. Prova: bloco 6
    do cenário 132 (5 conferências) e `pedirDeNovoSqlGuard`.
29. O item que passou do teto não entra pronto, e o resto do pedido entra. Prova: "item que passou do teto de escolhas
    da leitura espera..." em `pedirDeNovo.test.js`; "o item que passa do teto volta sem a lista..." na guarda.

Resultado: 29 de 29 em sim. Vistos falhando antes, pelo motivo certo: a sacola que continuava cheia e, com ela já
limpa, o formulário com o nome da pessoa; os 8 casos do conteúdo da linha; 2 dos 3 do nome com dois pontos (o terceiro
prende o que já funcionava); o bloco 6 do cenário contra a função de antes, e 4 da guarda. A tela foi aberta de novo no
navegador, em 390 pixels, com as respostas simuladas na própria máquina: a sacola com o combo e o produto refeitos, e o
Limpar.

## Resíduos (registrados, fora deste item)
- **Observação montada de propósito passa de 1,4 MB** (medido na revisão final): com 400 caracteres de controle em
  cada um dos 2.000 itens a resposta chega a 5,4 MB, e com emoji a 3,8 MB, porque cada um ocupa mais bytes no JSON.
  O tempo continua perto de 0,1 s e o teto de escolhas vale igual. Fechar pede trocar o caractere de controle por
  espaço na gravação do pedido (`criar_pedido_delivery`).
- **Nome de opção igual a "pergunta: opção" de outra pergunta do mesmo item** (por exemplo, a bebida "Promo: Suco" num
  item que também tem a pergunta "Promo" com a opção "Suco"): o texto do pedido lê dos dois jeitos, e o item pode
  entrar pronto com a opção da outra pergunta. Já era assim antes do ajuste, é cadastro raro, e a sacola mostra o nome.
- **Próximo passo, na `salvarGrupos`** (`src/features/cardapio/dados/gruposEscolha.js`, da rodada 231, fica com o
  integrador): atualizar os grupos e as opções no lugar, preservando os ids. O nome resolve o Pedir de novo, mas a
  **sacola aberta** tem o mesmo problema desde antes desta rodada: o dono salva o produto no meio da compra, e a
  linha com escolha de lista aparece como fora do cardápio até a pessoa tirar e pôr de novo.
- **Pergunta ou opção renomeada** não casa pelo nome: a pessoa escolhe de novo aquela pergunta, vendo no recado o
  que era. O mesmo vale para duas perguntas com o mesmo nome no mesmo item (por exemplo, duas "Bebida").
- **A leitura continua sem freio**, como antes da rodada. Com o teto por pedido, o pior caso com letras comuns é 0,2 s e 1,4 MB, dos
  quais 0,8 MB são observações de 400 caracteres em 2.000 itens. Gravar esses pedidos esbarra no freio de 5 por
  aparelho a cada 10 minutos.
- **Próximos passos do dono:** o último pedido em destaque no topo do cardápio e a mudança do momento da
  avaliação.
- **A observação do item passa a sair para quem tem o id do aparelho.** É o que a própria pessoa digitou, e o
  botão precisa dela. Quem pede no celular de outra pessoa tem o "Não é você? Limpar deste aparelho", que agora leva
  junto a sacola e os dados de entrega digitados.
- **Sacola de outra loja na mesma aba.** O "Limpar" esvazia a sacola da loja que está aberta. Quem abriu duas lojas
  por `?loja=`, uma depois da outra na mesma aba, continua com a sacola da outra até a aba fechar.
- **Dois grupos pela mesma categoria no mesmo produto** já eram recusados pela `criar_pedido_delivery` quando cada
  um aceita uma escolha só (a mesma opção conta nos dois). Anterior a esta rodada, e a função é da rodada 231.
