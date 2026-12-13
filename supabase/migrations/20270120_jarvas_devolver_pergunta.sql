-- A pergunta do dia ao Jarvas volta quando a IA falha (Onda 5, item da 4.2).
--
-- Antes: jarvas_consumir_pergunta() contava a pergunta antes de chamar a IA,
-- e se a IA caísse a pergunta ficava gasta sem resposta.
--
-- Agora: o consumo devolve também o estabelecimento e o dia contados, e a
-- função de borda jarvas-assistente chama jarvas_devolver_pergunta() com a
-- chave de servidor quando a resposta não chega.
--
-- Segurança: a devolução só pode ser chamada pelo servidor (service_role).
-- Se qualquer usuário logado pudesse chamar, bastaria devolver depois de cada
-- pergunta para ter perguntas infinitas, e cada uma custa uma chamada paga.

CREATE OR REPLACE FUNCTION public.jarvas_consumir_pergunta()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_dia    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_limite integer;
  v_usadas integer;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'sem_estabelecimento', 'limite', 0);
  END IF;

  SELECT p.jarvas_perguntas_dia INTO v_limite
    FROM public.tenants t
    JOIN public.planos p ON p.codigo = t.plano_codigo
   WHERE t.id = v_tenant;
  v_limite := COALESCE(v_limite, 0);

  IF v_limite <= 0 THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'limite', 'limite', 0);
  END IF;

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

CREATE OR REPLACE FUNCTION public.jarvas_devolver_pergunta(p_tenant uuid, p_dia date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.jarvas_uso_diario
     SET perguntas = perguntas - 1
   WHERE tenant_id = p_tenant
     AND dia = p_dia
     AND perguntas > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_devolver_pergunta(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.jarvas_devolver_pergunta(uuid, date) TO service_role;
