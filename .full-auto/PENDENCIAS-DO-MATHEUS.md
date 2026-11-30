# Pendências do Matheus

(Preenchido ao longo da execução, em ordem de prioridade.)

## Site novo do kora.codes (decidido em 2026-11-30: Asaas, R$ 89,90, plano completo sem o Jarvas)
Feito: migrations 20261224 e 20261226 aplicadas em produção; o provedor Asaas está no código.

Falta, nesta ordem:
1. **Autorizar a publicação da função `cadastro-self-service`** e a gravação do segredo `PAGAMENTO_PROVEDOR=asaas`. A proteção do modo automático barrou as duas por não estarem na autorização das migrations.
2. **Conta no Asaas** (gratuita): asaas.com, criar conta da Kora, mandar os documentos.
3. **Chave da API:** no Asaas, Integrações, Chave de API. No Supabase, Edge Functions, Secrets: `ASAAS_API_KEY` com a chave (começa com `$aact_prod_`).
4. **Aviso de pagamento:** invente um token de 32 letras ou mais. No Supabase, segredo `ASAAS_WEBHOOK_TOKEN` com ele. No Asaas, Integrações, Webhooks, novo webhook de cobranças: URL `https://jgdvylwiuqgjtavffguc.supabase.co/functions/v1/cadastro-self-service/aviso`, token de autenticação igual, eventos de cobrança.
5. **Ligar a tela:** na Vercel, variável `VITE_PAGAMENTO_PROVEDOR=asaas` e novo deploy. Antes disso, `/comecar` avisa que a contratação pelo site abre em breve.
6. **Supabase Auth:** cadastro público (signup) ligado.
7. **`/criar-conta`** ainda mostra os planos antigos. Decidir se vira pacote único.

Teste antes de abrir: use uma chave do sandbox (`$aact_hmlg_`) no lugar da de produção, faça um cadastro inteiro, e troque pela de produção.
