# Quem foi desligado ou rebaixado perde na hora o poder de mudar preço, cardápio e dados fiscais (TD072, primeira parte)

## 1. Escopo
Quem é desligado ou rebaixado continua com o acesso antigo valendo por até uma hora. Nesse tempo, as regras de escrita do
cardápio e do fiscal deixavam a pessoa gravar, porque olham só o cargo que está no token. Ela punha a pizza a R$ 0,01, e o
caixa e o cardápio online vendiam por esse preço; ou trocava o ambiente e o CNPJ da nota. O valor gravado ficava.

Com a migration `20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql`, o banco confere o cadastro na hora de cada gravação:

| Quem grava | Onde |
|---|---|
| Gerente e administrador ativos | `products`, `produto_delivery`, `combos`, `combo_produtos`, `combo_subprodutos`, `subprodutos`, `grupos_escolha`, `grupo_escolha_itens`, `grupos_complemento`, `complementos`, `produto_grupos`, `grupo_subgrupos` e `itens_fiscal` |
| Só o administrador ativo | `tenant_fiscal_config` e `nfce_inutilizacoes` |
| Quem emite nota: gerente, administrador e caixa ativos | `nfce_emitidas`, `nfce_emissao_trava` e as funções `set_contingencia_fiscal` e `proximo_numero_nfce` |

Quem está em dia continua com exatamente o que tinha. A leitura não muda para ninguém.

Quatro botões do Cadastro de Produtos (ligar e excluir combo, ligar e excluir subproduto) diziam que deu certo quando o
banco não mudava nada. Agora desfazem e dizem: **"Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de
novo."** Por que é intuitivo: uma frase diz o que aconteceu, a outra a única coisa a fazer, e entrar de novo resolve os dois
casos possíveis (o cargo mudou, ou outra pessoa já tinha excluído o item).

## 2. Fora de escopo
- As outras linhas da seção 11 de `specs/so-gestao-ativa-muda-a-config.md`: comandas, financeiro, delivery, clientes,
  identidade, estoque, organização e venda.
- Encurtar a validade do token ou derrubar a sessão de quem foi desligado.
- As telas do Delivery, do Fiscal, da importação e o `CatalogoProvider` (seção 11, resíduos): são de outras rodadas em curso.
- Qualquer emissão de nota, mesmo de teste. Só foram feitas, no banco descartável, as gravações que a emissão faz.

## 3. Origem e decisões
- Pedido do dono de 2026-12-24 ("Sim" para "Posso começar a construir esses dois consertos?"): construir e testar, sem
  publicar. O molde é a `20270313` (rodada 253).
- **Reproduzido antes de consertar.** Sem a migration, o cenário 172 para na primeira conferência: o gerente desligado muda o
  preço da pizza. Com as regras de antes, o cliente compra pelo site por R$ 0,01 (bloco 1), e quem perdeu o cargo grava nas
  17 tabelas tudo o que o cargo antigo gravava (bloco 2).
- **Por cima, e não no lugar.** Três regras RESTRICTIVE por tabela (criar, mudar e excluir), 51 no total, criadas num laço
  porque o que muda de uma lista para outra é só quem passa. Nenhuma regra antiga muda.
- **Nenhuma função de conferência nova.** `gestao_ativa_no_cadastro()` e `caixa_ativo_no_cadastro()` são da `20270313`, e
  `admin_ativo_no_cadastro()` é da `20270304`. As três conferem a mesma coisa: conta de acesso, loja do token, cadastro ativo
  e o cargo, lidos no instante da gravação (VOLATILE).
- **As duas funções da emissão ganham a conferência por dentro.** São SECURITY DEFINER e não passam pelas regras. Foram
  recriadas da `20270118`, a última definição, e o guarda de texto cobra que só a guarda mudou. O cargo do token continua
  exigido: o garçom promovido a caixa só emite quando o token renova, como já era.
- **`excluir_unidade_medida` entrou, e não estava na lista.** Ela roda com o acesso de quem chama e mexe em duas tabelas: tira
  a unidade dos produtos e apaga a unidade. Com a trava só em `products`, o administrador desligado apagaria a unidade sem
  tirá-la de produto nenhum, uma ponta solta que esta rodada criaria. Uma conferência antes do primeiro passo mantém o "tudo
  ou nada". O servidor segue como antes.
- **Zero linhas vira recusa nas telas** (`gravacaoConferida.js`), no jeito que o combo do delivery já fazia.

### O que foi levantado e não se confirmou
- **A venda não grava em `products`.** `baixar_estoque`, `baixar_estoque_subproduto` e `entrada_estoque` gravam em `estoque` e
  `estoque_subprodutos`, e o "Acabou" grava em `produtos_em_falta`. `produto_acabou` só lê. Mesmo assim, as nove operações de
  venda, estoque, cozinha e compra pelo site foram comparadas antes e depois, para as 21 pessoas do cenário.
- **O servidor não chama as funções da emissão.** `emitir-nfce` usa o acesso de quem está no caixa. Com a chave do servidor as
  duas já recusavam, e continuam recusando.

## 4. Quem grava nestas tabelas
Pelo catálogo do banco montado com todas as migrations (funções, gatilhos, cascatas, views) e pelo código (`src`,
`supabase/functions`, `bot`). O cenário 172, bloco 3, refaz a busca no catálogo: função nova que grave aqui e não tenha prova
reprova o cenário.

| Caminho | Com que acesso | Depois da migration |
|---|---|---|
| Cadastro de Produtos, combos, subprodutos e opções (`src/features/cardapio`) | da pessoa | só gestão ativa |
| Delivery: publicar, o endereço da foto, grupos, complementos, combo no site (`src/features/delivery`) | da pessoa | só gestão ativa (o arquivo da foto, não: seção 11) |
| Importar planilha pelo app e o robô `bot/importador-cardapio` | da pessoa (o robô entra com um login da loja) | só gestão ativa |
| Configuração fiscal e imposto do produto (`src/features/fiscal`) | da pessoa | administrador ativo, e gestão ativa |
| Emitir, reenviar, cancelar e inutilizar nota (funções de borda) | da pessoa; as quatro já conferem o cadastro ativo | igual para quem está em dia |
| `salvar_combo`, `salvar_subproduto` | de quem chama | caem na regra nova |
| `excluir_unidade_medida` | de quem chama | conferência por dentro |
| `set_contingencia_fiscal`, `proximo_numero_nfce` | do dono do banco | conferência por dentro |
| `jarvas_importar_cardapio`, `jarvas_desfazer_importacao_cardapio` | do dono do banco; já conferiam o cadastro ativo | igual |
| `fiscal_definir_provedor`, `apagar_dados_estabelecimento` | do dono do banco, só o super-admin ativo | igual |
| Gatilhos `publicar_produto_novo_no_delivery` e `espelhar_produto_no_delivery` | do dono do banco, em nome de quem gravou o produto | igual |
| Exclusão em cascata de um produto, combo ou grupo | do dono do banco | igual |
| Certificado digital e importação pelo Console (funções de borda) | do servidor | igual |

**Não gravam aqui:** `importar_nota_fiscal` (a de fornecedor), `registrar_venda_completa`, `registrar_venda_delivery`,
`criar_pedido_delivery`, `ajustar_estoque` e `importar_estoque`.

**Permissão por cargo (`role_permissions`).** O dono pode liberar o Cadastro de Produtos para o caixa ou o garçom. A tela
aparece, mas o banco nunca aceitou: a regra antiga já exigia gerente ou administrador. E o gerente sem essa permissão continua
passando no banco. Nada muda nos dois casos (cenário 172, bloco 2).

## 5. O que lê quem perdeu o acesso com a tela aberta
Conferido no código, tela por tela. Criar e "criar ou mudar" recusados dão erro; mudar e excluir recusados só não pegam linha.

| Tela | O que aparece | Diz a verdade? |
|---|---|---|
| Produto: salvar | "Nenhuma linha atualizada, sem permissão ou produto inexistente.", ou o texto do banco no produto novo | sim, em linguagem técnica |
| Produto: excluir | "Não deu para excluir o produto. Nada foi apagado, tente de novo." | sim |
| Combo e subproduto: salvar | "Este combo não existe mais, ou seu usuário não pode alterá-lo." e as parecidas | sim |
| **Combo e subproduto: ligar, desligar e excluir** | antes, a tela mudava como se tivesse gravado. Agora, "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo." | **corrigido nesta rodada** |
| Unidade de medida: excluir | "Seu usuário não pode excluir unidades de medida. Peça ao administrador." | sim |
| Delivery: publicar, ligar, salvar grupo | "Não foi possível atualizar.", "Não foi possível salvar o grupo." | sim |
| **Delivery: tirar um produto do site** | "Removido do delivery.", e o produto continua na lista recarregada | **não** (resíduo) |
| Delivery: remover um grupo | nenhuma frase; o grupo continua lá | **não** (resíduo) |
| Importar planilha: produtos novos | para no primeiro erro | sim |
| **Importar planilha: só atualizações** | conta como atualizados os que o banco não mudou | **não** (resíduo) |
| Configuração fiscal | "Não foi possível salvar. Verifique a conexão e tente de novo." | sim, com o motivo errado |
| Imposto do produto | "Erro ao salvar configuração fiscal." | sim |
| Emitir, reenviar, cancelar, inutilizar | a recusa da função de borda ("Seu acesso não permite emitir nota fiscal. Fale com o gerente." e as parecidas) | sim |

## 6. O custo, medido
Postgres 16 descartável, 20 mil usuários no cadastro, o menor valor entre seis rodadas alternadas de medianas, em
milissegundos.

| Operação | Antes | Depois |
|---|---|---|
| Venda comum: três itens, o pagamento e as três baixas de estoque | 1,9 | 2,0 |
| Baixa de estoque de um item | 0,36 | 0,37 |
| Ler 2 mil produtos | 84 | 83 |
| Mudar o preço de um produto | 0,47 | 0,88 |
| Criar 2 mil produtos de uma vez | 179 | 270 |
| Criar um lote de 200, o da importação | 18 | 28 |
| Mudar 2 mil produtos de uma vez | 312 | 483 |
| Mudar 2 mil produtos, um por vez (o que a importação e o reordenar fazem) | 643 | 1294 |
| Numerar uma nota | 0,09 | 0,37 |
| Segurar a venda e gravar a nota | 0,29 | 0,99 |

A venda não muda. Quem grava paga de quatro a nove centésimos de milissegundo por linha criada ou mudada, menos de meio
milissegundo por produto salvo sozinho. Perto da ida e volta pela internet de cada gravação, não aparece. Por isso as funções
continuam VOLATILE, que é o que fecha a gravação simultânea (critério 8).

## 7. Arquivos
- `supabase/migrations/20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql` (nova) e as linhas dela em `supabase/schema.sql`
- `scripts/cenarios-banco/172-gestao-ativa-cardapio-e-fiscal.sql` (novo) e a linha dela em `rodar.sh`
- `scripts/cenarios-banco/00-base.sql`: a ajuda nova `teste.como_em_dia`, que é a `teste.como` com o funcionário ativo no
  cadastro. Os cenários 10, 30, 40, 99 e 137 simulavam a gestão com um login sem cadastro e passaram a usá-la. Nenhuma
  conferência deles mudou
- `src/lib/cardapioEFiscalSoGestaoAtivaSqlGuard.test.js` (novo)
- `src/lib/usuariosSoAdminAtivoSqlGuard.test.js`: ele reprovava qualquer migration seguinte que citasse
  `admin_ativo_no_cadastro`. Agora reprova quem recria a função ou tira as travas de `users` e `role_permissions`, também num
  laço (ajuste 1, seção 12)
- `src/features/cardapio/dados/gravacaoConferida.js` (novo), `dados/combos.js`, `dados/subprodutos.js`,
  `desktop/CombosView.jsx`, `desktop/SubprodutosView.jsx` e os testes das duas telas
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (Permissões) e `CAIXA.md` (uma frase)
- a seção 11 de `specs/so-gestao-ativa-muda-a-config.md`

## 8. Critérios de aceite
1. O gerente desligado não muda o preço, e o cliente continua comprando pelo preço certo no cardápio online. Sem as travas,
   comprava por R$ 0,01. Prova: cenário 172, bloco 1.
2. Quem mudou de cargo, foi desligado, não tem cadastro ou é de outra loja só grava o que o cargo do token **e** o de agora
   podem os dois. Prova: bloco 2, com 12 pessoas nessa situação, as 17 tabelas (criar, mudar, excluir e o "criar ou mudar" do
   app) e as funções.
3. Quem está em dia, o servidor, o super-admin e o visitante têm o mesmo resultado de antes em cada uma das 77 operações.
   Prova: bloco 2, com as regras e as funções de antes lidas das migrations que as deixaram assim. A matriz esperada também
   está por extenso, para o "igual a antes" não ser igual por engano.
4. Vender, baixar e dar entrada no estoque, avisar que acabou e comprar pelo site dão o mesmo resultado para todo mundo.
   Prova: bloco 2.
5. O caixa em dia faz a nota inteira (segura a venda, tira o número, grava a nota, liga a contingência, solta a venda), fecha
   a pendente com o token renovado quando a internet volta, a gerente cancela e a administradora inutiliza. O caixa desligado
   não faz nenhum passo e não gasta número. Prova: bloco 4.
6. Todo caminho que grava nestas tabelas está na lista e tem prova. Prova: bloco 3, pelo catálogo (funções, comando montado na
   hora, cascatas, views e regras de reescrita).
7. O produto novo entra sozinho no cardápio online, o desligado sai, e excluir um produto leva o que era dele. Prova: bloco 5.
8. Quem é rebaixado enquanto espera a vez de salvar não grava. Prova: bloco 7, com duas conexões.
9. A mensalidade bloqueada continua bloqueando, a trava não recusa o super-admin, e nem com uma regra aberta por engano o
   desligado grava. Prova: bloco 6.
10. A migration vale aplicada antes ou depois da `20270310_nfce_caixa_le_cadastro_fiscal` (PR 316). Prova: aplicadas nas duas
    ordens, o banco fica igual (regras, funções e permissões), e o cenário 172 passa nas duas. Ver a seção 10.
11. A consulta de antes lista quem ficaria sem gravar. Prova: bloco 8, que roda o texto da seção 9.
12. Cada parte da trava é necessária. Prova: 34 versões estragadas da migration no banco descartável, e o cenário 172 reprovou
    as 34. E o guarda de texto, com 22 mutações.
13. A migration aplica duas vezes. Prova: o fim do `rodar.sh`.
14. Nas telas de combos e de subprodutos, a gravação que não pegou linha nenhuma desfaz e diz o que fazer. Prova: quatro testes
    vistos falhando antes, em `CombosView.test.jsx` e `SubprodutosView.test.jsx`.

Os critérios 15 a 19 são do ajuste 1 e estão na seção 12.

## 9. Ordem segura de publicação
A migration não depende do app, e o app novo funciona igual antes e depois dela. A `20270304` e a `20270313`, já aplicadas,
vêm antes.

1. Mesclar e esperar o app subir.
2. **Antes da migration, só leitura.** Rodar as duas consultas abaixo no SQL Editor. Elas não mudam nada.

### A consulta de antes

```sql
WITH pessoas AS (
  SELECT t.nome AS restaurante, u.name AS pessoa, u.username AS usuario,
         u.role AS cargo_no_cadastro, u.active IS TRUE AS ativo, a.id IS NOT NULL AS tem_conta,
         a.raw_app_meta_data ->> 'gastro_role' AS cargo_na_conta, a.last_sign_in_at AS ultima_entrada,
         u.role IN ('caixa', 'gerente', 'admin') AS grava,
         lower(btrim(u.role)) IN ('caixa', 'operador', 'gerente', 'admin', 'administrador', 'administradora') AS parece_que_grava
    FROM public.users u
    JOIN public.tenants t ON t.id = u.tenant_id
    LEFT JOIN auth.users a ON a.id = u.auth_id
), situacoes AS (
  SELECT p.*, CASE
           WHEN tem_conta AND ativo AND parece_que_grava AND NOT grava THEN '1. cargo escrito de outro jeito no cadastro'
           WHEN tem_conta AND cargo_na_conta IN ('caixa', 'gerente', 'admin') AND cargo_na_conta <> cargo_no_cadastro THEN '2. a conta diz um cargo e o cadastro diz outro'
           WHEN tem_conta AND NOT ativo AND grava THEN '3. desligado, com conta de acesso'
           WHEN NOT tem_conta AND ativo AND grava THEN '4. ativo, sem conta de acesso'
         END AS situacao
    FROM pessoas p
)
SELECT situacao, restaurante, pessoa, usuario, cargo_no_cadastro, cargo_na_conta, ultima_entrada
  FROM situacoes
 WHERE situacao IS NOT NULL
 ORDER BY situacao, restaurante, pessoa;
```

Como ler:
- **1. cargo escrito de outro jeito:** já não consegue gravar hoje. Corrigir o cargo em Configurações, Usuários.
- **2. a conta diz um cargo e o cadastro diz outro:** vale o do cadastro, que é o que o token copia. Conferir se o cadastro
  está certo. Nada no sistema grava o cargo na conta, então o normal é não vir ninguém.
- **3. desligado, com conta de acesso:** é quem a migration quer barrar. Conferir só se alguém daqui ainda trabalha.
- **4. ativo, sem conta de acesso:** não entra no sistema, então não é afetado.

**Consulta 2, restaurantes.** Onde ninguém mudaria o cardápio, ou ninguém emitiria a nota. O esperado é vir vazia, ou só com
estabelecimento de teste ou parado:

```sql
SELECT t.nome, t.slug, f.ativo IS TRUE AS emite_nota,
       count(a.id) FILTER (WHERE u.active IS TRUE AND u.role IN ('gerente', 'admin')) AS mudam_o_cardapio,
       count(a.id) FILTER (WHERE u.active IS TRUE AND u.role IN ('caixa', 'gerente', 'admin')) AS emitem_nota,
       max(a.last_sign_in_at) AS ultima_entrada_de_alguem
  FROM public.tenants t
  LEFT JOIN public.users u ON u.tenant_id = t.id
  LEFT JOIN auth.users a ON a.id = u.auth_id
  LEFT JOIN public.tenant_fiscal_config f ON f.tenant_id = t.id
 GROUP BY t.nome, t.slug, f.ativo
HAVING count(a.id) FILTER (WHERE u.active IS TRUE AND u.role IN ('gerente', 'admin')) = 0
 ORDER BY t.nome;
```

### A migration e a conferência de depois

3. Fora do horário de pico, rodar a `20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql` inteira, de uma vez, no SQL Editor.
   Criar as regras precisa das 17 tabelas só para ela, e quem abre o cardápio espera junto. Sem ninguém no caminho é um
   instante. Se uma consulta longa estiver usando uma das tabelas, a migration desiste depois de meio segundo por tabela com "canceling
   statement due to lock timeout": **nada mudou, e é só rodar de novo**. Vale o mesmo para "deadlock detected".
4. **Depois, só leitura.** A primeira tem de devolver 51 regras em 17 tabelas. A segunda, `conferencia` verdadeira nas três
   funções, com `dono_passa_por_cima` verdadeiro (é o que mantém os gatilhos e as cascatas funcionando):

   ```sql
   SELECT count(*) AS regras, count(DISTINCT tablename) AS tabelas
     FROM pg_policies
    WHERE schemaname = 'public' AND permissive = 'RESTRICTIVE' AND tablename NOT IN ('config', 'users', 'role_permissions')
      AND policyname ~ '_(insert|update|delete)_so_(gestao_ativa|admin_ativo|quem_emite_ativo)$';

   SELECT p.proname, p.prosrc LIKE '%_ativ%_no_cadastro()%' AS conferencia, r.rolsuper OR r.rolbypassrls AS dono_passa_por_cima
     FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('set_contingencia_fiscal', 'proximo_numero_nfce', 'excluir_unidade_medida');
   ```
5. Na loja, um gerente muda o preço de um produto e volta ao de antes, e o caixa fecha uma venda. Onde a nota fiscal estiver
   ligada, conferir que a nota da próxima venda de verdade saiu.

**Para voltar atrás**, na hora e sem perder dado:

```sql
DO $volta$
DECLARE v record;
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);  -- se desistir, nada mudou: rodar de novo
  FOR v IN SELECT policyname, tablename FROM pg_policies
            WHERE schemaname = 'public' AND permissive = 'RESTRICTIVE' AND tablename NOT IN ('config', 'users', 'role_permissions')
              AND policyname ~ '_(insert|update|delete)_so_(gestao_ativa|admin_ativo|quem_emite_ativo)$' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', v.policyname, v.tablename);
  END LOOP;
END $volta$;
SELECT public.vigia_aceitar('volta_20270331');  -- senão o vigia avisa como mudança feita por fora
```

As três funções podem ficar como estão: só recusam quem perdeu o cargo. Para voltar também as funções, rodar de novo o trecho
"X-11" da `20270118_banco_mais_fechado.sql` (só as duas funções da nota, e não o arquivo inteiro) e a
`20270129_excluir_unidade_por_tipo.sql`.

## 10. Casos-limite
- **Promovido com o token antigo:** o caixa que virou gerente continua emitindo, e só muda o cardápio quando o token renova.
  Já era assim.
- **Administrador que virou gerente:** muda o cardápio já com o token antigo, e não mexe mais na configuração fiscal.
- **Desligado no meio de uma emissão:** a função de borda confere o cadastro no começo. Se a pessoa for desligada nos segundos
  em que a própria nota dela está na Sefaz, a nota pode ser autorizada e o registro dela no banco ser recusado. O número fica
  pulado, a chave sai no cupom do cliente e no log da função, e a venda poderia pedir outra nota. É raro, porque precisa ser a
  mesma pessoa nos mesmos segundos, e antes só não acontecia porque o desligado continuava podendo gravar. A trava da venda que
  sobrar vale dois minutos e é tomada pelo próximo.
- **PR 316, aberto:** mexe na leitura e nas permissões das tabelas fiscais. As duas migrations valem em qualquer ordem. O
  cenário 120 dele simula a gestão com um login sem cadastro e cai quando as duas se juntarem: trocar nele
  `teste.como('admin', :`, `teste.como('gerente', :` e `teste.como('caixa', :` por `teste.como_em_dia(` com os mesmos
  argumentos. Conferido: com a troca, ele passa inteiro.
- **O robô de importação** (`bot/importador-cardapio`) entra com um login da loja. Se esse login for desligado, ele para na
  hora, e não em até uma hora.

## 11. Resíduos
- **Duas telas ainda dizem que deu certo sem ter dado** (seção 5). `removerProdutoDelivery`, `removerGrupoComplemento`,
  `removerComplemento`, `desvincularGrupoProduto`, `desvincularSubgrupo` e os três `reordenar` de
  `src/features/delivery/dados/admin.js`, e o laço de atualização de `src/features/importacao/dados/produtos.js`: pedir
  `.select("id")` e tratar zero linhas como recusa, como em `gravacaoConferida.js`.
- **"Verifique a conexão"** na configuração fiscal, quando o problema é o acesso. O arquivo é do PR 316. Com o erro 42501, a
  frase certa é "Seu acesso mudou. Saia e entre de novo.".
- **"Nenhuma linha atualizada, sem permissão ou produto inexistente."** (`src/context/CatalogoProvider.jsx`) é linguagem
  técnica. Sugestão: a mesma frase desta rodada.
- **A tela de permissões deixa liberar o Cadastro de Produtos para o caixa e o garçom, e o banco recusa.** É de antes. Ou a
  tela não oferece, ou o banco passa a aceitar: decisão do dono.
- **O desligado ainda cria unidade de medida e muda taxa e horário do delivery** até o token vencer: são das outras linhas da
  seção 11 do spec da 253.
- **O desligado ainda troca e apaga o arquivo da foto no cardápio online** até o token vencer. O endereço da foto, em
  `produto_delivery`, está travado, mas o arquivo mora no bucket `delivery-fotos`, e as regras dele (`delivery_fotos_insert`,
  `_update` e `_delete`, da `20270118`) olham só o cargo do token. O cliente veria a foto trocada ou sumida. É a linha
  Identidade da seção 11 do spec da 253. O conserto é o mesmo desta rodada, nas três regras.
- **Se alguém salvar um combo no mesmo instante em que a migration entra**, o banco pode escolher um dos dois para desistir: a
  pessoa vê o erro ao salvar e tenta de novo, ou a migration para e é repetida. Nunca fica pela metade. Já era assim antes do
  ajuste 1 (medição na seção 12). Por isso o "fora do horário de pico".
- **Há duas rodadas 290.** A `main` recebeu, de outra sessão, a rodada 290 da TD059 (regras de acesso das
  vendas, migration `20270405`, cenário `170-vendas-rls-sem-custo-por-linha.sql`, spec `rls-vendas-sem-custo-por-linha.md`).
  Esta é a da TD072. O número do cenário era o reservado para esta rodada, então ficou, e os dois cenários não usam mais nenhum
  nome, login ou cadastro igual (critério 18). Quem integra pode dar outro número a este sem mexer no de lá. Em `rodar.sh` o
  merge dá conflito numa linha só: ficam as duas migrations na lista, a `20270331` antes da `20270405`.
- **O guarda da configuração (`src/lib/configSoGestaoAtivaSqlGuard.test.js`, rodada 253) tem a mesma brecha que o ponto 4 do
  ajuste 1 fechou nos outros dois**: não vê a trava tirada num laço. Fora do que esta rodada pode mexer. O conserto é copiar
  a busca do guarda desta rodada.

## 12. Ajuste 1 da revisão
A revisão independente pediu um conserto obrigatório e quatro menores. Todos foram confirmados no código e atendidos.

1. **O número da migration (obrigatório).** 20270340 não é uma data de calendário (40 de março), e
   `src/lib/migrationsNomeGuard.test.js` reprovava a suíte. A migration agora é a `20270331`, livre na `main` e em todas as
   branches, locais e do GitHub. O número reservado para a rodada não tinha como ser usado, e por isso foi trocado.
2. **A migration podia parar o cardápio.** Ela pedia as 17 tabelas uma a uma, começando por `products`, sem limite de espera.
   Com um relatório de notas demorado aberto, segurava o cardápio até o relatório acabar, e o cliente do site caía no limite
   de 5 segundos. Agora pede as 17 de uma vez, antes de mudar a primeira, e espera no máximo 2 segundos por cada uma. Se não
   der, desiste sem mudar nada. No fim devolve o tempo de espera de antes, como a `20270405`. O SQL de voltar atrás ganhou o
   mesmo limite.
3. **Dois cenários 170.** Os nomes, os logins e os cadastros deste deixaram de coincidir com os do outro. Se um parar no meio,
   o outro não cai por causa dele. O resto está na seção 11.
4. **O guarda não via a trava tirada num laço**, que é como a própria migration e o SQL de voltar atrás fazem, nem a função
   recriada sem o `public.`. Agora os dois guardas reprovam a migration posterior que cite o nome da trava, cite o final do nome
   junto de `DROP POLICY` ou `ALTER POLICY`, monte o nome da regra na hora, ou recrie uma das funções, com ou sem `public.` e
   aspas. Cada um tem uma lista de exceções por nome de arquivo: a do guarda de usuários tem só esta migration, e a deste está
   vazia. Consequência: a próxima rodada que criar travas com o mesmo final de nome em outras tabelas confere e entra na lista.
5. **O arquivo da foto** não era coberto e a seção 4 dava a entender que sim. A linha foi corrigida e o resíduo, registrado.

### Critérios novos
15. O nome da migration passa na regra de nomes, e a suíte fica verde. Prova: `migrationsNomeGuard.test.js`, vermelho antes.
16. Com uma consulta longa numa das 17 tabelas, o cliente que abre o cardápio é atendido antes dos 5 segundos, e a migration
    desiste sem mudar nenhuma trava. Prova: cenário 172, bloco 9, com três conexões. Com a versão de antes, o bloco falha: o
    cliente não é atendido.
17. Repetida sem ninguém no caminho, ela passa, recria as 51 travas e devolve o tempo de espera de antes. Prova: bloco 9. Três
    versões estragadas (sem limite, com limite de 30 segundos, sem devolver o tempo) reprovam o bloco, e o guarda de texto
    cobra a lista das 17 tabelas no pedido.
18. Os dois cenários 170 não têm nome, login nem cadastro em comum. Prova: rodados juntos, com a `main`, e também com este
    parado no meio de propósito: o outro passa inteiro. Com os nomes de antes, na mesma parada, o outro caía com "duplicate
    key value violates unique constraint "users_pkey"" e deixava de fazer as conferências dele.
19. O guarda desta rodada reprova o SQL de voltar atrás da seção 9 (lido daqui pelo teste), e o de usuários, o mesmo laço. Os
    dois reprovam também o laço por nome de tabela, o nome entre aspas e a função sem `public.`, e não reprovam a regra de outra
    tabela nem quem só usa a função de conferência. Prova: 17 trechos que têm de ser pegos, 12 deles vistos passando pela busca
    de antes, e 7 que não podem ser pegos.

### Medição do ponto 2
Seis conexões sem parar no Postgres descartável, quatro abrindo o cardápio online e duas salvando combo, e a migration
aplicada 60 vezes por cima. Ela entrou nas 60, e nenhuma abertura do cardápio falhou. A maior espera de alguém foi de 2,4
segundos (1 segundo na versão de antes), bem abaixo dos 5 do visitante. Em cerca de metade das aplicações um dos combos que
estavam sendo salvos foi recusado por impasse: 32 nesta versão e 33 na de antes.

**Resultado:** 19 de 19 critérios em sim. 13 testes novos na rodada (7 no guarda dela e no de usuários e 6 nas duas telas) e 58
conferências no cenário 172. `npm test` com 696 arquivos e 11317 testes, todos verdes, lint sem erro, build limpo, e
`npm run cenarios-banco` com 2853 conferências e 0 falhas, a `20270331` aplicando duas vezes. Numa cópia com a `main` junta, os
guardas passam inteiros (148 arquivos) e os cenários dão 2881 conferências e 0 falhas. O SQL de voltar atrás foi rodado no banco
descartável: saem as 51 travas, ficam as 9 de `config`, `users` e `role_permissions`, e a migration entra de novo por cima.
Nada foi aplicado nem lido em produção.

## 13. Ajustes da integração (2026-12-24)
Três pontos menores da revisão e da revisão de segurança, fechados na própria migration, que ainda não foi aplicada, e o número
do cenário.

1. **Desligado enquanto espera a vez.** O critério 8 valia para a gravação direta, e não para as três funções que conferem por
   dentro: a caixa desligada enquanto o `UPDATE` dela esperava outra gravação ainda ligava a contingência, gastava um número de
   nota, e a exclusão de unidade deixava a unidade solta num produto. A conferência agora se repete depois da espera, e a recusa
   desfaz tudo.
2. **A ordem das tabelas.** A migration pedia `products` antes de `combos`, e o pedido do site e o salvar combo pegam as duas ao
   contrário. O revisor mediu 36 pedidos de cliente derrubados por impasse em 40 aplicações sem parar, e nenhum com os combos
   primeiro. Agora os combos vêm primeiro.
3. **A espera soma.** Ela é por tabela: com três consultas escalonadas em tabelas diferentes, o cliente ainda caía nos 5
   segundos. O limite baixou de 2 segundos para meio segundo por tabela, aqui e no SQL de voltar atrás. Onde a seção 12 fala em
   2 segundos, leia meio segundo.
4. **O cenário virou o 172**, porque a `main` já tem um 170, de outra sessão. O sufixo 170 nos nomes de dentro ficou.

### Critérios novos
20. Desligado durante a espera, ninguém liga a contingência, gasta número de nota nem exclui unidade, e nada fica pela metade.
    Sem desligar ninguém, a mesma espera termina bem. Prova: cenário 172, bloco 10, com duas conexões, visto falhando com a
    versão de antes.
21. O guarda de texto cobra a conferência repetida nas três funções e os combos antes de `products`.
