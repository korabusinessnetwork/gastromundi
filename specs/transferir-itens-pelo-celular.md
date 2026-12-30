# Rodada 342: transferir itens pelo celular do garçom, com a senha de um gerente ou administrador (TD116, a parte do garçom na TD040, e a TD118)

## 1. Escopo
Pedido do dono em 2026-12-30, nas palavras dele: "o garçom não pode transferir itens apenas com senha admin ou gerente". Lido assim, e confirmado a
ele por escrito: o garçom não transfere sozinho; no celular, ele passa itens de uma comanda para outra só com a senha de um gerente ou administrador.

Até aqui a transferência só existia na Frente de Caixa, que o garçom não abre. E a senha só na tela não valeria nada: a regra de acesso de
`public.pending` deixa qualquer login do estabelecimento reescrever a comanda, então pela API o garçom já tirava item ativo sem senha nenhuma.

Os nove pontos do pedido, que o revisor confere:

1. **No banco, a função `transferir_itens_comanda`** (migration 20270521), num passo só: tira da origem, soma no destino (comanda aberta, ou uma nova com
   nome ou número), refaz os dois totais e tira das abertas a origem que ficou sem item ativo, com a cópia no arquivo. Ou acontece tudo, ou nada. O garçom
   precisa da senha de um gerente ou administrador ativo do mesmo estabelecimento; caixa, gerente e administrador, não. A senha é a última conferência, com o
   mesmo limite de tentativas do cancelamento, e a errada devolve a recusa. Grava na trilha quem fez e quem autorizou.
2. **No banco, a trava do garçom** (a parte dele na TD040): pela API ele não baixa quantidade nem preço, não tira linha ativa e não apaga comanda com item
   ativo, sem quebrar nenhum caminho legítimo.
3. **No celular**, o botão "Transferir itens" na folha da comanda, e a janela para escolher os itens, a comanda e, para o garçom, digitar a senha.
4. **A Frente de Caixa fica como está**, com uma correção, a TD118: a transferência não junta mais linhas com observações diferentes.
5. **Convivência**: o app novo com o banco velho e o app velho com o banco novo.
6. **O manual** novo do garçom, "Transferir itens para outra comanda", com a linha dele no mapa de cargos.
7. **O cenário de banco 210.**
8. **O guarda SQL**, `supabase/schema.sql` e `rodar.sh`, só no próprio trecho.
9. **Neste spec**, por que é intuitivo (seção 9), a ordem segura de publicação (seção 7) e como voltar atrás (seção 8).

A comanda do delivery (`dlv_`) nunca é origem nem destino.

## 2. Fora de escopo
- A TD040 do caixa, do gerente e do administrador: eles continuam gravando a comanda direto, como a Frente de Caixa faz para transferir e fechar a conta.
- Mudar a mesa de uma comanda pelo celular, e a Ficha Técnica para quem cozinha (o resto da TD116).
- O que a Frente de Caixa já fazia na cozinha ao transferir (o papel que sai de novo, resíduo 1). Ela não muda.
- O delivery, o fiscal, o Jarvas, a Ponte, o reenvio da fila sem internet, a impressão e a tela da cozinha: só foram lidos. Da cozinha no banco, só a leitura do item mudou (ajuste 2, seção 3).
- Notas de atualização, `docs/`, backlog, `memory/` e registros do loop: são do integrador (textos prontos na seção 11).

## 3. Decisões

**Quem precisa da senha é decidido por dois lugares juntos.** Só transfere sem senha quem é caixa, gerente ou administrador no token e também no cadastro, ativo
agora. O token vale por até uma hora depois de a pessoa mudar de cargo: o caixa rebaixado a garçom precisa da senha, e o desligado não transfere nem com ela. O
celular olha o cargo da sessão; se o banco discordar, ele responde "digite a senha", e o campo aparece.

**A senha de quem não precisa dela não é olhada.** Se fosse conferida, a resposta diria ao caixa se uma senha está certa, sem contar tentativa.

**A regra de juntar linhas é uma só, no app e no banco**: o mesmo produto ou combo com as mesmas escolhas, o mesmo preço, o mesmo dono (a marca do pedido da
mesa) e as mesmas observações. Os vinte casos de prova são um texto só (`juntarNaTransferencia.casos.js`), rodado no app pelo teste e no banco pelo cenário, e o
guarda cobra que os dois tenham todos. As observações são comparadas como a rodada 340 compara em `itensDaConta.js`: o conjunto, sem ordem, sem ignorar maiúscula. Na dúvida, separa.

**O preço entra na junção da Frente de Caixa também.** O pedido define a regra única com "mesmo preço", e pede que o valor das duas comandas seja o de antes. Hoje
ela junta o Pão de R$ 9,10 com o de R$ 8,00 numa linha de R$ 8,00, e a conta perde R$ 2,20. Com a regra única, as duas linhas ficam separadas e o valor não muda. É
a única diferença além da observação, e só aparece quando o preço mudou no cadastro entre um lançamento e outro. `mesmaLinha` não mudou para quem soma no carrinho,
na espera e no carrinho guardado.

**A lista velha não ressuscita o que foi transferido, nem apaga o que chegou** (refeito no ajuste 1). O banco guarda, em `pending.itens_transferidos`, o que cada transferência mudou em cada linha: a
chave da tentativa, o uid e a diferença, negativa na origem e positiva no destino. Só as funções dele gravam a coluna; o que o app mandar nela é jogado fora. A linha leva em `transferencias` as
chaves por que passou, e o app as devolve com ela: a chave que falta é a transferência que o aparelho não viu. A quantidade gravada é a que ele mandou **mais** essas diferenças, nunca abaixo de zero:
- só a lista velha: na origem 3 menos 2 dá 1, no destino 1 mais 1 dá 2, e a linha que saiu inteira dá zero e não volta;
- a lista velha com um lançamento: 4 menos 1 dá 3, e o lançamento entra;
- a Frente de Caixa que somou 2 numa linha de 1 em que o celular pôs mais 1: 3 mais 1 dá 4, e nenhuma some.

A linha que o caixa tirou inteira sem ter visto a transferência fica com o que chegou nela. Para o banco saber o que ele via, a tela manda "uid#chave" junto dos uids de base (`oQueATelaConhecia`). E a marca
apagada da linha pela API é posta de volta pelo gatilho: sem isso, a lista certa do caixa pareceria velha, e a diferença seria descontada de novo.

O uid da linha que fica não muda: trocar o uid quebraria o preparo da cozinha e a contagem do "pedir a conta".

**A trava do garçom cura a lista velha em vez de recusar.** Se outro aparelho somou na mesma linha, a lista do garçom chega com a quantidade menor. A
`gravar_itens_comanda` fica com a maior e grava o lançamento dele: nenhum lançamento se perde. Só é recusada a linha que ele conhecia (está nos uids de base) e
não mandou de volta, que o celular nunca faz. Direto na tabela, que o celular não usa para itens, qualquer diminuição é recusada.

**Mais três caminhos que dariam no mesmo que tirar o item** entraram na trava, porque sem eles ela não valeria: marcar a comanda como fechada (ela some do salão, como a
apagada), pôr uma linha de valor negativo, e gravar um número que a tela e o banco leem diferente (o texto vazio, que vale 1 no banco e zero na tela; o "5e0", zero
no banco e cinco na tela). Nenhuma tela faz nada disso.

**O código da trava é próprio (`GMC09`), e não o de falta de permissão.** O `42501` faria a sessão reler o cadastro como se o cargo tivesse mudado. E é por ele que a
camada de dados (`dados/comandas.js`) reconhece a recusa e deixa a operação parada na fila. Ver o item seguinte.

**A venda que o caixa fez sem internet, com um garçom entrando depois no mesmo aparelho.** A fila tem a venda e a exclusão da comanda paga. A venda já esperava o
caixa voltar (rodada 212), mas a exclusão subia com o login do garçom. O banco não tem como separar essa exclusão de um abuso, e agora recusa. O reenvio descarta de vez
o que não é falha de rede, e a comanda paga voltaria a ficar aberta. Por isso a camada de dados marca essa recusa com `guardarNaFila`, o destino que o reenvio já conhecia para o que só uma pessoa resolve (rodada 210), com o motivo
"espera o caixa": a exclusão fica parada, e o que está atrás dela sobe. Quando entra um caixa, gerente ou administrador, o provedor das comandas a solta (`useSoltaOQueEsperaOCaixa`), antes da passada que o login dispara. Nenhuma linha do reenvio mudou. O mesmo vale para a transferência que o caixa fez sem internet.

**O que está parado não segura a lista do garçom** (refeito no ajuste 2). O app só relê as comandas ao voltar para a tela, ou quando o tempo real volta depois de cair, se nada na fila ainda vai subir: senão o que foi feito sem internet sumiria da tela.
Até o ajuste 1 a exclusão que esperava o caixa contava como "ainda vai subir", e a releitura ficava desligada por horas: a comanda paga em outro aparelho continuava aberta para o garçom, e o que ele lançava nela se perdia calado. Parada, ela não conta (`opNaoSobeAgora`
já pulava o que está guardado), não vai ao banco a cada minuto, e o indicador deixa de dizer "Enviando" para o que não sai. O que o próprio garçom lançou e ainda não subiu continua segurando a releitura, como tem de ser.

**A exclusão que esperou só leva o que o aparelho conhecia** (ajuste 1). Essa espera pelo caixa é nova, nasce desta rodada e pode levar horas, com a comanda paga aparecendo aberta para o salão. O que for lançado nela para o
cliente seguinte sairia junto quando a exclusão subisse, sem ser cobrado. Por isso a operação na fila guarda as linhas que o aparelho conhecia ao tirar a comanda da tela, e o banco (`excluir_comanda_conferida`) tira só essas, com a
cópia no arquivo. Se sobrou item ativo, a comanda continua aberta só com ele, e volta para a tela do aparelho que cobrou. Vale também sem garçom nenhum: a internet do caixa demora, e o salão continua lançando.
**Quem pagou leva os dados dele** (ajuste 2). A comanda que sobra fica sem o cliente vinculado, senão a conta seguinte iria para o fiado, ou para o CPF na nota, do cliente de antes, e a cópia no arquivo guarda de quem era. O pedido de conta dele termina junto (`comanda_fechada`). O pedido que já conta
alguma coisa do que ficou foi feito depois da conta, pelo cliente seguinte, e continua esperando: o banco compara o que ele anotou com o que saiu. A comanda que a Frente de Caixa esvaziou transferindo não foi paga, e não perde nada disso.
**A mesma comanda pode ter duas exclusões na fila** (ajuste 2): cobrada, ela volta para a tela com o que entrou depois, e é cobrada de novo sem internet. O reenvio só tira da fila no fim da passada, então a camada de dados guarda quais o banco já respondeu, e cada uma sobe com as linhas e a chave dela.
O reenvio passa só o id da comanda, e a fila é só leitura nesta rodada: quem acha as linhas na operação é a camada de dados (`excluirComanda`). A comanda que a Frente de Caixa esvazia transferindo sai pelo mesmo caminho, também com internet.

**Cozinha: a situação vai junto, calculada pela função.** O gatilho da rodada 251 procura a origem do item transferido comparando a linha inteira, e a marca nova
atrapalharia a comparação. A função faz melhor que procurar: ela sabe de onde veio cada unidade, e entrega ao destino as rodadas prontas. São as mesmas unidades
que o gatilho tira da origem (as menos adiantadas e, entre iguais, as mais novas), com as horas delas e sem o nome de quem preparou, que fica na origem.
**E a marca não atrapalha a transferência da Frente de Caixa** (ajuste 2). Com a lista atrasada, ela manda a linha sem a marca, o gatilho não achava a origem, e o hambúrguer pronto voltava para a cozinha como pedido novo. A função do banco que lê os itens para a cozinha
(`cozinha_itens_da_comanda`, da rodada 251) passa a lê-los sem a marca. É a única coisa que muda nela, e o guarda cobra que o resto seja igual à da 20270311.

**O papel da cozinha não sai de novo.** O computador do caixa imprime como pedido novo toda comanda com um `launched_at` que ele ainda não viu. É assim que o pedido do celular sai no papel,
e é por isso que a transferência da Frente de Caixa já imprime em dobro (resíduo 1). A linha que chega pelo celular leva a hora do lançamento em `lancado_em`, com `launched_at`
vazio, que esse computador ignora, em qualquer versão do app. A hora continua aparecendo na folha da comanda e contando no Painel do garçom. Vazio, e não ausente, porque o gatilho da cozinha procura
por ele quando a Frente de Caixa passar o mesmo item adiante (testado).

**A comanda em uso por outro aparelho é recusada também no banco** (`GMC07`), na origem e no destino. A tela já não deixa escolher, mas entre o toque e a gravação o caixa pode
ter aberto a de destino para receber, e o item que entrasse ali iria embora com ela sem ser cobrado.

**A resposta que se perdeu** (refeito no ajuste 1). Cada janela tem uma chave, mandada em toda tentativa e guardada nas duas comandas. Sem resposta, a tela relê as comandas e procura a
chave: se está lá, aconteceu; se não está, diz que nada mudou. Se nem a releitura responde, ainda não se sabe, e a pessoa **sai da janela e continua trabalhando**: a tentativa fica guardada na tela, sem a senha, e no lugar de "Transferir itens"
aquela comanda mostra "Conferir a transferência". O celular confere sozinho quando a internet volta, de meio em meio minuto e ao voltar para o app, e avisa o que aconteceu. Com a janela aberta também (ajuste 2): é a frase que está nela, e quem confere é a própria janela, para o resultado aparecer ali. Dá para sair também com a resposta ainda a caminho, que com a internet ruim
demora minutos. A mesma chave mandada de novo não transfere duas vezes, nem em duas conexões ao mesmo tempo, nem com o destino já pago (quem diz é a origem). A leitura vazia não prova nada (com o login vencido o banco devolve vazio sem erro), e a
tela não apaga comanda nenhuma por causa dela.

**A senha do gerente não fica no celular** (ajuste 1). Ela sai do campo em toda resposta que não seja a transferência feita, em todo passo para trás e quando a resposta se perde. O gerente digita, e o aparelho volta para a mão do garçom.

**O botão só aparece quando o banco tem a função.** A tela lê a coluna `itens_transferidos`, que nasceu com ela: ler uma coluna não faz nada, e chamar a função para testar gastaria uma recusa.

**A trilha é gravada pelo banco, no mesmo passo**, em `operator_logs`, com a mesma ação da Frente de Caixa (`itens:transferir`). Quem fez, o nome e o cargo são escritos pelo gatilho da
tabela (rodada 332), e não pelo aparelho. A frase que o Histórico de ações mostra é "Transferência: 3 itens da Comanda 5 para a Comanda 6, autorizada por Gil".

**O campo da senha virou um componente** (`SenhaDaGerencia`), usado por excluir item e por transferir: as mesmas palavras e a mesma aparência, sem cópia.

## 4. Arquivos
Novos:
- `supabase/migrations/20270521_transferir_itens_com_autorizacao.sql`, `scripts/cenarios-banco/210-transferir-itens-com-autorizacao.sql` e `src/lib/transferirItensComAutorizacaoSqlGuard.test.js`
- `src/features/comandas/regras/transferirItens.js`, `juntarNaTransferencia.js` e `juntarNaTransferencia.casos.js`, com os testes
- `src/features/comandas/hooks/useAcoesDeTransferencia.js` (com o teste no provedor de verdade) e `useTransferenciaDisponivel.js`
- `src/pages/mobile/sheets/comanda/TransferirItensSheet.jsx` e `.css`, `SenhaDaGerencia.jsx` e `.css`, e `src/pages/MobilePage.transferir.test.jsx`
- `src/pages/mobile/hooks/useTentativasDeTransferencia.js` e `src/features/comandas/exclusaoQueEsperou.test.jsx` (ajuste 1)
- `src/features/comandas/hooks/useSoltaOQueEsperaOCaixa.js`, com o teste (ajuste 2)
- `src/features/manuais/conteudo/transferir.test.js` e este spec

Alterados:
- `src/features/comandas/dados/comandas.js` (as chamadas novas, a marca da fila e a exclusão que esperou) e o teste; `regras/comandaItens.js` (o que o aparelho conhecia) e o teste; `regras/painelGarcom.js` (a hora em `lancado_em`) e o teste
- `src/context/ComandasProvider.jsx`: uma chamada ao gancho, duas ações a mais no valor, e no ajuste 1 a exclusão com as linhas, e no ajuste 2 a chamada ao gancho que solta o que esperava o caixa. Ver a seção 12
- `src/features/pdv/acoesTransferencia.js` (a TD118, duas linhas, e no ajuste 1 o que ela conhecia da origem vazia) e `PDVView.transferir.test.jsx`
- `src/pages/MobilePage.jsx`, `src/pages/mobile/hooks/useMobilePage.js`, `sheets/comanda/DetalheComandaSheet.jsx` e `.css`
- `src/features/manuais/conteudo/celular.js` e `vendas.js`, `regras/cargosDoManual.js`, e as contagens e listas nos testes (`cargosDoManual`, `manuaisPorCargo`, `Manuais`, `pedidoDaMesa`)
- `supabase/schema.sql` e `scripts/cenarios-banco/rodar.sh`, no próprio trecho
- `scripts/cenarios-banco/100-*.sql` e `141-*.sql`, um ponto em cada. Ver a seção 12
- notas em `specs/manuais-por-cargo.md`, `specs/permissoes-que-o-cargo-usa.md` e `specs/pedido-da-mesa-linha-separada.md`

`fimNoCelular.js` não mudou: o manual novo não termina em botão, porque ensina a própria tela do celular, como os outros do garçom.

## 5. Critérios de aceite
"Cenário 210.N" é o bloco N de `210-transferir-itens-com-autorizacao.sql`. Rodado no banco sem a migration, ele reprova em mais de cem pontos, e os 14 do bloco 4 (os caminhos legítimos)
passam antes e depois. Os critérios 36 a 46 são do ajuste 1 da revisão, e mudaram os de número 17, 25, 26, 32 e 34. Os de 47 a 54 são do ajuste 2, e mudaram os de número 32, 34 e 35.

**No banco, a transferência**
1. Tira da origem, soma no destino e refaz os dois totais num passo só, para uma comanda aberta e para uma nova, que nasce com a mesa e o apelido da origem. Prova: 210.7.
2. O garçom sem senha, com a senha errada, com a dele, com a de outro garçom, com a do gerente de outro estabelecimento e com a de um gerente desligado é recusado, e nada muda. Com a do
   gerente ou do administrador, transfere, e a resposta diz quem autorizou. Prova: 210.6.
3. O limite de tentativas é o mesmo do cancelamento de item, e as duas contam juntas. Senha em branco e as outras recusas não gastam tentativa. Prova: 210.6 e 210.9.
4. Caixa, gerente e administrador transferem sem senha, e a que mandarem não é olhada. O rebaixado com o token velho precisa dela; o desligado e o visitante são recusados. Prova: 210.6.
5. A comanda de outro estabelecimento, a que não existe e a que já fechou têm a mesma recusa, na origem e no destino. Prova: 210.9.
6. São recusados: mais do que a linha tem, item cancelado, item que saiu, quantidade zero, negativa ou quebrada, o mesmo item duas vezes, lista torta, destino igual à origem, dois destinos,
   nome comprido demais, comanda nova com nome de uma aberta, comanda em uso por outro aparelho, mensalidade em atraso, e a comanda do delivery, exista ou não. Prova: 210.9.
7. A linha que chega ganha uid próprio, e a junção no destino é a do app, nos vinte casos. Prova: 210.7, 210.8, `juntarNaTransferencia.test.js` e o guarda.
8. A origem sem item ativo sai das abertas, com a cópia no arquivo, também quando sobrou nela um item cancelado, e o número dela pode ser usado de novo. Prova: 210.10.
9. A trilha guarda quem fez, quem autorizou, a origem, o destino, os itens e a quantidade, e a senha não aparece em registro, erro, comanda nem resposta. Prova: 210.7 e o guarda.
10. Duas transferências cruzadas ao mesmo tempo terminam, uma depois da outra, sem perder nem dobrar item. Prova: 210.15, com três conexões de verdade.
11. A mesma tentativa mandada duas vezes, em seguida ou em duas conexões ao mesmo tempo, transfere uma vez. Prova: 210.11 e 210.15.
12. O que estava pronto, em preparo e na fila continua onde estava, na comanda nova e na que já tinha o item, com as horas certas. No salão inteiro não falta nem sobra nada para fazer, e nada sai de
    novo como pedido novo. Prova: 210.13, e o sorteio da seção 10.

**No banco, a trava do garçom**
13. Direto na tabela, ele não baixa a quantidade nem o preço, não tira a linha nem a lista, não troca uma linha por outra, não põe valor negativo nem número torto, não fecha e não apaga a comanda com
    item ativo, nem pelo "gravar ou trocar" da API. Prova: 210.2.
14. Pela `gravar_itens_comanda`, a linha que ele conhecia e não mandou é recusada, e a quantidade e o preço menores não valem. Prova: 210.3.
15. Nenhum caminho legítimo dele quebra: abrir, lançar, somar, observação, mesa e apelido, cliente e nota, pedido da mesa, a fila sem internet, a Ponte, a trava de edição, marcar o preparo, cancelar com a senha
    e apagar a comanda vazia. Prova: 210.4, igual no banco sem a migration.
16. A lista velha da fila não é recusada, o lançamento dele entra, e o que outro aparelho somou fica. Prova: 210.5, e o sorteio da seção 10.
17. A lista velha, do garçom ou do caixa, não traz de volta o que foi transferido, nem apaga o que chegou no destino, e quem já viu a transferência continua podendo mexer na linha. Prova: 210.12 e 210.17.
18. O caixa, o gerente e o administrador gravam como antes. Prova: 210.2, e os cenários das rodadas 207, 251, 320 e 335.

**No celular**
19. O garçom escolhe os itens, a comanda, digita a senha, e o banco recebe tudo de uma vez. O aviso diz quanto foi, para onde e quem autorizou. Prova: `MobilePage.transferir.test.jsx`, "escolhe os itens...". Visto falhando.
20. Só aparece o que foi lançado e ainda vale, com a escolha, a observação e a marca do pedido da mesa. O que está no carrinho não vai, e a janela diz. Prova: a mesma. Visto falhando.
21. Os destinos são as abertas do salão, em ordem, com busca, sem a própria e sem a do delivery. A em uso aparece parada, com o nome de quem está nela. Para uma nova, basta digitar o número. Prova: a mesma. Visto falhando.
22. Caixa, gerente e administrador não veem o campo da senha. Prova: a mesma. Visto falhando.
23. Sem internet o botão fica parado e diz "Precisa de internet", antes de a pessoa preencher. Prova: a mesma. Visto falhando.
24. Com a comanda travada por outro aparelho não há botão, e se ele entra com a janela aberta, ela fecha e a tela diz por quê. Prova: a mesma.
25. A resposta que se perdeu não deixa tentar de novo antes de conferir, e conferir não transfere. Prova: a mesma, e `useAcoesDeTransferencia.test.jsx`. Visto falhando.
26. A recusa da senha aparece no campo dela; o item que mudou volta para a escolha; o destino que fechou volta para a lista, sem perder os itens. A senha sai do campo (critério 40). Prova: a mesma. Visto falhando.
27. Em 360 px nada passa da largura, e todo botão da janela tem pelo menos 44 px. O campo da senha e a recusa dela ficam sempre à vista. Prova: medido num navegador, nas oito telas.

**Na Frente de Caixa**
28. A linha com outra observação fica separada no destino, com a observação dela, a que já estava não muda, e o valor das duas comandas é o de antes. Prova: `PDVView.transferir.test.jsx`, "a linha com outra observação não se junta no destino". Visto falhando.
29. Com a mesma observação continua numa linha só, e a regra de quem soma no carrinho não mudou. Prova: a mesma, `juntarNaTransferencia.test.js`, e os testes da rodada 340 sem mudança.

**Convivência e o resto**
30. Com o banco sem a migration o botão não aparece, e o resto da folha continua. Prova: `MobilePage.transferir.test.jsx` e `dados/comandas.test.js`.
31. O app velho com o banco novo lança, soma e cancela item: ele usa as mesmas funções, com os mesmos parâmetros. Prova: 210.4 e 210.5, que são as chamadas dele, e o cenário 100.
32. A exclusão da comanda paga pelo caixa, mandada com o login do garçom, fica parada na fila até o caixa entrar, sem voltar ao banco a cada minuto, e o resto da fila sobe. Prova: `dados/comandas.test.js`, "no reenvio da fila...". Visto falhando.
33. O garçom de fábrica lê 10 manuais, com o novo entre eles, e o caixa não o lê. Prova: `cargosDoManual.test.js`, `manuaisPorCargo.test.jsx`, `Manuais.test.jsx`. Visto falhando.
34. Cada conferência do guarda SQL está viva: tirado do SQL o trecho que ela procura, ela reclama. Prova: o próprio guarda, 73 trechos.
35. A volta atrás da seção 8 deixa o banco como estava. Prova: rodada no banco local, também nos ajustes 1 e 2, com os cenários 100 e 141 de antes inteiros verdes depois dela, e a migration aplicando de novo.

**Do ajuste 1 da revisão** (todos vistos falhando antes)
36. Sem internet no meio da transferência, a pessoa sai da janela (em "Conferir depois", no X ou no fundo), lança em outra comanda, e ao voltar só pode conferir. Prova: `MobilePage.transferir.test.jsx`, "sem internet, a pessoa sai da janela..." e "o toque ... sai da janela".
37. Quando a internet volta, o celular confere sozinho e avisa o que aconteceu, dizendo a comanda de onde os itens saíram. Se não aconteceu, "Transferir itens" volta, com a mesma chave. Sem resposta de novo, tenta a cada 30 segundos, e para quando as duas comandas já saíram das abertas. Prova: a mesma.
38. Com a resposta ainda a caminho também dá para sair, e a transferência ou a recusa que chega depois é avisada. Prova: a mesma.
39. A mesma tentativa com o destino já pago não transfere de novo, e a frase não inventa para onde foi. Prova: 210.11, `useAcoesDeTransferencia.test.jsx` e a mesma.
40. A senha sai do campo no Voltar, no item que mudou, no destino recusado, na falha, na senha errada e na resposta perdida, e não vai no que fica guardado para conferir. Prova: a mesma, "a senha do gerente não fica no celular".
41. A Frente de Caixa com a lista atrasada transfere para uma linha que o celular mexeu, de uma linha dessas, ou a linha inteira, e a soma do salão é a mesma. Quando os dois tiram mais do que havia, aparece a mais, nunca some. Prova: 210.17, e o sorteio da seção 13.
42. O lançamento do garçom com a lista velha na linha transferida entra, em parte e inteira. Prova: 210.17.
43. A marca apagada ou inventada pela API não muda a conta de ninguém. Prova: 210.17.
44. O caixa cobra sem internet e sai, um garçom entra no aparelho e lança uma Picanha na comanda paga: quando o caixa volta, só o que foi pago sai, a Picanha fica na comanda, aberta, e aparece na tela dele. Prova: 210.18 e `exclusaoQueEsperou.test.jsx`, na fila e no provedor de verdade.
45. O que foi pago vai para o arquivo com a conta dele, a exclusão mandada duas vezes não tira mais nada, a lista velha de outro celular não traz de volta o que foi pago, a cozinha fica com o que falta fazer, e o garçom, o visitante, o outro estabelecimento e a mensalidade em atraso são recusados como na exclusão de antes. Prova: 210.18.
46. O manual diz para quem é a senha: a do garçom não autoriza, e caixa, gerente e administrador não a digitam. Prova: `transferir.test.js`.

**Do ajuste 2 da revisão** (todos vistos falhando antes, menos o 49, que protege o que já valia)
47. Com a exclusão da comanda paga parada na fila e o garçom logado, o tempo real que volta, e a volta ao app, trazem a comanda aberta em outro aparelho e tiram a que foi paga lá. Prova: `exclusaoQueEsperou.test.jsx`, "o que espera o caixa não para a lista do garçom", no provedor e na fila de verdade.
48. O mesmo com a linha inteira que o caixa transferiu sem internet, e as duas sobem quando ele volta ao aparelho. Prova: a mesma.
49. O que o próprio garçom lançou e ainda não subiu continua segurando a releitura, e não some da tela dele. Prova: a mesma.
50. Quem entra só solta o que é do estabelecimento dele, e só o que esperava o caixa: a venda guardada pelo desconto continua guardada. O garçom não solta, nem a aba do caixa quando o login do navegador já é o do garçom, e ao recarregar a página a operação é solta quando a fila do aparelho chega. Prova: `dados/comandas.test.js`, "quem entra só solta...", e `useSoltaOQueEsperaOCaixa.test.jsx`.
51. Duas exclusões da mesma comanda na fila sobem cada uma com as linhas e a chave dela, também quando a internet cai no meio, e a comanda cobrada pela segunda vez sai. Prova: `exclusaoQueEsperou.test.jsx`, "duas exclusões da mesma comanda na fila", e `dados/comandas.test.js`.
52. O item pronto que a Frente de Caixa, com a lista atrasada, passa adiante de uma linha que o celular mexeu continua pronto, em uma unidade, em duas e para uma comanda nova. Prova: 210.13, e o sorteio da seção 14.
53. A comanda que sobra da exclusão fica sem o cliente e sem o pedido de conta de quem pagou, no banco e na resposta. A cópia no arquivo guarda o cliente, o pedido feito depois pelo cliente seguinte continua esperando, o de outro estabelecimento não é tocado, e sem conta paga nada disso muda. Prova: 210.18.
54. Com a janela sem resposta aberta, a internet que volta faz o celular conferir sem nenhum toque: a janela fecha com o aviso, ou diz que nada mudou e devolve o botão de transferir. Com o link caído e o aparelho dizendo que há internet, tenta de meio em meio minuto. Prova: `MobilePage.transferir.test.jsx`, "com a janela aberta, também...".

## 6. Edge cases
- **Comanda antiga, com linha sem uid:** transfere pela posição, conferindo nome e preço, e a trava a conhece pelos dois. Cenário 210.14.
- **O item vendido por peso (0,350):** vai inteiro ou não vai.
- **O mesmo produto lançado antes e depois de deixar de ir para a cozinha:** as duas linhas não somam na transferência do celular, senão a que não vai entraria na fila da outra. É a única condição que só o banco tem, e
  existe por causa da cozinha, não da conta.
- **A comanda que pediu a conta:** a folha dela não segura mais a comanda, mas a janela de transferir segura, como a de excluir item, porque muda o total.
- **A primeira tentativa aconteceu depois de a pessoa mudar a escolha:** a segunda não transfere nada, e o aviso diz "Os itens já tinham ido para a Comanda 6. Confira as duas comandas.", sem contar os de agora.
- **O destino daquela tentativa já foi pago:** o aviso diz "Os itens já tinham ido para outra comanda, que não está mais aberta.".
- **Duas transferências sem resposta, de comandas diferentes:** cada comanda guarda a sua, e o celular confere as duas.
- **O garçom recarrega a página com a exclusão parada:** ela continua parada, e as comandas são relidas. **O caixa recarrega** com alguma coisa ainda parada: ela é solta quando a fila guardada no aparelho termina de ser lida.
- **A pessoa recarrega a página devendo uma resposta:** a tentativa sai da memória, e as comandas são lidas do banco, já como ficaram.
- **O destino some da lista com a janela no último passo:** o banco recusa, e a janela volta para a lista de comandas.
- **Outro aparelho abre o mesmo número no meio:** o banco recusa a comanda nova, e a janela volta para a lista, onde ela já aparece.
- **O gerente troca de senha, ou é desligado, no meio:** vale o cadastro na hora do toque.
- **Quem transfere para uma comanda nova** fica como garçom dela, como na Frente de Caixa.
- **Duas comandas do delivery com nome igual ao do salão:** a comparação de nome pula o espelho, como o app já fazia.

## 7. Ordem segura de publicação
1. **O app primeiro.** Sem a migration, a única diferença que se vê é a TD118 na Frente de Caixa e o manual novo. O botão do celular não aparece.
2. **Esperar os aparelhos recarregarem**, de preferência com as filas sem internet vazias. O app velho com o banco novo funciona, com uma exceção: a exclusão da comanda paga pelo caixa, reenviada com o login de um garçom no
   mesmo aparelho, seria descartada em vez de esperar. E o app velho da Frente de Caixa não diz ao banco as transferências que já via: ao transferir inteira uma linha em que o celular somou, a parte do celular continua na origem, e aparece a mais.
   A exclusão que uma versão antiga guardou na fila não leva as linhas, e apaga a comanda inteira, como hoje. Com o banco sem a migration nada fica parado: quem recusa é ela.
3. **A migration `20270521_transferir_itens_com_autorizacao.sql`**, no SQL Editor, como um arquivo só, fora do horário de pico. Ela pede a tabela das comandas por um instante e desiste em 5 segundos se houver consulta longa: se
   vier "canceling statement due to lock timeout", nada mudou, e é só rodar de novo. O botão aparece quando a pessoa volta para o app.
4. **Conferir com o login do garçom:** abrir uma comanda, "Transferir itens", uma senha errada (recusa), a do gerente (vai), e o Histórico de ações com o nome de quem autorizou. E lançar um pedido normal.

Ninguém aplica a migration nesta rodada: o dono decide depois.

## 8. Como voltar atrás
**Só o app:** desfazer o commit. O banco novo com o app velho funciona (seção 7). Um cuidado: o app velho não solta o que esperava o caixa. Antes de voltar, um caixa, gerente ou administrador entra em cada aparelho dividido com o garçom, com internet. A comanda paga que ficasse parada continuaria aberta.

**O banco:** o texto abaixo, no SQL Editor, inteiro. No lugar marcado entram a função `gravar_itens_comanda` da `20270209_cancelar_comanda_e_item_com_autorizacao.sql`, do `CREATE OR REPLACE FUNCTION` ao `$fn$;`, e a `cozinha_itens_da_comanda` da `20270311_cozinha_por_rodada.sql`, do `CREATE OR REPLACE FUNCTION` ao `$$;`. O gatilho sai primeiro, porque
com ele e a função antiga a lista velha do garçom seria recusada. A coluna sai junto: é por ela que o app sabe que pode mostrar o botão. O que já foi transferido fica como está.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS pending_garcom_nao_tira_item ON public.pending;

-- AQUI: a função public.gravar_itens_comanda da 20270209, inteira.
-- E AQUI: a função public.cozinha_itens_da_comanda da 20270311, inteira.

DROP FUNCTION IF EXISTS public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.excluir_comanda_conferida(text, jsonb, text);
DROP FUNCTION IF EXISTS public.comanda_garcom_nao_tira_item();
DROP FUNCTION IF EXISTS public.com_as_transferencias(jsonb, jsonb);
DROP FUNCTION IF EXISTS public.comanda_depois_da_transferencia(public.pending);
DROP FUNCTION IF EXISTS public.junta_na_transferencia(jsonb, jsonb);
DROP FUNCTION IF EXISTS public.itens_da_comanda_baixaram(jsonb, jsonb);
DROP FUNCTION IF EXISTS public.linhas_ativas_da_comanda(jsonb);
DROP FUNCTION IF EXISTS public.numero_do_item(jsonb, numeric);
DROP FUNCTION IF EXISTS public.so_lanca_na_comanda();
ALTER TABLE public.pending DROP COLUMN IF EXISTS itens_transferidos;
SELECT public.vigia_aceitar('volta_20270521');
COMMIT;
```

Rodado no banco local depois da migration, com os cenários 100 e 141 de antes inteiros verdes e a migration aplicando de novo em seguida (critério 35).

## 9. Por que é intuitivo
- **Uma pergunta por vez**, com a palavra que o garçom usa: "O que vai mudar de comanda?", "Para onde vão os 2 itens?", e a conferência. O alto diz de qual comanda e em que passo ele está.
- **O botão de baixo diz sempre o que falta ou o que vai acontecer**: "Escolha os itens", "Continuar com 2 itens", "Digite a senha", "Transferir 2 itens". Não há botão que falhe para a pessoa descobrir por quê.
- **Um campo só para achar e para abrir**: digitou o número, a comanda aberta aparece; se não existe, a primeira linha oferece abrir. Não dá para criar uma repetida, porque a que existe é a que aparece.
- **A última tela repete tudo antes de mudar qualquer coisa**: de onde, para onde, quais itens, com a observação e o sabor de cada linha.
- **A senha é o mesmo campo de excluir item**, com as mesmas palavras. Quem já autorizou um cancelamento sabe o que fazer.
- **O que não dá para fazer se explica antes**: sem internet o botão já diz, e a comanda em uso aparece parada com o nome de quem está nela.
- **Quando a internet cai no meio, a tela não deixa adivinhar nem prende ninguém**: diz que ainda não se sabe, mostra o que foi mandado e oferece "Conferir as comandas" ou "Conferir depois". Sem internet, só a saída fica acesa. O celular confere sozinho, também com a janela aberta, e
  conta, e a comanda mostra "Conferir a transferência, ainda sem resposta" no lugar do botão de sempre.
- **Alvos grandes em 360 px**: mais e menos de 44 px, linhas de 56, e o nome do item inteiro como atalho para levar todas as unidades.

## 10. Resultado da verificação (2026-12-30)
Os números desta seção são os da construção. Os do ajuste 1 estão na seção 13, e os do ajuste 2, na 14.

- **159 testes novos**: 63 do guarda SQL, 26 da tela do celular, 21 da junção, 18 das regras da janela, 15 do provedor, 6 da camada de dados, 5 da Frente de Caixa, 4 dos manuais e 1 do Painel do garçom. Vistos falhando antes, pelo
  motivo do critério: a tela sem o botão, o provedor e a camada de dados sem as ações, a junção com a regra de antes, os manuais sem o artigo, e o cenário no banco sem a migration.
- **Lint** sem erro. **Suíte** inteira verde, 15.375 testes em 901 arquivos. **Build** limpo.
- **Cenários de banco:** 4.409 conferências, nenhuma falha. São 148 do cenário 210 e uma da migration aplicando duas vezes.
- **Telas** vistas num navegador em 360 por 640: a folha com e sem internet, e os três passos da janela com a comanda nova, a senha recusada e a resposta perdida. A primeira versão deixava a recusa da senha fora da tela com muitos itens; o campo foi para o rodapé.

**Sorteios, além dos casos escritos** (no banco local, fora do cenário):
- 580 transferências sorteadas na versão final, e mais de 3.300 nas anteriores: linhas com preços, observações, donos e lançamentos diferentes, cada unidade numa situação da cozinha, para comanda aberta e nova. Em nenhuma o valor das comandas, a lista de itens
  ou o que falta fazer em cada situação mudou, e em nenhuma a lista velha mandada em seguida, por garçom ou caixa, mexeu no que foi transferido. O sorteio achou o caso do produto que deixou de ir para a cozinha (seção 6).
- 4.000 listas velhas de garçom por passada, contra comandas mexidas por outro aparelho (quantidade, preço, cancelamento, linha tirada, linha nova, uid repetido e linha sem uid). Nenhuma foi recusada, nenhuma perdeu o lançamento, nenhuma baixou nada. O sorteio achou uma recusa
  indevida com dois itens de mesmo uid, corrigida.

**Segurança, o que foi conferido na construção** (a revisão com as skills é a próxima etapa):
- *Outro estabelecimento:* toda leitura e gravação da função filtra pelo estabelecimento do login, também a busca pela chave da tentativa, e a comanda de fora tem a mesma recusa da que não existe. Cenário 210.9 e 210.11, e o guarda.
- *Testar senha por aqui:* o limite é o do cancelamento, na mesma tabela; a errada devolve em vez de desfazer a contagem; as outras recusas vêm antes e não dizem nada da senha; e quem não precisa de senha não a tem conferida.
- *Corrida:* as duas comandas travadas na ordem do id, a comanda nova com uma trava pelo nome, e a chave da tentativa procurada depois da trava.
- *Testar senha pela exclusão que esperou:* ela não recebe senha, e com item ativo só passa quem é caixa, gerente ou administrador no token, como na exclusão direta.
- *O que a função devolve:* as duas comandas, com o que a tela mostra, e o nome de quem autorizou. Nada que o login não leia já.
- *A trava por dentro:* decide por `current_user`, como as das rodadas 207 e 335, então a função dela passa e o navegador não. Achado na construção e fechado: o número que a tela e o banco leem diferente.

**Tempo:** lançar numa comanda de 41 linhas passa de cerca de 5 para 8 milissegundos no banco local para o garçom, e não muda para o caixa.

## 11. Para o integrador
**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`**, texto novo, na parte das comandas:

> **Transferir itens** (rodada 342). A Frente de Caixa transfere itens lançados entre comandas sem senha. Pelo celular, na folha da comanda, o garçom também transfere, só com a senha de um gerente ou administrador ativo do
> estabelecimento, conferida no banco no mesmo passo (`transferir_itens_comanda`, migration 20270521). Caixa, gerente e administrador, no celular, não precisam dela. A trilha guarda quem transferiu, quem autorizou, as comandas, os
> itens e a quantidade. No destino, só viram uma linha os itens com o mesmo produto, as mesmas escolhas, o mesmo preço, o mesmo dono (o pedido da mesa e o da equipe) e as mesmas observações: a regra é a mesma na Frente de Caixa e no banco. O item transferido leva a
> situação da cozinha. A comanda do delivery não entra, e a que está em uso por outro aparelho espera.
>
> **O garçom não tira item já lançado sem a senha** (a parte dele na TD040): o banco recusa baixar quantidade ou preço, tirar a linha, fechar e apagar a comanda com item ativo, por qualquer caminho. Lançar, somar, mudar mesa e apelido e marcar o preparo continuam livres. Se ele lançou sem internet e outro
> aparelho mexeu na mesma linha, vale a maior quantidade, e o lançamento dele entra. Para tirar, a lixeira do item ou "Transferir itens", com a senha.
>
> **A comanda cobrada sem internet** sai das abertas quando a fila do aparelho sobe. Se o garçom está nele, ela espera um caixa, gerente ou administrador entrar ali, e até lá aparece aberta. Só sai o que o aparelho conhecia ao cobrar: o que
> foi lançado depois continua na comanda, para ser cobrado, sem o cliente nem o pedido de conta de quem já pagou.

No mesmo arquivo, a frase da rodada 319, "Transferir itens vem com a Frente de Caixa, e não é uma permissão à parte.", ganha o fim: "O garçom transfere pelo celular, com a senha de um gerente ou administrador (rodada 342)."

**`docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`**, no item "Item transferido leva a situação dele": "Pelo celular (rodada 342) quem leva é a própria função do banco, unidade por unidade, e o item não sai de novo no papel."

**`src/features/manuais/conteudo/equipe.js`**, fora do território desta rodada, dois textos que continuam certos e ficam incompletos:
- em `equipe-senha-de-gerente`, "Quando o sistema pede", um passo novo depois do de cancelar item: `Para o garçom passar itens de uma comanda para outra pelo celular.`
- em `equipe-permissoes-por-cargo`, a frase "Passar itens de uma comanda para outra vem junto com a “Frente de Caixa (PDV)”. Não é um acesso à parte." ganha o fim: `O garçom faz isso pelo celular, com a senha do administrador ou do gerente.`

**`src/features/caixa/regras/esperaDaFila.js`**, fora do território. **A rodada não depende dela para subir** (seção 14): a releitura voltou a funcionar sem tocar nesse arquivo. Fica uma melhoria do indicador. Com o garçom no aparelho e uma exclusão parada, ele não diz nada; antes dizia "Enviando", o que não era verdade.
Para ele dizer "Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho", são quatro linhas, experimentadas nesta rodada com os testes de `src/context`, `src/app`, `src/features/caixa`, `src/features/sessao` e `src/pages/desktop` verdes, sem mudar nenhum, e desfeitas em seguida:

```js
/** Parada sem aviso próprio: o banco só a aceita do caixa, do gerente ou do admin (rodada 342). */
const esperaOCaixa = (op) => op?.retida?.motivo === "espera_o_caixa";
// resumoDaEspera e pendenciasDaSessao, no filtro:   && !op.retida   vira   && (!op.retida || esperaOCaixa(op))
// resumoDaEspera, na conta:   (op) => opEsperaQuemGrava(op, ops, cargo)   vira   (op) => esperaOCaixa(op) || opEsperaQuemGrava(op, ops, cargo)
```

A linha `delete: FRENTE_DE_CAIXA` em `QUEM_GRAVA`, que o ajuste 1 sugeria aqui, não é o melhor caminho: não alcança a transferência recusada (`update_itens`), segura também a exclusão que o banco aceitaria do garçom (a comanda sem item ativo), e muda três testes fora do território, e não um.

**`src/app/CoordenacaoDaCarga.jsx`**, fora do território, só o comentário da `filaVazia`: "todo cargo grava comanda, então o que espera nunca é comanda" deixou de ser verdade. O que espera pode ser a exclusão da comanda paga, ou a transferência do caixa, e nenhuma das duas impede reler. O mesmo vale para a frase de `opNaoSobeAgora`.

**`src/app/useDrenoFilaOffline.js`**, fora do território: nada a mudar. O ajuste 1 dizia que passar a operação no lugar do id "não muda o que acontece", e **não era verdade**: com duas exclusões da mesma comanda, a camada de dados achava sempre a primeira. Está corrigido na camada de dados (critério 51).

**Backlog:** TD118 resolvida. TD116, transferir itens resolvido no código, à espera da migration; abertos, mudar a mesa pelo celular e a Ficha Técnica. TD040, a parte do garçom resolvida no código, à espera da migration; a do caixa, do gerente e do administrador continua aberta.

**Notas de atualização:** "Celular do garçom: agora dá para transferir itens de uma comanda para outra, com a senha de um gerente ou administrador." e "Frente de Caixa: ao transferir, o item com observação diferente, como 'sem glúten', fica em outra linha, e a observação não se perde mais."

## 12. Fora do território, com o motivo
- **`src/context/ComandasProvider.jsx`** (12 linhas): o território autoriza "o provider" das comandas, mas ele mora em `src/context/`, listado como só leitura. É o dono da lista das comandas abertas, e sem ele a tela não mostraria o que o banco devolveu. A lógica toda ficou no gancho, em `src/features/comandas/hooks/`. No ajuste 1 mudaram nele a exclusão (`removePending`, com as linhas) e os uids de base das gravações, e no ajuste 2, duas linhas: a importação e a chamada de `useSoltaOQueEsperaOCaixa`.
- **`src/context/bancoDaTrocaDeLogin.js`** (5 linhas, ajuste 1): é o banco falso dos testes da troca de login. Ele respondia nulo a toda função que não conhece, e a exclusão da fila agora sobe por uma. Ganhou a função, que apaga e registra como a de antes; nenhuma conferência dos testes mudou.
- **`src/features/pdv/acoesTransferencia.js`** (uma linha, ajuste 1), que o território abria só para a TD118: a origem que ficou vazia sai dizendo o que a tela conhecia dela. Sem isso, o que o celular pôs nela no meio tempo, que o banco acabou de guardar, seria apagado na chamada seguinte.
- **`scripts/cenarios-banco/100-*.sql` e `141-*.sql`**, um ponto em cada: usavam o garçom para apagar uma comanda com item ativo e para tirar uma linha pela API, que é o que esta rodada passa a recusar. No 100, a recusa ao garçom virou mais uma conferência, e quem fecha é o caixa. No 141, a linha extra fica na lista. O que os dois provavam continua provado.

## 13. Ajuste 1 da revisão (2026-12-30)
A revisão independente pediu três correções obrigatórias e quatro menores. As sete foram confirmadas no código e corrigidas.

| Ponto | Era assim? | O que mudou |
|---|---|---|
| O garçom preso na janela sem internet | Sim. A janela escondia as saídas, e o único botão falhava | "Conferir depois", o X e o fundo saem. A tentativa mora na tela (`useTentativasDeTransferencia`), a comanda mostra "Conferir a transferência", e o celular confere sozinho. Sai também com a resposta a caminho. Critérios 36 a 38 |
| A trava faz perder lançamento | Sim. A espera pelo caixa é desta rodada, e a exclusão levava a comanda inteira | A exclusão da fila guarda o que o aparelho conhecia, e a função `excluir_comanda_conferida` só tira isso. **Não exigiu mexer em `useDrenoFilaOffline.js`:** a camada de dados acha as linhas na própria operação. Critérios 44 e 45, e o resíduo 5 reescrito |
| Item some das duas comandas com a lista atrasada do caixa | Sim. No sorteio, a versão da construção perdeu item em 500 de 1.500 rodadas | A coluna guarda a diferença de cada transferência, e a mescla soma. Critérios 41 a 43. Além do que a revisão descreveu, a linha tirada inteira e a comanda esvaziada pela Frente de Caixa tinham o mesmo defeito, e entraram |
| A mesma chave transfere duas vezes com o destino pago | Sim | A origem também responde pela tentativa. Critério 39 |
| A senha do gerente fica no campo | Sim | Sai em toda resposta e em todo passo para trás, também quando é a senha que foi recusada. Critério 40 |
| O manual erra para quem não é garçom | Sim | Diz para quem vale cada coisa, e ensina o "Conferir depois". Critério 46 |
| O caminho da API que não estava nos resíduos | Sim | Resíduo 11. A marca `transferencia` inventada, que a revisão citou, não faz mais nada: a diferença é da coluna, que o app não grava |

**Verificação do ajuste**
- **52 testes a mais**: 19 do guarda SQL, 18 da tela do celular, 5 da camada de dados, 4 do provedor, 4 do caminho inteiro da exclusão na fila e 2 das regras. Vistos falhando antes, 34 no app e 15 pontos no cenário do banco (que para no primeiro
  de cada bloco), cada um pelo defeito que a revisão descreveu.
- **Lint** sem erro. **Suíte** inteira verde, 15.427 testes em 902 arquivos. **Build** limpo.
- **Cenários de banco:** 4.445 conferências, nenhuma falha. São 184 do cenário 210, com os blocos 17 e 18 novos.
- **Sorteio da lista atrasada:** 1.500 rodadas de um salão de três comandas, em que o celular transfere e a fila da Frente de Caixa sobe depois, com o que ela via. Com a migration da construção, a soma caiu em 500. Com esta, em nenhuma. Em 354 aparece a mais, quando
  os dois tiraram da mesma linha mais do que havia.
- **Sorteio da exclusão que esperou:** 1.500 comandas cobradas, com lançamentos e transferências depois da conta, e a exclusão mandada duas vezes. Em todas ficou exatamente o que entrou depois, também na cozinha.
- **Volta atrás** da seção 8 rodada de novo no banco local (critério 35).
- **Telas** vistas num navegador em 360 por 640: a janela sem resposta, com e sem internet, e a folha com "Conferir a transferência". Todo botão tem pelo menos 44 px, e nada passa da largura.
- **Tempo:** lançar numa comanda de 41 linhas continua no mesmo patamar da construção (10 a 12 milissegundos no banco local, medidos lado a lado).

## 14. Ajuste 2 da revisão (2026-12-30)
A revisão independente pediu uma correção obrigatória e quatro menores. As cinco foram confirmadas no código, com teste, e corrigidas.

| Ponto | Era assim? | O que mudou |
|---|---|---|
| A operação presa na fila desliga a releitura das comandas no aparelho do garçom | Sim, pelo tempo real e ao voltar para o app, com a exclusão e com a linha inteira transferida | A recusa do banco (GMC09) passa a deixar a operação parada na fila, e o que está parado já não segurava a releitura. Quando entra quem pode, ela é solta e sobe. **O caminho não é o da linha `delete: FRENTE_DE_CAIXA`**, ver abaixo. Critérios 47 a 50 |
| Duas exclusões da mesma comanda: a segunda sobe com as linhas da primeira | Sim, e a comanda paga ficava aberta | A camada de dados guarda quais exclusões o banco já respondeu. A frase errada da seção 11 foi corrigida. Critério 51 |
| O item pronto volta para a cozinha quando o caixa transfere com a lista atrasada | Sim. No sorteio, em 514 de 1.000 rodadas | A cozinha lê o item sem a marca da transferência: `cozinha_itens_da_comanda`, recriada na 20270521, com uma mudança só. As quatro comparações passam por ela. Critério 52 |
| A comanda que sobra continua com o cliente e o pedido de conta de quem pagou | Sim | Os dois saem. O pedido feito depois, pelo cliente seguinte, fica, o que a correção sugerida não previa. A mesa, o apelido e a observação ficam, de propósito (resíduo 14). Critério 53 |
| A janela aberta promete conferir sozinha e não confere | Sim | Confere, pela própria janela, para mostrar ali o resultado. A frase ficou como estava, e agora é verdade. Critério 54 |

**Por que não pela linha de `esperaDaFila.js`.** Os arquivos da fila e da carga são só leitura nesta rodada, e não foi preciso pedir a liberação deles: a camada de dados já escolhe o destino da recusa, e `guardarNaFila` é um dos que o reenvio conhece desde a rodada 210. Com isso, `filaVazia` e `telaPorSubir`, em
`CoordenacaoDaCarga.jsx`, voltam a funcionar sem mudar uma linha. A linha sugerida foi experimentada e desfeita: não alcança a transferência recusada (`update_itens`), segura a exclusão que o banco aceitaria do garçom, e muda três testes fora do território. **A rodada pode subir sem mexer nesses arquivos.** O que ficou para o integrador é
o texto do indicador, opcional, na seção 11.

O que esse caminho pede em troca: a operação parada precisa de alguém que a solte. Quem solta é o provedor das comandas, ao entrar um caixa, gerente ou administrador, ao recarregar a página com ele, e quando a fila guardada no aparelho termina de ser lida. Voltar para uma versão antiga do app pede o cuidado da seção 8.

**Verificação do ajuste**
- **19 testes a mais**: 6 do caminho inteiro da exclusão na fila, 5 do guarda SQL, 3 da tela do celular, 3 do gancho que solta e 2 da camada de dados. Três testes que conferiam a marca antiga da fila (`manterNaFila`) passaram a conferir a nova, e o do reenvio ficou mais exigente: a exclusão parada não volta ao banco.
  Vistos falhando antes, 15 no app e 5 pontos no cenário do banco, cada um pelo defeito que a revisão descreveu. Os do gancho nasceram com ele, e cada conferência foi provada tirando do código o que ela protege.
- **Um teste do ajuste 1 falhava com a máquina ocupada**, "sem internet, a pessoa sai da janela...": a folha da comanda 6 abre sozinha 80 milissegundos depois do lançamento, e o teste tocava na comanda 5 antes dela. Agora ele espera a folha e a fecha, como a pessoa faria. Com oito cópias rodando juntas, falhava em 12 de 24 vezes, e agora em nenhuma.
- **Lint** sem erro. **Suíte** inteira verde, 15.446 testes em 903 arquivos, com o limite de tempo de cada teste alargado na linha de comando, porque outras rodadas ocupavam a máquina. Com o limite de sempre, dois testes que leem o código inteiro passaram dos 5 segundos em cada
  uma das duas rodadas completas, e os três arquivos deles passam sozinhos. **Build** limpo.
- **Cenários de banco:** 4.458 conferências, nenhuma falha. São 197 do cenário 210, treze a mais, nos blocos 13 e 18.
- **Sorteio da cozinha com a lista atrasada:** 1.000 rodadas em que o celular leva uma parte de uma linha pronta e a Frente de Caixa, com o que via antes, passa outra adiante. Com a migration do ajuste 1, item pronto voltou para a fila em 514. Com esta, em nenhuma. Em nenhuma sumiu item.
- **Volta atrás** da seção 8 rodada de novo no banco local (critério 35).

## Resíduos
1. **A Frente de Caixa imprime de novo na cozinha o que transfere.** Com "Imprimir ao lançar" ligado, o computador do caixa vê o `launched_at` na comanda de destino como um lançamento que ainda não imprimiu. Anterior a esta rodada, achado nela, e não mudou, como o pedido manda. A saída é a de aqui: `launched_at` vazio e a hora em `lancado_em`.
2. **O pedido lançado com o computador do caixa fora do ar e transferido pelo celular antes de ele voltar não sai no papel.** O painel da cozinha mostra. É o outro lado do item anterior: entre imprimir em dobro em toda transferência e deixar de imprimir nesse caso raro, ficou o segundo.
3. **A lista velha ainda pode trazer de volta o que a Frente de Caixa transferiu**, como hoje: ela grava a comanda direto e não deixa as marcas. Fecha quando a transferência dela usar a mesma função. É da mesma família, e anterior (rodada 207), a soma dela numa linha de que outro aparelho
   cancelou uma parte sem ela ver: vale a do banco, e a soma se perde.
4. **O caixa que transfere sem internet uma parte de uma linha, sai, e um garçom entra no mesmo aparelho:** o banco não separa essa lista de uma lista velha do garçom, fica com a quantidade maior, e a parte transferida aparece nas duas comandas. Nada se perde, e dá para ver. A linha inteira e a comanda paga esperam o caixa (seção 3).
5. **A comanda paga sem internet fica aberta no salão até um caixa entrar naquele aparelho, e essa espera é nova.** Antes desta rodada, a exclusão subia na hora com o login do garçom. Agora o banco a recusa, porque não tem como separá-la de um abuso, e ela pode esperar horas. O que é lançado
   nesse intervalo não se perde mais (ajuste 1), mas a comanda mostra o que já foi pago junto do que é novo: quem a cobrar em outro aparelho antes de a exclusão subir cobra as duas coisas. O indicador do aparelho não diz nada enquanto isso, e as linhas de `esperaDaFila.js` da seção 11 o fazem dizer que espera o caixa.
6. **Pela API, o garçom ainda escreve o total da comanda** (a coluna) sem mexer nos itens. A lista do salão mostraria outro valor até o próximo lançamento; a cobrança soma os itens e não muda.
7. **Pela API, o garçom ainda cria uma comanda que já nasce fechada**, que não aparece no salão e que a cozinha prepararia. É da família da TD092, e não tira nada que já estava lançado.
8. **O pedido lançado sem internet numa comanda que saiu das abertas nesse meio tempo** (paga ou esvaziada) some calado: a gravação não acha a comanda e volta sem erro. Anterior, vale para qualquer comanda fechada, e a transferência é mais um jeito de esvaziar.
9. **O gerente dono da senha pode ser o de sempre:** a senha certa zera as tentativas, e quem já sabe uma intercala acertos e chutes (TD043, anterior).
10. **O caixa, o gerente e o administrador** continuam podendo tirar item pela API sem senha: o resto da TD040.
11. **Pela API, o garçom ainda muda o nome, o produto, a observação e as marcas de uma linha já lançada** (o que vai ou não para a cozinha, a hora, o pedido da mesa), desde que a quantidade e o preço não desçam. A conta não baixa, mas a comanda pode dizer outro produto pelo mesmo preço, e a cozinha pode não receber o item. Nenhuma tela faz isso.
12. **O sistema fechado com a tentativa sem resposta** perde só o aviso: as comandas abrem como o banco as deixou.
13. **Os avisos do celular ficam atrás da folha da comanda, escurecidos**, também os desta rodada. É de antes, e o que importa está escrito na própria folha.
14. **Na comanda que sobra da conta paga, a mesa, o apelido e a observação da comanda ficam** (ajuste 2). São como o salão acha a comanda, o garçom pode tê-los mudado para o cliente seguinte, e nenhum entra na conta, no fiado ou na nota. Se o apelido for o de quem saiu, dá para trocar na folha.
15. **O cliente vinculado à comanda depois da conta, e antes de a exclusão subir, também sai** (ajuste 2): a exclusão não sabe de quem era o vínculo. O caixa escolhe de novo ao cobrar. O erro ficou para o lado que não cobra de ninguém errado.
