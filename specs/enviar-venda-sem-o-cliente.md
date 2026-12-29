# A venda parada no aparelho, de um cliente excluído, sobe sem o cliente (rodada 317, parte da TD103)

## 1. Escopo
Decisão do dono (2026-12-29, pergunta "O caixa ganha um botão Enviar sem o cliente?"): **"Sim, menos no fiado"**.
Dinheiro, Pix e cartão sobem sem o nome do cliente. Com fiado, o botão não aparece, porque a dívida ficaria sem
dono: o aviso manda escolher outro cliente.

**O defeito.** A venda fechada sem internet fica na fila do aparelho e sobe quando a rede volta. Se o cliente dela
foi excluído nesse meio tempo, o banco recusa com GMK03 (migration 20270426, rodada 313) e a venda fica guardada no
quadro, só com "Anote a comanda e o total e fale com o suporte.". O dinheiro entrou na gaveta e não aparece no
sistema. Era um resíduo registrado em `specs/cliente-com-fiado-protegido.md`. O que entra:

1. **"Enviar sem o cliente"** no quadro das vendas guardadas, na venda recusada por cliente excluído e sem nenhum
   fiado, com uma pergunta curta antes ("Enviar esta venda sem o cliente?", "A venda entra no caixa e nos relatórios,
   sem o nome do cliente. Nada mais muda.", "Voltar" e "Sim, enviar").
2. **A mesma venda, uma vez só.** O id, os itens, os pagamentos, a hora, a taxa, quem cobrou e quem lançou não mudam.
   A receita dela que está na fila vai junto, também sem o cliente, com o id dela. A nota fiscal sai da guarda junto.
3. **Com fiado, outro cliente.** O quadro diz o valor em fiado e por que a venda precisa de um cliente, e traz a busca
   de cliente ali mesmo (a do fechamento da conta). Escolhido, diz com quem fica a dívida e oferece "Enviar com este
   cliente": a venda, a receita e a dívida vão para ele.
4. **A receita que se perdia.** Achado nesta rodada: a venda solta por outra aba no meio da passada que a recusou
   deixava a receita ir ao banco antes dela, ser recusada pela chave estrangeira e sair da fila de vez (seção 3).
5. **O Histórico de ações** registra quem enviou, sem nada do cliente.
6. **O manual** "O caixa sem internet" explica os dois caminhos.

## 2. Fora de escopo
- Banco e migrations: nenhuma mudança. O banco já aceita a venda sem cliente, e a recusa GMK03 já existe.
- `src/pages/mobile/` e `src/pages/MobilePage.jsx` (rodada 316). O que acontece no celular está na seção 6.
- As outras recusas (desconto sem autorização, conta que não fecha, recusa com "Tentar de novo"): iguais.
- O fiado da fila de uma venda **que já entrou**, recusado porque o cliente foi excluído depois (resíduo da 313).
- Delivery, permissões e papéis.
- Notas de atualização, `docs/`, backlog e histórico do loop: ficam com a integração (textos sugeridos na seção 9).

## 3. Decisões
- **Pelo código, nunca pelo texto.** O botão depende do motivo guardado na operação (`cliente_excluido`), que nasce só
  do código GMK03 (`motivoParaGuardar`). Uma recusa com outro código e a mesma frase não oferece nada disso.
- **A troca é gravada na fila antes de qualquer envio, numa gravação só** (`fila.atualizarVarios`). A venda, as
  receitas e a nota mudam e saem da guarda juntas. Consequências: se a internet cair no meio, a venda já está na fila
  sem o cliente e sobe sozinha na próxima passada; e a página que fecha no instante do toque não deixa a venda solta
  com a receita presa.
- **Uma vez só, pelo id.** O toque repetido e a outra aba não acham mais a venda guardada e não mudam nada
  (`trocarClienteNaFila` devolve nulo). Duas abas enviando ao mesmo tempo, onde o navegador não tem a trava entre
  abas, mandam o mesmo id: a segunda recebe `ja_existia`. A receita repetida bate na chave única e conta como gravada.
- **A mesma venda guardada duas vezes na fila** (o Receber repetido sem internet guarda duas operações com o mesmo id)
  sai inteira num toque: solta só uma, a outra seguraria a receita.
- **Login trocado: nada muda.** No toque, o app confere o token deste navegador: tem de ser do estabelecimento da
  sessão e da mesma conta de quem está na tela. Com outro, nem a fila muda: a venda continua guardada, com o cliente, e
  o quadro diz "Para enviar, entre de novo neste aparelho com o seu usuário.". Depois do toque, valem as conferências
  que a passada já fazia (o estabelecimento do token, a pessoa desta aba e o cargo, a cada operação).
- **O que conta como fiado.** A forma de pagamento "fiado", com o mesmo critério do fechamento da conta, ou uma conta a
  receber desta venda na fila, seja qual for o nome da forma. A regra é conferida na tela e de novo na troca: o pedido
  sem cliente para uma venda com fiado não muda nada, venha de onde vier.
- **Escolher outro cliente foi entregue, porque é pequeno e seguro.** A busca já existia pronta (`ClienteFiadoSelector`,
  a do fiado no fechamento) e a troca é a mesma função, com um id no lugar de nulo. Quem decide se o cliente vale é o
  banco: excluído volta GMK03 e a venda volta ao quadro para escolher outro; de outro estabelecimento, é recusado. O
  aviso, então, manda fazer o que a tela oferece.
- **A dívida que não está guardada aqui.** Se a conta a receber da venda não está na fila (o fiado foi tentado direto no
  banco num instante em que a internet voltou), trocar o cliente registraria a venda sem ninguém devendo. Nesse caso o
  quadro não oferece a troca e manda anotar e falar com o suporte.
- **A receita e a nota esperam a venda que ainda está na fila** (`vendaAindaNaFila`). A passada lê a fila uma vez, no
  começo. A venda recusada nela e solta no meio (o quadro aparece na outra aba assim que a venda é guardada) só sobe na
  passada seguinte, mas a receita, logo atrás, ia ao banco: 23503, que não é rede, e saía da fila de vez. Provado no
  dreno e no banco local. Agora ela fica na fila, sem carimbo, até a venda subir. O "Tentar de novo" ganha o mesmo.
- **O registro sai quando a venda entra, e não no toque.** No toque, sem internet, ele se perderia, e a venda ainda
  podia ser recusada por outro motivo. Quem decidiu fica anotado na operação e o nome vai na frase, porque o banco
  assina a linha com o login que a grava, que pode ser o de outra pessoa horas depois. Ações
  `venda:enviar_sem_cliente` e `venda:enviar_com_outro_cliente` (aparecem no filtro Vendas), com a comanda, o total e o
  id da venda. Nem o nome nem o id do cliente.
- **A nota fiscal vai como está.** Ela não leva o cliente, só o CPF que a pessoa pediu no fechamento.
- **Só o caixa, o gerente e o admin** veem o botão e a busca, pelo mesmo cargo com que a fila decide
  (`cargoGravaVenda(cargoDaSessao)`). Com o garçom, o quadro diz quem precisa entrar.
- **O topo do quadro.** Com fiado, "O dinheiro já foi recebido" é falso, e contradizia o aviso novo logo abaixo. Quando
  alguma venda do quadro tem fiado, ele diz "A conta já foi fechada, mas a venda ainda não entrou no caixa.". Era outro
  resíduo da 313.

## 4. Arquivos
- `src/features/caixa/regras/clienteDaVendaGuardada.js` (novo): `fiadoDaVendaNaFila`, `trocarClienteNaFila`,
  `registroDaTrocaDeCliente` e as frases.
- `src/features/caixa/desktop/EnviarSemOCliente.jsx` e `EscolherOutroCliente.jsx` (novos), chamados por
  `VendaGuardada.jsx`; `AvisoVendasGuardadas.jsx` (o topo com fiado) e `.css` (a pergunta e o Voltar).
- `src/features/caixa/hooks/useVendaGuardada.js` (`enviarComOCliente`).
- `src/features/caixa/regras/descontoNoBanco.js` (`fiado` e `dividaNaFila` em cada venda guardada) e `esperaDaFila.js`
  (`vendaAindaNaFila`; `idDaVenda` e `vendaDaQualDepende` exportadas).
- `src/context/OfflineProvider.jsx` (`trocarClienteDaVendaGuardada`), `src/lib/offline/fila.js` (`atualizarVarios`),
  `src/app/useDrenoFilaOffline.js` (a espera da receita e o registro).
- `src/features/manuais/conteudo/caixa.js` e `src/test/mockApp.jsx`.
- Só importado, sem mudança: `src/features/pdv/desktop/ClienteFiadoSelector.jsx`, `src/features/clientes/`.
- Testes novos: `clienteDaVendaGuardada.test.js`, `useDrenoFilaOffline.vendaSemCliente.test.jsx`,
  `AppContext.vendaSemOCliente.test.jsx`. Acrescentados: `AvisoVendasGuardadas.clienteExcluido.test.jsx`,
  `esperaDaFila.test.js`, `descontoNoBanco.test.js`, `fila.test.js`, `conteudoParte1.test.js`. Dois testes mudaram de
  texto porque descreviam o defeito ou a lista exata de campos: "o aviso diz o motivo" (a frase mandava falar com o
  suporte) e "lista as vendas guardadas" (dois campos a mais).

## 5. Critérios de aceite
"Integração" é `AppContext.vendaSemOCliente.test.jsx`: os provedores, a fila, o dreno e o quadro de verdade, com um
banco falso que faz o que o de verdade faz. "Banco local" é a sonda da seção 7.

1. O botão aparece na venda recusada por cliente excluído e sem fiado, e não nas outras recusas nem na venda sem os
   dados; é o código que decide, não o texto. Prova: `AvisoVendasGuardadas.clienteExcluido.test.jsx`, "o aviso diz o
   motivo", "é o código que decide", "nas outras recusas o botão não aparece".
2. O primeiro toque só pergunta; o Voltar não muda nada; o foco vai para o Voltar; enquanto envia, os botões travam.
   Prova: o mesmo arquivo, bloco "Enviar sem o cliente".
3. Confirmado, sobe a mesma venda, só sem o cliente (os argumentos gravados são iguais aos recusados, menos o cliente),
   com a receita dela sem o cliente e a nota; o estoque não desce de novo; o evento da venda sai uma vez; o quadro some
   e a fila zera. Prova: integração, "sobe sem o cliente, a mesma venda"; banco local, linhas 1, 3, 6, 8 e 9.
4. A resposta da venda se perde: ela fica na fila sem o cliente e sem guarda, e o reenvio não cria outra. O mesmo para a
   receita. Prova: integração, "a resposta da venda se perde" e "a resposta da receita se perde"; banco local, linhas 4,
   5 e 7.
5. Dois toques, a outra aba e a passada de cada minuto, com o envio no ar ou depois dele, não mandam a venda de novo;
   duas abas sem a trava do navegador gravam uma venda e uma receita. Prova: integração, "repetir o pedido com o envio no
   ar"; `useDrenoFilaOffline.vendaSemCliente.test.jsx`, "duas abas enviando ao mesmo tempo".
6. Solta no meio da passada que a recusou, a venda não perde a receita nem a nota: elas esperam e sobem na passada
   seguinte. Prova: `useDrenoFilaOffline.vendaSemCliente.test.jsx`, "solta no meio da passada"; `esperaDaFila.test.js`,
   "vendaAindaNaFila"; banco local, linha 2 (o 23503).
7. Sem internet na hora do toque, a venda espera na fila já sem o cliente, o rodapé diz que há pedidos guardados, e ela
   sobe sozinha quando a internet volta. Prova: integração, "sem internet na hora do toque".
8. Com o login de outro estabelecimento, ou de outra pessoa do mesmo, nada é gravado, a fila fica idêntica e o quadro diz
   para entrar de novo; com o login de volta, o mesmo toque envia. Prova: integração, "com o login ... neste navegador"
   (os dois casos).
9. Com fiado, na venda inteira ou em parte dela, o botão não aparece, e o pedido por fora da tela não muda nada; o quadro
   diz o valor e por quê. Prova: `AvisoVendasGuardadas.clienteExcluido.test.jsx`, "a venda com fiado pede outro cliente";
   integração, "dividida, com uma parte em fiado"; `clienteDaVendaGuardada.test.js`.
10. Com outro cliente escolhido, a venda, a receita e a dívida entram na conta dele, com o mesmo valor e vencimento; se
    ele também foi excluído, a venda volta ao quadro; se a dívida não está na fila, o quadro manda falar com o suporte.
    Prova: integração, bloco "a venda parada com fiado"; o teste do quadro; banco local, linhas 10 a 14.
11. O Histórico de ações registra uma vez quem enviou, com a comanda e o total, sem dado do cliente, e não grava no
    histórico de outro estabelecimento. Prova: integração, "o Histórico de ações diz quem enviou";
    `useDrenoFilaOffline.vendaSemCliente.test.jsx`; banco local, linha 15 (a linha sai assinada pelo cadastro da caixa).
12. A venda, a receita e a nota mudam numa gravação só, cada uma no lugar dela, e a venda repetida na fila sai inteira.
    Prova: `fila.test.js`, "atualizarVarios"; `clienteDaVendaGuardada.test.js`, "a mesma venda guardada duas vezes".
13. O manual ensina os dois caminhos, com o nome dos botões que existem na tela. Prova: `conteudoParte1.test.js`.
14. Lint, suíte completa e build limpos. Prova: seção 8.

**Vistos falhando antes, pelo motivo certo.** Antes do código, 29 testes caíram (o botão, a frase, a busca, a função da
fila e a do contexto não existiam) e dois arquivos não carregavam (a regra não existia). O da corrida (critério 6) foi
visto falhando com o resto pronto e só a espera desligada: a receita foi ao banco duas vezes, sem a venda. O do manual
caiu com os três nomes de botão que faltavam, e o da venda repetida na fila, com a segunda operação ainda guardada.

## 6. Edge cases
- **No celular.** O quadro das vendas guardadas é um só, desenhado pela coordenação da carga em todas as telas do
  estabelecimento, então o celular mostra os mesmos botões e a mesma busca (conferido no navegador em 375 px; os botões
  têm 44 px de altura). Nada em `src/pages/mobile/` mudou. A venda feita no PDV rápido do celular nunca chega a este
  estado, porque ela não leva cliente nem fiado; o quadro só o mostra no celular quando o aparelho também foi usado com a
  tela do computador.
- **Garçom logado**, ou o token do garçom com a aba do caixa: o quadro diz quem precisa entrar, sem botão nem busca.
- **Mensalidade bloqueada**: a troca fica na fila, a passada para na pergunta da mensalidade, e a venda sobe sozinha
  quando regularizar, como tudo na fila.
- **Venda com desconto sem autorização e cliente excluído**: cada recusa aparece na sua vez. Resolvida uma, a outra volta
  ao quadro com o que fazer.
- **O caixa do dia da venda já foi fechado**: a venda entra com a hora em que foi feita, como toda venda da fila. O
  fechamento já gravado não muda.
- **Aba aberta antes do deploy**: mostra o aviso antigo e não quebra com a operação trocada pela aba nova; se for ela que
  enviar, a venda entra sem o cliente do mesmo jeito, só sem a linha no Histórico de ações.
- **Venda guardada antes desta rodada**: o formato é o mesmo, e o botão aparece para ela.
- **O CPF pedido na nota** continua na nota, mesmo que seja o do cliente excluído: foi pedido na hora da compra.

## 7. Prova no banco local
Postgres 16 descartável, com todas as migrations, em pasta própria (porta 55917), desligado e apagado no fim. Como a
caixa do estabelecimento A, com os dados do cenário 197. Sem cenário novo no repositório (a rodada não tem número
reservado, e não muda o banco).

| # | O que foi feito | Resposta |
|---|---|---|
| 1 | A venda com o cliente excluído | GMK03 |
| 2 | A receita dela, sem cliente, antes da venda | 23503 (a corrida do critério 6) |
| 3 | A mesma venda sem o cliente | `gravada` |
| 4, 5 | Repetida sem o cliente, e com ele (a outra aba) | `ja_existia` nas duas |
| 6, 7 | A receita sem o cliente, e repetida | gravada; 23505 |
| 8, 9 | A linha da venda | mesmo total, taxa, hora e quem cobrou, cliente nulo; 1 item e 1 pagamento |
| 10, 11 | Venda com fiado para o excluído, e para cliente de outra loja | GMK03; P0002 |
| 12 a 14 | Para um cliente ativo: a venda, o Pix e a dívida | gravadas |
| 15 | O registro no Histórico, com outro nome mandado pelo aparelho | assinado pelo cadastro da caixa |

## 8. Resultado (2026-12-29)
- 14 de 14 critérios em sim. Testes novos: 54 (18 da regra, 5 do dreno, 11 de integração, 15 do quadro, 3 da espera, 1 da
  fila, 1 da lista das vendas guardadas).
- `npm run lint`: limpo. `npm run build`: limpo. Sem migration, sem cenário.
- `npm test`: 875 arquivos, 14651 testes, todos passando. Na primeira passada, com outras rodadas usando a mesma máquina,
  um teste que lê a árvore de código inteira (`manuaisRotulosGuard`) passou do limite de 5 segundos por 0,16; sozinho leva
  2 segundos e passa, e a suíte inteira, repetida sem mudar nada, passou.

**Segurança.** Revisão pontual com as skills `security-audit` (modo guia) e `security-review`, sem achado aberto:
- **Venda em dobro**: critérios 4, 5 e 12; quem garante é a chave única do banco, pelo id que não muda.
- **Venda ou receita perdida**: critérios 6 e 7; nada sai da fila sem a confirmação do banco. A venda repetida na fila
  (seção 3) saiu desta revisão, com teste.
- **Login de outra pessoa ou de outro estabelecimento**: critérios 8 e 11. A troca só alcança operação carimbada com o
  estabelecimento do token, e o banco confere de novo cargo, cliente e estabelecimento.
- **Dado pessoal**: nem o nome nem o id do cliente vão para o histórico, o evento ou o console.

**Por que é intuitivo.** A pessoa resolve no mesmo quadro que já dizia o problema, sem procurar outra tela. Há uma ação
só por venda, com o nome do que ela faz ("Enviar sem o cliente"), e a pergunta diz o que acontece com a venda antes de
enviar. No fiado, em vez de um botão que não funcionaria, o quadro diz o valor da dívida e traz a mesma busca de cliente
do fechamento da conta, e mostra com quem a dívida vai ficar antes do envio. Quem não pode enviar lê quem precisa entrar.
O quadro só manda falar com o suporte quando não há o que a pessoa possa fazer.

## 9. Ordem segura de publicação
Só o deploy do app, sem migration. O banco de hoje já tem tudo. Depois do deploy, atualizar as abas abertas dos caixas:
a aba antiga continua mostrando "fale com o suporte" e não tem a correção da receita (seção 3).

Textos para a integração:
- `docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md`, em **Exceções**, no lugar da frase da rodada 313: "A venda guardada sem
  internet com um cliente que foi excluído nesse meio tempo é recusada ao subir e fica guardada no aparelho. Em dinheiro,
  Pix ou cartão, o caixa a envia sem o cliente; com fiado, escolhe outro cliente, que fica com a dívida."
- Notas de atualização: "A venda feita sem internet que ficava parada no aparelho porque o cliente foi excluído agora tem
  o botão Enviar sem o cliente. Se ela tem fiado, dá para escolher outro cliente ali mesmo."

## 10. Resíduos
- **A passada com o login de outra pessoa do mesmo estabelecimento.** Depois do toque, se outra pessoa do mesmo
  estabelecimento entrar por outra aba antes de a venda subir, a venda vai com o login dela, como toda operação da fila
  desde a rodada 212. O nome de quem cobrou e de quem enviou não muda.
- **A receita tentada direto no banco com a venda na fila.** Se a internet volta no instante entre a venda e a receita,
  o fechamento tenta a receita direto, o banco a recusa porque a venda ainda não subiu, e ela não entra na fila
  (`useFinalizarPagamento`). É de antes desta rodada e vale para qualquer venda. No fiado, o quadro reconhece o caso
  (seção 3); em dinheiro, Pix e cartão, a venda entra no caixa e o Financeiro fica sem a receita. O conserto é a receita
  de uma venda que foi para a fila ir direto para a fila.
- **Duas linhas no Histórico** se a página fechar entre a venda entrar e a passada terminar: a próxima passada recebe
  `ja_existia` e registra de novo. A venda continua uma só.
- **O "Trocar cliente"** da busca é o mesmo do fechamento, um alvo pequeno para o dedo (24 px). É do componente do PDV.
