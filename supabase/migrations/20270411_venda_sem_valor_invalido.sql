-- ══════════════════════════════════════════════════════════════════
-- 20270411 · Valor e quantidade de venda são números de verdade, e o id da
-- venda nova é o que o app gera (ajustes da rodada 291)
--
-- O DEFEITO DO VALOR E DA QUANTIDADE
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
-- O DEFEITO DO ID
-- vendas.id é texto livre, e o app põe os ids no endereço do pedido que lê os itens
-- e os pagamentos. Com uma venda de id de 200 mil letras, o servidor recusa o pedido
-- e o Fechar Caixa não abre para ninguém. Com o id x") (três caracteres) é pior, porque
-- não dá aviso: a lista de ids termina ali, as outras vendas voltam sem pagamento, e
-- o caixa fecha com R$ 0,00 esperado. Cancelar a venda não resolve, e com data em
-- 2099 não vence nunca. A leitura também foi protegida no app
-- (src/features/caixa/dados/vendas.js), para a venda que já está gravada.
--
-- O QUE MUDA
-- Três travas, uma por coluna, que só pegam o que o app nunca manda:
--   venda_pagamentos.valor e venda_itens.preco: não podem ser NaN. Infinito e
--     número enorme já não cabiam (numeric(12,2)).
--   venda_itens.qtd: abaixo de 1e309. É uma comparação só, e barra os três: NaN e
--     infinito não são menores que nada finito, e o número enorme passa do teto. O
--     teto fica logo acima do maior número que o JavaScript escreve (1,8e308).
-- E um gatilho, só no INSERT de vendas: o id da venda nova tem de 1 a 64 letras,
-- algarismos, hífen ou sublinhado. A venda que já existe passa por ele e segue para a
-- chave única, que não grava nada: o reenvio continua voltando 'ja_existia'. Vale para
-- quem quer que grave, inclusive o servidor, porque o estrago é de quem lê.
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
-- O id: o app só gerou um formato desde o primeiro commit (2026-06-27),
-- crypto.randomUUID, na venda do balcão, do celular e da fila sem internet, e o
-- delivery, 'dlv_' mais 32 algarismos hexadecimais. Os dois têm 36 letras. As vendas da
-- tabela antiga sales foram copiadas com o mesmo id.
--
-- O QUE FICA DE FORA, E POR QUÊ
-- As quatro colunas de dinheiro de vendas (subtotal, valor_taxa, valor_ajuste e
-- total) já recusam NaN do app: a conta do total (gatilho
-- venda_desconto_com_autorizacao, 20270213) não fecha com ele. E uma trava em
-- vendas é conferida de novo em todo UPDATE, então impediria cancelar a venda
-- antiga com valor inválido, que é o jeito de tirá-la dos relatórios. Pelo mesmo
-- motivo o id é conferido por gatilho no INSERT, e não por uma trava.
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
-- PARA VOLTAR ATRÁS: ALTER TABLE ... DROP CONSTRAINT nas três, e DROP TRIGGER
-- venda_id_no_formato ON public.vendas.
--
-- Idempotente: cada tabela tira e recria as travas dela no mesmo comando, e o gatilho
-- é trocado no lugar, sem instante nenhum sem a trava. RODAR MANUALMENTE no SQL Editor
-- do Supabase.
-- ══════════════════════════════════════════════════════════════════

-- Criar a trava pede um bloqueio forte e curto nas tabelas do caixa (com NOT VALID
-- não há leitura da tabela). Com uma consulta longa aberta, a migration falha em 5
-- segundos e pode ser repetida, em vez de deixar o caixa na fila atrás dela. A venda,
-- os itens e os pagamentos, a ordem em que a venda grava.
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.venda_id_no_formato()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.id !~ '^[A-Za-z0-9_-]{1,64}$'
     AND NOT EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id) THEN
    RAISE EXCEPTION 'Venda com identificador inválido.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.venda_id_no_formato() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER venda_id_no_formato
  BEFORE INSERT ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_id_no_formato();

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
