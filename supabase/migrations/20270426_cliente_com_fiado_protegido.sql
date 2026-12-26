-- ══════════════════════════════════════════════════════════════════
-- 20270426 · Cliente com fiado não perde o nome nem o telefone, e cliente
--            excluído não recebe venda nem fiado.
-- Rodada 313 (duas decisões do dono de 2026-12-26, as duas com a resposta
-- recomendada).
--
-- O DEFEITO
-- (a) A regra clientes_update_operacional (20270117) deixa o caixa, e o garçom
--     com a permissão Clientes, mudar qualquer coluna do cadastro. O gatilho da
--     20270330 só cuida da exclusão: pela edição comum, eles apagavam o nome e o
--     telefone de um cliente que deve. A conta continuava presa ao cadastro, sem
--     a quem cobrar. A tela não deixa salvar nome ou telefone vazio, mas o
--     pedido que chega por fora da tela passava. Resíduo registrado na rodada
--     280 (specs/tela-e-servidor-concordam.md).
-- (b) O banco aceitava gravar venda e fiado novos para um cliente já excluído,
--     se o pedido chegasse por fora da tela (a busca do app só mostra os
--     ativos). A venda e o fiado ficavam presos a um cadastro sem nome nem
--     telefone. Provado no cenário de banco 197.
--
-- O CONSERTO
-- (a) Gatilho clientes_quem_deve_mantem_contato (AFTER UPDATE OF nome,
--     telefone em clientes). Para quem grava pelo app e não é gerência ativa no
--     cadastro, recusa (GMK02) o UPDATE que deixa o nome em branco (vazio ou só
--     espaços, os invisíveis junto) ou o telefone sem os dez algarismos de DDD e
--     número, quando o cliente tem fiado em aberto: receita prevista ou vencida,
--     do estabelecimento dele, a mesma conta da tela e da exclusão. Trocar o nome
--     por outro, corrigir o telefone e editar o resto continuam. Sem fiado em
--     aberto, todos editam como antes. A gerência continua podendo apagar.
--     SECURITY DEFINER para ler o fiado, que a RLS de lancamentos esconde do
--     caixa. Por isso decide quem grava pelo token (auth.role()), como
--     venda_so_cancelamento: dentro de SECURITY DEFINER, current_user é sempre
--     o dono. O servidor e o dono do banco seguem livres (correção
--     administrativa). A exclusão tem a trava dela (clientes_exclusao_protegida,
--     um gatilho BEFORE, que roda antes deste) e não passa por esta.
--     A recusa diz à caixa que o cliente deve: a decisão do dono pede que a tela
--     avise por quê, e a mesma resposta já sairia de uma tentativa de apagar.
--     AFTER, e não BEFORE (ajuste 1 da revisão): o BEFORE respondia antes da
--     regra de acesso (WITH CHECK) e das regras da tabela (CHECK, NOT NULL), e a
--     tentativa que nunca gravaria, por um desses motivos ou junto com um
--     cliente excluído, dizia à caixa quem deve sem mudar nada. O AFTER roda
--     depois de tudo isso, no fim da instrução: a recusa só aparece quando a
--     gravação teria dado certo, e a exceção desfaz a instrução inteira do mesmo
--     jeito.
-- (b) Gatilho vendas_so_de_cliente_ativo e lancamentos_so_de_cliente_ativo
--     (BEFORE INSERT OR UPDATE OF cliente_id, tenant_id), os dois lugares onde a
--     venda e o fiado prendem o cliente. Recusa (GMK03) o cliente excluído, por
--     qualquer caminho de gravação: a função de venda do app, o INSERT direto, o
--     lançamento manual, a troca de cliente do lançamento, o dono do banco.
--     Gatilho, e não uma mudança em registrar_venda_completa, para não disputar
--     essa função com outras rodadas. Também recusa o cliente de outro
--     estabelecimento, com a frase do cliente de fora de excluir_cliente, a mesma
--     para o ativo e para o excluído: nada se descobre da outra loja.
--     Trava a linha do cliente (FOR KEY SHARE) antes de ler: a venda gravada
--     enquanto a exclusão do mesmo cliente termina espera a exclusão e enxerga o
--     cliente excluído (a exclusão já esperava a venda, 20270330).
--     O que já existia continua: a linha que já existe (o reenvio da fila, o
--     clique duplo, a resposta perdida) segue para a chave única, e a venda volta
--     'ja_existia'; o UPDATE que não muda o cliente nem o estabelecimento passa,
--     então a venda antiga de quem foi excluído continua podendo ser cancelada e
--     o fiado antigo, recebido. O SET NULL da chave estrangeira também passa.
--
-- A FILA SEM INTERNET
-- A venda guardada sem internet com um cliente que foi excluído nesse meio
-- tempo é recusada ao subir (GMK03). Como as outras recusas da fila (rodada
-- 212), ela fica guardada no aparelho, sem se perder, e o aviso das vendas
-- guardadas diz o motivo. A receita e o fiado dela esperam com ela.
--
-- O QUE CONTINUA IGUAL
-- - As regras de acesso (policies) de clientes, vendas e lancamentos: nenhuma
--   muda aqui.
-- - registrar_venda_completa e as outras funções de venda, a exclusão
--   (excluir_cliente e o gatilho dela) e a pergunta do fiado.
-- - O delivery: a venda dele não leva cliente_id, e ele só completa a data de
--   nascimento do cadastro.
--
-- ORDEM DE PUBLICAÇÃO: o app desta rodada primeiro, esta migration logo depois.
-- O app novo já trata as duas recusas (a frase do banco na edição do cliente e
-- no fechamento da conta, o motivo próprio na fila) e, sem a migration, nada
-- muda para ele. Na ordem inversa, o app antigo mostra a frase do banco na
-- edição (ele mostrava a mensagem do erro) e, no fechamento da conta, a frase
-- genérica de falha, sem perder nada.
--
-- PARA VOLTAR ATRÁS: DROP TRIGGER clientes_quem_deve_mantem_contato ON
-- public.clientes; DROP TRIGGER vendas_so_de_cliente_ativo ON public.vendas;
-- DROP TRIGGER lancamentos_so_de_cliente_ativo ON public.lancamentos; DROP
-- FUNCTION clientes_quem_deve_mantem_contato() e
-- venda_e_fiado_so_de_cliente_ativo().
--
-- Idempotente: CREATE OR REPLACE, DROP ... IF EXISTS. RODAR MANUALMENTE no SQL
-- Editor do Supabase, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O cliente que deve não perde o nome nem o telefone ──────────
CREATE OR REPLACE FUNCTION public.clientes_quem_deve_mantem_contato()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  -- Gatilho AFTER: o que ele devolve não conta, e a recusa desfaz a instrução.
  -- O servidor e o dono do banco seguem livres: correção administrativa.
  IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN
    RETURN NULL;
  END IF;

  -- A exclusão apaga os dados pela trava dela.
  IF NEW.anonimizado IS TRUE THEN
    RETURN NULL;
  END IF;

  -- Só o UPDATE que apaga o nome ou o telefone (sem os dez algarismos de DDD e
  -- número). Nome apagado é o vazio, ou o feito só de espaços e de caracteres
  -- que não aparecem na tela: o espaço rígido, o hífen invisível, o juntor de
  -- grafemas, as marcas de direção, os espaços de largura zero e os juntores
  -- (U+2000 a U+200F), os separadores e marcas de U+2028 a U+202F e de U+205F a
  -- U+206F, o espaço ideográfico, os preenchimentos do coreano, os seletores de
  -- variação e o BOM. O que não muda não conta: o cadastro antigo com telefone
  -- curto continua editável no resto.
  IF NOT (
       (NEW.nome IS DISTINCT FROM OLD.nome AND regexp_replace(coalesce(NEW.nome, ''), '[[:space:]\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0]', '', 'g') = '')
    OR (NEW.telefone IS DISTINCT FROM OLD.telefone AND length(regexp_replace(coalesce(NEW.telefone, ''), '[^0-9]', '', 'g')) < 10)
  ) THEN
    RETURN NULL;
  END IF;

  -- O cargo pelo cadastro de quem grava, agora, e não pelo token. O fiado em
  -- aberto é o da tela e o da exclusão: receita prevista ou vencida do cliente,
  -- no estabelecimento dele.
  IF public.gestao_ativa_no_cadastro() IS NOT TRUE AND EXISTS (
    SELECT 1
      FROM public.lancamentos l
     WHERE l.tenant_id = OLD.tenant_id
       AND l.cliente_id = OLD.id
       AND l.tipo = 'receita'
       AND l.status IN ('previsto', 'vencido')
  ) THEN
    RAISE EXCEPTION 'Este cliente tem fiado em aberto. Só o gerente ou o administrador pode apagar o nome ou o telefone dele.'
      USING ERRCODE = 'GMK02';
  END IF;
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.clientes_quem_deve_mantem_contato() IS
  'Gatilho AFTER (20270426): para quem grava pelo app e não é gerência ativa no cadastro, recusa (GMK02) apagar o nome ou o telefone do cliente com fiado em aberto, só depois da regra de acesso e das regras da tabela. Trocar por outro nome ou telefone continua. SECURITY DEFINER para ler o fiado; decide quem grava pelo token.';

REVOKE ALL ON FUNCTION public.clientes_quem_deve_mantem_contato() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clientes_quem_deve_mantem_contato ON public.clientes;
CREATE TRIGGER clientes_quem_deve_mantem_contato
  AFTER UPDATE OF nome, telefone ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.clientes_quem_deve_mantem_contato();

-- ── 2. Venda e fiado só de cliente ativo, deste estabelecimento ────
CREATE OR REPLACE FUNCTION public.venda_e_fiado_so_de_cliente_ativo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant   uuid;
  v_excluido boolean;
BEGIN
  IF NEW.cliente_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- O que não muda o cliente nem o estabelecimento passa: o cancelamento da
  -- venda antiga, a baixa do fiado antigo, o SET NULL da chave estrangeira.
  IF TG_OP = 'UPDATE'
     AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id
     AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN
    RETURN NEW;
  END IF;

  -- A linha que já existe segue para a chave única: o reenvio da fila, o
  -- clique duplo e a resposta perdida voltam como antes ('ja_existia' na venda,
  -- duplicada no lançamento, que o app conta como gravado). Nada é gravado.
  IF TG_OP = 'INSERT' THEN
    IF TG_TABLE_NAME = 'vendas' THEN
      IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id) THEN
        RETURN NEW;
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.lancamentos l WHERE l.id = NEW.id) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- A trava vem antes da leitura: a exclusão do mesmo cliente que está
  -- terminando é esperada, e a leitura enxerga o cliente como ela o deixou.
  SELECT c.tenant_id, c.anonimizado
    INTO v_tenant, v_excluido
    FROM public.clientes c
   WHERE c.id = NEW.cliente_id
   FOR KEY SHARE;
  IF NOT FOUND THEN
    -- O cliente que não existe fica com a chave estrangeira, como antes.
    RETURN NEW;
  END IF;

  -- O cliente de outro estabelecimento, pela linha ou pelo login: a mesma
  -- resposta para o ativo e para o excluído, e antes de qualquer outra.
  IF v_tenant IS DISTINCT FROM NEW.tenant_id
     OR v_tenant IS DISTINCT FROM coalesce(public.tenant_atual_id(), NEW.tenant_id) THEN
    RAISE EXCEPTION 'Este cliente não está no cadastro deste estabelecimento.'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_excluido IS TRUE THEN
    RAISE EXCEPTION 'Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.'
      USING ERRCODE = 'GMK03';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() IS
  'Gatilho (20270426) de vendas e lancamentos: recusa (GMK03) venda e fiado novos para cliente excluído, por qualquer caminho, e o cliente de outro estabelecimento (P0002). Trava o cliente antes de ler. A linha que já existe segue para a chave única, e o UPDATE que não muda o cliente passa.';

REVOKE ALL ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS vendas_so_de_cliente_ativo ON public.vendas;
CREATE TRIGGER vendas_so_de_cliente_ativo
  BEFORE INSERT OR UPDATE OF cliente_id, tenant_id ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_e_fiado_so_de_cliente_ativo();

DROP TRIGGER IF EXISTS lancamentos_so_de_cliente_ativo ON public.lancamentos;
CREATE TRIGGER lancamentos_so_de_cliente_ativo
  BEFORE INSERT OR UPDATE OF cliente_id, tenant_id ON public.lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.venda_e_fiado_so_de_cliente_ativo();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270426_cliente_com_fiado_protegido');
