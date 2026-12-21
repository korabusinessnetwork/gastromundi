#!/bin/sh
# Mede o tempo da jarvas_retrato_do_negocio e da relatorio_vendas com volume de
# um ano, num Postgres local descartável. Nunca em produção (rodada 222).
#
# Por quê: as perguntas prontas do Jarvas (rodada 217) são ilimitadas e leem
# essas duas funções. A resposta delas é pequena, porque agrega, mas o tempo
# cresce com o volume, e a produção tem pouca venda para medir
# (specs/jarvas-economico.md, Carga no banco do menu ilimitado).
#
# O banco: todas as migrations (scripts/cenarios-banco/montar.sh) e dois
# estabelecimentos com 300 vendas por dia durante 1 ano cada (219 mil vendas),
# 3 itens por venda (um item cancelado a cada 25 vendas), um pagamento por
# venda e dois numa a cada 10, 2% das vendas canceladas, uma a cada 5 pelo
# delivery, uma a cada 20 com desconto, o estoque com produtos abaixo do
# mínimo, o caixa aberto desde o começo do dia e contas a pagar e a receber. A
# carga sintética entra sem os gatilhos (session_replication_role = replica);
# a medida roda como o gerente logado, com a RLS valendo, como no app.
#
# Cada leitura roda MEDIDA_VEZES vezes (padrão 5) com EXPLAIN ANALYZE; sai a
# primeira, a mediana e a maior, em milissegundos. Os números da rodada 222
# estão em specs/jarvas-portas-do-plano.md.
#
# Uso (como root, num ambiente com o Postgres 16 instalado):
#   sh scripts/medir-tempo-do-retrato.sh
#   MEDIDA_PG_DIR=/var/lib/postgresql/gm-medida MEDIDA_PG_PORTA=55439 sh scripts/medir-tempo-do-retrato.sh
# No fim o servidor é desligado e a pasta apagada; MEDIDA_MANTER=1 deixa ligado.
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
PG=/usr/lib/postgresql/16/bin
DADOS=${MEDIDA_PG_DIR:-/var/lib/postgresql/gm-medida}
PORTA=${MEDIDA_PG_PORTA:-55439}
VEZES=${MEDIDA_VEZES:-5}
BANCO=medida

case "$DADOS" in
  */gm-cenarios|*/gm-cenarios/) echo "A pasta dos cenários não é usada para a medida." >&2; exit 1 ;;
esac

su postgres -c "rm -rf '$DADOS' && mkdir -p '$DADOS' && $PG/initdb -D '$DADOS/data' -A trust -U postgres >/dev/null && $PG/pg_ctl -D '$DADOS/data' -o \"-p $PORTA -k $DADOS -c listen_addresses=\" -l '$DADOS/log' -w start >/dev/null"
CONEXAO="psql -h $DADOS -p $PORTA -U postgres"

echo "Montando o banco a partir das migrations..."
"$DIR/cenarios-banco/montar.sh" "$CONEXAO" "$BANCO" >/dev/null 2>&1 || true

echo "Gravando um ano de vendas em dois estabelecimentos..."
$CONEXAO -d "$BANCO" -q -v ON_ERROR_STOP=1 <<'SQL'
SET session_replication_role = replica;

INSERT INTO public.tenants (id, nome, slug, plano_codigo) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'Loja Medida', 'loja-medida', 'avancado'),
  ('bbbbbbbb-0000-0000-0000-0000000000bb', 'Loja Vizinha', 'loja-vizinha', 'avancado');
INSERT INTO public.config_delivery (tenant_id, fuso) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'America/Sao_Paulo'),
  ('bbbbbbbb-0000-0000-0000-0000000000bb', 'America/Sao_Paulo');
INSERT INTO auth.users (id, email) VALUES ('d2220000-0000-0000-0000-0000000000aa', 'gerente@medida.test');
INSERT INTO public.users (name, username, role, active, tenant_id, auth_id)
VALUES ('Gerente da Medida', 'gerente_medida', 'gerente', true, 'aaaaaaaa-0000-0000-0000-0000000000aa', 'd2220000-0000-0000-0000-0000000000aa');

CREATE TEMP TABLE lojas (n integer, id uuid);
INSERT INTO lojas VALUES (1, 'aaaaaaaa-0000-0000-0000-0000000000aa'), (2, 'bbbbbbbb-0000-0000-0000-0000000000bb');

INSERT INTO public.products (id, name, price, category, tenant_id)
SELECT l.n * 100000 + g, 'Produto ' || g, 10 + g % 40, 'Categoria ' || g % 8, l.id
  FROM lojas l, generate_series(1, 120) g;
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id)
SELECT l.n * 100000 + g, (g * 7) % 50, 10, l.id
  FROM lojas l, generate_series(1, 120) g;

-- 300 vendas por dia, das 10h às 23h58 de Brasília, nos últimos 365 dias e
-- hoje até agora.
CREATE TEMP TABLE base AS
SELECT l.n, l.id AS tenant_id, d, k,
       'm' || l.n || '-' || d || '-' || k AS venda_id,
       ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') - make_interval(days => d)
         + interval '10 hours' + make_interval(secs => k * 167)) AT TIME ZONE 'America/Sao_Paulo') AS at,
       round((20 + ((k * 37 + d * 11) % 180))::numeric, 2) AS total
  FROM lojas l, generate_series(0, 365) d, generate_series(1, 300) k;
DELETE FROM base WHERE at > now();

INSERT INTO public.vendas (id, total, subtotal, at, tenant_id, origem, cancelada, cancelada_em, valor_ajuste, cashier)
SELECT b.venda_id, b.total, b.total, b.at, b.tenant_id,
       CASE WHEN b.k % 5 = 0 THEN 'delivery' ELSE 'pdv' END,
       b.k % 50 = 7,
       CASE WHEN b.k % 50 = 7 THEN b.at + interval '20 minutes' END,
       CASE WHEN b.k % 20 = 3 THEN -5 ELSE 0 END,
       'Caixa ' || (b.k % 3)
  FROM base b;

INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
SELECT b.venda_id, (ARRAY['dinheiro', 'pix', 'credito', 'debito'])[1 + b.k % 4],
       CASE WHEN b.k % 10 = 0 THEN round(b.total / 2, 2) ELSE b.total END, b.tenant_id
  FROM base b;
INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
SELECT b.venda_id, 'pix', b.total - round(b.total / 2, 2), b.tenant_id
  FROM base b WHERE b.k % 10 = 0;

INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, cancelado, tenant_id)
SELECT b.venda_id, b.n * 100000 + 1 + (b.k * 7 + i * 13) % 120, 'Produto ' || (1 + (b.k * 7 + i * 13) % 120),
       round(b.total / 3, 2), 1 + (b.k + i) % 2, i = 1 AND b.k % 25 = 0, b.tenant_id
  FROM base b, generate_series(1, 3) i;

-- O caixa aberto desde o começo do dia, com reforço e retirada.
INSERT INTO public.config (key, value, tenant_id) VALUES
  ('caixa_aberto', 'true', 'aaaaaaaa-0000-0000-0000-0000000000aa'),
  ('sessao_aberta_em', to_jsonb(to_char(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), 'aaaaaaaa-0000-0000-0000-0000000000aa'),
  ('fundo_atual', '200', 'aaaaaaaa-0000-0000-0000-0000000000aa');
INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor, created_at) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'suprimento', 100, 'Troco', 'Gerente da Medida', now() - interval '2 hours'),
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'sangria', 300, 'Depósito', 'Gerente da Medida', now() - interval '1 hour');

-- Contas a pagar e a receber, vencidas, da semana e do futuro.
INSERT INTO public.lancamentos (tipo, categoria, valor, competencia, vencimento, status, tenant_id)
SELECT CASE WHEN g % 3 = 0 THEN 'receita' ELSE 'despesa' END, 'Categoria ' || g % 6, 50 + g,
       current_date - 30 + g % 60, current_date - 30 + g % 60,
       CASE WHEN g % 4 = 0 THEN 'pago' ELSE 'previsto' END, l.id
  FROM lojas l, generate_series(1, 300) g;

SET session_replication_role = origin;
ANALYZE;
SQL
$CONEXAO -d "$BANCO" -At -c "SELECT count(*) || ' vendas, ' || (SELECT count(*) FROM public.venda_itens) || ' itens e ' || (SELECT count(*) FROM public.venda_pagamentos) || ' pagamentos' FROM public.vendas"

echo ""
echo "Tempo de execução em ms, $VEZES vezes cada, como o gerente logado (RLS valendo):"
$CONEXAO -d "$BANCO" -q -At -v ON_ERROR_STOP=1 -v vezes="$VEZES" <<'SQL' 2>&1 | sed -n 's/^NOTICE:  //p'
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'd2220000-0000-0000-0000-0000000000aa', 'role', 'authenticated',
  'app_metadata', json_build_object('gastro_role', 'gerente', 'tenant_id', 'aaaaaaaa-0000-0000-0000-0000000000aa')
)::text, true);
SELECT set_config('medida.vezes', :'vezes', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_vezes integer := current_setting('medida.vezes')::integer;
  v_local timestamp := now() AT TIME ZONE 'America/Sao_Paulo';
  v_hoje  timestamptz := date_trunc('day', v_local) AT TIME ZONE 'America/Sao_Paulo';
  v_mes   timestamptz := date_trunc('month', v_local) AT TIME ZONE 'America/Sao_Paulo';
  r       record;
  v_plano json;
  v_tempos numeric[];
  v_ordenados numeric[];
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('retrato do negócio (hoje, ontem, semana, mês e 30 dias)', 'SELECT public.jarvas_retrato_do_negocio(now())'),
      ('relatorio_vendas de hoje', format('SELECT public.relatorio_vendas(%L, now(), 20, %L)', v_hoje, 'America/Sao_Paulo')),
      ('relatorio_vendas do mês', format('SELECT public.relatorio_vendas(%L, now(), 20, %L)', v_mes, 'America/Sao_Paulo')),
      ('relatorio_vendas de 90 dias', format('SELECT public.relatorio_vendas(%L, now(), 20, %L)', now() - interval '90 days', 'America/Sao_Paulo')),
      ('relatorio_vendas de um ano', format('SELECT public.relatorio_vendas(%L, now(), 20, %L)', now() - interval '1 year', 'America/Sao_Paulo'))
    ) AS c(nome, consulta)
  LOOP
    v_tempos := '{}';
    FOR i IN 1..v_vezes LOOP
      EXECUTE 'EXPLAIN (ANALYZE, FORMAT JSON) ' || r.consulta INTO v_plano;
      v_tempos := v_tempos || round((v_plano -> 0 ->> 'Execution Time')::numeric, 1);
    END LOOP;
    SELECT array_agg(t ORDER BY t) INTO v_ordenados FROM unnest(v_tempos) t;
    RAISE NOTICE '%: primeira %, mediana %, maior %', r.nome, v_tempos[1],
      v_ordenados[(v_vezes + 1) / 2], v_ordenados[v_vezes];
  END LOOP;
END $$;
ROLLBACK;
SQL

if [ "${MEDIDA_MANTER:-0}" != "1" ]; then
  su postgres -c "$PG/pg_ctl -D '$DADOS/data' stop -m fast >/dev/null" || true
  rm -rf "$DADOS"
fi
