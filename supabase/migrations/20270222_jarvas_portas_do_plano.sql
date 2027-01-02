-- ══════════════════════════════════════════════════════════════════
-- 20270222 · As portas do Jarvas pelo plano: o módulo jarvas, a permissão
--            Jarvas e o limite do plano conferidos no banco. Rodada 222.
--
-- O DEFEITO (S-1 do raio-x do Jarvas de 2026-12-20; decisão 053)
-- O módulo jarvas do plano não era conferido em lugar nenhum. A
-- jarvas_consumir_pergunta (20270120) só olhava o número de perguntas do
-- plano, e os 6 planos tinham 30, inclusive os quatro sem o módulo. Ela conta
-- a pergunta de qualquer pessoa logada do estabelecimento, com ou sem a
-- permissão Jarvas: só a função de borda conferia o cargo, então quem chamava
-- a função direto gastava a pergunta do dia da casa. E nada impedia um plano
-- com 3000 perguntas por dia por erro de digitação.
--
-- A CORREÇÃO
-- 1. Os planos, pelas decisões do dono de 2026-12-20 e de 2026-12-22: o
--    plano forte de IA, com 50 perguntas livres por dia, no Avançado; o
--    Jarvas simples, com 10, no Completo, o plano do pacote de R$ 89,90 do
--    kora.codes, em que nasce todo cadastro feito sozinho (decisão 040; pior
--    caso de uns R$ 7,44 de IA por estabelecimento por mês); os outros sem o
--    Jarvas. Nos dois, o menu de perguntas prontas, os avisos e a busca não
--    gastam as perguntas livres. O plano de assinatura Simples (codigo
--    simples) não é o Jarvas simples e fica sem o Jarvas.
--      ANTES (produção, lida em 2026-12-21): basico 30, simples 30, medio 30,
--            alto 30, avancado 30 e completo 30; o módulo jarvas só no avancado.
--      DEPOIS: avancado 50 e completo 10, os dois com o módulo jarvas; basico,
--            simples, medio e alto com 0 e sem o módulo.
--    E o CHECK planos_jarvas_perguntas_dia_faixa, de 0 a 200.
-- 2. jarvas_portas_do_login(): a conferência única das portas, no
--    estabelecimento do login (tenant_atual_id(), nunca parâmetro): o plano
--    com o módulo jarvas, a mensalidade em dia, o cadastro ativo do login
--    neste estabelecimento, o cargo de administrador ou gerente (o mesmo da
--    função de borda) e a permissão Jarvas efetiva, lida como o app lê
--    (mesclarPermissoes) e como a 20270218 e a 20270221 leem: a do
--    funcionário, senão a do cargo neste estabelecimento, senão o padrão do
--    cargo (roles.js). Devolve o limite do plano. Fechada a todos: só as três
--    funções abaixo chamam.
-- 3. jarvas_consumir_pergunta(): confere as portas antes de contar. Recusa sem
--    gastar, com o motivo (sem_modulo, mensalidade, cargo, sem_permissao) e a
--    frase de tela em "mensagem"; o limite vai 0 na recusa, para a função de
--    borda publicada antes desta rodada dizer que o plano não tem perguntas em
--    vez de dizer que elas acabaram. O resto do formato é o da 20270120, e a
--    jarvas_devolver_pergunta continua igual.
-- 4. jarvas_perguntas_restantes(): quantas perguntas livres restam hoje, sem
--    gastar nenhuma, para o painel da rodada 217:
--    {"liberado", "limite", "usadas", "restantes", "motivo"}.
-- 5. jarvas_contar_uso_do_painel(p_canal, p_pergunta): a contagem do menu, da
--    sugestão e da recusa feita pelo painel, pela jarvas_contar_uso
--    (20270221), no estabelecimento do login e no dia de Brasília, com as
--    mesmas portas e um teto de 5000 por estabelecimento, por dia, em cada
--    contador.
--
-- Idempotente: UPDATE pelo código, INSERT ... ON CONFLICT DO NOTHING, DROP
-- CONSTRAINT IF EXISTS e CREATE OR REPLACE. Não mexe na jarvas_contar_uso nem
-- no retrato da 20270221. Ordem segura de publicação em
-- specs/jarvas-portas-do-plano.md.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Os planos ────────────────────────────────────────────────────

UPDATE public.planos
   SET jarvas_perguntas_dia = CASE codigo WHEN 'avancado' THEN 50 WHEN 'completo' THEN 10 ELSE 0 END
 WHERE jarvas_perguntas_dia IS DISTINCT FROM CASE codigo WHEN 'avancado' THEN 50 WHEN 'completo' THEN 10 ELSE 0 END;

INSERT INTO public.planos_modulos (plano_codigo, modulo_codigo)
SELECT p.codigo, 'jarvas'
  FROM public.planos p
 WHERE p.codigo IN ('avancado', 'completo')
ON CONFLICT (plano_codigo, modulo_codigo) DO NOTHING;

-- Protege contra erro de digitação num plano: o pior caso de custo é o limite
-- vezes 31 dias vezes o custo da pergunta (specs/jarvas-economico.md).
ALTER TABLE public.planos DROP CONSTRAINT IF EXISTS planos_jarvas_perguntas_dia_faixa;
ALTER TABLE public.planos ADD CONSTRAINT planos_jarvas_perguntas_dia_faixa
  CHECK (jarvas_perguntas_dia BETWEEN 0 AND 200);

-- ── 2. As portas, numa conferência só ───────────────────────────────

CREATE OR REPLACE FUNCTION public.jarvas_portas_do_login()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_limite integer;
  v_cargo  text;
  v_pessoa jsonb;
  v_matriz jsonb;
  v_pode   boolean;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'sem_estabelecimento',
      'motivo', 'O assistente só responde dentro de um estabelecimento.', 'limite', 0);
  END IF;

  -- O plano do estabelecimento com o módulo jarvas (planos_modulos).
  IF public.tenant_tem_modulo(v_tenant, 'jarvas') IS NOT TRUE THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'sem_modulo',
      'motivo', 'O plano do estabelecimento não inclui o Jarvas.', 'limite', 0);
  END IF;

  -- Com a mensalidade bloqueada o retrato do negócio recusa (20270221): a
  -- pergunta não chega a ser contada. A frase diz onde resolver, como o
  -- caixa, o estoque e os cancelamentos dizem.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'mensalidade',
      'motivo', 'O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.', 'limite', 0);
  END IF;

  -- O cadastro ativo do login neste estabelecimento: o funcionário desligado
  -- ou rebaixado, com o token ainda valendo, não leva o que o cadastro não dá;
  -- sem cadastro, nenhuma permissão (como a 20270221).
  SELECT u.role, u.permissions
    INTO v_cargo, v_pessoa
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
   ORDER BY u.id
   LIMIT 1;
  IF v_cargo IS NULL THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'sem_permissao',
      'motivo', 'Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.', 'limite', 0);
  END IF;

  -- O mesmo cargo que a função de borda exige (PAPEIS_GERENCIA): o caixa com a
  -- permissão Jarvas ligada não pergunta, e as perguntas que restam dizem isso
  -- em vez de prometer uma pergunta que a função de borda recusa.
  IF v_cargo NOT IN ('admin', 'gerente') THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'cargo',
      'motivo', 'Só o administrador ou o gerente conversam com o Jarvas.', 'limite', 0);
  END IF;

  -- A permissão Jarvas, como o app lê (mesclarPermissoes): a do funcionário,
  -- quando a chave existe; senão a do cargo neste estabelecimento; senão o
  -- padrão do cargo (roles.js: ligada para admin e gerente). Só true vale sim.
  SELECT rp.permissions INTO v_matriz
    FROM public.role_permissions rp
   WHERE rp.tenant_id = v_tenant
     AND rp.role = v_cargo;
  IF jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'jarvas' THEN
    v_pode := v_pessoa ->> 'jarvas' = 'true';
  ELSIF jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'jarvas' THEN
    v_pode := v_matriz ->> 'jarvas' = 'true';
  ELSE
    v_pode := v_cargo = ANY (ARRAY['admin', 'gerente']);
  END IF;
  IF v_pode IS NOT TRUE THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'sem_permissao',
      'motivo', 'Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.', 'limite', 0);
  END IF;

  -- O limite vem do plano, nunca fixo no código.
  SELECT p.jarvas_perguntas_dia
    INTO v_limite
    FROM public.tenants t
    JOIN public.planos p ON p.codigo = t.plano_codigo
   WHERE t.id = v_tenant;

  RETURN jsonb_build_object('liberado', true, 'codigo', NULL, 'motivo', NULL, 'limite', COALESCE(v_limite, 0));
END;
$$;

-- Só as funções do Jarvas desta migration chamam (elas rodam como dono).
REVOKE ALL ON FUNCTION public.jarvas_portas_do_login() FROM PUBLIC, anon, authenticated, service_role;

-- ── 3. O consumo da pergunta, com as portas ─────────────────────────

CREATE OR REPLACE FUNCTION public.jarvas_consumir_pergunta()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_dia    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_portas jsonb;
  v_limite integer;
  v_usadas integer;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'sem_estabelecimento', 'limite', 0,
      'mensagem', 'O assistente só responde dentro de um estabelecimento.');
  END IF;

  -- As portas antes de contar: a recusa não gasta a pergunta do dia.
  v_portas := public.jarvas_portas_do_login();
  IF (v_portas ->> 'liberado')::boolean IS NOT TRUE THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', v_portas ->> 'codigo',
      'mensagem', v_portas ->> 'motivo', 'limite', 0);
  END IF;
  v_limite := COALESCE((v_portas ->> 'limite')::integer, 0);

  IF v_limite <= 0 THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'limite', 'limite', 0);
  END IF;

  -- Conta e confere numa instrução só: duas perguntas ao mesmo tempo não
  -- passam as duas do limite.
  INSERT INTO public.jarvas_uso_diario AS u (tenant_id, dia, perguntas)
  VALUES (v_tenant, v_dia, 1)
  ON CONFLICT (tenant_id, dia) DO UPDATE
     SET perguntas = u.perguntas + 1
   WHERE u.perguntas < v_limite
  RETURNING u.perguntas INTO v_usadas;

  IF v_usadas IS NULL THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'limite', 'limite', v_limite);
  END IF;

  RETURN jsonb_build_object(
    'permitido', true, 'usadas', v_usadas, 'limite', v_limite,
    'tenant_id', v_tenant, 'dia', v_dia
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.jarvas_consumir_pergunta() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_consumir_pergunta() TO authenticated;

-- ── 4. As perguntas que restam, sem gastar ──────────────────────────

CREATE OR REPLACE FUNCTION public.jarvas_perguntas_restantes()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_dia    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_portas jsonb := public.jarvas_portas_do_login();
  v_limite integer;
  v_usadas integer;
BEGIN
  -- Porta fechada: nada liberado, com a frase de tela do motivo.
  IF (v_portas ->> 'liberado')::boolean IS NOT TRUE THEN
    RETURN jsonb_build_object('liberado', false, 'limite', 0, 'usadas', 0, 'restantes', 0,
      'motivo', v_portas ->> 'motivo');
  END IF;

  v_limite := greatest(COALESCE((v_portas ->> 'limite')::integer, 0), 0);
  SELECT u.perguntas
    INTO v_usadas
    FROM public.jarvas_uso_diario u
   WHERE u.tenant_id = v_tenant
     AND u.dia = v_dia;
  v_usadas := greatest(COALESCE(v_usadas, 0), 0);

  -- O limite baixado no meio do dia, abaixo do que já foi usado, dá 0.
  RETURN jsonb_build_object('liberado', true, 'limite', v_limite, 'usadas', v_usadas,
    'restantes', greatest(v_limite - v_usadas, 0), 'motivo', NULL);
END;
$$;

-- O servidor (service_role) não tem estabelecimento: as portas recusariam, e o
-- privilégio padrão do Supabase daria a execução a ele sem precisar.
REVOKE ALL ON FUNCTION public.jarvas_perguntas_restantes() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.jarvas_perguntas_restantes() TO authenticated;

-- ── 5. A contagem do painel ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.jarvas_contar_uso_do_painel(p_canal text, p_pergunta text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- O teto por estabelecimento, por dia, em cada contador: o uso pesado do
  -- desenho é de 100 perguntas por dia; 5000 é 50 vezes isso, e segura uma
  -- rajada vinda do navegador sem inflar a contagem sem fim.
  c_teto     constant integer := 5000;
  v_tenant   uuid := public.tenant_atual_id();
  v_dia      date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_pergunta text := NULLIF(btrim(COALESCE(p_pergunta, '')), '');
  v_portas   jsonb;
  v_atual    integer;
BEGIN
  v_portas := public.jarvas_portas_do_login();
  IF v_tenant IS NULL OR (v_portas ->> 'liberado')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION '%', COALESCE(v_portas ->> 'motivo', 'O assistente só responde dentro de um estabelecimento.')
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A IA e os tokens são só do servidor (a função de borda, pela
  -- jarvas_contar_uso): o painel conta o que resolveu sem a IA.
  IF p_canal IS NULL OR p_canal NOT IN ('menu', 'sugestao', 'recusa') THEN
    RAISE EXCEPTION 'O painel só conta a pergunta pronta, a sugestão e a recusa.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Só o código do catálogo das perguntas prontas, e só no menu e na
  -- sugestão: texto digitado nunca entra (decisão 053).
  IF v_pergunta IS NOT NULL AND (p_canal NOT IN ('menu', 'sugestao') OR v_pergunta !~ '^[a-z][a-z0-9_]{0,59}$') THEN
    RAISE EXCEPTION 'A contagem guarda só o código da pergunta pronta, nunca o texto da pergunta.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A linha do dia travada até o fim da transação: duas contagens ao mesmo
  -- tempo não passam as duas do teto. No teto, a contagem para em silêncio:
  -- o painel nunca recebe erro por causa dela.
  SELECT CASE p_canal WHEN 'menu' THEN u.pelo_menu WHEN 'sugestao' THEN u.pela_sugestao ELSE u.recusadas END
    INTO v_atual
    FROM public.jarvas_contagem_de_uso u
   WHERE u.tenant_id = v_tenant
     AND u.dia = v_dia
   FOR UPDATE;
  IF COALESCE(v_atual, 0) >= c_teto THEN
    RETURN;
  END IF;

  PERFORM public.jarvas_contar_uso(v_tenant, v_dia, p_canal, v_pergunta);
END;
$$;

-- Como as perguntas que restam: só o painel, de quem está logado.
REVOKE ALL ON FUNCTION public.jarvas_contar_uso_do_painel(text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.jarvas_contar_uso_do_painel(text, text) TO authenticated;

SELECT public.vigia_aceitar('20270222_jarvas_portas_do_plano');
