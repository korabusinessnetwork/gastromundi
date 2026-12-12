# Assinatura do KORA (o que o estabelecimento paga à Kora)

> Regra de negócio da **mensalidade do sistema**, escrita a partir do código em
> 2026-12-12 (revisão de 2026-12, frente 9, item M-03). Não confundir com o
> módulo Financeiro (`FINANCEIRO.md`), que cuida do dinheiro do negócio do
> cliente. O fluxo passo a passo está em
> [`docs/05_FLUXOS/billing-flow.md`](../05_FLUXOS/billing-flow.md); como ligar o
> gateway, em [`docs/05_FLUXOS/ativar-asaas.md`](../05_FLUXOS/ativar-asaas.md).

## Objetivo

Dizer, num lugar só, o que foi prometido ao cliente sobre preço, período,
formas de pagamento, renovação, bloqueio, cancelamento, devolução e estorno, para
que suporte, dono e quem mexe no código respondam a mesma coisa.

## Contexto

O KORA é vendido como **um pacote único** (decisão 040), pelo site
(`kora.codes/comecar`) ou pela própria tela do estabelecimento
(Configurações, aba "Minha assinatura"). A cobrança é feita pelo gateway
**Asaas**, por adaptador (`supabase/functions/_shared/pagamento.ts`). O banco
guarda o vencimento e decide sozinho se o estabelecimento pode operar.

Peças no código:

| Peça | Onde mora |
|------|-----------|
| Preço, itens do pacote, períodos e descontos | `supabase/functions/_shared/pacoteKora.js` (o front lê por `src/features/cadastro/regras/pacote.js`) |
| Cadastro com pagamento pelo site e aviso do gateway | Edge Function `cadastro-self-service` (rota `/aviso` para o webhook) |
| Recarga, cancelamento e devolução em Minha assinatura | Edge Function `assinatura-recarga` |
| Regras puras de recarga, crédito e prazo de devolução | `supabase/functions/_shared/assinaturaRecarga.ts` |
| Dar e tirar os dias conforme o gateway | `supabase/functions/_shared/creditoRecarga.ts` |
| Vencimento, carência e bloqueio | tabela `assinaturas`, funções `calcular_status_assinatura` e `assinatura_ativa` |
| Créditos por pagamento do gateway | tabela `assinatura_creditos` (migrations 20261229 e 20270103) |
| Histórico mês a mês | tabela `assinaturas_pagamentos` |

## Regras gerais

### Preço e pacote

- **Fonte única do preço:** `PACOTE_KORA.precoMensal` em
  `supabase/functions/_shared/pacoteKora.js`. Hoje R$ 89,90 por mês (decisão do
  dono de 2026-11-30). Trocar o preço é mudar essa constante e nada mais: a
  página de venda, o `/comecar`, a recarga e as Edge Functions leem dela.
- O pacote (`kora-completo`) cria o estabelecimento no plano `completo`
  (migration 20261226), com todos os módulos menos o Jarvas, que gera custo de
  IA por cliente e fica à parte. A nota fiscal (NFC-e) está dentro do pacote.

### Períodos e descontos

Decisão do dono de 2026-12-05, em `PERIODOS_ASSINATURA`:

| Período | Desconto | Valor com R$ 89,90 |
|---------|----------|--------------------|
| 1 mês | 0% | R$ 89,90 |
| 3 meses | 10% | R$ 242,73 |
| 6 meses | 20% | R$ 431,52 |
| 1 ano | 40% | R$ 647,28 |

O valor é calculado em centavos inteiros por `precoDoPeriodoCentavos`
(mensalidade vezes meses, menos o desconto, arredondado ao centavo). Os
períodos de 3, 6 e 12 meses são **uma cobrança só**, paga à vista, sem
renovação.

### Formas de pagamento e recorrência

As formas **não são as mesmas** na entrada e na renovação:

| Onde | Formas aceitas | O que renova sozinho |
|------|----------------|----------------------|
| Cadastro pelo site (`/comecar`) | Pix, cartão de crédito, boleto | **1 mês em qualquer forma** vira assinatura mensal no Asaas: no cartão é cobrado sozinho, no Pix e no boleto chega uma cobrança nova todo mês |
| Recarga em Minha assinatura | Pix, cartão de crédito, débito | **Só 1 mês no cartão de crédito** vira assinatura recorrente. Pix e débito são sempre cobrança avulsa |

Detalhes que o código mostra:

- No cadastro, débito não entra de propósito: o comentário de
  `src/pages/apex/comecar/EtapaPagamento.jsx` e o tipo `FormaPagamento` de
  `pagamento.ts` dizem que o Asaas não cobra assinatura mensal no débito.
- Na recarga, "débito" é uma cobrança com forma "a escolher" no Asaas
  (`billingType: UNDEFINED`): a pessoa paga na página do Asaas, que mostra as
  formas que a conta da Kora tiver liberadas. Na prática, a página pode
  oferecer outras formas além do débito.
- A recarga recusa boleto (`FORMAS_RECARGA` e o teste
  `src/features/assinatura/regras/recarga.test.js`). Não achei no código nem nas
  decisões o motivo de o boleto ficar de fora da recarga; o pedido do dono de
  2026-12-05, citado na migration 20261229, fala só em "Pix, cartão ou débito".

> **Ponto em aberto para o dono (M-10).** A diferença do débito parece
> intencional (limite do Asaas para assinatura). A do boleto não tem motivo
> registrado: quem entrou pagando boleto no site não encontra boleto na
> renovação. Decidir entre (a) aceitar boleto também na recarga, ou
> (b) manter sem boleto e explicar isso na tela de Minha assinatura. Até a
> decisão, a regra vigente é a da tabela acima.

### Quanto tempo cada pagamento dá

- **Primeiro pagamento do cadastro:** 1 mês vale 30 dias a partir do dia em que
  o estabelecimento nasce (decisão 022); 3, 6 ou 12 meses valem os meses de
  calendário a partir desse dia (`concluir_cadastro_self_service`, migration
  20270103).
- **Recarga e mensalidades seguintes:** `creditar_assinatura` soma os meses a
  partir do **maior** entre o vencimento atual e hoje. Quem paga adiantado não
  perde dias; quem paga atrasado (ou bloqueado) começa a contar de hoje.
- Na assinatura recorrente (do cadastro ou da recarga), cada pagamento
  confirmado dá 1 mês. O primeiro pagamento do cadastro não soma de novo, porque
  já foi o que criou o estabelecimento.
- Pagamento menor que o valor da cobrança (por exemplo, editado no painel do
  Asaas) **não dá dias** e fica para conferência (`decidirCredito`).
- O mesmo pagamento nunca é creditado duas vezes (chave única de provedor e
  pagamento em `assinatura_creditos`).
- Quem diz que pagou é sempre o gateway, consultado pelo servidor. O navegador
  e o corpo do aviso nunca decidem.

### Vencimento, carência e bloqueio

- **Carência: 3 dias** (`carencia_dias DEFAULT 3` em `assinaturas`, decisão
  024). A situação é calculada na hora por `calcular_status_assinatura`:
  - até o vencimento: **ativo**;
  - até 3 dias depois: **carência**, o sistema funciona e gerente e admin veem
    o aviso no topo (`AssinaturaBanner`);
  - depois disso: **bloqueado**.
- O bloqueio é **total** (decisão 024) e mora no banco: as policies
  RESTRICTIVE da migration 20260720 barram leitura e escrita de vendas,
  comandas, caixa, estoque, produtos, clientes, financeiro, configuração e
  mesas quando `assinatura_ativa` é falso. A tela cheia `AssinaturaBloqueada`
  é só o aviso por cima.
- Estabelecimento sem linha em `assinaturas` não é bloqueado (falta de
  configuração não é inadimplência).
- Status `cancelado` é manual e bloqueia sempre, mesmo com isenção.

### O que o estabelecimento bloqueado consegue fazer (M-09)

Comportamento de hoje, conferido no código:

- Qualquer rota protegida mostra a tela "Sua mensalidade está atrasada"
  (`src/routes/PrivateRoute.jsx` com `src/components/desktop/AssinaturaBloqueada.jsx`),
  inclusive Configurações. **A aba Minha assinatura, onde fica a recarga, não
  abre.**
- A tela oferece três saídas: "Falar com o suporte" (só quando
  `VITE_CONTATO_URL` está preenchida), "Já paguei, verificar de novo" (recarrega
  a página; não consulta o gateway) e "Sair".
- O estabelecimento **volta sozinho** quando um pagamento chega por fora da
  tela: a próxima cobrança de uma assinatura recorrente que já existia, ou um
  link de Pix ou débito aberto antes do bloqueio, pago depois. O aviso do Asaas
  dá os dias e o vencimento passa a contar de hoje.
- Fora isso, quem está bloqueado depende do suporte: a Kora confirma a
  renovação manual no Console (abaixo).
- A Edge Function `assinatura-recarga` não confere se o estabelecimento está
  bloqueado; quem impede a recarga é só a tela, que não deixa chegar lá.

> **Ponto em aberto para o dono (M-09).** A decisão 024 fala em bloqueio total
> "sem exceção", e ela é de antes da venda pelo Asaas. Duas saídas:
> (a) registrar que o bloqueio deixa aberta a tela de pagamento (mudar
> `AssinaturaBloqueada` para oferecer a recarga ali mesmo, sem abrir o resto
> do sistema), ou (b) manter como está e registrar que a renovação de quem
> está bloqueado passa pelo suporte. Nada foi mudado no código enquanto o dono
> não decide.

### Renovação manual pelo Console (caminho da Kora)

- Só a plataforma confirma pagamento feito fora do gateway
  (`confirmar_renovacao_assinatura`, guardada por `is_super_admin()`, migration
  20260909). Uma confirmação por mês de competência.
- Essa confirmação soma **um ciclo** (`ciclo_dias`, 30 por padrão) ao
  vencimento atual, e não a partir de hoje. Para quem está vencido há mais de um
  ciclo, uma confirmação só pode não bastar para sair do bloqueio.
- A plataforma pode estornar uma confirmação lançada por engano
  (migration 20260913): a linha fica no histórico marcada como estornada e o
  vencimento volta um ciclo.

### Isenção (cortesia por prazo)

- Coluna `assinaturas.isento_ate` com `isencao_motivo`, gravadas só pela RPC
  `definir_isencao_tenant` (plataforma, `IS NOT TRUE` na guarda). A data não
  pode ser no passado nem passar de 5 anos, e o motivo é obrigatório. Isentar
  não mexe no vencimento.
- Enquanto `hoje <= isento_ate`, `assinatura_ativa` libera o estabelecimento
  sem olhar o vencimento. No dia seguinte ao fim, a régua normal volta sozinha.
  Status `cancelado` ganha da isenção.
- Essas definições vieram da produção para o repositório na migration
  20270111 (espelho da produção).

> **Ponto em aberto (técnico, para conferir).** Pelas migrations,
> `sincronizar_status_assinatura`, que dá o status que a tela usa, não olha
> `isento_ate`. Um estabelecimento isento com vencimento antigo pode operar no
> banco e mesmo assim ver a tela de bloqueio. Também não achei tela no `src/`
> que chame `definir_isencao_tenant`. Vale conferir no banco real antes de
> conceder isenção.

Outra coisa que o Console chama de cortesia é **mensalidade zero**
(`DefinirMensalidadeModal`): ela tira o estabelecimento da receita mensal, mas
não mexe no vencimento nem na isenção.

## Permissões

| Ação | Quem pode | Onde é conferido |
|------|-----------|------------------|
| Ver a aba Minha assinatura | `admin` e `gerente` | `ConfiguracoesView.jsx` |
| Pagar, recarregar, "Já paguei" | `admin` e `gerente` do próprio estabelecimento | `assinatura-recarga`, perfil lido no servidor |
| Desligar a renovação automática | só `admin` | `assinatura-recarga`, ação `cancelar_renovacao` |
| Cancelar a assinatura (com ou sem devolução) | só `admin` | `assinatura-recarga`, ação `cancelar` |
| Confirmar ou estornar pagamento manual, isentar | só a plataforma | RPCs guardadas por `is_super_admin()` |

Nos textos de tela o `admin` aparece como "dono" ("Só o dono pode cancelar a
assinatura"). No banco e nas funções o papel é `admin`.

## Cancelamento, devolução e estorno

Pedido do dono de 2026-12-06 (`assinaturaRecarga.ts` e
`assinatura-recarga/index.ts`).

- **Até 7 dias úteis depois do pagamento**, cancelar devolve o dinheiro pelo
  gateway e tira os dias daquele pagamento. Dia útil é de segunda a sexta, no
  calendário de Brasília; **feriado conta como dia útil** (o código não tem
  calendário de feriados).
- **Depois disso**, cancelar só desliga a renovação: nenhuma cobrança nova é
  feita e o sistema funciona até o fim do que já foi pago, sem devolução.
- Ao cancelar, o servidor também: desliga toda renovação automática (a da
  recarga e a mensalidade do cadastro pelo site) e cancela cobranças ainda em
  aberto, para que não deem dias depois.
- Uma devolução recusada pelo gateway não trava as outras; a tela diz quanto
  não foi devolvido.
- Cancelar **não** grava o status `cancelado` na assinatura: o estabelecimento
  só para de pagar e vence no prazo normal.
- Só há devolução automática para pagamentos feitos pelo gateway ligado. A
  renovação manual do Console não entra nessa conta.
- **Estorno ou contestação no gateway** (feito no painel do Asaas, ou pedido
  pelo cliente ao banco): o aviso chega, o servidor consulta o pagamento e
  `estornar_credito_assinatura` tira exatamente os dias que ele deu, e marca as
  linhas do histórico como estornadas. Se a contestação for vencida e o
  pagamento voltar a "pago", os dias voltam.

## Auditoria

- Cada pagamento do gateway vira uma linha em `assinatura_creditos` (com
  quantos dias deu e se foi estornado) e uma linha por mês em
  `assinaturas_pagamentos`, ligada ao pagamento do gateway.
- Estorno nunca apaga: marca `estornado_em`, quem e o motivo.
- O CPF ou CNPJ de quem paga vai só para o Asaas; a recarga guarda apenas o id
  do cliente no gateway (`assinatura_clientes`). O cadastro pelo site guarda o
  documento em `cadastros_self_service` para reaproveitar na recarga.

## Exceções

- Sem gateway ligado, as duas funções respondem "venda fechada": nada é
  cobrado e a tela oferece falar com a Kora.
- Mesma escolha de recarga ainda em aberto há menos de 3 dias reaproveita a
  página de pagamento; outra escolha cancela a cobrança anterior.
- Já existindo renovação automática no cartão, uma segunda é recusada.

## Casos de uso

- UC01: visitante paga 1 mês no Pix pelo site e o estabelecimento nasce com 30 dias.
- UC02: gerente compra 6 meses no Pix em Minha assinatura, com 20% de desconto.
- UC03: dono liga a renovação no cartão e depois a desliga.
- UC04: dono cancela 3 dias úteis depois de pagar e recebe o dinheiro de volta.
- UC05: cliente contesta o cartão e os dias daquele pagamento saem.
- UC06: mensalidade vence, passam 3 dias e o sistema bloqueia.

## Critérios de aceite

- [x] Preço sai de um lugar só (`pacoteKora.js`).
- [x] Dias só entram com o gateway confirmando, no servidor.
- [x] Estorno no gateway tira os dias.
- [x] Só o admin cancela; admin e gerente pagam.
- [ ] Decidir a regra de boleto na recarga (M-10).
- [ ] Decidir se o bloqueado paga sozinho (M-09).
