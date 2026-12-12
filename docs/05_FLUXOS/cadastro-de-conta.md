# Cadastro de conta pelo site (kora.codes)

> Atualizado em 2026-12-12 a partir do código (revisão de 2026-12, item M-12).
> O site tem hoje **duas portas para quem ainda não é cliente**: `/criar-conta`,
> que é um **pedido** resolvido pela Kora, e `/comecar`, em que o cliente **paga
> e o estabelecimento nasce sozinho**. Regras de preço e cobrança em
> [`ASSINATURA.md`](../03_REGRAS_DE_NEGOCIO/ASSINATURA.md); fluxo de cobrança em
> [`billing-flow.md`](./billing-flow.md).

## As portas do site

| Rota | Quem usa | O que faz |
|------|----------|-----------|
| `/entrar` | Já é cliente | Pergunta o endereço do estabelecimento, confere pela RPC pública `branding_por_slug` e redireciona para `https://<endereço>.kora.codes/login` |
| `/comecar` | Quer contratar agora | Cria a conta, escolhe nome e endereço, paga o pacote e o estabelecimento é criado na hora, com a pessoa como administradora (Edge Function `cadastro-self-service`) |
| `/criar-conta` | Prefere falar com a Kora, ou a venda online está fechada | Registra um pedido de conta (`registrar_solicitacao_conta`), que a Kora resolve no Console |

As três só existem no **apex** (`ehApexInstitucional()`; rotas em
`src/app/rotas/apex.jsx`). Em subdomínio de estabelecimento, dev ou preview
elas redirecionam para `/login`: lá o host já diz qual é o estabelecimento.

Os botões principais do site ("Começar agora", no topo, no pacote e nas
funcionalidades) levam a `/comecar`. Quando a venda online está fechada, o
próprio `/comecar` avisa antes de pedir qualquer dado e oferece "Falar com a
Kora", que leva ao contato (`VITE_CONTATO_URL`) ou, sem ele, a `/criar-conta`.

`/entrar` é **fail-open** quando a conferência do endereço falha por rede:
segue para o endereço mesmo assim. Endereço que a RPC responde "não existe"
(sem erro de rede) **não** redireciona: mostra "não encontramos" ali mesmo.

## Porta 1: `/comecar`, paga e cria

Substitui, como caminho principal de venda, o pedido manual (decisão 035). A
migration `20261224_cadastro_self_service.sql` explica a troca: antes quem
queria o KORA entrava na fila e o dono criava o estabelecimento à mão; agora o
próprio cliente paga e o estabelecimento nasce sozinho.

### Etapas da tela

`src/pages/apex/comecar/ComecarPage.jsx`, uma etapa por vez:

1. **Conta** (`EtapaConta`, ou `EtapaEntrar` para quem já criou a conta e
   voltou): nome, e-mail e senha, criados no Supabase Auth pela própria tela.
2. **Estabelecimento** (`EtapaEstabelecimento`): nome do negócio, endereço e
   CPF ou CNPJ de quem paga (vai para a cobrança no Asaas). O endereço é
   conferido enquanto a pessoa digita (`endereco_disponivel`, pública), com
   sugestão do próximo livre.
3. **Pacote** (`EtapaPacote`): o pacote único, com o preço de
   `pacoteKora.js`.
4. **Pagamento** (`EtapaPagamento`): período (1, 3, 6 ou 12 meses) e forma
   (Pix, cartão de crédito ou boleto). O botão diz o valor.
5. **Pronto** (`EtapaPronto`): endereço do sistema, usuário de acesso e de onde
   vem a senha.

Quem fecha a aba volta na etapa em que parou: o servidor guarda o andamento em
`cadastros_self_service`, uma linha por conta.

### O que o servidor faz

Edge Function `cadastro-self-service` (regras em
`supabase/functions/_shared/cadastroSelfService.ts`):

```
aguardando_pagamento  -> o Asaas diz "paga" -> pago
pago                  -> estabelecimento criado (criar_estabelecimento_do_cadastro)
estabelecimento       -> acesso do dono criado -> pronto (concluir_cadastro_self_service)
```

- A situação do pagamento vem sempre do gateway, consultado com o id de
  cobrança que o próprio servidor gravou. O navegador nunca diz que pagou.
- O estabelecimento nasce no plano `completo`, pela RPC
  `criar_estabelecimento_do_cadastro`, que só o service role executa e que
  recusa cadastro não pago. É idempotente: o mesmo pagamento nunca cria dois
  estabelecimentos.
- A credencial da conta é **movida** para o namespace do estabelecimento
  (`<usuario>@<endereço>.local`, ADR-009) e a pessoa vira `admin` dele. O
  usuário é o primeiro nome normalizado (ou `admin`); o e-mail original fica
  como contato.
- Vencimento inicial: 30 dias para 1 mês, ou os meses pagos (ver ASSINATURA.md).
- O aviso do Asaas chega em `POST .../cadastro-self-service/aviso` e continua o
  cadastro de onde parou, mesmo com a aba fechada.
- Conta que já entra num estabelecimento não abre outro ("faça o cadastro com
  outro e-mail").
- Dois cliques em "pagar" ao mesmo tempo não criam duas cobranças: o primeiro
  reserva, o segundo recebe "já estamos gerando o seu pagamento".

### Quando a venda está fechada

Sem gateway ligado (`PAGAMENTO_PROVEDOR` e o resto, ver
[`ativar-asaas.md`](./ativar-asaas.md)) ou sem `TENANT_ROOT_DOMAIN`, a função
responde "venda fechada" e nada é criado. Na tela, `VITE_PAGAMENTO_PROVEDOR`
vazia faz o `/comecar` avisar logo na primeira etapa, antes de criar a conta,
para não deixar conta solta sem estabelecimento.

## Porta 2: `/criar-conta`, é pedido

Continua existindo para quem prefere falar com alguém. Criar estabelecimento
por esta porta segue sendo ato da **plataforma** (decisão 027): o visitante
**solicita** e quem cria é o Console. A diferença para o `/comecar` é que lá
quem garante o direito de criar é o pagamento confirmado no servidor; aqui não
há pagamento, então não há criação.

### O que o pedido coleta

Responsável (nome, WhatsApp, e-mail), nome do estabelecimento e endereço
desejado. O plano não é escolhido: vai junto o pacote único do site
(`PACOTE_KORA`, decisão 040), como referência.

**Nenhuma senha.** A credencial nasce no provisionamento e chega ao cliente
pelo cartão de primeiro acesso que o Console emite.

O endereço se escreve sozinho a partir do nome do negócio (`normalizarSlug`,
espelho de `slugify_tenant`) e continua editável. Endereço reservado é recusado
na tela; endereço já ocupado é recusado **pelo banco**, que devolve o próximo
livre, e a tela oferece "Usar bardoze2" a um clique.

### Banco (migration `20260926_solicitacoes_conta.sql`)

- Tabela `public.solicitacoes_conta`, **sem `tenant_id` na origem**: quem pede
  ainda não é estabelecimento. O `tenant_id` é preenchido na aprovação.
- RLS ligada e **fechada**: sem policy de escrita, sem GRANT para `anon`.
  Leitura só do super-admin (`is_super_admin()`).
- `registrar_solicitacao_conta(...)`: única porta pública (SECURITY DEFINER,
  `anon` e `authenticated`). Valida tudo de novo no banco, normaliza o
  endereço, recusa reservado ou em uso (com sugestão livre) e tem dois freios
  de abuso: 3 envios por contato e 30 no site, ambos em 10 minutos.
- `decidir_solicitacao_conta(id, status, tenant_id, observacao)`: aprova ou
  recusa. Guarda de `is_super_admin()` antes de qualquer escrita; aprovar exige
  o `tenant_id` do estabelecimento criado; pedido já decidido não é decidido de
  novo.

### Console, aba "Pedidos de conta"

- Lista quem está esperando, do mais antigo para o mais novo, com selo de
  contagem no nome da aba.
- Cada cartão traz negócio, endereço pedido, contato clicável (WhatsApp ou
  e-mail) e o pacote de referência.
- **Aprovar é criar**: abre o formulário "Novo estabelecimento" já preenchido.
  Quando o estabelecimento nasce, o pedido sai da fila vinculado a ele.
- **Recusar** pede confirmação, com motivo opcional.
- Falha de leitura diz que não sabe, em vez de mostrar "nenhum pedido".
- Falha ao dar baixa depois de criar vira aviso no cartão de acesso, para o
  dono não aprovar o mesmo pedido duas vezes.

## Arquivos

| Camada | Arquivo |
|--------|---------|
| Rotas do site | `src/app/rotas/apex.jsx` |
| Telas das portas | `src/pages/apex/ApexEntrarPage.jsx`, `ApexCriarContaPage.jsx`, `ApexPortaShell.jsx`, `ApexPorta.css` |
| Tela do `/comecar` | `src/pages/apex/comecar/` (`ComecarPage.jsx` e uma `Etapa*.jsx` por etapa) |
| Estado e dados do `/comecar` | `src/features/cadastro/hooks/useCadastro.js`, `useEnderecoDisponivel.js`, `src/features/cadastro/dados/cadastro.js` |
| Regras do `/comecar` (com teste) | `src/features/cadastro/regras/cadastro.js`, `pacote.js` (reexporta `supabase/functions/_shared/pacoteKora.js`) |
| Servidor do `/comecar` | `supabase/functions/cadastro-self-service/index.ts`, `supabase/functions/_shared/cadastroSelfService.ts`, `pagamento.ts`, `creditoRecarga.ts` |
| Dados do pedido (público) | `src/features/apex/dados/solicitacoes.js` (`validarSolicitacao`, `registrarSolicitacaoConta`) |
| Dados do pedido (Console) | `src/features/console/dados/solicitacoes.js` (`listarSolicitacoes`, `decidirSolicitacao`, `pendentesPrimeiro`, `resumirPlanoSolicitado`) |
| Fila do Console | `src/features/console/desktop/SolicitacoesFila.jsx` e `.css` |
| Endereço (slug) | `src/lib/slugEstabelecimento.js` |
| Banco | `supabase/migrations/20260926_solicitacoes_conta.sql`, `20261224_cadastro_self_service.sql`, `20270102_cadastro_periodo.sql`, `20270103_estorno_assinatura.sql` |
| Guardas de SQL | `src/lib/solicitacoesSqlGuard.test.js`, `src/lib/cadastroSelfServiceSqlGuard.test.js` |

## Por que é intuitivo (princípio nº 1)

- **Um caminho principal só**: todo botão de venda do site leva ao
  `/comecar`; o pedido manual aparece como alternativa, não como concorrente.
- **Uma pergunta por tela** no `/comecar`, com o indicador de passos à vista e
  o valor escrito no botão de pagar.
- **A pessoa vê para onde vai**: o endereço completo aparece embaixo do campo
  enquanto ela digita, nas telas de cadastro e de pedido.
- **Prevenção de erro**: venda fechada é avisada antes de criar a conta;
  endereço ocupado volta com o próximo livre a um clique.
- **A confirmação não promete o que não houve**: no pedido, a tela diz que a
  Kora vai preparar o sistema e chamar no WhatsApp; no `/comecar`, só diz
  "pronto" depois que o pagamento foi confirmado no servidor.
