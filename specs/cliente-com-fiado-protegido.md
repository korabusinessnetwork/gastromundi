# Cliente com fiado não perde nome nem telefone, e cliente excluído não recebe fiado (rodada 313)

## 1. Escopo
Duas decisões do dono (2026-12-26), as duas com a resposta recomendada:

- **(a)** "Cliente com fiado: o Caixa, e o Garçom com a permissão Clientes, ainda conseguem apagar o nome e o
  telefone de um cliente que deve, pela edição comum do cadastro. Barrar isso?" Resposta: **"Barrar"**. Com fiado
  em aberto, só a gerência (gerente ou administrador ativo no cadastro) apaga o nome ou o telefone; o Caixa continua
  editando o resto e pode trocar o nome por outro nome não vazio (corrigir grafia). A tela avisa por quê.
- **(b)** "Venda fiado para cliente excluído: hoje o banco aceita registrar fiado para um cliente já excluído, se o
  pedido chegar por fora da tela. Recusar no banco?" Resposta: **"Recusar no banco"**, com uma frase clara.

A rodada 280 (`specs/tela-e-servidor-concordam.md`, migration 20270330) criou a exclusão pelo banco e registrou os
dois casos como resíduo. O que entra:

1. **Banco, (a).** Gatilho novo `clientes_quem_deve_mantem_contato` (BEFORE UPDATE OF nome, telefone em `clientes`):
   para quem grava pelo app e não é gerência ativa no cadastro, recusa (**GMK02**) o UPDATE que deixa o nome em
   branco (vazio, só espaços, espaços invisíveis) ou o telefone sem os dez algarismos de DDD e número, quando o
   cliente tem fiado em aberto (receita prevista ou vencida, do estabelecimento dele). Frase: "Este cliente tem fiado
   em aberto. Só o gerente ou o administrador pode apagar o nome ou o telefone dele."
2. **Banco, (b).** Gatilhos novos `vendas_so_de_cliente_ativo` e `lancamentos_so_de_cliente_ativo` (BEFORE INSERT OR
   UPDATE OF cliente_id, tenant_id), os dois lugares onde a venda e o fiado prendem o cliente: recusam (**GMK03**) o
   cliente excluído, por qualquer caminho de gravação, e o cliente de outro estabelecimento (P0002, a frase do cliente
   de fora de `excluir_cliente`). Frase: "Este cliente foi excluído do cadastro e não pode receber venda nem fiado.
   Escolha outro cliente."
3. **Edição do cliente.** Nome ou telefone em branco travam o "Salvar" (já travavam) e agora a tela diz por quê,
   embaixo do campo. A recusa do banco aparece com a frase dele; texto técnico vira "Não foi possível salvar as
   alterações. Tente de novo." (antes ia a mensagem crua, em inglês às vezes).
4. **Fechamento da conta.** O seletor do fiado já não oferecia cliente excluído (a busca só lista os ativos, conferido).
   Quando o cliente é excluído em outro aparelho com a conta aberta, a recusa aparece com a frase do banco e o cliente
   sai da venda: no fiado, o seletor pede outro; nas outras formas, o próximo "Receber" vai sem cliente, com o mesmo id.
5. **O fiado recusado depois da venda.** Se a venda entrou e o fiado foi recusado porque o cliente foi excluído nesse
   meio tempo, o aviso diz isso, em vez de mandar lançar "na ficha do cliente", que não existe mais.
6. **A fila sem internet.** A venda guardada com um cliente que foi excluído enquanto ela esperava é recusada ao subir
   e fica guardada no aparelho, com motivo próprio (`cliente_excluido`) e um aviso que diz por quê, sem "Tentar de
   novo" (a resposta seria a mesma).
7. **Manuais** de clientes (`financeiro.js`) e de vendas guardadas (`caixa.js`).

Por que é intuitivo: o caixa que apaga o nome ou o telefone vê na hora, embaixo do campo, por que o "Salvar" travou,
antes de qualquer recusa. Se ainda assim o banco recusa (pedido por fora da tela), a frase diz quem pode e por quê. No
fechamento da conta, o cliente excluído some da venda e a próxima ação é a óbvia: escolher outro cliente no fiado, ou
receber de novo nas outras formas. Na fila, a venda guardada diz exatamente o que aconteceu.

## 2. Fora de escopo
- As regras de acesso (policies) de qualquer tabela: outra sessão mexe nelas (TD072). Nenhuma muda aqui.
- O corpo de `registrar_venda_completa` e das outras funções de venda: a trava é gatilho, para não disputar a função.
- `verificar_senha_admin` e o cadeado do Relatório (rodada 312); `src/pages/mobile` e `src/features/comandas`
  (rodada 314); o delivery.
- O celular: a edição de cliente do celular e o manual `celular.js` são da rodada 314 (Resíduos).
- Uma saída para a venda guardada do cliente excluído ("Enviar sem o cliente"): decisão do dono (Resíduos).
- `docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md`, notas de atualização, backlog, `memory/` e `specs/_loop.md` (do integrador;
  as linhas do CLIENTES.md estão no fim deste spec).

## 3. Decisões
- **(a) por gatilho irmão, e não estendendo `clientes_exclusao_protegida`.** Estender exigiria recriar a função da
  20270330, que o guarda dela trava ("nenhuma migration depois desta recria"), e chamar uma pergunta do fiado que
  responda ao caixa, que a 20270330 recusou de propósito (`cliente_tem_fiado_em_aberto` só responde à gerência). O
  gatilho novo é **SECURITY DEFINER**, para ler o fiado que a RLS de `lancamentos` esconde do caixa, sem expor função
  nova a ninguém. Por isso decide quem grava pelo token (`auth.role()`), como `venda_so_cancelamento`, e não por
  `current_user`, que dentro de SECURITY DEFINER é sempre o dono. O servidor e o dono do banco seguem livres (correção
  administrativa), como na 20270330.
- **O que é "apagar".** Nome em branco: vazio ou só espaços, os invisíveis junto (espaço rígido, espaço de largura
  zero, espaço ideográfico). Telefone apagado: menos de dez algarismos (DDD e número), o que pega o vazio e o "1" que
  serviria para burlar. Trocar o nome por outro não vazio e o telefone por outro com DDD continua. Só conta a coluna
  que mudou: o cadastro antigo com telefone curto continua editável no resto.
- **O cargo vale pelo cadastro** (`gestao_ativa_no_cadastro()`), como na exclusão: a rebaixada e o desligado com o
  token antigo não apagam; a promovida, com o token de caixa, apaga.
- **A recusa diz à caixa que o cliente deve.** A 20270330 não deixa a caixa perguntar pelo fiado. A decisão do dono
  pede que a tela avise por quê, e a mesma resposta sairia de uma tentativa de apagar; o cenário prova que nada além
  disso vaza (a outra loja nem alcança o cliente).
- **A tela não precisa saber do fiado para prevenir.** A edição já não salvava nome nem telefone em branco para
  ninguém (`validarCadastroCliente`); faltava dizer por quê. Para a caixa, a ficha nem mostra o fiado (RLS), então a
  prevenção é a mesma para todos, e o banco cobre o pedido por fora da tela.
- **(b) recusa para todos, e não só para quem grava pelo app.** Nenhum caminho legítimo grava venda ou fiado novos
  para cliente excluído: o delivery não leva `cliente_id`, e a exclusão de estabelecimento pelo Console só apaga (o
  SET NULL da chave estrangeira passa). Recusar também o dono do banco fecha a correção administrativa errada.
- **(b) recusa a venda com cliente excluído, qualquer forma de pagamento.** A venda não sabe, quando nasce, se é
  fiado (os pagamentos entram depois, na mesma função). E histórico novo para quem foi excluído contraria a
  exclusão. O app nunca oferece cliente excluído; a recusa só aparece na corrida (excluído com a conta aberta) e na
  fila.
- **(b) o cliente de outro estabelecimento é recusado com a frase do cliente de fora**, a mesma para o ativo e para o
  excluído, e antes de qualquer outra: sem isso, a recusa GMK03 diria a outra loja que aquele cliente foi excluído. A
  conferência usa o estabelecimento da linha e o do login.
- **(b) trava a linha do cliente (FOR KEY SHARE) antes de ler.** A exclusão já esperava a venda (20270330, bloco 9 do
  cenário 160); agora a venda gravada enquanto a exclusão termina espera a exclusão e enxerga o cliente excluído.
  Sem a trava, a venda lia o cliente antes, via ativo, e a chave estrangeira deixava passar.
- **(b) o que já existia continua.** A linha que já existe (reenvio da fila, clique duplo, resposta perdida) segue
  para a chave única: a venda volta "ja_existia" e o fiado, duplicado, que o app conta como gravado. O UPDATE que não
  muda o cliente nem o estabelecimento passa: a venda antiga de quem foi excluído continua podendo ser cancelada, e o
  fiado antigo, recebido. A baixa de fiado de cliente excluído só existe com dado de antes da 20270330, e continua.
- **A fila (decidido e documentado):** a venda com cliente excluído no meio tempo é recusada e fica guardada no
  aparelho, como as outras recusas da fila (rodada 212), com motivo próprio e o aviso "O cliente desta venda foi
  excluído do cadastro enquanto ela esperava para subir, e o sistema não registra venda para cliente excluído. Anote a
  comanda e o total e fale com o suporte." Sem "Tentar de novo". A receita e o fiado dela esperam com ela.
- **Códigos:** GMK02 e GMK03, na família GMK dos clientes (a GMK01 é o fiado na exclusão).
- **No fechamento da conta, o cliente sai da venda na recusa**, em vez de só mostrar a frase: no fiado o "Receber"
  trava até escolher outro, e nas outras formas o próximo "Receber" funciona. O id da venda é o mesmo (a primeira
  tentativa não gravou nada).

## 4. Arquivos
Novos:
- `supabase/migrations/20270426_cliente_com_fiado_protegido.sql`
- `scripts/cenarios-banco/197-cliente-com-fiado-protegido.sql`
- `src/lib/clienteComFiadoProtegidoSqlGuard.test.js`
- `src/features/clientes/regras/clienteComFiado.js` e `clienteComFiado.test.js`
- `src/features/clientes/desktop/ClienteEdicao.test.jsx`
- `src/features/pdv/desktop/PDVView.clienteExcluido.test.jsx`
- `src/features/pdv/hooks/useFinalizarPagamento.clienteExcluido.test.jsx`
- `src/features/caixa/desktop/AvisoVendasGuardadas.clienteExcluido.test.jsx`
- `specs/cliente-com-fiado-protegido.md`

Alterados:
- `src/features/clientes/desktop/ClienteEdicao.jsx` (o porquê embaixo do campo e a frase da recusa)
- `src/features/pdv/hooks/useCheckout.js` (a recusa GMK03 tira o cliente da venda)
- `src/features/pdv/hooks/useFinalizarPagamento.js` (o aviso do fiado recusado)
- `src/features/caixa/regras/descontoNoBanco.js` (`motivoParaGuardar`: o motivo `cliente_excluido`)
- `src/features/caixa/desktop/VendaGuardada.jsx` (o aviso da venda guardada do cliente excluído)
- Manuais: `src/features/manuais/conteudo/financeiro.js` (Editar e Excluir cliente) e `caixa.js` (vendas guardadas)
- Compartilhados, só o trecho desta rodada: `scripts/cenarios-banco/rodar.sh` (a 20270426 na reaplicação) e
  `supabase/schema.sql` (a nota dos gatilhos em `clientes` e as duas funções na lista)

## 5. Critérios de aceite
1. A caixa não apaga o nome (vazio, só espaços, espaços invisíveis) nem o telefone (vazio, nulo, sem DDD e número) de
   quem tem fiado em aberto, nem os dois de uma vez; o vencido também conta; a recusa vem com a frase da tela; ela
   continua editando o resto e trocando o nome e o telefone por outros. Prova: cenário 197, bloco 1. **Visto falhando
   antes**: no banco da `main`, os oito UPDATEs da caixa passaram.
2. O garçom com Clientes, o mesmo; o garçom sem Clientes nem enxerga o cliente. Prova: cenário 197, bloco 2. **Visto
   falhando antes**: os dois UPDATEs do garçom passaram.
3. Sem fiado em aberto (nenhum, pago, cancelado), caixa e garçom editam como antes, inclusive apagando. Prova: cenário
   197, bloco 3.
4. A gerência ativa no cadastro apaga; a rebaixada, o desligado e o login de outra loja com o token desta não apagam;
   a promovida, com o token antigo, apaga. Prova: cenário 197, bloco 4. **Visto falhando antes**: os três que não
   podiam apagaram.
5. A outra loja nunca alcança o cliente; na loja dela a regra é a mesma; o fiado de outra loja não trava o cadastro
   desta. Prova: cenário 197, bloco 5. **Visto falhando antes**: a caixa da loja B apagou o telefone de quem deve lá.
6. O dono do banco apaga (correção administrativa). Prova: cenário 197, bloco 6.
7. A exclusão da 20270330 continua igual: o gerente exclui, os dados saem, a caixa é recusada com a frase de antes e o
   excluído não muda. Prova: cenário 197, bloco 7, e o cenário 160 inteiro, verde com a migration nova.
8. Venda e fiado para cliente excluído são recusados pela função de venda do app, pelo INSERT direto, pelo lançamento
   manual da gerência, pela troca de cliente de um lançamento e pelo dono do banco, com a frase da tela; para cliente
   ativo e sem cliente, tudo entra. Prova: cenário 197, bloco 8. **Visto falhando antes**: no banco da `main`, as sete
   gravações entraram.
9. O reenvio da venda e do fiado que já entraram volta como antes ("ja_existia" e chave única); o fiado antigo do
   excluído é recebido; a venda antiga é cancelada; o UPDATE que repete o cliente passa. Prova: cenário 197, bloco 9.
10. O cliente de outra loja é recusado com a frase do cliente de fora, a mesma para o ativo e para o excluído, mesmo
    escrevendo a outra loja na linha; o excluído da própria loja é recusado. Prova: cenário 197, bloco 10. **Visto
    falhando antes**: a loja B gravou venda e fiado presos a clientes da loja A.
11. A venda gravada enquanto a exclusão do mesmo cliente termina espera a exclusão e é recusada. Prova: cenário 197,
    bloco 11. **Visto falhando antes**: a venda esperava (a chave estrangeira) e depois entrava presa ao excluído.
12. A migration tem os dois gatilhos SECURITY DEFINER com search_path fixo, a decisão pelo token em (a) e nenhuma
    exceção em (b), a guarda `IS NOT TRUE`, a trava antes da leitura, as saídas do reenvio e do UPDATE sem mudança, os
    REVOKE, as frases iguais às do app, nenhuma policy nem função de venda mexida, nada da 20270330 recriado, e o aceite
    do vigia; o guarda pega cada trava tirada (18 mutações). Prova: `clienteComFiadoProtegidoSqlGuard.test.js`.
    **Visto falhando antes**: o arquivo não carregava (sem as regras) e sem a migration.
13. A edição do cliente diz por quê embaixo do nome e do telefone em branco; trocar o nome salva; a recusa do banco
    (fiado em aberto, cliente excluído) aparece com a frase dele; o texto técnico vira a frase geral. Prova:
    `ClienteEdicao.test.jsx` (7) e `clienteComFiado.test.js`. **Visto falhando antes**: quatro testes da tela.
14. No fechamento da conta, a recusa GMK03 mostra a frase do banco e tira o cliente: no fiado o "Receber" trava e o
    seletor pede outro; no Pix, o próximo "Receber" vai sem cliente, com o mesmo id; outra recusa mantém o cliente.
    Prova: `PDVView.clienteExcluido.test.jsx` (3). **Visto falhando antes**: os dois primeiros (a frase genérica e o
    cliente na venda).
15. O fiado recusado depois da venda pelo cliente excluído avisa o que aconteceu, sem mandar lançar na ficha, e segue
    para o diagnóstico; a receita de outra forma não vira aviso. Prova:
    `useFinalizarPagamento.clienteExcluido.test.jsx`. **Visto falhando antes**: o aviso antigo.
16. A fila guarda a venda recusada pelo cliente excluído com o motivo próprio, e o aviso diz por quê, sem "Tentar de
    novo". Prova: `AvisoVendasGuardadas.clienteExcluido.test.jsx`. **Visto falhando antes**: o motivo saía nulo (a
    venda caía no aviso genérico).
17. Os manuais dizem o que a tela faz: nome e telefone não ficam em branco, só a gerência apaga o contato de quem
    deve, o cliente excluído não recebe venda nem fiado, e a venda guardada do cliente excluído. Prova:
    `conteudoParte1.test.js` e `conteudoParte2.test.js` (as aspas curvas existem no código).
18. Lint, suíte completa, build e cenários de banco limpos. Prova: seção Resultado.

## 6. Edge cases
- **Renomear para "x"**: passa. A decisão é recusar o nome em branco; trocar por outro nome é corrigir a grafia, e a
  tela não salva nome vazio.
- **Telefone com máscara e DDI** ("+55 (11) 91970-0102"): conta os algarismos e passa.
- **Cadastro antigo com telefone curto**: editar o endereço passa, porque o telefone não mudou.
- **Excluir quem deve**: a trava da exclusão (GMK01) vem antes e continua a mesma; esta não entra.
- **A corrida entre apagar o telefone e gravar o fiado no mesmo instante**: o UPDATE do cliente e o fiado novo não se
  travam (Resíduos).
- **A venda de Pix com o cliente da comanda que foi excluído**: recusada; o próximo "Receber" vai sem cliente. Sem
  internet, ela fica guardada com o motivo.
- **A venda entra e o cliente é excluído antes do fiado**: a exclusão vê o fiado em aberto só depois que ele entra;
  aqui o fiado chega depois e é recusado. A venda fica registrada e o aviso manda falar com o gerente para combinar a
  cobrança (o diagnóstico recebe a falha, como no fiado recusado de antes).
- **O fiado reenviado pela fila de uma venda que entrou, com o cliente excluído depois**: recusado e descartado da
  fila, com o registro no diagnóstico, como as outras recusas de lançamento (Resíduos).
- **Cliente apontado que não existe**: segue para a chave estrangeira, como antes.
- **O cliente criado já marcado como excluído** (resíduo da rodada 280): não recebe venda nem fiado.

## 7. Ordem segura de publicação
1. **O app primeiro**, a migration logo depois. Sem a migration, o app novo funciona como hoje: as recusas novas não
   acontecem, e o porquê embaixo do campo é só tela.
2. A migration `20270426_cliente_com_fiado_protegido.sql` no SQL Editor (idempotente, termina no aceite do vigia).
   Antes, só lendo o catálogo, sem dado de cliente nem de venda: conferir que existem `gestao_ativa_no_cadastro()`
   (20270313), `tenant_atual_id()` e o gatilho `clientes_exclusao_protegida` (20270330).
3. Na ordem inversa não se perde nada: o app antigo mostra a frase do banco na edição (ele mostrava a mensagem do
   erro), e no fechamento da conta mostra a frase genérica de falha e mantém o cliente; na fila, a venda recusada fica
   guardada com o aviso genérico.
4. As notas de atualização e o `CLIENTES.md` ficam com o integrador.

## Resultado (2026-12-26)
- `npm run lint`: limpo.
- `npm test`: 806 arquivos, 13127 testes, todos passando.
- `npm run build`: limpo.
- `npm run cenarios-banco` (banco local da rodada, porta 55913): 3579 conferências passaram, 0 falharam; o cenário 197
  com 66 conferências, o 160 da rodada 280 inteiro verde, e a 20270426 aplica de novo sem erro.
- **Visto falhando antes**: o cenário 197 contra o banco montado da `main` (sem a 20270426) caiu em 32 conferências,
  todas nos dois defeitos (os UPDATEs de apagar o contato de quem deve passaram, e as vendas e fiados para cliente
  excluído e de outra loja entraram); as que dizem o que continua já passavam. Os testes do app e o guarda caíram
  pelo motivo certo (9 testes de tela e os dois arquivos sem as regras e sem a migration).

## Linhas para o integrador em `docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md`
- Em **Regras**: "Cliente com fiado em aberto não perde o nome nem o telefone: só a gerência (gerente ou administrador
  ativo no cadastro) pode apagá-los. Os outros cargos editam o resto e trocam o nome por outro (20270426, GMK02)."
- Em **Regras**: "Cliente excluído não recebe venda nem fiado, por nenhum caminho; venda e fiado também não apontam
  para cliente de outro estabelecimento (20270426, GMK03 e P0002). A venda e o fiado antigos de quem foi excluído
  continuam, e podem ser cancelados e recebidos."
- Em **Exceções**: "A venda guardada sem internet com um cliente que foi excluído nesse meio tempo é recusada ao subir
  e fica guardada no aparelho, com o motivo no aviso."

## Resíduos (registrados, fora desta rodada)
- **A venda guardada do cliente excluído não tem saída no aparelho**: o aviso manda anotar e falar com o suporte, e ela
  continua no quadro. Oferecer "Enviar sem o cliente" (com a receita e o fiado dela também sem cliente, como conta a
  receber sem dono) é decisão do dono; mexe na fila (`useDrenoFilaOffline`, `filaOffline`). Também não vai ao
  diagnóstico, que hoje recebe só a recusa genérica e a conta que não fecha.
- **O fiado da fila de uma venda que já entrou**, recusado porque o cliente foi excluído depois, sai da fila como as
  outras recusas de lançamento, com o registro no diagnóstico. O caso pede a venda subir antes da exclusão e o fiado
  depois, com a internet caindo entre os dois.
- **A corrida entre apagar o telefone e gravar o fiado no mesmo instante**: o UPDATE do cliente (FOR NO KEY UPDATE) e o
  fiado novo (FOR KEY SHARE) não se esperam, e a conferência pode não enxergar o fiado que ainda não terminou.
- **A edição de cliente do celular** (`src/pages/mobile/`, rodada 314): o banco já recusa lá também; conferir se a
  tela do celular mostra a frase da recusa e diz por quê embaixo do campo.
- **A recusa conta à caixa que o cliente deve** (decisão do dono: a tela avisa por quê). A ficha continua sem mostrar
  o fiado a ela.
- **O topo do quadro das vendas guardadas** diz "O dinheiro já foi recebido", o que não vale para a venda fiado. É de
  antes desta rodada.
- **21 mensagens com travessão em `RAISE EXCEPTION` de migrations antigas** continuam (CLAUDE.md); as desta rodada não
  têm.
