-- ══════════════════════════════════════════════════════════════════
-- 20270425 · Só quem tem a permissão Relatórios libera o Relatório para o
--            Caixa (rodada 312). Decisão do dono (2026-12-26): "Quem libera
--            precisa ter a permissão Relatórios?" "Sim, só com Relatórios".
--
-- O DEFEITO
-- O cadeado do Relatório (rodada 280, 20270330) libera a tela para o Caixa
-- depois de o banco conferir o usuário e a senha digitados. A conferência era
-- a verificar_senha_admin (20270210), que só pergunta se o usuário é gerente ou
-- administrador ativo da loja do login. O gerente com a permissão Relatórios
-- desligada pelo administrador (no cargo, em Permissões por cargo, ou só no
-- cadastro dele, em Acesso deste funcionário) continuava liberando o
-- Relatório para o Caixa. Provado no cenário de banco 196, bloco 1.
--
-- A CORREÇÃO, e só ela
-- verificar_senha_relatorio(p_usuario, p_senha), só do cadeado. É o ramo do
-- usuário da verificar_senha_admin vigente (20270210), linha a linha:
--   sem login, senha vazia ou usuário vazio: recusa sem conferir nem contar;
--   a mesma tabela de tentativas (senha_admin_tentativas), com a linha criada
--     antes da conferência e travada, o mesmo limite de 5 falhas por minuto
--     por login, somadas com as da verificar_senha_admin e das conferências do
--     cancelamento, da sangria, do desconto e do estoque, e a mesma recusa de
--     muitas tentativas (o único RAISE: as outras recusas voltam como
--     resposta, para a falha contada não ser desfeita);
--   o acerto não apaga as falhas (TD043);
--   os mesmos candidatos: o usuário digitado, aparado e em minúsculas, com o
--     cadastro ativo, cargo gerente ou admin, na loja do login.
-- E mais duas coisas:
--   a permissão Relatórios do cadastro, lida na hora (não do token), como o
--     app calcula (mesclarPermissoes, src/constants/roles.js): a do
--     funcionário quando a chave existe, senão a do cargo nesta loja
--     (role_permissions), senão o padrão do cargo, que dá Relatórios ao
--     gerente e ao administrador. Só true vale sim. É a mesma leitura da
--     estoque_autorizador_pela_senha (20270211) para a permissão Estoque. O
--     administrador com Relatórios desligado no cadastro não libera, porque no
--     app ele também não tem (só Configurações é fixa do cargo);
--   o usuário que não é candidato (não existe, inativo, outro cargo, outra
--     loja) gasta uma conferência de senha à toa (bcrypt com o custo do
--     Supabase Auth), para o tempo da resposta não dizer quem existe.
-- Três respostas, em texto:
--   'liberado'         a senha confere e a pessoa tem Relatórios;
--   'sem_permissao'    a senha confere e a pessoa não tem Relatórios. Não diz
--                      mais do que a verificar_senha_admin já diz hoje a quem
--                      sabe a senha (que ela é de um gerente ativo da loja), e
--                      a tela precisa dela para não responder "senha
--                      incorreta" a quem digitou a senha certa;
--   'senha_incorreta'  todo o resto, a mesma resposta para senha errada,
--                      usuário que não existe, cadastro inativo, caixa,
--                      garçom e outra loja.
-- Toda resposta que não libera conta como falha, inclusive 'sem_permissao':
-- intercalar senhas certas sem a permissão não escapa do limite.
--
-- A verificar_senha_admin NÃO muda: o cancelamento, a sangria, o desconto e o
-- estoque seguem com as conferências de sempre (cenário 196, bloco 10, compara
-- as respostas antes e depois desta migration).
--
-- QUEM CHAMA: só authenticated (REVOKE de PUBLIC e anon; o padrão do Supabase
-- daria EXECUTE ao anon). O app chama pela RPC, na janela do cadeado.
--
-- ORDEM: a migration antes do deploy do app. Ela só cria uma função, que o app
-- de hoje não chama; o app desta rodada sem a função no banco diz "Não foi
-- possível validar a senha agora" e não libera nada (falha fechada).
--
-- PARA VOLTAR ATRÁS: o app volta a chamar a verificar_senha_admin; a função
-- pode ficar (ninguém mais a chama) ou sair com DROP FUNCTION.
--
-- Idempotente: CREATE OR REPLACE, REVOKE e GRANT. RODAR MANUALMENTE no SQL
-- Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.verificar_senha_relatorio(
  p_usuario text,
  p_senha text
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_ok        boolean := false;
  v_permissao boolean := false;
  v_caller    uuid    := auth.uid();
  v_falhas    integer := 0;
  v_inicio    timestamptz;
BEGIN
  IF v_caller IS NULL THEN
    RETURN 'senha_incorreta';
  END IF;

  IF p_senha IS NULL OR length(trim(p_senha)) = 0 THEN
    RETURN 'senha_incorreta';
  END IF;

  IF p_usuario IS NULL OR length(trim(p_usuario)) = 0 THEN
    RETURN 'senha_incorreta';
  END IF;

  -- O limite da verificar_senha_admin, na mesma tabela: 5 falhas por janela de
  -- 1 minuto por login, somadas entre as funções que conferem senha de
  -- gerência. O acerto não apaga as falhas (TD043). A linha existe antes da
  -- conferência, para chamadas ao mesmo tempo esperarem umas pelas outras no
  -- FOR UPDATE.
  INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio)
  VALUES (v_caller, 0, now())
  ON CONFLICT (auth_id) DO NOTHING;

  SELECT falhas, janela_inicio INTO v_falhas, v_inicio
  FROM public.senha_admin_tentativas
  WHERE auth_id = v_caller
  FOR UPDATE;

  IF FOUND AND v_inicio > now() - interval '1 minute' AND v_falhas >= 5 THEN
    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';
  END IF;

  -- Os candidatos da verificar_senha_admin com o usuário, e a permissão
  -- Relatórios do cadastro: a do funcionário, senão a do cargo nesta loja,
  -- senão o padrão do cargo (roles.js). O usuário é único na loja.
  SELECT (au.encrypted_password = crypt(p_senha, au.encrypted_password)),
         CASE
           WHEN jsonb_typeof(pu.permissions) = 'object' AND pu.permissions ? 'relatorio' THEN pu.permissions ->> 'relatorio' = 'true'
           WHEN jsonb_typeof(rp.permissions) = 'object' AND rp.permissions ? 'relatorio' THEN rp.permissions ->> 'relatorio' = 'true'
           ELSE pu.role IN ('admin', 'gerente')
         END IS TRUE
  INTO v_ok, v_permissao
  FROM public.users pu
  JOIN auth.users au ON au.id = pu.auth_id
  LEFT JOIN public.role_permissions rp ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role
  WHERE pu.username  = lower(trim(p_usuario))
    AND pu.active    = true
    AND pu.role     IN ('admin', 'gerente')
    AND pu.tenant_id = public.tenant_atual_id()
  LIMIT 1;
  IF NOT FOUND THEN
    PERFORM crypt(p_senha, gen_salt('bf', 10));
  END IF;

  v_ok        := COALESCE(v_ok, false);
  v_permissao := COALESCE(v_permissao, false);

  -- Toda resposta que não libera conta como falha, a sem permissão também.
  IF NOT (v_ok AND v_permissao) THEN
    INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio)
    VALUES (v_caller, 1, now())
    ON CONFLICT (auth_id) DO UPDATE
      SET falhas        = CASE WHEN public.senha_admin_tentativas.janela_inicio > now() - interval '1 minute'
                               THEN public.senha_admin_tentativas.falhas + 1
                               ELSE 1 END,
          janela_inicio = CASE WHEN public.senha_admin_tentativas.janela_inicio > now() - interval '1 minute'
                               THEN public.senha_admin_tentativas.janela_inicio
                               ELSE now() END;
  END IF;

  IF v_ok AND v_permissao THEN RETURN 'liberado'; END IF;
  IF v_ok THEN RETURN 'sem_permissao'; END IF;
  RETURN 'senha_incorreta';
END;
$$;

REVOKE ALL ON FUNCTION public.verificar_senha_relatorio(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verificar_senha_relatorio(text, text) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270425_relatorio_so_quem_tem_a_permissao');
