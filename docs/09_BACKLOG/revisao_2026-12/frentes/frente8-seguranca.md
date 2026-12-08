FRENTE 8, segurança e dados pessoais. Revisão feita no commit d3b56db6, com leitura do banco de produção em 2026-12-07.

Observação de método: a conexão de consulta roda como `supabase_read_only_user`, que não tem permissão para `set role authenticated` nem para `set role anon`. Por isso não deu para simular os papéis. As provas abaixo vêm do texto real das policies e funções em produção (`pg_policies`, `pg_get_functiondef`) e de contagens. Nenhum dado pessoal foi exibido.

- id: X-01
  camada: seguranca
  gravidade: crítico
  titulo: Comandas arquivadas de um estabelecimento podem ser lidas por qualquer outro
  prova: em produção, `comandas_arquivadas` tem só duas policies. A de leitura é `comandas_arquivadas_leitura` (SELECT, PERMISSIVE, `auth.role() = 'authenticated'`). A outra é `comandas_arquivadas_sem_delete`. Não existe policy RESTRICTIVE com `tenant_atual_id()`. Origem: supabase/migrations/20261217_integridade_do_historico.sql:127-129. Uma varredura de todas as tabelas com `tenant_id` achou esta como a única com policy permissiva sem filtro de estabelecimento. Hoje há 21 linhas do GastroMundi, com `dados` contendo a comanda inteira (itens, total, garçom, apelido e nota com endereço do delivery).
  impacto: qualquer funcionário logado da Casa Coffee (ou de qualquer cliente novo) consegue baixar o histórico de comandas canceladas ou fechadas do GastroMundi, com nome de cliente e endereço de entrega.
  correcao: criar a policy RESTRICTIVE `comandas_arquivadas_tenant_isolation` (ALL, `tenant_id = tenant_atual_id()`) e incluir a tabela no guarda de isolamento da suíte.
  esforco: pequeno
  depende_de:

- id: X-02
  camada: seguranca
  gravidade: crítico
  titulo: A conferência da senha de gerente ou admin não tem limite de tentativas, e qualquer garçom consegue adivinhá-la por força bruta
  prova: a `verificar_senha_admin(p_password, p_username)` em produção é STABLE e não usa nenhum contador. Com `p_username` nulo, ela testa a senha contra todos os admins e gerentes ativos do estabelecimento. O EXECUTE é liberado para `authenticated`. O repositório tem outra versão, VOLATILE e com o contador `senha_admin_tentativas` (supabase/migrations/20260802_leva16_hardening_rpcs.sql:203-290). A tabela existe em produção, mas a função foi sobrescrita fora do repositório.
  impacto: um garçom ou caixa, com o próprio login, chama a RPC em laço até achar a senha do gerente ou do admin. Depois disso entra como eles e faz tudo o que o cargo permite (cancelar, ver financeiro, mexer em usuários).
  correcao: reaplicar a versão com limite de tentativas da 20260802 e conferir em produção. Vale também tirar a forma sem `p_username`, que compara contra todos de uma vez.
  esforco: pequeno
  depende_de: X-16

- id: X-03
  camada: seguranca
  gravidade: crítico
  titulo: Uma função pública responde, sem login, se a senha de qualquer e-mail está certa, e a trava não segura quem insiste
  prova: em produção existe `registrar_tentativa_login(p_email, p_senha)`, SECURITY DEFINER e executável por `anon`. Ela não aparece em nenhuma migration. A função compara `crypt(p_senha, encrypted_password)` de `auth.users` ANTES de olhar o bloqueio. Com a senha certa, devolve `pode_tentar: true` e zera o contador. Durante o bloqueio, a senha errada devolve `pode_tentar: false` sem aumentar a punição. Em resumo, durante o bloqueio a resposta diz se a senha está certa ou errada, e não há limite de chamadas.
  impacto: quem tiver o e-mail de acesso (formato `usuario@slug.local`, fácil de deduzir) testa senhas à vontade pela API pública. O limite de tentativas do Supabase Auth não vale para essa chamada. Funciona contra qualquer conta, inclusive a do Console (`@console.local`).
  correcao: apagar a função (o front não a usa, só `src/types/database.ts`) ou, no mínimo, revogar o EXECUTE de `anon` e `authenticated`.
  esforco: pequeno
  depende_de: X-16

- id: X-04
  camada: seguranca
  gravidade: crítico
  titulo: Desativar um funcionário não corta o acesso dele ao banco
  prova: o `custom_access_token_hook` lê `role` e `tenant_id` de `users` sem olhar `active`. Nenhuma policy nem `tenant_atual_id()` confere `active`. O `active = true` só é filtrado no front (src/features/sessao/dados/usuarios.js:10). O manage-user não tem ação de bloquear a conta (`ban`).
  impacto: um funcionário desligado continua com a sessão aberta funcionando, e o token continua sendo renovado. Ele também pode entrar de novo pela API com a mesma senha e ler ou gravar tudo o que o cargo permitia.
  correcao: fazer o hook (ou o `tenant_atual_id()`) devolver o estabelecimento nulo quando `active` for falso, e bloquear a conta no Auth (`ban_duration`) quando o funcionário for desativado.
  esforco: médio
  depende_de:

- id: X-05
  camada: seguranca
  gravidade: importante
  titulo: Excluir um funcionário apaga o cadastro, mas deixa a conta de acesso viva
  prova: src/features/configuracoes/desktop/UsuariosTab.jsx:129-135 apaga a linha de `users` primeiro e só depois chama o manage-user com `delete`. O `alvoDoMesmoTenant` (supabase/functions/manage-user/index.ts:180) procura essa linha pelo `auth_id`, não acha e responde 404. Resultado: a conta do Auth nunca é removida. Em produção há 5 contas do Auth sem cadastro em `users`.
  impacto: toda exclusão termina com erro na tela e com uma conta de acesso órfã. O mesmo usuário não pode ser recriado. Hoje a órfã não vê dados, porque o estabelecimento fica nulo, mas é uma credencial viva sem dono.
  correcao: inverter a ordem (apagar a conta no Auth primeiro, com a linha ainda existindo) ou fazer a função de borda apagar as duas coisas na mesma chamada.
  esforco: pequeno
  depende_de:

- id: X-06
  camada: seguranca
  gravidade: importante
  titulo: Um estabelecimento novo pode registrar o endereço "pautas" e passar a ler as pautas privadas dos sócios da Kora
  prova: `eh_socio_pautas()` libera qualquer token cujo e-mail termine em `@pautas.local`. `slug_reservado` não inclui "pautas" (migration 20260803_reservar_slug_console.sql:36) e hoje nenhum tenant usa esse slug. O namespace por slug está ativo em produção: os e-mails dos usuários são `@casacoffeecolab.local` e `@gastromundi.local`. O manage-user monta `${uname}@${slug}.local`.
  impacto: quem contratar pelo cadastro self-service com o endereço "pautas" cria funcionários com e-mail `@pautas.local` e lê as 9 pautas dos sócios.
  correcao: reservar "pautas" (e os outros subdomínios internos) no `slug_reservado` e trocar o `eh_socio_pautas` por uma lista explícita de `auth.uid()` em vez de terminação de e-mail.
  esforco: pequeno
  depende_de:

- id: X-07
  camada: seguranca
  gravidade: importante
  titulo: A trava de tentativas de login no servidor está quebrada, e a contagem voltou a ser só a do navegador
  prova: em produção, `login_tentativas` tem as colunas `email, falhas, janela_inicio, bloqueado_ate`. As funções `login_tentativas_estado` e `login_tentativas_falha` usam `WHERE chave = ...` (migration 20260927_login_tentativas_servidor.sql:70, 107 e 166). O `CREATE TABLE IF NOT EXISTS` não recriou a tabela que já existia. src/features/sessao/dados/loginTentativas.js trata o erro como "indisponível" e cai no localStorage.
  impacto: basta limpar o navegador para ganhar mais cinco tentativas. A proteção que a TD008 prometia não existe.
  correcao: alinhar tabela e funções (renomear a coluna ou recriar a tabela) e cobrir com um teste que chame a RPC de verdade.
  esforco: pequeno
  depende_de: X-03

- id: X-08
  camada: seguranca
  gravidade: importante
  titulo: O caixa pode alterar o valor de venda já fechada, e a senha de gerente só existe na tela
  prova: as policies `vendas_all_caixa_up`, `sales_all_caixa_up` e `venda_pagamentos_all_caixa_up` (ALL para caixa, gerente e admin) permitem UPDATE de qualquer coluna. Só o DELETE é bloqueado (`*_sem_delete`). Nenhum gatilho protege `vendas`, `sales` ou `venda_pagamentos`. A exigência da senha do gerente fica só no front.
  impacto: um operador de caixa, com o token dele, muda o total ou a forma de pagamento de uma venda passada sem deixar rastro no banco, e o fechamento passa a bater com o dinheiro desviado.
  correcao: tirar o UPDATE do caixa nessas tabelas, ou limitar a colunas de estado, e fazer correção e cancelamento por RPC que confere o papel e grava auditoria.
  esforco: médio
  depende_de:

- id: X-09
  camada: seguranca
  gravidade: importante
  titulo: O garçom lê o cadastro completo de clientes (CPF, telefone, endereço, nascimento)
  prova: a policy `clientes_select_auth` (SELECT para qualquer autenticado do estabelecimento) cobre as colunas `documento`, `telefone`, `endereco` e `data_nascimento`. Além disso, `criar_pedido_delivery` grava em `pending.note` o endereço da entrega e o nome do cliente. A tabela `pending` é legível por todos os papéis e é transmitida no canal geral `gm:<tenant>`, enquanto `delivery_pedidos` só é transmitido para o caixa.
  impacto: qualquer funcionário, inclusive o garçom no celular, exporta a base de clientes com dados pessoais, o que vai contra a minimização da LGPD.
  correcao: restringir a leitura de `clientes` ao caixa e acima, ou expor para o garçom uma visão só com nome, e tirar o endereço da nota do espelho em `pending`.
  esforco: médio
  depende_de:

- id: X-10
  camada: seguranca
  gravidade: menor
  titulo: O admin pode trocar `users.auth_id` e assim redefinir a senha de contas de fora do estabelecimento
  prova: a `users_update_admin` não restringe colunas, então o admin pode gravar `auth_id`. O manage-user `update_password` só confere se existe uma linha do mesmo tenant com aquele `auth_id` (index.ts:180-195). Uma conta do Auth sem cadastro em `users` (há 5, entre elas 3 de sócios `@pautas.local`) pode ser ligada a uma linha do estabelecimento do admin e ter a senha trocada.
  impacto: o admin toma uma conta de fora, desde que saiba o UUID dela, o que hoje é difícil.
  correcao: bloquear a alteração de `auth_id` pelo cliente (gatilho ou privilégio de coluna) e, no manage-user, conferir que a conta tem o e-mail do namespace do estabelecimento.
  esforco: pequeno
  depende_de: X-05

- id: X-11
  camada: seguranca
  gravidade: menor
  titulo: Qualquer papel, inclusive o garçom, liga a contingência fiscal, avança a numeração da NFC-e e grava em `nfce_emitidas`
  prova: `set_contingencia_fiscal(p_ativa)` e `proximo_numero_nfce(p_tenant_id)` não conferem o papel. As policies `nfce_emitidas_insert` e `nfce_emitidas_update` só exigem `tenant_id = tenant_atual_id()`.
  impacto: um funcionário sem função fiscal gera buraco na numeração, que depois exige inutilização, ou marca nota com estado falso.
  correcao: exigir caixa ou acima nas duas RPCs e deixar a escrita em `nfce_emitidas` só para a função de borda (service role).
  esforco: pequeno
  depende_de:

- id: X-12
  camada: seguranca
  gravidade: menor
  titulo: O registro de atividade aceita autor falso, e qualquer papel edita ou apaga feedbacks
  prova: a `oplogs_insert_auth` só exige estar autenticado, e `operator_id` vem do cliente. A `feedbacks_equipe` é ALL para qualquer autenticado, inclusive os campos de triagem e decisão.
  impacto: a auditoria pode ser forjada em nome de outro funcionário, e um garçom apaga a reclamação de um cliente.
  correcao: preencher `operator_id` no servidor (default a partir de `auth.uid()`, conferido no WITH CHECK) e limitar UPDATE e DELETE de feedbacks à gerência.
  esforco: pequeno
  depende_de:

- id: X-13
  camada: seguranca
  gravidade: menor
  titulo: Duas RPCs aceitam o id de outro estabelecimento e respondem
  prova: `assinatura_ativa(p_tenant_id)` e `tenant_tem_modulo(p_tenant_id, p_modulo)` são SECURITY DEFINER, executáveis por `authenticated` e não comparam o id com `tenant_atual_id()`.
  impacto: um estabelecimento descobre se outro está com a assinatura em dia e quais módulos contratou.
  correcao: revogar do `authenticated` e deixar só as versões `*_atual_*`.
  esforco: pequeno
  depende_de:

- id: X-14
  camada: seguranca
  gravidade: menor
  titulo: O pedido público de delivery cria cliente e mexe em cadastro existente só pelo telefone digitado
  prova: `criar_pedido_delivery` insere em `clientes` e preenche `data_nascimento` de um cliente existente que case pelo telefone. O limite de pedidos (`delivery_rate_limit_check`) é por telefone: 3 pedidos a cada 2 minutos.
  impacto: um visitante anônimo enche a cozinha e o cadastro com pedidos falsos trocando o número, e grava data de nascimento no cadastro de uma pessoa real.
  correcao: somar um limite por aparelho e por estabelecimento por minuto, e não alterar cadastro existente a partir da vitrine.
  esforco: pequeno
  depende_de:

- id: X-15
  camada: seguranca
  gravidade: menor
  titulo: 18 tabelas com `tenant_id` não têm a policy RESTRICTIVE de isolamento que o CLAUDE.md exige
  prova: a varredura em `pg_policies` mostra sem isolamento RESTRICTIVE: users, nfce_emitidas, nfce_inutilizacoes, tenant_fiscal_config, tenant_certificado_fiscal, role_permissions, ia_uso, assinaturas, assinaturas_pagamentos, tenant_addons, cadastros_self_service, solicitacoes_conta, entre outras. Hoje cada policy permissiva filtra pelo estabelecimento, com exceção da X-01.
  impacto: a próxima policy permissiva escrita sem filtro vaza na hora, como aconteceu na X-01.
  correcao: adicionar a RESTRICTIVE nas tabelas com acesso do cliente e um teste que reprove tabela com `tenant_id` sem ela.
  esforco: médio
  depende_de: X-01

- id: X-16
  camada: seguranca
  gravidade: menor
  titulo: Funções de segurança em produção diferem do repositório
  prova: `registrar_tentativa_login` existe só em produção. A `verificar_senha_admin` de produção não é a da última migration (20260802).
  impacto: correções de segurança registradas no repositório não estão valendo, e ninguém percebe.
  correcao: comparar `pg_get_functiondef` de produção com as migrations (frente 1) e criar um guarda periódico de divergência.
  esforco: médio
  depende_de:

- id: X-17
  camada: seguranca
  gravidade: menor
  titulo: Detalhes de endurecimento em contas e arquivos
  prova: o hook dá `gastro_role = 'garcom'` a qualquer conta sem cadastro (`COALESCE(user_role,'garcom')`). O manage-user `update_password` não valida o tamanho mínimo da senha, que só é validado no `create`. O bucket `delivery-fotos` deixa qualquer papel enviar e apagar fotos. O bucket público `branding` não tem limite de tamanho nem de tipo.
  impacto: pequeno hoje, mas abre caminho para senha fraca e para mudança no cardápio feita por quem não devia.
  correcao: papel nulo para conta sem cadastro, validar `MIN_SENHA` também na troca e limitar a escrita de fotos à gerência.
  esforco: pequeno
  depende_de:

O que está bom e não precisa mexer:
- Credenciais fiscais (certificado, senha, CSC) estão no Vault (2 segredos). As colunas guardam só ids, e as funções `fiscal_*` não são executáveis por `anon` nem por `authenticated`.
- O front só expõe URL, chave anon, DSN do Sentry e flags. Nenhum segredo em `import.meta.env`, e nada de token no localStorage além da sessão.
- O Sentry está com a coleta toda desligada e o `scrubLGPD` mascara PII nas mensagens.
- Promover alguém a `plataforma` é barrado pela constraint `users_tenant_por_papel`, e as RPCs do Console usam `is_super_admin() IS NOT TRUE`.
- As funções de borda conferem papel, `active` e estabelecimento no servidor, e não tiram o tenant do corpo da requisição.
- O tempo real por transmissão filtra o canal por estabelecimento e por papel (`:caixa`, `:gestao`).
- O cardápio público, `meus_pedidos_delivery` e o feedback do cliente expõem o mínimo (sem telefone) e amarram o pedido ao estabelecimento.
- O cadastro self-service exige confirmação de e-mail, e os formulários públicos de lead e solicitação têm limite de envio.