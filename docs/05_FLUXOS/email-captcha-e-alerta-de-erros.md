# E-mail próprio, captcha e alerta de erros, tudo no plano grátis

Três proteções que o produto precisa antes de vender, sem pagar nada. O código das três já está
pronto e **desligado**: nada muda enquanto as chaves abaixo não forem cadastradas. Ligar cada uma é
decisão do dono, e cada passo diz como desligar se algo der errado.

| O quê | Para quê | Conta grátis | Limite grátis (consultado em 21/12/2026) |
|---|---|---|---|
| E-mail próprio | o cliente novo receber o e-mail de confirmação do cadastro | Resend | 3 mil e-mails por mês, 100 por dia, 3 domínios |
| Captcha | barrar robô no login e no cadastro | Cloudflare Turnstile | grátis, até 10 endereços por site |
| Alerta de erros | saber na hora quando algo quebra, no site e nas funções do servidor | Sentry Developer | 5 mil erros, 1 pessoa, aviso por e-mail |

Ordem sugerida: e-mail primeiro (sem ele o cadastro pelo site não fecha), depois o alerta de erros,
por último o captcha (é o único que pode travar o login se for ligado pela metade).

## 1. E-mail próprio pelo Resend

**Por que agora.** O servidor de e-mail que vem com o Supabase só entrega para quem é do time do
projeto no Supabase, e no máximo 2 por hora (documentação do Supabase, "Send emails with custom
SMTP"). Quem cria conta em `kora.codes/comecar` com o próprio e-mail fica esperando um e-mail de
confirmação que não chega. O modelo padrão também é em inglês.

**O que o código já tem.** O cadastro pede a confirmação e volta para `/comecar?confirmado=1`,
onde a tela diz "E-mail confirmado". O modelo do e-mail em português está em
`supabase/templates/confirmar-cadastro.html`. O app não manda nenhum outro e-mail: o Resend entra
pelo SMTP do Supabase, sem chave nenhuma no site.

1. **Conta.** Crie a conta grátis em resend.com com o e-mail da Kora.
2. **Domínio.** Domains, Add Domain, `envio.kora.codes`. O Resend recomenda um subdomínio só para
   envio, assim um problema de entrega não afeta o domínio principal.
3. **DNS.** O Resend mostra os registros (TXT para a assinatura DKIM, TXT e MX para o SPF). Copie e
   cole cada um, do jeito que aparece, no painel onde está o DNS de `kora.codes`. Se o DNS estiver
   na Cloudflare, deixe a nuvem cinza (sem proxy). Volte ao Resend e clique em Verify. Pode levar
   alguns minutos.
4. **DMARC (opcional, recomendado).** Depois de verificado, o Resend sugere um registro DMARC.
   Ele ajuda o e-mail a não cair no spam.
5. **Chave.** API Keys, Create API Key, permissão "Sending access", só o domínio
   `envio.kora.codes`. Copie a chave (ela aparece uma vez só).
6. **Supabase, SMTP.** Authentication, Emails, SMTP Settings, ligar "Enable custom SMTP":
   - Sender email: `nao-responda@envio.kora.codes`
   - Sender name: `KORA`
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: a chave do passo 5
7. **Supabase, limite.** Authentication, Rate Limits: com SMTP próprio o padrão passa a 30 e-mails
   por hora. Pode deixar assim; o teto que vale no grátis é o do Resend, 100 por dia.
8. **Supabase, modelo.** Authentication, Emails, Templates, "Confirm signup":
   - Subject: `Confirme seu e-mail para criar sua conta KORA`
   - Body: o conteúdo de `supabase/templates/confirmar-cadastro.html` a partir de `<!DOCTYPE html>`.
9. **Supabase, endereço de volta.** Authentication, URL Configuration, Redirect URLs: confira que
   `https://kora.codes/**` está na lista. Sem ele o link do e-mail cai na página inicial em vez de
   voltar ao cadastro.
10. **Teste.** Crie uma conta em `kora.codes/comecar` com um e-mail que não é do time do Supabase.
    O e-mail chega em português; o botão volta para o cadastro com "E-mail confirmado". No Resend,
    Emails mostra cada envio.

**Desligar.** Supabase, SMTP Settings, desligar "Enable custom SMTP". Volta o servidor de teste.

## 2. Alerta de erros pelo Sentry

**O que o código já tem.** O site manda os erros ao Sentry quando existe `VITE_SENTRY_DSN` e só em
produção, com e-mail, CPF, CNPJ e números longos raspados antes de sair (`src/lib/observabilidade.js`).
As funções do servidor fazem o mesmo com o segredo `SENTRY_DSN` (`supabase/functions/_shared/sentry.ts`).
O vigia do banco avisa pelo mesmo caminho quando o DSN está no Vault.

1. **Conta.** Crie a conta grátis em sentry.io (plano Developer) e um projeto do tipo React, por
   exemplo `kora-web`.
2. **DSN.** Settings, Projects, `kora-web`, Client Keys (DSN): copie o DSN. Ele é público por
   natureza; a proteção é a raspagem de dados pessoais, que já existe.
3. **Vercel.** Settings, Environment Variables: `VITE_SENTRY_DSN` com o DSN, em Production. Refaça o
   deploy de produção (Redeploy).
4. **Supabase, funções.** Edge Functions, Secrets: `SENTRY_DSN` com o mesmo DSN. Não precisa
   publicar as funções de novo.
5. **Supabase, vigia.** SQL Editor:
   `SELECT vault.create_secret('<DSN copiado>', 'vigia_sentry_dsn');`
6. **Alerta.** No Sentry, Alerts, Create Alert, Issues, "A new issue is created", ação "Send a
   notification to" o seu e-mail. Este é o alerta que avisa na hora.
7. **Teste.** Abra o site de produção; no Sentry, o projeto continua vazio até o primeiro erro, e o
   primeiro erro chega por e-mail.

Opcional, sem custo: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` e `SENTRY_PROJECT` na Vercel (só no build)
mostram a linha exata do código no erro. Sem eles tudo funciona, só com o código compactado.

**Desligar.** Apagar `VITE_SENTRY_DSN` na Vercel e redeploy; apagar `SENTRY_DSN` nos Secrets.

## 3. Captcha no login e no cadastro pelo Cloudflare Turnstile

**O que o código já tem.** Todo login e todo cadastro pedem um token novo ao Turnstile quando existe
`VITE_TURNSTILE_SITE_KEY` (`src/lib/captcha.js`). O desafio roda invisível e só aparece quando a
Cloudflare desconfia. A política de segurança do site (`vercel.json`) já libera o Turnstile.

O captcha do Supabase vale para **todo** login, por isso a ordem importa: o site passa a mandar o
token antes, e só depois o Supabase passa a exigir. Na ordem contrária, ninguém entra até o deploy
terminar.

1. **Conta.** Cloudflare (conta grátis), Turnstile, Add widget: nome `KORA`, hostname `kora.codes`
   (vale para todos os subdomínios dos estabelecimentos), modo Managed. Copie a Site Key e a Secret
   Key.
2. **Vercel.** `VITE_TURNSTILE_SITE_KEY` com a Site Key, em Production. Redeploy.
3. **Conferir que nada mudou.** Entre como garçom e como admin. Com o Supabase ainda sem captcha, o
   login segue igual.
4. **Supabase.** Authentication, Attack Protection, ligar "Enable Captcha protection", provedor
   Turnstile, colar a Secret Key.
5. **Teste.** Entrar como garçom, como admin, nas Pautas e criar uma conta em `/comecar`. Se aparecer
   "Não conseguimos confirmar que você não é um robô" para todo mundo, desligue o captcha no Supabase.

**Atenção, robô de importar cardápio.** O `bot/importador-cardapio` entra com e-mail e senha fora do
navegador e não consegue passar pelo captcha. Com o captcha ligado ele para de entrar; a importação
continua pelo próprio sistema. Os aparelhos do garçom (Android) abrem o site, então seguem
funcionando.

**Desligar.** Supabase, Attack Protection, desligar o captcha. O site pode ficar com a chave.
