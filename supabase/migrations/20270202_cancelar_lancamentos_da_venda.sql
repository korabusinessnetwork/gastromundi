-- ══════════════════════════════════════════════════════════════════
-- 20270202 · Venda cancelada pelo caixa cancela o lançamento dela
--            (TD029, rodada 201)
--
-- O DEFEITO
-- Quem cancela uma venda fechada é a sessão de quem está no caixa (a senha do
-- gerente só autoriza). Em `lancamentos` o cargo caixa só tem a regra de
-- INSERT da receita da venda (lancamentos_insert_venda_caixa, 20260722), sem
-- UPDATE nem SELECT. O app cancelava o lançamento com um UPDATE direto na
-- tabela, que para o caixa pega zero linhas sem erro: a venda ficava
-- cancelada e a receita dela (ou o fiado do cliente) continuava valendo no
-- Financeiro. Desde a rodada 189 a janela "Venda cancelada" só avisava.
--
-- A CORREÇÃO
-- cancelar_lancamentos_da_venda(venda, motivo) cancela pelo banco, como dono,
-- e devolve quantos lançamentos cancelou. Por rodar como dono ela passa por
-- cima das regras da tabela, então refaz cada recorte que elas faziam:
--   1. cargo: só caixa, gerente ou admin (app_metadata.gastro_role, como as
--      regras); o garçom é recusado;
--   2. estabelecimento: o do login (tenant_atual_id()), na venda e no
--      lançamento; venda de outro estabelecimento é "não encontrada";
--   3. mensalidade: estabelecimento bloqueado é recusado, como as regras
--      RESTRICTIVE de assinatura de 20260720 já recusam na tabela;
--   4. a venda tem de estar cancelada. Com isso a função não dá ao caixa
--      nenhum poder novo: ele só desfaz no Financeiro o que já desfez na
--      venda, e venda cancelada não volta a valer (gatilho de 20270109).
-- Só o lançamento de origem venda daquela venda muda, e o que já estava
-- cancelado fica como está (guarda quem cancelou antes e por quê).
-- Quem cancelou vem do login (o cadastro do funcionário), e não do aparelho,
-- pelo mesmo motivo de 20270113: nome mandado pelo app pode ser de outro.
-- As colunas são as que o app gravava (status, cancelado_por, cancelado_em,
-- motivo_cancelamento, de 20261217).
--
-- A tabela continua fechada para o caixa: nenhuma regra nem permissão de
-- tabela nova. Fica de fora: o lançamento que ainda está na fila sem internet
-- quando a venda é cancelada sobe depois como ativo.
--
-- Recusas:
--   42501  cargo sem permissão, ou estabelecimento bloqueado pela mensalidade
--   P0002  venda que não existe neste estabelecimento
--   55000  venda que não foi cancelada
--
-- Idempotente: CREATE OR REPLACE. RODAR MANUALMENTE no SQL Editor.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.cancelar_lancamentos_da_venda(p_venda_id text, p_motivo text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant    uuid := public.tenant_atual_id();
  v_cancelada boolean;
  v_quem      text;
  v_total     integer;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode cancelar lançamentos do Financeiro.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Sem estabelecimento no login, v_tenant é nulo e nada casa: a venda é
  -- "não encontrada", nunca a de outro estabelecimento.
  SELECT v.cancelada INTO v_cancelada
    FROM public.vendas v
   WHERE v.id = p_venda_id
     AND v.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada neste estabelecimento.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_cancelada IS NOT TRUE THEN
    RAISE EXCEPTION 'Esta venda não está cancelada, e o lançamento dela só é cancelado junto com ela.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  SELECT COALESCE(NULLIF(u.name, ''), u.username) INTO v_quem
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;

  UPDATE public.lancamentos l
     SET status = 'cancelado',
         cancelado_por = v_quem,
         cancelado_em = now(),
         motivo_cancelamento = p_motivo
   WHERE l.venda_id = p_venda_id
     AND l.origem = 'venda'
     AND l.tenant_id = v_tenant
     AND l.status <> 'cancelado';
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_lancamentos_da_venda(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_lancamentos_da_venda(text, text) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270202_cancelar_lancamentos_da_venda');
