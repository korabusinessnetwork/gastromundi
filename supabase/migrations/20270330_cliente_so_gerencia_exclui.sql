-- ══════════════════════════════════════════════════════════════════
-- 20270330 · Só a gerência ativa exclui cliente, e o banco confere o fiado.
-- Rodada 280 (TD068, item 5).
--
-- O DEFEITO
-- Excluir cliente era um UPDATE direto em clientes, feito pela tela: marcava
-- anonimizado e apagava os dados pessoais. A regra clientes_update_operacional
-- (20270117) deixa o caixa, e o garçom com a permissão Clientes, mudar qualquer
-- coluna do cadastro; só a tela escondia o botão. Pela API:
--   1. o caixa e o garçom com Clientes excluíam qualquer cliente;
--   2. excluíam o cliente com fiado em aberto, porque a trava do fiado morava só
--      na tela (e começava desligada enquanto o histórico carregava ou quando a
--      leitura falhava). A conta ficava presa a um cadastro sem nome nem
--      telefone, e ninguém mais cobrava;
--   3. a gerência apagava a linha com DELETE (clientes_delete_gerencia), o que
--      soltava o fiado do cliente (lancamentos.cliente_id vira NULL);
--   4. a data de nascimento ficava no cadastro excluído: a tela não a apagava.
-- Provado no cenário de banco 160.
--
-- O CONSERTO
-- 1. cliente_tem_fiado_em_aberto(id): a pergunta da tela (receita prevista ou
--    vencida do cliente, neste estabelecimento), respondida só à gerência ativa.
--    Para os outros, NULL: a RLS de lancamentos não deixa o caixa ler o fiado, e
--    a pergunta não pode ser um atalho para descobrir quem deve.
-- 2. excluir_cliente(id): o caminho da tela. Só gerente ou administrador ativo
--    no cadastro, no estabelecimento do login, com a mensalidade em dia. Trava a
--    linha do cliente antes de conferir o fiado (a venda fiado gravada ao mesmo
--    tempo, que aponta para o cliente, espera ou é esperada) e apaga os dados
--    pessoais. Cliente já excluído responde que está excluído, sem erro: a
--    resposta que se perdeu no caminho não trava a tela.
-- 3. O gatilho clientes_exclusao_protegida, para o UPDATE direto de usuário
--    comum (current_user 'authenticated' ou 'anon'):
--      mudar anonimizado: só a gerência ativa, e com o fiado conferido;
--      o excluído não muda mais (nem volta, nem ganha nome e telefone de novo).
--    E, por qualquer caminho, marcar como excluído apaga os dados pessoais.
--    Decide por current_user, e não pelo token, pelo motivo da 20270130: dentro
--    de excluir_cliente (SECURITY DEFINER) current_user é o dono, e por isso o
--    gatilho NÃO pode ser SECURITY DEFINER, ou a trava nunca agiria.
-- 4. Ninguém apaga a linha do cliente: sai clientes_delete_gerencia e entra uma
--    RESTRICTIVE de DELETE sempre falsa. O app nunca apagou cliente; excluir é
--    apagar os dados e manter a linha, para as vendas e o fiado continuarem
--    apontando para ela (CLIENTES.md, Exceções).
--
-- O QUE CONTINUA IGUAL
-- - As edições comuns do cadastro (nome, telefone, documento, endereço,
--   nascimento, observações) do caixa, do garçom com Clientes e da gerência.
-- - O cadastro de cliente novo, a leitura e a regra do garçom (pode_ver_clientes).
-- - As funções do banco que gravam cliente (o pedido do delivery) e o servidor
--   (service_role): não são usuário comum.
-- - O apagamento de um estabelecimento pelo Console (SECURITY DEFINER, como dono).
--
-- ORDEM DE PUBLICAÇÃO: o app desta rodada primeiro, esta migration logo depois.
-- Entre os dois, o app novo chama excluir_cliente, que ainda não existe, e a
-- exclusão diz "Não foi possível excluir o cliente agora. Tente de novo." sem
-- apagar nada. Na ordem inversa, o app antigo (o UPDATE direto) é recusado pelo
-- gatilho para quem não é gerência, que é o que se quer, e segue funcionando
-- para a gerência, com o fiado conferido.
--
-- PARA VOLTAR ATRÁS: DROP TRIGGER clientes_exclusao_protegida ON public.clientes;
-- DROP FUNCTION excluir_cliente(uuid), clientes_exclusao_protegida() e
-- cliente_tem_fiado_em_aberto(uuid); DROP POLICY clientes_sem_delete e recriar
-- clientes_delete_gerencia como na 20260722.
--
-- Idempotente: CREATE OR REPLACE, DROP ... IF EXISTS. RODAR MANUALMENTE no SQL
-- Editor do Supabase, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A pergunta do fiado, só para a gerência ─────────────────────
-- SECURITY DEFINER: responde pelo cadastro e pelo fiado inteiros, sem depender
-- do cargo do token (a caixa promovida a gerente, ainda com o token de caixa,
-- não enxergaria o fiado pela RLS de lancamentos). VOLATILE: cada chamada lê o
-- fiado como está agora, inclusive o que acabou de entrar.
CREATE OR REPLACE FUNCTION public.cliente_tem_fiado_em_aberto(p_cliente_id uuid)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
  SELECT CASE WHEN public.gestao_ativa_no_cadastro() IS TRUE THEN EXISTS (
    SELECT 1
      FROM public.lancamentos l
     WHERE l.tenant_id = public.tenant_atual_id()
       AND l.cliente_id = p_cliente_id
       AND l.tipo = 'receita'
       AND l.status IN ('previsto', 'vencido')
  ) END;
$$;

REVOKE ALL ON FUNCTION public.cliente_tem_fiado_em_aberto(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_tem_fiado_em_aberto(uuid) TO authenticated;

COMMENT ON FUNCTION public.cliente_tem_fiado_em_aberto(uuid) IS
  'Se o cliente tem fiado em aberto (receita prevista ou vencida) neste estabelecimento (20270330). Responde só à gerência ativa no cadastro; para os outros, NULL.';

-- ── 2. A trava do UPDATE direto ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.clientes_exclusao_protegida()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Excluir é apagar os dados pessoais, por qualquer caminho.
  IF NEW.anonimizado IS TRUE AND OLD.anonimizado IS NOT TRUE THEN
    NEW.nome := 'Cliente removido';
    NEW.telefone := NULL;
    NEW.documento := NULL;
    NEW.documento_tipo := NULL;
    NEW.endereco := NULL;
    NEW.observacoes := NULL;
    NEW.data_nascimento := NULL;
  END IF;

  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF OLD.anonimizado IS TRUE THEN
    RAISE EXCEPTION 'Este cliente foi excluído e não pode mais ser alterado.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.anonimizado IS DISTINCT FROM OLD.anonimizado THEN
    IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
      RAISE EXCEPTION 'Só o gerente ou o administrador exclui cliente.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF public.cliente_tem_fiado_em_aberto(OLD.id) IS NOT FALSE THEN
      RAISE EXCEPTION 'Este cliente ainda tem fiado em aberto. Registre o pagamento das contas em aberto antes de excluir.'
        USING ERRCODE = 'GMK01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.clientes_exclusao_protegida() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clientes_exclusao_protegida ON public.clientes;
CREATE TRIGGER clientes_exclusao_protegida
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.clientes_exclusao_protegida();

-- ── 3. A exclusão ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.excluir_cliente(p_cliente_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_anonimizado boolean;
BEGIN
  -- O cargo e o estabelecimento pelo cadastro de quem chama, agora: o
  -- rebaixado e o desligado, com o token antigo, não passam.
  IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só o gerente ou o administrador exclui cliente.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_cliente_id IS NULL THEN
    RAISE EXCEPTION 'Escolha o cliente que vai ser excluído.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A trava vem antes da conferência do fiado: a venda fiado que aponta para
  -- este cliente e ainda não terminou é esperada, e entra na conta.
  SELECT c.anonimizado INTO v_anonimizado
    FROM public.clientes c
   WHERE c.id = p_cliente_id AND c.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    -- A mesma resposta para o id que não existe e para o de outra loja.
    RAISE EXCEPTION 'Este cliente não está no cadastro deste estabelecimento.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_anonimizado IS TRUE THEN
    RETURN jsonb_build_object('excluido', true, 'ja_excluido', true);
  END IF;

  IF public.cliente_tem_fiado_em_aberto(p_cliente_id) IS NOT FALSE THEN
    RAISE EXCEPTION 'Este cliente ainda tem fiado em aberto. Registre o pagamento das contas em aberto antes de excluir.'
      USING ERRCODE = 'GMK01';
  END IF;

  UPDATE public.clientes
     SET anonimizado = true,
         nome = 'Cliente removido',
         telefone = NULL,
         documento = NULL,
         documento_tipo = NULL,
         endereco = NULL,
         observacoes = NULL,
         data_nascimento = NULL,
         updated_at = now()
   WHERE id = p_cliente_id AND tenant_id = v_tenant;

  RETURN jsonb_build_object('excluido', true, 'ja_excluido', false);
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_cliente(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_cliente(uuid) TO authenticated;

COMMENT ON FUNCTION public.excluir_cliente(uuid) IS
  'Exclui um cliente (20270330): só gerente ou administrador ativo no cadastro, no estabelecimento do login e com a mensalidade em dia; recusa o cliente com fiado em aberto (GMK01); apaga os dados pessoais e mantém a linha, para as vendas e o fiado continuarem apontando para ela.';

-- ── 4. Ninguém apaga a linha do cliente ────────────────────────────
DROP POLICY IF EXISTS clientes_delete_gerencia ON public.clientes;
DROP POLICY IF EXISTS clientes_sem_delete ON public.clientes;
CREATE POLICY clientes_sem_delete ON public.clientes AS RESTRICTIVE FOR DELETE
  USING (false);

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270330_cliente_so_gerencia_exclui');
