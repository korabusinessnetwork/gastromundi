-- ══════════════════════════════════════════════════════════════════
-- 20270116 · Renovação manual a partir de hoje para quem está atrasado
--            (Onda 3, pendência da revisão de 2026-12)
--
-- `confirmar_renovacao_assinatura` (Console) somava um ciclo ao vencimento
-- antigo. Um estabelecimento atrasado mais de um ciclo pagava e continuava
-- bloqueado. Agora o ciclo conta a partir do maior entre o vencimento e hoje,
-- a mesma regra da recarga online.
--
-- O estorno tem de desfazer exatamente o que a confirmação somou. Cada
-- pagamento passa a guardar `dias_adicionados`, e o estorno subtrai esse
-- número (pagamentos antigos, sem o número, seguem subtraindo um ciclo, que
-- era o que somavam).
--
-- As duas funções vieram de produção (pg_get_functiondef) e só mudam nesses
-- pontos. Guardas, mensagens e permissões continuam iguais.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.assinaturas_pagamentos
  ADD COLUMN IF NOT EXISTS dias_adicionados integer
  CHECK (dias_adicionados IS NULL OR dias_adicionados > 0);

CREATE OR REPLACE FUNCTION public.confirmar_renovacao_assinatura(p_tenant_id uuid, p_competencia date, p_valor numeric, p_metodo text, p_confirmado_por text)
 RETURNS assinaturas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_competencia date;
  v_vencimento  date;
  v_ciclo       integer;
  v_novo        date;
  v_result      public.assinaturas;
BEGIN
  -- (1) Só a plataforma. Quem paga a mensalidade não pode ser quem dá
  -- baixa nela: o ramo anterior deixava gerente/admin renovar o
  -- próprio estabelecimento sem limite nenhum.
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Somente a plataforma pode confirmar renovação de assinatura.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- (4) Validação no banco, não só no cliente JS.
  IF p_competencia IS NULL THEN
    RAISE EXCEPTION 'Informe a competência (mês de referência) do pagamento.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'O valor do pagamento tem de ser maior que zero.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Competência é MÊS de referência: qualquer dia do mês vira o dia 1.
  -- Sem isso o índice único não impediria confirmar agosto duas vezes
  -- com dias diferentes, que é justamente o furo (2).
  v_competencia := date_trunc('month', p_competencia)::date;

  -- Existência + lock da linha: serializa dois cliques simultâneos no
  -- mesmo estabelecimento. `assinaturas_pagamentos.tenant_id` referencia
  -- `tenants`, não `assinaturas`, então sem esta checagem daria para
  -- gravar pagamento de quem não tem assinatura.
  SELECT data_vencimento, ciclo_dias INTO v_vencimento, v_ciclo
    FROM public.assinaturas WHERE tenant_id = p_tenant_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura não encontrada para o tenant %.', p_tenant_id;
  END IF;

  -- 20270116: o ciclo conta a partir do maior entre o vencimento e hoje,
  -- como a recarga online. Antes somava ao vencimento antigo, e quem estava
  -- atrasado mais de um ciclo continuava bloqueado depois de pagar.
  v_novo := GREATEST(v_vencimento, current_date) + v_ciclo;

  -- (2) Quem garante a idempotência é o índice único; aqui só
  -- traduzimos o erro do catálogo para uma frase que a plataforma
  -- entende.
  BEGIN
    INSERT INTO public.assinaturas_pagamentos (tenant_id, competencia, valor, metodo, confirmado_por, dias_adicionados)
    VALUES (p_tenant_id, v_competencia, p_valor, p_metodo, p_confirmado_por, v_novo - v_vencimento);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'A competência % já foi confirmada para este estabelecimento.',
      to_char(v_competencia, 'MM/YYYY')
      USING ERRCODE = 'unique_violation';
  END;

  -- (3) O status sai da data NOVA. As duas expressões leem a linha
  -- antes do UPDATE, sob o lock da própria linha, então não há leitura
  -- velha e um ciclo pago em cima de um atraso grande devolve
  -- 'carencia'/'bloqueado' honestamente em vez de 'ativo'.
  UPDATE public.assinaturas
     SET data_vencimento  = v_novo,
         status           = public.calcular_status_assinatura(v_novo, carencia_dias),
         ultima_renovacao = current_date
   WHERE tenant_id = p_tenant_id
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.estornar_pagamento_assinatura(p_pagamento_id uuid, p_motivo text, p_estornado_por text)
 RETURNS assinaturas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_tenant    uuid;
  v_estornado timestamptz;
  v_dias      integer;
  v_result    public.assinaturas;
BEGIN
  -- Mesma guarda da confirmação (decisão 027): quem paga a mensalidade
  -- não dá baixa nela, e muito menos desfaz a baixa. Primeira instrução
  -- do corpo — nada acontece antes de saber quem está chamando.
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Somente a plataforma pode cancelar um pagamento de assinatura.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_pagamento_id IS NULL THEN
    RAISE EXCEPTION 'Informe qual pagamento será cancelado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Motivo é obrigatório NO BANCO, não só na tela: o histórico é a
  -- única memória de por que um pagamento sumiu da conta.
  IF p_motivo IS NULL OR length(btrim(p_motivo)) < 3 THEN
    RAISE EXCEPTION 'Escreva o motivo do cancelamento — ele fica gravado no histórico.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Leitura sem lock só para descobrir o estabelecimento.
  SELECT tenant_id INTO v_tenant
    FROM public.assinaturas_pagamentos
   WHERE id = p_pagamento_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pagamento não encontrado no histórico deste estabelecimento.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Ordem de lock IGUAL à da renovação (assinaturas → pagamentos).
  -- Travar na ordem inversa abriria deadlock quando um estorno e uma
  -- confirmação do mesmo estabelecimento acontecem ao mesmo tempo.
  PERFORM 1 FROM public.assinaturas WHERE tenant_id = v_tenant FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura não encontrada para o estabelecimento deste pagamento.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Agora sim, sob o lock: reler o pagamento decide o duplo clique.
  -- Dois estornos simultâneos descontariam DOIS ciclos de um pagamento
  -- só, e o cliente ficaria bloqueado sem dever nada.
  SELECT estornado_em, dias_adicionados INTO v_estornado, v_dias
    FROM public.assinaturas_pagamentos
   WHERE id = p_pagamento_id
     FOR UPDATE;

  IF v_estornado IS NOT NULL THEN
    RAISE EXCEPTION 'Este pagamento já foi cancelado em %.', to_char(v_estornado, 'DD/MM/YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.assinaturas_pagamentos
     SET estornado_em   = now(),
         estornado_por  = p_estornado_por,
         estorno_motivo = btrim(p_motivo)
   WHERE id = p_pagamento_id;

  -- O inverso exato da confirmação: um ciclo a menos, status derivado
  -- da data NOVA. 'cancelado' é manual e nunca recalculado — mesma
  -- regra de `sincronizar_status_assinatura`.
  -- `ultima_renovacao` não pode continuar apontando para um pagamento
  -- que deixou de valer: vira a data do pagamento válido mais recente
  -- que sobrou (NULL se não sobrou nenhum). O UPDATE acima já marcou a
  -- linha estornada, então ela fica de fora desta conta.
  UPDATE public.assinaturas
     SET data_vencimento  = data_vencimento - coalesce(v_dias, ciclo_dias),
         status           = CASE
                              WHEN status = 'cancelado' THEN status
                              ELSE public.calcular_status_assinatura(
                                     data_vencimento - coalesce(v_dias, ciclo_dias), carencia_dias)
                            END,
         ultima_renovacao = (
           SELECT max(p.confirmado_em)::date
             FROM public.assinaturas_pagamentos p
            WHERE p.tenant_id = v_tenant
              AND p.estornado_em IS NULL
         )
   WHERE tenant_id = v_tenant
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.confirmar_renovacao_assinatura(uuid, date, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_renovacao_assinatura(uuid, date, numeric, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.estornar_pagamento_assinatura(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estornar_pagamento_assinatura(uuid, text, text) TO authenticated, service_role;
