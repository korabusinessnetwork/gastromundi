-- Cenários do tempo real isolado por estabelecimento
-- (20270104_tempo_real_regra_nao_quebra.sql).
--
-- O tempo real do Supabase confere a regra de leitura de cada aparelho
-- conectado antes de entregar uma linha nova, todos de uma vez. Se a regra der
-- ERRO para um aparelho só, a entrega cai para todos os estabelecimentos. Foi o
-- que aconteceu em produção em 2026-12-06: uma aba do Console (conta da
-- plataforma, sem estabelecimento, que chega como o texto "null") e uma aba sem
-- login derrubavam as comandas novas do GastroMundi.
--
-- Aqui cada visitante estranho lê as seis tabelas ao vivo como o tempo real
-- faria. A regra pode negar (zero linhas), nunca pode dar erro. E quem é do
-- estabelecimento continua vendo só o que é dele.
\set ON_ERROR_STOP 1

-- No Supabase, `anon` tem acesso às tabelas de `public` por padrão e quem
-- protege é a RLS (o log de produção mostra o erro na função, não na tabela).
-- O banco local não dá esse acesso; aqui ele fica igual ao Supabase.
GRANT SELECT ON public.pending, public.mesas, public.sales, public.estoque,
  public.jarvas_insights, public.delivery_pedidos TO anon;

-- Uma linha de cada tabela ao vivo no estabelecimento A, para a regra rodar.
INSERT INTO public.pending (id, comanda, tenant_id) VALUES
  ('tr-pending-a', 'TESTE', 'aaaaaaaa-0000-0000-0000-000000000001') ON CONFLICT DO NOTHING;
INSERT INTO public.mesas (numero, tenant_id) VALUES
  (901, 'aaaaaaaa-0000-0000-0000-000000000001') ON CONFLICT DO NOTHING;
INSERT INTO public.sales (id, tenant_id) VALUES
  ('tr-sale-a', 'aaaaaaaa-0000-0000-0000-000000000001') ON CONFLICT DO NOTHING;
INSERT INTO public.estoque (produto_id, tenant_id) VALUES
  (101, 'aaaaaaaa-0000-0000-0000-000000000001') ON CONFLICT DO NOTHING;
INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, tenant_id) VALUES
  ('alerta', 'caixa', 'Teste', 'Teste', 'aaaaaaaa-0000-0000-0000-000000000001');
INSERT INTO public.delivery_pedidos (numero, cliente_nome, endereco, subtotal, total, forma_pagamento, tenant_id) VALUES
  (901, 'Teste', 'Rua Teste', 1, 1, 'pix', 'aaaaaaaa-0000-0000-0000-000000000001');

-- Lê as seis tabelas com o papel e o token dados e devolve quantas linhas viu.
-- Erro de regra não é engolido: vira FALHOU com a mensagem do banco.
CREATE OR REPLACE FUNCTION teste.ler_tabelas_ao_vivo(p_papel text, p_claims jsonb, p_quem text)
RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  v_tabela text;
  v_visto int;
  v_total int := 0;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['pending', 'mesas', 'sales', 'estoque', 'jarvas_insights', 'delivery_pedidos'] LOOP
    PERFORM set_config('request.jwt.claims', p_claims::text, true);
    EXECUTE format('SET LOCAL ROLE %I', p_papel);
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', v_tabela) INTO v_visto;
    EXCEPTION WHEN OTHERS THEN
      RESET ROLE;
      RAISE EXCEPTION 'FALHOU: % em %: a regra deu erro (%)', p_quem, v_tabela, SQLERRM;
    END;
    RESET ROLE;
    v_total := v_total + v_visto;
  END LOOP;
  RETURN v_total;
END $$;

-- 1 a 5. Visitantes de fora do estabelecimento: a regra nega, sem erro.
DO $$
DECLARE
  v_caso record;
BEGIN
  FOR v_caso IN
    SELECT * FROM (VALUES
      ('1. aba sem login', 'anon', '{"role": "anon"}'::jsonb),
      ('2. Console da plataforma, estabelecimento como texto "null"', 'authenticated',
         '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": "null"}}'::jsonb),
      ('3. Console da plataforma, estabelecimento nulo', 'authenticated',
         '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": null}}'::jsonb),
      ('4. token com estabelecimento que não é código válido', 'authenticated',
         '{"role": "authenticated", "app_metadata": {"gastro_role": "admin", "tenant_id": "abc"}}'::jsonb),
      ('5. token sem app_metadata', 'authenticated', '{"role": "authenticated"}'::jsonb)
    ) AS t(quem, papel, claims)
  LOOP
    PERFORM teste.conferir(teste.ler_tabelas_ao_vivo(v_caso.papel, v_caso.claims, v_caso.quem) = 0,
      v_caso.quem || ': lê as tabelas ao vivo sem erro e não vê nada');
  END LOOP;
END $$;

-- 6. Quem é do estabelecimento A continua vendo tudo o que é de A (os cenários
-- anteriores podem ter criado mais linhas, então o total vem do banco).
DO $$
DECLARE
  v_de_a int := (SELECT count(*) FROM public.pending WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001')
              + (SELECT count(*) FROM public.mesas WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001')
              + (SELECT count(*) FROM public.sales WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001')
              + (SELECT count(*) FROM public.estoque WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001')
              + (SELECT count(*) FROM public.jarvas_insights WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001')
              + (SELECT count(*) FROM public.delivery_pedidos WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001');
BEGIN
  PERFORM teste.conferir(v_de_a >= 6 AND teste.ler_tabelas_ao_vivo('authenticated',
    '{"role": "authenticated", "app_metadata": {"gastro_role": "gerente", "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001"}}'::jsonb,
    '6. gerente de A') = v_de_a, '6. gerente de A vê tudo o que é do próprio estabelecimento');
END $$;

-- 7. Quem é do estabelecimento B não vê nada de A.
DO $$
BEGIN
  PERFORM teste.conferir(teste.ler_tabelas_ao_vivo('authenticated',
    '{"role": "authenticated", "app_metadata": {"gastro_role": "gerente", "tenant_id": "bbbbbbbb-0000-0000-0000-000000000002"}}'::jsonb,
    '7. gerente de B') = 0, '7. gerente de B não vê nada de A');
END $$;
