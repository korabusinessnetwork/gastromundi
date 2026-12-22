# Ativar um novo estabelecimento (self-service pela UI)

> Runbook **operacional do app de hoje** (stack real: Supabase direto — ADR-004).
> Diferente de `onboarding-flow.md`, que descreve o onboarding-**alvo** (roadmap,
> com `/dashboard` e flags que ainda não existem). Este aqui é o caminho real
> que um estabelecimento novo (ex.: Casa Coffee Colab) segue para sair do zero
> e começar a vender — **sem SQL, sem depender do time**. É o fluxo que sustenta
> o produto como SaaS white-label multi-tenant (decisão 017).

## Antes de começar: criar o estabelecimento

Há duas portas, e nenhuma pede SQL (revisado em 2026-12-13, M-01 e M-19):

1. **Pelo site, em `/comecar`:** o próprio dono cria a conta, paga a
   assinatura e o estabelecimento nasce na confirmação do pagamento. Quem fez o
   cadastro entra como `admin`. Detalhe em `docs/05_FLUXOS/cadastro-de-conta.md`.
2. **Pelo Console da Kora:** a plataforma usa "Novo estabelecimento", que chama
   a função `provisionar-estabelecimento`. Ela cria o estabelecimento, o plano,
   os grupos de categoria padrão e o primeiro usuário `admin` com uma senha
   provisória, que a tela mostra uma vez para ser passada ao dono.

Nos dois casos o papel do dono no sistema é `admin` (a equivalência com os
nomes da operação está em `memory/decisions.md`, seção "Papéis"). O tema
(cores, logo, nome de exibição) é opcional: sem ele, o estabelecimento usa o
visual padrão, e o dono ajusta depois em Configurações.

Ao entrar, o dono cai na **Frente de Caixa** e vê o quadro **Primeiros
passos** (rodada 234, `specs/primeiros-passos.md`), que leva do sistema vazio
até a primeira venda:

1. **Cadastrar o cardápio:** abre Cadastro Produtos. Um produto já basta.
2. **Dizer como é o atendimento:** Salão, com mesa, ou Balcão, sem mesa, num
   toque, ali mesmo.
3. **Cadastrar a equipe:** abre Configurações, aba Usuários. Quem trabalha sem
   equipe toca em Pular.
4. **Abrir o caixa e fazer a primeira venda:** o botão Abrir caixa está no próprio
   quadro.

A contratação não grava o estado do caixa, e para o banco isso é caixa fechado:
a venda até passa, mas a retirada e o fechamento do dia são recusados. Por isso o
sistema abre com o caixa fechado no estabelecimento novo (menu, Frente de Caixa,
Painel e o celular do cargo caixa; o celular da gerência é o caso do fim deste
documento), e o quadro ocupa a Frente de Caixa até alguém abrir o caixa pela primeira
vez. Quem já tem comanda esperando, ou já quer vender, não precisa chegar ao
passo 4: o quadro diz quantas comandas esperam e traz o botão Abrir caixa.

Cada passo se marca sozinho quando o dado existe, e só o próximo fica em
destaque. O mesmo quadro aparece no Painel; com o caixa aberto, ele vira um
botão no cabeçalho da Frente de Caixa. Só o administrador e o gerente veem, e
só enquanto não houver venda nenhuma: na primeira venda ele dá os parabéns e
some de vez.

O quadro **Falta configurar** (nota fiscal e Radar de oportunidades) entra em
cena depois da primeira venda. Quem quiser adiantar a nota fiscal acha o
caminho em Gestão.

A partir daqui **é tudo self-service**, feito pelo dono/gerente logado.

## O que já vem pronto (não precisa configurar)

Um tenant vazio **opera sem quebrar** — os defaults do app cobrem o essencial:

| Item | Default | Onde muda depois |
|------|---------|------------------|
| Meios de pagamento | dinheiro · crédito · débito · pix | Configurações → **Meios de Pagamento** |
| Taxa de serviço | desligada | Configurações → **Meios de Pagamento** |
| Caixa | fechado (abre no início do dia) | **Frente de Caixa** |
| Grupos de categoria | comida · bebida · cafe · sobremesa (já semeados) | Configurações → **Radar de Oportunidades** |
| Alerta de validade | padrão do sistema | Configurações |

Ou seja: o dono **não precisa mexer em nada disso** para começar. Só o cardápio
é obrigatório.

## Passo a passo (dono/gerente logado)

### 1. Cadastrar o cardápio — **obrigatório** · menu "Cadastro Produtos"
- Botão de novo produto: nome, **preço**, **categoria** (texto livre: "Cafés",
  "Doces", "Salgados") e unidade.
- A categoria **aparece sozinha** nos filtros e no PDV assim que o primeiro
  produto dela é salvo — não há tela separada de "criar categoria".
- O `tenant_id` é preenchido **automaticamente** (isolamento por RLS) — o produto
  nasce visível só para este estabelecimento.
- Repita até o cardápio estar completo. Isso já basta para **vender no PDV**.

### 2. (Opcional) Ajustar pagamento e taxa — menu "Configurações" → aba "Meios de Pagamento"
- Ligar/desligar meios, adicionar métodos custom (ex.: "vale-refeição"), e
  **taxa de serviço** (os 10%) se o estabelecimento cobra.

### 3. (Opcional) Cadastrar mesas — "Configurações" → aba "Mesas" *(gerente)*
- Só se o estabelecimento **atende em mesa** (garçom no Palm). Cafeteria de balcão
  pode pular e trabalhar por comanda/pedido avulso.
- Fica fora dos Primeiros passos: a primeira venda sai sem mesa cadastrada, porque
  a comanda aceita o nome da mesa digitado na hora.
- Define número, capacidade e posição no salão.

### 4. (Opcional) Agrupar categorias — "Configurações" → aba "Radar de Oportunidades" *(gerente)*
- Mapeia cada categoria do cardápio a um grupo (`comida`/`bebida`/`cafe`/`sobremesa`).
  Alimenta o **Radar de Oportunidades** no Painel do Palm ("pediu comida e não pediu
  bebida e sobremesa"). Não afeta a venda em si.

### 5. (Opcional) Convidar a equipe: menu "Configurações", aba "Usuários"
- Criar usuários `caixa` e `garcom` (e `gerente`, se houver), com as permissões
  certas. A cozinha é uma permissão, não um papel. O garçom
  usa o **Palm** (celular); caixa/cozinha usam o desktop.

### 6. Abrir o caixa e vender — menu "Frente de Caixa"
- Informar o fundo de troco → caixa aberto → lançar pedidos, receber, fechar.

## Pronto para vender — critérios

- [ ] Tenant provisionado e login funcionando no subdomínio
- [ ] Pelo menos **1 produto** cadastrado (o mínimo real para operar)
- [ ] Meios de pagamento conferidos (o default já serve)
- [ ] (Se atende em mesa) mesas cadastradas
- [ ] Caixa aberto com fundo de troco

Com o item obrigatório (cardápio) feito, o estabelecimento **vende no mesmo dia**.

## Próximo passo do guia

- **Celular (Palm):** o dono que entra pelo celular vai direto para o Palm e não vê o
  guia. **Oriente a fazer o primeiro acesso pelo computador**, onde o guia aparece
  sozinho.
- **Quem só tem o celular à mão consegue começar assim:** no Palm, aba **Mais**,
  **Configurações**, **Usuários** (abre a tela do computador), botão do menu, no canto de
  cima, **Frente de Caixa**. O quadro Primeiros passos está ali, começando pelo cardápio,
  que no Palm só dá para consultar. O botão Abrir caixa aparece depois do primeiro
  produto, ou ao recolher o quadro. É caminho de administrador: o gerente não tem
  Configurações e, no celular, não chega à Frente de Caixa.
- **O que o Palm da gerência ainda mostra errado:** até o caixa ser aberto pela primeira
  vez, ele abre com as abas de sempre e diz Caixa aberto, e deixa vender. Para o banco o
  caixa está fechado, então a retirada e o fechamento do dia são recusados. Foi escolha,
  para o dono não ficar preso: o aviso Caixa fechado do celular toma a tela inteira, sem
  Sair e sem caminho para abrir o caixa. O próximo passo é dar essa saída ao aviso; a
  correção está desenhada em `specs/primeiros-passos.md`, "Segundo ajuste da revisão".

## Por que é intuitivo (princípio nº 1)

- **Zero configuração para o caminho feliz**: só o cardápio é obrigatório; todo o
  resto tem default seguro — o dono não trava numa tela de setup.
- **Categoria sem tela extra**: digita a categoria no produto e ela aparece — menos
  um conceito para aprender.
- **Ordem natural**: cadastro → (ajustes opcionais) → abrir caixa → vender, seguindo
  a própria sequência do dia de trabalho.
- **Rótulos do dia a dia**: "Frente de Caixa", "Cadastro Produtos", "Meios de
  Pagamento" — nada de jargão técnico.
