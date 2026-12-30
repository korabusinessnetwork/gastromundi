# Rodada 320: o cliente pede pela mesa, e a equipe confere antes de lançar

Nasceu como rodada 310. Outra sessão ficou com os números 310 a 319, e esta passou a se chamar 320; os números de migration (20270501) e
de cenário (190) continuam os mesmos.

## 1. Escopo
Na página do QR Code da mesa (rodada 301) o cliente vê o cardápio, mas para pedir ainda precisa do garçom com o bloco na mão. O
que muda:

- **A chave**, no painel QR Code na mesa e no celular da gestão: "Deixar o cliente pedir pelo celular". Nasce desligada, é
  separada de ligar o QR Code e vale na hora. Desligada, a página do cliente é exatamente a de antes.
- **A página do cliente**, com a chave ligada: cada item à venda ganha **Adicionar**, que vira a quantidade ali mesmo; uma barra
  em cima dos dois botões, "Ver pedido (3)", com o total; e a folha do pedido, com a quantidade, uma observação por item, o
  total só do que ele está escolhendo e o botão **Mandar para o garçom**, logo abaixo da frase "Alguém da equipe confere antes
  de ir para a cozinha.". Depois, a barra e a folha contam em que pé está o pedido dele: enviado às 20:14, anotado, "O garçom
  vai falar com você", ou ninguém respondeu.
- **A equipe** vê a mesa na mesma faixa de quem chamou (Lista, Mapa, Comandas abertas e aba Comandas do celular), "Mesa 5, Fez um
  pedido há 3 min", com o aviso e o som de hoje. **Ver pedido** mostra os itens e as observações. **Pôr na comanda** leva à
  comanda com os itens no carrinho, por lançar, e o Lançar pedido de sempre faz o resto. **Não vou lançar** pergunta antes e
  avisa o cliente.
- **No banco**, migration `20270501_pedido_da_mesa.sql`: uma tabela, uma coluna, duas funções abertas para o visitante e quatro da
  equipe.

## 2. Fora de escopo
- Pedido que vai direto para a cozinha, sem conferência (decisão tomada antes da rodada).
- O cliente ver a comanda, os itens já lançados ou o total da conta (decisão 062), e pagar pela página.
- O cliente escolher as opções do produto (sabor, ponto, tamanho): o garçom pergunta.
- O cliente cancelar ou mudar o que já mandou.
- A página do Wi-Fi do caixa (Palm da Ponte), como na rodada 301.
- Notas de atualização, backlog, manual do sistema, histórico do loop e a aplicação da migration: integração e dono.

## 3. Decisões
- **O pedido é um rascunho em tabela própria** (`pedidos_da_mesa`). Quem grava a comanda continua sendo só o Lançar pedido: nenhum
  gatilho, nenhuma chave estrangeira e nenhuma função daqui escreve em `pending`.
- **Anotado é um fato, e não um toque.** O item do carrinho leva o campo `pedidoDaMesa`, com o id do pedido, e ele vai junto para a
  comanda. O pedido conta como anotado quando essa marca aparece numa comanda gravada, aberta (`pending`) ou que já saiu
  (`comandas_arquivadas`, onde o gatilho da 20261217 guarda toda comanda paga ou cancelada). O app olha a mesma marca nas
  comandas da tela, e tira o pedido da faixa antes de qualquer resposta. O aviso ao banco é só para o cliente saber logo: se
  o aparelho que lançou cai antes, qualquer outro da equipe avisa por ele, e as funções passam a limpo sozinhas.
- **Um aparelho de cada vez.** `pegar_pedido_da_mesa` dá o pedido a um aparelho, com a mesa travada, ao pôr no carrinho e **outra vez
  ao lançar**. Por um minuto ninguém toma o lugar, que é a folga para a comanda ser gravada. Passado isso, outro pega lendo
  "Ana pegou este pedido às 20:15 e ainda não lançou". Preferi isso a uma trava com renovação: quem desistiu, saiu ou ficou
  sem bateria não prende o pedido nem precisa avisar.
- **Conferir ao lançar entra na frente das ações da tela, sem mexer dentro delas** (`useLancarConferindo`): Lançar pedido, Finalizar
  comanda e o Lançar e sair do PR 340, quando existir. Sem item de pedido da mesa no carrinho não há ida nenhuma ao banco.
- **Sem internet na hora de lançar, segue, se a marca não está em nenhuma comanda da tela.** O pedido foi pego com internet, e
  travar a venda seria pior. Quem quiser pegá-lo depois lê quem está com ele. A marca que o tempo real já trouxe vale antes de
  qualquer resposta do banco (Ajuste 1). O caso extremo está no resíduo 1.
- **O preço é o do Lançar pedido**, do catálogo daquele instante. O banco grava nome e preço no envio só para mostrar. Se o preço
  mudou depois de o cardápio abrir, o cliente lê o total de verdade assim que manda.
- **O que se pode pedir é o que está à vista, por construção.** O corpo da `cardapio_do_salao` saiu para `itens_do_salao`, igual linha a
  linha (a guarda compara com a 20270421), e a página e a conferência do pedido leem dali. O cliente manda uma referência
  ("p12" ou "c" e o id do combo) que só existe no que está à venda, a quantidade e a observação.
- **O envio leva um número sorteado antes de sair.** A resposta pode se perder depois de o banco gravar. Repetir manda o mesmo número
  e o banco devolve o que já tem. A frase não diz que foi nem que não foi: "não deu para saber se o pedido chegou. Toque de
  novo: ele não vai em dobro.". Se ele mexeu na sacola nesse meio tempo, o que foi sai dela e o que pôs a mais fica, com o aviso.
- **A chave do aparelho do cliente** são 128 bits sorteados no celular dele, uma por mesa. O banco guarda só a impressão (sha256,
  com a loja junto).
- **As duas recusas de limite respondem igual** ("espere"), sem dizer o motivo. Isso não esconde a mesa: o limite da origem é bem
  maior que o da mesa, e quem insiste deduz quantos pedidos esperam (resíduo 4). Os itens e quem mandou ninguém vê: a chave errada
  devolve lista vazia, haja ou não pedido de outra pessoa.
- **Limites:** oito pedidos à espera por mesa (cada pessoa da mesa pode mandar o seu), 40 em dez minutos por origem de rede ou duas
  vezes o número de mesas, contados à parte dos chamados, 20 itens diferentes, 20 de cada um, 120 letras de observação, o
  tamanho que o carrinho da Frente de Caixa já aceita.
- **O produto que na grade abre a janela de escolhas espera ela aqui também**, obrigatória ou não: é a mesma regra do toque na grade, e o
  cliente pode ter escrito "com bacon". O item só entra no carrinho depois da escolha, e o Lançar pedido espera, porque a
  marca dos outros itens faria o pedido contar como anotado sem ele. Com mais de um, escolhe-se um de cada vez ou todos iguais.
- **O que saiu da venda** entre o envio e o carrinho fica de fora, com o nome e o motivo, para a pessoa avisar a mesa.
- **O número da comanda nova é perguntado**, com o da mesa já escrito quando está livre: há salão com comanda de papel numerada. O
  número de uma comanda aberta em outra mesa também serve, com o aviso de para onde os itens vão.
- **O pedido na mão tem um dono só** (`naMao`, em `usePedidoDaMesa`): de qual pedido são os itens, o que veio dele e quanto, o que falta
  escolher, para qual comanda e em qual entrada. Quando ele deixa de valer, tudo deixa junto (Ajuste da revisão).
- **No celular do garçom** o carrinho é um só. Com itens nele, ou com espera guardada, a tela pede para resolver antes: as linhas de duas
  mesas se juntariam, e na espera a marca se perderia.
- **O combo que veio da mesa entra pelo celular**, embora a grade de lá ainda não o venda: o item é montado pela mesma função do
  computador, e as escolhas usam a folha do celular.
- **Os pedidos entram na faixa como mais um motivo de chamado.** O aviso, o som, o Mapa, a contagem do cabeçalho e a marca da aba Comandas
  vieram de graça, e a leitura ao vivo passou a ser um gancho só para os dois (`useAoVivoDaMesa`).

**Por que é intuitivo.** O cliente toca em Adicionar ao lado do que quer, vê a quantidade ali, e o único botão que manda diz para quem
vai e o que acontece antes da cozinha. Não há cadastro, passo nem conta. Para a equipe, nada de tela nova: a mesa aparece onde
as mesas já aparecem, o pedido é uma lista com a quantidade na frente, e o botão leva ao carrinho que ela usa o dia inteiro. O
que falta resolver está escrito, com o botão ao lado, e some quando é resolvido. Para o dono, uma chave, com a prévia ao lado
mostrando o botão que o cliente vai ver.

## 4. Arquivos
- Banco: `supabase/migrations/20270501_pedido_da_mesa.sql` (nova), `supabase/schema.sql` (os trechos das mesas),
  `supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql` (a tabela nas duas listas), `scripts/cenarios-banco/190-pedido-da-mesa.sql` (novo),
  a lista de `rodar.sh`, e o bloco 8 do `181-qr-code-na-mesa.sql` (não conta as funções desta rodada).
- `src/features/qrNaMesa/`: `regras/pedidoDaMesa.js` e `regras/sacolaDaMesa.js` (novos), `regras/chamados.js`; `dados/pedidosDaMesa.js` e
  `dados/sacolaGuardada.js` (novos), `dados/mesaPublica.js`, `dados/configuracao.js`; `hooks/useAoVivoDaMesa.js`,
  `hooks/usePedidoDaMesa.js`, `hooks/useLancarConferindo.js`, `hooks/usePdvComPedidoDaMesa.js` e
  `hooks/useCelularComPedidoDaMesa.js` (novos), `hooks/useChamadosDaMesa.js`, `hooks/useQrNaMesa.js`; `componentes/PedidoDaMesa.jsx`,
  `FolhaDoPedidoDaMesa.jsx`, `PedidoPorLancar.jsx` e `QuantidadeDoItem.jsx` (novos), `CardapioDaMesa.jsx`, `MesasChamando.jsx`;
  `desktop/PedidoDaMesaNoPdv.jsx` (novo) e `QrNaMesaPainel.jsx`.
- `src/pages/mesa/`: `useMeuPedido.js`, `BarraDoPedido.jsx` e `FolhaDoPedido.jsx` (novos), `MesaPage.jsx`, `BotoesDaMesa.jsx`, `useMesaPublica.js`.
- `src/pages/mobile/`: `tabs/comandas/ComandasTab.jsx` (passa o Ver pedido), `modulos/configuracoes/CartaoQrNaMesa.jsx` e
  `sheets/lancamento/CarrinhoSheet.jsx` (mostra a observação do item).
- Ligação nas telas que o PR 340 também muda: `src/features/pdv/desktop/index.jsx` e `src/pages/MobilePage.jsx` (seção 7).
  `src/features/pdv/desktop/MesaMapView.jsx`: o texto curto do cartão.
- Guardas: `src/lib/pedidoDaMesaSqlGuard.test.js` (nova) e `src/lib/qrCodeNaMesaSqlGuard.test.js` (acompanha o corpo extraído e as duas
  funções a mais).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`: a seção O cliente pede pela mesa e duas linhas de permissões.

## 5. Critérios de aceite
1. A chave nasce desligada, separada do QR Code; só a gestão ativa liga, com a mensalidade em dia e o módulo no plano; salvar as
   categorias, também pelo app de antes, não mexe nela. Prova: bloco 1 do cenário 190; "deixar o cliente pedir pelo celular" em
   `QrNaMesaPainel.test.jsx`; "a chave do pedido pelo celular também está aqui" em `CartaoQrNaMesa.test.jsx`.
2. Desligada, a resposta pública tem as mesmas chaves, os mesmos itens e a mesma ordem de antes, e a página nada a mais. Prova: bloco 1;
   "o cardápio é um só" na guarda; "com o pedido pelo celular desligado" em `MesaPage.pedido.test.jsx`; o cenário 181 inteiro.
3. Ligada, cada item à venda tem a referência dele, o que acabou não tem, e o que pede opção obrigatória avisa que o garçom pergunta.
   Prova: bloco 2; "o botão vira a quantidade ali mesmo..." em `MesaPage.pedido.test.jsx`.
4. Só entra o que está à vista, com o nome e o preço do banco e a observação limpa; o que não se pode pedir responde igual, seja
   qual for o motivo, e nada entra pela metade. Prova: bloco 3.
5. O mesmo envio repetido não cria outro pedido, também no mesmo instante; a resposta perdida não perde nem dobra, e a página se corrige
   sozinha. Prova: blocos 3 e 8; "a internet caiu no meio..." e "a resposta se perdeu..." em `MesaPage.pedido.test.jsx`;
   `sacolaDaMesa.test.js`; a prova de ponta a ponta (seção Resultado).
6. Caixa fechado, chave desligada, limite da mesa, limite da origem e tamanho recusam, e as duas recusas de limite são idênticas.
   Prova: bloco 3.
7. O cliente só vê o que mandou deste aparelho e desta mesa, sem comanda, nome de gente nem id além da referência do cardápio que ele
   mesmo mandou; a chave errada recebe lista vazia.
   Prova: bloco 4; "a resposta tem só estas chaves" na guarda.
8. O estado do cliente acompanha a comanda: enviado com a hora, anotado, recusado e vencido. Prova: blocos 4 a 7; "acompanhar" em
   `MesaPage.pedido.test.jsx`.
9. Recarregar não perde o que ele escolheu, e no dia seguinte ele começa do zero. Prova: "recarregar não perde..." e "quem senta no dia
   seguinte..." em `MesaPage.pedido.test.jsx`; "guardada no celular" em `sacolaDaMesa.test.js`.
10. A mesa que mandou pedido aparece na faixa, no Mapa, em Comandas abertas e no celular, com o tempo, o aviso e o som de hoje, na mesma
    fila dos chamados. Alguém pegar não toca o som outra vez. Prova: "os pedidos das mesas ao vivo" em `useChamadosDaMesa.test.jsx`;
    `PDVView.pedidoDaMesa.test.jsx`; `MobilePage.pedidoDaMesa.test.jsx`.
11. Pôr na comanda leva os itens ao carrinho, por lançar, com a marca, a observação e o preço de agora: direto com uma comanda, escolhendo
    com mais de uma ou na dúvida, e abrindo outra pelo caminho de sempre com a mesa preenchida. Prova: as três situações em
    `PDVView.pedidoDaMesa.test.jsx` e duas em `MobilePage.pedidoDaMesa.test.jsx`; "a comanda certa" em `pedidoDaMesa.test.js`.
12. O item que pede opção só entra depois da escolha, e nem o Lançar pedido nem o Finalizar comanda passam sem ela; o que saiu da venda
    fica de fora com aviso. Prova: "o que pede opção...", "todas iguais...", "o que saiu da venda..." nos dois arquivos de tela.
13. Nem duas vezes: dois toques no mesmo instante dão o pedido a um só; quem perdeu a vez, ou chega depois de lançado, não grava, os
    itens saem do carrinho e a tela diz em qual comanda estão. Vale para Lançar, Finalizar e Lançar e sair. Prova: blocos 5 e 8;
    "nem duas vezes" em `PDVView.pedidoDaMesa.test.jsx`; `usePdvComPedidoDaMesa.test.jsx`.
14. Nem nenhuma: voltar, limpar o carrinho, cancelar a janela da mesa, fechar o app ou a gravação falhar deixam o pedido na faixa. Prova:
    "nem nenhuma" em `PDVView.pedidoDaMesa.test.jsx`; "limpar o carrinho desiste..." em `MobilePage.pedidoDaMesa.test.jsx`; "o
    lançamento que falhou..." em `useChamadosDaMesa.test.jsx`.
15. A marca vale na comanda aberta, paga, cancelada e transferida, e só na loja dela; quem lançou e caiu antes de avisar não deixa o
    pedido aberto. Prova: bloco 7; "a marca numa comanda o tira na hora..." em `useChamadosDaMesa.test.jsx`.
16. Não vou lançar pergunta, diz o que o cliente vai ler e o tira de todos; o que outro aparelho acabou de pegar, ou já está na comanda, não
    é recusado. Prova: blocos 5 e 6; "não vou lançar" em `PDVView.pedidoDaMesa.test.jsx`.
17. Resolve quem tira pedidos ou tem a Frente de Caixa, com o cadastro ativo e a mensalidade em dia; outra loja não vê nem alcança.
    Prova: bloco 5.
18. O visitante alcança duas funções a mais e nenhuma tabela; o que ele escreve nunca vira HTML nem comando de impressora. Prova: bloco 9;
    "o que fica aberto para o visitante" na guarda; "o texto de quem pede nunca vira HTML" em `MesaPage.pedido.test.jsx`.
19. Nada roda na venda: sem gatilho nem chave estrangeira, nenhuma função grava na comanda, e gravar nela não espera um pedido aberto em
    outra conexão. Prova: blocos 8 e 9; "a equipe e a comanda" na guarda.
20. O que tem mais de três dias sai da tabela, só do estabelecimento de quem mandou. Prova: bloco 10.
21. Sem a migration, a Frente de Caixa, o celular, o painel e a página são os de sempre, e nenhum canal novo abre. Prova: "banco sem a
    migration do pedido" em `useChamadosDaMesa.test.jsx` e em `QrNaMesaPainel.test.jsx`.
22. A migration aplica duas vezes. Prova: o fim do `rodar.sh`.

## 6. Edge cases
- **Aba da equipe aberta na versão antiga:** ela não assina a tabela nova, não mostra o pedido e não quebra. No canal único do Broadcast,
  o evento de tabela que ela não conhece é ignorado. Por isso os aparelhos são atualizados antes de o dono ligar a chave.
- **Página do cliente aberta na versão antiga, ou de antes de ligar a chave:** o cardápio é relido a cada cinco minutos, e o Adicionar aparece
  sozinho na versão nova; na antiga, as chaves a mais são ignoradas.
- **O dono desliga a chave no meio:** o que já foi mandado segue até o fim, e o cliente continua lendo o estado dele. O que ele estava
  escolhendo sai da tela, com a frase.
- **Várias pessoas da mesa mandando:** cada uma acompanha o seu; a equipe vê um cartão por pedido, com a mesa contada uma vez.
- **Mesa excluída com pedido aberto:** o pedido sai junto, e a página diz que o QR Code não vale mais.
- **Dois aparelhos com o mesmo login:** quem segura o pedido é o aparelho, e não a pessoa.
- **O app fechou com os itens no carrinho:** o pedido está na faixa, e o mesmo aparelho pega de novo na hora.
- **Transferir ou cancelar itens depois de lançar:** o pedido continua anotado. O cliente lê "Se faltou alguma coisa, chame o garçom.".
- **A pessoa tirou do carrinho tudo o que era do pedido e lançou outra coisa:** nada dele foi para a comanda, e ele continua na faixa.
- **Pedido de duas horas sem ninguém:** sai da lista da equipe, e o cliente lê que ninguém respondeu e que ele não foi feito. Quem já
  estava com ele no carrinho termina.
- **Recusado em outro aparelho com os itens no carrinho daqui:** este descobre ao lançar. Os itens saem, com o motivo.
- **"Não vou lançar" e outro aparelho sem internet lançou depois:** vale a comanda, e o cliente passa a ler anotado.
- **Relógio do computador da equipe errado:** a espera conta de quando o pedido chegou ali, como no chamado, e não recomeça quando alguém pega.
- **Tela baixa (360 x 380, teclado aberto) com a barra, o garçom e a conta pedidos:** o que aconteceu fica escrito só nos botões, e o produto
  achado na busca cabe inteiro, com o Adicionar ao lado (157 px livres, medidos no Chromium).

## 7. Ordem segura de publicação
1. Deploy do app. Sem a migration nada muda para ninguém: o painel não oferece a chave.
2. Aplicar `20270501_pedido_da_mesa.sql` no SQL Editor. Ela acrescenta uma coluna com valor padrão em `mesa_qr_config` e troca
   `cardapio_do_salao` e `mesa_publica` por versões com a mesma resposta. Precisa da 20270421, já aplicada.
3. Conferir só lendo: `SELECT count(*) FROM public.mesa_qr_config WHERE aceita_pedidos;` (zero) e
   `SELECT has_table_privilege('anon', 'public.pedidos_da_mesa', 'SELECT');` (falso).
4. Atualizar os aparelhos do salão **antes** de o dono ligar a chave: a aba antiga não mostra o pedido.
5. Só então ligar, de preferência começando com um cardápio curto no QR Code.

Para parar tudo sem mexer em código: desligar no painel, ou `UPDATE public.mesa_qr_config SET aceita_pedidos = false`.

**Junção com o PR 340.** Ele muda `usePdv`, `index.jsx`, `MobilePage.jsx` e `useMobilePage.js`. Desta rodada, nesses arquivos: em `index.jsx`,
dois imports, a linha `const tela = usePdvComPedidoDaMesa(usePdv({ notify }))`, o `onVerPedido` no `MesasChamando` e o
`<PedidoDaMesaNoPdv />`; em `MobilePage.jsx`, dois imports, a linha `const tela = useCelularComPedidoDaMesa(useMobilePage())`, o
`onVerPedido` da aba Comandas e o `<PedidoDaMesa />`. O único conflito é a linha do `const tela` de `index.jsx`, e a junção é
`usePdvComPedidoDaMesa(usePdv({ notify, registrarGuardaDeSaida: doLayout?.registrarGuardaDeSaida }))`. O "Lançar e sair" dele já passa
pela conferência, sem mudança (`usePdvComPedidoDaMesa.test.jsx`).

## 8. Resíduos e próximos passos
1. **Dois aparelhos que não se veem ainda podem lançar os dois.** A conferência tem duas provas: a resposta do banco, e a marca nas
   comandas que este aparelho já recebeu. Só quando faltam as duas o pedido entra em duas comandas (ou duas vezes na mesma):
   - quem pegou ficou sem internet e lançou para a fila do aparelho; mais de um minuto depois outra pessoa, com internet, lê "Ana
     pegou às 20:15, falta lançar", e lança assim mesmo. Este tem aviso;
   - o contrário: a outra pessoa lançou, e o aparelho de quem pegou primeiro não tem a comanda dela na tela e também não consegue
     perguntar ao banco. Ou ela ainda não chegou (caiu a internet, ou só o tempo real), ou chegou, foi paga e já saiu da lista. Este
     não tem aviso.
   Impedir de vez pediria travar o lançamento sem internet, ou o banco recusar a marca repetida ao gravar a comanda, o que muda a
   forma como a comanda é gravada. Fica para o dono decidir.
2. **O item somado pela grade** a um que veio da mesa entra na mesma linha, com a observação do cliente, como já acontece com qualquer item
   com observação: quem lança lê a linha antes. Se o pedido sai do carrinho, o que passa do que veio dele fica, sem a observação.
   **Fechado na rodada 340** (`specs/pedido-da-mesa-linha-separada.md`): o dono decidiu separar em outra linha, sem a observação, nas duas telas.
3. **O cliente cancelar o pedido** antes de alguém pegar, e **escolher as opções** do produto, são os próximos passos naturais.
4. **Quem tem a foto do QR Code** pode encher a mesa com oito pedidos falsos, e os de verdade esperam até alguém tocar em Não vou lançar. É
   o mesmo risco do chamado; trocar o QR Code da mesa ou desligar a chave resolve. Fazendo isso ele também **deduz quantos pedidos
   daquela mesa esperavam** (oito menos os que entraram antes da recusa); não vê os itens nem quem mandou. Esconder também isso pede um
   limite por aparelho e origem na mesma mesa, menor que o da mesa, e atrapalharia a família no mesmo Wi-Fi. Fica para o dono decidir.
   O que ele acumula na mesa (vencido, recusado) já não pesa em ninguém.
5. **Um canal ao vivo a mais por aparelho** no modo antigo do tempo real, como na rodada 301. Com o Broadcast ligado não há custo.
6. **O celular do garçom sem combo na grade** (memory/bugs.md) continua: o combo só entra por aqui.
7. **O Palm do Wi-Fi do caixa** (página da Ponte) não mostra os pedidos.
8. **O cabeçalho da comanda em 960 px** corta o Cancelar comanda, já antes desta rodada. **Com escolhas por fazer, a linha do carrinho ainda
   fica cortada ou some** em janela com perto de 600 px de altura ou com menos de 800 de largura, e em 960x657 enquanto o aviso do que
   ficou de fora está aberto (até o toque em Entendi). O Lançar pedido e o Finalizar comanda continuam inteiros em todas, e a linha volta
   quando as escolhas acabam.
9. **O manual do sistema** precisa contar: como ligar a chave (Configurações, Mesas, QR Code na mesa), o que o cliente vê, e "Quando a mesa
   manda um pedido" em Vendas e no Celular (Ver pedido, Pôr na comanda, escolher a opção, Não vou lançar).

## Ajuste 1 da revisão (2026-12-25)
Os dois obrigatórios e os seis menores foram reproduzidos antes de corrigir, e nenhum foi contestado.

1. **A prova que já está na tela** (obrigatório). `conferirAntesDeLancar` procura a marca do pedido nas comandas de agora antes de ir ao banco,
   e outra vez quando a resposta falha ou passa dos cinco segundos. Com a marca numa comanda, não lança: os itens saem do carrinho e a tela
   diz em qual ela está, com a frase de sempre. Vale sem internet. Enquanto o lançamento grava, outro toque não confere: a comanda da tela
   já tem a marca deste mesmo lançamento, e ela seria lida como a de outro.
2. **Tirar do carrinho não é desistir do pedido** (obrigatório). No celular, só o Limpar carrinho larga o pedido inteiro. Tirar o último item pronto
   mantém a faixa com o que falta escolher, como no computador. Como a faixa agora sobrevive ao carrinho vazio, duas coisas mudaram junto:
   nada vai para a espera com escolha por fazer (o item escolhido depois se juntaria à espera sem a marca), e o pedido de outra mesa
   espera, com a frase "Ainda falta escolher itens do pedido da Mesa 5. Termine, ou tire o que falta, na aba Pedido.". Sem ela, o
   segundo pedido tirava o primeiro da tela calado.
3. **Nada é lançado sem toque.** O toque guarda a comanda e os pedidos. A resposta atrasada só segue se a comanda aberta ainda é aquela e o carrinho
   ainda tem os itens daqueles pedidos. A espera também é só daquela comanda: na outra, o botão não fica preso.
4. **Duas abas do mesmo celular.** Vale a sacola mexida por último. Cada aba relê a guardada quando a outra grava, quando a pessoa volta para ela,
   e antes de mexer, consultar ou mandar, então a chave e o número do envio nunca são trocados por vazio. Se o que estava à vista mudou, o Mandar
   não manda: "Este pedido mudou em outra aba deste celular. Confira antes de mandar.". O que a outra põe no meio de um envio daqui também
   fica: a resposta só tira o que foi. Escolher e escrever numa aba não faz a outra perguntar ao banco; mandar, sim.
5. **A comanda sem mesa.** Escolhida pelo número na Frente de Caixa, ela abre a janela da mesa de sempre, com a mesa do pedido e o apelido dela já
   escritos, vazia ou com itens. Também no modo balcão, em que a mesa costuma ser opcional: aqui ela é conhecida. Cancelar deixa o pedido na faixa.
6. **O texto do limite** na migration, aqui (seção 3 e resíduo 4) e no PDV.md diz o que ele faz de verdade.
7. **O painel com o QR Code desligado** troca o selo Ligado por "Com o QR Code desligado, o cliente não consegue pedir. Volta a valer quando você ligar o
   QR Code.", e o recado de desligar a chave não diz mais que o cliente continua vendo o cardápio.
8. **A tela baixa.** Até 820 px de altura, a lista do que falta escolher mostra dois itens e rola; em 960 px de largura com até 700 de altura, onde o
   carrinho é uma aba, mostra um, porque com dois sobravam 20 px para o carrinho. Mostra um também enquanto o aviso do que ficou de fora
   está aberto. O título passou a dizer quantos são: "Falta escolher 6 itens:".

**Critérios novos**

23. Com a marca do pedido já numa comanda da tela, Lançar e Finalizar não gravam quando a conferência falha por rede, por erro do banco, por
    tempo, ou sem internet; os itens saem do carrinho e a tela diz em qual comanda estão. Prova: "a conferência antes de lançar" em
    `usePdvComPedidoDaMesa.test.jsx`. Desde o ajuste da revisão a marca que chega tira o pedido antes do toque (critério 32).
24. No celular, tirar o único item pronto mantém a faixa com o que falta escolher, a escolha entra e é lançada; Limpar carrinho desiste de tudo; com
    escolha por fazer, nada vai para a espera e o pedido de outra mesa não toma o lugar calado. Prova: "tirar do carrinho não é desistir do pedido" em `MobilePage.pedidoDaMesa.test.jsx`.
25. A resposta que chega depois de a pessoa trocar de comanda não lança nada, e a outra comanda não fica presa. Prova: "a conferência demora, e a pessoa vai
    para outra comanda" em `PDVView.pedidoDaMesa.test.jsx`; "a resposta que chega depois..." em `usePdvComPedidoDaMesa.test.jsx`; "o número da comanda mudou
    enquanto..." em `MobilePage.pedidoDaMesa.test.jsx`.
26. Com duas abas do mesmo celular, o que foi mandado por uma não vai de novo pela outra, adicionar por uma não apaga a chave nem o envio da outra, e a
    resposta de um envio não apaga o que a outra pôs no meio dele. Prova:
    "duas abas do mesmo celular" em `MesaPage.pedido.test.jsx`, e duas abas de verdade no Chromium (abaixo).
27. A comanda sem mesa, vazia ou com itens, fica com a mesa do pedido; cancelar a janela não perde o pedido. Prova: "a comanda escolhida pelo número ainda
    não tem mesa" em `PDVView.pedidoDaMesa.test.jsx`.
28. Com o QR Code desligado, o painel não diz que o pedido pelo celular está ligado. Prova: "e, se já estava ligada, não diz que..." em `QrNaMesaPainel.test.jsx`.
29. Com seis itens por escolher e o sino do Jarvas, em 1366x657 e em 960x657 o carrinho mostra ao menos a primeira linha do item, e os dois botões
    aparecem inteiros, sem o sino por cima. Prova: medidas e imagens no Chromium (abaixo); `PedidoPorLancar.test.jsx`.

**Resultado do ajuste.** 29 de 29 critérios em sim. 44 testes novos e 3 ampliados. Contra o código de antes do ajuste caem 42, pelo motivo certo:
a gravação aconteceu quando não devia, a faixa sumiu, a chave guardada ficou vazia, o segundo pedido saiu. Os outros 5 guardam o que já
funcionava e poderia quebrar com a mudança (a sacola mais velha não apaga a mais nova, Limpar carrinho desiste de tudo, um só não conta).
Onze mutações do código novo, uma por vez, são todas acusadas.

`npm run lint` sem erro; `npm test` 738 arquivos e 12252 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 3409 conferências, 0 falhas,
com a migration aplicando duas vezes. Na migration e no cenário 190 só mudaram comentários e o nome de uma conferência.

No Chromium, com o app de antes e o de agora:

| Seis itens por escolher | Lista do carrinho | Lançar pedido | Finalizar comanda | Sino do Jarvas |
|---|---|---|---|---|
| 1366x657, antes | 5 px | até y=583 | até y=639 | não cobre botão |
| 1366x657, agora | 95 px | até y=583 | até y=639 | não cobre botão |
| 960x657, antes | 0 px | até y=655, com o sino na ponta | de y=663 a 712, fora da tela | cobre o Lançar pedido |
| 960x657, agora | 70 px | até y=585 | até y=641 | não cobre botão |

Sem o sino as alturas são as mesmas, e o Finalizar comanda ocupa a largura toda. Com dois itens fora da venda, até o toque em Entendi, a lista
tem 79 px em 1366x657 e 4 px em 960x657 (resíduo 8).

Duas abas de verdade, no mesmo celular: antes, mandar na segunda deixava a primeira com "Ver pedido (1)", e adicionar um Refri por ela apagava a
chave e mandava outro pedido com o Chope repetido, com outra chave. Agora a primeira passa sozinha a "Pedido enviado às 20:14", a chave
continua guardada, e o banco fica com 1 Chope num pedido e 1 Refri no outro, da mesma chave.

## Ajuste da revisão (2026-12-25)
A rodada foi aprovada, e a revisão de segurança não achou vazamento nem permissão burlada. Os oito pontos que sobraram foram reproduzidos antes de
corrigir, e nenhum foi contestado. Os quatro primeiros eram o mesmo defeito: o pedido na mão e o que está no carrinho deixavam de combinar.

**O dono do estado.** `naMao`, em `usePedidoDaMesa`, guarda tudo o que liga um pedido ao carrinho: qual é, o que veio dele e quanto (`prontos`, os itens como
entraram), o que falta escolher, para qual comanda vai (`destino`) e em qual entrada (`entrada`, um número por toque em Pôr na comanda). Ele fica vazio
por dois caminhos: a pessoa tirou tudo, limpou ou voltou (`largar`), ou o pedido já não se lança daqui (`tirarDoCarrinho`, com o aviso). Nos dois, o resto
deixa de valer junto.

1. **A comanda de destino sai com o pedido**, no celular do garçom. Tirado item a item, recusado ou já lançado por outro, a comanda, a mesa e o nome escritos no
   lançamento são apagados, e a trava é solta. Cada campo só é apagado se ainda é o do pedido: o número que a pessoa digitou fica. Se a janela de lançar está
   aberta quando o pedido sai sozinho, ela fecha: ficaria pedindo a comanda de um carrinho vazio. "Não vou lançar" com os itens dele no carrinho também os tira.
2. **Do carrinho sai só o que veio do pedido.** A soma na grade, ou no "+", continua na mesma linha, como em qualquer item com observação. O que passa do que o
   cliente pediu fica, sem a marca nem a observação dele, e a frase diz: "Os itens dele saíram do carrinho, e o que você pôs a mais ficou.". Preferi isso a a grade
   criar outra linha: a linha nova não resolveria o "+" da própria linha, e mudaria a grade para todo item com observação.
   **Mudou na rodada 340, por decisão do dono de 2026-12-30** (`specs/pedido-da-mesa-linha-separada.md`): o que a pessoa soma, na grade ou no "+", vai em linha
   separada, sem a observação do cliente, e só para o item do pedido da mesa.
3. **A marca que chega tira o pedido na hora**, com itens no carrinho ou só com escolhas por fazer, haja ou não internet, e o de outra mesa já pode entrar. A marca do
   próprio lançamento não é confundida: enquanto ele não termina, nada sai; terminado, o carrinho já está vazio. Se a gravação daqui falha, os itens continuam. A
   marca que chega durante a conferência também vale, mesmo que o banco tenha respondido, antes dela, que o pedido ainda era daqui.
4. **Cada entrada tem identidade.** O toque em Lançar vale para a comanda e para a entrada em que foi dado. Voltar e pegar o mesmo pedido de novo, na mesma
   comanda, é outra entrada: a resposta de antes não lança, não tira nada do carrinho e não prende o botão. Com escolha por fazer quando a resposta chega, nada é
   lançado. O que já está gravando continua segurando a comanda, qualquer que seja a entrada.
5. **O que chegou ao restaurante sai da sacola nas duas abas**, mesmo mexida no meio do envio. O banco passou a devolver, em cada item do que o aparelho mandou, a
   referência que ele mesmo mandou, e é por ela que a página desconta: fica só o que passa do que foi. A frase diz o que houve também na aba em que a pessoa
   mexeu: "O pedido das 20:14 já tinha chegado. Aqui ficou só o que falta mandar.". Se ela diminuiu, tirou ou mudou a observação do que já foi, a frase diz que isso
   não chegou. Vale igual com uma aba só, quando a resposta se perde e ele mexe antes de tocar de novo.
6. **O item que acabou é marcado na hora**, pela referência que o banco devolve em `fora`, sem depender de o cardápio recarregar. O próximo cardápio que chega é
   quem manda: o item que voltou à venda volta a poder ser pedido.
7. **Reconferir custa só o que interessa.** `anotar_pedidos_lancados` recebe os pedidos a procurar: em `mesa_pedir`, os abertos no prazo, que são os que contam no limite
   (oito, no máximo); em pegar, recusar e anotar, só o pedido tocado; em `mesa_meus_pedidos`, só os do aparelho, nas mesmas seis horas da resposta. **A consulta do
   cliente não precisa da trava da mesa**, e não a toma mais, nem o aviso de que lançou: os dois só gravam o que a comanda já diz, e dá no mesmo em qualquer
   ordem. Trava quem decide: mandar, pegar e recusar. Sem a trava, a linha a mudar é travada sempre na mesma ordem, e o já anotado não muda de novo.
8. **O PDV.md** e as seções 3, 5, 6 e 8 daqui dizem o que o sistema faz depois disto.

**Critérios novos**

30. No celular do garçom, quando o pedido sai do carrinho (tirado item a item, Limpar carrinho, recusado aqui ou em outro aparelho, já lançado por outro), nenhuma
    comanda continua em uso por ele, e a comanda, a mesa e o nome do lançamento ficam em branco; o número que a pessoa digitou fica, e a comanda dele também. Prova:
    "a comanda de destino não fica presa depois que o pedido sai do carrinho" em `MobilePage.pedidoDaMesa.test.jsx`, com o `useTravaComanda` de verdade.
31. Quando o pedido sai, o que a pessoa somou na grade ou no "+" fica no carrinho, sem a marca nem a observação do cliente, e o aviso diz isso. Prova: "o que a pessoa
    somou na grade fica..." e "o que ela somou no + ..." em `PDVView.pedidoDaMesa.test.jsx`; "o que o garçom somou na grade..." em `MobilePage.pedidoDaMesa.test.jsx`;
    "o que passa do que veio do pedido..." em `pedidoDaMesa.test.js`. **Desde a rodada 340** o que ela soma já está em linha dela, sem a marca nem a observação, e
    a prova é a dos critérios 1, 3 e 12 de `specs/pedido-da-mesa-linha-separada.md`.
32. A marca do pedido que aparece numa comanda da tela o tira na hora, com o aviso, também com escolha por fazer e sem internet, e o de outra mesa pode entrar; a do
    próprio lançamento, dando certo ou falhando, não. Prova: "outro aparelho lançou, e a marca chega a esta tela" em `PDVView.pedidoDaMesa.test.jsx`; "outro lançou com a
    escolha daqui por fazer..." e "nem duas vezes, com a comanda do outro aparelho já na tela" em `MobilePage.pedidoDaMesa.test.jsx`; "o banco disse que o pedido é
    daqui..." em `usePdvComPedidoDaMesa.test.jsx`.
33. Voltar e pegar o mesmo pedido de novo, na mesma comanda, com a conferência de antes no ar: a resposta dela não lança, não lança pela metade e não tira nada do
    carrinho, e o toque de agora confere e lança uma vez; com a gravação de antes no ar, não grava outra. Prova: "a conferência demora, e a pessoa volta e pega o mesmo
    pedido outra vez" e "com a gravação daqui ainda no ar..." em `PDVView.pedidoDaMesa.test.jsx`.
34. Com duas abas, o que chegou num envio sai da sacola nas duas, mexida ou não no meio; fica só o que passa, que vai com outro número, e a aba mexida lê o que houve;
    também se a que mandou foi fechada. Prova: `useMeuPedido.abas.test.jsx`, com dois ganchos sobre o mesmo `localStorage`; "mandar sem repetir e sem perder" em
    `sacolaDaMesa.test.js`.
35. O item que acabou é marcado na hora, com o cardápio sem recarregar, e só ele. Prova: "um item acabou e o cardápio não recarregou..." em `MesaPage.pedido.test.jsx`.
36. Com 60 pedidos vencidos e 60 recusados na mesa, cada chamada reconfere os mesmos que sem eles: um, neste cenário, e nenhum para quem não mandou nada. A página do
    cliente não espera a equipe nem a faz esperar, e o pedido que os dois passam a limpo juntos é anotado uma vez. Prova: blocos 8 e 10 do cenário 190; "o que se
    acumula na mesa não pesa..." e "só trava a mesa quem decide..." na guarda.

**Resultado do ajuste da revisão.** 36 de 36 critérios em sim. 34 testes novos (seis deram lugar a eles) e 6 ampliados. Contra o código de antes caem 35, pelo motivo
certo: a comanda continuava em uso, a soma sumia, a faixa continuava pedindo a escolha, a gravação saía sem toque, o Chope que já tinha ido continuava na sacola, a linha do
item que acabou não era marcada. Os outros 5 guardam o que não podia quebrar com a mudança (Limpar carrinho solta a comanda, a marca do próprio lançamento não o derruba, a
gravação que falha deixa os itens, a aba em que ninguém mexeu não recebe aviso). Quatorze mutações do código do app e sete da migration, uma por vez, são todas acusadas; quatro
delas passavam na primeira volta, e os testes foram reforçados.

No cenário 190, oito conferências a mais. Vistas falhando antes: com a trava na consulta do cliente, "a página do cliente não espera"; com a lista de antes, 122 e 123 pedidos
reconferidos no lugar de um. Medido no Postgres dos cenários, com 80 comandas de 25 itens, 3040 arquivadas e 120 pedidos acumulados na mesa:

| Chamada | Antes | Agora |
|---|---|---|
| Pôr na comanda, e conferir ao lançar | 1451 a 1476 ms | 18 a 22 ms |
| O cliente consulta | 1541 ms | 19 ms |
| O cliente manda | 1515 ms | 20 ms |

`npm run lint` sem erro; `npm test` 739 arquivos e 12280 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 3417 conferências, 0 falhas, com a migration aplicando
duas vezes.

## Acertos da integração (2026-12-25)
A última revisão aprovou com um ponto menor, e a segunda revisão de segurança, só do que o ajuste mudou, não achou vazamento, permissão burlada nem trava
entre chamadas. Sobraram quatro pontos de baixa gravidade no app, todos reproduzidos pelos verificadores e corrigidos com teste visto falhando antes:

1. **O aviso do que faltava mandar** não aparece mais depois de a pessoa já ter mandado o resto (`useMeuPedido.js`).
2. **O mesmo pedido, com a gravação no ar.** O que segurava era o id da comanda, e a comanda nova ganha um a cada entrada: com a mesa ainda sem comanda, voltar,
   pegar de novo e tocar em Finalizar gravava duas vezes. Agora segura também pelo pedido, fora do gancho, e a tela diz "O pedido da Mesa 5 já está sendo
   lançado. Espere um instante.". Vale para quem sai da Frente de Caixa pelo menu e volta.
3. **Saiu da comanda antes de a conferência responder,** para outra tela ou pelo próprio menu da Frente de Caixa: nada é lançado, e um aviso que espera a pessoa diz
   que o lançamento parou, o que houve com o pedido e se o que ela pôs a mais também não foi. Quem escolheu Sair sem lançar não lê nada. Pôr o pedido na comanda de
   novo tira o aviso. Antes, a tela que já não existia lançava com as comandas de quando ela saiu, e pelo menu o carrinho sumia calado. No celular a página é uma só; se ela inteira fecha, não há onde mostrar a frase, e o pedido continua na
   faixa.
4. **O pedido que sai do carrinho sem toque** avisa e espera a pessoa tocar em Entendi: na Frente de Caixa pelo aviso fixo, no celular numa linha no alto, em qualquer
   aba. A saída que responde a um toque continua com o aviso comum. A pergunta do Voltar fecha junto, em vez de dizer "0 itens".
   A leitura independente mediu isso no Chromium e achou dois defeitos de tela no celular, corrigidos: com a lista de Comandas rolada, a frase ficava fora da vista (agora
   fica presa no alto); e a frase, ou a faixa do pedido, empurrava para fora da tela a barra que abre o carrinho (agora quem encolhe é a lista de produtos). Medido em
   390x844 e 360x640, com a faixa, com a frase e com as duas. Sobra um caso em 360x640: a frase e três escolhas por fazer juntas ainda escondem a barra, até o toque
   em Entendi. Na Frente de Caixa com menos de 1180 px de largura, o aviso fixo passou para o alto: embaixo, cobria Lançar pedido e Finalizar comanda.
5. **Recusado numa aba, aceito na outra:** a recusa não solta mais o número do envio. Nada foi gravado com ele, e se entrar pela outra aba é por ele que as duas
   sabem o que já foi. Efeito colateral: depois de uma recusa a página consulta a cada 15 segundos, e não a cada 60.

**Junção com o PR 340 (2026-12-26).** A Frente de Caixa passou a segurar Lançar e Finalizar, e a pedir para esperar no Voltar e no Sair, enquanto grava. Então o mesmo pedido
não se grava duas vezes nem por ali, e a trava do item 2 fica para quem sai da tela e volta. Enquanto o sistema só confere, nada foi gravado: a pergunta do Voltar abre, e Sair sem
lançar vale e cancela. "Lançar e sair", do Voltar e do Sair, passa pela mesma conferência no computador e no celular; se falta escolher uma opção, a pergunta fecha e a escolha
aparece.

## Resultado do build (2026-12-25)
22 de 22 critérios em sim (os de antes do ajuste). Vistos falhando antes, pelo motivo certo: no cenário 190, sem a migration, "function
public.mesa_pedir(text, text, text, jsonb) does not exist"; no app, os 21 testes da Frente de Caixa e os 7 do celular caíram por não
haver folha nem Pôr na comanda, 16 da página do cliente por não haver Adicionar, e os das regras por o módulo não existir. O caso da
comanda paga enquanto o banco respondia foi achado na releitura, e o teste falha com a tela de quando a pessoa tocou.

Testes novos: 118 (104 em sete arquivos novos e 14 nos que já existiam), e 120 conferências no cenário 190. `npm run lint` sem erro; `npm test` 737 arquivos e 12208 testes, verde; `npm run build` limpo;
`npm run cenarios-banco` 3409 conferências, 0 falhas, com a migration aplicando duas vezes; o cenário 181 só deixou de contar as funções
desta rodada. Treze mutantes da migration são acusados pelo cenário e pela guarda: ver o pedido de outro aparelho, pedir o que acabou,
dois aparelhos ao mesmo tempo, marca de outra loja valendo, envio repetido entrando, sem limite por mesa, comanda paga esquecida, preço
vindo do celular, observação crua, caixa fechado aceitando, referência com a chave desligada, sem a trava da mesa e a equipe alcançando
outra loja.

Conferido também fora dos testes, com o app no Chromium e as funções respondidas pelo Postgres dos cenários, cada chamada com o papel de
quem a faz:
- **Do celular do cliente à comanda:** ele escolheu, mandou, e o banco gravou uma linha. No computador e no celular da equipe, a mesa
  apareceu, os itens foram para o carrinho, as opções foram escolhidas e o Lançar pedido gravou os cinco itens com a marca. O pedido
  ficou anotado e o cliente leu isso. Cada lançamento foi: pegar, pegar de novo, gravar e avisar.
- **A resposta que se perde:** com o pedido gravado e a resposta derrubada, o segundo toque não criou outro. Com a página recarregada no meio
  do envio, ela reabriu dizendo "Pedido enviado", com uma linha no banco. Outro celular na mesma mesa não viu nada.
- **A página do cliente** não registrou service worker, e no aparelho ficou só a sacola daquela mesa.
- **Telas**, por imagem: a página em 390x844, 360x380, 960x657 e 1366x657; a Frente de Caixa em 1366x657 e 960x657; o celular da equipe em
  390x844; o painel em 1366x657 e 960x657 com o sino do Jarvas, e em 960x657 sem ele; nos temas claro e escuro. Isso mudou cinco coisas: o
  Adicionar foi para o lado do produto na tela baixa, e os avisos do garçom e da conta passaram a ficar só nos botões; o carrinho da
  Frente de Caixa desce até os itens que chegaram; o texto da faixa e o do cartão do Mapa ficaram mais curtos; e tirar um item
  usa a lixeira, como no carrinho.
- **Peso no banco**, com 400 produtos, 80 comandas de 25 itens e 3000 arquivadas: mandar em 18 ms, abrir a página em 21 ms, a consulta de tempos em
  tempos em 2 ms.
- `scripts/fluxos-criticos.mjs`: 11 de 13. Os dois que falham (abrir e fechar o caixa) procuram a gravação direta que a rodada 213 trocou por
  função do banco, e a função é chamada nos dois.

Migration ainda não aplicada no Supabase.
