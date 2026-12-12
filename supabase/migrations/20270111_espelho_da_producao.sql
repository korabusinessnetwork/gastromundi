-- ══════════════════════════════════════════════════════════════════
-- 20270111 · Espelho da produção (Onda 2, rodada 2.1 da revisão de 2026-12)
--
-- B-04 / X-16: produção tinha funções e colunas que não estavam em nenhuma
-- migration da main. Vieram dos commits 75368fe0, ab2e085d e 7ec97ee5 do ramo
-- claude/reorganizar-estrutura-pastas-y6itr8, que nunca foi mesclado, e foram
-- aplicadas direto no banco. Um banco recriado a partir do repositório saía
-- diferente da produção, e o que só existia no banco escapava da revisão e dos
-- guardas.
--
-- Esta migration copia, sem mudar nada, as definições que estão em produção em
-- 2026-12-12 (pg_get_functiondef), com as mesmas permissões, e as quatro
-- colunas. Aplicada em produção, não muda nada; num banco novo, reproduz a
-- produção. A função registrar_tentativa_login, que também só existia lá, foi
-- apagada pela 20270105 e não volta.
--
-- As guardas de plataforma dessas funções usam IS NOT TRUE (conferido pela
-- revisão). Idempotente.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.assinaturas ADD COLUMN IF NOT EXISTS isento_ate date;
ALTER TABLE public.assinaturas ADD COLUMN IF NOT EXISTS isencao_motivo text;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS termos_aceitos_em timestamp with time zone DEFAULT now();
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS termos_versao text DEFAULT '1';

CREATE OR REPLACE FUNCTION public.renomear_tenant(p_tenant_id uuid, p_nome text)
 RETURNS tenants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Mesmo teto do campo do formulário do Console (maxLength 80). Nome é
  -- rótulo de tela, não texto livre: acima disso ele quebra o card da lista
  -- e o texto de primeiro acesso mandado ao cliente.
  c_max_nome constant integer := 80;
  c_min_nome constant integer := 2;
  v_nome     text;
  v_tenant   public.tenants;
BEGIN
  -- ── Autorização: só a plataforma renomeia estabelecimento ────────
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode renomear um estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── Validação de entrada ─────────────────────────────────────────
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Espaço em branco não é nome. `btrim` antes de medir para que "   " caia
  -- na recusa de vazio, e não na de tamanho mínimo.
  v_nome := nullif(btrim(coalesce(p_nome, '')), '');

  IF v_nome IS NULL THEN
    RAISE EXCEPTION 'O nome do estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF length(v_nome) < c_min_nome THEN
    RAISE EXCEPTION 'O nome precisa ter ao menos % caracteres.', c_min_nome
      USING ERRCODE = 'check_violation';
  END IF;

  IF length(v_nome) > c_max_nome THEN
    RAISE EXCEPTION 'O nome é longo demais: o máximo é % caracteres.', c_max_nome
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── Escrita ──────────────────────────────────────────────────────
  -- Uma coluna só, e com WHERE: sem ele o UPDATE renomearia a base inteira.
  -- `id` é PRIMARY KEY, então isto nunca atinge mais de uma linha.
  UPDATE public.tenants
     SET nome = v_nome
   WHERE id = p_tenant_id
  RETURNING * INTO v_tenant;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN v_tenant;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.renomear_tenant(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renomear_tenant(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.definir_isencao_tenant(p_tenant_id uuid, p_isento_ate date, p_motivo text DEFAULT NULL::text)
 RETURNS assinaturas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Cortesia é sempre temporária por decisão de produto. Cinco anos é folgado
  -- para qualquer piloto/sócio real e ainda pega o ano digitado errado.
  c_teto_anos constant integer := 5;
  v_motivo    text;
  v_ass       public.assinaturas;
BEGIN
  -- ── Autorização: só a plataforma isenta alguém ───────────────────
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode isentar um estabelecimento da mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── Validação de entrada ─────────────────────────────────────────
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  IF p_isento_ate IS NOT NULL THEN
    -- Data no passado não isenta nada e ainda deixaria na tela a frase
    -- "cortesia até ontem", que lê como se estivesse valendo.
    IF p_isento_ate < current_date THEN
      RAISE EXCEPTION 'A cortesia tem de valer pelo menos até hoje.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF p_isento_ate > current_date + (c_teto_anos * 365) THEN
      RAISE EXCEPTION 'A cortesia não pode passar de % anos.', c_teto_anos
        USING ERRCODE = 'check_violation';
    END IF;

    -- Motivo obrigatório no BANCO, não só na tela: daqui a um ano ninguém
    -- lembra por que este estabelecimento não paga, e "não sei por quê" é
    -- como cortesia vira receita perdida em silêncio.
    IF v_motivo IS NULL OR length(v_motivo) < 3 THEN
      RAISE EXCEPTION 'Escreva o motivo da cortesia — ele fica gravado na assinatura.'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    -- Retirar a isenção limpa o motivo junto: motivo órfão sugeriria que a
    -- cortesia continua valendo.
    v_motivo := NULL;
  END IF;

  -- ── Escrita ──────────────────────────────────────────────────────
  -- tenant_id é PRIMARY KEY: este UPDATE nunca atinge mais de uma linha.
  -- NÃO toca em data_vencimento nem em status — isenção não é renovação, e
  -- empurrar o vencimento aqui seria um ciclo de graça por fora da 20260909.
  UPDATE public.assinaturas
     SET isento_ate     = p_isento_ate,
         isencao_motivo = v_motivo
   WHERE tenant_id = p_tenant_id
  RETURNING * INTO v_ass;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este estabelecimento não tem assinatura: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN v_ass;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.definir_isencao_tenant(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_isencao_tenant(uuid, date, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.exportar_dados_estabelecimento(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant  public.tenants;
  v_tabela  text;
  v_linhas  jsonb;
  v_dados   jsonb := '{}'::jsonb;
  v_total   integer := 0;
  v_n       integer;
BEGIN
  -- ── Autorização: só a plataforma exporta ─────────────────────────
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode exportar os dados de um estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_tenant FROM public.tenants WHERE id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- ── Varredura ────────────────────────────────────────────────────
  -- Ordem alfabética para que duas exportações do mesmo estabelecimento
  -- saiam iguais e possam ser comparadas — a de antes e a de depois de uma
  -- correção, por exemplo.
  FOR v_tabela IN
    SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name   = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name  = 'tenant_id'
       AND t.table_type   = 'BASE TABLE'
     ORDER BY c.table_name
  LOOP
    EXECUTE format(
      'SELECT jsonb_agg(to_jsonb(t)) FROM public.%I t WHERE t.tenant_id = $1',
      v_tabela
    ) USING p_tenant_id INTO v_linhas;

    v_linhas := coalesce(v_linhas, '[]'::jsonb);
    v_n      := jsonb_array_length(v_linhas);
    v_total  := v_total + v_n;

    -- Tabela vazia entra na exportação como `[]`, e não some. "Não temos
    -- nada de você nesta tabela" é uma resposta; a ausência da chave só
    -- levantaria a dúvida de se a varredura passou por ali.
    v_dados := v_dados || jsonb_build_object(v_tabela, v_linhas);
  END LOOP;

  RETURN jsonb_build_object(
    'estabelecimento', to_jsonb(v_tenant),
    'gerado_em',       now(),
    'total_de_linhas', v_total,
    'tabelas',         v_dados,
    -- Escrito na própria exportação para que quem receber o arquivo saiba o
    -- que NÃO está nele, sem precisar perguntar.
    'observacoes', jsonb_build_array(
      'Senhas não constam: elas vivem no serviço de autenticação, guardadas como hash, e não são legíveis nem por nós.',
      'Estão aqui todas as tabelas do sistema que guardam algo deste estabelecimento.'
    )
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.exportar_dados_estabelecimento(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exportar_dados_estabelecimento(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.apagar_dados_estabelecimento(p_tenant_id uuid, p_confirmacao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant     public.tenants;
  v_esperado   text;
  v_auth_ids   uuid[];
  v_emails     text[];
  v_pendentes  text[];
  v_proximas   text[];
  v_tabela     text;
  v_contagem   jsonb := '{}'::jsonb;
  v_total      integer := 0;
  v_n          integer;
BEGIN
  -- ── Autorização: só a plataforma apaga ───────────────────────────
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode apagar os dados de um estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Trava a linha antes de conferir a confirmação: entre ler e apagar, um
  -- segundo operador não muda o slug nem apaga o mesmo tenant por outra aba.
  SELECT * INTO v_tenant FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- ── Segunda prova humana ─────────────────────────────────────────
  -- O endereço (slug) é o que identifica o estabelecimento sem ambiguidade;
  -- se ele não existir, cai no nome. Comparação sem diferenciar maiúsculas
  -- e sem espaço nas pontas — o operador está digitando, não colando hash.
  v_esperado := lower(btrim(coalesce(nullif(btrim(coalesce(v_tenant.slug, '')), ''), v_tenant.nome)));

  IF lower(btrim(coalesce(p_confirmacao, ''))) IS DISTINCT FROM v_esperado THEN
    RAISE EXCEPTION 'Confirmação não confere. Para apagar, digite exatamente: %', v_esperado
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── Quem são as pessoas deste estabelecimento ────────────────────
  -- Coletado ANTES de qualquer DELETE: depois de apagar `public.users` não
  -- há mais como ligar o login ao estabelecimento, e as contas de acesso
  -- sobreviveriam à eliminação.
  SELECT array_agg(u.auth_id)
    INTO v_auth_ids
    FROM public.users u
   WHERE u.tenant_id = p_tenant_id
     AND u.auth_id IS NOT NULL;

  v_auth_ids := coalesce(v_auth_ids, ARRAY[]::uuid[]);

  SELECT array_agg(lower(au.email))
    INTO v_emails
    FROM auth.users au
   WHERE au.id = ANY (v_auth_ids)
     AND au.email IS NOT NULL;

  v_emails := coalesce(v_emails, ARRAY[]::text[]);

  -- ── Varredura de apagamento ──────────────────────────────────────
  -- As tabelas se referenciam entre si e não há ordem topológica escrita em
  -- lugar nenhum. Em vez de manter essa ordem à mão — que quebra calada no
  -- primeiro relacionamento novo — apaga-se na ordem que der: o que bater em
  -- chave estrangeira volta para a próxima passada, quando o filho dele já
  -- terá saído. Repete até a fila esvaziar. Se uma passada inteira não
  -- resolver nada, é ciclo real de dependência e a função para, sem apagar
  -- pela metade.
  v_pendentes := ARRAY(
    SELECT c.table_name::text
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name   = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name  = 'tenant_id'
       AND t.table_type   = 'BASE TABLE'
     ORDER BY c.table_name
  );

  WHILE array_length(v_pendentes, 1) IS NOT NULL LOOP
    v_proximas := ARRAY[]::text[];

    FOREACH v_tabela IN ARRAY v_pendentes LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', v_tabela)
          USING p_tenant_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_total    := v_total + v_n;
        v_contagem := v_contagem || jsonb_build_object(v_tabela, v_n);
      EXCEPTION WHEN foreign_key_violation THEN
        -- Ainda tem filho pendurado. Volta para a fila.
        v_proximas := v_proximas || v_tabela;
      END;
    END LOOP;

    IF array_length(v_proximas, 1) = array_length(v_pendentes, 1) THEN
      RAISE EXCEPTION 'Não foi possível apagar: as tabelas % dependem umas das outras em ciclo.',
        array_to_string(v_proximas, ', ')
        USING ERRCODE = 'foreign_key_violation';
    END IF;

    v_pendentes := v_proximas;
  END LOOP;

  -- ── As tabelas sem `tenant_id` que guardam identificador ─────────
  -- Nenhuma das duas é dado de negócio: são o controle de tentativas de
  -- senha. Mas guardam o e-mail de login e o id da conta das pessoas deste
  -- estabelecimento, então ficariam como rastro depois da eliminação.
  -- `planos`, `planos_modulos` e `addons` são catálogo da plataforma, iguais
  -- para todo mundo, e por isso não entram.
  IF array_length(v_emails, 1) IS NOT NULL THEN
    DELETE FROM public.login_tentativas WHERE email = ANY (v_emails);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('login_tentativas', v_n);
  END IF;

  IF array_length(v_auth_ids, 1) IS NOT NULL THEN
    DELETE FROM public.senha_admin_tentativas WHERE auth_id = ANY (v_auth_ids);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('senha_admin_tentativas', v_n);

    -- ── As contas de acesso ────────────────────────────────────────
    -- Por último entre os dados das pessoas: enquanto `public.users`
    -- existia, o `ON DELETE SET NULL` do `auth_id` teria apagado o vínculo
    -- e deixado a conta órfã em `auth.users`, viva e capaz de logar.
    -- Apagar a linha de `auth.users` leva junto identidades, sessões e
    -- refresh tokens, que são cascata dela.
    DELETE FROM auth.users WHERE id = ANY (v_auth_ids);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('auth.users', v_n);
  END IF;

  -- ── O cadastro do estabelecimento, por fim ───────────────────────
  DELETE FROM public.tenants WHERE id = p_tenant_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_total    := v_total + v_n;
  v_contagem := v_contagem || jsonb_build_object('tenants', v_n);

  RETURN jsonb_build_object(
    'ok',              true,
    'tenant_id',       p_tenant_id,
    'nome',            v_tenant.nome,
    'slug',            v_tenant.slug,
    'apagado_em',      now(),
    'total_de_linhas', v_total,
    'linhas',          v_contagem
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assinatura_ativa(p_tenant_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_data_vencimento date;
  v_carencia_dias   integer;
  v_status_cache    text;
  v_isento_ate      date;
  v_status          text;
BEGIN
  SELECT data_vencimento, carencia_dias, status, isento_ate
    INTO v_data_vencimento, v_carencia_dias, v_status_cache, v_isento_ate
  FROM public.assinaturas
  WHERE tenant_id = p_tenant_id;

  -- Billing não configurado ≠ inadimplência. Um estabelecimento sem linha de
  -- assinatura opera; o Console o mostra no topo do alerta de validade.
  IF NOT FOUND THEN
    RETURN true;
  END IF;

  -- Cancelado é estado MANUAL e ganha de tudo, inclusive de uma isenção
  -- esquecida: quem foi desligado não volta por uma cortesia antiga.
  IF v_status_cache = 'cancelado' THEN
    RETURN false;
  END IF;

  -- Cortesia dentro do prazo: passa sem olhar vencimento. O vencimento segue
  -- correndo por baixo — no dia seguinte ao fim da isenção a régua normal
  -- volta a valer sozinha, sem ninguém precisar lembrar de nada.
  IF v_isento_ate IS NOT NULL AND current_date <= v_isento_ate THEN
    RETURN true;
  END IF;

  v_status := public.calcular_status_assinatura(v_data_vencimento, v_carencia_dias);
  RETURN v_status IN ('ativo', 'carencia');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.assinatura_ativa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assinatura_ativa(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.limpar_reserva_mesa(mesa_numero text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Sem permissão para limpar reserva de mesa.';
  END IF;

  UPDATE public.mesas
     SET status_manual = 'livre',
         updated_at    = now()
   WHERE numero        = mesa_numero
     AND status_manual = 'reservada'
     AND tenant_id     = public.tenant_atual_id();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.limpar_reserva_mesa(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.limpar_reserva_mesa(text) TO authenticated, service_role;
