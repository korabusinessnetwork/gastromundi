# Rodada 310: o cliente pede pela mesa, e a equipe confere antes de lançar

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
- **Sem internet na hora de lançar, segue.** O pedido foi pego com internet, e travar a venda seria pior. Quem quiser pegá-lo
  depois lê quem está com ele. O caso extremo está no resíduo 1.
- **O preço é o do Lançar pedido**, do catálogo daquele instante. O banco grava nome e preço no envio só para mostrar. Se o preço
  mudou depois de o cardápio abrir, o cliente lê o total de verdade assim que manda.
- **O que se pode pedir é o que está à vista, por construção.** O corpo da `cardapio_do_salao` saiu para `itens_do_salao`, igual linha a
  linha (a guarda compara com a 20270421), e a página e a conferência do pedido leem dali. O cliente manda uma referência
  ("p12" ou "c" e o id do combo) que só existe no que está à venda, a quantidade e a observação.
- **O envio leva um número sorteado antes de sair.** A resposta pode se perder depois de o banco gravar. Repetir manda o mesmo número
  e o banco devolve o que já tem. A frase não diz que foi nem que não foi: "não deu para saber se o pedido chegou. Toque de
  novo: ele não vai em dobro.". Se ele mexeu na sacola nesse meio tempo, o que pôs fica, com o aviso.
- **A chave do aparelho do cliente** são 128 bits sorteados no celular dele, uma por mesa. O banco guarda só a impressão (sha256,
  com a loja junto).
- **As duas recusas de limite respondem igual** ("espere"): dizer "esta mesa já tem pedidos demais" contaria a um estranho com a foto
  do QR Code o que há na mesa. A chave errada devolve lista vazia, haja ou não pedido de outra pessoa.
- **Limites:** oito pedidos à espera por mesa (cada pessoa da mesa pode mandar o seu), 40 em dez minutos por origem de rede ou duas
  vezes o número de mesas, contados à parte dos chamados, 20 itens diferentes, 20 de cada um, 120 letras de observação, o
  tamanho que o carrinho da Frente de Caixa já aceita.
- **O produto que na grade abre a janela de escolhas espera ela aqui também**, obrigatória ou não: é a mesma regra do toque na grade, e o
  cliente pode ter escrito "com bacon". O item só entra no carrinho depois da escolha, e o Lançar pedido espera, porque a
  marca dos outros itens faria o pedido contar como anotado sem ele. Com mais de um, escolhe-se um de cada vez ou todos iguais.
- **O que saiu da venda** entre o envio e o carrinho fica de fora, com o nome e o motivo, para a pessoa avisar a mesa.
- **O número da comanda nova é perguntado**, com o da mesa já escrito quando está livre: há salão com comanda de papel numerada. O
  número de uma comanda aberta em outra mesa também serve, com o aviso de para onde os itens vão.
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
7. O cliente só vê o que mandou deste aparelho e desta mesa, sem id, comanda nem nome de gente; a chave errada recebe lista vazia.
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
1. **Lançado sem internet e lançado de novo por outro.** Quem pegou o pedido fica sem internet e lança para a fila do aparelho. Mais de um
   minuto depois, outra pessoa, com internet, lê "Ana pegou às 20:15, falta lançar", e lança assim mesmo. Quando a fila sobe, os itens
   estão nas duas. O aviso existe para isso não acontecer calado; impedir de vez pediria travar o lançamento sem internet.
2. **O item somado pela grade** a um que veio da mesa entra na mesma linha, com a observação do cliente, como já acontece com qualquer item
   com observação.
3. **O cliente cancelar o pedido** antes de alguém pegar, e **escolher as opções** do produto, são os próximos passos naturais.
4. **Quem tem a foto do QR Code** pode encher a mesa com oito pedidos falsos, e os de verdade esperam até alguém tocar em Não vou lançar. É
   o mesmo risco do chamado; trocar o QR Code da mesa ou desligar a chave resolve.
5. **Um canal ao vivo a mais por aparelho** no modo antigo do tempo real, como na rodada 301. Com o Broadcast ligado não há custo.
6. **O celular do garçom sem combo na grade** (memory/bugs.md) continua: o combo só entra por aqui.
7. **O Palm do Wi-Fi do caixa** (página da Ponte) não mostra os pedidos.
8. **O cabeçalho da comanda em 960 px** corta o Cancelar comanda, já antes desta rodada.
9. **O manual do sistema** precisa contar: como ligar a chave (Configurações, Mesas, QR Code na mesa), o que o cliente vê, e "Quando a mesa
   manda um pedido" em Vendas e no Celular (Ver pedido, Pôr na comanda, escolher a opção, Não vou lançar).

## Resultado do build (2026-12-25)
22 de 22 critérios em sim. Vistos falhando antes, pelo motivo certo: no cenário 190, sem a migration, "function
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
