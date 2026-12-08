FRENTE 1, BANCO DE DADOS. Revisão só de leitura no commit d3b56db6, com consultas read_only ao catálogo de produção (projeto jgdvylwiuqgjtavffguc). Nenhum arquivo, migration ou dado foi alterado.

- id: B-01
  camada: banco
  gravidade: crítico
  titulo: comandas_arquivadas pode ser lida por qualquer usuário logado, de qualquer estabelecimento
  prova: supabase/migrations/20261217_integridade_do_historico.sql:127-129 cria a única policy de leitura com USING (auth.role() = 'authenticated') e nenhuma policy RESTRICTIVE por tenant_atual_id(). Em produção, pg_policies dessa tabela tem só "comandas_arquivadas_leitura" (PERMISSIVE, auth.role()='authenticated') e "comandas_arquivadas_sem_delete". Ela é a única tabela de operação nessa situação. A coluna dados (jsonb) guarda a linha inteira de pending: items, total, garcom, cliente_id, cliente_nome. Produção hoje tem 21 linhas de 1 estabelecimento. relacl dá SELECT para authenticated.
  impacto: qualquer usuário de outro estabelecimento lê as comandas fechadas, com o que foi pedido, o valor e o nome do cliente. Basta uma conta criada no cadastro público (supabase.auth.signUp em src/features/cadastro/dados/cadastro.js:59). Ainda não vazou nada só porque hoje existe um estabelecimento com dado. O vazamento começa quando entrar o segundo.
  correcao: criar a policy RESTRICTIVE comandas_arquivadas_tenant_isolation (tenant_id = tenant_atual_id()) e a de assinatura, como nas outras tabelas. Fazer o guarda de SQL exigir a RESTRICTIVE em toda tabela com tenant_id que tenha policy.
  esforco: pequeno
  depende_de:

- id: B-02
  camada: banco
  gravidade: crítico
  titulo: registrar_tentativa_login testa a senha de qualquer conta sem precisar de login e sem trava efetiva
  prova: a função existe em produção (SECURITY DEFINER, search_path public, auth, extensions; has_function_privilege('anon') = true) e não está em migration nenhuma da main. Ela só aparece no commit 7ec97ee5, do ramo origin/claude/reorganizar-estrutura-pastas-y6itr8, que não foi mesclado. O corpo faz crypt(p_senha, au.encrypted_password) em auth.users para qualquer e-mail e devolve pode_tentar=true quando a senha está certa, mesmo com a conta bloqueada ("Senha certa: passa sempre"). Nenhum código da main chama essa função (grep só acha src/types/database.ts).
  impacto: qualquer pessoa na internet pode testar senhas de qualquer conta, inclusive a conta da plataforma (super-admin) e os admin@slug.local, sem passar pelo limite de tentativas do Supabase Auth. Cada chamada também roda bcrypt no banco, o que abre caminho para derrubar o banco por excesso de carga.
  correcao: apagar a função em produção por migration (DROP FUNCTION). Se ela voltar a existir um dia, o bloqueio tem de ser conferido antes de comparar a senha.
  esforco: pequeno
  depende_de: B-04

- id: B-03
  camada: banco
  gravidade: importante
  titulo: verificar_senha_admin em produção perdeu o limite de tentativas da migration de endurecimento
  prova: supabase/migrations/20260802_leva16_hardening_rpcs.sql:203-277 define a versão VOLATILE, que exige auth.uid() e conta falhas em senha_admin_tentativas. Em produção, pg_get_functiondef devolve a versão STABLE, sem contador e sem checar auth.uid(), igual a nenhuma migration. A comparação automática de corpo deu "DIFERENTE DE TODAS". senha_admin_tentativas existe e tem 0 linhas.
  impacto: um garçom ou um caixa do próprio estabelecimento pode chutar a senha do admin ou do gerente sem limite pela API e conseguir fazer o que a senha de gerente libera (cancelamento, estorno, liberações).
  correcao: reaplicar a definição de 20260802 numa migration nova e incluir no guarda de SQL a checagem de que a versão em produção tem o contador.
  esforco: pequeno
  depende_de: B-04

- id: B-04
  camada: banco
  gravidade: importante
  titulo: produção tem objetos de um ramo não mesclado (drift) e o repositório não reproduz o banco
  prova: estas funções existem em produção e não aparecem em nenhum arquivo da main: renomear_tenant, definir_isencao_tenant, exportar_dados_estabelecimento, apagar_dados_estabelecimento e registrar_tentativa_login. Todas são SECURITY DEFINER e executáveis por authenticated (a última também por anon). As colunas assinaturas.isento_ate, assinaturas.isencao_motivo, tenants.termos_aceitos_em e tenants.termos_versao também só existem em produção. A tabela login_tentativas tem PK "email" em produção, enquanto a migration 20260927_login_tentativas_servidor.sql:70-71 define PK "chave". assinatura_ativa em produção lê isento_ate e não bate com a última migration (20260720). Origem: os commits 75368fe0, ab2e085d e 7ec97ee5, só no ramo origin/claude/reorganizar-estrutura-pastas-y6itr8, que não é ancestral da HEAD. As guardas de super-admin dessas funções estão certas (IS NOT TRUE).
  impacto: um banco recriado a partir do repositório (restauração, ambiente de teste, estabelecimento novo em outro projeto) sai diferente de produção. Código que existe só no banco escapa da revisão e dos guardas de teste. Foi assim que B-02, B-03 e B-05 chegaram a produção.
  correcao: o dono decide se mescla as migrations desse ramo ou se escreve migrations que tragam produção de volta ao que está na main. Depois disso, criar um teste ou rotina que compare o catálogo de produção com as migrations.
  esforco: médio
  depende_de:

- id: B-05
  camada: banco
  gravidade: importante
  titulo: a trava de tentativas de login no servidor está quebrada em produção
  prova: login_tentativas_estado, login_tentativas_falha e login_tentativas_sucesso (20260927) procuram "WHERE chave = ..." e fazem INSERT (chave, ...). A tabela em produção tem as colunas [email, falhas, janela_inicio, bloqueado_ate] e não tem "chave". src/features/sessao/dados/loginTentativas.js:42-61 trata o erro como INDISPONIVEL e segue em frente.
  impacto: a trava de 5 tentativas que o TD008 levou para o servidor não conta nada. Quem tenta adivinhar a senha de um operador fica só com a trava do navegador, que se contorna recarregando a página.
  correcao: alinhar a tabela e as funções numa mesma migration (renomear a coluna ou recriar a tabela; as linhas podem ser descartadas) e testar uma falha de verdade.
  esforco: pequeno
  depende_de: B-04

- id: B-06
  camada: banco
  gravidade: importante
  titulo: um estabelecimento com endereço "pautas" ganha acesso às pautas internas da Kora
  prova: eh_socio_pautas() em produção é auth.role()='authenticated' AND email LIKE '%@pautas.local'. As policies de pautas e pautas_pessoas (20260919_pautas.sql:156-175) dependem só disso. Os usuários de estabelecimento nascem como `${usuario}@${slug}.local` (supabase/functions/_shared/cadastroSelfService.ts:151, provisionar-estabelecimento/index.ts:151). "pautas" não está em SLUGS_RESERVADOS (src/lib/slugEstabelecimento.js:30-36) nem em slug_reservado() em produção. Hoje nenhum tenant usa o slug "pautas" (consulta devolveu 0). A tabela pautas tem 9 linhas.
  impacto: quem fizer o cadastro pelo site escolhendo o endereço "pautas" passa a ler e editar o planejamento interno dos sócios da Kora.
  correcao: reservar "pautas" no front e em slug_reservado(). Melhor ainda, trocar eh_socio_pautas para conferir um papel no app_metadata, e não o domínio do e-mail.
  esforco: pequeno
  depende_de:

- id: B-07
  camada: banco
  gravidade: importante
  titulo: proximo_numero_nfce deixa um usuário sem estabelecimento gastar a numeração fiscal de outro
  prova: supabase/migrations/20260732_proximo_numero_nfce.sql:50 usa IF NOT (p_tenant_id = public.tenant_atual_id() OR public.is_super_admin()). Para um usuário logado sem tenant, a expressão vira NOT (NULL OR false), que é NULL, e o IF não dispara. A função é executável por authenticated. Qualquer pessoa cria uma conta sem tenant pelo cadastro público, e o id do estabelecimento sai de delivery_tenant_por_slug (anon).
  impacto: um estranho avança o contador de NFC-e de qualquer estabelecimento que tenha delivery. Isso abre buracos na numeração, e cada buraco tem de ser inutilizado na SEFAZ.
  correcao: trocar por IF (p_tenant_id = tenant_atual_id()) IS NOT TRUE AND is_super_admin() IS NOT TRUE e ampliar o superAdminGuard para pegar o padrão IF NOT (... OR ...).
  esforco: pequeno
  depende_de:

- id: B-08
  camada: banco
  gravidade: importante
  titulo: o caixa pode alterar o valor de vendas, pagamentos e fechamentos já gravados
  prova: as policies vendas_all_caixa_up, venda_pagamentos_all_caixa_up, venda_itens_all_caixa_up e fechamentos_all_caixa_up são FOR ALL para caixa, gerente e admin. A única RESTRICTIVE é *_sem_delete (DELETE false). Não há gatilho em vendas, venda_pagamentos nem fechamentos (lista de pg_trigger em produção). A tela só precisa de UPDATE para marcar cancelamento (src/features/caixa/dados/vendas.js:33-38).
  impacto: um caixa mal-intencionado consegue, pela API, baixar o total de uma venda de ontem, trocar a forma de pagamento ou mexer na diferença de um fechamento, e não fica rastro.
  correcao: limitar o UPDATE do caixa às colunas de cancelamento (por gatilho que recusa mudança em total e valor, ou por RPC) e registrar quem alterou.
  esforco: médio
  depende_de:

- id: B-09
  camada: banco
  gravidade: importante
  titulo: nada no banco impede duas NFC-e para a mesma venda
  prova: os índices de nfce_emitidas em produção são UNIQUE (tenant_id, chave), (tenant_id, status) WHERE pendente e (tenant_id, venda_id) não único. Não existe unicidade por venda nem por (tenant_id, serie, numero). A função emitir-nfce consulta antes de emitir (supabase/functions/emitir-nfce/index.ts:289-299) e só depois insere, então dois cliques ao mesmo tempo passam os dois.
  impacto: num duplo clique ou numa repetição por rede lenta, a mesma venda pode sair com duas notas autorizadas. O estabelecimento recolhe imposto em dobro e precisa cancelar uma delas manualmente.
  correcao: criar um índice único parcial (tenant_id, venda_id) WHERE status IN ('pendente','autorizada') e outro em (tenant_id, tp_amb, serie, numero).
  esforco: pequeno
  depende_de:

- id: B-10
  camada: banco
  gravidade: importante
  titulo: o tempo real das vendas escuta a tabela antiga, que não recebe mais escrita
  prova: em produção o gatilho gm_transmitir está em sales e não está em vendas (lista de pg_trigger; migration 20261231_tempo_real_broadcast.sql:40 e :79). A venda é gravada só em vendas, venda_itens e venda_pagamentos (src/features/caixa/regras/vendas.js:275-295), e src/features/caixa/dados/vendas.js:20 diz que sales "não recebe mais escrita". A assinatura da tela ainda é na tabela sales (src/features/caixa/dados/vendas.js:48).
  impacto: com dois caixas ou caixa e gerente abertos ao mesmo tempo, a venda fechada num aparelho não aparece no outro até alguém recarregar a tela.
  correcao: pôr o gatilho gm_transmitir em vendas e trocar a assinatura da tela para vendas. Confirmar com a frente 3.
  esforco: pequeno
  depende_de:

- id: B-11
  camada: banco
  gravidade: importante
  titulo: a venda é gravada em três passos soltos, e uma repetição pode deixar a venda sem itens ou sem pagamentos para sempre
  prova: src/features/caixa/regras/vendas.js:275-296 faz três inserts separados. Se o cabeçalho entra e os itens falham, a nova tentativa recebe violação de unicidade, marca jaExistia e não regrava os filhos ("não reinsere as filhas"). Em produção há 9 vendas sem nenhum item, todas de 2026-06-26 e com total 0. Elas não provam o defeito, mas mostram que o banco aceita esse estado.
  impacto: uma queda de rede no meio do fechamento deixa uma venda com total e sem itens. O relatório por produto e a baixa de estoque ficam errados sem ninguém perceber.
  correcao: gravar venda, itens e pagamentos numa única RPC transacional e idempotente pelo id da venda.
  esforco: médio
  depende_de:

- id: B-12
  camada: banco
  gravidade: importante
  titulo: qualquer pessoa pode lançar avaliações sem limite em qualquer estabelecimento
  prova: registrar_feedback_cliente(p_slug, p_nota, p_texto, p_pedido_id) é anon e SECURITY DEFINER. O corpo em produção não tem limite por tempo, aparelho ou pedido, e pedido_id é opcional. Ela insere em feedbacks com origem 'cliente'. registrar_lead_apex e registrar_solicitacao_conta, ao contrário, têm janela de 10 minutos.
  impacto: um concorrente ou um robô enche a nota de um estabelecimento com avaliações de 1 estrela, e a média que o dono vê fica falsa.
  correcao: exigir um pedido de delivery válido e ainda não avaliado, ou aplicar um limite por estabelecimento e janela de tempo, como nas outras funções públicas.
  esforco: pequeno
  depende_de:

- id: B-13
  camada: banco
  gravidade: importante
  titulo: qualquer papel, inclusive garçom, pode inserir e alterar registros de NFC-e
  prova: as policies nfce_emitidas_insert e nfce_emitidas_update em produção só conferem tenant_id = tenant_atual_id(), sem papel. A tabela também não tem a policy RESTRICTIVE de isolamento. As notas fiscais de entrada (notas_fiscais) exigem gerente ou admin.
  impacto: um garçom pode, pela API, marcar uma nota como cancelada ou trocar o protocolo no banco sem que nada tenha acontecido na SEFAZ. O relatório fiscal do dono deixa de bater com a SEFAZ.
  correcao: deixar a escrita em nfce_emitidas só para o servidor (as funções de borda usam service_role) ou para caixa, gerente e admin, e acrescentar a RESTRICTIVE de tenant.
  esforco: pequeno
  depende_de:

- id: B-14
  camada: banco
  gravidade: menor
  titulo: tabelas com tenant_id que dependem só da policy permissiva, sem a RESTRICTIVE do padrão
  prova: estas tabelas têm policies e nenhuma RESTRICTIVE: assinaturas, assinaturas_pagamentos, ia_uso, nfce_emitidas, nfce_inutilizacoes, role_permissions, tenant_addons, tenant_certificado_fiscal, tenant_fiscal_config e users. Hoje cada policy permissiva delas já filtra por tenant_atual_id() ou exige super-admin, então não há vazamento. As que não têm policy nenhuma (assinatura_clientes, assinatura_cobrancas, assinatura_creditos, estoque_baixas_aplicadas, jarvas_uso_diario, operator_logs_arquivo, login_tentativas, senha_admin_tentativas) são só do servidor, o que é válido.
  impacto: hoje nenhum. O risco é uma policy nova escrita sem o filtro abrir a tabela, como aconteceu em B-01.
  correcao: acrescentar a RESTRICTIVE de tenant nessas tabelas (com exceção de super-admin onde ele lê) e cobrar no guarda.
  esforco: pequeno
  depende_de: B-01

- id: B-15
  camada: banco
  gravidade: menor
  titulo: funções anon ou authenticated aceitam o id de qualquer estabelecimento e respondem sobre ele
  prova: são executáveis por anon e recebem p_tenant sem conferir o chamador: grupos_do_produto, combo_indisponivel, montar_grupo_delivery e montar_grupo_escolha_delivery. Por authenticated: assinatura_ativa(p_tenant_id) e tenant_tem_modulo(p_tenant_id) respondem para qualquer tenant (corpo em produção sem checagem).
  impacto: quem sabe o id de um estabelecimento descobre se a assinatura está em dia, quais módulos ele tem e como o cardápio está montado, mesmo sem delivery público.
  correcao: revogar EXECUTE de anon e authenticated onde a função só é chamada por dentro de outras, ou conferir que o tenant tem delivery ativo ou é o do chamador.
  esforco: pequeno
  depende_de:

- id: B-16
  camada: banco
  gravidade: menor
  titulo: faltam CHECKs de valor nas tabelas de venda
  prova: pg_constraint não tem CHECK em vendas.total, venda_pagamentos.valor, venda_itens.preco nem venda_itens.qtd (lancamentos, caixa_movimentos e assinatura_cobrancas têm valor > 0). Em produção há 20 pagamentos com valor 0, todos em vendas de total 0, de 2026-06-26 a 2026-07-18. Todas as colunas de dinheiro são numeric com escala definida, e não há real nem double.
  impacto: um bug no front pode gravar venda ou pagamento negativo, e nada no banco recusa.
  correcao: CHECK (total >= 0), CHECK (valor >= 0), CHECK (qtd > 0) e CHECK (preco >= 0), depois de tratar as linhas atuais.
  esforco: pequeno
  depende_de:

- id: B-17
  camada: banco
  gravidade: menor
  titulo: tabelas filhas não garantem o mesmo estabelecimento da tabela mãe
  prova: venda_pagamentos_venda_id_fkey e venda_itens_venda_id_fkey referenciam só vendas(id), sem (tenant_id, id). O padrão se repete nas outras filhas. Em produção o cruzamento dá zero linhas divergentes (itens_x=0, pags_x=0).
  impacto: hoje nenhum. Um usuário de um estabelecimento que souber o id de uma venda de outro poderia pendurar uma linha nela, porque a FK não passa pela RLS.
  correcao: FKs compostas (tenant_id, venda_id) nas filhas de dinheiro.
  esforco: médio
  depende_de:

- id: B-18
  camada: banco
  gravidade: menor
  titulo: a chave da nota de entrada é única no sistema inteiro, não por estabelecimento
  prova: notas_fiscais tem UNIQUE (chave_acesso), sem tenant_id.
  impacto: quando um estabelecimento importa uma nota que outro já importou, ele recebe erro de duplicidade. Isso também revela que a nota existe em outro cliente.
  correcao: trocar por UNIQUE (tenant_id, chave_acesso).
  esforco: pequeno
  depende_de:

- id: B-19
  camada: banco
  gravidade: menor
  titulo: índices duplicados ou redundantes, e chaves estrangeiras sem índice
  prova: users tem idx_users_auth_id e users_auth_id_key na mesma coluna. operator_logs_tenant_id_idx e delivery_pedidos_tenant_idx são cobertos pelos índices (tenant_id, created_at). Estas FKs não têm índice: estoque_entradas.product_id, estoque_entradas.nota_fiscal_id, notas_fiscais_itens.product_id, delivery_pedido_itens.produto_id, delivery_pedidos.entregador_id, categoria_grupo.grupo_id, estoque_subprodutos.tenant_id e locais_impressao.tenant_id. As leituras quentes da tela (vendas por tenant e data, itens e pagamentos por venda_id, pending por tenant) têm índice, e as tabelas são pequenas (maior: operator_logs, 831 linhas).
  impacto: nenhum hoje. Escrita um pouco mais cara e apagar produto ou nota mais lento quando crescer.
  correcao: apagar idx_users_auth_id e os dois índices só de tenant_id cobertos. Criar índice nas FKs das tabelas que vão crescer (estoque_entradas e notas_fiscais_itens).
  esforco: pequeno
  depende_de:

- id: B-20
  camada: banco
  gravidade: menor
  titulo: a correção do limite de pedidos sem telefone não foi aplicada em produção
  prova: delivery_rate_limit_check em produção é a versão de 20260905, que ainda tem "IF v_tel IS NULL THEN RETURN NEW". A última é 20260921_delivery_rate_limit_sem_telefone.sql. O desvio está fechado por outro caminho: criar_pedido_delivery em produção exige telefone válido (linhas 86-102 do corpo).
  impacto: nenhum hoje. A defesa do gatilho fica mais fraca do que o repositório diz.
  correcao: aplicar a 20260921 ou registrar que ela foi substituída.
  esforco: pequeno
  depende_de: B-04

- id: B-21
  camada: banco
  gravidade: menor
  titulo: qualquer membro da equipe altera ou apaga avaliações de cliente, fila de impressão e comandas
  prova: feedbacks_equipe é FOR ALL para auth.role()='authenticated'. trabalhos_impressao_update_auth e pending_all_auth também são abertos a qualquer papel dentro do tenant.
  impacto: um garçom pode apagar uma avaliação ruim antes de o dono ver.
  correcao: deixar UPDATE e DELETE de feedbacks só para gerente e admin.
  esforco: pequeno
  depende_de:

O que está bom e não precisa mexer
- As 72 tabelas do schema public têm RLS ligada em produção, e nenhuma policy usa USING true nem "OR tenant_atual_id() IS NULL".
- As tabelas de operação (vendas, itens, pagamentos, lançamentos, estoque, pending, mesas, clientes, delivery, cardápio) têm a RESTRICTIVE por tenant_atual_id() e a trava de assinatura. vendas, venda_itens, venda_pagamentos, lancamentos, sales e delivery_pedidos também recusam DELETE.
- tenant_atual_id() valida o formato do uuid do JWT e devolve NULL quando ele não existe, e com NULL a RESTRICTIVE não deixa ver nada.
- Todas as 75 funções SECURITY DEFINER têm search_path fixo. Todas as guardas de super-admin usam IS NOT TRUE, e nenhuma usa IF NOT is_super_admin.
- O certificado digital, a senha e o CSC estão no Vault (só *_secret_id na tabela), e tenant_certificado_fiscal não tem grant para anon nem para authenticated.
- Dinheiro está em numeric com escala em todas as colunas. Não há real nem double.
- A policy do Realtime por canal (gm:<tenant>, :caixa, :gestao) e a policy das fotos do delivery por pasta do tenant estão corretas.
- registrar_venda_delivery é idempotente (FOR UPDATE e índice único vendas_delivery_pedido_id_key), e users.role tem CHECK que impede 'plataforma' com tenant.