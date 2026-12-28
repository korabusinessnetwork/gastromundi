# Rodada 252: pedir a conta pelo celular do garçom

## 1. Escopo
Quando a mesa pede a conta, o garçom anda até o caixa para avisar, e nenhuma tela diz quais mesas estão
esperando nem há quanto tempo. O que muda:

- **No celular do garçom**, na folha da comanda aberta e com itens, o botão **Pedir a conta**. Um toque avisa o
  caixa. A folha confirma no mesmo lugar ("Conta pedida às 21:14", "Bruno avisou o caixa") e o botão vira
  **Cancelar pedido de conta**. Quando o pedido termina, a linha acima do botão diz como: "Conta entregue às 21:16" ou
  "Pedido de conta cancelado às 21:16".
- **Na Frente de Caixa do computador**, a comanda que pediu a conta sai do lugar do número e vai para o começo, em
  destaque, com "Pediu a conta há 3 min" e "Bruno avisou", quem espera há mais tempo primeiro. Vale na Lista, em
  Comandas abertas, na busca e no Mapa das mesas. O cabeçalho conta ("6 comandas em aberto · 2 pediram a conta"). O
  botão **Conta entregue**, colado no cartão, tira o destaque sem fechar a comanda, e o aviso dele traz **Desfazer**.
- **O aviso** é o que já existe e some sozinho ("Comanda 7 pediu a conta."). O bipe é o que o sistema já tem, e só toca
  para quem já o tinha: quem alcança a tela Delivery, onde ele se desliga. Na tela de pagamento não aparece nem toca nada.
- **No celular do caixa e do gerente**: o mesmo destaque na aba Comandas e na Frente de Caixa aberta em tela
  estreita; a marca com a quantidade na aba Comandas, à vista de qualquer tela do celular, PDV rápido incluído; o
  aviso no alto; e Conta entregue na folha da comanda.
- **Fechar a comanda encerra o pedido sozinho** (pagar, cancelar, juntar). **Item lançado depois** não tira o
  destaque: o cartão diz "+2 itens depois do pedido".
- **No banco**: a tabela `pedidos_de_conta` e as funções `pedir_conta` e `encerrar_pedido_de_conta`, migration
  `20270312_pedir_a_conta.sql`.

## 2. Fora de escopo
- Imprimir a conta sozinho, dividir a conta por item, taxa de serviço por garçom, QR Code na mesa, Palm.
- Perguntar quantas pessoas vão dividir e a forma de pagamento (próximos passos, seção 8).
- `supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql`: fora do território escrito desta rodada (seção 8, ponto 1).
- Aplicar a migration no Supabase, backlog, notas de atualização e histórico do loop: ficam com o dono e com a
  integração.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-22, terceira das "Features da análise de 2026-12-22" (`docs/09_BACKLOG/features.md`).
- Molde: a 20270302 (rodada 231): tabela própria com leitura por RLS, gravação só por função que confere o cadastro
  e a permissão efetiva, tempo real pelo gatilho do Broadcast e pela publicação antiga, canal que só abre depois da
  primeira leitura boa.
- **Decisões tomadas aqui:**
  - **Tabela própria, e não coluna em `pending`.** Em `pending` qualquer login grava direto, e o "quem pediu"
    poderia ser escrito pelo navegador; cada gravação ali disputa a linha com o caixa que está cobrando; e a comanda
    sai de `pending` ao ser paga, levando o histórico.
  - **O encerramento automático é pela leitura, sem gatilho em `pending`.** O app só mostra o pedido cuja comanda
    ainda está na lista de comandas abertas. Um gatilho `AFTER DELETE` rodaria dentro do pagamento: um erro nele
    desfaria a saída da comanda (que é como nasce a cobrança dupla), e uma trava nele faria a venda esperar. Aqui não
    há gatilho, nem chave estrangeira, nem trava de linha em `pending`, e a guarda reprova quem puser um. A leitura
    tem outra vantagem: a comanda que volta com o mesmo id volta com o pedido. A linha que sobrou aberta é fechada
    como `comanda_fechada` pelo próximo `pedir_conta` do estabelecimento, então as abertas nunca passam da quantidade
    de comandas mais as que saíram desde o último pedido.
  - **`origem` já existe, com 'equipe' e 'cliente'**, e só 'equipe' é gravado. O pedido que um dia vier do QR Code na
    mesa entra na mesma lista, e a tela do caixa não muda.
  - **Quem pede e quem cancela: Palm ou Frente de Caixa. Quem marca Conta entregue: Frente de Caixa.** A permissão é
    a efetiva (a do funcionário, senão a do cargo na loja, senão o padrão do cargo), conferida no banco.
  - **Encerrar é pelo id do pedido, e não pelo da comanda.** O caixa com a tela atrasada, tocando num pedido que já
    foi cancelado, não encerra o que o garçom acabou de refazer.
  - **"+2 itens depois do pedido" compara com o que o banco anotou na hora** (`itens_no_pedido`, uid e quantidade), e
    não com a hora do lançamento, que é a do relógio de cada celular. A soma de unidades numa linha que já existia
    (transferência) também conta; cancelar não conta.
  - **A folha da comanda que já pediu a conta deixa de segurá-la.** A trava de edição renova enquanto a folha está
    aberta: o garçom pediria a conta, guardaria o celular, e o caixa leria "em uso por Bruno" justamente na comanda que
    o sistema mandou cobrar. Vale também depois de Conta entregue (ajuste 1), e deixa de valer quando o pedido é
    cancelado (ajuste da revisão). O que a folha ainda faz ali é excluir item, e a janela dessa ação segura a comanda
    enquanto está aberta, porque muda o total: o banco confere a senha e o item, mas não a trava.
  - **Comanda travada por outro aparelho pode pedir a conta**, porque o aviso não mexe nela.
  - **A forma de pagamento e a divisão ficaram para depois.** Caberiam sem tirar o caminho de um toque (como
    respostas opcionais depois da confirmação), mas pedem coluna e função próprias, e o problema do dono, saber quem
    espera, se resolve sem elas.
  - **O gancho mora na tela, e não num provedor.** Só duas telas têm a lista de comandas. Assim ele morre com elas na
    saída, e nada muda na abertura do app, na sessão nem na fila. O custo é não avisar o caixa que está em outra tela
    do sistema (Clientes, Relatórios); ao voltar, o destaque está lá com o tempo certo.
  - **O som é o bipe do aviso de pedido do delivery**, o único que o sistema tem, e obedece à mesma preferência deste
    computador. Só na Frente de Caixa, e só para quem já tem esse som: a preferência só muda na tela Delivery, que o
    cargo caixa e a loja sem o módulo Delivery não alcançam, e som sem ter onde desligar atrapalha mais do que ajuda
    (ajuste da revisão). Para eles, o aviso é só na tela. Nada de som foi criado, nem botão novo.
  - **O garçom não recebe aviso do pedido dos outros**: quem cobra é que precisa saber. O destaque na lista ele vê.
  - **Toque repetido não cancela, nem atende a mesa errada.** No celular o botão troca de sentido no mesmo lugar, e no
    computador o "Conta entregue" da mesa seguinte toma o lugar do anterior: por 0,8 s depois da troca o toque nele é
    ignorado.
  - **Sem registro em Atividades.** A própria tabela guarda quem pediu, quem encerrou, a hora e como terminou.

**Por que é intuitivo.** O botão diz o que a mesa acabou de falar, fica na folha que o garçom já abre, e um toque
basta. A resposta aparece no lugar do botão, com a hora. No caixa, a mesa que espera vem até quem cobra: primeira da
lista, na cor cheia do estabelecimento, com o tempo andando e o nome de quem avisou, e o botão que resolve colado
nela. Sem internet não há botão que falhe: a tela diz para ir ao caixa.

## 4. Arquivos afetados
- `supabase/migrations/20270312_pedir_a_conta.sql` (nova) e `supabase/schema.sql` (o trecho da tabela, das funções,
  da RLS e do tempo real)
- `scripts/cenarios-banco/142-pedir-a-conta.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a lista de reaplicação)
- `src/features/contaPedida/` (nova): `dados/contaPedida.js`, `regras/contaPedida.js`, `hooks/useContasPedidas.js`,
  `componentes/SeloContaPedida.jsx` e `componentes/BotaoContaEntregue.jsx`, cada um com seu `.css`. Fora de
  `desktop/` porque o celular usa as mesmas peças.
- `src/features/pdv/desktop/`: `index.jsx`, `ComandaGrid.jsx` e `.css`, `MesaMapView.jsx` e `.css`,
  `pdv/CabecalhoPdv.jsx`
- `src/pages/MobilePage.jsx`, `src/pages/mobile/hooks/useMobilePage.js` (a chamada do gancho e a trava),
  `src/pages/mobile/sheets/comanda/ContaDaComanda.jsx` e `.css` (novos), `DetalheComandaSheet.jsx`,
  `src/pages/mobile/tabs/comandas/ComandasTab.jsx` e `.css`, `src/pages/mobile/chrome/BottomNav.jsx` e `.css`
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`: a seção "Pedir a conta pelo celular do garçom" e duas linhas da tabela de
  permissões. `COMANDAS.md` não existe; a comanda está descrita no `PDV.md`.
- Testes novos: `src/lib/pedirAContaSqlGuard.test.js`, `src/features/contaPedida/regras/contaPedida.test.js`,
  `src/features/contaPedida/hooks/useContasPedidas.test.jsx`,
  `src/features/pdv/desktop/PDVView.contaPedida.test.jsx`, `src/pages/MobilePage.contaPedida.test.jsx`. Ampliados:
  `ComandaGrid.test.jsx` e `MesaMapView.test.jsx`.

## 5. Critérios de aceite
1. Garçom, caixa, gerente e admin pedem a conta com um toque; ficam o nome, a hora e o que estava na comanda, e a
   comanda não muda. Prova: bloco 1 do cenário 142; "um toque avisa o caixa, a folha confirma a hora..." em
   `MobilePage.contaPedida.test.jsx`.
2. O banco confere cadastro ativo deste estabelecimento e a permissão efetiva; desligado, sem cadastro, de outra
   loja, cargo desconhecido, mensalidade bloqueada e visitante são recusados, com frase. Prova: bloco 2 do cenário
   142; "quem pode" na guarda.
3. Ninguém grava, reescreve nem apaga o pedido direto na tabela, nem a admin, e o app não escolhe o desfecho
   "comanda fechada". Prova: bloco 3 do cenário 142; "o app só lê" na guarda.
4. Um pedido aberto por comanda: o segundo celular recebe o do primeiro. Prova: bloco 4 do cenário 142 e a prova com
   duas sessões ao mesmo tempo (seção Resultado).
5. O garçom cancela e pede de novo; Conta entregue é só de quem tem a Frente de Caixa e não fecha a comanda; a tela
   atrasada não encerra o pedido novo. Prova: bloco 4 do cenário 142; "o caixa marca Conta entregue pela folha";
   "Conta entregue tira o destaque e confirma, sem fechar a comanda" em `PDVView.contaPedida.test.jsx`.
6. Pagar, cancelar e juntar encerram o pedido sozinho, sem que nada do pedido de conta rode nem trave no pagamento.
   Prova: bloco 5 do cenário 142; "o pagamento não depende do pedido de conta" na guarda; "comanda paga tira o
   destaque sem ninguém mexer no pedido" no gancho; o pagamento com um `pedir_conta` ainda aberto em outra sessão
   (seção Resultado).
7. No computador, a comanda vai para o começo, quem espera há mais tempo primeiro, com o tempo e quem avisou, uma vez
   só e sem mudar a ordem das outras; vale para a comanda com nome e no mapa. Prova: "comanda que pediu a conta" em
   `ComandaGrid.test.jsx`; "mesa que pediu a conta" em `MesaMapView.test.jsx`; "no mapa, a mesa com duas comandas abre
   a que pediu a conta".
8. O tempo de espera anda com a tela parada. Prova: "o tempo anda sozinho com a tela parada".
9. O aviso chega uma vez por pedido, sem mexer na venda em curso; não chega para o que já estava lá ao abrir, nem para
   quem fez o pedido. O bipe é o que já existe e só toca para quem já tem som no sistema (acesso à tela Delivery),
   respeitando a preferência deste computador; para os outros, só o aviso na tela. Prova: "chegando agora, avisa de forma
   discreta...", "com os avisos sonoros desligados...", "para quem não tem a tela Delivery..." e "no meio de uma
   venda..." em `PDVView.contaPedida.test.jsx`; o critério 30.
10. Quem está cobrando não é interrompido, e vê o destaque ao voltar. Prova: "quem está cobrando outra mesa não é
    interrompido..." no PDV; "com o PDV rápido aberto..." no celular.
11. No celular do caixa e do gerente, o mesmo destaque na aba Comandas, a marca na barra e o aviso; o garçom não é
    avisado do pedido dos outros. Prova: "o destaque no celular do caixa e do gerente".
12. Item lançado depois do pedido mantém o destaque e aparece como "+2 itens depois do pedido"; cancelado e item
    antigo sem identificação não contam. Prova: "o que entrou depois do pedido" nas regras; o primeiro teste da grade.
13. Sem internet a tela manda ir ao caixa, nada vai para a fila de vendas, e nada fica marcado como pedido. Prova:
    "sem internet, no lugar do botão..." no celular; "sem internet não tenta..." e "a internet que cai no meio..." no
    gancho.
14. Sem a migration nada aparece, com ou sem internet, nenhum canal abre e nada insiste. Prova: "sem a migration" no
    PDV e no celular; "sem a tabela..." no gancho. Ressalva: o app aberto já sem internet, antes de a migration entrar,
    ainda não ouviu do banco se a tabela existe, e mostra a frase de ir ao caixa.
15. Comanda vazia, só com item cancelado, do delivery, fechada ou inexistente não têm conta para pedir, na tela e no
    banco. Prova: "não tem conta para pedir" no celular; bloco 6 do cenário 142.
16. Comanda travada por outro aparelho pode pedir; com a conta pedida, a folha aberta não segura a comanda. Prova: os
    dois testes de mesmo nome em `MobilePage.contaPedida.test.jsx`, e os critérios 21, 22 e 33.
17. Toque repetido não cancela o pedido, e dois toques em Conta entregue mandam um só, também quando o segundo vem
    depois da resposta. Prova: "toque repetido não cancela...", "dois toques em Conta entregue..." e o critério 24.
18. Um estabelecimento não pede, não encerra, não lê e não descobre a comanda do outro. Prova: bloco 7 do cenário 142.
19. Troca de login na mesma aba: a lista do login de outro estabelecimento não entra na tela, o pedido não sai com o
    login de quem entrou, e a resposta atrasada não escreve na tela dele. Prova: "troca de login na mesma aba".
20. A migration aplica duas vezes sem erro e chega aos outros aparelhos nos dois modos do tempo real. Prova: "a
    migration 20270312_pedir_a_conta aplica de novo sem erro"; bloco 8 do cenário 142.

Os critérios 21 a 27 estão na seção "Ajuste 1 da revisão", os 28 a 35, em "Ajuste da revisão", e os 36 a 38, em
"Segundo ajuste da revisão".

## 6. Edge cases
- **Conta paga no mesmo instante do pedido**: o pedido nasce sem comanda, nenhuma tela o mostra, e o próximo pedido o
  fecha.
- **Juntar comandas**: a que ficou vazia sai com o pedido dela. A que recebeu os itens continua como estava: se já
  tinha pedido a conta, mostra "+N itens depois do pedido"; se não tinha, não passa a ter.
- **Comanda paga sem internet no caixa**: o destaque sai no caixa na hora, e nos outros aparelhos quando a venda subir,
  como a própria comanda.
- **Comanda aberta sem internet que ainda não subiu**: o banco não a conhece, e a folha responde "Esta comanda não está
  mais aberta no caixa.". Para quem está sem internet, o botão nem aparece.
- **Todos os itens cancelados depois do pedido**: o destaque continua até a comanda sair ou alguém encerrar o pedido.
- **Garçom que sai do sistema logo depois**: o pedido já está no banco, com o nome dele. A resposta que chega depois
  da saída não escreve em tela nenhuma.
- **Relógio do aparelho errado**: o "há 3 min" erra junto, porque a hora do pedido é a do banco. Relógio atrasado mostra
  "Pediu a conta agora". A ordem da lista não depende do aparelho. Relógio acertado para trás não desliga botão nenhum.
- **O caixa toca em Conta entregue num pedido que o garçom acabou de cancelar** (ou o contrário): vale o que está gravado.
  A resposta do banco traz o desfecho, e a tela escreve esse, e não o que a pessoa tentou fazer: na folha do celular, na
  linha acima do botão; no computador, no aviso que some sozinho ("Comanda 7: o pedido de conta já tinha sido
  cancelado.").
- **A comanda some da lista junto com todas as outras**: pode ser o login vencido ou a mensalidade, e a folha fica aberta.
- **App aberto sem internet**: o destaque não vai na cópia guardada, e aparece quando a internet volta.
- **O cartão novo entra em cima e empurra a grade** enquanto o caixa mira outro número: o toque errado abre outra
  comanda, e não cobra nada. Se cair num "Conta entregue" que acabou de nascer ali, não vale (0,8 s).
- **Comanda com nome** ("Mesa VIP"), que não aparece na grade numerada, aparece na faixa de quem pediu a conta.

## 7. Ordem segura de publicação
1. Deploy do app. Ele funciona sem a migration: nada muda na tela.
2. Aplicar `20270312_pedir_a_conta.sql` no SQL Editor.
3. Conferir só lendo: `SELECT count(*) FROM public.pedidos_de_conta;`.
4. Os aparelhos com a versão nova já aberta passam a mostrar o botão ao recarregar ou ao voltar para o app depois de
   um minuto. A aba do caixa com a versão antiga não mostra o destaque: vale atualizar o caixa **antes** de
   contar a novidade ao salão, senão o garçom avisa e ninguém vê.

Para voltar atrás sem mexer no app: apagar as funções e a tabela. A tela percebe que a tabela não existe e volta a
ser a de antes ao recarregar. Nenhuma outra tabela é tocada.

## 8. Resíduos e próximos passos
1. **Para a integração:** acrescentar `'pedidos_de_conta'` às duas listas de
   `supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql` (o arquivo que o dono roda à mão quando ligar o Broadcast). Ficou
   fora do território escrito desta rodada. Sem isso, a tabela só continua também na publicação antiga.
2. **O Palm (página do Wi-Fi do caixa, usada pelo app Android) não tem o botão.** O que falta:
   - a página (`ponte/palm.html`) fala com a Ponte no computador do caixa, e não com o Supabase: precisa de uma rota
     nova na Ponte (como `POST /pedido`), com chave própria para o reenvio não repetir;
   - o caixa (`src/hooks/usePonteLocal.js`) busca esses pedidos e chama `pedir_conta`. O login ali é o do caixa, e o
     nome do garçom vem digitado na página: a função precisa receber em nome de quem, sem que isso vire uma porta para
     escrever o nome de outra pessoa (por exemplo, um valor próprio em `origem` e o nome guardado como informado);
   - o catálogo que o caixa manda à Ponte (`POST /snapshot`) leva as comandas abertas sem os pedidos de conta: precisa
     levá-los, para a página dizer "Conta pedida" e oferecer o cancelar;
   - a página não mostra a comanda por dentro, só o campo do número: falta decidir onde o botão mora;
   - gerar e instalar um Kora Printer novo. O app Android não muda, porque só abre a página.
   - sem internet, a Ponte é justamente quem conseguiria avisar o caixa: é a parte que mais compensa.
3. **Quantas pessoas vão dividir e como vão pagar**: respostas opcionais na folha, depois da confirmação ("Cartão",
   "Dinheiro", "Pix", "Dividir por 3"), com colunas em `pedidos_de_conta` e o caixa lendo no cartão. Combina com o
   recado de levar a maquininha.
4. **O caixa em outra tela do sistema não é avisado.** Se fizer falta, o gancho sobe para um componente ao lado do
   aviso de pedido do delivery, que já fica por cima de qualquer tela.
5. **Tempo entre pedir e receber a conta**: os dados ficam guardados (o pedido, o desfecho e a saída da comanda em
   `comandas_arquivadas`), e nenhum relatório lê ainda. A tabela não tem limpeza; cresce uma linha pequena por pedido.
6. **Defeito antigo, não tocado:** a folha da comanda aberta no celular segura a trava enquanto estiver aberta, mesmo
   sem ninguém editando, e o caixa lê "em uso". Esta rodada só solta a trava da comanda que já pediu a conta. Soltar em
   todas muda o que o dono pediu na trava ("enquanto um está com a comanda aberta, o outro não mexe",
   `memory/bugs.md`), então a decisão é dele. Correção sugerida: a folha pegar a trava só ao excluir item ou adicionar.
   Enquanto isso, o celular que recarrega o app depois de Conta entregue e abre a folha de novo volta a segurar: a
   lembrança de que a conta foi pedida é da tela aberta. A folha já lê como terminou o último pedido, e poderia soltar
   por ali; não foi feito porque ela pediria a trava e a devolveria um instante depois, a cada abertura.
7. **Desfazer é um pedido novo.** O tempo recomeça, o nome passa a ser o de quem desfez, e "+N itens depois do pedido"
   conta dali. Devolver o pedido como estava pede uma função no banco que copie a hora, o nome e os itens do pedido que
   a mesma pessoa acabou de encerrar, com índice próprio. Fica para quando fizer falta.
8. **Defeito antigo, não tocado: a releitura das comandas aceita lista vazia sem prova.** `src/app/useReleituraAoVoltar.js`
   troca a lista pelo que voltou do banco, e o banco responde vazio, sem erro, com o login vencido, a sessão de outro
   estabelecimento ou a mensalidade bloqueada (rodada 236). O salão some da tela até a próxima leitura boa. Correção
   sugerida: fazer essa leitura por `lerComSessaoConferida` (`src/features/admin/dados/leituraConferida.js`) e manter a
   lista quando ela não tiver certeza. Mexe na carga do app, então fica para uma rodada própria. Aqui, a folha do celular
   só não tira conclusão disso, com dois restos: com **uma** comanda aberta, a lista que esvazia por esse motivo ainda
   fecha a folha (o aviso continua verdadeiro, porque a comanda saiu mesmo da lista); e, se o caixa fechar as últimas
   duas ou mais comandas enquanto o celular estava fora do ar, a folha fica aberta até a pessoa fechar, sem o botão de
   pedir a conta. A lista dos pedidos de conta tem o mesmo limite, e some junto com as comandas.

## Resultado do build (2026-12-22)
20 de 20 critérios em sim. Vistos falhando antes, pelo motivo certo: no cenário 142, sem a migration, "relation
public.pedidos_de_conta does not exist"; no app, as regras e o gancho não carregavam (o módulo não existia), e 29 testes
de tela caíram porque não havia botão, destaque, aviso nem canal ao vivo (os que passavam descrevem o que continua: sem a
migration, comanda vazia e comanda do delivery). A guarda acusa seis mutantes da migration: travar a linha da comanda,
isolamento sem RESTRICTIVE, sem o cadastro ativo, encerrar sem o recorte do estabelecimento, garçom marcando Conta
entregue por padrão, e chave estrangeira para `pending`.

Testes novos: 90, e 56 conferências no cenário 142. `npm run lint` sem erro; `npm test` 635 arquivos e 10031 testes,
verde; `npm run build` limpo; `npm run cenarios-banco` 2203 conferências, 0 falhas, com a migration nova aplicando duas
vezes.

Conferido também à mão, com duas conexões no banco dos cenários (o cenário roda numa conexão só):
- com um `pedir_conta` da mesma comanda ainda sem terminar em outra conexão, apagar a comanda, que é o que o pagamento
  faz, não esperou (33 ms, com o tempo de abrir a conexão, e com o limite de espera por trava em 500 ms);
- dois celulares pedindo a mesma comanda ao mesmo tempo: os dois receberam o pedido do primeiro, e ficou uma linha só.

As telas foram conferidas por imagem, em 1280 px e em 380 px, com dados de demonstração. Isso corrigiu três coisas que
os testes não viam: o botão Pedir a conta saía com três vezes a altura, o selo quebrava em três linhas no cartão, e o
cartão mais alto esticava os números livres ao lado (por isso quem pediu a conta tem faixa própria). Migration ainda não
aplicada no Supabase.

## Ajuste 1 da revisão (2026-12-22)
A revisão independente pediu cinco correções, duas delas obrigatórias. As cinco foram confirmadas no código, com teste
falhando antes, e feitas. A migration, o cenário 142 e a guarda SQL não mudaram.

**O que mudou**
1. **A trava não volta depois de "Conta entregue"** (obrigatório). O gancho passa a lembrar as comandas que já pediram a
   conta com a tela aberta (`jaPediu`), e a folha delas não pede mais a trava: nem quando o caixa entrega pelo
   computador, nem quando entrega pela folha do próprio celular, nem ao fechar e abrir a folha de novo, nem quando o
   pedido só some da lista relida porque o tempo real estava fora do ar. A comanda que nunca pediu a conta continua
   segura enquanto a folha está aberta, como o dono pediu na trava.
2. **O segundo toque em "Conta entregue" não atende a mesa seguinte** (obrigatório). A guarda de 0,8 s que o celular já
   tinha virou o gancho `useToqueRepetido`, e no computador ela mora na `ComandaGrid`, porque o botão que toma o lugar é
   outro componente. Vale quando alguém entra ou sai da lista de quem espera, na grade, em Comandas abertas e na busca.
   Além dela, o aviso "Conta entregue, Comanda 7." ganhou **Desfazer**, que fica 8 s embaixo, no centro, sem empurrar os
   cartões, e só na lista e no mapa.
3. **A folha da comanda fechada no caixa** fecha sozinha, com um aviso (a frase mudou no ajuste seguinte, item 5). Não fecha a que acabou
   de ser lançada e ainda não chegou na lista, e outra comanda aberta com o mesmo número não toma o lugar dela.
4. **Excluir item durante a cobrança.** A janela de excluir segura a comanda enquanto está aberta. Se o caixa entrou
   antes, ela fecha, e a folha diz "O item não foi excluído, porque Caio abriu a comanda. Tente de novo quando ela for
   liberada.". O recado fica na folha, e não no aviso do alto, que a folha cobre.
5. **Sem a migration e sem internet** a folha não fala mais do recurso: o gancho guarda que o banco respondeu que a
   tabela não existe.

**Por que é intuitivo.** O engano se resolve onde aconteceu, com a palavra que todo mundo conhece (Desfazer) e um botão
grande, em vez de um caminho escondido no celular. A folha que fechou diz o motivo em uma frase, e a que não deixou
excluir diz quem entrou e o que fazer.

**Critérios novos**
21. Depois de Conta entregue, a folha aberta ou reaberta não volta a segurar a comanda, com a trava de verdade no teste.
    Prova: "depois de Conta entregue no caixa..." e "entregue com o tempo real fora do ar..." em
    `MobilePage.contaPedida.test.jsx`; "jaPediu continua valendo..." no gancho.
22. O caixa que entrega pela folha do próprio celular não barra o computador, e a comanda que nunca pediu a conta
    continua segura. Prova: "o caixa que toca em Conta entregue no próprio celular..." e "a comanda que nunca pediu...".
23. A janela de excluir item segura a comanda só enquanto está aberta; se outro aparelho entrou, ela fecha, a folha diz
    por quê e nada é cancelado. Prova: "com a conta pedida, a janela de excluir...", "se o caixa entrou antes..." e "o
    caixa que entra com a janela já aberta...".
24. Por 0,8 s depois que a lista de quem espera muda, Conta entregue não vale, na grade e em Comandas abertas; depois
    vale. Prova: "por um instante depois que a lista muda..." em `ComandaGrid.test.jsx`; "o segundo toque não tira o
    destaque da mesa seguinte..." em `PDVView.contaPedida.test.jsx`.
25. Desfazer devolve a comanda para quem espera a conta, uma vez só mesmo com toque repetido; a falha diz por quê, com
    frase de quem está no caixa, e o botão continua lá; o aviso some sozinho e não acompanha quem abre uma comanda.
    Prova: "toque errado em Conta entregue" no PDV; `AvisoContaEntregue.test.jsx`; "desfazer a entrega..." no gancho.
26. A comanda que sai do caixa fecha a folha com aviso, sem dizer que está em uso e sem pedir trava (a exceção, da lista
    que some inteira, está no critério 32). Prova: "a comanda
    cobrada com a folha aberta..." e "outra comanda aberta com o mesmo número..." no celular; "a folha da comanda que
    saiu do caixa" em `useMobilePage.test.jsx`.
27. Banco sem a tabela e internet fora: a folha é a de antes. Prova: "sem a migration e sem internet..." no celular;
    "sem a tabela, a internet que cai depois..." no gancho.

**Arquivos novos:** `src/features/contaPedida/hooks/useToqueRepetido.js` e
`src/features/contaPedida/componentes/AvisoContaEntregue.jsx`, com `.css` e teste.

**Resíduo novo:** a janela de excluir item esquecida aberta no bolso segura a comanda, como qualquer edição. O que ficou
de fora está na seção 8, pontos 6 e 7.

**Resultado.** 27 testes novos (um deles no lugar de um antigo, que não via o defeito por trocar a trava por um mock).
Vistos falhando antes pelo motivo certo: `adquirirTrava` chamada duas vezes para a mesma comanda, `encerrar` mandado
para p7 e depois p9 com dois toques, a folha da comanda cobrada ainda aberta, a janela de excluir aberta com o caixa
dentro, e `semInternet` verdadeiro num banco sem a tabela. `npm run lint` sem erro; `npm test` 636 arquivos e 10057
testes, verde; `npm run build` limpo; `npm run cenarios-banco` 2203 conferências, 0 falhas.

No Chrome, com o CSS real, em 1200 px (temas escuro e claro) e em 380 px: dois toques no mesmo ponto da tela, com o
botão da comanda seguinte já embaixo do segundo, encerraram um pedido só; Desfazer trouxe a comanda de volta. A imagem
corrigiu a largura do aviso, que passava da tela do celular. Migration ainda não aplicada no Supabase.

## Ajuste da revisão (2026-12-22)
A revisão independente aprovou a rodada, e a de segurança não achou burla nem problema no banco. Ficaram oito acertos
pequenos de tela. Os oito foram confirmados no código, cada um reproduzido com teste falhando antes, e feitos. Nenhum foi
contestado.

**O que mudou**
1. **O som só toca para quem já tinha som.** A Frente de Caixa pergunta à central de pedidos do delivery, que só existe
   para quem alcança a tela Delivery, e obedece ao mesmo botão. Sem ela, só o aviso na tela. A Frente de Caixa também
   deixou de preparar o som por conta própria no primeiro toque: a central já faz isso.
2. **A folha do celular diz como terminou o último pedido**, acima do botão. Quem está com ela aberta lê na hora, pelo
   tempo real ou pela resposta do banco. Quem abre depois lê também: ao abrir a folha, o app busca uma linha só, daquela
   comanda. Ficou fora da leitura da lista de propósito, porque ali viriam os pedidos encerrados do salão inteiro a cada
   releitura, e o computador, que não mostra isso, pagaria junto. Se a busca falhar, a folha não diz nada: nunca um
   desfecho mais antigo no lugar do último.
3. **Quem pede não é avisado do próprio pedido.** A comanda fica marcada antes da chamada e é desmarcada quando a resposta
   chega, também no erro. Se a internet cair no meio e o pedido tiver sido gravado, o aviso que chegar depois aparece, e
   é bom que apareça: a tela tinha dito que não deu certo.
4. **O aviso com Desfazer é esquecido na hora em que não há o que mostrar**, e só aparece para o pedido que o banco diz ter
   sido entregue.
5. **"Comanda 7 saiu da lista de comandas abertas."** no lugar de "foi fechada no caixa": é o que a tela sabe. Quando a
   lista inteira some de uma vez, com mais de uma comanda nela, a folha não fecha nem avisa, e continua mostrando a
   comanda como estava por último; se a lista voltar sem ela, aí fecha.
6. **Cancelar o pedido de conta devolve a trava à folha**, neste aparelho ou em outro.
7. **O relógio acertado para trás** não desliga mais os botões que esperam 0,8 s depois da troca.
8. **A trava é só a da comanda da folha**, achada pelo id. Antes era pelo número, e a comanda nova de mesmo número era
   segurada por um instante. O que a folha mostra enquanto fecha também passou a ser a dela.

**No banco, dois acréscimos na migration, que ainda não foi aplicada**, os dois por causa do ponto 2:
- o índice `pedidos_de_conta_encerrados_idx`. A tabela não tem limpeza, e a folha abre centenas de vezes por turno. Medido
  no banco dos cenários, com 60 mil pedidos e a RLS ligada: 0,9 ms com o índice, 8,2 ms sem ele, crescendo com a tabela;
- o `desfecho` na resposta das duas funções. O pedido que outro aparelho já tinha encerrado responde sem erro, e a tela
  escreveria "cancelado" no que o caixa entregou (ou "Conta entregue", com Desfazer, no que o garçom cancelou). É uma
  coluna que todo cargo do estabelecimento já lê na tabela.

**Por que é intuitivo.** A pergunta do garçom quando o botão volta é "e aí, levaram?", e a resposta está no lugar onde ele
já está olhando, com a hora. O botão continua no mesmo ponto da tela: a linha entra acima dele.

**Critérios novos**
28. O bipe não toca para quem não tem onde desligar, nem com ele desligado; o aviso na tela chega aos dois. Prova: os dois
    casos de "só o aviso na tela" em `PDVView.contaPedida.test.jsx`.
29. A folha diz como e quando terminou o último pedido, acima do botão, para quem cancelou, para quem entregou pelo
    celular, para quem estava com ela aberta e para quem abre depois, com ou sem tempo real; a linha sai quando a mesa
    pede de novo; sem internet, o que já se sabe continua à vista; se não se sabe, nada é dito. A busca é de uma linha,
    só daquela comanda, sem a lista de itens, e o computador não a faz. Prova: "a folha diz como terminou o último
    pedido" em `MobilePage.contaPedida.test.jsx`; "como terminou o último pedido da comanda da folha" no gancho; "como
    terminou o último pedido" nas regras e na guarda; "a resposta diz como o pedido terminou de verdade..." no cenário
    142; "o computador não faz essa leitura" no PDV.
30. Quem pede a conta, ou desfaz a entrega, não recebe o aviso nem o bipe do próprio pedido, mesmo com o tempo real
    chegando antes da resposta; o pedido dos outros, durante e depois, avisa. Prova: "quem desfaz não recebe o aviso..."
    no PDV; "o caixa que pede a conta pelo celular não é avisado..." no celular; "quem pede não é avisado do próprio
    pedido" no gancho, com o caso do erro.
31. A resposta que demora não deixa aviso guardado: não aparece ao voltar para a lista, nem depois que o garçom pede de
    novo e cancela, nem para o pedido que já estava cancelado. Prova: "a resposta que demora" no PDV.
32. O aviso da folha não afirma cobrança, e a lista que some inteira não fecha a folha. Prova: "a comanda cobrada com a
    folha aberta..." e "a lista inteira que some de uma vez..." no celular.
33. Cancelar devolve a trava, neste aparelho ou visto pelo tempo real; pedir de novo solta outra vez; cancelar o que o
    caixa já tinha entregado não volta a segurar. Prova: "cancelar o pedido de conta devolve a trava..." no celular;
    "cancelar devolve a comanda à trava" no gancho.
34. Relógio acertado para trás não desliga o botão. Prova: `useToqueRepetido.test.jsx`.
35. A comanda nova de mesmo número nunca é travada pela folha da que saiu. Prova: `travas()` em "outra comanda aberta com
    o mesmo número..." e em "nem quando a que saiu nunca pediu a conta...".

**Resíduo novo:** o ponto 8 da seção 8, a releitura vazia.

**Resultado.** 38 testes novos e 1 conferência nova no cenário 142. Vistos falhando antes pelo motivo certo: o bipe
tocando com os avisos desligados e sem a tela Delivery; "Conta entregue às 21:16" que não existia na folha; o aviso do
próprio pedido em quem desfez e em quem pediu; Desfazer aparecendo cinco minutos depois do toque e no pedido que o garçom
cancelou; a folha fechando com a lista inteira vazia; a folha sem trava depois de cancelar; o botão desligado com o relógio
uma hora para trás; e a trava pedida para a comanda nova (`ORDEM7B`). `npm run lint` sem erro; `npm test` 637 arquivos e
10095 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 2204 conferências, 0 falhas, com a migration aplicando
duas vezes. A folha foi conferida por imagem, em 360 px, com o CSS real. Migration ainda não aplicada no Supabase.

## Segundo ajuste da revisão (2026-12-23)
A revisão independente achou um defeito que o ajuste anterior abriu, e dois acertos pequenos. Os três foram confirmados no
código e feitos. Nenhum foi contestado. A migration, o cenário 142 e a guarda SQL não mudaram.

**O que mudou**
1. **A folha que fecha solta a comanda sempre** (obrigatório). O ajuste anterior passou a guardar na folha a última versão
   vista da comanda, e regravava essa versão sem conferir se a folha ainda era dela. Se a comanda mudasse na lista nos
   últimos instantes do fechamento, o fim do fechamento a esquecia e o efeito a devolvia: a folha sumia da tela e a
   comanda continuava segura, renovada a cada 30 s, com o caixa lendo "em uso por Bruno". Agora só regrava enquanto a
   folha é daquela comanda.
   O teste mostrou uma variante que a revisão não tinha citado, com a mesma causa e a mesma correção: tocar em outra
   comanda nesse mesmo instante abria a folha da **anterior**, e o garçom que tocou na 9 via a 7.
2. **No computador, quem toca em "Conta entregue" num pedido que o garçom acabou de cancelar** lê "Comanda 7: o pedido de
   conta já tinha sido cancelado.". Antes a mesa só saía do destaque, calada, e o caixa podia levar a conta à toa. Para
   isso, `pedirConta`, `cancelarConta`, `entregarConta` e `desfazerEntrega` devolvem também o pedido como ficou no banco.
   A frase começa pelo nome da comanda, como as outras da tela, porque comanda com nome não tem gênero certo ("da Mesa
   VIP", "do Balcão").
3. **O comentário de `quandoPediu`** tinha ficado em cima da função interna `comAHora`. Cada uma tem o seu.

**Por que é intuitivo.** A pessoa tocou num botão e a mesa sumiu: a frase diz o que houve com aquela mesa, no lugar dos
outros avisos do caixa, sem pedir nada dela.

**Critérios novos**
36. A comanda que muda na lista no fim do fechamento da folha tem a trava solta, e ela não volta a ser renovada. Prova: "no
    fim do fechamento, a trava é solta..." em `MobilePage.contaPedida.test.jsx`.
37. O toque em outra comanda, no mesmo instante, abre a folha da que foi tocada e segura só ela. Prova: "no toque em outra
    comanda, a folha que abre é a da outra..." em `MobilePage.contaPedida.test.jsx`.
38. No computador, Conta entregue num pedido que já tinha terminado de outro jeito diz como ele terminou, e não oferece
    Desfazer. Prova: "o pedido que o garçom cancelou antes do toque..." em `PDVView.contaPedida.test.jsx`; "quem toca em
    Conta entregue num pedido que já tinha terminado..." nas regras.

**Como o teste pega o instante.** Entre a tela desenhar a comanda nova e os efeitos dela rodarem não há espera que um teste
comum enxergue. A trava de mentira desta suíte ganhou `aoDesenhar`, que roda uma vez bem nesse ponto, e é ali que o teste
faz passar os 300 ms ou toca na outra comanda. Sem sorteio de tempo: na versão anterior os dois falham sempre.

**Resultado.** 3 testes novos e 1 ampliado. Vistos falhando antes pelo motivo certo: `liberarTrava` nunca chamada com a folha
fechada; a folha da Comanda 7 aberta depois do toque na 9; e nenhum aviso para o caixa que tocou no pedido cancelado.
`npm run lint` sem erro; `npm test` 637 arquivos e 10098 testes, verde; `npm run build` limpo. Sem banco: os cenários não
rodaram, porque nada do banco mudou. Migration ainda não aplicada no Supabase.

## Fecho da revisão, na integração (2026-12-23)
A revisão aprovou o segundo ajuste. Dois casos muito raros, corrigidos com teste visto falhando:
- A frase "já tinha sido cancelado" é decidida pela tela na hora em que a resposta do banco chega, e não na do toque: a mesa
  que já pediu a conta de novo não é desmentida, e quem está cobrando outra comanda não é interrompido.
- Fechar a folha do celular duas vezes no mesmo instante deixava um relógio solto, que apagava a folha aberta logo depois.

39. Prova: "a resposta atrasada de um pedido cancelado não desmente..." e "nem interrompe quem já está cobrando...", em
    `PDVView.contaPedida.test.jsx`; "fechada duas vezes, a folha não leva junto...", em `MobilePage.contaPedida.test.jsx`.
