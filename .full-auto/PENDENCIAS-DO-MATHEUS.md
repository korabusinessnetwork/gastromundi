# Pendências do Matheus

Atualizado na Onda 6 (2026-12-16). As pendências resolvidas das ondas anteriores estão em
`historico/2026-12-13-onda-5/PENDENCIAS-DO-MATHEUS.md`.

## A. Autorizar em produção (eu faço pelo token, com o seu ok)

Tudo grátis. Nada disso foi feito ainda.

| # | O que | Efeito para quem usa | Risco |
|---|---|---|---|
| A1 | Aplicar as migrations 20270123 (tipos de coluna) e 20270124 (regras de plano fora) | Nenhum: em produção já está assim; só deixa o vigia e o repositório juntos | Nenhum |
| A2 | Aplicar a 20270125 (16 vendas antigas do GastroMundi, R$ 1.272,70) | Os relatórios de julho e agosto passam a mostrar essas vendas | Grava em dado real; ensaiada em leitura, totais batendo |
| A3 | Aplicar a 20270126 (vigia avisa pelo Sentry) e ligar a extensão pg_net | Divergência nova no banco vira e-mail, depois de B4 e B5 | Liga uma extensão do Supabase |
| A4 | Aplicar a 20270127 (limite por aparelho e por origem na vitrine) | Quem faz muitos pedidos seguidos do mesmo aparelho ou da mesma rede espera alguns minutos | Muda o freio de pedidos; números folgados |
| A5 | Publicar as funções `manage-user` e `provisionar-estabelecimento` | Senha nova de funcionário e de estabelecimento passa a exigir 8 caracteres também no servidor | Nenhum para quem já tem senha |
| A6 | Mudar o mínimo de senha do login do Supabase de 6 para 8 | Mesmo efeito de A5 no cadastro pelo site | Nenhum para quem já tem senha |
| A7 | Fechar a conexão direta ao banco (I-20): Network Restrictions só com o seu endereço, ou nenhum | Nenhum: o sistema só usa a API | Se você usa alguma ferramenta que conecta direto no banco (DBeaver, psql), ela passa a precisar do seu endereço na lista |

## B. No painel, grátis (só você consegue)

1. **Captcha no login e no cadastro (I-10).** O código já pede o token; sem a chave, nada muda. As
   duas chaves entram juntas, porque o captcha do Supabase vale para todo login:
   1. Cloudflare, Turnstile, "Add site": nome KORA, domínios kora.codes e os subdomínios dos
      estabelecimentos (ou o domínio raiz), modo "Managed".
   2. Vercel, Settings, Environment Variables: `VITE_TURNSTILE_SITE_KEY` com a chave pública (Site
      Key), em Production. Ainda não publique.
   3. Supabase, Authentication, Attack Protection: ligar captcha, provedor Turnstile, colar a chave
      secreta (Secret Key).
   4. Vercel: refazer o deploy de produção (Redeploy).
   5. Conferir: entrar como garçom, como admin e criar uma conta em /comecar. Se o login falhar com
      "Não conseguimos confirmar que você não é um robô", desligue o captcha no Supabase e me avise.
2. **Exigir testes passando antes da main (I-04).** GitHub, Settings, Branches, regra da main,
   "Require status checks to pass before merging", marcar "Lint, testes e build". Confirma quando um
   PR com teste quebrado não puder ser mesclado.
3. **Alerta do Sentry (I-07).** Sentry, Alerts, alerta de "novo problema" com aviso por e-mail. Vale
   para as falhas do servidor e, depois de A3 e B4, para o vigia do banco.
4. **DSN do Sentry no Vault, para o vigia avisar (6.5).** No Sentry, Settings, Projects, o projeto
   do site, Client Keys (DSN): copie o DSN. No Supabase, SQL Editor, rode
   `SELECT vault.create_secret('<DSN copiado>', 'vigia_sentry_dsn');`. Confirma com
   `SELECT name FROM vault.secrets WHERE name = 'vigia_sentry_dsn';` (uma linha). Pode ser feito
   antes ou depois de A3.
5. **E-mail próprio de confirmação de cadastro (I-09).** O e-mail de teste do Supabase manda 2 por
   hora. Conta grátis no Resend (3 mil por mês), depois Supabase, Authentication, SMTP Settings: host,
   usuário e senha do Resend.
6. **Token do Supabase desta sessão.** Supabase, Account, Access Tokens: apagar "Claude vigia" quando
   não precisar mais. Ele vale para a conta inteira.

## C. Custo, antes do primeiro cliente pagante (decisão sua)

| # | O que | Custo aproximado | Recomendação |
|---|---|---|---|
| C1 | Backup do banco (I-01): hoje não há nenhum | Supabase Pro, cerca de US$ 25 por mês, backup diário de 7 dias | Agora, antes de cobrar o primeiro cliente |
| C2 | Vercel Pro (I-12): o plano grátis proíbe uso comercial | Cerca de US$ 20 por mês | Junto com o primeiro cliente pagante |
| C3 | Banco separado para teste e prévia (I-05) | Grátis no plano grátis; cerca de US$ 10 por mês por projeto depois do Pro | Mais para frente |
| C4 | Assinatura de código do Kora Printer (P-13) | A partir de cerca de US$ 200 por ano | Mais para frente |

## D. Testes em aparelho de verdade

1. **Kora Garçom 1.2.0 e Kora Printer 1.7.0 (P-02 e P-19), num Android:** ligar um celular com o
   código e ver que ele aparece em Celulares dos garçons; tocar em Desligar e ver que ele para de
   mandar pedido; num computador novo, conferir que a janela pergunta "Liberar o sistema KORA neste
   computador?" com o endereço certo.
2. **Kora Printer num Windows:** impressora desligada aparece como offline e "A impressora não
   responde" (P-07); a primeira atualização depois da 1.7.0 abre normalmente, sem aviso de volta de
   versão (P-12).
3. **Depois de A4:** um pedido de verdade pela vitrine passa normalmente. Se puder, confira no SQL
   Editor `SELECT count(*) FROM delivery_origens;` maior que zero logo depois do pedido: é a prova de
   que a origem chega ao banco.

## E. Conferências que continuam valendo

- **Asaas:** os nomes de eventos e menus de `docs/05_FLUXOS/ativar-asaas.md` não foram conferidos na
  documentação atual do Asaas.
- **NFC-e:** os avisos "confirmar com a Sefaz-RS" do checklist continuam valendo.
