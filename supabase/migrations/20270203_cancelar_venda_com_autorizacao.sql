-- ══════════════════════════════════════════════════════════════════
-- 20270203 · Cancelar venda com a senha do gerente conferida no banco
--            (TD035, rodada 205)
--
-- O DEFEITO
-- Cancelar uma venda fechada exigia a senha de gerente ou admin só na tela.
-- O app conferia a senha (verificar_senha_admin) e depois fazia um UPDATE
-- direto em `vendas`, que a regra vendas_all_caixa_up (20260722) e o gatilho
-- venda_so_cancelamento (20270109) deixam o caixa fazer nos quatro campos de
-- cancelamento. Pela API, o caixa cancelava a venda sem gerente nenhum, e
-- desde a rodada 201 isso cancela também o lançamento dela no Financeiro
-- (cancelar_lancamentos_da_venda, 20270202).
--
-- A CORREÇÃO
-- 1. cancelar_venda_fechada(venda, motivo, senha) cancela a venda inteira
--    num passo só, como dono. Por rodar como dono ela passa por cima das
--    regras de `vendas`, então refaz cada recorte que elas faziam, nesta
--    ordem:
--      cargo: só caixa, gerente ou admin (app_metadata.gastro_role); o
--        garçom é recusado (42501);
--      mensalidade: estabelecimento bloqueado é recusado (42501), como as
--        regras RESTRICTIVE de assinatura de 20260720;
--      motivo: não vazio e com até 200 letras, o teto da janela (22023);
--      venda: do estabelecimento do login (tenant_atual_id()); a de outro
--        estabelecimento é "não encontrada" (P0002), sem dizer que existe;
--        a já cancelada é recusada com o código próprio GMC01;
--      senha: pela própria verificar_senha_admin, com o mesmo limite de 5
--        falhas por minuto; o aviso de muitas tentativas sobe como está.
--    Só então marca a venda (quem cancelou vem do cadastro do login, e a
--    hora é a do banco, como na 20270202) e cancela os lançamentos de
--    origem venda dela pela cancelar_lancamentos_da_venda. Devolve
--    {"cancelada": true, "lancamentos_cancelados": n}.
--
--    A SENHA ERRADA DEVOLVE A RECUSA, NÃO LEVANTA ERRO: verificar_senha_admin
--    conta a falha numa tabela, e um RAISE aqui desfaria a transação
--    inteira, a contagem junto. O limite de tentativas deixaria de valer para
--    quem chama por aqui, e a função viraria um jeito de testar senhas sem
--    limite. Por isso a senha errada devolve
--    {"cancelada": false, "recusa": "senha_incorreta", "mensagem": ...}, com
--    a frase que a janela mostra.
--
-- 2. O gatilho venda_so_cancelamento continua fazendo tudo o que fazia e
--    passa a recusar que usuário comum mude direto na tabela qualquer um dos
--    quatro campos de cancelamento (42501): nem cancelar, nem reescrever o
--    motivo, quem cancelou ou a hora de uma venda já cancelada (a trilha do
--    cancelamento). "Usuário comum" é decidido por current_user
--    ('authenticated' ou 'anon'), e não por auth.role(): dentro da função
--    acima, que é SECURITY DEFINER, o token continua dizendo 'authenticated',
--    mas current_user é o dono, e é assim que ela passa. Pelo mesmo motivo a
--    função do gatilho NÃO é SECURITY DEFINER (molde em 20270130). O servidor
--    e o dono do banco seguem livres, e a passagem deles exige também que
--    current_user não seja o do app: um token de service_role com
--    current_user = authenticated não sai antes da recusa.
--
-- 3. Um gatilho novo no INSERT, venda_nasce_sem_cancelamento, recusa que
--    usuário comum insira uma venda já cancelada ou com algum campo da trilha
--    preenchido (42501). Sem ele, o caixa inseria pela API a venda já
--    cancelada, e o upsert levava o cancelamento pelo lado do INSERT. A
--    gravação do app (registrar_venda_completa, 20270110) não grava essas
--    colunas, e as vendas do delivery e das migrations rodam como dono: nada
--    que grava venda hoje passa a ser recusado.
--
-- Nenhuma regra nem permissão de tabela nova. O app novo cai no caminho de
-- antes quando esta função ainda não existe; o app velho (aberto antes do
-- deploy) deixa de cancelar depois desta migration, até recarregar.
--
-- Idempotente: CREATE OR REPLACE e DROP TRIGGER IF EXISTS. RODAR MANUALMENTE
-- no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.cancelar_venda_fechada(p_venda_id text, p_motivo text, p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_motivo      text := btrim(coalesce(p_motivo, ''));
  v_cancelada   boolean;
  v_quem        text;
  v_lancamentos integer;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode cancelar vendas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 200 THEN
    RAISE EXCEPTION 'O motivo do cancelamento passa de 200 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Sem estabelecimento no login, v_tenant é nulo e nada casa: a venda é
  -- "não encontrada", nunca a de outro estabelecimento. A trava da linha
  -- segura dois cancelamentos da mesma venda ao mesmo tempo.
  SELECT v.cancelada INTO v_cancelada
    FROM public.vendas v
   WHERE v.id = p_venda_id
     AND v.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada neste estabelecimento.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_cancelada IS TRUE THEN
    RAISE EXCEPTION 'Esta venda já foi cancelada.'
      USING ERRCODE = 'GMC01';
  END IF;

  -- Por último, para as recusas acima não gastarem tentativa. A errada
  -- devolve em vez de levantar erro: o erro desfaria a falha contada.
  IF public.verificar_senha_admin(p_senha) IS NOT TRUE THEN
    RETURN json_build_object(
      'cancelada', false,
      'recusa', 'senha_incorreta',
      'mensagem', 'Senha incorreta. Apenas admin ou gerente pode cancelar vendas.'
    );
  END IF;

  SELECT COALESCE(NULLIF(u.name, ''), u.username) INTO v_quem
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;

  UPDATE public.vendas v
     SET cancelada = true,
         motivo_cancelamento = v_motivo,
         cancelada_por = v_quem,
         cancelada_em = now()
   WHERE v.id = p_venda_id
     AND v.tenant_id = v_tenant;

  -- A venda já está cancelada nesta transação, que é o que a função dos
  -- lançamentos exige; ela refaz os mesmos recortes e só pega os de origem
  -- venda desta venda que ainda não estavam cancelados.
  v_lancamentos := public.cancelar_lancamentos_da_venda(p_venda_id, v_motivo);

  RETURN json_build_object('cancelada', true, 'lancamentos_cancelados', v_lancamentos);
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_venda_fechada(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_venda_fechada(text, text, text) TO authenticated;

-- ── O gatilho: venda fechada só muda no cancelamento, e o cancelamento
--    de usuário comum, com a trilha dele, só pela função acima ───────
CREATE OR REPLACE FUNCTION public.venda_so_cancelamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- O servidor (service role) e o dono do banco seguem livres: correção
  -- administrativa passa por eles, nunca pelo app. O token sozinho não basta:
  -- com claims de service_role e current_user = authenticated, sair aqui
  -- pulava a recusa dos quatro campos abaixo e deixava reescrever a trilha.
  -- O servidor de verdade roda com current_user = service_role.
  IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon')
     AND current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em']) THEN
    RAISE EXCEPTION 'Venda fechada não pode ser alterada. Para desfazer, cancele a venda.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.cancelada IS TRUE AND NEW.cancelada IS NOT TRUE THEN
    RAISE EXCEPTION 'Venda cancelada não volta a valer.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- TD035: usuário comum não mexe no cancelamento direto na tabela, nem para
  -- cancelar, nem para reescrever o motivo, quem cancelou ou a hora. Dentro
  -- de cancelar_venda_fechada, current_user é o dono, e ela passa.
  IF current_user IN ('authenticated', 'anon')
     AND (NEW.cancelada, NEW.motivo_cancelamento, NEW.cancelada_por, NEW.cancelada_em)
         IS DISTINCT FROM (OLD.cancelada, OLD.motivo_cancelamento, OLD.cancelada_por, OLD.cancelada_em) THEN
    RAISE EXCEPTION 'O cancelamento da venda só é feito na janela de cancelar venda, com a senha de gerente ou admin.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS venda_so_cancelamento ON public.vendas;
CREATE TRIGGER venda_so_cancelamento BEFORE UPDATE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_so_cancelamento();

-- ── A venda nova não nasce cancelada pelas mãos do usuário comum ──
-- Os gatilhos BEFORE INSERT rodam antes da conferência do ON CONFLICT, então
-- este pega também o upsert que traria o cancelamento no lado do INSERT.
CREATE OR REPLACE FUNCTION public.venda_nasce_sem_cancelamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND (NEW.cancelada IS TRUE
          OR NEW.motivo_cancelamento IS NOT NULL
          OR NEW.cancelada_por IS NOT NULL
          OR NEW.cancelada_em IS NOT NULL) THEN
    RAISE EXCEPTION 'Venda nova não entra cancelada. Para desfazer uma venda, use a janela de cancelar venda.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS venda_nasce_sem_cancelamento ON public.vendas;
CREATE TRIGGER venda_nasce_sem_cancelamento BEFORE INSERT ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_nasce_sem_cancelamento();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270203_cancelar_venda_com_autorizacao');
