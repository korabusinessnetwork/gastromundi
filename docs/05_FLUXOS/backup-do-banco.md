# Backup diário do banco, de graça

O plano grátis do Supabase não faz backup nenhum. Até assinar o Supabase Pro, uma
cópia do banco de produção sai todo dia pelo GitHub, trancada com uma chave que só o
dono tem. O roteiro está em `.github/workflows/backup-banco.yml`.

- **Quando:** todo dia às 03:17 de Brasília, e quando alguém aperta "Run workflow".
- **Onde fica:** na aba Actions do repositório, em cada execução de "Backup do banco",
  como arquivo `banco-AAAA-MM-DD-HHMM.tar.gz.age`. Cada cópia fica 30 dias.
- **O que tem dentro:** quatro arquivos, `roles.sql` (papéis), `schema.sql` (estrutura),
  `data.sql` (dados, inclusive os usuários do login) e `complemento.sql` (o que a
  ferramenta do Supabase deixa de fora: as regras das fotos e do tempo real, e as tarefas
  agendadas).
- **Custo:** zero. Actions e armazenamento são grátis em repositório público.

## Por que a cópia vai trancada

O repositório é público, e qualquer pessoa logada no GitHub consegue baixar os arquivos
de uma execução. A cópia tem dados de clientes e de estabelecimentos (LGPD), então ela
sai do GitHub já criptografada com o `age`, usando a chave **pública** do dono. Só a
chave **privada** abre, e ela nunca vai para o GitHub. Mesmo quem conseguir ler os
segredos do repositório não consegue abrir uma cópia.

Se a chave privada se perder, as cópias viram lixo. Guarde em dois lugares.

## Configurar (uma vez, feito pelo dono)

Os comandos estão numa linha só, para funcionar igual no Windows (PowerShell) e no Mac.

1. **Instalar o `age` no computador.** No Windows: `winget install --id FiloSottile.age`.
   No Mac: `brew install age`. Feche e abra o terminal depois.
2. **Criar o par de chaves:**
   ```
   age-keygen -o chave-backup-kora.txt
   ```
   O comando mostra a linha `Public key: age1...`. O arquivo `chave-backup-kora.txt` é a
   chave privada. Guarde no gerenciador de senhas e numa segunda cópia fora do
   computador. Nunca no repositório, nunca no Drive compartilhado, nunca numa conversa.
3. **Pegar o endereço do banco.** No painel do Supabase, botão **Connect**, opção
   **Session pooler** (não a "Direct connection", que não funciona nas máquinas do
   GitHub). Troque `[YOUR-PASSWORD]` pela senha do banco.
   - **Não sabe a senha?** Crie outra em Project Settings, Database, Reset database
     password. O sistema não usa essa senha para nada, então nada para.
   - **Use só letras e números.** Símbolo como `@`, `#`, `/` ou `%` quebra o endereço.
4. **Criar o ambiente no GitHub.** Em Settings, **Environments**, New environment, com o
   nome `backup`:
   - em **Deployment branches and tags**, escolha **Selected branches and tags** e
     acrescente só `main`;
   - em **Environment secrets**, `SUPABASE_DB_URL` com o endereço do passo 3;
   - em **Environment variables**, `BACKUP_CHAVE_PUBLICA` com a chave `age1...` do passo 2.

   Não cadastre em Secrets and variables, Actions: lá, um roteiro novo em qualquer branch
   consegue ler a senha, e ela abre o banco inteiro, de todos os estabelecimentos.
5. **Guardar as credenciais fiscais por fora.** O certificado digital, a senha dele e o CSC
   ficam no cofre do Supabase (Vault), e **a cópia não leva o cofre**. Guarde o arquivo do
   certificado e as senhas no gerenciador: num projeto novo, eles são cadastrados de novo.
6. **Testar:** aba Actions, "Backup do banco", **Run workflow**. Em poucos minutos a
   execução fica verde e mostra o arquivo em Artifacts. Depois, faça uma vez a
   restauração de teste abaixo. Cópia que nunca foi restaurada não é cópia.
7. **Garantir que o aviso de falha chega em você.** O GitHub manda o e-mail a quem criou o
   agendamento ou ligou por último. Na aba Actions, "Backup do banco", menu dos três
   pontos: **Disable workflow** e depois **Enable workflow**. Isso põe o aviso no seu nome.

O agendamento só começa depois que o roteiro está na `main`.

## Restaurar

Use num projeto **novo** do Supabase (o plano grátis permite dois). Restaurar por cima do
banco em uso apaga o que entrou depois da cópia.

1. Baixe o arquivo da execução escolhida (Actions, a execução, Artifacts). O GitHub
   entrega um `.zip` com o `.tar.gz.age` dentro. Baixe também, do repositório, os dois
   arquivos de `scripts/backup/`: `antes-de-restaurar.sql` e `conferir-restauracao.sql`.
   Deixe tudo na mesma pasta.
2. Abra a cópia:
   ```
   age --decrypt --identity chave-backup-kora.txt --output banco.tar.gz banco-AAAA-MM-DD-HHMM.tar.gz.age
   tar -xzf banco.tar.gz
   ```
3. Crie o projeto novo no Supabase, ligue a extensão `pg_cron` (Database, Extensions) e
   pegue o endereço dele (Connect, Session pooler).
4. Carregue tudo de uma vez (precisa do `psql`, que vem com o PostgreSQL):
   ```
   psql --single-transaction --variable ON_ERROR_STOP=1 --file antes-de-restaurar.sql --file roles.sql --file schema.sql --command "SET session_replication_role = replica" --file data.sql --dbname "<endereço do projeto novo>"
   ```
   Se der qualquer erro, nada é gravado (é uma transação só) e a mensagem diz onde parou.

   **Não pule o `antes-de-restaurar.sql`.** Ele não está na documentação do Supabase. Sem
   ele a restauração termina sem erro, e o banco novo nasce aberto: medido em 28/12/2026,
   o visitante passava a poder chamar 178 funções internas, no lugar de 24.
5. Refaça as regras das fotos, do tempo real e as tarefas agendadas:
   ```
   psql --variable ON_ERROR_STOP=1 --file complemento.sql --dbname "<endereço do projeto novo>"
   ```
6. **Confira.** O comando compara o banco novo com o retrato que o vigia guardou na própria
   cópia. A primeira lista tem de sair vazia (`0 rows`), e a segunda mostra quantos
   estabelecimentos, logins e vendas voltaram, e a data da última venda:
   ```
   psql --file conferir-restauracao.sql --dbname "<endereço do projeto novo>"
   ```
7. Faça à mão o que está na lista abaixo, antes de alguém usar.

### O que a cópia não leva

- **O gancho do login.** Em Authentication, Hooks, ligue o Customize Access Token com a
  função `public.custom_access_token_hook`. Sem ele ninguém consegue usar o sistema: o
  acesso sai sem dizer de qual estabelecimento a pessoa é.
- **O cofre (Vault):** certificado digital, CSC e o endereço do Sentry. São cadastrados de
  novo (passo 5 da configuração).
- **Arquivos do Storage** (logos, fotos do cardápio, o instalador da Ponte). A cópia leva
  só a lista deles, não os arquivos.
- **Edge Functions e os segredos delas** (Asaas, `TENANT_ROOT_DOMAIN`,
  `ORIGENS_PERMITIDAS` e os demais): publicar de novo a partir do repositório.
- **Configurações do login** (endereço do site, e-mail, Turnstile) e as chaves de API,
  que mudam: atualizar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` na hospedagem.

### Como isto foi conferido

Em 28/12/2026, com um banco de teste montado de todas as migrations do repositório e os
comandos exatos da ferramenta (versão 3.7.0): copiar, trancar, destrancar, restaurar num
banco com as permissões de fábrica do Supabase, complemento e conferência. Os dados das 96
tabelas e as permissões voltaram iguais, e a conferência saiu vazia. **Não foi testado num
projeto de verdade do Supabase**, onde quem restaura tem menos poder do que no teste: é o
que a restauração de teste do passo 6 da configuração prova.

## Limites que valem saber

- A cópia é diária: num desastre, perde-se o que entrou desde a última madrugada.
- O GitHub desliga agendamentos de repositório público depois de 60 dias sem nenhum
  commit. Com o ritmo atual do projeto isso não acontece, mas se parar, o GitHub avisa
  por e-mail e basta religar na aba Actions.
- Se a execução falhar (senha trocada, banco fora do ar), a execução fica vermelha e o
  GitHub manda e-mail (passo 7 da configuração). Uma cópia faltando não apaga as anteriores.
- Quando o Supabase Pro for assinado, o backup do próprio Supabase passa a existir. Este
  roteiro pode continuar como segunda cópia, fora do Supabase.
