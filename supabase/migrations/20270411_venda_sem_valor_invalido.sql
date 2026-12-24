-- ══════════════════════════════════════════════════════════════════
-- 20270411 · Valor e quantidade de venda são números de verdade
-- (ajuste da rodada 291)
--
-- O DEFEITO
-- Em numeric, o Postgres trata NaN ("não é um número") como maior que qualquer
-- número. As travas da 20270118 (valor >= 0, preco >= 0, qtd > 0) o deixavam
-- passar. Um login de caixa, pela API, gravava uma venda com
-- {"metodo": "dinheiro", "valor": "NaN"}, e a soma daquela forma virava NaN em
-- todo período que incluísse a venda: o Painel tirava a linha Dinheiro, o
-- Desempenho mostrava R$ 0,00 e o retrato do Jarvas pulava a forma.
-- A quantidade é pior: a coluna não tem tamanho (numeric puro), então aceitava
-- também infinito e um número de até 131 mil algarismos. Multiplicado pelo preço,
-- ele passa do limite do Postgres e o relatorio_vendas inteiro falha (22003):
-- Painel e Desempenho não abrem em nenhum período com a venda.
-- Provado no cenário de banco 173.
--
-- O QUE MUDA
-- Três travas, uma por coluna, que só pegam o que o app nunca manda:
--   venda_pagamentos.valor e venda_itens.preco: não podem ser NaN. Infinito e
--     número enorme já não cabiam (numeric(12,2)).
--   venda_itens.qtd: abaixo de 1e309. É uma comparação só, e barra os três: NaN e
--     infinito não são menores que nada finito, e o número enorme passa do teto. O
--     teto fica logo acima do maior número que o JavaScript escreve (1,8e308).
--
-- VENDA PAGA NUNCA É RECUSADA POR CAUSA DISTO
-- O app grava venda por um caminho só (mapearVendaParaLinhas, na venda do balcão,
-- no celular e na fila sem internet), e nele todo valor passa por round2, que
-- troca o que não é número por zero, e a quantidade, desde esta rodada, por 1. O
-- teste está em src/features/caixa/regras/vendas.test.js. O delivery grava pela
-- registrar_venda_delivery, com a quantidade inteira (integer não tem NaN) e o
-- preço que o banco calculou do cardápio; o caixa não muda o valor do pedido. Só um
-- preço NaN posto no cardápio pela gestão, e pela API, chegaria até aqui: o pedido
-- já nasce com total NaN (resíduo 12 do spec).
--
-- O QUE FICA DE FORA, E POR QUÊ
-- As quatro colunas de dinheiro de vendas (subtotal, valor_taxa, valor_ajuste e
-- total) já recusam NaN do app: a conta do total (gatilho
-- venda_desconto_com_autorizacao, 20270213) não fecha com ele. E uma trava em
-- vendas é conferida de novo em todo UPDATE, então impediria cancelar a venda
-- antiga com valor inválido, que é o jeito de tirá-la dos relatórios.
--
-- O QUE JÁ ESTÁ GRAVADO
-- NOT VALID: a linha antiga não impede a migration e continua lá. Enquanto
-- existir, a soma do período dela continua errada, e apagar do cadastro o produto
-- de um item assim é recusado (a chave estrangeira reescreve a linha). A consulta
-- para o dono, só de leitura, está em specs/forma-de-pagamento-estranha.md. Sem
-- linha inválida, não há nada a fazer.
--
-- ORDEM: o app desta rodada primeiro, esta migration depois. Entre os dois, nada
-- muda para ninguém. Na ordem inversa, só a comanda que alguém estragou pela API
-- (quantidade "NaN") seria recusada na hora de receber, no app antigo.
--
-- PARA VOLTAR ATRÁS: ALTER TABLE ... DROP CONSTRAINT nas três.
--
-- Idempotente: cada tabela tira e recria as travas dela no mesmo comando, sem
-- instante nenhum sem a trava. RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

-- Criar a trava pede um bloqueio forte e curto nas tabelas do caixa (com NOT VALID
-- não há leitura da tabela). Com uma consulta longa aberta, a migration falha em 5
-- segundos e pode ser repetida, em vez de deixar o caixa na fila atrás dela. Os
-- itens antes dos pagamentos, a ordem em que a venda grava.
SET lock_timeout = '5s';

ALTER TABLE public.venda_itens
  DROP CONSTRAINT IF EXISTS venda_itens_preco_e_numero,
  DROP CONSTRAINT IF EXISTS venda_itens_qtd_e_numero,
  ADD CONSTRAINT venda_itens_preco_e_numero CHECK (preco <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT venda_itens_qtd_e_numero CHECK (qtd < 1e309) NOT VALID;

ALTER TABLE public.venda_pagamentos
  DROP CONSTRAINT IF EXISTS venda_pagamentos_valor_e_numero,
  ADD CONSTRAINT venda_pagamentos_valor_e_numero CHECK (valor <> 'NaN'::numeric) NOT VALID;

RESET lock_timeout;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270411_venda_sem_valor_invalido');
