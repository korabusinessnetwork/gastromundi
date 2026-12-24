# Quem foi desligado ou rebaixado perde na hora o poder de mudar preço, cardápio e dados fiscais (TD072, primeira parte)

## 1. Escopo
Quem é desligado ou rebaixado continua com o acesso antigo valendo por até uma hora. Nesse tempo, as regras de escrita do
cardápio e do fiscal deixavam a pessoa gravar, porque olham só o cargo que está no token. Ela punha a pizza a R$ 0,01, e o
caixa e o cardápio online vendiam por esse preço; ou trocava o ambiente e o CNPJ da nota. O valor gravado ficava.

Com a migration `20270340_so_gestao_ativa_muda_cardapio_e_fiscal.sql`, o banco confere o cadastro na hora de cada gravação:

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
- **Reproduzido antes de consertar.** Sem a migration, o cenário 170 para na primeira conferência: o gerente desligado muda o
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
`supabase/functions`, `bot`). O cenário 170, bloco 3, refaz a busca no catálogo: função nova que grave aqui e não tenha prova
reprova o cenário.

| Caminho | Com que acesso | Depois da migration |
|---|---|---|
| Cadastro de Produtos, combos, subprodutos e opções (`src/features/cardapio`) | da pessoa | só gestão ativa |
| Delivery: publicar, foto, grupos, complementos, combo no site (`src/features/delivery`) | da pessoa | só gestão ativa |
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
passando no banco. Nada muda nos dois casos (cenário 170, bloco 2).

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
- `supabase/migrations/20270340_so_gestao_ativa_muda_cardapio_e_fiscal.sql` (nova) e as linhas dela em `supabase/schema.sql`
- `scripts/cenarios-banco/170-gestao-ativa-cardapio-e-fiscal.sql` (novo) e a linha dela em `rodar.sh`
- `scripts/cenarios-banco/00-base.sql`: a ajuda nova `teste.como_em_dia`, que é a `teste.como` com o funcionário ativo no
  cadastro. Os cenários 10, 30, 40, 99 e 137 simulavam a gestão com um login sem cadastro e passaram a usá-la. Nenhuma
  conferência deles mudou
- `src/lib/cardapioEFiscalSoGestaoAtivaSqlGuard.test.js` (novo)
- `src/lib/usuariosSoAdminAtivoSqlGuard.test.js`: uma linha. Ele reprovava qualquer migration seguinte que citasse
  `admin_ativo_no_cadastro`. Agora reprova quem recria a função ou tira as travas de `users` e `role_permissions`, conferido
  com quatro migrations de mentira
- `src/features/cardapio/dados/gravacaoConferida.js` (novo), `dados/combos.js`, `dados/subprodutos.js`,
  `desktop/CombosView.jsx`, `desktop/SubprodutosView.jsx` e os testes das duas telas
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (Permissões) e `CAIXA.md` (uma frase)
- a seção 11 de `specs/so-gestao-ativa-muda-a-config.md`

## 8. Critérios de aceite
1. O gerente desligado não muda o preço, e o cliente continua comprando pelo preço certo no cardápio online. Sem as travas,
   comprava por R$ 0,01. Prova: cenário 170, bloco 1.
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
    ordens, o banco fica igual (regras, funções e permissões), e o cenário 170 passa nas duas. Ver a seção 10.
11. A consulta de antes lista quem ficaria sem gravar. Prova: bloco 8, que roda o texto da seção 9.
12. Cada parte da trava é necessária. Prova: 34 versões estragadas da migration no banco descartável, e o cenário 170 reprovou
    as 34. E o guarda de texto, com 19 mutações.
13. A migration aplica duas vezes. Prova: o fim do `rodar.sh`.
14. Nas telas de combos e de subprodutos, a gravação que não pegou linha nenhuma desfaz e diz o que fazer. Prova: quatro testes
    vistos falhando antes, em `CombosView.test.jsx` e `SubprodutosView.test.jsx`.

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

3. Fora do horário de pico, rodar a `20270340_so_gestao_ativa_muda_cardapio_e_fiscal.sql` inteira, de uma vez, no SQL Editor.
   Criar as regras segura as 17 tabelas por um instante, e o cardápio online espera junto. Se vier "deadlock detected", nada
   foi mudado: rodar de novo.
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
  FOR v IN SELECT policyname, tablename FROM pg_policies
            WHERE schemaname = 'public' AND permissive = 'RESTRICTIVE' AND tablename NOT IN ('config', 'users', 'role_permissions')
              AND policyname ~ '_(insert|update|delete)_so_(gestao_ativa|admin_ativo|quem_emite_ativo)$' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', v.policyname, v.tablename);
  END LOOP;
END $volta$;
SELECT public.vigia_aceitar('volta_20270340');  -- senão o vigia avisa como mudança feita por fora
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
- **O número da migration não é uma data, e por isso um teste da suíte está vermelho.** O número 20270340 foi reservado para
  a rodada, mas `src/lib/migrationsNomeGuard.test.js` exige prefixo de calendário, e 40 de março não existe. Quem integra
  escolhe um livre depois de 20270330 (por exemplo 20270331) e troca nos arquivos da rodada, com a árvore limpa:

  ```sh
  git mv supabase/migrations/20270340_so_gestao_ativa_muda_cardapio_e_fiscal.sql supabase/migrations/20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql
  git grep -l 20270340 | xargs sed -i 's/20270340/20270331/g'
  ```

  Conferido numa cópia: com a troca, a suíte de guardas passa inteira. Este item sai junto.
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

**Resultado:** 14 de 14 critérios em sim. 11 testes novos (5 no guarda e 6 nas duas telas) e 52 conferências no cenário 170.
`npm test` com 696 arquivos e 11315 testes, 11314 verdes e um vermelho, o do número da migration (primeiro resíduo). Lint sem
erro, build limpo, e `npm run cenarios-banco` com 2847 conferências e 0 falhas, a `20270340` aplicando duas vezes. Nada foi
aplicado nem lido em produção.
