# Quem cozinha lê a Ficha Técnica, só para ler e sem os custos (rodada 346, TD116)

## 1. O pedido
Decisão do dono de 2026-12-30. Pergunta: "A Ficha Técnica (os ingredientes e as quantidades de cada prato) hoje só abre para a gerência. Quem
cozinha pode ver, só para ler, sem mudar nada?" Resposta: **"Sim, sem os custos. A cozinha vê ingredientes e quantidades. O custo do prato
continua só com a gerência."** Fecha a parte da Ficha Técnica da TD116 e a pergunta C de `specs/permissoes-que-o-cargo-usa.md`.

Os oito pontos do pedido, para esta rodada não depender de outro arquivo:

1. **Banco, a leitura da cozinha.** Uma função SECURITY DEFINER, com `search_path` fixo, que devolve as fichas do estabelecimento de quem pediu,
   montadas campo a campo por lista do que PODE sair (produto, nome, categoria, rendimento, preparo e, de cada ingrediente, nome, quantidade e
   unidade), nunca por "tirar o custo". Só para pessoa ativa no cadastro, com a permissão Cozinha valendo (exceção por pessoa, matriz do cargo,
   padrão do cargo) e com o módulo no plano, se as outras funções da cozinha cobram. Estabelecimento sempre de `tenant_atual_id()`. Assinatura
   vencida segue a regra das outras leituras. `anon` e `PUBLIC` sem EXECUTE. Ficha fora do formato não quebra as outras.
2. **Banco, o custo só da gerência.** Política RESTRICTIVE de SELECT em `public.config` que deixa `fichas_tecnicas` só para a gerência ativa (e o
   super-admin no caminho que já existe). Decidir, com prova, o que fazer com `compras`, `fornecedores`, `impostos` e `cmv_maximo`. Todas as outras
   chaves continuam legíveis, com a prova de cada uma, por cargo. A função de cargo em `(SELECT ...)`. Quem não lê também não lê pelo retorno de
   uma escrita. Conferir o tempo real.
3. **App, quem lia a chave e deixa de ler.** A tela não mente "nenhuma ficha cadastrada", não mostra lucro ou margem com custo zero, e quem não lê
   nunca grava uma lista vazia por cima (rodada 236).
4. **Tela, a receita na Cozinha,** no computador e no celular, a partir do item do pedido, sem afastar o Acabou nem deixá-lo mais fácil de tocar sem
   querer. Nome, rendimento, ingredientes com quantidade e unidade, e o preparo, em letra legível a distância. Sem multiplicar sozinha pelo pedido.
   Combo com a receita de cada produto. Carregando, erro com "Tentar de novo", sem internet e vazio visíveis. Uma leitura por abertura, sem atrasar
   a fila, e que não passa de um login para outro. Antes da migration, nada muda e nada quebra.
5. **A gerência continua igual,** com teste.
6. **Manuais:** uma seção nova no artigo `cozinha-painel-de-producao`, sem artigo novo, e uma frase no da Ficha Técnica.
7. **A prova no banco:** cenário 211 e um guarda SQL que reprove a volta da leitura aberta e exija a lista de campos.
8. **Este spec.**

## 2. O defeito que a decisão mostrou
As fichas moram em `public.config`, chave `fichas_tecnicas`, com o custo de cada ingrediente (`custoUnit`). A tela é da gerência, mas o banco não
era: a regra `config_select_auth` entregava a chave inteira a qualquer login da loja que pedisse pela API. O mesmo valia para as compras (com o
preço pago), os fornecedores, os impostos e o custo máximo. "O custo continua só com a gerência" não era verdade.

## 3. O que mudou

### Banco (`20270522_ficha_tecnica_na_cozinha_sem_custo.sql`)
- **`fichas_da_cozinha()`**, sem parâmetro. Usa a `cozinha_quem_avisa` (20270302), que já confere cadastro ativo, cargo do estabelecimento, a
  permissão Cozinha como o app calcula e a mensalidade em dia. Devolve a lista pronta, só com os campos permitidos, e só texto ou número: um objeto
  no lugar do nome, que poderia trazer o custo dentro, vira nulo. Quando a ficha não diz a unidade do ingrediente, vem a do produto ligado a ele.
- **`config_select_custo_so_gerencia`**, RESTRICTIVE, SELECT, para `authenticated`: `fichas_tecnicas`, `compras`, `fornecedores`, `impostos` e
  `cmv_maximo` só aparecem para `gestao_ativa_no_cadastro()` (20270313) ou para o super-admin. Nenhuma outra regra muda.

### App
- **Cozinha:** o botão **Receita** ao lado de cada item que tem ficha técnica, e a janela da receita, com as mesmas peças no computador e no celular.
- **Painel:** o aviso de produtos com custo acima do limite é só da gerência. O Caixa com a permissão Relatórios abre o Painel e via, até aqui, o
  custo e o preço de cada prato. Para ele o aviso não aparece e as fichas nem são pedidas.
- **Gestão:** quem não é da gerência e abre a Gestão (o Caixa com Relatórios, para Notas Emitidas e Manuais) não pede os quatro cadastros nem a contagem
  das notas de entrada, e a tela abre na hora, sem aviso.
- **Ficha Técnica:** o rótulo ao lado do campo Rendimento diz "porções", e não a unidade do produto.
- **Quem lê as fichas** (Gestão, cadastro de produto, Painel, Desempenho, Financeiro e nota de entrada) passa a distinguir "não há ficha" de "o banco
  não mostra a você". Sem nenhuma das chaves fechadas na resposta, o app pergunta `gestao_ativa_no_cadastro()` com o mesmo token. Se não é da
  gerência, é falha, com as frases que cada tela já tinha.

## 4. Decisões
- **As cinco chaves fecham juntas, com esta prova.** Quem lê cada uma hoje no app: `fichas_tecnicas`, a gerência (e o Painel do Caixa, que deixou de
  pedir); `compras`, `fornecedores` e `impostos`, só a Gestão, que os lê junto com as fichas. A Gestão abre para quem tem Configurações, Financeiro ou
  Relatórios, e o Caixa pode ter Relatórios: por isso quem os lê é quem é da gerência, e não quem abre a tela (seção 15, ponto 1). `cmv_maximo`, o
  Painel e o preço sugerido, os dois agora só da gerência. Nenhuma função do banco, função de borda, programa do caixa ou da
  Ponte lê alguma das cinco. Fechar o `cmv_maximo` também serve de prova: o preço sugerido lê as duas chaves juntas, e, se só uma fosse fechada, a
  resposta com a outra pareceria "sem ficha cadastrada".
- **O módulo Cozinha do plano não é cobrado,** porque nenhuma função da cozinha cobra (`cozinha_quem_avisa`, `marcar_produto_acabou`,
  `cozinha_mover_rodada`). Cobrar só aqui daria a mesma tela com regras diferentes. Fica nos resíduos.
- **O nome do ingrediente ligado ao cadastro é o de agora,** como na Ficha Técnica da Gestão. A função troca o nome no banco e não devolve o produto do
  ingrediente. Só vale produto da própria loja.
- **A unidade é a que a ficha diz.** Só quando ela vem vazia (ou só com espaços) vale a do produto ligado: a de consumo, senão a de estoque, a ordem de
  `labelConsumo`. Do produto não sai mais nada. Sem produto e sem unidade, a janela escreve "200, sem unidade na ficha", porque "200" sozinho não diz do
  quê.
- **A política vale para `authenticated`, e não para todos.** O banco confere a permissão das funções no começo da consulta, e o visitante não executa
  a `gestao_ativa_no_cadastro`: com a regra valendo para ele, a leitura que hoje volta vazia viraria erro. Ele continua fora pela `config_select_auth`.
- **O botão Receita fica fora do botão do item, e a receita numa janela própria.** A outra opção era a janela do Acabou ganhar a receita. Quem cozinha
  consulta a receita muitas vezes por dia, e cada consulta passaria ao lado de "Acabou, só hoje", que tira o prato do caixa, do celular e do cardápio
  online. Separado, o Acabou continua no mesmo toque, no mesmo lugar e com a mesma janela, e tocar em Receita por engano só abre uma leitura.
- **O botão só aparece no item que tem ficha.** Loja sem ficha nenhuma não vê diferença. Quando a leitura falha, não se sabe quais têm: o botão
  aparece em todos, e a janela diz o que houve e oferece Tentar de novo. Assim a falha aparece para quem quis a receita, sem uma faixa ocupando a tela
  de quem está com a fila cheia. A leitura que falhou se refaz sozinha ao tocar em Receita e quando a internet volta, como a fila.
- **Na abertura, Carregando só aparece depois de 3 segundos.** Antes disso a tela é a de sempre, como já é com o Acabou (`useAvisosDaCozinha`): um botão que
  piscasse em todos os itens empurraria o Acabou na hora do toque. A resposta que não chega em 15 segundos vira falha.
- **A quantidade é a da ficha.** "Rende 4 porções" vem antes da lista, com a frase "As quantidades são da receita inteira.". A tela não multiplica pelo
  pedido. O número aparece sem o ponto do milhar ("1500 g"), que numa receita se confunde com a vírgula. Ingrediente sem quantidade diz "sem
  quantidade na ficha", e ficha sem rendimento diz "A ficha não diz quantas porções rende".
- **Item com mais de um prato mostra as receitas uma embaixo da outra,** sem perguntar qual. Os que não têm ficha são ditos no fim.
- **Duas fichas do mesmo produto:** vale a última, como na conta do custo.
- **Nada gravado no aparelho.** As receitas ficam na memória da tela, presas à pessoa e ao estabelecimento.
- **Quem não lê não grava por cima.** O banco já recusa a escrita de quem não é da gerência ativa, com a mesma função da leitura. No app, o primeiro
  cadastro de uma lista que a tela mostrava vazia pergunta antes se a pessoa é da gerência ativa.

## 5. Fora de escopo
- Mudar a ficha pela Cozinha, multiplicar pelo pedido, imprimir a receita, receita dentro de receita (o ingrediente que tem a própria ficha).
- As outras tabelas com preço de compra (seção 12), que são da TD072, em outra sessão.
- O delivery, o fiscal, o Jarvas e a Ponte.
- Aplicar a migration: o dono decide depois.

## 6. Arquivos
- Banco: a migration, `supabase/schema.sql` (só os trechos da função e da regra), `scripts/cenarios-banco/211-ficha-tecnica-na-cozinha-sem-custo.sql`
  (novo) e a linha da reaplicação em `scripts/cenarios-banco/rodar.sh`.
- Guarda: `src/lib/fichaTecnicaNaCozinhaSqlGuard.test.js` (novo).
- Cozinha: `src/features/cozinha/dados/receitas.js`, `regras/receita.js`, `hooks/useReceitasDaCozinha.js`, `componentes/BotaoReceita.jsx`,
  `componentes/JanelaReceita.jsx`, com os `.css` e os testes (novos); `hooks/usePainelDaCozinha.js`, `hooks/useProdutosDoItem.js`,
  `desktop/CozinhaView.jsx` e `src/pages/mobile/modulos/cozinha/CozinhaModulo.jsx`.
- Leitores: `src/features/admin/dados/configDaGerencia.js` (novo) e `administrativo.js`, `src/features/admin/hooks/useCadastrosAdministrativos.js`,
  `src/features/admin/desktop/AdminView.jsx`, `src/features/cardapio/dados/baseDoPreco.js`,
  `src/features/relatorios/dados/relatorios.js` e `src/features/dashboard/hooks/useDashboard.js`, com os testes. O Desempenho, o Financeiro e a nota
  de entrada só ganharam testes: a frase de falha deles já existia. Em `src/features/admin/desktop/`, três arquivos de teste da Gestão ganharam uma linha
  cada, a resposta do banco falso para "é da gerência ativa".
- Rótulo do Rendimento: `src/features/admin/desktop/FichasTecnicasTab.jsx`, com o `.css` e o teste.
- Manuais: `src/features/manuais/conteudo/cozinha.js`, `estoque.js` e `receitaNaCozinha.test.js` (novo), e duas linhas de
  `src/features/manuais/regras/cargosDoManual.test.js`.
- Prova no app inteiro: um caso em `src/app/permissoesQueOCargoUsa.test.jsx`.
- `scripts/telas/supabaseFalso.mjs`: a resposta das duas funções no roteiro de telas.

## 7. Critérios
1. Pela tabela, o custo só aparece para o gerente e o administrador ativos. Não leem: a garçom, o caixa (com e sem Relatórios), a gerente rebaixada e o
   gerente desligado com o token antigo, a garçom desligada, o login sem cadastro, a plataforma com o token sem o cargo dela, a outra loja e o
   visitante, nem contando, procurando no texto ou forçando um erro. **Prova:** cenário 211, bloco 1. Visto falhando antes da migration: "FALHOU:
   211.1 a garçom não lê a ficha com o custo pela tabela (o defeito)".
2. As 17 chaves que o app usa, e uma chave que ainda não existe, continuam legíveis para os doze logins, inclusive o desligado; comparado com o banco sem
   a regra, a diferença é só as cinco. **Prova:** bloco 2, chave a chave.
3. O retorno de INSERT, UPDATE, DELETE e upsert não mostra o custo, e quem não lê não grava por cima, nem com as travas de escrita fora e uma regra
   aberta por engano. O Caixa continua gravando o endereço da Ponte e a gerência, as cinco. **Prova:** bloco 3.
4. A função devolve o JSON exato, igual para os quatro cargos, sem nenhum campo fora da lista, mesmo com campos novos na ficha. **Prova:** bloco 4.
5. Só recebe quem tem a permissão Cozinha valendo: exceção da pessoa, cargo, padrão. Desligado, sem cadastro, plataforma, sem estabelecimento, visitante
   e loja bloqueada pela mensalidade não recebem. Cada loja recebe só a dela, mesmo com um token que diga outra. **Prova:** bloco 5.
6. Ficha fora do formato (17 formas) não quebra a leitura das outras nem deixa o custo sair. **Prova:** bloco 6.
7. A regra roda a conferência do cadastro uma vez por consulta, e nenhuma na leitura da abertura do sistema. **Prova:** bloco 7, pelo EXPLAIN. Com 400
   fichas de 15 ingredientes e 2.000 produtos, a função leva 50 ms.
8. O catálogo é o esperado, e nenhuma outra função do banco lê as fichas. A migration aplica duas vezes. **Prova:** bloco 8 e o fim do `rodar.sh`.
9. O guarda reprova: a regra sem RESTRICTIVE, uma chave a mais ou a menos, a conferência fora do subselect, um cargo a mais, um campo a mais na função
   (com o nome dele ou com outro), a ficha menos o custo, um campo devolvido sem conferir que é texto, a permissão lida depois, o visitante executando e
   qualquer migration futura que toque nisso. Do produto, só o nome e as duas unidades, na ordem do app e da própria loja. **Prova:**
   `fichaTecnicaNaCozinhaSqlGuard.test.js`, com 22 mutações. Visto falhando sem a migration.
10. Quem deixou de ser da gerência com a tela aberta não lê "nenhuma ficha": Gestão, preço sugerido, Desempenho, Financeiro e nota de entrada tratam
    como falha, e nenhum cadastro é gravado. **Prova:** `administrativo.test.js`, `baseDoPreco.test.js`, `relatorios.test.js`,
    `DesempenhoReport.test.jsx`, `FinanceiroView.test.jsx` e `PrecosDaNota.test.jsx`, vistos falhando com o código de antes.
11. O Caixa com Relatórios abre o Painel sem o aviso do custo, sem aviso de falha e sem pedir as fichas; a gerência continua com ele. **Prova:**
    `useDashboard.test.jsx`, visto falhando antes.
12. Um toque em Receita mostra o prato, quanto rende, os ingredientes e o preparo, sem preço, custo, margem ou saldo. **Prova:**
    `receitaNaCozinha.test.jsx`, no computador e no celular.
13. O Acabou continua a um toque, com a mesma janela, e a receita não abre nem marca nada dele. **Prova:** o mesmo arquivo, a suíte da rodada 231 e a
    medida da seção 8.
14. Item sem ficha não oferece receita. Combo da casa e do delivery mostram a receita de cada produto. O que o cliente escolheu no delivery é dito.
    **Prova:** o mesmo arquivo.
15. Sem a função no banco a cozinha é a de antes, sem erro. Sem internet, com recusa ou com demora, a janela diz e oferece Tentar de novo, sem texto
    técnico. **Prova:** o mesmo arquivo e o Chrome.
16. Uma leitura por abertura, depois da fila, e a fila não espera por ela. Só a que falhou é refeita (critério 27). **Prova:** o mesmo arquivo, também
    com a fila relida.
17. Ao trocar a pessoa ou o estabelecimento, a receita some na hora, e nada fica guardado no aparelho. **Prova:** o mesmo arquivo.
18. A gerência não perde nada. **Prova:** as suítes de `admin`, `cardapio`, `relatorios`, `dashboard`, `financeiro` e `estoque`, com a mesma cobertura
    de antes; nos testes que simulam o banco vazio, o banco falso passou a responder que a pessoa é da gerência.
19. Os manuais dizem como ver a receita e avisam a gerência do que a cozinha lê. **Prova:** `receitaNaCozinha.test.js`, visto falhando antes, e o guarda
    dos rótulos.
20. Lint, suíte, build e cenários de banco limpos. **Prova:** seção 13.

Os critérios 21 a 28, do ajuste da revisão, estão na seção 15.

## 8. Medidas no Chrome
O app inteiro contra o Supabase falso, com três comandas. Posição e tamanho em pixels.

| Tela | Botão Receita | Item (Acabou), com ficha | Item sem ficha | Letra do ingrediente | Fechar receita |
|---|---|---|---|---|---|
| 1366x768 | 64 x 57, ao lado | 227 x 57 | 301 x 44, como antes | 23 | 642 x 56, à vista |
| 1024x768 (tablet, menu aberto) | 197 x 44, embaixo do item | 197 x 81, a largura de antes | 197 x 44, como antes | 23 | 642 x 56, à vista |
| 390x844 | 64 x 63, ao lado | 247 x 63 | 321 x 48, como antes | 20 | 354 x 56, à vista |
| 360x640 | 64 x 63, ao lado | 217 x 63 | 291 x 48, como antes | 20 | 324 x 56, à vista |

- Nenhuma tela rola para o lado, também em 320x568, onde o botão desce para a linha de baixo.
- Uma receita com sete ingredientes e quatro linhas de preparo: os sete à vista sem rolar em 1366x768, 1024x768 e 390x844, e seis em 360x640. O título e
  o Fechar ficam presos, e só a receita rola.
- Entre o Receita e o item há 10 pixels, mais do que entre dois itens.
- A loja sem ficha nenhuma vê a lista idêntica à de antes da rodada, em cinco tamanhos de tela (a tabela do ponto 4, na seção 15).
- A primeira versão punha o botão sempre ao lado. No tablet o nome do prato ficava com uma palavra por linha (item de 230 de altura): por isso a largura
  que conta é a do cartão, e não a da tela.

## 9. Por que é intuitivo
O botão diz "Receita" e está na linha do prato: quem não lembra como se faz não precisa saber onde a gerência guarda as fichas, nem sair da fila. Um
toque mostra tudo, em letra de ler de pé, com a quantidade antes do nome, em negrito, porque é o que se procura. "Rende 4 porções" vem antes da lista, e
a tela não faz conta por conta própria. Nada ali muda coisa nenhuma: não há campo, nem botão perigoso por perto. Item sem o botão não tem ficha, e quando
algo falha a janela diz o quê e o que fazer.

## 10. Ordem de publicação
**O app primeiro, a migration depois.** Uma coisa não quebra a outra em nenhuma ordem, mas nesta ninguém vê diferença estranha.

1. **Mesclar o app.** Até a migration, a Cozinha é a de hoje, sem o botão e sem erro; o Caixa com Relatórios deixa de ver o custo no Painel; a gerência
   segue igual. O custo continua aberto pela API até o passo 3.
2. **Conferir em produção, só lendo** (abaixo).
3. **Aplicar a migration.** O custo fecha na hora, também para as abas abertas. O botão Receita aparece na próxima vez que a tela da Cozinha for aberta.
   O Supabase atualiza sozinho a lista de funções da API; até lá a Cozinha segue sem o botão.
4. **Conferir de novo.**

**Aba antiga aberta depois da migration.** Caixa com Relatórios no Painel antigo: o aviso do custo some, sem número errado (as fichas voltam vazias, e
sem ficha o Painel não calcula). Gerente rebaixado com a Gestão antiga aberta: lê "0 fichas cadastradas" até recarregar, e o banco recusa qualquer
gravação dele. Frente de Caixa, Palm e Cozinha antigas: nada muda. **Se a migration for antes do app,** é este mesmo quadro, por mais tempo.

**Antes, só leitura:**

```sql
-- As funções de que esta migration depende (as cinco primeiras têm de aparecer), e nenhuma fichas_da_cozinha ainda.
SELECT p.proname, p.prosecdef AS definer, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS logado_executa
  FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace
   AND p.proname IN ('assinatura_ativa', 'cozinha_quem_avisa', 'gestao_ativa_no_cadastro', 'is_super_admin', 'tenant_atual_id', 'fichas_da_cozinha')
 ORDER BY 1;

-- As regras de config: 11 hoje, 12 depois.
SELECT polname, polcmd, polpermissive FROM pg_policy WHERE polrelid = 'public.config'::regclass ORDER BY 1;

-- As chaves gravadas, sem os valores: conferir se há alguma que o cenário 211 não lista.
SELECT key, count(*) AS lojas FROM public.config GROUP BY key ORDER BY key;

-- O formato das fichas, sem o conteúdo.
SELECT t.nome, jsonb_typeof(c.value) AS formato, CASE WHEN jsonb_typeof(c.value) = 'array' THEN jsonb_array_length(c.value) END AS fichas
  FROM public.config c JOIN public.tenants t ON t.id = c.tenant_id
 WHERE c.key = 'fichas_tecnicas' ORDER BY 1;

-- O tempo real: o esperado é "false".
SELECT EXISTS (SELECT 1 FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'config') AS config_no_tempo_real;
```

E a consulta 1 da seção 9 de `specs/so-gestao-ativa-muda-a-config.md`: quem aparecer nas situações 1 e 2 deixa de ler a Ficha Técnica, porque o
cadastro não diz que é da gerência. Essas pessoas já não conseguem salvar hoje.

**Depois,** as duas primeiras de novo (12 regras, e `fichas_da_cozinha` com `logado_executa` verdadeiro) e, trocando o usuário e a loja, uma vez com
alguém da cozinha e uma com o gerente:

```sql
BEGIN READ ONLY;
SELECT set_config('request.jwt.claims', json_build_object('sub', u.auth_id, 'role', 'authenticated',
         'app_metadata', json_build_object('gastro_role', u.role, 'tenant_id', u.tenant_id))::text, true) IS NOT NULL AS pronto
  FROM public.users u WHERE u.username = 'USUARIO' AND u.tenant_id = 'ID_DA_LOJA';
SET LOCAL ROLE authenticated;
-- Cozinha: 0 e 3 (ou quantas das três a loja gravou). Gerente: as que a loja tem, e 3.
SELECT count(*) FILTER (WHERE key IN ('fichas_tecnicas', 'compras', 'fornecedores', 'impostos', 'cmv_maximo')) AS fechadas,
       count(*) FILTER (WHERE key IN ('caixa_aberto', 'meios_pagamento', 'taxa_servico')) AS da_abertura
  FROM public.config;
-- Quantas fichas, e a prova de que o custo não vem.
SELECT jsonb_array_length(f) AS fichas, f::text LIKE '%custo%' AS tem_custo FROM public.fichas_da_cozinha() AS f;
ROLLBACK;
```

`tem_custo` só pode ser verdadeiro se alguém escreveu a palavra no preparo.

**Para voltar atrás:** `DROP POLICY config_select_custo_so_gerencia ON public.config;` e `DROP FUNCTION public.fichas_da_cozinha();`. O app desta
rodada funciona sem as duas.

## 11. Segurança
Revisão de quem construiu, com a skill `security-audit` no modo guia, sobre o diff. Nenhum achado. A revisão independente, com `security-review` e
`security-audit`, é a etapa seguinte do fluxo da rodada.

- **Chegar ao custo sem ser da gerência.** Tabela, contagem, texto, erro forçado, retorno de escrita, troca do nome da chave, função, campo novo, objeto
  no lugar do texto: cenário 211. Do produto do ingrediente saem só o nome e, na ficha sem a unidade, a unidade: nunca o preço. Nenhuma outra função do banco lê a chave (bloco 8), nenhuma visão nem gatilho passa pela `config`, e nenhuma função de
  borda, programa do caixa ou da Ponte lê `config` com ela. O app não registra custo em log, trilha nem mensagem de erro.
- **Uma loja ler a de outra.** O estabelecimento vem do token, e o cadastro tem de ser da mesma loja. O nome e a unidade do ingrediente só vêm de
  produto da própria loja.
- **Fechar chave que a operação precisa.** Prova chave a chave, e uma chave que o cenário não conhece continua aberta: a regra fecha por lista, e não
  abre por lista.
- **Desligado com a sessão aberta.** Deixa de ler o custo e a receita na hora, porque a conferência é no cadastro.
- **Tempo real.** Pelas migrations, `config` não está na publicação nem tem gatilho de transmissão, e o app não assina a tabela. Se alguém a ligar pelo
  painel, a entrega respeita as regras de leitura. A consulta da seção 10 confirma em produção.
- **Memória do aparelho.** A receita não vai para `localStorage`, e some ao trocar de pessoa. A releitura pedida por quem saiu não vale para quem entrou.
  Na Gestão, o que uma pessoa leu também não passa para a seguinte.

## 12. Resíduos
1. **A ficha antiga preenchida em gramas.** Até aqui o rótulo do Rendimento dizia a unidade do produto ("1500 g"). A ficha preenchida assim diz "Rende
   1500 porções" no cartão e na Cozinha, e o custo por porção dela já saía por grama. O sistema não corrige sozinho: não há como saber se 1500 são
   gramas ou porções. A gerência abre a ficha e põe quantas porções a receita rende.
2. **As outras tabelas com preço de compra** (`estoque_entradas`, `notas_fiscais` e `notas_fiscais_itens`) já são só da gerência, mas pelo cargo do
   token: o gerente desligado as lê até o token vencer, em até uma hora. É a mesma família da TD072, em outra sessão.
3. **O módulo Cozinha do plano** não é cobrado por nenhuma função da cozinha.
4. **A ficha mudada com a Cozinha aberta** aparece quando a tela é aberta de novo. O manual da Ficha Técnica diz.
5. **O preparo é texto livre.** Se a gerência escrever um preço ali, a cozinha lê. O manual da Ficha Técnica avisa.
6. **Tablet de 1024 com o menu aberto:** o botão embaixo do item deixa o cartão mais alto, e o Iniciar Preparo de um pedido com vários pratos pode pedir
   rolagem. Com o menu recolhido, os dois ficam lado a lado.
7. **Pedido pronto, no celular,** continua compacto, sem o Acabou e sem a Receita.
8. **`src/types/database.ts`** é gerado da produção: ganha a função quando a migration for aplicada.
9. **O cartão da Ficha Técnica mostra a unidade do produto mesmo quando a ficha diz outra.** Ingrediente gravado como "0,8 kg", com o produto em gramas,
   aparece "0.8 g" no cartão da Gestão. O formulário e a Cozinha mostram "kg", o que a gerência escreveu. É de antes desta rodada, e a correção é no
   cartão, fora do que esta rodada podia mexer.

## 13. Resultado
Os 28 critérios em sim, com o ajuste da revisão (seção 15) aplicado.

- **Testes novos da rodada:** 141, sendo 123 da construção e 18 do ajuste, vistos falhando antes pelo motivo certo: o cenário 211 e o guarda sem a
  migration, os leitores com o código de antes, o Painel com o gancho de antes, a receita e os manuais antes de existirem. Cinco dos 18 do ajuste são de
  proteção e já passavam (a falha do gerente continua, e a releitura de quem saiu não vale): foram provados por mutação. Mais 100 conferências no
  cenário 211.
- **`npm run lint`:** limpo. **`npm run build`:** limpo.
- **Cenários de banco:** 4.360 conferências, nenhuma falha, e a 20270522 aplicando de novo sem erro.
- **Suíte:** 15.401 testes em 902 arquivos, todos passando, numa corrida inteira com a rodada 345 já junta.

## 14. Para o integrador
**`docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`**, seção nova depois de "Acabou (rodada 231)":

> ## Receita (rodada 346)
> Quem cozinha lê a Ficha Técnica do prato sem sair da fila, só para ler e sem os custos (decisão do dono, 2026-12-30).
>
> - O item que tem ficha técnica mostra **Receita** ao lado, no computador e no celular. Um toque abre a janela com quanto rende, os ingredientes com
>   quantidade e unidade, e o modo de preparo. O Acabou continua no próprio item, com a janela dele.
> - As quantidades são da receita inteira, com "Rende 4 porções" antes da lista. A tela não multiplica pelo pedido.
> - Combo e item com escolha mostram a receita de cada produto, uma embaixo da outra, e dizem quais não têm ficha. Do delivery, a escolha do cliente é só
>   texto, e a janela diz que ela está no pedido.
> - Item sem ficha não tem o botão. Quando a leitura falha, o botão aparece em todos, e a janela diz o que houve e oferece Tentar de novo.
> - As receitas são lidas uma vez, ao abrir a tela, depois da fila. A leitura que falhou se refaz ao tocar em Receita e quando a internet volta. A ficha
>   mudada aparece quando a tela é aberta de novo.
> - Ingrediente sem a unidade na ficha mostra a do produto ligado a ele. Sem produto, a janela diz "200, sem unidade na ficha".
> - **O custo é só da gerência, também no banco.** A Cozinha lê pela função `fichas_da_cozinha` (`20270522`), que monta a resposta por lista do que pode
>   sair e exige a permissão Cozinha. As chaves `fichas_tecnicas`, `compras`, `fornecedores`, `impostos` e `cmv_maximo` de `config` só aparecem para o
>   gerente e o administrador ativos no cadastro.
> - Sem a migration no banco, a tela é a de antes, sem o botão.

Na tabela Permissões, uma linha: `| Ler a receita do prato, sem os custos | com a permissão | com a permissão | com a permissão | com a permissão | ✓ |`.
No Estado da Implementação: `| 346 | Receita na cozinha, sem os custos, e o custo só da gerência no banco. Spec em specs/ficha-tecnica-na-cozinha.md. |
migration a aplicar |`.

**`docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`**, tabela Permissões, depois de "Definir mínimos/ficha técnica": "Ler a ficha técnica sem os custos: quem tem a
permissão Cozinha, na tela da Cozinha (rodada 346)." E, onde se fala do rendimento: "O Rendimento é em porções, também no rótulo do campo (rodada
346)."

**`docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md`**, no Painel: "O aviso de produtos com custo acima do limite é só da gerência (rodada 346)."

**Notas de atualização:** "Na Cozinha, o item que tem ficha técnica ganhou o botão Receita: quem cozinha vê quanto rende, os ingredientes com as
quantidades e o modo de preparo, sem os custos. O custo dos pratos agora aparece só para o gerente e o administrador, inclusive no Painel." E outro
item: "Na Ficha Técnica, o campo Rendimento agora diz porções. Se você preencheu alguma ficha em gramas ou quilos, abra e ponha quantas porções a receita
rende."

**Backlog e pendências:** TD116, a parte da Ficha Técnica feita. Abrir a pendência da migration `20270522`, com a ordem da seção 10.

## 15. Ajuste da revisão
A revisão aprovou a rodada, sem vazamento achado, com seis pontos. Os seis foram conferidos no código e corrigidos.

### Os pontos
1. **O Caixa com Relatórios lia um aviso falso e permanente na Gestão.** A rota e o item do menu abrem com Configurações, Financeiro ou Relatórios
   (`PERMISSOES_DA_GESTAO`), e a tela pedia os quatro cadastros sem olhar o cargo. Agora `useCadastrosAdministrativos` só lê para a gerência, os
   cadastros e a contagem das notas de entrada, que o banco também só mostra a ela. A leitura acontece quando a pessoa chega, muda de cargo ou outra
   entra no mesmo aparelho, e cada pessoa começa do zero. O gerente que o banco diz não ser da gerência ativa continua lendo a falha.

   **Os outros leitores, com a mesma pergunta** (alguém que não é da gerência ainda pede uma das cinco chaves?). Nenhum outro caminho:

   | Quem lê | Como chega lá quem não é da gerência |
   |---|---|
   | Painel (`useDashboard`) | O Caixa com Relatórios abre, e não pede as fichas nem o custo máximo. A janela dos pratos acima do máximo só abre pelo aviso, que ele não tem |
   | Relatório, aba Desempenho | O Caixa abre o Relatório, com a permissão ou com a senha de um gerente, e a aba diz "Acesso restrito a administradores e gerentes" sem montar a tela que lê |
   | Financeiro | Não chega: a permissão só serve à gerência (rodada 319), também na sessão guardada de antes |
   | Cadastro de produto, preço sugerido | Não chega: idem (rodada 318). O Cardápio do celular não lê nenhuma das cinco |
   | Ficha Técnica e nota de entrada, na Gestão | Não chega: as seções pedem Configurações, que só serve à gerência |
   | Estoque, Delivery, Frente de Caixa, celular, Jarvas, funções de borda, Ponte e programa do caixa | Não leem nenhuma das cinco |
2. **O rótulo do Rendimento dizia a unidade do produto.** Agora diz "porções", e "porção" abaixo de 2, a mesma regra da Cozinha. Nenhum dado gravado e
   nenhuma conta mudam. A ficha antiga em gramas é o resíduo 1.
3. **Ingrediente sem a unidade aparecia só com o número.** O banco devolve a unidade do produto ligado, e a janela diz quando falta mesmo. A migration foi
   editada no lugar, porque não foi aplicada.
4. **A loja sem ficha via a lista mais espaçada no cartão estreito.** O espaço a mais agora é só da linha que tem o botão.
5. **A leitura que falhou na abertura não se refazia.** Agora se refaz ao tocar em Receita, com Carregando, e quando o tempo real volta ou a pessoa volta
   para a aba, pelo mesmo `aoVoltarParaOApp` da fila. A que deu certo continua uma só por abertura. Na integração: cada canal do tempo real
   avisa que voltou, todos juntos, e a releitura passou a ser uma só ("vários avisos de que a internet voltou...", `receitaNaCozinha.test.jsx`).
6. **O manual ganhou a seção "Ver a receita do prato"**, depois de "Preparar os pedidos", e os dois passos saíram de lá.

### A medida do ponto 4
Chromium, o app inteiro contra o Supabase falso, uma comanda com cinco itens. A altura em que começa o Iniciar Preparo (Começar preparo, no celular), em
pixels.

| Tela | Antes da rodada | Sem ficha, antes do ajuste | Sem ficha, agora | Dois itens com ficha, antes e agora | Cinco com ficha |
|---|---|---|---|---|---|
| 1024x768, menu aberto | 665 | 705 | 665 | 801 e 781 | 945 |
| 1366x768 | 601 | 601 | 601 | 623 e 623 | 635 |
| 390x844 | 683 | 683 | 683 | 683 e 683 | 683 |
| 360x640 | 682 | 682 | 682 | 697 e 697 | 697 |
| 320x568 | 728 | 768 | 728 | 864 e 844 | 1008 |

Sem ficha, cada item também está na mesma posição e com o mesmo tamanho de antes da rodada, nas cinco telas. Nenhuma rola para o lado.

### Critérios
21. O Caixa com Relatórios vê Notas Emitidas e Manuais na Gestão, na hora, sem aviso, sem "Carregando..." e sem nenhum pedido ao banco. **Prova:**
    `AdminViewGestaoDoGerente.test.jsx` e, no app inteiro, `permissoesQueOCargoUsa.test.jsx`, com o banco dizendo que ele não é da gerência e a loja sem
    nenhuma das quatro chaves. Vistos falhando com o aviso na tela.
22. O gerente continua como antes, e a falha dele também. No mesmo aparelho, o gerente que entra depois do Caixa lê os cadastros, outro gerente lê de novo
    sem ver o que o anterior leu, e quem deixa de ser da gerência com a tela aberta para de ver as contagens. **Prova:** o mesmo arquivo e as suítes de
    `admin`.
23. O rótulo do Rendimento diz porções seja qual for a unidade do produto, e o que é gravado não muda. **Prova:** `FichasTecnicasTab.test.jsx`, visto
    falhando com "un".
24. A ficha sem a unidade recebe a de consumo do produto, senão a de estoque; a que a ficha diz vale mais; sem produto, com o que saiu do cadastro ou com o
    de outra loja, vem vazia; e do produto não sai mais nada. **Prova:** cenário 211, bloco 4, com cinco formas de estar vazia. Visto falhando com a
    função de antes. O guarda ganhou quatro mutações.
25. A janela diz "200, sem unidade na ficha". **Prova:** `receita.test.js` e `receitaNaCozinha.test.jsx`, vistos falhando antes.
26. A loja sem ficha nenhuma vê a lista de antes da rodada, em toda largura. **Prova:** a medida acima, e a classe da linha em
    `receitaNaCozinha.test.jsx`.
27. A leitura que falhou se refaz ao tocar em Receita e quando a internet volta, também com a janela aberta. A que deu certo não se refaz, e a releitura de
    quem saiu não vale para outra pessoa nem para outra loja. **Prova:** `receitaNaCozinha.test.jsx`, no computador e no celular, e por mutação. O teste
    que trocava de pessoa nesse arquivo desmontava a tela sem querer: agora troca com ela aberta.
28. O manual tem a seção da receita, para o caixa e para o garçom. **Prova:** `receitaNaCozinha.test.js` e `cargosDoManual.test.js`, vistos falhando antes.
