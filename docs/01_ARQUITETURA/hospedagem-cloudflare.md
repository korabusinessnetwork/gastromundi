# Hospedagem na Cloudflare, plano grátis

**Situação em 21/12/2026:** a produção continua na Vercel. Este documento e os arquivos
`wrangler.jsonc` e `scripts/cloudflare/` deixam pronta a opção de publicar o Kora PDV na
Cloudflare sem pagar nada. Nada muda em produção até o dono fazer os passos abaixo.

## Por que

O plano grátis da Vercel (Hobby) proíbe uso comercial, e vender o sistema hospedado nele
quebra os termos (`capacidade-e-custos.md`). A Vercel Pro custa US$ 20 por mês. Na
Cloudflare, o contrato de serviço (Self-Serve Subscription Agreement) não limita o plano
grátis a uso pessoal ou não comercial.

Uma regra do contrato da Cloudflare importa para nós: site no plano grátis **não pode
coletar número de cartão de crédito**. Hoje o cartão é digitado na página do Asaas (o
link de pagamento), não no kora.codes, então está tudo certo. Enquanto estiver no plano
grátis, não colocar formulário de cartão dentro do sistema.

## Funciona sem mudar o código?

Sim. O Kora PDV é um site estático (React com Vite) que fala direto com o Supabase. Não há
rota de servidor nem função da Vercel no repositório: as funções de servidor são Edge
Functions do Supabase e continuam onde estão. O que foi preciso:

- **Cabeçalhos de segurança** (CSP, HSTS, bloqueio de frame) e de cache: a Vercel lê do
  `vercel.json`; a Cloudflare lê de um arquivo `_headers`. O build da Cloudflare gera o
  `_headers` a partir do `vercel.json` (`src/lib/cabecalhosCloudflare.js`, com teste), então
  existe uma fonte só.
- **App de uma página só:** o `"rewrites"` do `vercel.json` vira
  `not_found_handling: "single-page-application"` no `wrangler.jsonc`.
- **Endereço de teste:** `src/lib/tenantSlug.js` passou a tratar `*.workers.dev` e
  `*.pages.dev` como trata `*.vercel.app`, para o endereço de teste da Cloudflare não ser
  lido como subdomínio de estabelecimento.

## Pages ou Workers: Workers

A Cloudflare tem dois produtos para site: Pages e Workers com arquivos estáticos. Os dois
são grátis. **O Pages não serve para o Kora PDV**: a documentação diz que não aceita
domínio com curinga (`*.kora.codes`), e cada estabelecimento tem o seu subdomínio, criado
sozinho pelo cadastro do site. No Pages seria preciso cadastrar cada subdomínio à mão,
até 100 por projeto.

O Workers aceita o curinga por "rota" (`*.kora.codes/*`). E como o Kora PDV é só arquivo
estático, nenhuma requisição roda código: a documentação da Cloudflare diz que
requisição a arquivo estático é grátis e sem limite. O build automático do plano grátis
dá 3.000 minutos por mês, um build por vez; cada build do Kora PDV leva poucos minutos.

## O que o dono configura

### 1. Conta e projeto na Cloudflare

1. Criar a conta na Cloudflare (plano Free).
2. **Workers & Pages**, **Create**, importar um repositório do GitHub e escolher
   `korabusinessnetwork/gastromundi`.
3. Configurar o build:
   - **Build command:** `sh scripts/cloudflare/build.sh`
   - **Deploy command:** `npx wrangler deploy` (o padrão)
   - **Branch de produção:** `main`. Para gastar menos minutos de build, dá para deixar o
     build só na `main`.
4. Em **Settings**, **Build**, **Build variables and secrets**, cadastrar as mesmas
   variáveis que estão hoje na Vercel (Settings, Environment Variables, Production),
   copiando os valores de lá:

   | Variável | Tipo |
   |---|---|
   | `VITE_SUPABASE_URL` | variável |
   | `VITE_SUPABASE_ANON_KEY` | variável (é pública por natureza) |
   | `VITE_ROOT_DOMAIN` (`kora.codes`) | variável |
   | `VITE_TENANT_SLUG_FALLBACK`, `VITE_CONSOLE_SUBDOMAIN`, `VITE_PAUTAS_SUBDOMAIN` | variável, se existirem na Vercel |
   | `VITE_CONTATO_URL`, `VITE_TURNSTILE_SITE_KEY`, `VITE_PAGAMENTO_PROVEDOR` | variável, se existirem na Vercel |
   | `VITE_KORA_PRINTER_DOWNLOAD_URL`, `VITE_TEMPO_REAL_BROADCAST`, `VITE_PONTE_LOCAL_ATIVA` | variável, se existirem na Vercel |
   | `VITE_SENTRY_DSN` | variável |
   | `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | **segredo** |

   `VITE_APP_VERSION` pode ficar de fora: o script usa o commit publicado. Nunca cadastrar
   `VITE_TENANT_SLUG` nem `VITE_APEX_PREVIEW` em produção. São variáveis de **build**, não
   de execução: o Vite grava os valores no site na hora do build.
5. O build usa o Node do `.nvmrc` (22). Se o log mostrar outra versão, criar a variável
   `NODE_VERSION` com `22`.

### 2. Conferir no endereço de teste

Depois do primeiro build, a Cloudflare mostra um endereço
`kora-pdv.<sua-conta>.workers.dev`. Conferir que a página abre e que os cabeçalhos estão
lá (no navegador, F12, aba Rede, a resposta do documento traz `content-security-policy`).

O login completo nesse endereço não vai funcionar, e isso é esperado: o captcha
(Turnstile) e as Edge Functions só aceitam o kora.codes. O teste de verdade é depois da
troca de domínio.

### 3. Trocar o domínio (só com o ok do dono, e com calma)

Hoje o `kora.codes` e o `*.kora.codes` estão na Vercel, e o curinga na Vercel exige que o
DNS esteja com ela. Para ir para a Cloudflare, o DNS do domínio vai para a Cloudflare.

1. Na Cloudflare, **Add a domain**, `kora.codes`, plano Free. Ela copia os registros de DNS
   que encontrar.
2. **Antes de trocar qualquer coisa**, comparar a lista copiada com a lista atual (na Vercel
   e no registrador). Atenção a e-mail (MX, SPF, DKIM, DMARC) e a verificações (TXT de
   Google, Resend, Asaas). Registro de e-mail que ficar para trás para o e-mail do domínio.
3. Criar (ou trocar) dois registros **com a nuvem laranja (proxied)**: `AAAA` em `@` com
   valor `100::` e `AAAA` em `*` com valor `100::`. Eles não apontam para servidor nenhum;
   existem para a rota do Workers funcionar. O certificado grátis da Cloudflare cobre o
   `kora.codes` e o primeiro nível de subdomínio (`*.kora.codes`).
4. Ligar as rotas no projeto: descomentar o bloco `routes` no `wrangler.jsonc` (um PR) e
   esperar o build publicar. As rotas só passam a valer quando o DNS estiver na Cloudflare.
   Se o build recusar as rotas porque o domínio ainda não está ativo, faça o passo 5 e
   publique as rotas logo em seguida, num horário sem movimento: até elas entrarem, o
   domínio que já chegou na Cloudflare mostra erro.
5. No registrador onde o `kora.codes` foi comprado, trocar os servidores de nome (DNS) pelos
   dois que a Cloudflare mostrar. A troca leva de minutos a um dia para chegar a todo
   mundo. Durante esse tempo uns acessam pela Vercel e outros pela Cloudflare, os dois com o
   mesmo sistema, então ninguém fica fora do ar.
6. Testar o login em `gastromundi.kora.codes` e num segundo estabelecimento, o cadastro em
   `kora.codes/comecar` e o console.
7. Deixar a Vercel como está por uma semana. Depois, tirar o domínio do projeto da Vercel.

Não muda nada no Supabase: o endereço do site, as URLs de retorno do login e o
`ORIGENS_PERMITIDAS` das Edge Functions continuam `kora.codes`.

### Voltar atrás

Antes do passo 5, basta não seguir. Depois dele, voltar é trocar os servidores de nome de
novo para a Vercel, que leva o mesmo tempo de propagação. Por isso a semana com a Vercel
ainda ligada.

## Depois da troca

- A integração da Vercel pode ser desligada. O `vercel.json` continua no repositório
  porque é dele que sai o `_headers`.
- O aviso do `CLAUDE.md` sobre "push na main sobe produção" passa a valer para a Cloudflare
  do mesmo jeito: o build da `main` publica sozinho.

## Fontes conferidas em 21/12/2026

- [Pages, problemas conhecidos (sem domínio com curinga)](https://developers.cloudflare.com/pages/platform/known-issues/)
- [Workers, rotas com `*.dominio/*`](https://developers.cloudflare.com/workers/configuration/routing/routes/)
- [Workers, cobrança de arquivos estáticos (grátis e sem limite)](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations)
- [Workers, app de uma página só](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
- [Workers, arquivo `_headers`](https://developers.cloudflare.com/workers/static-assets/headers/)
- [Workers Builds, configuração e variáveis](https://developers.cloudflare.com/workers/ci-cd/builds/configuration)
- [Workers Builds, limites do plano grátis](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)
- [DNS com curinga e nuvem laranja em todos os planos](https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/)
- [Certificado grátis (Universal SSL)](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl)
- [Contrato de serviço da Cloudflare](https://www.cloudflare.com/terms-update/)
