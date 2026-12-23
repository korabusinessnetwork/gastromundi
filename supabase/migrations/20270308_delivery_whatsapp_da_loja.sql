-- ══════════════════════════════════════════════════════════════════
-- 20270308 · WhatsApp da loja no cardápio online (rodada 250)
--
-- O QUE FALTAVA
-- O WhatsApp do delivery só ia da loja para o cliente: o botão no cartão do
-- pedido do painel e a confirmação ao aceitar (whatsapp_no_aceite, 20261211).
-- O cliente não tinha como chamar a loja: o cardápio online não mostrava
-- contato nenhum, e o sistema nem guardava o número de WhatsApp da loja. O
-- dono pediu (2026-12-23) o botão "Falar com a loja no WhatsApp", no cardápio
-- e em cada pedido de Meus pedidos. Custo zero: é o link wa.me, sem API paga.
--
-- O QUE MUDA
-- 1. config_delivery ganha whatsapp_loja text NULL: DDD e número, só dígitos
--    (10 ou 11). Nulo é a loja sem número, e o botão não aparece. Grava pelo
--    mesmo caminho de hoje da configuração do delivery (a aba Entrega faz um
--    upsert só com os campos que mudaram), com as mesmas regras: a policy
--    RESTRICTIVE de isolamento por tenant (20260804) e a de escrita só para
--    gerente e administrador (20260807). Nenhuma policy nova, nenhuma aberta.
-- 2. CHECK config_delivery_whatsapp_loja_valido: nulo, ou a MESMA régua do
--    telefone do cliente no checkout (telefone_br_valido, 20261208, e
--    telefoneValido de src/lib/telefone.js): DDD de 11 a 99, fixo com 8
--    dígitos começando de 2 a 9, ou celular com 9 dígitos começando em 9. A
--    régua vai escrita no CHECK, e não como chamada da telefone_br_valido,
--    por dois motivos: a função é fechada ao app (REVOKE de PUBLIC na
--    20261208), e um CHECK que chama função é conferido com a permissão de
--    quem grava; e redefinir a função mais tarde não revalidaria as linhas já
--    gravadas. A conferência do fim prova, número a número, que as duas
--    réguas dizem o mesmo.
-- 3. delivery_contato_da_loja(p_slug text) RETURNS jsonb, nova e pequena: a
--    vitrine lê o número por ela. Resolve o estabelecimento pelo slug com a
--    MESMA regra de quem pode aparecer na vitrine que a cardapio_publico usa
--    (delivery_tenant_por_slug, o gate do plano, fechado ao app desde a
--    20270208), e devolve só {"whatsapp": "<dígitos>"} ou {"whatsapp": null}.
--    Slug desconhecido, estabelecimento fora da vitrine, sem configuração do
--    delivery ou sem número respondem igual, sem dizer qual dos quatro.
--    Como a cardapio_publico, não olha a mensalidade: a loja que não recebe
--    pedidos pelo cardápio continua com o cardápio no ar (rodada 198), e o
--    cliente que já pediu continua podendo falar com ela.
--
-- POR QUE UMA FUNÇÃO NOVA, E NÃO UM CAMPO NA cardapio_publico
-- A cardapio_publico acabou de ser redefinida (20270307, combo no delivery) e
-- outra frente mexe nela. Uma função à parte não muda nenhuma função
-- existente: cardapio_publico, criar_pedido_delivery e registrar_venda_delivery
-- ficam como estão.
--
-- SEGURANÇA
-- A função é SECURITY DEFINER (lê config_delivery, que o anônimo não lê) com
-- search_path fixo, só lê (STABLE), e devolve uma chave só, com a coluna
-- whatsapp_loja da linha do estabelecimento do slug. O número é público por
-- natureza: a loja o cadastra para aparecer no cardápio. REVOKE de PUBLIC e
-- GRANT só a anon e authenticated. delivery_tenant_por_slug continua fechada
-- ao app: a função nova a chama como dona.
--
-- ORDEM DE PUBLICAÇÃO: deploy do app antes, a migration depois.
--   • App novo com o banco antigo: a leitura da configuração cai para as
--     colunas de antes (42703), o campo da aba Entrega fica travado com o
--     porquê, e o resto da configuração grava como sempre. A vitrine recebe
--     PGRST202 da função que não existe e não mostra o botão.
--   • App antigo com o banco novo: não pede a coluna nem chama a função;
--     nada muda para ele.
--
-- Idempotente: aplicar duas vezes dá o mesmo banco, e o número gravado fica.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A coluna ─────────────────────────────────────────────────────
ALTER TABLE public.config_delivery
  ADD COLUMN IF NOT EXISTS whatsapp_loja text;

COMMENT ON COLUMN public.config_delivery.whatsapp_loja IS
  'WhatsApp da loja: DDD e número, só dígitos. Aparece no cardápio online como o botão Falar com a loja no WhatsApp. Nulo esconde o botão.';

-- ── 2. O CHECK: nulo ou um telefone que existe ──────────────────────
-- A mesma régua de telefone_br_valido e de telefoneValido (src/lib/telefone.js).
ALTER TABLE public.config_delivery
  DROP CONSTRAINT IF EXISTS config_delivery_whatsapp_loja_valido;
ALTER TABLE public.config_delivery
  ADD CONSTRAINT config_delivery_whatsapp_loja_valido
  CHECK (whatsapp_loja IS NULL OR whatsapp_loja ~ '^(1[1-9]|[2-9][0-9])([2-9][0-9]{7}|9[0-9]{8})$');

-- ── 3. A vitrine lê o número ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delivery_contato_da_loja(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant   uuid := public.delivery_tenant_por_slug(p_slug);
  v_whatsapp text;
BEGIN
  -- Fora da vitrine (slug desconhecido ou sem o delivery no plano), o helper
  -- devolve nulo e a leitura nem acontece: a resposta é a mesma da loja sem
  -- número.
  IF v_tenant IS NOT NULL THEN
    SELECT c.whatsapp_loja INTO v_whatsapp
      FROM public.config_delivery c
     WHERE c.tenant_id = v_tenant;
  END IF;
  RETURN jsonb_build_object('whatsapp', v_whatsapp);
END;
$$;

COMMENT ON FUNCTION public.delivery_contato_da_loja(text) IS
  'Cardápio online: o WhatsApp da loja do slug, para o botão Falar com a loja. Devolve só {"whatsapp": "<dígitos>"} ou {"whatsapp": null}; slug desconhecido, loja fora da vitrine e loja sem número respondem igual.';

REVOKE ALL ON FUNCTION public.delivery_contato_da_loja(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delivery_contato_da_loja(text) TO anon, authenticated;

-- ── 4. Conferência ao vivo ──────────────────────────────────────────
-- O guarda do CI (deliveryWhatsappDaLojaSqlGuard) lê o texto; só o banco sabe
-- se pegou. Qualquer falha aborta a migration inteira.
DO $conf$
DECLARE
  v_regua      text := '^(1[1-9]|[2-9][0-9])([2-9][0-9]{7}|9[0-9]{8})$';
  v_check      text;
  v_diferentes text;
  v_secdef     boolean;
  v_config     text[];
  v_volatil    "char";
  v_resultado  text;
BEGIN
  -- A coluna: texto, pode ser nula, sem valor padrão.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'config_delivery'
       AND column_name = 'whatsapp_loja' AND data_type = 'text'
       AND is_nullable = 'YES' AND column_default IS NULL
  ) THEN
    RAISE EXCEPTION 'WhatsApp da loja: a coluna config_delivery.whatsapp_loja precisa existir, ser texto, aceitar nulo e não ter valor padrão.';
  END IF;

  -- O CHECK: um só, validado, com a régua.
  SELECT pg_get_constraintdef(c.oid) INTO v_check
    FROM pg_constraint c
   WHERE c.conrelid = 'public.config_delivery'::regclass
     AND c.conname = 'config_delivery_whatsapp_loja_valido'
     AND c.contype = 'c' AND c.convalidated;
  IF v_check IS NULL
     OR position('whatsapp_loja IS NULL' in v_check) = 0
     OR position(v_regua in v_check) = 0 THEN
    RAISE EXCEPTION 'WhatsApp da loja: o CHECK da coluna faltou ou não tem a régua do telefone (%).', v_check;
  END IF;

  -- A régua diz o mesmo que telefone_br_valido, a do checkout, para todo DDD
  -- de 00 a 99, todo primeiro dígito do número e cinco tamanhos.
  SELECT string_agg(a.n, ', ') INTO v_diferentes
    FROM generate_series(0, 99) AS ddd,
         generate_series(0, 9) AS primeiro,
         unnest(ARRAY[8, 9, 10, 11, 12]) AS tamanho,
         LATERAL (SELECT lpad(ddd::text, 2, '0') || primeiro::text || repeat('7', tamanho - 3) AS n) a
   WHERE (a.n ~ v_regua) IS DISTINCT FROM public.telefone_br_valido(a.n);
  IF v_diferentes IS NOT NULL THEN
    RAISE EXCEPTION 'WhatsApp da loja: a régua do CHECK diverge da do checkout em %.', v_diferentes;
  END IF;

  -- A função: SECURITY DEFINER, search_path fixo, só lê, devolve jsonb.
  SELECT p.prosecdef, p.proconfig, p.provolatile, pg_get_function_result(p.oid)
    INTO v_secdef, v_config, v_volatil, v_resultado
    FROM pg_proc p
   WHERE p.oid = 'public.delivery_contato_da_loja(text)'::regprocedure;
  IF v_secdef IS NOT TRUE
     OR v_config IS NULL OR NOT (v_config @> ARRAY['search_path=public'])
     OR v_volatil <> 's'
     OR v_resultado <> 'jsonb' THEN
    RAISE EXCEPTION 'WhatsApp da loja: a função pública perdeu o SECURITY DEFINER, o search_path, o STABLE ou o retorno jsonb.';
  END IF;

  -- Permissões: fechada a PUBLIC, aberta a anon e authenticated; o helper da
  -- vitrine continua fechado ao app.
  IF has_function_privilege('public', 'public.delivery_contato_da_loja(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.delivery_contato_da_loja(text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.delivery_contato_da_loja(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'WhatsApp da loja: a função pública tem de ficar fechada a PUBLIC e aberta só a anon e authenticated.';
  END IF;
  IF has_function_privilege('anon', 'public.delivery_tenant_por_slug(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_tenant_por_slug(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'WhatsApp da loja: delivery_tenant_por_slug ficou aberta ao app.';
  END IF;

  -- A resposta de fora da vitrine: só a chave do número, nula.
  IF public.delivery_contato_da_loja('slug-que-nao-existe-' || md5(clock_timestamp()::text)) IS DISTINCT FROM '{"whatsapp": null}'::jsonb
     OR public.delivery_contato_da_loja(NULL) IS DISTINCT FROM '{"whatsapp": null}'::jsonb THEN
    RAISE EXCEPTION 'WhatsApp da loja: slug desconhecido tem de responder só {"whatsapp": null}.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270308_delivery_whatsapp_da_loja');
