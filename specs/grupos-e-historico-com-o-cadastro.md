# Rodada 332: o tipo da categoria só com a gestão ativa, e o Histórico de ações com o nome do cadastro

Duas brechas da revisão de segurança, registradas no backlog como TD091 (o que faltava dela) e TD095.

## 1. Escopo
**TD091, o tipo da categoria.** O tipo de cada categoria no Radar de oportunidades (comida, bebida, sobremesa: tabela
`categoria_grupo`) e a lista dos tipos que a tela oferece (`grupos_categoria`) só tinham a regra de escrita da 20260732, que
olha o cargo do token. O token vale por até uma hora depois de a pessoa ser desligada ou rebaixada, e nesse tempo o gerente que
virou caixa, ou foi desligado, continuava trocando o tipo das categorias, e pela API criava, renomeava e apagava tipos, sem que a
tela dissesse nada. A 20270331 pôs as travas `*_so_gestao_ativa` no resto do cardápio, e a 20270502 em `config_delivery`; estas
duas tabelas ficaram de fora.

**TD095, o nome no Histórico de ações.** A aba Histórico de ações (menu Relatório) mostrava `payload.name` e `payload.role`, que o
aparelho manda junto com a ação. O autor (`operator_id`) já vinha do login desde a 20270113, mas o nome e o cargo não: pela API,
o caixa gravava uma linha com o nome "Dona" e o cargo "admin", e a aba mostrava isso como se fosse a dona.

O que muda:
- **Seis regras RESTRICTIVE** (criar, mudar e excluir, nas duas tabelas), com o mesmo nome e a mesma guarda das
  `*_so_gestao_ativa` da 20270331: `gestao_ativa_no_cadastro()` ou o super-admin. Quem perdeu o cargo é recusado pelo banco na
  hora, com o token antigo. A leitura não muda para ninguém.
- **O gatilho do histórico** (`operator_logs_autor_do_login`, da 20270113) passa a escrever também o nome e o cargo, lidos do
  cadastro (`users`) do login no estabelecimento da linha, ignorando o que veio do aparelho nesses dois campos, e marca a linha
  com `payload.autor_conferido`: `true` quando achou o cadastro, `false` quando não achou.
- **A aba** mostra como confirmado só o Operador e o Cargo que o banco conferiu na hora (a marca `true`). O resto aparece
  apagado, com "não confirmado": a linha antiga com o nome e o cargo do cadastro pelo login, para ser legível, ou com os do
  aparelho quando a tela não tem esse cadastro (ajuste da revisão, seção 9). A planilha e o PDF levam o mesmo autor.
- **No banco**: migration `20270511_grupos_e_historico_pelo_cadastro.sql`.

Por que a tela é intuitiva:
- **O que mudou na aba é só o que a pessoa precisa saber para confiar no que lê.** A linha conferida fica como sempre esteve
  (nome, e o cargo no selo), e com o cargo pelo nome ("Administrador", "Garçom") em vez do código. A linha que ninguém conferiu
  aparece apagada, com "não confirmado" ao lado do nome, e uma frase acima da tabela explica a marca: "Onde está “não
  confirmado”, o sistema não conferiu na hora quem fez a ação: é um registro antigo, ou de alguém fora do cadastro da equipe.
  O nome e o cargo podem não ser de quem fez." Sem linha assim, a frase não aparece. É uma marca só para todo caso não
  conferido: quem lê precisa saber se pode confiar no nome, e a frase diz os dois porquês.
- **Na recusa do tipo da categoria**, a pessoa lê o que já lia nas outras recusas da rodada 300 (seção 3, decisão 6).

## 2. Fora de escopo
- O caminho do "Outro" (tirar o tipo da categoria) no app: a recusa volta como zero linhas, sem erro, e a tela não fica sabendo.
  O conserto é no `CatalogoProvider`, que é de outra rodada em paralelo (333). Resíduo 1, resolvido na integração de 27/12
  (seção 10).
- A aba Radar de Oportunidades, em Configurações, que não mostra frase nenhuma na recusa (só volta o tipo e relê o cadastro). Resíduo 2, resolvido
  na integração de 27/12 (seção 10).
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
   - **Configurações, aba Radar de Oportunidades (computador e celular):** o tipo volta ao que era, e a releitura do cadastro avisa o cargo novo
     ("Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.") ou leva o desligado ao login. Desde a integração de 27/12
     (seção 10), a aba também diz "Não deu para salvar o tipo de "X". Nada foi gravado. Seu acesso pode ter mudado: saia do
     sistema e entre de novo." Antes, sem frase na aba (resíduo 2).
   - **"Outro" (tirar o tipo), nas duas telas:** o banco não apaga nada e não dá erro. Até a integração de 27/12, a tela mostrava
     a categoria sem tipo como se tivesse gravado, até reler o catálogo (resíduo 1). Desde ela (seção 10), o `setCategoriaGrupo`
     pede a linha apagada de volta, e zero linhas onde havia o tipo é recusa: o tipo volta, o cadastro é relido e a tela diz a
     frase de cima.
7. **Linha antiga não é reescrita.** A migration não muda o autor, o nome nem o cargo de nenhuma linha. A única escrita é tirar a
   marca `autor_conferido` de linha que já a tivesse antes dela, e só no payload que é objeto (o texto "autor_conferido" ou uma
   lista com ele não são a marca; ajuste da revisão, seção 9): nenhuma gravação legítima a mandou até aqui (nem o app, nem o
   gatilho antigo), então só pode ser de quem tentou passar uma linha falsa por conferida entre o app novo no ar e a migration.
   Isso só acontece na primeira aplicação (a função antiga não tem a palavra `autor_conferido`): aplicada de novo, as marcas que
   o gatilho gravou ficam.
8. **Como a aba trata cada linha** (`regras/autorDoRegistro.js`):
   1. Marcada `true`: o nome e o cargo que o banco escreveu na hora da ação, confirmados, mesmo sem o cadastro na lista da tela e
      mesmo que o login seja de outra pessoa hoje.
   2. Marcada `false`: o login que veio, apagado, com "não confirmado" e sem cargo. A aba não procura o cadastro por esse login,
      porque ele veio do aparelho.
   3. Sem marca (de antes da 20270511, ou gravada pelo servidor): nunca confirmada (ajuste da revisão, seção 9). O nome e o
      cargo do cadastro pelo login, quando a tela tem esse cadastro; sem ele, o nome e o cargo que o aparelho mandou; sem nome,
      o login. Sempre apagados e com "não confirmado": a linha sem marca não tem a prova de quem fez a ação. Antes da
      20270113 o login vinha do aparelho; depois dela o gatilho troca o login pelo de quem grava, quando a pessoa tem linha
      em `users`, e deixa o que veio para quem não tem; e o nome e o cargo vinham do aparelho até a 20270511. Pela linha
      não dá para saber qual foi o caso (ajuste da revisão da integração, seção 10).
   Só o valor `true` (booleano), gravado pelo gatilho novo, confirma; o texto "true" não.

## 4. Arquivos afetados
- `supabase/migrations/20270511_grupos_e_historico_pelo_cadastro.sql` (novo): a limpeza da marca forjada, o gatilho novo, as seis
  regras e a conferência no fim; avisa o vigia.
- `scripts/cenarios-banco/201-grupos-e-historico-pelo-cadastro.sql` (novo; o bloco 4 roda a volta da seção 7 lida deste spec) e
  `scripts/cenarios-banco/rodar.sh` (a migration na reaplicação).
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
    aplicar de novo não tira a marca do que o gatilho gravou. A linha com o payload "autor_conferido", em texto ou em lista, não
    impede a migration nem é mexida (critério 16). Prova: bloco 4, com o gatilho antigo lido da 20270113.
14. A aba mostra a sonda antiga com o nome e o cargo do cadastro do caixa, e não como a dona, mas não confirmada (critério 17); a
    linha marcada pelo banco com o nome que ele escreveu, sem aviso; a sem cadastro e a antiga como "não confirmado", com a frase
    explicando; sem linha não confirmada, a frase não aparece. Prova: `AbaLogs.autor.test.jsx` (visto falhando antes: a aba
    mostrava "Dona"); `autorDoRegistro.test.js`.
15. A planilha e o PDF levam o mesmo autor da tela, com "(não confirmado)" no que não foi conferido. Prova: `AbaLogs.autor.test.jsx`.

Os critérios 16 a 20 vieram do ajuste da revisão e estão na seção 9, cada um com a prova.

## 6. Edge cases
- **Toda linha antiga aparece não confirmada, para todos** (ajuste da revisão). A administradora vê nelas o nome e o cargo do
  cadastro pelo login; o gerente, que só lê a própria linha de `users`, vê o próprio cadastro nas dele e o nome que o aparelho
  mandou nas dos outros. As linhas novas vêm marcadas pelo banco e aparecem confirmadas para todos. Logo depois da migration,
  o histórico inteiro de antes fica apagado; com o tempo, as linhas novas tomam o lugar, e as antigas saem para o arquivo (180
  dias).
- **Quem saiu da equipe:** a linha antiga dele aparece não confirmada, com o nome que o aparelho mandou (a lista é de quem está
  ativo); a nova, gravada com o token antigo, aparece com o nome dele, confirmada, porque o banco o achou no cadastro.
- **O login que passou a ser de outra pessoa:** a linha marcada mostra quem o banco anotou na hora. A linha antiga sem marca
  mostra o cadastro de hoje desse login, como não confirmado: o banco pode nem ter conferido esse login (antes da 20270113, ou
  de quem gravava sem cadastro).
- **O nome ou o cargo mudou no cadastro:** a linha marcada mostra o nome e o cargo da época, os que o banco escreveu na hora da
  ação; a antiga sem marca, os de hoje do cadastro pelo login, como não confirmados.
- **O super-admin** grava sem cadastro no estabelecimento: a linha sai com o login que veio, marcada `false`, e a aba a mostra
  como não confirmada.
- **O servidor** (funções de borda com `service_role`) grava o que mandar, sem marca, e a aba trata como linha sem marca: não
  confirmada. Hoje nenhuma função do servidor grava no histórico; a que passar a gravar e quiser aparecer como confirmada
  escreve a marca ela mesma.
- **Payload que é o texto "autor_conferido", ou uma lista com ele:** qualquer login grava isso (não há regra no payload). A
  limpeza da migration não o toca, a migration aplica, e a aba não o lê como marca: só o objeto tem marca.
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
3. A ordem contrária não piora o que existe hoje: o app novo com o banco antigo mostra toda linha como não confirmada (com o
   nome do cadastro pelo login, ou o do aparelho). Só a linha que alguém gravar com a marca forjada nesse intervalo aparece como
   confirmada, como toda linha aparece hoje, e a marca dela sai quando a migration entrar; o payload "autor_conferido" gravado
   nesse intervalo, em texto ou em lista, não impede a migration (ajuste da revisão, S-1).
4. **Para voltar atrás:** rodar inteiro, no SQL Editor, o bloco "A volta do gatilho e das regras", logo abaixo. **Não**
   reaplicar a função da 20270113 como está: com ela e o app novo no ar (ou uma aba dele aberta, ou o app em cache), a aba
   confia em `payload.autor_conferido === true`, o gatilho antigo deixa essa marca passar, e o caixa volta a gravar pela API uma
   linha "conferida" em nome de quem quiser. A volta é a função da 20270113 com um passo a mais, que descarta a marca vinda do
   aparelho; com ela, o app novo e o antigo podem ficar no ar sem forja, e o app não precisa voltar junto (ajuste da revisão,
   ponto 3). As marcas que o gatilho desta migration gravou ficam nas linhas: são verdadeiras, e o app antigo não as lê. A
   migration aplica de novo depois da volta; a limpeza da marca não roda (a função da volta já tem a palavra), e está certo,
   porque na volta ninguém além do servidor grava a marca. O cenário 201, bloco 4, roda o bloco abaixo como está aqui.

### A volta do gatilho e das regras

```sql
DROP POLICY IF EXISTS categoria_grupo_insert_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY IF EXISTS categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY IF EXISTS categoria_grupo_delete_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY IF EXISTS grupos_categoria_insert_so_gestao_ativa ON public.grupos_categoria;
DROP POLICY IF EXISTS grupos_categoria_update_so_gestao_ativa ON public.grupos_categoria;
DROP POLICY IF EXISTS grupos_categoria_delete_so_gestao_ativa ON public.grupos_categoria;
CREATE OR REPLACE FUNCTION public.operator_logs_autor_do_login()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_login text;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  SELECT u.username INTO v_login
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;
  IF v_login IS NOT NULL THEN
    NEW.operator_id := v_login;
  END IF;
  -- O passo a mais da volta: a marca de conferido nunca vem do aparelho.
  IF jsonb_typeof(NEW.payload) = 'object' THEN
    NEW.payload := NEW.payload - 'autor_conferido';
  END IF;
  RETURN NEW;
END;
$$;
SELECT public.vigia_aceitar('volta_20270511');  -- senão o vigia avisa como mudança feita por fora
```

Não há tabela nova, e as regras vêm na própria migration, então não há RLS a configurar no painel. `src/types/database.ts` é
gerado da produção: regerar depois de aplicar (não muda nada nele, que não descreve policies nem gatilhos).

## 8. Resíduos (registrados, fora deste item)
1. **O "Outro" recusado parece gravado.** Tirar o tipo é um DELETE, e a regra que recusa um DELETE só esconde a linha: o banco
   volta zero linhas, sem erro, e o `setCategoriaGrupo` não confere quantas linhas apagou. A tela mostra a categoria sem tipo até
   reler o catálogo, e nada muda no banco. O conserto é pedir a linha apagada de volta e tratar zero linhas como recusa, no
   `CatalogoProvider` e em `src/features/cardapio/dados/gruposCategoria.js`; o `CatalogoProvider` é da rodada 333, em paralelo.
   **Resolvido na integração de 27/12** (seção 10, critérios 21 e 22).
2. **A aba Radar de Oportunidades, em Configurações, não mostra frase na recusa.** O `CategoriasGrupoTab` e a `SecaoRadar` ignoram o retorno: o tipo
   volta ao que era, e o aviso que a pessoa lê é o do cargo novo (ou o login, para o desligado). Mostrar a frase da rodada 300
   ali é mudança de tela que não estava no pedido. **Resolvido na integração de 27/12** (seção 10, critério 23).
3. **Linhas antigas** (de antes da 20270511) continuam no histórico, todas apagadas e marcadas como não confirmadas, mesmo as
   verdadeiras: depois de gravada, não há como saber se o login de uma linha sem marca foi conferido. Somem quando forem para o
   arquivo, com 180 dias.
4. **O gerente lê só a própria linha de `users`**, por isso vê, nas linhas antigas dos outros, o nome que o aparelho mandou, e
   não o do cadastro (as duas formas, não confirmadas). Dar ao gerente a leitura do nome e do cargo da equipe é decisão de
   acesso, para outra rodada.
5. **A planilha exportada do Histórico** ainda leva o código da ação (resíduo da rodada 298).
6. **A Descrição do Histórico e os campos que vão com ela vêm do aparelho** (ajuste da revisão, ponto 4; a integração abre um
   item novo no backlog). O gatilho escreve só o login, o nome e o cargo; `payload.msg` (a coluna Descrição) e o resto
   (`autorizadoPor`, `motivo`, `venda_id`) são o que o app mandou. O `useCancelarComanda` grava "<comanda> cancelada por X,
   autorizado por Y", com X lido do aparelho, e o `venda:cancelar` do `CaixaProvider` grava "... autorizado por Y"; o Painel
   (`PrecisaAtencao.jsx`) manda a gerência ver em Relatório, Histórico de ações quem cancelou e quem autorizou a venda
   cancelada. Pela API, qualquer login da loja grava uma linha "Comanda 12 cancelada por Dona, autorizado por Dona": o Operador
   sai certo e confirmado, mas a Descrição mente, e é ela que o Painel manda ler. Caminho de correção:
   1. Quem cancelou e quem autorizou já são gravados pelo banco, nas funções com senha da 20270209: quem cancelou pelo cadastro
      do login, quem autorizou pelo dono da senha (`comandas_arquivadas.cancelada_por` e `autorizada_por`,
      `vendas.cancelamento_autorizado_por`). O Painel e a aba Cancelamentos passam a mostrar esses campos, também para a venda
      cancelada inteira, em vez de mandar ler o Histórico.
   2. O registro do histórico dessas ações passa a ser gravado pela própria função do banco, com a frase montada lá a partir
      desses campos, e o app deixa de gravá-lo.
   3. Enquanto isso, a aba pode mostrar a Descrição das linhas gravadas pelo app como texto vindo do aparelho.
   Mexe em `useCancelarComanda`, `CaixaProvider`, `PrecisaAtencao` e nas funções de cancelamento, que são de outras rodadas.

## 9. Ajuste da revisão (2026-12-26)
A revisão de segurança da rodada (reproduzida por verificador adversarial) e a revisão de código acharam um defeito no banco,
um na aba e dois menores. Cada um foi conferido no código antes do conserto.

1. **S-1, a migration parava com um payload em texto.** A limpeza tirava a marca de toda linha com `payload ? 'autor_conferido'`.
   O `?` também responde sim ao payload que é o texto "autor_conferido" e à lista que tem esse texto, e qualquer login de
   qualquer loja grava isso hoje (não há regra no payload, e o gatilho de antes não mexe nele). No texto, o `-` parava a migration
   inteira ("cannot delete from scalar", visto no cenário 201 antes do conserto); na lista, apagaria um item de uma linha antiga.
   Conserto: a limpeza só olha o payload que é objeto (`WHERE jsonb_typeof(payload) = 'object' AND payload ? 'autor_conferido'`).
   A aba só lê a marca em objeto, então o texto e a lista nunca foram marca.
2. **S-2, B-1 e A-1 (o mesmo defeito), a linha sem marca saía confirmada.** O caso 3 de `autorDoRegistro.js` dava como confirmada
   a linha sem marca cujo login achava cadastro, com o nome e o cargo desse cadastro, sem "não confirmado", e a planilha e o PDF
   iam junto. Mas o banco nunca conferiu o login de parte dessas linhas: as de antes da 20270113 (em produção desde 12/12/2026),
   em que ele vinha do aparelho, e as gravadas por login sem linha em `users`, em que a 20270113 deixa o login que veio. Antes da
   20270113, o caixa gravava o login da dona, e a aba mostrava "Dona Ada, Administrador" como confirmado. Conserto: linha sem
   marca nunca sai confirmada. A aba mostra o nome e o cargo do cadastro achado pelo login (legível, com o cargo pelo nome),
   apagados, com o mesmo "não confirmado" dos outros casos, e o cargo sem o selo; a planilha e o PDF levam "(não confirmado)" no
   nome e no cargo. Só a linha que o gatilho novo marcou `true` sai confirmada.
   - **Uma marca só, e a frase reescrita.** "Registro antigo" seria uma segunda marca para a pessoa aprender, e não serviria para
     tudo: a linha marcada `false` (login sem cadastro) é nova. A marca continua "não confirmado". A frase acima da tabela dizia
     que o nome e o cargo vieram do aparelho, o que ficou falso para a linha antiga com o cadastro pelo login; agora diz o que vale
     para todo caso: "Onde está “não confirmado”, o sistema não conferiu na hora quem fez a ação: é um registro antigo, ou de
     alguém fora do cadastro da equipe. O nome e o cargo podem não ser de quem fez."
   - **O efeito para quem usa:** logo depois da migration, o histórico de antes aparece inteiro apagado e não confirmado, também
     para a administradora, até as linhas novas (confirmadas) tomarem o lugar. Está certo: nenhuma dessas linhas foi conferida.
3. **A volta do gatilho reabria a forja.** O "Para voltar atrás" mandava reaplicar a função da 20270113. Com ela e o app novo no
   ar, a aba confia na marca `true`, o gatilho antigo não a tira, e o caixa voltaria a gravar linha "conferida" em nome de
   qualquer um. Das duas saídas (o app volta junto, ou a volta do gatilho descarta a marca vinda do aparelho), a escolhida é a
   segunda, a segura com qualquer app no ar: uma aba aberta do app novo, ou o app em cache, continua lendo a marca mesmo depois
   de o app voltar. O bloco "A volta do gatilho e das regras" (seção 7) é a função da 20270113 com esse passo, e o cenário 201
   roda o texto do spec; o cabeçalho da migration diz o mesmo.
4. **A Descrição do Histórico e os campos ao lado vêm do aparelho.** Não corrigido aqui (é outro tamanho, e mexe em arquivos de
   outras rodadas): resíduo 6, com o caminho de correção, para a integração abrir um item novo no backlog.
5. **A-2, o cargo de hoje no lugar do cargo da época** (não confirmado pela revisão), conferido depois do item 2: o texto
   continua verdadeiro. A linha marcada mostra o nome e o cargo que o banco escreveu na hora da ação, que são os da época; só a
   linha antiga sem marca mostra os de hoje, do cadastro pelo login, e agora sempre como não confirmada (seção 6, "O nome ou o
   cargo mudou no cadastro"). A decisão 5 da seção 3 ("o desligado continua identificado, com o nome e o cargo de agora")
   também continua certa: "agora" é a hora da ação, quando o gatilho lê o cadastro.

### Critérios novos
16. A migration aplica e aplica de novo com linhas antigas de payload "autor_conferido" em texto (gravada pela gerente da outra
    loja) e em lista (gravada pelo caixa), sem mexer nelas, e continua tirando a marca forjada do objeto. Prova: cenário 201,
    bloco 4 (visto falhando antes: "cannot delete from scalar"); `gruposEHistoricoPeloCadastroSqlGuard.test.js` cobra o
    `jsonb_typeof(payload) = 'object'` na limpeza, com a mutação que o tira (visto falhando antes).
17. A linha sem marca nunca sai confirmada: com o login no cadastro, mostra o nome e o cargo desse cadastro, apagados e com "não
    confirmado", e o cargo sem o selo; também a linha antiga com o login da dona. Prova: `autorDoRegistro.test.js` (visto falhando
    antes: `conferido: true`); `AbaLogs.autor.test.jsx` (visto falhando antes: a sonda antiga sem a marca).
18. A planilha e o PDF levam "Caio Caixa (não confirmado)" e "Caixa (não confirmado)" para a sonda antiga, e o confirmado como
    está. Prova: `AbaLogs.autor.test.jsx` (visto falhando antes: saía "Caio Caixa", "Caixa").
19. A frase acima da tabela vale para todo caso não confirmado, e some quando a lista só tem linhas confirmadas (o filtro
    Delivery, com a linha marcada pelo banco). Prova: `AbaLogs.autor.test.jsx` (visto falhando antes: a frase antiga).
20. A volta do spec tira as seis travas e põe o gatilho da 20270113 com o passo que descarta a marca vinda do aparelho: o caixa e
    o login sem cadastro mandam a marca, e ela sai; a marca que o gatilho desta migration gravou fica; e a migration aplica de
    novo depois da volta, com as travas e o gatilho de volta. Prova: cenário 201, bloco 4, que lê o bloco do spec (visto falhando
    antes com a função da 20270113 como estava: a marca do aparelho ficava).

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

## Resultado do ajuste da revisão (2026-12-26)
- **Visto falhando antes.** Cenário 201 com a migration de antes: parou em "cannot delete from scalar" no bloco 4, na linha com
  o payload "autor_conferido" em texto. Com o bloco da volta escrito como o spec dizia antes (a função da 20270113 como está):
  "4. com o gatilho da volta, a marca que o aparelho manda sai" falhou. `autorDoRegistro.test.js` falhou com `conferido: true`
  nas duas linhas sem marca; `AbaLogs.autor.test.jsx` falhou sem "não confirmado" na sonda antiga, com a frase antiga e com a
  planilha levando "Caio Caixa", "Caixa"; o guarda de SQL falhou sem o `jsonb_typeof` na limpeza.
- **Lint** limpo. **Build** limpo.
- **Suíte:** 834 arquivos, 13836 testes. Cinco estouraram o tempo de 5 segundos com a máquina carregada por outras sessões
  (carga perto de 28), em arquivos fora desta rodada (`telasSemUseApp`, `manuaisRotulosGuard`, `ProdutoModal`, `ModalImportar`,
  `conteudoParte1`), e passaram todos rodados de novo, um por vez.
- **Cenários:** 3857 conferências passaram, com a 20270511 reaplicada sem erro; o cenário 201 tem 47, todas passando. Falhou uma
  só, o bloco 16 do cenário 174 (cancelamento e nota fiscal ao mesmo tempo, com esperas fixas entre três conexões), o mesmo do
  build: rodado sozinho duas vezes (depois do cenário 96, de que ele depende), passou inteiro na primeira e falhou o mesmo bloco
  na segunda. Ele não passa pelo histórico, pelo cadastro nem pelas tabelas do tipo da categoria.

## 10. Ajuste da revisão da integração (27/12/2026)
A revisão da integração das rodadas 330 a 336 mandou fechar os resíduos 1 e 2. Conferidos no código antes de mexer: o
`setCategoriaGrupo` com `grupoId` nulo chamava `removerGrupoDaCategoria`, que fazia `delete().eq("category", ...)` sem pedir a
linha de volta, e só olhava o `error`; o `CategoriasGrupoTab` e a `SecaoRadar` faziam `await setCategoriaGrupo(...)` e ignoravam o
retorno. Nenhum discordado.

- **O "Outro" (o "Sem tipo" da aba Radar de Oportunidades).** `removerGrupoDaCategoria` passa a pedir a linha apagada de volta
  (`.select("category")`; a tabela não tem `id`, a chave é a loja e a categoria). No `setCategoriaGrupo`, com o tipo na tela
  (`anterior` tem a categoria) e zero linhas apagadas, é recusa, como no `removeProduct`: o tipo volta, o registro de
  inconsistência é gravado ("write afetou 0 linhas") e o erro `no_rows_deleted` passa por `conferirSeRecusada`, que relê o
  cadastro e põe a frase "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.". A categoria que já
  estava sem tipo não tinha o que apagar, e zero linhas nela não é recusa. O tipo já tirado em outro aparelho, com a tela de
  antes, também volta zero linhas e recebe a mesma frase, como o produto já excluído no `removeProduct`.
- **A aba Radar de Oportunidades, no computador e no celular**, mostra a recusa: "Não deu para salvar o tipo de "Pratos". Nada foi gravado. Seu
  acesso pode ter mudado: saia do sistema e entre de novo." (a frase do Cadastro de Produtos), ou "... Tente de novo." na falha
  que não é recusa. A frase fica em cima da lista, em `role="alert"`, e sai na escolha seguinte. No computador, com o estilo do
  erro da aba Unidades de medida (`.categorias-grupo-tab__erro`, no `ConfiguracoesView.css`); no celular, com o `mod-erro` dos
  módulos, junto da lista (`.cfg-radar__erro`).

### Critérios novos
21. O "Outro" recusado pela regra (zero linhas onde havia o tipo) volta com o código `no_rows_deleted` e a frase de quem teve o
    acesso mudado, relê o cadastro e deixa o tipo na tela. Prova: `AppContext.acessoMudado.test.jsx`, "o Outro recusado (zero
    linhas apagadas onde havia uma) ..." (visto falhando antes: `Cannot read properties of null (reading 'code')`, o erro
    voltava nulo).
22. O "Outro" que apagou a linha sai sem erro e tira o tipo; o da categoria sem tipo não é recusa; e a camada de dados pede a
    linha apagada de volta pela categoria. Prova: `AppContext.acessoMudado.test.jsx`, "o Outro que apagou a linha sai sem erro,
    ..." (passa antes e depois: é o controle) e `src/features/cardapio/dados/gruposCategoria.test.js`, "apaga só a categoria
    pedida e pede a linha de volta, ..." (visto falhando com o `delete().eq()` de antes: sem o `select`).
23. A aba Radar de Oportunidades do computador e a do celular mostram a frase da recusa com o nome da categoria, e a falha comum pede para tentar
    de novo, sem o texto técnico. Prova: `CategoriasGrupoTab.test.jsx` (2 testes) e `SecaoRadar.test.jsx` ("o Sem tipo recusado
    ..."), vistos falhando antes com `Unable to find an accessible element with the role "alert"`; o "gravou: nenhuma frase de
    erro" passa antes e depois.

Sem migration, sem cenário, sem banco: a regra do banco não mudou, só o app passou a ler a resposta dela.

## 11. Ajuste da revisão da integração, documentos (27/12/2026)
Pontos da revisão final da integração das rodadas 330 a 336 que tocam esta rodada, conferidos no código antes de mexer. Só
documentos e um comentário de código. Os trechos das frases do combo e os resíduos 4, 6 e 7 da seção 8 são do ajuste do
código, em paralelo, e não foram tocados.

- **Os nomes das telas** (ponto 10). A aba de Configurações é "Radar de Oportunidades" (`configuracoes/desktop/apoio.jsx`,
  `label: "Radar de Oportunidades"`; no celular, "Radar de oportunidades"), e não "Radar". O Histórico de ações é a aba do
  menu "Relatório" (`useSidebar.js`, `label: "Relatório"`; `RelatorioView.jsx`, `Logs: "Histórico de ações"`), e não
  "Relatórios". Corrigidos neste spec (seção 1, TD095 e o item fora de escopo; seção 3, item 8.2; seção 8, resíduo 2), no
  `PDV.md` (o parágrafo do tipo da categoria) e no `ESTOQUE.md` (o histórico da devolução, que dizia "aba Logs").
- **A linha sem marca** (ponto 12). Três textos diziam que o banco "nunca conferiu o login" de toda linha sem marca: a seção
  3, item 8.3, deste spec, o `RELATORIOS.md` e o comentário do caso 3 de `autorDoRegistro.js`. Não é verdade para toda
  linha: desde a 20270113, o gatilho troca o login pelo de quem grava quando a pessoa tem linha em `users`. O que vale é que
  a linha sem marca não tem a prova de quem fez a ação: não dá para saber se ela é de antes da 20270113 (o login vinha do
  aparelho) ou de alguém sem linha em `users` (o gatilho deixa o login que veio), e o nome e o cargo vinham do aparelho até
  a 20270511. Por isso ela aparece como não confirmada. A regra do código não mudou (só o comentário). A seção 9, item 2,
  já dizia "parte dessas linhas", e está certa.
- **Fora do território, para quem mexer nos testes:** os comentários do topo de `AbaLogs.autor.test.jsx` (linha 8) e de
  `autorDoRegistro.test.js` (linha 10) repetem o "o banco nunca conferiu esse login" de forma geral. O da linha 27 de
  `autorDoRegistro.test.js` fala do caso do teste (o login forjado pelo aparelho) e está certo.

### Critérios do ajuste da revisão da integração
24. **Os textos chamam as telas pelo nome que está na tela.** Prova: este spec, o `PDV.md` e o `ESTOQUE.md` só com "Radar
    de Oportunidades" para a aba de Configurações, "menu Relatório" para o Histórico de ações, e nenhum "Logs" como nome
    de aba; os rótulos em `apoio.jsx`, `useSidebar.js` e `RelatorioView.jsx`. Visto antes: as três conferências de texto
    em "NAO".
25. **A linha sem marca é explicada pelo que vale: ela não tem a prova de quem fez a ação, e por isso aparece como não
    confirmada.** Prova: seção 3, item 8.3, o `RELATORIOS.md` (caso 3 da regra do autor) e o comentário do caso 3 de
    `autorDoRegistro.js`; `autorDoRegistro.test.js` e `AbaLogs.autor.test.jsx` continuam verdes (a regra não mudou). Visto
    antes: a frase "nunca conferiu o login" nos três.
