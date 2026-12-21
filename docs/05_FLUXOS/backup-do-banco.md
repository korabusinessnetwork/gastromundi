# Backup diário do banco, de graça

O plano grátis do Supabase não faz backup nenhum. Até assinar o Supabase Pro, uma
cópia do banco de produção sai todo dia pelo GitHub, trancada com uma chave que só o
dono tem. O roteiro está em `.github/workflows/backup-banco.yml`.

- **Quando:** todo dia às 03:17 de Brasília, e quando alguém aperta "Run workflow".
- **Onde fica:** na aba Actions do repositório, em cada execução de "Backup do banco",
  como arquivo `banco-AAAA-MM-DD-HHMM.tar.gz.age`. Cada cópia fica 30 dias.
- **O que tem dentro:** três arquivos, `roles.sql` (papéis), `schema.sql` (estrutura) e
  `data.sql` (dados, inclusive os usuários do login).
- **Custo:** zero. Actions e armazenamento são grátis em repositório público.

## Por que a cópia vai trancada

O repositório é público, e qualquer pessoa logada no GitHub consegue baixar os arquivos
de uma execução. A cópia tem dados de clientes e de estabelecimentos (LGPD), então ela
sai do GitHub já criptografada com o `age`, usando a chave **pública** do dono. Só a
chave **privada** abre, e ela nunca vai para o GitHub. Mesmo quem conseguir ler os
segredos do repositório não consegue abrir uma cópia.

Se a chave privada se perder, as cópias viram lixo. Guarde em dois lugares.

## Configurar (uma vez, feito pelo dono)

1. **Instalar o `age` no computador.** No Windows: `winget install --id FiloSottile.age`.
   No Mac: `brew install age`. No Linux: `sudo apt install age`.
2. **Criar o par de chaves:**
   ```
   age-keygen -o chave-backup-kora.txt
   ```
   O comando mostra a linha `Public key: age1...`. O arquivo `chave-backup-kora.txt` é a
   chave privada. Guarde no gerenciador de senhas e numa segunda cópia fora do
   computador. Nunca no repositório, nunca no Drive compartilhado.
3. **Pegar o endereço do banco.** No painel do Supabase, botão **Connect**, opção
   **Session pooler** (não a "Direct connection", que não funciona nas máquinas do
   GitHub). Troque `[YOUR-PASSWORD]` pela senha do banco.
4. **Cadastrar no GitHub**, em Settings, Secrets and variables, Actions:
   - aba **Secrets**, novo segredo `SUPABASE_DB_URL` com o endereço do passo 3;
   - aba **Variables**, nova variável `BACKUP_CHAVE_PUBLICA` com a chave `age1...` do
     passo 2 (é pública, por isso fica em Variables).
5. **Guardar a chave do Vault do Supabase.** As credenciais fiscais (certificado, CSC)
   ficam no Vault, criptografadas com uma chave que fica fora do banco. A cópia leva só o
   texto criptografado. Para restaurar num projeto novo é preciso essa chave, e ela só sai
   do projeto antigo enquanto ele existir. Com um token pessoal do Supabase (Account,
   Access Tokens):
   ```
   curl "https://api.supabase.com/v1/projects/<ref-do-projeto>/pgsodium" \
     -H "Authorization: Bearer <token-pessoal>" \
     -o chave-vault-kora.json
   ```
   Guarde o arquivo `chave-vault-kora.json` junto da chave privada do backup, e apague o
   token depois.
6. **Testar:** aba Actions, "Backup do banco", **Run workflow**. Em poucos minutos a
   execução fica verde e mostra o arquivo em Artifacts. Depois, faça uma vez a
   restauração de teste abaixo.

O agendamento só começa depois que o roteiro está na `main`.

## Restaurar

Use num projeto **novo** do Supabase (o plano grátis permite dois). Restaurar por cima do
banco em uso apaga o que entrou depois da cópia.

1. Baixe o arquivo da execução escolhida (Actions, a execução, Artifacts). O GitHub
   entrega um `.zip` com o `.tar.gz.age` dentro.
2. Abra a cópia:
   ```
   age --decrypt --identity chave-backup-kora.txt --output banco.tar.gz banco-AAAA-MM-DD-HHMM.tar.gz.age
   tar -xzf banco.tar.gz
   ```
3. Crie o projeto novo no Supabase e pegue o endereço dele (Connect, Session pooler).
4. Carregue tudo de uma vez, que é o comando da documentação do Supabase (precisa do
   `psql`, que vem com o PostgreSQL):
   ```
   psql \
     --single-transaction \
     --variable ON_ERROR_STOP=1 \
     --file roles.sql \
     --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql \
     --dbname "<endereço do projeto novo>"
   ```
   Se der qualquer erro, nada é gravado (é uma transação só) e a mensagem diz onde parou.
5. Copie a chave do Vault guardada no passo 5 da configuração para o projeto novo:
   ```
   curl "https://api.supabase.com/v1/projects/<ref-do-projeto-novo>/pgsodium" \
     -H "Authorization: Bearer <token-pessoal>" \
     -X PUT --json @chave-vault-kora.json
   ```
   É o mesmo par de chamadas da documentação do Supabase, só que com a chave guardada
   num arquivo, porque o projeto antigo pode não existir mais na hora da restauração.

### O que a cópia não leva

Segundo a documentação do Supabase, estas coisas são refeitas à mão no projeto novo:

- **Arquivos do Storage** (logos, fotos do cardápio, o instalador da Ponte). A cópia leva
  só a lista deles, não os arquivos.
- **Edge Functions e os segredos delas** (Asaas, `TENANT_ROOT_DOMAIN`,
  `ORIGENS_PERMITIDAS` e os demais): publicar de novo a partir do repositório.
- **Configurações do login** (endereço do site, e-mail, Turnstile) e as chaves de API,
  que mudam: atualizar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` na hospedagem.
- **Tempo real:** religar as tabelas na publicação do Realtime.
- **Extensões fora do padrão:** ligar no painel antes de carregar.

## Limites que valem saber

- A cópia é diária: num desastre, perde-se o que entrou desde a última madrugada.
- O GitHub desliga agendamentos de repositório público depois de 60 dias sem nenhum
  commit. Com o ritmo atual do projeto isso não acontece, mas se parar, o GitHub avisa
  por e-mail e basta religar na aba Actions.
- Se a execução falhar (senha trocada, banco fora do ar), o GitHub manda e-mail e a
  execução fica vermelha. Uma cópia faltando não apaga as anteriores.
- Quando o Supabase Pro for assinado, o backup do próprio Supabase passa a existir. Este
  roteiro pode continuar como segunda cópia, fora do Supabase.
