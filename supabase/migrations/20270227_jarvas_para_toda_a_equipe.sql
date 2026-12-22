-- ══════════════════════════════════════════════════════════════════
-- 20270227 · O Jarvas para toda a equipe, ou só para a gerência: a escolha
--            é do estabelecimento, em Configurações, Geral.
--
-- O PEDIDO (dono, 2026-12-22)
-- "Lá no menu de configuração do sistema, bota uma opção para desabilitar ou
-- habilitar o Jarvas para funcionários e caixa, esse tipo de coisa. Ou para
-- deixar só para gerência, para o cara do estabelecimento poder mudar isso
-- aí." Antes ele tinha escolhido abrir o Jarvas para todos.
--
-- ANTES (20270222): jarvas_portas_do_login() recusava todo cargo fora de
-- administrador e gerente com 'Só o administrador ou o gerente conversam com o
-- Jarvas.', mesmo com a permissão Jarvas ligada para a pessoa.
--
-- DEPOIS: a chave 'jarvas_para' da tabela config, por estabelecimento, valor
-- jsonb texto:
--   "todos"    (o padrão, também quando a chave falta ou vem torta):
--              administrador, gerente, caixa e garçom.
--   "gerencia": só administrador e gerente, como antes.
-- A permissão Jarvas:
--   - administrador e gerente: a regra de antes (a do funcionário, senão a do
--     cargo neste estabelecimento, senão o padrão de roles.js);
--   - caixa e garçom com "todos": a do funcionário decide quando a chave
--     existe (o administrador tira uma pessoa em Configurações, Usuários);
--     sem ela, libera. A matriz role_permissions fica de fora para esses dois
--     cargos de propósito: o controle por cargo deles é a própria opção do
--     estabelecimento, e o padrão de roles.js (desligado para caixa e garçom)
--     ainda vale para o resto do app. Ler a matriz aqui faria a opção "toda a
--     equipe" não abrir nada para quem nunca mexeu na matriz.
--   - qualquer outro cargo (não há outro de estabelecimento hoje; o papel
--     plataforma não pertence a estabelecimento): recusa, sem permissão.
-- Na recusa por cargo, o código continua 'cargo' (a função de borda já
-- publicada traduz o código, não o texto) e a frase passa a ser 'O Jarvas está
-- liberado só para a gerência neste estabelecimento. O administrador muda isso
-- em Configurações.'
--
-- O resto da função é o mesmo da 20270222: o estabelecimento do login
-- (tenant_atual_id(), nunca parâmetro), o plano com o módulo jarvas, a
-- mensalidade em dia, o cadastro ativo, o limite do plano, SECURITY DEFINER,
-- search_path fixo e fechada a todos (só jarvas_consumir_pergunta,
-- jarvas_perguntas_restantes e jarvas_contar_uso_do_painel chamam). Essas três
-- não mudam: elas já leem as portas daqui.
--
-- A gravação da chave usa a regra de acesso que a config já tem: gerente e
-- administrador gravam, o caixa não (config_write_gerente_admin e
-- config_write_caixa_sessao, 20270215). A leitura do estabelecimento do login
-- é feita aqui dentro, como dono, pelo tenant_id explícito.
--
-- Idempotente: CREATE OR REPLACE, REVOKE. Não grava nenhuma linha em config:
-- quem não escolheu fica com "todos".
-- ══════════════════════════════════════════════════════════════════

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
  v_para   text;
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
  -- pergunta não chega a ser contada.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RETURN jsonb_build_object('liberado', false, 'codigo', 'mensalidade',
      'motivo', 'O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.', 'limite', 0);
  END IF;

  -- O cadastro ativo do login neste estabelecimento: o funcionário desligado
  -- ou rebaixado, com o token ainda valendo, não leva o que o cadastro não dá.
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

  -- Quem pode usar, escolhido pelo estabelecimento. Só o texto "gerencia"
  -- fecha; chave ausente, nula ou torta fica no padrão, "todos".
  SELECT c.value #>> '{}'
    INTO v_para
    FROM public.config c
   WHERE c.tenant_id = v_tenant
     AND c.key = 'jarvas_para';
  IF v_para IS DISTINCT FROM 'gerencia' THEN
    v_para := 'todos';
  END IF;

  IF v_cargo IN ('admin', 'gerente') THEN
    -- A permissão Jarvas da gerência, como o app lê (mesclarPermissoes): a do
    -- funcionário, quando a chave existe; senão a do cargo neste
    -- estabelecimento; senão o padrão do cargo. Só true vale sim.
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
  ELSIF v_cargo IN ('caixa', 'garcom') THEN
    IF v_para <> 'todos' THEN
      RETURN jsonb_build_object('liberado', false, 'codigo', 'cargo',
        'motivo', 'O Jarvas está liberado só para a gerência neste estabelecimento. O administrador muda isso em Configurações.', 'limite', 0);
    END IF;
    -- Caixa e garçom com "todos": a exceção da própria pessoa decide quando
    -- existe; sem ela, libera. A matriz por cargo não entra (ver o cabeçalho).
    IF jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'jarvas' THEN
      v_pode := v_pessoa ->> 'jarvas' = 'true';
    ELSE
      v_pode := true;
    END IF;
  ELSE
    -- Cargo que o app não conhece: nenhuma permissão (fail-closed, como o
    -- getPermissions de roles.js).
    v_pode := false;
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

-- Só as funções do Jarvas da 20270222 chamam (elas rodam como dono).
REVOKE ALL ON FUNCTION public.jarvas_portas_do_login() FROM PUBLIC, anon, authenticated, service_role;

SELECT public.vigia_aceitar('20270227_jarvas_para_toda_a_equipe');
