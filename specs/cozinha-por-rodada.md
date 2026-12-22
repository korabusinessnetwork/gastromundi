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
  aparece como está agora." e vê o cartão no lugar certo.
- **O toque errado tem volta**, que não havia: "Voltar para a fila" no que está em preparo e "Voltar para o preparo" no
  que está pronto, um passo por vez.
- **Total a fazer**, no topo: a soma por produto do que está na fila e em preparo de todas as comandas, o maior
  primeiro, com quantos de cada escolha embaixo.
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
   a gravação, porque recusar derrubaria o lançamento. O segundo confere as rodadas com os itens. Qualquer falha dele é
   engolida: a comanda é gravada como veio, a próxima gravação confere de novo, e até lá a tela mostra em Aguardando o
   que nenhuma rodada tem, com um botão que funciona (a função do banco confere antes de avançar).
5. **Custo no lançamento**: medido no Postgres local, de 0,7 ms para 2,2 ms com 50 comandas abertas de 10 itens, e de
   1,2 ms para 7 ms no extremo de 300 comandas de 30 itens. A primeira versão levava 22 ms, quase tudo a compilação da
   consulta (JIT); os gatilhos rodam com `jit = off`.
6. **Item transferido leva a situação dele.** A transferência copia o item com uid novo e o mesmo `launched_at`, e grava
   o destino antes da origem: o gatilho acha a cópia exata na outra comanda aberta do mesmo estabelecimento e herda a
   situação e as horas. Quando o destino já tinha o produto, o app só soma na quantidade, sem dizer de onde veio: o que
   entrou vira rodada própria com a situação **menos adiantada** entre as outras comandas com aquele produto e aquela
   escolha. Assim nada que falta fazer fica escondido; o preço é um prato pronto poder reaparecer na fila (resíduo 1).
7. **`status_cozinha`, `em_preparo_em` e `pronto_em` viram o resumo**, a rodada menos adiantada. Quem os lê, procurado em
   todo o repositório: `src/features/cozinha`, a lista de colunas em `src/app/CoordenacaoDaCarga.jsx` (só carrega, nada
   usa) e a cópia em `comandas_arquivadas`. O Palm, a Ponte (`ponte/`), o Kora Printer (`printer/`), o Jarvas e o
   delivery não leem. A aba com a versão antiga grava `status_cozinha` direto: o gatilho leva as rodadas que estavam
   atrás para a mesma situação, com a mesma permissão, e a comanda pronta que ganhou item volta a Aguardando nela também.
8. **O total soma por produto, com as escolhas embaixo.** "6 Pizza grande" e, dentro, "4 Calabresa", "2 Marguerita".
   Uma linha por combinação espalharia o mesmo produto pela lista e esconderia o número que se pergunta em voz alta;
   somar sem dizer a escolha não deixaria ninguém começar. Combo é linha própria, pelo id do combo: o item do combo
   lançado na casa tem o id do produto principal e somaria errado com ele. No pedido do delivery a escolha só existe no
   texto do item, junto do que o cliente digitou, e vai o texto inteiro. A observação digitada na casa não entra na soma,
   só no cartão. Produto com "Vai para a cozinha preparar" desligado no cadastro fica fora, como na via de produção.
9. **Uma ordem só para as duas telas**: na fila e no preparo o mais antigo primeiro; em Pronto, o mais recente, que é o
   que se desfaz quando o toque foi errado. O computador ordenava tudo pela abertura da comanda.
10. **Lista vazia só vale com prova.** O gancho lê com `lerComSessaoConferida` quando volta vazio (lição da rodada 236):
    com a sessão vencida, a cozinha cheia veria a tela de "nenhum pedido".
11. **Quem saiu não deixa registro no nome de quem entrou**: depois da resposta do banco, o registro de atividade e o
    evento do Jarvas só saem com `aindaComQuemPediu()` (lição da rodada 235). Voltar um passo não emite evento.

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
   sem olhar outro estabelecimento. Prova: bloco 6 do cenário 141.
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
- **Comanda fechada entre ver e tocar**: "Este pedido já foi fechado ou cancelado: Comanda 5.", e a lista é relida.
- **Tela da cozinha aberta durante a migration**: ela regrava as comandas abertas com a 1ª rodada, isso chega ao vivo, e o
  cartão passa a ser por rodada sem recarregar.

## 7. Ordem segura de publicação
1. Deploy do app. Sem a migration, a cozinha funciona como antes, com o total a fazer.
2. Aplicar `20270311_cozinha_por_rodada.sql` no SQL Editor, depois da `20270302` (usa `cozinha_quem_avisa`), de
   preferência fora do pico: ela acrescenta uma coluna e dois gatilhos em `pending` e escreve a 1ª rodada nas comandas
   abertas, com a tabela travada pelo tempo disso (poucas centenas de linhas).
3. Conferir só lendo: `SELECT count(*) FROM public.pending WHERE cozinha_rodadas IS NULL;` tem de dar zero, e
   `SELECT status_cozinha, count(*) FROM public.pending GROUP BY 1;` tem de dar o mesmo de antes.
4. A aba com a versão antiga continua funcionando. Para voltar atrás sem mexer no app, apagar os dois gatilhos
   (`pending_cozinha_1_so_pelo_banco` e `pending_cozinha_2_rodadas`) e pôr `cozinha_rodadas` em nulo.

## 8. Resíduos
1. **Prato pronto pode voltar à fila numa transferência.** Só quando o destino já tem o mesmo produto e uma terceira
   comanda tem o mesmo produto ainda por fazer: o app soma na quantidade sem dizer a origem. Correção sugerida, no
   território do PDV: a transferência gravar no item a comanda de onde ele veio (ou criar linha própria no destino, em
   vez de somar), em `src/features/pdv/acoesTransferencia.js`.
2. **A coluna Pronto tem um cartão por rodada até a conta fechar.** O mais recente vem primeiro, então os antigos ficam
   embaixo. Se incomodar, a próxima versão pode recolher o que está pronto há mais de um tempo.
3. **Quem tem login e não tem a permissão Cozinha ainda consegue, pela API, trocar um item da comanda por outro igual**
   (uid novo), que volta para a fila. É a gravação livre de `pending`, anterior a esta rodada; nenhuma tela faz isso.
4. **`src/types/database.ts`** não tem a coluna nova (nem as tabelas das últimas migrations): é gerado do banco e está
   fora deste território. Nada no app depende dele.
5. **A mensagem do banco para cadastro desligado** fala em "avisar que um produto acabou", porque é a
   `cozinha_quem_avisa` da rodada 231. A tela troca por "Seu usuário não pode mexer nos pedidos da cozinha. Fale com o
   gerente.". Vale deixar o texto do banco geral quando aquela função for mexida.

## Resultado do build (2026-12-22)
- 81 testes novos: 23 das regras, 45 das telas e 13 da guarda do SQL. Vistos falhando antes: o defeito, no banco sem a
  migration; o cenário 141 sem a coluna; as regras sem o arquivo; e as telas contra as versões anteriores delas (33 dos
  43 que havia na hora reprovaram; os outros dez guardam o que já funcionava). A guarda foi escrita depois da migration.
- `npm run lint` sem erro nem aviso. Suíte inteira: 633 arquivos, 10022 testes, todos passando. `npm run build` limpo.
- Cenários de banco: 2222 conferências, 0 falhas; 75 delas no cenário 141, mais a reaplicação da migration.
- Conferido por imagem em 1366 x 768, 1024 x 768 e 390 x 844, no tema escuro, com três comandas e cinco rodadas.
