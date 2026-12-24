# Só gerente e administrador ativos no cadastro mudam a configuração do estabelecimento (TD060)

## 1. Escopo
Quem foi rebaixado ou desligado continua com o acesso antigo valendo por até uma hora. Nesse tempo, a regra
`config_write_gerente_admin` deixava a pessoa mudar qualquer ajuste do estabelecimento, porque olha só o cargo que
está no token. O valor gravado ficava. O caso que importa é o limite de retirada sem senha (`limite_sangria`): a
gerente rebaixada para caixa subia o limite com o token antigo e, já como caixa, tirava o dinheiro sem a senha de
ninguém.

Com a migration `20270313_so_gestao_ativa_muda_a_config.sql`, o banco confere o cadastro na hora de cada gravação:

- **Gerente e administrador ativos** continuam mudando tudo.
- **Caixa ativo** continua gravando só o endereço da Ponte (`ponte_endereco`).
- **Quem perdeu o cargo ou foi desligado** não cria, não muda nem apaga ajuste nenhum. Continua lendo, porque o app de
  todos os cargos lê a configuração para abrir.

Nenhuma tela muda. Por que continua intuitivo: quem trabalha não vê diferença nenhuma, e quem perdeu o acesso recebe a
mesma recusa que as telas já mostravam para qualquer falha ao salvar (seção 5).

## 2. Fora de escopo
- As outras tabelas que a gestão grava com o cargo do token (seção 11, com a gravidade de cada uma, para o dono
  decidir).
- O Console da Kora (seção 10: levantado, reproduzido e com a correção proposta).
- As duas telas que dizem que salvou sem ter salvado e a que não diz nada (seção 5): são de outras rodadas em curso.
- Encurtar a validade do token ou derrubar a sessão de quem foi desligado. Muda a abertura do app e a sessão, e foi o
  que deu trabalho na rodada 235.

## 3. Origem e decisões
- Pedido do dono de 2026-12-22 ("Sim, pode começar esses dois consertos também"). Débito TD060, que veio da seção 12
  de `specs/pix-no-valor-certo.md`. O molde é a `20270304` (rodada 230), que fechou `users` e `role_permissions`.
- **Reproduzido antes de consertar**, no banco descartável sem a migration: gerente rebaixada, gerente desligado,
  administrador rebaixado e administrador desligado gravaram `limite_sangria` com o token antigo, os quatro. Com o
  token seguinte, de caixa, a primeira tirou R$ 900,00 sem senha e sem quem autorizou.
- **Por cima, e não no lugar.** Três regras RESTRICTIVE (criar, mudar e excluir). As regras antigas ficam como estão, e
  ninguém passa a poder mais do que podia.
- **Duas funções, e não uma.** `gestao_ativa_no_cadastro()` responde sobre gerente e administrador, e
  `caixa_ativo_no_cadastro()` sobre o caixa. A primeira é a que as próximas tabelas da seção 11 vão usar, e por isso
  não leva o nome da `config` nem a exceção da Ponte.
- **VOLATILE, e não STABLE.** Com STABLE, quem salva ao mesmo tempo que outra pessoa espera a vez e grava por cima mesmo
  tendo sido rebaixado nesse meio tempo. Provado: trocando as duas para STABLE, o bloco 9 do cenário falha.
- **O nome da chave é conferido na linha de antes e na de depois.** Sem isso, a gerente que virou caixa trocava o nome
  da linha da Ponte para o do limite, ou sumia com o limite dando a ele o nome da Ponte.
- **`is_super_admin() IS TRUE` na exceção**, como nas travas da `20270304`. Hoje nenhuma regra deixa o super-admin
  gravar em `config`, e a trava não muda isso.

## 4. Quem grava em `config`, e o que acontece depois da migration
Levantado no código (`src`, `supabase/functions`, `bot`, `ponte`, `executavel`, `android-garcom`, `printer`, `tools`) e
no catálogo do banco montado com todas as migrations (toda função que cita a tabela, toda função com SQL montado na
hora e todo gatilho). A tabela não tem gatilho.

| Caminho | Arquivo | Com que acesso grava | Depois da migration |
|---|---|---|---|
| Atendimento, taxa de serviço, percentual, validade, limite de retirada | `src/context/ConfigProvider.jsx`, pela `gravarConfig.js` e `configuracoes/dados/config.js` (telas `GeralTab.jsx`, `SecaoGeral.jsx`) | da pessoa | só gestão ativa |
| Formas de pagamento, personalizadas e maquininha | o mesmo caminho (`MeiosPagamentoTab.jsx`, `SecaoPagamentos.jsx`) | da pessoa | só gestão ativa |
| Ligar a Ponte | o mesmo caminho (`PonteLocalConfig.jsx`) | da pessoa | só gestão ativa |
| Endereço da Ponte (`ponte_endereco`) | o mesmo caminho, sozinho, por `src/hooks/usePonteLocal.js` no computador | da pessoa | gestão ativa e caixa ativo |
| Primeiros passos (atendimento e pular a equipe) | o mesmo caminho (`usePrimeirosPassos.js`) | da pessoa | só gestão ativa |
| Fundo, sessão e caixa aberto, gravados direto | `src/context/CaixaProvider.jsx`, o caminho de antes da 20270215, usado só se o banco não tiver as funções | da pessoa | só gestão ativa (a caixa já não gravava) |
| Impressão (pontos, roteamento, layout, impressora) | `src/features/impressao/dados/impressao.js` | da pessoa | só gestão ativa |
| Categorias do cardápio | `src/features/cardapio/dados/categorias.js` | da pessoa | só gestão ativa |
| Fichas técnicas, fornecedores, compras e impostos, e o custo dos pratos pela nota | `src/features/admin/dados/administrativo.js` | da pessoa | só gestão ativa |
| Meta do mês e limite de CMV | `src/features/dashboard/dados/dashboard.js` | da pessoa | só gestão ativa |
| Abrir e fechar o caixa | funções `abrir_caixa` e `fechar_caixa` (20270215) | do dono do banco, que não passa pela RLS; as duas já conferem o cadastro ativo | igual |
| Apagar os dados de um estabelecimento | função `apagar_dados_estabelecimento` (20270111), pelo Console | do dono do banco | igual |
| Aplicar migration ou corrigir no SQL Editor | (dono) | do dono do banco | igual |

**Não gravam em `config`, conferido uma a uma:**
- `salvar_chave_pix` e `remover_chave_pix` (a chave mora em `chave_pix`).
- `provisionar_tenant` e `criar_estabelecimento_do_cadastro`: a loja nova nasce sem linha nenhuma em `config`, e a
  dona grava as primeiras com o próprio acesso, que já é de administradora ativa.
- As 13 funções de borda. `importar-dados` lê quem chama com o token da pessoa e grava com a `service_role`, em
  `products`, `clientes` e `estoque`. `manage-user`, `provisionar-estabelecimento`, `cadastro-self-service` e
  `assinatura-recarga` gravam com a `service_role`, em outras tabelas. As de nota fiscal usam o token da pessoa ou a
  `service_role` e gravam nas tabelas fiscais. As três do Jarvas e do cardápio só leem ou contam uso.
- `bot/importador-cardapio` grava só em `products`. A Ponte, o executável, o app Android e a impressora não falam com o
  banco.

**Quem não perde nada.** O gancho do token (`custom_access_token_hook`, 20270118) copia para o token o cargo do
cadastro com `active = true` e o mesmo `auth_id`. Então quem grava com um token em dia é exatamente quem a trava deixa.
O cenário prova com e sem as travas (bloco 5):
- **Cadastro sem `auth_id`:** não tem conta, não entra no sistema, e já não gravava.
- **Cargo escrito de outro jeito** ("Gerente" com maiúscula, por exemplo): vai igual para o token, e a regra antiga já
  o recusava. Continua recusado.
- **Mensalidade bloqueada:** as regras `config_assinatura_*` continuam valendo sozinhas.

## 5. O que lê quem perdeu o acesso e tenta salvar
Conferido no código, tela por tela. Nas três primeiras linhas, também rodando a tela com o banco recusando (42501).

| Tela | O que aparece | O valor volta? |
|---|---|---|
| **Meios de Pagamento, computador** (`MeiosPagamentoTab.jsx`) | **"✓ Configurações salvas", sem ter salvado** | as marcas ficam como a pessoa deixou, até recarregar |
| **Alerta de validade, celular** (`SecaoGeral.jsx`) | **"Alerta de validade salvo.", sem ter salvado** | sim, o número volta |
| Geral, computador: limite de retirada, taxa, percentual e validade (`GeralTab.jsx`) | nada: o botão termina de salvar e o número volta sem explicação | sim |
| Geral, computador: como é o atendimento, e os Primeiros passos | "Não deu para salvar agora. Confira a internet e toque de novo." | sim |
| Taxa de serviço, celular (`SecaoGeral.jsx`) | nada: a chave volta | sim |
| Pagamentos, celular (`SecaoPagamentos.jsx`) | "Não deu para salvar os meios de pagamento. Nada foi alterado, tente de novo." e as parecidas | sim |
| Ligar a Ponte (`PonteLocalConfig.jsx`) | "Não deu para salvar. Confira a internet e tente de novo." | sim |
| Impressão, cinco telas | "Falha ao salvar" ou "Falha ao salvar, nada mudou" | não se perde o que foi digitado |
| Categorias do cardápio | "Não deu para criar a categoria ...", "Não deu para renomear ...", "Não deu para excluir ..." | sim |
| Fichas técnicas, fornecedores, compras, impostos | "Não deu para salvar. A alteração não foi gravada, tente de novo." | sim, dentro da janela |
| Custo dos pratos pela nota | "Não deu para atualizar o custo dos pratos. Confira a conexão e tente de novo." | sim |
| Meta do mês e limite de CMV (`useDashboard.js`) | "Não deu para salvar a meta. Tente de novo.", "Não deu para salvar o limite. Tente de novo." | sim |
| Endereço da Ponte, que o computador grava sozinho | nada, e não é uma ação da pessoa | sim |

As duas primeiras são defeito de antes desta rodada: mentem em qualquer recusa ou falta de internet, e não só nesta.
Estão nos arquivos da rodada 250. O Dashboard, que era o único do território, já avisa e desfaz: não foi mexido.

## 6. Arquivos afetados
- `supabase/migrations/20270313_so_gestao_ativa_muda_a_config.sql` (nova)
- `supabase/schema.sql` (duas linhas: as funções e as regras de `config`)
- `scripts/cenarios-banco/143-so-gestao-ativa-muda-a-config.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
- `src/lib/configSoGestaoAtivaSqlGuard.test.js` (novo)
- `docs/03_REGRAS_DE_NEGOCIO/CAIXA.md` (um parágrafo em Permissões)
- `specs/so-gestao-ativa-muda-a-config.md` (este)

## 7. Critérios de aceite
1. Gerente rebaixada, gerente desligado, administrador rebaixado e administrador desligado, com o token antigo, não
   mudam `limite_sangria`. Prova: cenário 143, bloco 2, as quatro conferências "(o defeito)". Sem a migration, o
   cenário para na primeira delas, e as quatro gravações passaram na reprodução da seção 3.
2. Os quatro também não criam, não mudam nem apagam outra chave, nem pelo upsert que o app usa, e continuam lendo.
   Prova: bloco 2.
3. O caso inteiro fecha: a gerente salva, é rebaixada pela administradora, tenta subir o limite, e com o token de caixa
   a retirada de R$ 500,00 pede a senha. Sem as três travas, o mesmo caminho tira o dinheiro sem senha. Prova: bloco 3.
4. Administrador e gerente ativos gravam as 22 chaves que o app grava hoje, mudam e apagam. Prova: bloco 1.
5. A caixa ativa grava o endereço da Ponte e só ele; a desligada e a que virou garçom, nem ele. Prova: bloco 4.
6. Garçom, visitante, login sem cadastro, administrador de outra loja (também com um token que diz a loja errada) não
   gravam. Prova: bloco 4.
7. Com o token em dia, as mesmas pessoas gravam as mesmas chaves com e sem as travas, inclusive o cargo escrito de outro
   jeito e o cadastro sem conta. Prova: bloco 5.
8. Abrir e fechar o caixa, cadastrar a chave Pix, provisionar, configurar a loja nova no primeiro acesso, apagar um
   estabelecimento e a `service_role` continuam funcionando. Prova: bloco 6.
9. Com a mensalidade bloqueada nada muda, e a trava não recusa o super-admin. Prova: blocos 7 e 8.
10. Quem é rebaixado enquanto espera a vez de salvar não grava. Prova: bloco 9, com duas conexões; com STABLE no lugar
    de VOLATILE ele falha.
11. A migration aplica duas vezes e nenhuma outra tira as travas sem aviso. Prova: o fim do `rodar.sh` e o guarda
    `configSoGestaoAtivaSqlGuard.test.js`, com 14 mutações.
12. Cada parte da trava é necessária. Prova: doze versões estragadas da migration no banco descartável (sem conferir
    ativo, sem conferir o estabelecimento, chave livre para o caixa em cada comando, cada regra permissiva, sem o caixa,
    sem o super-admin), e o cenário 143 reprovou as doze.

## 8. Casos-limite
- **Promovido com o token antigo:** a caixa que virou gerente só ganha a configuração quando o token renova (até uma
  hora, ou saindo e entrando). Já era assim, porque a regra antiga olha o token.
- **Gerente que virou caixa:** grava o endereço da Ponte já com o token antigo, porque a caixa pode.
- **Computador do caixa aberto no login de quem foi rebaixado a garçom ou desligado, com a Ponte ligada:** se o endereço
  da Ponte mudar nessa hora, ele não é gravado, e o app tenta de novo a cada ciclo, com um registro de falha por
  tentativa, até alguém com acesso entrar. É o que já acontecia com um garçom logado no computador.
- **Conta excluída:** o cadastro fica sem `auth_id`, e o token que sobrou não grava mais.
- **Aplicar no meio do serviço:** criar as regras segura a tabela `config` por um instante. Não há tela para recarregar.

## 9. Ordem segura de publicação
A migration não depende do app, e nenhuma tela depende dela. A `20270304`, já aplicada, vem antes.

1. Mesclar. O app não muda.
2. **Antes de aplicar, só leitura.** As duas consultas abaixo rodam no SQL Editor e não mudam nada.

   **Consulta 1, pessoas.** Quem é da gestão, ou parece ser, e ficaria sem salvar a configuração:

   ```sql
   WITH pessoas AS (
     SELECT t.nome AS restaurante, u.name AS pessoa, u.username AS usuario,
            u.role AS cargo_no_cadastro, u.active IS TRUE AS ativo, a.id IS NOT NULL AS tem_conta,
            a.raw_app_meta_data ->> 'gastro_role' AS cargo_na_conta, a.last_sign_in_at AS ultima_entrada,
            u.role IN ('gerente', 'admin') AS eh_gestao,
            lower(btrim(u.role)) IN ('gerente', 'admin', 'administrador', 'administradora') AS parece_gestao
       FROM public.users u
       JOIN public.tenants t ON t.id = u.tenant_id
       LEFT JOIN auth.users a ON a.id = u.auth_id
   ), situacoes AS (
     SELECT p.*, CASE
              WHEN tem_conta AND ativo AND parece_gestao AND NOT eh_gestao THEN '1. cargo escrito de outro jeito no cadastro'
              WHEN tem_conta AND NOT eh_gestao AND cargo_na_conta IN ('gerente', 'admin') THEN '2. a conta diz gestão e o cadastro não'
              WHEN tem_conta AND NOT ativo AND eh_gestao THEN '3. gestão desligada, com conta de acesso'
              WHEN NOT tem_conta AND ativo AND eh_gestao THEN '4. gestão ativa sem conta de acesso'
            END AS situacao
       FROM pessoas p
   )
   SELECT situacao, restaurante, pessoa, usuario, cargo_no_cadastro, cargo_na_conta, ultima_entrada
     FROM situacoes
    WHERE situacao IS NOT NULL
    ORDER BY situacao, restaurante, pessoa;
   ```

   Como ler:
   - **1. cargo escrito de outro jeito:** esta pessoa já não consegue salvar hoje. Corrigir o cargo em Configurações,
     Usuários.
   - **2. a conta diz gestão e o cadastro não:** `cargo_na_conta` é o que está em `auth.users`. O gancho do token usa o
     cadastro e ignora esse campo, então a pessoa já não salva com um token novo. Se ela devia ser gerente, corrigir o
     cadastro. Nada no sistema grava esse campo, então ele vem vazio nas contas criadas pelo sistema, e só aparece
     aqui conta mexida à mão. A ausência de gente nesta situação não prova que o gancho está ligado: quem prova é a
     gestão estar salvando a configuração hoje, ou o painel do Supabase (Authentication, Hooks).
   - **3. gestão desligada, com conta de acesso:** é quem a migration quer barrar. Conferir só se alguém aqui ainda
     trabalha e foi desligado por engano.
   - **4. gestão ativa sem conta de acesso:** não entra no sistema, então não é afetada.

   O esperado é vir só gente das situações 3 e 4.

   **Consulta 2, restaurantes.** Onde ninguém salvaria a configuração. O esperado é vir vazia, ou só com
   estabelecimento de teste ou parado:

   ```sql
   SELECT t.id, t.nome, t.slug, max(a.last_sign_in_at) AS ultima_entrada_de_alguem
     FROM public.tenants t
     LEFT JOIN public.users u ON u.tenant_id = t.id
     LEFT JOIN auth.users a ON a.id = u.auth_id
    GROUP BY t.id, t.nome, t.slug
   HAVING count(*) FILTER (WHERE u.role IN ('gerente', 'admin') AND u.active IS TRUE AND a.id IS NOT NULL) = 0
    ORDER BY t.nome;
   ```

   Quem aparecer aqui já não consegue salvar com um token novo. Se for um restaurante de verdade, dar o cargo a uma
   pessoa com conta antes de seguir (o SQL está em `specs/pix-no-valor-certo.md`, resíduos da seção 12).
3. Rodar a `20270313_so_gestao_ativa_muda_a_config.sql` no SQL Editor.
4. **Depois, só leitura:** têm de vir as três regras RESTRICTIVE, e as duas funções com `prosecdef` verdadeiro,
   `provolatile` igual a `v` e o mesmo dono da tabela `users`.

   ```sql
   SELECT policyname, permissive, cmd
     FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'config' AND policyname LIKE '%so_gestao_ativa'
    ORDER BY 1;

   SELECT p.proname, p.prosecdef, p.provolatile, p.proowner::regrole AS dono, c.relowner::regrole AS dono_de_users
     FROM pg_proc p, pg_class c
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('gestao_ativa_no_cadastro', 'caixa_ativo_no_cadastro')
      AND c.oid = 'public.users'::regclass;
   ```
5. Na loja, o administrador e um gerente mudam um ajuste em Configurações, Geral, e voltam ao valor de antes. Com a
   Ponte em uso, conferir que o celular continua achando o computador do caixa.

**Para voltar atrás**, na hora e sem perder dado:

```sql
DROP POLICY IF EXISTS config_insert_so_gestao_ativa ON public.config;
DROP POLICY IF EXISTS config_update_so_gestao_ativa ON public.config;
DROP POLICY IF EXISTS config_delete_so_gestao_ativa ON public.config;
SELECT public.vigia_aceitar('volta_20270313');  -- senão o vigia avisa como mudança feita por fora
```

As duas consultas de antes e as duas de depois rodaram no Postgres descartável, com uma loja de cada situação.

## 10. O Console da Kora: um super-admin desligado ainda age? Sim
**Resolvido na rodada 260** (`20270314_super_admin_ativo_no_cadastro.sql`, `specs/super-admin-ativo-no-cadastro.md`), com
um desenho mais leve que o proposto no fim desta seção. O texto abaixo é o levantamento de antes.

**O que foi conferido.** `tenants`, `tenant_addons`, `assinaturas` e `assinaturas_pagamentos` não têm regra que deixe
alguém gravar direto. Quem grava são as funções do Console, e a guarda delas é `is_super_admin()`, que olha só o cargo
`plataforma` do token.

**Reproduzido** no banco descartável, com o cadastro da pessoa já em `active = false` e o token antigo: ela mudou o
plano, ligou um add-on, mudou a mensalidade, deu isenção, confirmou renovação, criou estabelecimento, trocou o nome e o
layout, **exportou todos os dados de um restaurante e apagou um estabelecimento inteiro**. Leu todos os
estabelecimentos. São 21 funções com essa guarda, 17 delas gravam, exportam ou apagam. As duas funções de borda do
Console (`provisionar-estabelecimento` e `importar-dados`) já conferem o cadastro ativo.

**Gravidade:** o estrago possível é o maior do sistema, e a chance é pequena, porque só alcança quem já foi da equipe
da Kora, por até uma hora depois do desligamento. Sugestão: Alta, na próxima rodada de segurança, e com certeza antes
de dar acesso de Console a uma segunda pessoa.

**Por que não foi corrigido aqui.** Não é a mesma trava. Não há gravação direta para uma regra RESTRICTIVE barrar, e o
lugar certo é a própria `is_super_admin()`, usada também em 27 regras de acesso de 14 tabelas, sem contar as desta
rodada. Além disso, o
cadastro pago pelo site (`criar_estabelecimento_do_cadastro`) se passa por `plataforma` sem ter cadastro: a troca feita
sem cuidado quebraria a venda de assinatura pelo site.

**Correção proposta, já experimentada** no banco descartável:

```sql
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth, extensions AS $$
  SELECT CASE
    WHEN COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') <> 'plataforma' THEN false
    WHEN auth.role() = 'service_role' THEN true   -- o cadastro pago pelo site
    ELSE EXISTS (SELECT 1 FROM public.users u
                  WHERE u.auth_id = auth.uid() AND u.active IS TRUE AND u.role = 'plataforma')
  END;
$$;
```

Com ela, as dez ações acima são recusadas e a pessoa não lê mais estabelecimento nenhum. O resto dos cenários de banco
passou, menos três que simulam a plataforma com um login inventado (60, 91 e 134) e teriam de ganhar um cadastro de
super-admin, e o 111, que não rodou na cópia usada para o teste por permissão de arquivo. O 143 já nasce com ele. Falta, na rodada própria: um cenário que rode o cadastro pago pelo site de ponta a
ponta, medir a leitura do Console com a função nova, e a consulta que confirma, antes de aplicar, que o super-admin de
produção tem cadastro ativo com `auth_id`, senão ele se tranca para fora.

## 11. As outras tabelas que aceitam o cargo do token, para o dono decidir
Conferido em todas as regras de escrita do banco montado, e reproduzido com o administrador desligado e o token antigo.
A trava é a mesma desta rodada: três regras com `gestao_ativa_no_cadastro()`, e para as que o caixa também grava, a
conta tem de incluir o caixa ativo.

**As duas primeiras linhas foram resolvidas na rodada 290** (`20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql`,
`specs/so-gestao-ativa-muda-cardapio-e-fiscal.md`). As outras continuam abertas.

| Gravidade | O que é | Tabelas e funções | O que a pessoa consegue por até uma hora |
|---|---|---|---|
| **Resolvida** (era Alta), rodada 290 | Preço e cardápio | `products`, `combos`, `combo_produtos`, `combo_subprodutos`, `subprodutos`, `complementos`, `grupos_complemento`, `produto_grupos`, `grupo_subgrupos`, `grupos_escolha`, `grupo_escolha_itens`, `produto_delivery` | pôr produto a R$ 0,01 e vender por esse preço, no caixa e no cardápio do delivery |
| **Resolvida** (era Alta), rodada 290 | Fiscal | `tenant_fiscal_config` e `nfce_inutilizacoes` (administrador), `itens_fiscal` (gestão), `nfce_emitidas` e as funções `set_contingencia_fiscal` e `proximo_numero_nfce` (caixa também), `nfce_emissao_trava` | trocar o ambiente e os dados fiscais da nota, ligar a contingência |
| **Média** | Comandas abertas | `pending` (a regra `pending_all_auth` não olha nem o cargo; ligado ao TD040) | qualquer desligado, até o garçom, lança, muda e apaga comanda aberta |
| **Média** | Financeiro | `lancamentos` e a função `cancelar_lancamentos_da_venda` | criar e mudar lançamento (apagar o banco já não deixa) |
| **Média** | Delivery | `config_delivery`, `delivery_entregadores`, `delivery_pedidos` | fechar a loja, mudar taxa e situação de pedido |
| **Média** | Clientes | `clientes` | ler e apagar cliente, que é dado pessoal |
| **Média** | Identidade | função `atualizar_identidade_tenant`, fotos em `delivery-fotos` | trocar o nome e as fotos que o cliente vê |
| **Baixa** | Estoque e compras | `estoque_entradas`, `notas_fiscais`, `notas_fiscais_itens`, funções `baixar_estoque`, `baixar_estoque_subproduto` e `entrada_estoque` | bagunçar a contagem (o ajuste direto do saldo e a planilha já conferem o cadastro) |
| **Baixa** | Organização da casa | `mesas` e a função `limpar_reserva_mesa`, `estacoes`, `locais_impressao`, `categorias_roteamento`, `unidades_medida`, `grupos_categoria`, `categoria_grupo`, `feedbacks`, `jarvas_insights`, `trabalhos_impressao` | incômodo, visível e fácil de desfazer |
| **Baixa** | Venda e caixa | `vendas`, `sales` (só a versão antiga gravava), a função `registrar_venda_delivery`, `venda_itens`, `venda_pagamentos`, `fechamentos`, `caixa_movimentos` | registrar venda. Mudar, apagar ou cancelar venda sem senha, mexer em fechamento e em dinheiro do caixa já é recusado |

Já fechados, conferidos na mesma prova: `users`, `role_permissions`, a chave Pix, abrir e fechar o caixa, a retirada, o
cancelamento de venda sem senha, o saldo do estoque e a importação de planilha.

**Recomendação:** uma rodada para preço e cardápio com o fiscal, que são os que viram dinheiro (feita, a 290), e outra para o
resto. Nela, incluir `unidades_medida` e `config_delivery`, que as telas do cardápio também gravam.

## 12. Resíduos
- **Duas telas dizem que salvou sem ter salvado** (seção 5). Correção, na rodada 250, que é dona dos arquivos: em
  `MeiosPagamentoTab.jsx`, `salvar`, `adicionarCustom`, `renomearCustom`, `removerCustom` e a maquininha leem o
  `{ error }` que já vem de volta, como a `SecaoPagamentos.jsx` do celular faz; em `SecaoGeral.jsx`, `salvarDias` só
  marca salvo sem erro, e `alternarTaxa` avisa quando falha.
- **A aba Geral do computador não diz nada quando o limite de retirada, a taxa ou a validade não salvam.** O valor
  volta calado. O arquivo é do PR 324. Correção: a mesma frase que o "Como é o atendimento", na mesma tela, já usa.
- **As frases mandam conferir a internet, e o problema é o acesso.** Tentar de novo nunca resolve para quem perdeu o
  cargo. Quando o erro for 42501, a frase certa é a da chave Pix: "Seu acesso mudou. Saia e entre de novo.". O lugar é
  `src/context/gravarConfig.js`, que é da rodada 252.
- **Quem foi desligado continua lendo** a configuração, os clientes e as vendas até o token vencer. É de antes, e a
  leitura não podia mudar aqui sem mexer na abertura do app.
- **O Console** (seção 10) e **as outras tabelas** (seção 11): próximos débitos, com a correção descrita.

**Resultado:** 12 de 12 critérios em sim. 5 testes novos no guarda e 62 conferências no cenário 143. `npm test` 631
arquivos e 9946 testes, lint sem erro, build limpo, e `npm run cenarios-banco` com 2209 conferências e 0 falhas, a
`20270313` aplicando duas vezes. Nada foi aplicado nem lido em produção.
