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
- O delivery, o fiscal, o Jarvas, a Ponte, o reenvio da fila sem internet, a impressão e a tela da cozinha: só foram lidos.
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

**A lista velha não ressuscita o que foi transferido**, no molde do `canceladoDe` da rodada 207. Duas marcas, porque são dois casos:
- a linha que saiu inteira deixa o uid dela em `pending.itens_transferidos`, coluna nova que só a função grava (o que o app mandar nela é jogado fora);
- a linha de que saiu uma parte, e a do destino em que somou, levam `transferencia`, a chave daquela transferência. O app devolve a marca junto com a linha. Quem
  manda a linha sem ela, ou com outra, não viu a transferência, e vale a do banco.

O uid da linha que fica não muda: trocar o uid quebraria o preparo da cozinha e a contagem do "pedir a conta".

**A trava do garçom cura a lista velha em vez de recusar.** Se outro aparelho somou na mesma linha, a lista do garçom chega com a quantidade menor. A
`gravar_itens_comanda` fica com a maior e grava o lançamento dele: nenhum lançamento se perde. Só é recusada a linha que ele conhecia (está nos uids de base) e
não mandou de volta, que o celular nunca faz. Direto na tabela, que o celular não usa para itens, qualquer diminuição é recusada.

**Mais três caminhos que dariam no mesmo que tirar o item** entraram na trava, porque sem eles ela não valeria: marcar a comanda como fechada (ela some do salão, como a
apagada), pôr uma linha de valor negativo, e gravar um número que a tela e o banco leem diferente (o texto vazio, que vale 1 no banco e zero na tela; o "5e0", zero
no banco e cinco na tela). Nenhuma tela faz nada disso.

**O código da trava é próprio (`GMC09`), e não o de falta de permissão.** O `42501` faria a sessão reler o cadastro como se o cargo tivesse mudado. E é por ele que a
camada de dados (`dados/comandas.js`) reconhece a recusa e guarda a operação na fila. Ver o item seguinte.

**A venda que o caixa fez sem internet, com um garçom entrando depois no mesmo aparelho.** A fila tem a venda e a exclusão da comanda paga. A venda já esperava o
caixa voltar (rodada 212), mas a exclusão subia com o login do garçom. O banco não tem como separar essa exclusão de um abuso, e agora recusa. O reenvio descarta de vez
o que não é falha de rede, e a comanda paga voltaria a ficar aberta. Por isso a camada de dados marca essa recusa com `manterNaFila`, que o reenvio já conhecia: a exclusão espera o
caixa entrar, e o que está atrás dela sobe. Nenhuma linha do reenvio mudou. O mesmo vale para a transferência que o caixa fez sem internet.

**Cozinha: a situação vai junto, calculada pela função.** O gatilho da rodada 251 procura a origem do item transferido comparando a linha inteira, e a marca nova
atrapalharia a comparação. A função faz melhor que procurar: ela sabe de onde veio cada unidade, e entrega ao destino as rodadas prontas. São as mesmas unidades
que o gatilho tira da origem (as menos adiantadas e, entre iguais, as mais novas), com as horas delas e sem o nome de quem preparou, que fica na origem.

**O papel da cozinha não sai de novo.** O computador do caixa imprime como pedido novo toda comanda com um `launched_at` que ele ainda não viu. É assim que o pedido do celular sai no papel,
e é por isso que a transferência da Frente de Caixa já imprime em dobro (resíduo 1). A linha que chega pelo celular leva a hora do lançamento em `lancado_em`, com `launched_at`
vazio, que esse computador ignora, em qualquer versão do app. A hora continua aparecendo na folha da comanda e contando no Painel do garçom. Vazio, e não ausente, porque o gatilho da cozinha procura
por ele quando a Frente de Caixa passar o mesmo item adiante (testado).

**A comanda em uso por outro aparelho é recusada também no banco** (`GMC07`), na origem e no destino. A tela já não deixa escolher, mas entre o toque e a gravação o caixa pode
ter aberto a de destino para receber, e o item que entrasse ali iria embora com ela sem ser cobrado.

**A resposta que se perdeu.** Cada janela aberta tem uma chave, mandada em toda tentativa e gravada nas linhas mexidas. Sem resposta, a tela relê as duas comandas e procura a
chave: se está lá, aconteceu; se não está, diz que nada mudou. Se nem a releitura responde, o único botão é "Conferir as comandas". E a mesma chave mandada de novo não transfere duas
vezes, nem em duas conexões ao mesmo tempo. A leitura vazia não prova nada (com o login vencido o banco devolve vazio sem erro), e a tela não apaga comanda nenhuma por causa dela.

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
- `src/features/manuais/conteudo/transferir.test.js` e este spec

Alterados:
- `src/features/comandas/dados/comandas.js` (as três chamadas novas e a marca da fila) e o teste; `regras/painelGarcom.js` (a hora em `lancado_em`) e o teste
- `src/context/ComandasProvider.jsx`: uma chamada ao gancho e duas ações a mais no valor. Ver a seção 12
- `src/features/pdv/acoesTransferencia.js` (a TD118, duas linhas) e `PDVView.transferir.test.jsx`
- `src/pages/MobilePage.jsx`, `src/pages/mobile/hooks/useMobilePage.js`, `sheets/comanda/DetalheComandaSheet.jsx` e `.css`
- `src/features/manuais/conteudo/celular.js` e `vendas.js`, `regras/cargosDoManual.js`, e as contagens e listas nos testes (`cargosDoManual`, `manuaisPorCargo`, `Manuais`, `pedidoDaMesa`)
- `supabase/schema.sql` e `scripts/cenarios-banco/rodar.sh`, no próprio trecho
- `scripts/cenarios-banco/100-*.sql` e `141-*.sql`, um ponto em cada. Ver a seção 12
- notas em `specs/manuais-por-cargo.md`, `specs/permissoes-que-o-cargo-usa.md` e `specs/pedido-da-mesa-linha-separada.md`

`fimNoCelular.js` não mudou: o manual novo não termina em botão, porque ensina a própria tela do celular, como os outros do garçom.

## 5. Critérios de aceite
"Cenário 210.N" é o bloco N de `210-transferir-itens-com-autorizacao.sql`. Rodado no banco sem a migration, ele reprova em mais de cem pontos, e os 14 do bloco 4 (os caminhos legítimos)
passam antes e depois.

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
17. A lista velha, do garçom ou do caixa, não traz de volta o que foi transferido, nem apaga o que chegou no destino, e quem já viu a transferência continua podendo mexer na linha. Prova: 210.12.
18. O caixa, o gerente e o administrador gravam como antes. Prova: 210.2, e os cenários das rodadas 207, 251, 320 e 335.

**No celular**
19. O garçom escolhe os itens, a comanda, digita a senha, e o banco recebe tudo de uma vez. O aviso diz quanto foi, para onde e quem autorizou. Prova: `MobilePage.transferir.test.jsx`, "escolhe os itens...". Visto falhando.
20. Só aparece o que foi lançado e ainda vale, com a escolha, a observação e a marca do pedido da mesa. O que está no carrinho não vai, e a janela diz. Prova: a mesma. Visto falhando.
21. Os destinos são as abertas do salão, em ordem, com busca, sem a própria e sem a do delivery. A em uso aparece parada, com o nome de quem está nela. Para uma nova, basta digitar o número. Prova: a mesma. Visto falhando.
22. Caixa, gerente e administrador não veem o campo da senha. Prova: a mesma. Visto falhando.
23. Sem internet o botão fica parado e diz "Precisa de internet", antes de a pessoa preencher. Prova: a mesma. Visto falhando.
24. Com a comanda travada por outro aparelho não há botão, e se ele entra com a janela aberta, ela fecha e a tela diz por quê. Prova: a mesma.
25. A resposta que se perdeu não deixa tentar de novo antes de conferir, conferir não transfere, e a tela não fecha enquanto deve uma resposta. Prova: a mesma, e `useAcoesDeTransferencia.test.jsx`. Visto falhando.
26. A senha errada fica no campo dela; o item que mudou volta para a escolha; o destino que fechou volta para a lista, sem perder os itens nem a senha. Prova: a mesma. Visto falhando.
27. Em 360 px nada passa da largura, e todo botão da janela tem pelo menos 44 px. O campo da senha e a recusa dela ficam sempre à vista. Prova: medido num navegador, nas oito telas.

**Na Frente de Caixa**
28. A linha com outra observação fica separada no destino, com a observação dela, a que já estava não muda, e o valor das duas comandas é o de antes. Prova: `PDVView.transferir.test.jsx`, "a linha com outra observação não se junta no destino". Visto falhando.
29. Com a mesma observação continua numa linha só, e a regra de quem soma no carrinho não mudou. Prova: a mesma, `juntarNaTransferencia.test.js`, e os testes da rodada 340 sem mudança.

**Convivência e o resto**
30. Com o banco sem a migration o botão não aparece, e o resto da folha continua. Prova: `MobilePage.transferir.test.jsx` e `dados/comandas.test.js`.
31. O app velho com o banco novo lança, soma e cancela item: ele usa as mesmas funções, com os mesmos parâmetros. Prova: 210.4 e 210.5, que são as chamadas dele, e o cenário 100.
32. A exclusão da comanda paga pelo caixa, mandada com o login do garçom, espera na fila o caixa entrar, e o resto da fila sobe. Prova: `dados/comandas.test.js`, "no reenvio da fila...". Visto falhando.
33. O garçom de fábrica lê 10 manuais, com o novo entre eles, e o caixa não o lê. Prova: `cargosDoManual.test.js`, `manuaisPorCargo.test.jsx`, `Manuais.test.jsx`. Visto falhando.
34. Cada conferência do guarda SQL está viva: tirado do SQL o trecho que ela procura, ela reclama. Prova: o próprio guarda, 51 trechos.
35. A volta atrás da seção 8 deixa o banco como estava. Prova: rodada no banco local, com o cenário 100 de antes inteiro verde depois dela, a `gravar_itens_comanda` idêntica, e a migration aplicando de novo.

## 6. Edge cases
- **Comanda antiga, com linha sem uid:** transfere pela posição, conferindo nome e preço, e a trava a conhece pelos dois. Cenário 210.14.
- **O item vendido por peso (0,350):** vai inteiro ou não vai.
- **O mesmo produto lançado antes e depois de deixar de ir para a cozinha:** as duas linhas não somam na transferência do celular, senão a que não vai entraria na fila da outra. É a única condição que só o banco tem, e
  existe por causa da cozinha, não da conta.
- **A comanda que pediu a conta:** a folha dela não segura mais a comanda, mas a janela de transferir segura, como a de excluir item, porque muda o total.
- **A primeira tentativa aconteceu depois de a pessoa mudar a escolha:** a segunda não transfere nada, e o aviso diz "Os itens já tinham ido para a Comanda 6. Confira as duas comandas.", sem contar os de agora.
- **O destino some da lista com a janela no último passo:** o banco recusa, e a janela volta para a lista de comandas.
- **Outro aparelho abre o mesmo número no meio:** o banco recusa a comanda nova, e a janela volta para a lista, onde ela já aparece.
- **O gerente troca de senha, ou é desligado, no meio:** vale o cadastro na hora do toque.
- **Quem transfere para uma comanda nova** fica como garçom dela, como na Frente de Caixa.
- **Duas comandas do delivery com nome igual ao do salão:** a comparação de nome pula o espelho, como o app já fazia.

## 7. Ordem segura de publicação
1. **O app primeiro.** Sem a migration, a única diferença que se vê é a TD118 na Frente de Caixa e o manual novo. O botão do celular não aparece.
2. **Esperar os aparelhos recarregarem**, de preferência com as filas sem internet vazias. O app velho com o banco novo funciona, com uma exceção: a exclusão da comanda paga pelo caixa, reenviada com o login de um garçom no
   mesmo aparelho, seria descartada em vez de esperar.
3. **A migration `20270521_transferir_itens_com_autorizacao.sql`**, no SQL Editor, como um arquivo só, fora do horário de pico. Ela pede a tabela das comandas por um instante e desiste em 5 segundos se houver consulta longa: se
   vier "canceling statement due to lock timeout", nada mudou, e é só rodar de novo. O botão aparece quando a pessoa volta para o app.
4. **Conferir com o login do garçom:** abrir uma comanda, "Transferir itens", uma senha errada (recusa), a do gerente (vai), e o Histórico de ações com o nome de quem autorizou. E lançar um pedido normal.

Ninguém aplica a migration nesta rodada: o dono decide depois.

## 8. Como voltar atrás
**Só o app:** desfazer o commit. O banco novo com o app velho funciona (seção 7).

**O banco:** o texto abaixo, no SQL Editor, inteiro. No lugar marcado entra a função `gravar_itens_comanda` da `20270209_cancelar_comanda_e_item_com_autorizacao.sql`, do `CREATE OR REPLACE FUNCTION` ao `$fn$;`. O gatilho sai primeiro, porque
com ele e a função antiga a lista velha do garçom seria recusada. A coluna sai junto: é por ela que o app sabe que pode mostrar o botão. O que já foi transferido fica como está.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS pending_garcom_nao_tira_item ON public.pending;

-- AQUI: a função public.gravar_itens_comanda da 20270209, inteira.

DROP FUNCTION IF EXISTS public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.comanda_garcom_nao_tira_item();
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

Rodado no banco local depois da migration, com o cenário 100 de antes inteiro verde e a migration aplicando de novo em seguida (critério 35).

## 9. Por que é intuitivo
- **Uma pergunta por vez**, com a palavra que o garçom usa: "O que vai mudar de comanda?", "Para onde vão os 2 itens?", e a conferência. O alto diz de qual comanda e em que passo ele está.
- **O botão de baixo diz sempre o que falta ou o que vai acontecer**: "Escolha os itens", "Continuar com 2 itens", "Digite a senha", "Transferir 2 itens". Não há botão que falhe para a pessoa descobrir por quê.
- **Um campo só para achar e para abrir**: digitou o número, a comanda aberta aparece; se não existe, a primeira linha oferece abrir. Não dá para criar uma repetida, porque a que existe é a que aparece.
- **A última tela repete tudo antes de mudar qualquer coisa**: de onde, para onde, quais itens, com a observação e o sabor de cada linha.
- **A senha é o mesmo campo de excluir item**, com as mesmas palavras. Quem já autorizou um cancelamento sabe o que fazer.
- **O que não dá para fazer se explica antes**: sem internet o botão já diz, e a comanda em uso aparece parada com o nome de quem está nela.
- **Quando a internet cai no meio, a tela não deixa adivinhar**: um botão só, "Conferir as comandas", e a resposta.
- **Alvos grandes em 360 px**: mais e menos de 44 px, linhas de 56, e o nome do item inteiro como atalho para levar todas as unidades.

## 10. Resultado da verificação (2026-12-30)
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

No mesmo arquivo, a frase da rodada 319, "Transferir itens vem com a Frente de Caixa, e não é uma permissão à parte.", ganha o fim: "O garçom transfere pelo celular, com a senha de um gerente ou administrador (rodada 342)."

**`docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`**, no item "Item transferido leva a situação dele": "Pelo celular (rodada 342) quem leva é a própria função do banco, unidade por unidade, e o item não sai de novo no papel."

**`src/features/manuais/conteudo/equipe.js`**, fora do território desta rodada, dois textos que continuam certos e ficam incompletos:
- em `equipe-senha-de-gerente`, "Quando o sistema pede", um passo novo depois do de cancelar item: `Para o garçom passar itens de uma comanda para outra pelo celular.`
- em `equipe-permissoes-por-cargo`, a frase "Passar itens de uma comanda para outra vem junto com a “Frente de Caixa (PDV)”. Não é um acesso à parte." ganha o fim: `O garçom faz isso pelo celular, com a senha do administrador ou do gerente.`

**`src/features/caixa/regras/esperaDaFila.js`**, fora do território, uma melhoria de uma linha: `delete: FRENTE_DE_CAIXA` em `QUEM_GRAVA` (só a Frente de Caixa põe exclusão na fila). A exclusão esperaria sem ir ao banco a cada minuto, e o indicador diria "esperando o caixa" em vez de "enviando". O teste
"as comandas sobem; a venda..." de `AppContext.vendaDaFilaNuncaSome.test.jsx` prova o contrário hoje e mudaria junto.

**Backlog:** TD118 resolvida. TD116, transferir itens resolvido no código, à espera da migration; abertos, mudar a mesa pelo celular e a Ficha Técnica. TD040, a parte do garçom resolvida no código, à espera da migration; a do caixa, do gerente e do administrador continua aberta.

**Notas de atualização:** "Celular do garçom: agora dá para transferir itens de uma comanda para outra, com a senha de um gerente ou administrador." e "Frente de Caixa: ao transferir, o item com observação diferente, como 'sem glúten', fica em outra linha, e a observação não se perde mais."

## 12. Fora do território, com o motivo
- **`src/context/ComandasProvider.jsx`** (12 linhas): o território autoriza "o provider" das comandas, mas ele mora em `src/context/`, listado como só leitura. É o dono da lista das comandas abertas, e sem ele a tela não mostraria o que o banco devolveu. A lógica toda ficou no gancho, em `src/features/comandas/hooks/`. Nada mais em `src/context/` mudou.
- **`scripts/cenarios-banco/100-*.sql` e `141-*.sql`**, um ponto em cada: usavam o garçom para apagar uma comanda com item ativo e para tirar uma linha pela API, que é o que esta rodada passa a recusar. No 100, a recusa ao garçom virou mais uma conferência, e quem fecha é o caixa. No 141, a linha extra fica na lista. O que os dois provavam continua provado.

## Resíduos
1. **A Frente de Caixa imprime de novo na cozinha o que transfere.** Com "Imprimir ao lançar" ligado, o computador do caixa vê o `launched_at` na comanda de destino como um lançamento que ainda não imprimiu. Anterior a esta rodada, achado nela, e não mudou, como o pedido manda. A saída é a de aqui: `launched_at` vazio e a hora em `lancado_em`.
2. **O pedido lançado com o computador do caixa fora do ar e transferido pelo celular antes de ele voltar não sai no papel.** O painel da cozinha mostra. É o outro lado do item anterior: entre imprimir em dobro em toda transferência e deixar de imprimir nesse caso raro, ficou o segundo.
3. **A lista velha ainda pode trazer de volta o que a Frente de Caixa transferiu**, como hoje: ela grava a comanda direto e não deixa as marcas. Fecha quando a transferência dela usar a mesma função.
4. **O caixa que transfere sem internet uma parte de uma linha, sai, e um garçom entra no mesmo aparelho:** o banco não separa essa lista de uma lista velha do garçom, fica com a quantidade maior, e a parte transferida aparece nas duas comandas. Nada se perde, e dá para ver. A linha inteira e a comanda paga esperam o caixa (seção 3).
5. **Enquanto uma dessas operações espera, com um garçom logado,** o indicador diz que está enviando, e o que for lançado na comanda paga nesse intervalo sai junto quando ela sair, como já acontecia com a exclusão que esperava a internet. A linha de `esperaDaFila.js` da seção 11 resolve o indicador.
6. **Pela API, o garçom ainda escreve o total da comanda** (a coluna) sem mexer nos itens. A lista do salão mostraria outro valor até o próximo lançamento; a cobrança soma os itens e não muda.
7. **Pela API, o garçom ainda cria uma comanda que já nasce fechada**, que não aparece no salão e que a cozinha prepararia. É da família da TD092, e não tira nada que já estava lançado.
8. **O pedido lançado sem internet numa comanda que saiu das abertas nesse meio tempo** (paga ou esvaziada) some calado: a gravação não acha a comanda e volta sem erro. Anterior, vale para qualquer comanda fechada, e a transferência é mais um jeito de esvaziar.
9. **O gerente dono da senha pode ser o de sempre:** a senha certa zera as tentativas, e quem já sabe uma intercala acertos e chutes (TD043, anterior).
10. **O caixa, o gerente e o administrador** continuam podendo tirar item pela API sem senha: o resto da TD040.
