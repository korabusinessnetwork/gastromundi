# Rodada 332: o tipo da categoria só com a gestão ativa, e o Histórico de ações com o nome do cadastro

Duas brechas da revisão de segurança, registradas no backlog como TD091 (o que faltava dela) e TD095.

## 1. Escopo
**TD091, o tipo da categoria.** O tipo de cada categoria no Radar de oportunidades (comida, bebida, sobremesa: tabela
`categoria_grupo`) e a lista dos tipos que a tela oferece (`grupos_categoria`) só tinham a regra de escrita da 20260732, que
olha o cargo do token. O token vale por até uma hora depois de a pessoa ser desligada ou rebaixada, e nesse tempo o gerente que
virou caixa, ou foi desligado, continuava trocando o tipo das categorias, e pela API criava, renomeava e apagava tipos, sem que a
tela dissesse nada. A 20270331 pôs as travas `*_so_gestao_ativa` no resto do cardápio, e a 20270502 em `config_delivery`; estas
duas tabelas ficaram de fora.

**TD095, o nome no Histórico de ações.** A aba (Relatórios, Histórico de ações) mostrava `payload.name` e `payload.role`, que o
aparelho manda junto com a ação. O autor (`operator_id`) já vinha do login desde a 20270113, mas o nome e o cargo não: pela API,
o caixa gravava uma linha com o nome "Dona" e o cargo "admin", e a aba mostrava isso como se fosse a dona.

O que muda:
- **Seis regras RESTRICTIVE** (criar, mudar e excluir, nas duas tabelas), com o mesmo nome e a mesma guarda das
  `*_so_gestao_ativa` da 20270331: `gestao_ativa_no_cadastro()` ou o super-admin. Quem perdeu o cargo é recusado pelo banco na
  hora, com o token antigo. A leitura não muda para ninguém.
- **O gatilho do histórico** (`operator_logs_autor_do_login`, da 20270113) passa a escrever também o nome e o cargo, lidos do
  cadastro (`users`) do login no estabelecimento da linha, ignorando o que veio do aparelho nesses dois campos, e marca a linha
  com `payload.autor_conferido`: `true` quando achou o cadastro, `false` quando não achou.
- **A aba** mostra o Operador e o Cargo pelo que o banco confirmou, ou pelo cadastro do login, e o que ninguém confirmou aparece
  apagado, com "não confirmado". A planilha e o PDF levam o mesmo autor.
- **No banco**: migration `20270511_grupos_e_historico_pelo_cadastro.sql`.

Por que a tela é intuitiva:
- **O que mudou na aba é só o que a pessoa precisa saber para confiar no que lê.** A linha conferida fica como sempre esteve
  (nome, e o cargo no selo), e com o cargo pelo nome ("Administrador", "Garçom") em vez do código. A linha que ninguém conferiu
  aparece apagada, com "não confirmado" ao lado do nome, e uma frase acima da tabela explica a marca: "Onde está “não
  confirmado”, o nome e o cargo vieram do aparelho e não foram conferidos com o cadastro da equipe." Sem linha assim, a frase
  não aparece.
- **Na recusa do tipo da categoria**, a pessoa lê o que já lia nas outras recusas da rodada 300 (seção 3, decisão 6).

## 2. Fora de escopo
- O caminho do "Outro" (tirar o tipo da categoria) no app: a recusa volta como zero linhas, sem erro, e a tela não fica sabendo.
  O conserto é no `CatalogoProvider`, que é de outra rodada em paralelo (333). Resíduo 1.
- A aba Configurações, Radar, que não mostra frase nenhuma na recusa (só volta o tipo e relê o cadastro). Resíduo 2.
- Reescrever o nome e o cargo das linhas antigas do histórico: pedido explícito para não reescrever o histórico.
- `operator_logs_arquivo` (linhas com mais de 180 dias): a aba não lê, e a migration não toca.
- Notas de atualização, backlog, pendências, manuais e histórico do loop: integração. Aplicar a migration: o dono.
  `src/types/database.ts`: a integração regenera.

## 3. Origem e decisões que este item honra
1. **O mesmo padrão da 20270331 e da 20270502.** Três regras RESTRICTIVE por tabela, com o nome `<tabela>_<comando>_so_gestao_ativa`
   e a guarda `public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE`. RESTRICTIVE porque uma regra permissiva só
   somaria acesso; por cima das que já existem, então ninguém passa a poder mais do que podia. Nenhuma alcança a leitura: o PDV e
   o Painel do garçom leem o tipo para o Radar, e quem perdeu o cargo continua lendo como lia. As regras foram escritas por
   extenso, e não montadas num laço, para o guarda dos usuários (`usuariosSoAdminAtivoSqlGuard`) não confundir o nome montado
   com a trava dele.
2. **Quem grava nessas tabelas pelo nome.** Só o app (a gestão, pelo Cadastro de Produtos e pelas Configurações) e o
   `provisionar_tenant`, que roda como dono do banco e semeia os tipos da loja nova. O cenário confere no catálogo que nenhuma
   outra função escreve nelas pelo nome; quem passar a escrever precisa de prova lá.
3. **O nome e o cargo vêm do cadastro, e o banco é quem diz que conferiu.** O gerente só lê a própria linha de `users`, e a lista
   da equipe na tela é só de quem está ativo: a aba sozinha não tem como conferir o autor de toda linha. Por isso o gatilho marca a
   linha que ele conferiu, e a aba confia só na marca `true`. A marca que o aparelho manda é sempre tirada.
4. **O gatilho nunca recusa registro.** Como na 20270113: o histórico é gravado sem esperar resposta (`logAction`, fire-and-forget),
   e recusar faria a ação sumir do histórico. Sem cadastro no estabelecimento (o super-admin, ou um login sem linha em `users`),
   o nome e o cargo que vieram saem, o autor fica o que veio, e a marca é `false`.
5. **O desligado continua identificado**, com o nome e o cargo de agora: quem fez foi ele. O gatilho procura o cadastro pelo
   login e pelo estabelecimento da linha, sem olhar se está ativo.
6. **O que a pessoa vê na recusa do tipo da categoria** (pedido desta rodada: a frase da rodada 300 onde o caminho já a tem). O
   caminho de gravação é `setCategoriaGrupo`, no `CatalogoProvider`, que já leva o erro por `conferirSeRecusada`: a recusa 42501
   relê o cadastro e volta com a frase "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.", e o tipo
   na tela volta ao que era. O upsert recusado é sempre o erro 42501, nunca zero linhas em silêncio (critério 4). Em cada tela:
   - **Cadastro de Produtos, criar categoria com tipo:** a lista das categorias fica na configuração, que a 20270313 já recusa a
     quem perdeu o cargo, então a recusa chega antes do tipo, com a frase da rodada 300. Se o cargo cair entre as duas gravações:
     "A categoria "X" foi criada, mas o tipo dela não foi salvo. Seu acesso pode ter mudado: saia do sistema e entre de novo."
   - **Cadastro de Produtos, trocar o tipo:** "Não deu para salvar o tipo de "X". Nada foi gravado. Seu acesso pode ter mudado:
     saia do sistema e entre de novo."
   - **Cadastro de Produtos, renomear a categoria:** renomear passa antes pela lista das categorias e pelos produtos, que a
     20270313 e a 20270331 já recusam. Se o cargo cair no meio: "A categoria virou "X", mas o grupo dela no Radar não foi
     atualizado. Seu acesso pode ter mudado: saia do sistema e entre de novo."
   - **Configurações, aba Radar (computador e celular):** o tipo volta ao que era, sem frase na aba, e a releitura do cadastro
     avisa o cargo novo ("Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.") ou leva o desligado ao login. Resíduo 2.
   - **"Outro" (tirar o tipo), nas duas telas:** o banco não apaga nada e não dá erro, e a tela mostra a categoria sem tipo como
     se tivesse gravado, até reler o catálogo (ao voltar para o app, no máximo uma vez por minuto, ou ao entrar de novo). Resíduo 1.
7. **Linha antiga não é reescrita.** A migration não muda o autor, o nome nem o cargo de nenhuma linha. A única escrita é tirar a
   marca `autor_conferido` de linha que já a tivesse antes dela: nenhuma gravação legítima a mandou até aqui (nem o app, nem o
   gatilho antigo), então só pode ser de quem tentou passar uma linha falsa por conferida entre o app novo no ar e a migration.
   Isso só acontece na primeira aplicação (a função antiga não tem a palavra `autor_conferido`): aplicada de novo, as marcas que
   o gatilho gravou ficam.
8. **Como a aba trata cada linha** (`regras/autorDoRegistro.js`):
   1. Marcada `true`: o nome e o cargo que o banco escreveu na hora da ação, confirmados, mesmo sem o cadastro na lista da tela e
      mesmo que o login seja de outra pessoa hoje.
   2. Marcada `false`: o login que veio, apagado, com "não confirmado" e sem cargo. A aba não procura o cadastro por esse login,
      porque ele veio do aparelho.
   3. Sem marca (de antes da 20270511, ou gravada pelo servidor): o cadastro pelo login, confirmado, quando a tela tem esse
      cadastro; sem ele, o nome e o cargo que o aparelho mandou, apagados e com "não confirmado"; sem nome, o login.
   Só o valor `true` (booleano) confirma; o texto "true" não.

## 4. Arquivos afetados
- `supabase/migrations/20270511_grupos_e_historico_pelo_cadastro.sql` (novo): a limpeza da marca forjada, o gatilho novo, as seis
  regras e a conferência no fim; avisa o vigia.
- `scripts/cenarios-banco/201-grupos-e-historico-pelo-cadastro.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a migration na
  reaplicação).
- `src/features/relatorios/regras/autorDoRegistro.js` e `.test.js` (novos): quem fez cada linha, o cargo pelo nome e as células
  exportadas.
- `src/features/relatorios/hooks/useRelatorios.js`: o cadastro da equipe pelo login, o autor em cada linha filtrada e a exportação
  com ele.
- `src/features/relatorios/desktop/AbaLogs.jsx`, `AbaLogs.css` (novo) e `AbaLogs.autor.test.jsx` (novo).
- `src/lib/gruposEHistoricoPeloCadastroSqlGuard.test.js` (novo) e `src/lib/cardapioEFiscalSoGestaoAtivaSqlGuard.test.js` (a
  20270511 na lista das migrations conferidas, porque ela cria travas com o mesmo final de nome).
- `supabase/schema.sql` (o trecho desta rodada), `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md` e `docs/03_REGRAS_DE_NEGOCIO/PDV.md`.

## 5. Critérios de aceite
1. As duas tabelas têm as três travas da 20270331, com o mesmo nome e a mesma guarda, e nenhuma na leitura. Prova: cenário 201,
   bloco 1 (lido do catálogo); `gruposEHistoricoPeloCadastroSqlGuard.test.js`; a conferência no fim da migration.
2. A gerente e a administradora em dia dão, trocam e tiram o tipo, e criam, renomeiam e excluem tipos, pelo app e pela API.
   Prova: bloco 1, sete ações para cada uma.
3. A gerente desligada, a administradora desligada, o gerente que virou caixa, a administradora que virou garçom e o login de
   gerente sem cadastro não gravam nada com o token antigo, em nenhuma das sete ações. Prova: bloco 1 (35 tentativas), e o caso
   inteiro do gerente que virou caixa trocando Bebidas para comida: recusado, e a loja segue com Bebidas como bebida.
4. O upsert do app recusado é sempre o erro 42501, que a tela já trata com a frase da rodada 300; o "Outro" recusado volta sem
   erro e sem apagar nada. Prova: bloco 1; `ProdutosView.acessoMudado.test.jsx` (já existente) para a frase.
5. A gerente da outra loja nunca grava na loja A, nem dando o estabelecimento; o caixa e o garçom em dia continuam sem gravar.
   Prova: bloco 1.
6. Quem está em dia tem o mesmo resultado de antes em tudo, e eram mesmo estas regras que faltavam. Prova: bloco 1 compara as 56
   tentativas de quem está em dia com e sem as regras, e sem elas os cinco de token antigo gravam tudo.
7. A leitura não muda: cada uma das treze pessoas lê o mesmo tipo, a mesma lista de tipos e o mesmo cardápio público com e sem
   as regras; o caixa, o garçom e quem perdeu o cargo leem o tipo para o Radar; a outra loja não lê. Prova: bloco 2.
8. A loja nova pelo Console nasce com os tipos, como antes. Prova: bloco 2.
9. Cada cargo (gerente, administradora, caixa, garçom) grava o histórico como sempre, e cada linha sai com o login, o nome e o
   cargo do cadastro, a frase e os valores como vieram, e conferida. Prova: bloco 3.
10. A sonda: o caixa que grava o autor "ada201", o nome "Dona" e o cargo "admin" sai como Caio Caixa, caixa, com o login dele; a
    marca de conferido mandada pelo aparelho não vale. Prova: bloco 3.
11. O registro sem nome, sem payload ou com payload que não é objeto ganha o nome e o cargo do cadastro, sem perder nada do que
    veio. Prova: bloco 3.
12. O desligado e o rebaixado gravam com o nome e o cargo de agora; o login sem cadastro grava sem nome, sem cargo e marcado como
    não conferido; a outra loja não grava aqui; o visitante não grava; o servidor grava o que mandar. A leitura do histórico
    continua só da gerência da loja. Prova: bloco 3.
13. Aplicar a migration não muda o autor, o nome nem o cargo de nenhuma linha antiga, tira só a marca forjada antes dela, e
    aplicar de novo não tira a marca do que o gatilho gravou. Prova: bloco 4, com o gatilho antigo lido da 20270113.
14. A aba mostra a sonda com o nome e o cargo do cadastro do caixa, e não como a dona; a linha marcada pelo banco com o nome que
    ele escreveu, sem aviso; a sem cadastro e a antiga como "não confirmado", com a frase explicando; sem linha não confirmada, a
    frase não aparece. Prova: `AbaLogs.autor.test.jsx` (visto falhando antes: a aba mostrava "Dona"); `autorDoRegistro.test.js`.
15. A planilha e o PDF levam o mesmo autor da tela, com "(não confirmado)" no que não foi conferido. Prova: `AbaLogs.autor.test.jsx`.

## 6. Edge cases
- **O gerente vê as linhas antigas dos outros como não confirmadas.** Ele só lê a própria linha de `users`, então nas linhas sem
  marca a aba não tem o cadastro de mais ninguém. As linhas novas vêm marcadas pelo banco e aparecem confirmadas para todos. Com o
  tempo, as antigas saem para o arquivo (180 dias).
- **Quem saiu da equipe:** a linha antiga dele aparece não confirmada (a lista é de quem está ativo); a nova, gravada com o token
  antigo, aparece com o nome dele, confirmada, porque o banco o achou no cadastro.
- **O login que passou a ser de outra pessoa:** a linha marcada mostra quem o banco anotou na hora. A linha antiga sem marca
  mostra o cadastro de hoje desse login, como confirmado; é o mesmo login que o banco gravou como autor desde a 20270113.
- **O nome mudou no cadastro:** a linha marcada mostra o nome da época; a antiga sem marca, o de hoje.
- **O super-admin** grava sem cadastro no estabelecimento: a linha sai com o login que veio, marcada `false`, e a aba a mostra
  como não confirmada.
- **O servidor** (funções de borda com `service_role`) grava o que mandar, sem marca, e a aba trata como linha sem marca.
- **Payload que não é objeto** vai inteiro em "dados", com o nome e o cargo ao lado.
- **A gestão em dia renomeia ou exclui um tipo:** como antes; a exclusão leva junto o tipo das categorias (cascata), que roda
  como dono do banco.
- **A migration aplicada duas vezes:** as regras são apagadas e recriadas, o gatilho é o mesmo, e a limpeza da marca não roda.

## 7. Ordem segura de publicação
1. **A migration primeiro** (recomendado): `20270511_grupos_e_historico_pelo_cadastro.sql`, como um arquivo só no SQL Editor.
   Precisa da 20260743, da 20270113 e da 20270313, já aplicadas. Ela prende o histórico contra novas gravações (a leitura
   continua) e as duas tabelas do tipo por inteiro, esperando no máximo meio segundo por cada uma: se vier "canceling statement
   due to lock timeout", nada mudou, e é só rodar de novo. A limpeza da marca percorre o histórico uma vez; quem grava nesse
   tempo espera junto, e o app não fica parado porque grava o histórico sem esperar resposta. O app antigo com o banco novo
   mostra o nome que o banco escreveu, que já é o certo.
2. **Depois, o deploy do app.**
3. A ordem contrária não piora o que existe hoje: o app novo com o banco antigo mostra o cadastro pelo login, ou o nome do
   aparelho como não confirmado. Só a linha que alguém gravar com a marca forjada nesse intervalo aparece como confirmada, como
   toda linha aparece hoje, e a marca dela sai quando a migration entrar.
4. **Para voltar atrás:** as regras, `DROP POLICY categoria_grupo_insert_so_gestao_ativa ON public.categoria_grupo;`, o mesmo com
   `_update_` e `_delete_`, e o mesmo em `grupos_categoria`. O gatilho, reaplicar a definição da 20270113. As marcas gravadas
   ficam nas linhas e não atrapalham o app antigo.

Não há tabela nova, e as regras vêm na própria migration, então não há RLS a configurar no painel. `src/types/database.ts` é
gerado da produção: regerar depois de aplicar (não muda nada nele, que não descreve policies nem gatilhos).

## 8. Resíduos (registrados, fora deste item)
1. **O "Outro" recusado parece gravado.** Tirar o tipo é um DELETE, e a regra que recusa um DELETE só esconde a linha: o banco
   volta zero linhas, sem erro, e o `setCategoriaGrupo` não confere quantas linhas apagou. A tela mostra a categoria sem tipo até
   reler o catálogo, e nada muda no banco. O conserto é pedir a linha apagada de volta e tratar zero linhas como recusa, no
   `CatalogoProvider` e em `src/features/cardapio/dados/gruposCategoria.js`; o `CatalogoProvider` é da rodada 333, em paralelo.
2. **A aba Configurações, Radar, não mostra frase na recusa.** O `CategoriasGrupoTab` e a `SecaoRadar` ignoram o retorno: o tipo
   volta ao que era, e o aviso que a pessoa lê é o do cargo novo (ou o login, para o desligado). Mostrar a frase da rodada 300
   ali é mudança de tela que não estava no pedido.
3. **Linhas antigas com nome de outra pessoa** continuam no histórico, apagadas e marcadas como não confirmadas. Somem quando
   forem para o arquivo, com 180 dias.
4. **O gerente lê só a própria linha de `users`**, por isso vê as linhas antigas dos outros como não confirmadas. Dar ao gerente
   a leitura do nome e do cargo da equipe é decisão de acesso, para outra rodada.
5. **A planilha exportada do Histórico** ainda leva o código da ação (resíduo da rodada 298).

## Resultado do build (2026-12-26)
- **Visto falhando antes.** O cenário 201 rodado no banco sem a 20270511 falhou nas travas (bloco 1: os cinco de token antigo
  gravavam) e no histórico (bloco 3: a sonda saía como "Dona", "admin"). `AbaLogs.autor.test.jsx` falhou com a aba mostrando
  "Dona"; `autorDoRegistro.test.js` não achava a regra.
- **Lint** limpo. **Build** limpo.
- **Suíte:** 834 arquivos, 13835 testes. Seis estouraram o tempo de 5 segundos com a máquina carregada por outras sessões
  rodando a suíte ao mesmo tempo, em arquivos fora desta rodada (`telasSemUseApp`, `manuaisRotulosGuard`, `ProdutoModal`,
  `ModalImportar`, `LayoutComanda`), e passaram todos rodados de novo.
- **Cenários:** 3855 conferências, nenhuma falha, com a 20270511 reaplicada sem erro. O bloco 16 do cenário 174 (cancelamento e
  nota fiscal ao mesmo tempo, com esperas fixas entre três conexões) falhou três vezes com a máquina carregada e passou duas
  vezes com ela mais leve; ele não passa pelo histórico, pelo cadastro nem pelas tabelas do tipo da categoria.
