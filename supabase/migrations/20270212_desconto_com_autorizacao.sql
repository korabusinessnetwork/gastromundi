-- ══════════════════════════════════════════════════════════════════
-- 20270212 · Desconto no fechamento da comanda com a autorização do
--            gerente registrada no banco (TD036, quarta e última parte).
--            Rodada 210.
--
-- O DEFEITO
-- O checkout do computador pedia a senha de um gerente ou admin para dar
-- desconto, mas só na tela: o app conferia a senha (verificar_senha_admin) e
-- ligava um estado dele. A venda ia depois, pela registrar_venda_completa
-- (SECURITY INVOKER, 20270206), com valor_ajuste e total vindos do aparelho,
-- e o banco não conferia nada além de total >= 0 (20270118). Pela API, o
-- caixa gravava venda com qualquer desconto, até a conta inteira, sem senha
-- nenhuma; ou nem declarava o desconto: mandava valor_ajuste 0 e um total
-- menor que subtotal mais taxa. O POST direto em /rest/v1/vendas fazia o
-- mesmo (a regra vendas_all_caixa_up é FOR ALL).
--
-- A CORREÇÃO
-- A venda pode subir horas depois, pela fila sem internet, e a senha do
-- gerente não pode ficar guardada no aparelho. Por isso a autorização é
-- registrada no banco na hora de aplicar o desconto (que já exige internet),
-- ligada ao id da venda, e a venda a encontra quando chega.
--
-- 1. autorizacoes_desconto guarda, por estabelecimento e id de venda, o modo
--    (percentual ou fixo), o valor, a conta sobre a qual foi pedido, quem
--    pediu (o usuário de login), quem autorizou (o gerente ou admin dono da
--    senha) e quando. Uma por venda: a última autorização da venda vale. RLS
--    ligada, com a RESTRICTIVE de isolamento; leem gerente e admin do próprio
--    estabelecimento; ninguém escreve direto, só a função abaixo.
--
-- 2. autorizar_desconto(venda, modo, valor, base, senha) confere, nesta
--    ordem: o cargo do token (admin, gerente ou caixa) e o cadastro ativo do
--    login neste estabelecimento com um desses cargos (como a
--    registrar_movimento_caixa); a mensalidade; os parâmetros como o
--    validarAjuste do app (id da venda, modo, valor finito maior que zero, até
--    100 no percentual, até a conta no fixo; NaN e infinito recusados); que a
--    venda ainda não foi gravada (depois dela o desconto não muda mais); e,
--    por último, a senha, pela autorizador_pela_senha (o gerente ou admin
--    ativo do estabelecimento dono dela, com o limite de tentativas, e o
--    acerto sem apagar as falhas). A senha em branco pede a senha sem gastar
--    tentativa. A ERRADA DEVOLVE A RECUSA, NÃO LEVANTA ERRO: um RAISE
--    desfaria a falha contada. A certa grava a autorização e devolve quem
--    autorizou. Gerente e admin logados também digitam a senha (decisão do
--    dono).
--
-- 3. desconto_autorizado_da_venda(venda, desconto, base) diz só sim ou não:
--    há autorização desta venda, neste estabelecimento, que cubra o desconto?
--    No fixo, até o valor autorizado; no percentual, até o percentual sobre a
--    conta da própria venda (subtotal mais taxa, a mesma base do app); com 1
--    centavo de folga. Roda como dono para ler a tabela (que o caixa não lê),
--    e só responde dentro de um gatilho: chamada direta pela API devolve
--    falso.
--
-- 4. O gatilho venda_desconto_com_autorizacao (BEFORE INSERT em vendas)
--    confere, para o usuário comum (current_user 'authenticated' ou 'anon'):
--      a venda já gravada: passa sem conferência, porque o INSERT cai na
--        chave única e não grava nada (a registrar_venda_completa devolve
--        'ja_existia'; o upsert que tentasse trocar o desconto é recusado
--        pela venda_so_cancelamento). Ajuste 1 da revisão: sem isto, a venda
--        com desconto gravada sem autorização (antes desta migration, ou pelo
--        recuo do app) e reenviada pela fila, porque a resposta se perdeu,
--        recebia GMD01 para sempre e ficava guardada no aparelho com um aviso
--        falso. A consulta roda com o login de quem grava, recortada pelo
--        estabelecimento da venda: o id de outra loja não abre o atalho.
--      a taxa de serviço: negativa é recusada (GMD02). Ajuste 1 da revisão:
--        subtotal 100, taxa -50 e total 50 fechavam a conta e davam 50% de
--        desconto sem senha nem ajuste declarado. Nenhum produtor do app manda
--        taxa negativa.
--      a conta: total igual a greatest(0, round(subtotal + valor_taxa +
--        valor_ajuste, 2)), com 1 centavo de folga, a mesma conta do
--        checkout (useCheckout); sem subtotal, conta zero. Recusa com o
--        código próprio GMD02. Sem isto, a trava do desconto se contornava
--        mandando valor_ajuste 0 e um total menor.
--      o desconto: valor_ajuste negativo exige a autorização acima. Recusa
--        com o código próprio GMD01.
--    O acréscimo (valor_ajuste positivo) passa livre, sem senha (decisão do
--    integrador). Dentro da registrar_venda_delivery (SECURITY DEFINER), do
--    servidor e do dono do banco, current_user não é o do app, e eles passam:
--    a venda do delivery não é tocada. A função do gatilho NÃO é SECURITY
--    DEFINER (molde da 20270203). Os gatilhos BEFORE INSERT rodam antes da
--    chave única, então o reenvio da fila de uma venda que já existe passa
--    por aqui antes de cair no 'ja_existia': por isso a venda já gravada sai
--    logo no começo, como dito acima.
--
-- O QUE CONTINUA (resíduos registrados na spec): o subtotal e o preço de cada
-- item continuam vindo do aparelho (só o preço calculado no servidor fecha o
-- desconto disfarçado em preço ou em item); a taxa de serviço desligada
-- continua livre (o cliente pode recusar os 10%), mas negativa não; a soma
-- dos pagamentos não é conferida (troco).
--
-- Nenhuma regra nova em vendas. O app novo cai no caminho de antes quando a
-- autorizar_desconto ainda não existe; o app velho (aberto antes do deploy)
-- deixa de gravar venda com desconto depois desta migration, até trocar de
-- versão, e a venda com desconto que estava na fila dele fica guardada no
-- aparelho, com aviso, quando o app novo a reenvia. A aba velha que reenvia
-- a fila descarta a venda recusada, e também a que a aba nova do mesmo
-- aparelho já tinha guardado (a fila é uma só para todas as abas). Ajuste 2
-- da revisão: antes desta migration, em cada computador e celular de caixa,
-- recarregar a página (é o que faz o aparelho procurar a versão nova;
-- recarregar sozinho não troca a versão), esperar o aviso "Versão nova do
-- sistema pronta" e tocar em Atualizar; depois recarregar mais uma vez, com
-- internet, e conferir que o aviso não volta. Se, com internet, o aviso não
-- aparecer em meio minuto depois de recarregar, a aba já está na versão nova.
-- A aba que fica na frente o turno inteiro, aberta antes do deploy, não
-- procura a versão nova sozinha, e o aviso nunca aparece nela sem recarregar.
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE, DROP ... IF
-- EXISTS. RODAR MANUALMENTE no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As autorizações ────────────────────────────────────────────
-- venda_id sem chave estrangeira de propósito: a autorização nasce antes da
-- venda, que pode subir horas depois pela fila. O valor é percentual ou reais:
-- quatro casas guardam o percentual quebrado que a janela aceita (33,333%)
-- sem perder centavo na conta; o teto é o das colunas de dinheiro da venda.
CREATE TABLE IF NOT EXISTS public.autorizacoes_desconto (
  id             bigserial   PRIMARY KEY,
  tenant_id      uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  venda_id       text        NOT NULL,
  modo           text        NOT NULL CHECK (modo IN ('percentual', 'fixo')),
  valor          numeric(14,4) NOT NULL CHECK (valor > 0 AND valor NOT IN ('NaN'::numeric, 'Infinity'::numeric)),
  base           numeric(12,2),
  solicitado_por text        NOT NULL,
  autorizado_por text        NOT NULL,
  autorizado_em  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT autorizacoes_desconto_uma_por_venda UNIQUE (tenant_id, venda_id)
);

ALTER TABLE public.autorizacoes_desconto ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.autorizacoes_desconto FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.autorizacoes_desconto TO authenticated;

DROP POLICY IF EXISTS autorizacoes_desconto_select_gerencia ON public.autorizacoes_desconto;
CREATE POLICY autorizacoes_desconto_select_gerencia ON public.autorizacoes_desconto FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

DROP POLICY IF EXISTS autorizacoes_desconto_tenant_isolation ON public.autorizacoes_desconto;
CREATE POLICY autorizacoes_desconto_tenant_isolation ON public.autorizacoes_desconto AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.autorizacoes_desconto IS
  'Autorização do desconto de cada venda (20270212): quem pediu, o gerente ou admin dono da senha, o modo e o valor. Só autorizar_desconto escreve; gerente e admin leem. O gatilho venda_desconto_com_autorizacao exige uma para a venda com desconto.';

-- ── 2. Autorizar o desconto com a senha ───────────────────────────
CREATE OR REPLACE FUNCTION public.autorizar_desconto(p_venda_id text, p_modo text, p_valor numeric, p_base numeric, p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_venda       text := btrim(coalesce(p_venda_id, ''));
  v_pedido_por  text;
  v_base        numeric;
  v_autorizador text;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente', 'caixa') THEN
    RAISE EXCEPTION 'Seu usuário não pode dar desconto.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Quem pede é o cadastro do login neste estabelecimento, ativo e com um
  -- desses cargos: o funcionário desligado ou rebaixado, com o token ainda
  -- valendo, não passa.
  SELECT u.username INTO v_pedido_por
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role IN ('admin', 'gerente', 'caixa')
   ORDER BY u.id
   LIMIT 1;
  IF v_pedido_por IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode dar desconto.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Os parâmetros, como o validarAjuste do app.
  IF v_venda = '' OR char_length(v_venda) > 100 THEN
    RAISE EXCEPTION 'Venda sem identificador.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_modo IS NULL OR p_modo NOT IN ('percentual', 'fixo') THEN
    RAISE EXCEPTION 'Escolha se o desconto é em percentual ou em reais.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- O numeric do Postgres aceita NaN e infinito; a janela não.
  IF p_valor IS NULL OR p_valor = 'NaN'::numeric OR p_valor IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_valor <= 0 THEN
    RAISE EXCEPTION 'Informe um valor maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_modo = 'percentual' AND p_valor > 100 THEN
    RAISE EXCEPTION 'O desconto em percentual vai até 100.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A conta, em centavos e dentro de numeric(12,2), como as colunas da venda.
  IF p_base IS NOT NULL AND p_base <> 'NaN'::numeric AND p_base NOT IN ('Infinity'::numeric, '-Infinity'::numeric) AND p_base >= 0 AND p_base <= 9999999999.99 THEN
    v_base := round(p_base, 2);
  END IF;
  IF p_modo = 'fixo' AND v_base IS NULL THEN
    RAISE EXCEPTION 'Informe o valor da conta para o desconto em reais.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_modo = 'fixo' AND round(p_valor, 2) > v_base THEN
    RAISE EXCEPTION 'O desconto não pode ser maior que a conta.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A venda já gravada não muda mais: o desconto só vale na gravação.
  IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = v_venda AND v.tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'Esta venda já foi registrada, e o desconto dela não muda mais.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Por último, para as recusas acima não gastarem tentativa. Sem senha não
  -- gasta tentativa: a janela não deixa mandar em branco.
  IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL THEN
    RETURN json_build_object(
      'autorizado', false,
      'recusa', 'senha_necessaria',
      'mensagem', 'Digite a senha de um gerente ou admin para dar o desconto.'
    );
  END IF;

  -- A errada devolve em vez de levantar erro: o erro desfaria a falha contada.
  v_autorizador := public.autorizador_pela_senha(p_senha);
  IF v_autorizador IS NULL THEN
    RETURN json_build_object(
      'autorizado', false,
      'recusa', 'senha_incorreta',
      'mensagem', 'Senha incorreta. Apenas admin ou gerente pode dar desconto.'
    );
  END IF;

  INSERT INTO public.autorizacoes_desconto AS a (tenant_id, venda_id, modo, valor, base, solicitado_por, autorizado_por, autorizado_em)
  VALUES (v_tenant, v_venda, p_modo, p_valor, v_base, v_pedido_por, v_autorizador, now())
  ON CONFLICT (tenant_id, venda_id) DO UPDATE
     SET modo           = EXCLUDED.modo,
         valor          = EXCLUDED.valor,
         base           = EXCLUDED.base,
         solicitado_por = EXCLUDED.solicitado_por,
         autorizado_por = EXCLUDED.autorizado_por,
         autorizado_em  = EXCLUDED.autorizado_em;

  RETURN json_build_object(
    'autorizado', true,
    'autorizado_por', v_autorizador
  );
END;
$$;

REVOKE ALL ON FUNCTION public.autorizar_desconto(text, text, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.autorizar_desconto(text, text, numeric, numeric, text) TO authenticated;

-- ── 3. A autorização cobre o desconto? ────────────────────────────
-- Só sim ou não, e só para o gatilho da venda: o caixa não lê a tabela, e a
-- chamada direta pela API (fora de gatilho) devolve falso. A execução fica
-- com o authenticated porque o gatilho roda como quem grava a venda.
CREATE OR REPLACE FUNCTION public.desconto_autorizado_da_venda(p_venda_id text, p_desconto numeric, p_base numeric)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() < 1 THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM public.autorizacoes_desconto a
     WHERE a.tenant_id = public.tenant_atual_id()
       AND a.venda_id = p_venda_id
       AND p_desconto <= CASE WHEN a.modo = 'fixo' THEN a.valor
                              ELSE round(greatest(coalesce(p_base, 0), 0) * a.valor / 100, 2)
                         END + 0.01
  );
END;
$$;

REVOKE ALL ON FUNCTION public.desconto_autorizado_da_venda(text, numeric, numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desconto_autorizado_da_venda(text, numeric, numeric) TO authenticated;

-- ── 4. O gatilho da venda ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.venda_desconto_com_autorizacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_base numeric;
BEGIN
  -- Dentro da registrar_venda_delivery, do servidor e do dono do banco,
  -- current_user não é o do app, e eles passam. O token não decide: dentro da
  -- função ele continua dizendo 'authenticated'.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  -- A venda já gravada (o reenvio da fila com a resposta perdida, o Receber
  -- repetido) segue para a chave única, que não grava nada: a
  -- registrar_venda_completa devolve 'ja_existia', e o upsert que tentasse
  -- trocar o desconto é recusado pela venda_so_cancelamento. A consulta roda
  -- com o login de quem grava, no estabelecimento da venda.
  IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id AND v.tenant_id = NEW.tenant_id) THEN
    RETURN NEW;
  END IF;

  -- Taxa negativa é desconto sem senha e sem ajuste declarado; a conta abaixo
  -- fecharia com ela.
  IF NEW.valor_taxa < 0 THEN
    RAISE EXCEPTION 'A taxa de serviço da venda não pode ser negativa.'
      USING ERRCODE = 'GMD02';
  END IF;

  -- A conta do checkout: subtotal mais taxa, mais o ajuste, nunca abaixo de
  -- zero, em centavos, com 1 centavo de folga. NaN não passa (é maior que
  -- qualquer número).
  v_base := coalesce(NEW.subtotal, 0) + NEW.valor_taxa;
  IF abs(NEW.total - greatest(0, round(v_base + NEW.valor_ajuste, 2))) > 0.01 THEN
    RAISE EXCEPTION 'O total da venda não fecha com o subtotal, a taxa e o desconto ou acréscimo.'
      USING ERRCODE = 'GMD02';
  END IF;

  -- O desconto precisa da autorização registrada para esta venda. O
  -- acréscimo passa livre.
  IF NEW.valor_ajuste < 0
     AND public.desconto_autorizado_da_venda(NEW.id, -NEW.valor_ajuste, v_base) IS NOT TRUE THEN
    RAISE EXCEPTION 'Desconto sem a autorização de um gerente ou admin. Aplique o desconto de novo, com a senha.'
      USING ERRCODE = 'GMD01';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.venda_desconto_com_autorizacao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS venda_desconto_com_autorizacao ON public.vendas;
CREATE TRIGGER venda_desconto_com_autorizacao
  BEFORE INSERT ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_desconto_com_autorizacao();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270212_desconto_com_autorizacao');
