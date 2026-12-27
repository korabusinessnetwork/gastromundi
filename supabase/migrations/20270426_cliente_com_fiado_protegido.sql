-- ══════════════════════════════════════════════════════════════════
-- 20270426 · O contato do cliente só a gerência apaga, e cliente excluído
--            não recebe venda nem fiado.
-- Rodada 313 (duas decisões do dono de 2026-12-26, as duas com a resposta
-- recomendada, e a terceira no ajuste da revisão: "Fechar para todos").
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
-- (a) Gatilho clientes_contato_so_gerencia_apaga (AFTER UPDATE OF nome,
--     telefone em clientes). Para quem grava pelo app e não é gerência ativa no
--     cadastro, recusa (GMK02) o UPDATE que deixa QUALQUER cliente com o nome
--     sem nenhuma letra nem algarismo (o vazio, os espaços, os invisíveis de
--     qualquer faixa, a pontuação sozinha) ou com o telefone fora da regra de
--     telefoneValido (src/lib/telefone.js), a mesma da tela. Trocar o nome por
--     outro, corrigir o telefone e editar o resto continuam. A gerência continua
--     podendo apagar. Só conta o valor que muda de verdade.
--     Ajuste da revisão (decisão do dono, "Fechar para todos"): a primeira
--     versão recusava só para o cliente com fiado em aberto, e a resposta
--     diferente dizia à caixa quem deve. Pela API, o pedido que pede uma linha de
--     volta e altera duas é desfeito pelo PostgREST (PGRST116), e a caixa
--     descobria quem deve sem mudar nada: GMK02 se ele devia, PGRST116 se não.
--     Agora a resposta é a mesma para qualquer cliente, e o gatilho nem lê o
--     fiado. Por isso não precisa mais de SECURITY DEFINER. Decide quem grava
--     pelo token (auth.role()), como venda_so_cancelamento: o servidor e o dono
--     do banco seguem livres (correção administrativa). A exclusão tem a trava
--     dela (clientes_exclusao_protegida, um gatilho BEFORE) e não passa por esta.
--     AFTER, e não BEFORE (ajuste 1 da revisão): a recusa só aparece depois da
--     regra de acesso (WITH CHECK) e das regras da tabela (CHECK, NOT NULL), e a
--     exceção desfaz a instrução inteira do mesmo jeito.
--     O nome conta as letras e os algarismos pela classificação do banco, e a
--     migration começa conferindo que o banco reconhece letras acentuadas como
--     letras: sem isso, nada é aplicado.
-- (b) Gatilho vendas_so_de_cliente_ativo (BEFORE INSERT OR UPDATE OF
--     cliente_id, tenant_id) e lancamentos_so_de_cliente_ativo (o mesmo, mais
--     status, valor e tipo), os dois lugares onde a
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
--     Ajuste da revisão: no lançamento, o gatilho também olha o status, o valor
--     e o tipo, e o UPDATE que volta a pôr o cliente excluído devendo é recusado
--     (GMK03), mesmo sem trocar o cliente: reabrir o que já fechou (recebido,
--     cancelado ou pago de volta a previsto ou vencido) e aumentar a conta a
--     receber em aberto. Receber, cancelar, baixar, marcar como vencido e
--     diminuir continuam.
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
-- no fechamento da conta, o motivo próprio na fila), trava o Salvar com o mesmo
-- critério de nome e de telefone e, sem a migration, nada muda para ele. Na
-- ordem inversa, o app antigo mostra a frase do banco na edição (ele mostrava a
-- mensagem do erro) e, no fechamento da conta, a frase genérica de falha, sem
-- perder nada.
--
-- PARA VOLTAR ATRÁS: DROP TRIGGER clientes_contato_so_gerencia_apaga ON
-- public.clientes; DROP TRIGGER vendas_so_de_cliente_ativo ON public.vendas;
-- DROP TRIGGER lancamentos_so_de_cliente_ativo ON public.lancamentos; DROP
-- FUNCTION clientes_contato_so_gerencia_apaga() e
-- venda_e_fiado_so_de_cliente_ativo().
--
-- Idempotente: CREATE OR REPLACE, DROP ... IF EXISTS. RODAR MANUALMENTE no SQL
-- Editor do Supabase, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 0. O banco reconhece letras acentuadas como letras ───────────────
-- A regra do nome em branco (abaixo) conta as letras e os algarismos pela
-- classificação do próprio banco. Num banco que não reconhecesse "É" como letra,
-- o nome "Érica" continuaria valendo pelo "rica", mas um nome só de letras
-- acentuadas ou de outra escrita seria recusado para quem não é da gerência.
-- Antes de qualquer outra coisa, a conferência: se faltar, nada é aplicado.
DO $$
BEGIN
  IF NOT ('É' ~ '[[:alnum:]]' AND 'é' ~ '[[:alnum:]]' AND 'ç' ~ '[[:alnum:]]' AND 'ã' ~ '[[:alnum:]]' AND 'ô' ~ '[[:alnum:]]') THEN
    RAISE EXCEPTION 'Este banco não reconhece letras acentuadas como letras, e a regra do nome em branco depende disso. Nada foi aplicado.';
  END IF;
END
$$;

-- ── 1. Só a gerência deixa um cliente sem nome ou com telefone inválido ──
CREATE OR REPLACE FUNCTION public.clientes_contato_so_gerencia_apaga()
RETURNS trigger
LANGUAGE plpgsql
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

  -- Só o UPDATE que deixa o nome sem nenhuma letra nem algarismo, ou o telefone
  -- fora da regra de telefoneValido (src/lib/telefone.js): os algarismos, sem a
  -- máscara, são DDD de 11 a 99 e um celular de nove começando em 9 ou um fixo
  -- de oito sem 0 nem 1 na frente. O nome conta as letras de qualquer escrita e
  -- os algarismos, pela classificação do banco, depois de tirar os quatro
  -- preenchimentos do coreano (U+115F, U+1160, U+3164 e U+FFA0), que o banco
  -- conta como letra e não aparecem na tela. Assim o vazio, os espaços, os
  -- caracteres invisíveis de qualquer faixa e a pontuação sozinha são nome em
  -- branco, sem lista de caracteres a manter. O que não muda não conta: o
  -- cadastro antigo com telefone fora da regra continua editável no resto.
  IF NOT (
       (NEW.nome IS DISTINCT FROM OLD.nome AND regexp_replace(coalesce(NEW.nome, ''), '[\u115f\u1160\u3164\uffa0]', '', 'g') !~ '[[:alnum:]]')
    OR (NEW.telefone IS DISTINCT FROM OLD.telefone AND regexp_replace(coalesce(NEW.telefone, ''), '[^0-9]', '', 'g') !~ '^(1[1-9]|[2-9][0-9])(9[0-9]{8}|[2-9][0-9]{7})$')
  ) THEN
    RETURN NULL;
  END IF;

  -- O cargo pelo cadastro de quem grava, agora, e não pelo token. A resposta
  -- não depende do cliente: o gatilho nem olha o fiado.
  IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só o gerente ou o administrador pode deixar o cliente sem nome ou com um telefone inválido.'
      USING ERRCODE = 'GMK02';
  END IF;
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.clientes_contato_so_gerencia_apaga() IS
  'Gatilho AFTER (20270426): para quem grava pelo app e não é gerência ativa no cadastro, recusa (GMK02) deixar qualquer cliente sem nome (nenhuma letra nem algarismo) ou com o telefone fora da regra de telefoneValido, só depois da regra de acesso e das regras da tabela. A resposta não depende do fiado. Decide quem grava pelo token.';

REVOKE ALL ON FUNCTION public.clientes_contato_so_gerencia_apaga() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clientes_contato_so_gerencia_apaga ON public.clientes;
CREATE TRIGGER clientes_contato_so_gerencia_apaga
  AFTER UPDATE OF nome, telefone ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.clientes_contato_so_gerencia_apaga();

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
  -- Menos, no lançamento, o que volta a pôr o cliente devendo (ajuste da
  -- revisão): reabrir o que já fechou (recebido, cancelado ou pago de volta a
  -- previsto ou vencido) e aumentar a conta a receber em aberto (mais valor, ou
  -- a despesa em aberto que vira receita). Esses seguem para a conferência do
  -- cliente, como um fiado novo. O IF de dentro só é lido no lançamento: a venda
  -- não tem status, valor nem tipo.
  IF TG_OP = 'UPDATE'
     AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id
     AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN
    IF TG_TABLE_NAME <> 'lancamentos' THEN
      RETURN NEW;
    END IF;
    IF NOT (
         (OLD.status IN ('recebido', 'cancelado', 'pago') AND NEW.status IN ('previsto', 'vencido'))
      OR (NEW.tipo = 'receita' AND NEW.status IN ('previsto', 'vencido') AND (OLD.tipo <> 'receita' OR NEW.valor > OLD.valor))
    ) THEN
      RETURN NEW;
    END IF;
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
  'Gatilho (20270426) de vendas e lancamentos: recusa (GMK03) venda e fiado novos para cliente excluído, por qualquer caminho, e o cliente de outro estabelecimento (P0002). Trava o cliente antes de ler. A linha que já existe segue para a chave única, e o UPDATE que não muda o cliente passa, menos o lançamento reaberto ou aumentado do cliente excluído.';

REVOKE ALL ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS vendas_so_de_cliente_ativo ON public.vendas;
CREATE TRIGGER vendas_so_de_cliente_ativo
  BEFORE INSERT OR UPDATE OF cliente_id, tenant_id ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_e_fiado_so_de_cliente_ativo();

DROP TRIGGER IF EXISTS lancamentos_so_de_cliente_ativo ON public.lancamentos;
CREATE TRIGGER lancamentos_so_de_cliente_ativo
  BEFORE INSERT OR UPDATE OF cliente_id, tenant_id, status, valor, tipo ON public.lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.venda_e_fiado_so_de_cliente_ativo();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270426_cliente_com_fiado_protegido');
