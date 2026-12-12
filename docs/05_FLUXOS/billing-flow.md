# Fluxo de faturamento (assinatura do KORA)

> Reescrito em 2026-12-12 a partir do código (revisão de 2026-12, itens M-06 e
> M-07). A regra de negócio completa, com preço, períodos, formas, devolução e
> os pontos em aberto, está em
> [`docs/03_REGRAS_DE_NEGOCIO/ASSINATURA.md`](../03_REGRAS_DE_NEGOCIO/ASSINATURA.md).
> Como ligar o gateway: [`ativar-asaas.md`](./ativar-asaas.md).
>
> Não confundir com o módulo Financeiro (`docs/03_REGRAS_DE_NEGOCIO/FINANCEIRO.md`),
> que cuida das finanças do negócio do cliente.

## Resumo

- Um pacote único, R$ 89,90 por mês (`supabase/functions/_shared/pacoteKora.js`),
  com períodos de 1, 3, 6 e 12 meses (0, 10, 20 e 40% de desconto).
- Gateway: **Asaas**, por adaptador (`supabase/functions/_shared/pagamento.ts`).
  Sem gateway ligado, a venda online fica fechada e só a renovação manual da Kora
  funciona.
- Três caminhos de pagamento: o cadastro pelo site (`/comecar`), a recarga em
  Configurações, aba "Minha assinatura", e a renovação manual pelo Console.
- Carência de **3 dias** depois do vencimento; depois, bloqueio total no banco.
- **Admin e gerente pagam; só o admin cancela** ou desliga a renovação.

## Caminho 1: cadastro pelo site (`kora.codes/comecar`)

Edge Function `cadastro-self-service`. Detalhes em
[`cadastro-de-conta.md`](./cadastro-de-conta.md).

```
Visitante cria a conta, escolhe nome e endereço, escolhe período e forma
    (Pix, cartão de crédito ou boleto)
    |
    +-- ação "pagar": grava o cadastro, cria a cobrança no Asaas
    |       1 mês: assinatura mensal no Asaas (renova todo mês, em qualquer forma)
    |       3, 6 ou 12 meses: cobrança única, com desconto
    |
    +-- pessoa paga na página do Asaas
    |
    +-- aviso do Asaas (POST .../cadastro-self-service/aviso) ou "Já paguei" na tela
    |       o servidor consulta a cobrança no Asaas (nunca confia no aviso)
    |
    +-- paga: estabelecimento criado, responsável vira admin dele,
            vencimento = hoje + 30 dias (1 mês) ou + os meses pagos
```

As mensalidades seguintes da assinatura do cadastro chegam pelo mesmo aviso e
cada uma soma 1 mês (`creditarPagamento`).

## Caminho 2: recarga em Minha assinatura

Edge Function `assinatura-recarga`, tela `RecargaAssinatura.jsx` dentro de
`MinhaAssinaturaTab.jsx`. A aba aparece para `admin` e `gerente`.

```
Admin ou gerente escolhe período (1, 3, 6 ou 12 meses) e forma
    (Pix, cartão de crédito ou débito)
    |
    +-- primeira vez: pede o CPF ou CNPJ de quem paga (vai só para o Asaas),
    |   ou reaproveita o do cadastro pelo site
    |
    +-- ação "pagar": cria a cobrança
    |       1 mês no cartão: assinatura recorrente, cobrada todo mês até cancelar
    |       qualquer outra escolha: cobrança avulsa
    |       mesma escolha em aberto há menos de 3 dias: reaproveita a página
    |       outra escolha: cancela a cobrança anterior
    |
    +-- pessoa paga na página do Asaas
    |
    +-- aviso do Asaas ou "Já paguei" (ação "confirmar")
            creditar_assinatura soma os meses a partir do maior entre
            o vencimento atual e hoje
```

## Caminho 3: renovação manual pela Kora (Console)

Para pagamento feito fora do gateway. Só a plataforma confirma
(`confirmar_renovacao_assinatura`, guardada por `is_super_admin()`, migration
20260909), uma vez por mês de competência. Soma um ciclo (`ciclo_dias`, 30 por
padrão) ao vencimento atual. Lançamento errado é estornado pelo Console
(migration 20260913): fica no histórico marcado como estornado e o vencimento
volta um ciclo.

## Vencimento sem renovação

```
assinaturas.data_vencimento
    |
    +-- até o vencimento: ativo
    |
    +-- até 3 dias depois (carencia_dias DEFAULT 3): carência
    |       sistema funciona; gerente e admin veem o aviso no topo (AssinaturaBanner)
    |
    +-- depois: bloqueado
            policies RESTRICTIVE (migration 20260720) barram leitura e escrita
            das tabelas de operação quando assinatura_ativa() é falso
            tela cheia "Sua mensalidade está atrasada" (AssinaturaBloqueada)
            dados preservados
```

A situação é calculada na hora (`calcular_status_assinatura`), sem depender de
tarefa agendada. Isenção por prazo (`isento_ate`) libera no banco; ver
ASSINATURA.md.

**Quem está bloqueado não chega à tela de pagamento.** A tela de bloqueio
oferece só falar com o suporte, recarregar e sair. Ele volta sozinho quando um
pagamento chega pelo aviso do Asaas (renovação automática que já existia, ou
link aberto antes do bloqueio); fora isso, depende da renovação manual da Kora.
Isto é um ponto em aberto para o dono (M-09), descrito em ASSINATURA.md.

## Cancelamento

Só o `admin` (ação `cancelar` de `assinatura-recarga`).

```
Minha assinatura, "Cancelar a assinatura"
    |
    +-- a tela diz antes o que vai acontecer:
    |       pago há até 7 dias úteis: devolve o valor e tira os dias
    |       pago há mais tempo: só para de cobrar, funciona até o vencimento
    |
    +-- confirmação explícita ("Sim, cancelar" ou "Sim, cancelar e devolver")
    |
    +-- servidor: desliga toda renovação automática (recarga e cadastro),
            cancela cobranças em aberto, devolve pelo Asaas o que estiver
            dentro do prazo e chama estornar_credito_assinatura para tirar os dias
```

Dia útil é de segunda a sexta, em Brasília; feriado conta como dia útil.
Cancelar não grava status `cancelado`: o estabelecimento vence no prazo normal.

"Cancelar a renovação automática" (ação `cancelar_renovacao`) é a versão menor:
só encerra a assinatura recorrente no cartão. Também é só do `admin`.

## Estorno e contestação no gateway

Estorno feito no painel do Asaas, ou contestação do cartão pelo cliente, gera um
aviso. O servidor consulta o pagamento e, se ele estiver estornado ou em
contestação, `estornar_credito_assinatura` tira os dias que ele deu e marca o
histórico como estornado. Contestação vencida, com o pagamento de volta a
"pago", devolve os dias.

## Permissões

| Ação | Quem |
|------|------|
| Ver Minha assinatura, pagar, recarregar, "Já paguei" | `admin` e `gerente` |
| Cancelar a assinatura, desligar a renovação | só `admin` |
| Confirmar ou estornar pagamento manual, isentar | só a plataforma |

## Auditoria

- `assinatura_creditos`: um registro por pagamento do gateway, com os dias que
  deu e a data do estorno, se houver. Impede crédito duplicado.
- `assinaturas_pagamentos`: uma linha por mês pago, ligada ao pagamento do
  gateway; estorno marca a linha, nunca apaga.
- Dados de cartão nunca passam pelo KORA: a pessoa paga na página do Asaas.

## O que ainda não existe

- Aviso de vencimento por e-mail ou SMS (custo; hoje é só o banner no app).
- Troca de plano pelo próprio estabelecimento: o pacote é único, e mudar o
  plano de um estabelecimento é ação da plataforma no Console.
- Pagamento pela tela de bloqueio (depende da decisão M-09).
