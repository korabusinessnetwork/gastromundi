# Rodada 251: cozinha por rodada, com o total a fazer

## 1. Escopo
O avanço do preparo morava na comanda inteira. A mesa que pedia mais um prato com a comanda já em Pronto tinha o
item novo dentro de um cartão que dizia Pronto: ele não voltava para Aguardando, o tempo não recomeçava, e a cozinha
podia não ver. Confirmado antes de mexer, no banco montado pelas migrations: comanda em `pronto`, lançamento de duas
batatas pela `gravar_itens_comanda`, e a comanda continua `pronto` com dois itens. E ninguém via quantos hambúrgueres
havia para fazer somando todas as mesas.

O que muda:

- **Cada lançamento é uma rodada na cozinha, com cartão próprio** em Aguardando: a comanda, a mesa, "2ª rodada",
  "Chegou às 20:27" e só os itens dela. A rodada que já estava em preparo ou pronta fica onde estava. O tempo e o
  atraso contam da rodada.
- **Avançar mexe só na rodada tocada**, com a proteção contra duas estações avançarem juntas, agora conferida dentro
  do banco com a comanda travada. A segunda estação lê "Outra tela já mexeu neste pedido: Comanda 5, 2ª rodada. Ele
  aparece como está agora." e vê o cartão no lugar certo. A frase fica no recado preso no pé da tela, o mesmo do Acabou,
  com fechar.
- **O toque errado tem volta**, que não havia: "Voltar para a fila" no que está em preparo e "Voltar para o preparo" no
  que está pronto, um passo por vez.
- **Total a fazer**, no topo: a soma por produto do que está na fila e em preparo de todas as comandas, o maior
  primeiro. Um toque abre a lista inteira, com quantos de cada escolha embaixo.
- **O que não vai para a cozinha preparar não vira cartão** (ajuste 1). A bebida lançada junto com o prato aparece no
  cartão dele. Vale para o item novo: o que a cozinha já recebeu continua com ela.
- **A escolha aparece no cartão** ("Marguerita, Quatro queijos"), que só mostrava a quantidade, o nome e a observação.
- Vale igual no computador, no tablet e no celular, com o estado num gancho só (`usePainelDaCozinha`).

## 2. Fora de escopo
- Estações separadas por tela, SLA configurável, avisar o garçom que ficou pronto.
- A via de produção: o papel, o roteamento e a impressão automática não mudam. O botão do cartão continua imprimindo o
  que está no cartão, que agora é a rodada.
- As funções que gravam ou cancelam comanda (`gravar_itens_comanda`, `cancelar_itens_comanda`, `cancelar_comanda`,
  `criar_pedido_delivery`) e o lançamento do PDV: nenhuma linha.
- Recolocar a Cozinha no menu do computador (o dono pediu para tirar).

## 3. Decisões
1. **As rodadas moram numa coluna da comanda (`pending.cozinha_rodadas`), e não numa tabela por item.** O desenho
   recomendado era uma tabela própria com uma linha por item. O motivo de discordar:
   - o tempo real entrega a rodada junto do item, na mesma linha. Com tabela à parte seriam dois canais, e a tela veria
     por um instante o item sem a situação dele, ou o contrário;
   - um lançamento de dez itens seriam dez linhas e dez mensagens de tempo real a mais para cada aparelho. Aqui é a
     mesma mensagem de sempre;
   - quem lança e quem avança já travam a mesma linha: um espera o outro e não há como travarem um ao outro;
   - a comanda que sai leva as horas e quem preparou para `comandas_arquivadas`, sem linha órfã nem exclusão em cascata
     que pudesse falhar na hora de fechar a conta;
   - a RLS, o isolamento e a trava da mensalidade são os de `pending`, sem regra nova para errar.

   O receio que motivou a tabela (gravar no JSON de `items`, que o garçom e o caixa regravam) não se aplica: é outra
   coluna, e nenhuma função que grava comanda a conhece. A desvantagem é que `pending` aceita gravação de qualquer login
   do estabelecimento; por isso um gatilho joga fora o que o navegador mandar nela (decisão 4).
2. **A unidade é a rodada, não o item.** Avançar é sempre por cartão, então guardar por item seria repetir o mesmo valor
   em cada um. Cada rodada diz quanto de cada item é dela, o que também resolve a quantidade que sobe ou desce depois.
3. **A hora é a da chegada ao banco** (`chegou_em`), registrada pelo gatilho na primeira vez que o item aparece. Os
   itens têm `launched_at`, mas é o relógio do aparelho: no pedido lançado sem internet, ele nasceria atrasado.
4. **Dois gatilhos antes de gravar em `pending`.** O primeiro descarta `cozinha_rodadas` vinda do navegador, sem recusar
   a gravação, porque recusar derrubaria o lançamento. O segundo confere as rodadas com os itens. A falha dele é
   engolida: os itens são gravados como vieram, a próxima gravação confere de novo, e até lá a tela mostra em Aguardando
   o que nenhuma rodada tem, com um botão que funciona (a função do banco confere antes de avançar). A situação que veio
   na gravação não é aceita na falha: a comanda nova nasce em Aguardando e a que existia fica como estava.

   A única coisa que o `EXCEPTION WHEN OTHERS` não engole é o cancelamento por tempo (57014), e aí a gravação da venda
   seria recusada. Quem impede que se chegue lá são dois tetos na busca da origem do item transferido: 100 linhas que
   ganharam quantidade na mesma gravação, e 5000 linhas somadas nas comandas onde procurar. Acima deles não se procura, e
   tudo entra em Aguardando.
5. **Custo no lançamento** (medido no Postgres local, no ajuste da revisão): lançar um item leva 1,2 ms com 50 comandas
   abertas de 10 itens, 1,3 ms com 200, e 2,1 ms no extremo de 300 comandas de 30; sem o gatilho, 0,1 ms. Transferir
   somando no destino, um item, leva 6 ms com 50 comandas e 18 ms com 200. Uma versão anterior levava 22 ms para lançar,
   quase tudo a compilação da consulta (JIT); os gatilhos rodam com `jit = off`.
6. **Item transferido leva a situação dele** (reescrita no ajuste 1). A transferência grava o destino antes da origem,
   então o que entrou ainda está na outra comanda aberta do mesmo estabelecimento, e o gatilho lê a situação dali. O app
   soma na mesma linha do destino o que veio de lançamentos diferentes, então a quantidade que entra não é comparada com
   a de uma linha só: ela é completada com as **unidades menos adiantadas primeiro**. De onde elas podem vir:
   - quantidade que subiu num item que já estava no destino: as linhas do mesmo item em todas as outras comandas;
   - item novo com `launched_at`: a comanda que tem a cópia exata dele. Na comanda que nasce (o app não soma) e quando
     entrou uma unidade só, a própria linha copiada; senão, todas as linhas do mesmo item naquela comanda;
   - o que sobrar, o que não tem origem e o que passa dos tetos da decisão 4 é Aguardando, chegando agora.

   "Mesmo item" é a comparação do app (`mesmoItemDeVenda`: produto, combo e escolhas em qualquer ordem), porque é ela que
   decide o que é somado. Cada linha tem a assinatura dela calculada uma vez, e a comparação é por igualdade. Assim a
   transferência com internet não esconde o que falta fazer; o preço é um prato pronto poder reaparecer na fila (resíduo
   1). Com a internet caindo no meio dela há um caminho que esconde (resíduo 9).

   As horas vêm junto; o nome de quem começou e de quem terminou, não: a pessoa mexeu na comanda de origem, e o registro
   dela fica lá.
7. **`status_cozinha`, `em_preparo_em` e `pronto_em` viram o resumo**, a rodada menos adiantada. Quem os lê, procurado em
   todo o repositório: `src/features/cozinha`, a lista de colunas em `src/app/CoordenacaoDaCarga.jsx` (só carrega, nada
   usa) e a cópia em `comandas_arquivadas`. O Palm, a Ponte (`ponte/`), o Kora Printer (`printer/`), o Jarvas e o
   delivery não leem. A aba com a versão antiga grava `status_cozinha` direto: o gatilho leva as rodadas que estavam
   atrás para a mesma situação, com a mesma permissão, e a comanda pronta que ganhou item volta a Aguardando nela também.
8. **O total soma por produto, com as escolhas embaixo.** "6 Pizza grande" e, dentro, "4 Calabresa", "2 Marguerita". Uma
   linha por combinação espalharia o mesmo produto pela lista e esconderia o número que se pergunta em voz alta; somar
   sem dizer a escolha não deixaria ninguém começar. Fechada, a lista é uma linha por produto, seis no computador e
   quatro no celular, para não tomar o lugar da fila; as escolhas aparecem com um toque em "Ver todos" ou "Ver
   escolhas". Combo é linha própria, pelo id do combo: o item do combo lançado na casa tem o id do produto principal e
   somaria errado com ele. No pedido do delivery a escolha só existe no texto do item, junto do que o cliente digitou, e
   vai o texto inteiro. A observação digitada na casa não entra na soma, só no cartão. Produto com "Vai para a cozinha
   preparar" desligado no cadastro fica fora, como na via de produção.
9. **Uma ordem só para as duas telas**: na fila e no preparo o mais antigo primeiro; em Pronto, o mais recente, que é o
   que se desfaz quando o toque foi errado. O computador ordenava tudo pela abertura da comanda.
10. **Lista vazia só vale com prova.** O gancho lê com `lerComSessaoConferida` quando volta vazio (lição da rodada 236):
    com a sessão vencida, a cozinha cheia veria a tela de "nenhum pedido".
11. **Quem saiu não deixa registro no nome de quem entrou**: depois da resposta do banco, o registro de atividade e o
    evento do Jarvas só saem com `aindaComQuemPediu()` (lição da rodada 235). Voltar um passo não emite evento.
12. **A resposta do avanço traz a comanda inteira do ponto de vista da cozinha** (ajuste da revisão): os itens, as rodadas
    e a hora em que foram lidos, com a comanda travada. A tela troca os dois juntos. Trocar só as rodadas deixava na tela a
    lista de itens velha, e a diferença entre as duas aparecia como pedido novo; reler a comanda custaria outra ida ao
    banco e piscaria. A hora decide quem é mais novo quando a resposta e o tempo real chegam fora de ordem, nos dois
    sentidos. Sem ela (a lista relida, e o tempo real por Broadcast, se um dia for ligado), vale o que mudou na tela
    depois do toque.
13. **Quem rola é a tela, e não a fila que encolhe** (ajuste da revisão). No computador as três colunas têm 360 px de
    altura mínima, onde cabem o cabeçalho e um cartão com o botão; quando as faixas do topo não deixam isso, a tela rola.

**Por que é intuitivo.** A fila responde a uma pergunta só, "o que falta fazer", e agora ela é verdadeira: o prato novo
está lá, sozinho, com "2ª rodada" em destaque e a hora em que chegou. A próxima ação continua sendo o único botão cheio
do cartão, e o caminho de volta fica logo abaixo, apagado, com o destino escrito no botão. O total usa as palavras que a
cozinha usa e os números grandes que se leem de longe.

## 4. Arquivos afetados
- `supabase/migrations/20270311_cozinha_por_rodada.sql` (nova) e `supabase/schema.sql` (coluna, função e nota da RLS;
  aproveitei para escrever ali as três colunas de 20260711, que faltavam)
- `scripts/cenarios-banco/141-cozinha-por-rodada.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (reaplicação)
- `src/features/cozinha/regras/rodadas.js` e `regras/passosDaRodada.js` (novos)
- `src/features/cozinha/hooks/usePainelDaCozinha.js` (novo) e `hooks/usePedidosCozinha.js`
- `src/features/cozinha/dados/cozinha.js`
- `src/features/cozinha/componentes/TotalAFazer.jsx` e `.css` (novos)
- `src/features/cozinha/hooks/useAvisosDaCozinha.js`, `componentes/AvisosDaCozinha.jsx` e `componentes/RecadoDaCozinha.jsx`
  e `.css`: o recado do Acabou passa a mostrar também o avanço que não saiu
- `src/features/cozinha/desktop/CozinhaView.jsx` e `.css`; `src/pages/mobile/modulos/cozinha/CozinhaModulo.jsx` e `.css`
- `docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`
- Testes novos: `src/features/cozinha/cozinhaPorRodada.test.jsx`, `regras/rodadas.test.js`,
  `src/lib/cozinhaPorRodadaSqlGuard.test.js`. Ajustados em uma linha cada, porque o nome do prato agora aparece também
  no total: `CozinhaView.test.jsx` e `acabouNaCozinha.test.jsx`.

## 5. Critérios de aceite
1. O item lançado depois de a comanda ficar pronta aparece em Aguardando, num cartão só dele, com "2ª rodada" e a hora
   em que chegou; a rodada pronta continua pronta e o tempo dela não recomeça. Prova: bloco 1 do cenário 141; "o defeito"
   em `cozinhaPorRodada.test.jsx`, nas duas telas.
2. Avançar mexe só na rodada tocada, e a segunda estação não avança de novo, também com as duas ao mesmo tempo e com um
   lançamento chegando no meio. Prova: bloco 2 do cenário 141 (três conexões); "começar mexe só na rodada tocada" e "a
   segunda estação que toca na mesma rodada é avisada".
3. Em preparo volta para a fila e pronto volta para o preparo, com o tempo certo. Prova: bloco 2 do cenário 141; "o
   toque errado volta um passo".
4. Só quem tem a permissão Cozinha efetiva, com cadastro ativo, mensalidade em dia e no próprio estabelecimento, avança;
   gravar direto na comanda não vale, nem ao lançar nem ao criar. Prova: bloco 3 do cenário 141; "os gatilhos de
   pending" e "cozinha_mover_rodada" na guarda.
5. A aba aberta com a versão antiga avança como sempre e as rodadas acompanham; o que se faz na tela nova aparece nela.
   Prova: bloco 4 do cenário 141.
6. Item cancelado sai do cartão e da soma, inteiro ou em parte, e a rodada vazia some sem renumerar as outras. Prova:
   bloco 5 do cenário 141 (com `cancelar_itens_comanda` e a senha do gerente); "item cancelado sai do cartão" em
   `rodadas.test.js`.
7. Item transferido leva a situação, para comanda nova e para a que já tinha o produto, sem esconder o que falta fazer e
   sem olhar outro estabelecimento, também quando o app soma lançamentos diferentes numa linha só (critérios 17 a 19). O
   caso da internet que cai no meio da transferência fica de fora (resíduo 9).
   Prova: bloco 6 do cenário 141.
8. O pedido do delivery e a comanda antiga, sem uid nos itens, avançam e continuam onde estavam quando o app dá uid aos
   itens. Prova: bloco 7 do cenário 141 (com `criar_pedido_delivery`).
9. O pedido lançado sem internet conta da hora em que chegou, e o reenvio não mexe no que a cozinha já começou. Prova:
   bloco 8 do cenário 141.
10. Com a parte da cozinha quebrada, lançar e abrir comanda funcionam, e o item sem rodada avança com um toque quando ela
    volta. Prova: bloco 9 do cenário 141; "o que nenhuma rodada tem aparece em Aguardando".
11. A migration leva a situação e as horas de cada comanda para os itens dela, e aplica duas vezes. Prova: bloco 10 do
    cenário 141 (roda o próprio arquivo) e a reaplicação no fim do `rodar.sh`.
12. Sem a migration, um cartão por comanda, avançando a comanda inteira, sem erro e sem botão de voltar. Prova: "sem a
    migration no banco", nas duas telas.
13. O total soma certo: por produto, sem o que está pronto, sem o cancelado, sem misturar combo com o produto, juntando
    salão e delivery, com quantos de cada escolha. Prova: "totalAFazer" em `rodadas.test.js`; "o total a fazer soma" nas
    duas telas.
14. O Acabou continua em cada item. Prova: `acabouNaCozinha.test.jsx` inteiro; "o Acabou continua em cada item da rodada".
15. A comanda paga com item em preparo sai do painel, e o arquivo dela guarda quem preparou e a hora. Prova: bloco 11 do
    cenário 141; "a comanda paga com item em preparo sai do painel".
16. Toda recusa vira uma frase que diz o que fazer, e o botão volta. Prova: "a recusa ... vira uma frase", cinco casos nas
    duas telas.

Do ajuste 1 da revisão:

17. Com internet, juntar ou transferir o mesmo produto pedido em mais de um lançamento não faz aparecer pronto o que
    falta fazer, nem com outra mesa, alheia, com o produto pronto, e nem quando a origem ficou sem rodada. Prova: bloco
    6 do cenário 141 ("juntar a mesa inteira", "dois por fazer, de dois lançamentos", "um pronto e um por fazer somados
    numa linha nova", "o item que está sem rodada na origem"); "a transferência não esconde o que falta fazer" na
    guarda.
18. O que está pronto e foi pedido em mais de um lançamento chega pronto, na comanda que não tinha o produto e na que já
    tinha, e não volta para o total a fazer. Prova: bloco 6 do cenário 141 ("dois prontos, de dois lançamentos", "na
    comanda nova, cada linha chega como estava", "um hambúrguer pronto que vai sozinho").
19. O item é o mesmo quando o app o soma: escolhas em outra ordem, nome e preço que mudaram no cadastro. Prova: bloco 6 do
    cenário 141 ("a pizza com os mesmos sabores em outra ordem").
20. O item novo que não vai para a cozinha preparar não vira cartão, não entra no número da rodada nem segura
    `status_cozinha`; a comanda só de bebida não aparece na cozinha e não fica presa na aba antiga. A bebida lançada
    junto com o prato aparece no cartão dele. Prova: bloco 12 do cenário 141; "a bebida que não vai para a cozinha
    preparar não enche a fila" e "a bebida lançada junto com o prato", nas duas telas; "o que o cadastro diz que não vai
    para a cozinha preparar" em `rodadas.test.js`.
21. A resposta de um avanço que demora não desfaz na tela o que outra estação mudou enquanto isso, com ou sem a hora no
    tempo real. Prova: "a resposta que demora", dois casos nas duas telas; "comARespostaDoBanco" em `rodadas.test.js`.

Do ajuste da revisão:

22. Com a faixa Acabou hoje aberta, muitos produtos e muitas escolhas, o botão da próxima ação continua ao alcance: fechado
    o total é uma linha por produto, o botão de abrir aparece também quando só há escolha escondida, e as colunas não ficam
    menores que 360 px. Prova: medida no Chromium em 1024 x 768, 1366 x 768, 1920 x 1080 e 390 x 844 (tabela no "Ajuste da
    revisão"); "fechado, o total é uma linha por produto", "sem produto nem escolha escondidos" e "as faixas do topo não
    escondem a fila".
23. A recusa do avanço aparece no pé da tela, à vista de quem tocou, com fechar, e só há um recado por vez. Prova: "a recusa
    do avanço fica no recado preso no pé da tela" e "um recado de cada vez", nas duas telas; medida no Chromium.
24. O item que acabaram de cancelar não reaparece como rodada nova, com a rodada avançando ou não, e a frase diz o que a
    tela mostra. Prova: "o item que acabaram de cancelar", "cancelada só uma parte", "a resposta mais nova" e "o aviso que
    se atrasa", nas duas telas; blocos 2 e 5 do cenário 141 (a resposta leva os itens, as rodadas e a hora).
25. Quem provoca a falha da conferência não faz a comanda nascer nem ficar pronta, e a cozinha avança essa comanda. Prova:
    bloco 13 do cenário 141; "na falha, a situação que veio na gravação não vale" na guarda.
26. O item que já está numa rodada continua nela, no total e na via, quando regravam a comanda com `produzivel = false`, e
    também o que se acrescenta a ele. Prova: fim do bloco 12 do cenário 141; "regravar o item com produzivel desligado",
    nas duas telas; "o que já está numa rodada continua nela" em `rodadas.test.js`.
27. Quem preparou na outra comanda não assina na que recebeu o item, e quem termina aqui só assina o fim. Prova: bloco 6 do
    cenário 141 ("e sem o nome da Bea", "só assina o fim").
28. A transferência de centenas de linhas não é recusada pelo tempo do banco. Prova: bloco 14 do cenário 141, com o limite
    de 8 segundos do Supabase; medidas no "Ajuste da revisão".

## 6. Edge cases
- **Comanda que muda de número**: o app não troca o número de uma comanda aberta. A rodada é da comanda pelo id e o
  cartão lê o número e a mesa dela, então mudar a mesa muda o cartão na hora.
- **Dois lançamentos antes de a cozinha começar**: dois cartões, cada um com a hora dele. Juntar esconderia que o segundo
  chegou depois.
- **Quantidade que desce** (cancelamento de uma parte, item que saiu na transferência): perde primeiro a rodada menos
  adiantada, e entre iguais a mais nova.
- **Item lançado na hora de fechar a conta** (sem `launched_at`): entra como rodada nova e sai do painel com o pagamento,
  como hoje.
- **Mudança que chega ao vivo sem a lista de itens**: o tempo real pode omitir a coluna grande que não mudou, e avançar
  a rodada não muda os itens. A tela junta com o que já tinha, em vez de tirar o pedido.
- **Cancelar enquanto a cozinha toca**: a rodada que ficou sem nada some, com "Este pedido saiu da comanda: Comanda 5, 2ª
  rodada. Foi cancelado ou passou para outra comanda."; a que ficou com uma parte avança com o que sobrou.
- **Comanda fechada entre ver e tocar**: "Este pedido já foi fechado ou cancelado: Comanda 5.", e a lista é relida.
- **Tela da cozinha aberta durante a migration**: ela regrava as comandas abertas com a 1ª rodada, isso chega ao vivo, e o
  cartão passa a ser por rodada sem recarregar.

## 7. Ordem segura de publicação
1. Deploy do app. Sem a migration, a cozinha funciona como antes, com o total a fazer.
2. **Antes da migration, o dono confere esta lista** (só leitura). São os produtos ativos com "Vai para a cozinha preparar"
   desligado: depois da migration eles deixam de aparecer na cozinha quando lançados sozinhos, e hoje não há tela para
   religar (resíduo 10). Prato que estiver aqui por engano precisa ser corrigido primeiro.

   ```sql
   SELECT t.nome AS restaurante, p.category AS categoria, p.name AS produto
     FROM public.products p JOIN public.tenants t ON t.id = p.tenant_id
    WHERE p.active AND NOT p.produzivel
    ORDER BY t.nome, p.category, p.name;
   ```
3. Aplicar `20270311_cozinha_por_rodada.sql` no SQL Editor, depois da `20270302` (usa `cozinha_quem_avisa`), de
   preferência fora do pico: ela acrescenta uma coluna e dois gatilhos em `pending` e escreve a 1ª rodada nas comandas
   abertas, com a tabela travada pelo tempo disso (poucas centenas de linhas).
4. Conferir só lendo: `SELECT count(*) FROM public.pending WHERE cozinha_rodadas IS NULL;` tem de dar zero, e
   `SELECT status_cozinha, count(*) FROM public.pending GROUP BY 1;` tem de dar o mesmo de antes.
5. A aba com a versão antiga continua funcionando. Para voltar atrás sem mexer no app, apagar os dois gatilhos
   (`pending_cozinha_1_so_pelo_banco` e `pending_cozinha_2_rodadas`) e pôr `cozinha_rodadas` em nulo.

## 8. Resíduos
1. **Prato pronto pode voltar à fila numa transferência**, quando não dá para saber de onde veio a unidade. Dois casos:
   - o destino já tem o mesmo produto, e alguma outra comanda (a de origem ou uma terceira) tem esse produto por fazer;
   - o destino não tem, e foram duas ou mais unidades de um produto que a origem pediu em mais de um lançamento, sobrando
     lá uma parte por fazer.

   Volta no máximo o que falta fazer nas outras comandas, e juntar a mesa inteira chega certo se nenhuma outra tiver o
   produto por fazer. Acima dos tetos da decisão 4 (uma casa com mais de 5000 linhas abertas) tudo volta para a fila.
   Correção sugerida, no território do PDV: a transferência gravar no item a comanda de onde ele veio, ou criar linha
   própria no destino em vez de somar, em `src/features/pdv/acoesTransferencia.js`.
2. **A coluna Pronto tem um cartão por rodada até a conta fechar.** O mais recente vem primeiro, então os antigos ficam
   embaixo. Se incomodar, a próxima versão pode recolher o que está pronto há mais de um tempo.
3. **Quem tem login e não tem a permissão Cozinha ainda consegue, pela API, mexer no que a cozinha vê**, porque `pending`
   aceita gravação livre de qualquer login do estabelecimento. A gravação livre é anterior a esta rodada, e nenhuma tela
   faz isso. O que ainda dá para fazer:
   - trocar um item por outro igual, de uid novo, que volta para a fila;
   - tirar o item da lista ou baixar a quantidade, e ele sai do cartão (é o TD040, que vale para a conta também);
   - trocar o uid e pôr `produzivel = false`: para o banco é um item novo que não vai para a cozinha preparar;
   - gravar um item com o mesmo `launched_at` e o mesmo conteúdo de um que está pronto em outra mesa, ou subir a quantidade
     de um que está pronto em outra mesa: ele nasce pronto, com as horas de lá, como se tivesse sido transferido. O nome
     de quem preparou não vem, então ninguém aparece assinando.

   O banco não distingue isso de uma transferência de verdade, que hoje o app faz gravando as duas comandas. Fecha quando
   a transferência for uma função do banco, como o TD036 fez com o cancelamento (é o que falta no TD040), e a gravação
   livre parar de herdar situação.
4. **`src/types/database.ts`** não tem a coluna nova (nem as tabelas das últimas migrations): é gerado do banco e está
   fora deste território. Nada no app depende dele.
5. **A mensagem do banco para cadastro desligado** fala em "avisar que um produto acabou", porque é a
   `cozinha_quem_avisa` da rodada 231. A tela troca por "Seu usuário não pode mexer nos pedidos da cozinha. Fale com o
   gerente.". Vale deixar o texto do banco geral quando aquela função for mexida.
6. **Transferência desfeita pela metade pode deixar pronto o prato que estava na fila.** Se a gravação da origem falha, o
   app devolve a quantidade antiga ao destino, e a que cai sai da rodada menos adiantada. Com um por fazer no destino e
   um pronto que chegou e voltou, fica o pronto. Depende de falha na segunda gravação. Tirar primeiro o que chegou por
   transferência resolveria este caso e estragaria o cancelamento de verdade, que deve tirar o que ainda não foi feito.
   A causa é a do resíduo 1, e a correção também.
7. **O item pronto sem `launched_at` transferido para comanda nova volta para Aguardando**: o do delivery, o lançado na
   tela de fechar a conta e o da comanda antiga. Procurar a cópia exata sem a hora do lançamento faria o contrário, que é
   pior: um pedido igual ao de outra comanda pronta nasceria pronto, sem ninguém ter preparado.
8. **O produto com escolha e o item do delivery não guardam "Vai para a cozinha preparar"**
   (`montarItemProdutoEscolhas`, em `src/features/cardapio/regras/combos.js`, e `criar_pedido_delivery`), então a bebida
   que pede sabor continua virando cartão, e já saía na via de produção. É anterior a esta rodada e está fora do
   território dela.
9. **A internet que cai no meio da transferência pode fazer chegar pronto o que falta fazer.** A gravação do destino cai
   por falta de rede e vai para a fila do aparelho, e a da origem, logo depois, grava na hora. Quando a do destino sobe, a
   origem já não tem o item, e se o destino somou a quantidade numa linha que já tinha, o banco procura o mesmo produto
   nas outras mesas: achando um pronto numa terceira, a unidade entra como pronta sem ninguém ter preparado (reproduzido
   no banco). Sem outra mesa com o produto pronto, entra em Aguardando. A correção de verdade é no PDV, em
   `src/features/pdv/acoesTransferencia.js`: a transferência gravar no item de onde ele veio, ou, quando o destino foi
   para a fila, mandar a origem também, na mesma ordem.
10. **Não há tela para religar "Vai para a cozinha preparar".** Quem grava essa resposta é só a criação em lote
    (`src/features/cardapio/desktop/NovosProdutosInline.jsx`), e antes desta rodada ela só valia para a via impressa. Com
    ela o produto some também da tela da cozinha, então marcar errado pesa mais, e corrigir depende do banco. Falta a
    chave na janela de editar produto, na rodada do cardápio. Até lá, a consulta da seção 7 mostra o que está desligado.

## Resultado do build (2026-12-22)
- 81 testes novos: 23 das regras, 45 das telas e 13 da guarda do SQL. Vistos falhando antes: o defeito, no banco sem a
  migration; o cenário 141 sem a coluna; as regras sem o arquivo; e as telas contra as versões anteriores delas (33 dos
  43 que havia na hora reprovaram; os outros dez guardam o que já funcionava). A guarda foi escrita depois da migration.
- `npm run lint` sem erro nem aviso. Suíte inteira: 633 arquivos, 10022 testes, todos passando. `npm run build` limpo.
- Cenários de banco: 2222 conferências, 0 falhas; 75 delas no cenário 141, mais a reaplicação da migration.
- Conferido por imagem em 1366 x 768, 1024 x 768 e 390 x 844, no tema escuro, com três comandas e cinco rodadas.

## Ajuste 1 da revisão (2026-12-22)
Os três pontos obrigatórios foram confirmados no banco antes de mexer; os da transferência, também com o
`acoesTransferencia.js` de verdade.

- **Prato que ninguém preparou aparecia pronto, e prato servido voltava para a fila** (crítico e importante). A busca da
  origem exigia uma linha com quantidade igual ou maior que a que entrou, e o app soma linhas. Corrigido pela decisão 6.
  A revisão sugeriu levar tudo na situação menos adiantada; fui além e reparti por unidade, porque com três prontos e um
  por fazer a mesa inteira voltaria para a fila. Na comanda que nasce a revisão sugeriu a mesma regra do destino que já
  existe; ali o app não soma, então vale a linha copiada, e o pronto não volta por causa do que falta.
- **Prova por sorteio**, além dos casos escritos: 4800 transferências sorteadas (1 a 3 lançamentos por mesa, linhas
  divididas entre rodadas, escolhas fora de ordem, produto renomeado, terceira mesa), feitas pelo código do app contra o
  banco. Em nenhuma o que faltava fazer diminuiu ou sumiu item; com a versão anterior, 600 transferências esconderam 12
  produtos por fazer. A situação ficou exata em 94 de cada 100 comparações, contra 85 antes. O resto voltou para a fila a
  mais, pelo resíduo 1 ou por duas linhas idênticas no mesmo lançamento, que o sorteio cria e o app junta no carrinho.
- **Cartão novo na fila a cada bebida** (importante). O item com `produzivel = false` não entra mais nas rodadas, no banco
  e na tela. Fora das rodadas, e não só escondido na tela, para o número da rodada não pular ("6ª rodada" sem a cozinha
  ter visto as outras) e para `status_cozinha` não esperar por ele.
- **Resposta que demora** (menor): corrigido com `comARodada`, que troca só a rodada tocada, e só se ela ainda está como
  quem tocou viu. O ajuste da revisão trocou essa função por `comARespostaDoBanco` (decisão 12).
- **Transferência desfeita e item sem `launched_at`** (menores): resíduos 6 e 7, com o motivo.
- Custo medido de novo no Postgres local: lançar continua em 2,3 ms com 50 comandas de 10 itens e 5,5 ms com 300 de 30;
  transferir dez linhas somando caiu de 49 para 21 ms.
- 16 testes novos no app (8 das regras, 6 das telas, 2 da guarda do SQL) e 16 conferências novas no cenário 141, que
  agora tem 91. Vistos falhando antes: os casos da transferência, da bebida e da resposta que demora, contra a versão
  anterior da migration e das telas; os dois da guarda foram escritos depois da migration.
- `npm run lint` sem erro nem aviso. Suíte inteira: 633 arquivos, 10038 testes, todos passando. `npm run build` limpo.
  Cenários de banco: 2238 conferências, 0 falhas, com a reaplicação da migration.

## Ajuste da revisão (2026-12-23)
A revisão independente aprovou, e a de segurança deixou oito pontos. Os oito foram reproduzidos antes de mexer, em teste, no
banco ou por medida, e nenhum foi recusado.

1. **O total espremia a fila** (A-1). Fechado, uma linha por produto, sem escolha nenhuma: a revisão aceitava até duas com "e
   mais N", e ficou sem nenhuma porque com sabores diferentes elas dobravam a altura e continuavam sem responder tudo. O
   botão aparece também quando só há escolha escondida, com o nome certo ("Ver escolhas"). As colunas têm 360 px no mínimo.
   Altura que sobra para os cartões, em px, no Chromium:

   | Tela | Caso | Antes, fechado | Depois, fechado | Depois, aberto |
   |---|---|---|---|---|
   | 1024 x 768 | 2 produtos com 12 escolhas, 3 na faixa | 45 | 311 | 311 |
   | 1024 x 768 | 12 produtos com 8 escolhas, 12 na faixa | 24, botão inalcançável | 311 | 311 |
   | 1366 x 768 | 2 produtos com 12 escolhas, 3 na faixa | 108 | 311 | 311 |
   | 1366 x 768 | 12 produtos com 8 escolhas, 12 na faixa | 24, botão inalcançável | 311 | 311 |
   | 1920 x 1080 | 2 produtos com 12 escolhas, 3 na faixa | 288 | 538 | 311 |
   | 1920 x 1080 | 12 produtos com 8 escolhas, 12 na faixa | 120 | 311 | 311 |

   Em todos o botão da próxima ação é alcançado rolando a tela (80 px em 1024 x 768 no primeiro caso). Em 390 x 844, onde a
   tela inteira já rolava, o total fechado caiu de 333 para 153 px. Nada vaza na largura.
2. **A recusa fora da vista** (A-2). Usa o recado do pé da tela, nas duas telas. No celular, tocando no sexto cartão, ela
   aparecia 1214 px acima da tela; agora fica em 736 de 844.
3. **Item cancelado voltando como rodada nova** (A-3). Decisão 12. A resposta da função leva os itens, as rodadas e a hora.
   A rodada que ficou sem nada tem frase própria, porque "Ele aparece como está agora" não era verdade para ela.
4. **A comanda que nascia pronta provocando a falha** (S-1). As casas decimais são cortadas antes de virar número, e a falha
   não aceita a situação que veio na gravação. Outras 216 combinações de campo e valor estranho, ao lançar e ao mudar, não
   derrubaram a conferência.
5. **Tirar da fila com `produzivel = false`** (B-1). Só o item novo é filtrado, no banco e na tela. O nome de quem preparou
   não acompanha o item transferido. O que continua dando para fazer está no resíduo 3.
6. **A busca que crescia ao quadrado** (B-2). Assinatura calculada uma vez por linha e os dois tetos da decisão 4. Transferir
   linhas iguais, no mesmo Postgres local:

   | Linhas | Antes | Depois |
   |---|---|---|
   | 60 iguais | 63 a 69 ms | 6 a 9 ms |
   | 60 diferentes | 7 ms | 6 ms |
   | 800 iguais | 10,6 a 11,9 s | 20 a 24 ms |
   | 800 diferentes | 470 ms | 21 a 26 ms |
   | 2000 iguais | passou de 20 s | 48 a 63 ms |
   | 2000 diferentes | 2,8 a 5,4 s | 50 a 65 ms |

   No pior caso dentro dos tetos (100 linhas contra 4990 do mesmo produto, uma hora cada) leva 1,0 s, e 1,4 s com escolhas.
   Na integração a assinatura virou um resumo curto (md5), porque o custo de cada comparação crescia com o número de
   escolhas: o revisor mediu 7,9 s com 30 escolhas por linha. Comparar 100 linhas com 4900, com 30 escolhas em cada uma,
   passou a levar 0,2 s (só a comparação; a gravação inteira não foi medida de novo).
   Fora deles, o que ainda cresce é achar as comandas, em linha reta com o que está aberto: 1,6 s com 100 mil linhas
   abertas, contra o limite de 8 s. O lançamento comum está na decisão 5. A troca não mudou o resultado: 1447 transferências
   sorteadas deram a mesma repartição na versão anterior e nesta.
7. **"Nunca o contrário"** (revisor). Reproduzido no banco e registrado no resíduo 9; o "nunca" saiu daqui e de `COZINHA.md`.
8. **`produzivel = false` sem tela para religar** (revisor). Resíduo 10, e a consulta para o dono conferir antes da migration
   na seção 7.

**Além dos pontos**, no mesmo caminho do 3: o aviso do cancelamento que chega depois da resposta devolvia o cartão à fila por
um instante, e o tempo real por Broadcast, que o projeto tem pronto e desligado, não traz a hora da mudança. Os dois casos
estão na decisão 12 e no critério 21.

**Portões**
- Contra a versão anterior (f4f350b4), 36 testes do app e da guarda do SQL reprovam, e 16 conferências do cenário 141,
  além das que ela derruba no meio da transação. São 30 testes novos no app (de 10038 para 10068) e 20 conferências novas
  no cenário 141, que agora tem 111.
- `npm run lint` sem erro nem aviso. Suíte inteira: 633 arquivos, 10068 testes, todos passando. `npm run build` limpo.
  Cenários de banco: 2258 conferências, 0 falhas, com a reaplicação da migration.
