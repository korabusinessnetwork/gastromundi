# Ligar a cobrança pelo Asaas (runbook)

> Runbook operacional, escrito a partir do código em 2026-12-12 (revisão de
> 2026-12, item M-11). Regra de negócio: [`ASSINATURA.md`](../03_REGRAS_DE_NEGOCIO/ASSINATURA.md).
> Fluxo: [`billing-flow.md`](./billing-flow.md).
>
> **Abrir a venda online é decisão do dono.** O Asaas não tem mensalidade, mas
> cobra uma taxa por pagamento recebido (comparativo em
> `docs/09_BACKLOG/gateway_pagamento.md`). Este runbook só diz como ligar.
>
> Nenhuma chave, token ou endereço com segredo aparece aqui, nem deve aparecer em
> commit, log ou mensagem. Segredo vai só no painel do Supabase.

## O que é ligado

Duas Edge Functions falam com o Asaas pelo mesmo adaptador
(`supabase/functions/_shared/pagamento.ts`):

| Função | Para quê |
|--------|----------|
| `cadastro-self-service` | Cadastro pago pelo site (`/comecar`) **e** o aviso (webhook) do Asaas, na rota `/aviso` |
| `assinatura-recarga` | Recarga, renovação automática, cancelamento e devolução em Minha assinatura |

O aviso do Asaas chega **só** em `cadastro-self-service/aviso`, e de lá dá ou
tira os dias tanto do cadastro quanto da recarga. Sem o aviso cadastrado, a
recarga ainda funciona pelo botão "Já paguei", mas a renovação automática, o
estorno e a contestação não chegam ao sistema.

## Passo 1: banco

Conferir no banco real que estas migrations estão aplicadas, na ordem:

- `20261224_cadastro_self_service.sql`
- `20261226_plano_completo.sql`
- `20261229_assinatura_recarga.sql`
- `20270102_cadastro_periodo.sql`
- `20270103_estorno_assinatura.sql`
- `20270108_cobranca_pendente_unica.sql`

Sem elas as funções gravam em tabelas e chamam RPCs que não existem.

## Passo 2: segredos das funções

No painel do Supabase, Edge Functions, Secrets (valem para as duas funções):

| Nome | O que é | Observação |
|------|---------|------------|
| `PAGAMENTO_PROVEDOR` | `asaas` | Qualquer outro valor (ou vazio) deixa a venda fechada |
| `ASAAS_API_KEY` | Chave de API da conta Asaas | O ambiente sai do prefixo da chave: chave de sandbox vai para o sandbox, chave de produção vai para a produção. Chave com outro prefixo deixa a venda fechada |
| `ASAAS_WEBHOOK_TOKEN` | Token que o Asaas manda em cada aviso | Inventado por nós, **com pelo menos 32 caracteres**; menor que isso, a venda fica fechada. O mesmo valor vai no painel do Asaas (passo 4) |
| `TENANT_ROOT_DOMAIN` | Domínio raiz da plataforma | Sem ele o **cadastro pelo site** fica fechado (o login por subdomínio precisa estar ligado). A recarga não depende dele |
| `ORIGENS_PERMITIDAS` | Origens que podem ler a resposta (CORS) | Opcional, ver `.env.example` |

`PAGAMENTO_AMBIENTE` só serve para o provedor de teste; com o Asaas não é usado.

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já existem
nas funções por padrão.

## Passo 3: publicar as duas funções

As duas verificam o login por conta própria, e o aviso do Asaas chega sem
login, por isso sobem sem a verificação automática de JWT:

```
supabase functions deploy cadastro-self-service --no-verify-jwt
supabase functions deploy assinatura-recarga --no-verify-jwt
```

## Passo 4: cadastrar o aviso no painel do Asaas

No painel do Asaas, em Integrações, Webhooks (o nome do menu pode mudar):

- **URL:** `https://<ref-do-projeto>.supabase.co/functions/v1/cadastro-self-service/aviso`
  (troque `<ref-do-projeto>` pela referência do projeto Supabase; a URL não
  leva segredo).
- **Token de autenticação:** o mesmo valor de `ASAAS_WEBHOOK_TOKEN`. O Asaas
  manda esse token no cabeçalho `asaas-access-token`, e a função recusa em
  silêncio o aviso que não traz o token certo.
- **Eventos:** os de **cobrança** (pagamento). A função não filtra pelo tipo
  do evento: ela lê só qual cobrança mudou e consulta a situação de novo no
  Asaas. Precisam estar ligados pelo menos os de pagamento confirmado, pagamento
  recebido, estorno e contestação (chargeback). Conferir os nomes exatos no
  painel, que o código não fixa.
- Se a função responder erro (por exemplo, o crédito falhou), ela devolve 500
  para o Asaas mandar o aviso de novo. Repetir é seguro: o mesmo pagamento nunca
  é creditado duas vezes.

## Passo 5: abrir a tela

Na Vercel, variável `VITE_PAGAMENTO_PROVEDOR`: preencher (por exemplo, `asaas`)
faz o `/comecar` mostrar o cadastro com pagamento; vazia, a tela diz que a
venda ainda não abriu. `teste` mostra o aviso de ambiente de teste. É só o que
a tela mostra: quem decide de verdade são os segredos do passo 2. A aba Minha
assinatura não lê essa variável; ela pergunta à função se a venda está aberta.

## Passo 6: teste no sandbox

Fazer tudo primeiro com uma chave de **sandbox** do Asaas, num projeto ou
ambiente que não seja a produção (regra da casa: sem teste contra produção).

1. Segredos do passo 2 com a chave de sandbox e um token de teste; aviso do
   passo 4 cadastrado na conta de sandbox, apontando para o projeto de teste.
2. Cadastro: em `/comecar`, criar uma conta, escolher 1 mês no Pix e pagar pela
   página do sandbox. Esperado: o estabelecimento nasce sozinho, com 30 dias.
3. Período: repetir com 3 meses e conferir o valor com desconto (R$ 242,73 com
   o preço atual) e o vencimento três meses à frente.
4. Recarga: entrar como admin do estabelecimento criado, abrir Configurações,
   Minha assinatura, comprar 1 mês no cartão. Esperado: renovação automática
   ligada e 1 mês somado.
5. Aviso: confirmar no painel do sandbox que o aviso foi entregue com sucesso
   (resposta 200).
6. Cancelamento com devolução: cancelar logo depois de pagar. Esperado: valor
   devolvido no sandbox e os dias daquele pagamento retirados.
7. Estorno pelo painel: estornar um pagamento direto no Asaas. Esperado: o
   aviso chega e os dias saem.
8. Gerente: entrar como gerente e conferir que ele paga, mas não vê o botão de
   cancelar.

Passou tudo, trocar a chave pela de produção, o token por um novo e o aviso
para a conta de produção, e publicar de novo se mudou algum código.

## Desligar

Apagar `PAGAMENTO_PROVEDOR` (ou trocar por vazio) fecha a venda nas duas
funções na hora: nada novo é cobrado. Pagamentos já criados no Asaas continuam
lá; para parar renovações automáticas, cancelar no painel do Asaas.

## Pontos em aberto

- Os nomes dos eventos e do menu no painel do Asaas não foram conferidos contra
  a documentação atual do Asaas nesta revisão; conferir na hora de cadastrar.
- Débito na recarga vai como cobrança "a escolher": a página do Asaas mostra as
  formas que a conta tiver liberadas. Conferir no sandbox quais aparecem.
