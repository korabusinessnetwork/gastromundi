# Conferência dos dados das migrations "rodar manualmente" (2026-12-16)

Item 3.3 do `PLANO_DO_QUE_FALTOU.md`. A comparação de estrutura de 2026-12-16 mostrou que migrations
marcadas "rodar manualmente no SQL Editor" ficaram para trás em produção. Aqui a conferência é dos
**dados** que essas migrations gravam ou alteram. Produção lida só em leitura; nenhum dado pessoal
foi exibido, só contagens e somas.

## Como foi feito

1. Um banco montado só das migrations, sem dado de teste, diz quais tabelas as migrations preenchem:
   `addons`, `planos`, `planos_modulos`, `pautas_pessoas`, o estabelecimento inicial e a assinatura
   dele, `grupos_categoria` e `unidades_medida`. Cada uma foi comparada com a produção.
2. As migrations manuais que **alteram** dado existente (e que por isso um banco novo não mostra)
   foram listadas e conferidas uma a uma em produção.

## Resultado

| Migration ou tabela | Situação em produção | Classificação |
|---|---|---|
| `addons`, `planos`, `pautas_pessoas`, estabelecimento inicial, `grupos_categoria` (20260732, 20260743, 20260829) | Iguais ao repositório | Certo |
| `unidades_medida` (20260813) | As 24 do repositório, mais 2 "gramas" com ordem 99 | Criadas pelo próprio estabelecimento (99 é a ordem de unidade criada na tela). Certo |
| `planos_modulos` (20260805, 20261226) | Só "avancado" e "completo" completos | Ajuste do dono, decisão 050. Certo |
| `produto_grupos` (20260809, grupos de complemento reutilizáveis) | Nenhum grupo antigo sem ligação | Certo |
| Bucket `ponte-download` (20260925) | Não existe | A própria migration sugere apagá-lo quando ficasse sem uso, e nada no sistema o usa (o download do Kora Printer vem dos Releases do GitHub). Certo |
| Bucket `delivery-fotos` (20260806) | Existe, com limite de 3 MB e só imagem | Certo |
| `vendas`, `venda_itens`, `venda_pagamentos` (20260708, cópia das vendas antigas) | **16 vendas da tabela antiga `sales` não chegaram à tabela nova**: todas do GastroMundi, de 05/07 a 04/08/2026, R$ 1.272,70 | **Faltou.** Nenhuma tela lê mais `sales`, então essas vendas não aparecem em relatório nem no histórico |

## Correção

`supabase/migrations/20270125_vendas_antigas_que_faltaram.sql`: a mesma cópia da 20260708, levando o
estabelecimento de cada venda (hoje obrigatório; a 20260708 rodada como está falharia).

- Cenário no banco descartável: `scripts/cenarios-banco/70-vendas-antigas.sql`, 10 conferências,
  aplicada duas vezes sem duplicar.
- Ensaio em produção, só em leitura, com as mesmas conversões da migration: 16 vendas, 26 itens e 16
  pagamentos, nenhum valor que não converta, e o pagamento de cada venda fecha com o total
  (R$ 1.272,70 dos dois lados).
- **Não aplicada.** Grava em dado real de cliente: espera a autorização do dono.

Efeito para quem usa: os relatórios de julho e agosto do GastroMundi passam a mostrar as 16 vendas.
O estoque não muda (a baixa dessas vendas aconteceu na época), e os fechamentos de caixa já gravados
não mudam.
