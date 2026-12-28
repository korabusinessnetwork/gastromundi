-- ══════════════════════════════════════════════════════════════════
-- 20270313 · Só gerente e administrador ativos no cadastro mudam a
--            configuração do estabelecimento (a tabela config).
-- Rodada 253 (TD060).
--
-- O DEFEITO
-- A regra config_write_gerente_admin (20240108) olha só o cargo que está no
-- token. O token vale por até uma hora depois do login ou da última renovação,
-- e rebaixar ou desligar alguém não o invalida. Nesse intervalo, quem deixou de
-- ser gerente ou administrador gravava qualquer chave da config, e o valor
-- ficava. O caso que importa é limite_sangria: a função
-- registrar_movimento_caixa lê essa chave para decidir quem tira dinheiro do
-- caixa sem a senha do gerente. A gerente rebaixada para caixa subia o limite
-- com o token antigo e, com o token novo, tirava o dinheiro sem senha nenhuma.
-- Vale o mesmo para as formas de pagamento, a taxa de serviço, as categorias, a
-- impressão, as fichas técnicas e o caixa aberto. A 20270304 já fechou users e
-- role_permissions do mesmo jeito.
--
-- O CONSERTO
-- gestao_ativa_no_cadastro() diz se quem chama é, agora, gerente ou
-- administrador ativo deste estabelecimento no cadastro, e
-- caixa_ativo_no_cadastro() diz o mesmo do cargo caixa. Três regras RESTRICTIVE
-- em config (criar, mudar e excluir) exigem isso, POR CIMA das que já existem:
-- nenhuma regra antiga muda, e ninguém passa a poder mais do que podia.
--
-- O QUE CONTINUA IGUAL
-- - A leitura não muda: o app de todos os cargos lê a config para abrir.
-- - A caixa ativa continua gravando ponte_endereco, e só ele (20270215).
-- - abrir_caixa e fechar_caixa são SECURITY DEFINER do dono da tabela, que não
--   passa pela RLS, e já conferem o cadastro ativo.
-- - O servidor (service_role) ignora RLS: provisionamento, cadastro pelo site,
--   importação de dados e as outras funções de borda. Nenhuma grava em config.
-- - A mensalidade bloqueada continua bloqueando (config_assinatura_*), e o
--   isolamento por estabelecimento continua na config_tenant_isolation.
-- - O super-admin não é barrado por estas regras. Hoje nenhuma outra o deixa
--   gravar em config.
-- Com o token em dia ninguém perde nada: o gancho do token
-- (custom_access_token_hook) copia o cargo do mesmo cadastro ativo.
-- Provado no cenário de banco 143.
--
-- PODE SER APLICADA SOZINHA, antes ou depois do app desta rodada: nenhuma tela
-- depende dela. A 20270304, já aplicada, vem antes: é ela que impede o
-- administrador rebaixado de voltar o próprio cadastro.
--
-- ANTES DE APLICAR: rode a consulta só de leitura de
-- specs/so-gestao-ativa-muda-a-config.md, seção 9, que lista quem é da gestão e
-- ficaria sem salvar a configuração.
--
-- PARA VOLTAR ATRÁS: DROP POLICY nas três regras e DROP FUNCTION
-- gestao_ativa_no_cadastro() e caixa_ativo_no_cadastro().
--
-- Idempotente: CREATE OR REPLACE e DROP POLICY IF EXISTS. RODAR MANUALMENTE no
-- SQL Editor.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Quem chama, pelo cadastro ──────────────────────────────────
-- SECURITY DEFINER: lê users sem depender das regras de leitura de quem chama.
-- As duas só respondem sobre quem chama.
--
-- VOLATILE de propósito, e não STABLE, como na 20270304: a cada chamada elas
-- leem o cadastro como está naquele instante. Com STABLE, quem salvasse no mesmo
-- momento em que outra pessoa salva a mesma chave esperava a vez e, rebaixado
-- nesse meio tempo, gravava por cima, porque a conferência usaria a foto de
-- antes (cenário 143, bloco 9).
CREATE OR REPLACE FUNCTION public.gestao_ativa_no_cadastro()
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = public.tenant_atual_id()
       AND u.active IS TRUE
       AND u.role IN ('gerente', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.caixa_ativo_no_cadastro()
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = public.tenant_atual_id()
       AND u.active IS TRUE
       AND u.role = 'caixa'
  );
$$;

COMMENT ON FUNCTION public.gestao_ativa_no_cadastro() IS
  'Se quem chama é, agora, gerente ou administrador ativo deste estabelecimento no cadastro, e não só no token (20270313). Usada nas regras RESTRICTIVE de config.';
COMMENT ON FUNCTION public.caixa_ativo_no_cadastro() IS
  'Se quem chama é, agora, caixa ativo deste estabelecimento no cadastro, e não só no token (20270313). Usada nas regras RESTRICTIVE de config, para o endereço da Ponte.';

-- Quem está logado precisa executar: a regra roda com a permissão de quem chama.
REVOKE ALL ON FUNCTION public.gestao_ativa_no_cadastro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestao_ativa_no_cadastro() TO authenticated;
REVOKE ALL ON FUNCTION public.caixa_ativo_no_cadastro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.caixa_ativo_no_cadastro() TO authenticated;

-- ── 2. As três travas de config ───────────────────────────────────
-- O app grava com um upsert, que passa pela regra de criar e pela de mudar. O
-- nome da chave é conferido na linha de antes e na de depois: a gerente que virou
-- caixa não troca a linha da Ponte pela do limite.
DROP POLICY IF EXISTS config_insert_so_gestao_ativa ON public.config;
CREATE POLICY config_insert_so_gestao_ativa ON public.config AS RESTRICTIVE FOR INSERT
  WITH CHECK (
    public.gestao_ativa_no_cadastro()
    OR (key = 'ponte_endereco' AND public.caixa_ativo_no_cadastro())
    OR public.is_super_admin() IS TRUE
  );

DROP POLICY IF EXISTS config_update_so_gestao_ativa ON public.config;
CREATE POLICY config_update_so_gestao_ativa ON public.config AS RESTRICTIVE FOR UPDATE
  USING (
    public.gestao_ativa_no_cadastro()
    OR (key = 'ponte_endereco' AND public.caixa_ativo_no_cadastro())
    OR public.is_super_admin() IS TRUE
  )
  WITH CHECK (
    public.gestao_ativa_no_cadastro()
    OR (key = 'ponte_endereco' AND public.caixa_ativo_no_cadastro())
    OR public.is_super_admin() IS TRUE
  );

DROP POLICY IF EXISTS config_delete_so_gestao_ativa ON public.config;
CREATE POLICY config_delete_so_gestao_ativa ON public.config AS RESTRICTIVE FOR DELETE
  USING (
    public.gestao_ativa_no_cadastro()
    OR (key = 'ponte_endereco' AND public.caixa_ativo_no_cadastro())
    OR public.is_super_admin() IS TRUE
  );

SELECT public.vigia_aceitar('20270313_so_gestao_ativa_muda_a_config');
