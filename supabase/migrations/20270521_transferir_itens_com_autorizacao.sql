-- ══════════════════════════════════════════════════════════════════
-- 20270521 · O garçom transfere itens pelo celular, com a senha de um gerente
--            ou administrador conferida no banco (rodada 342, TD116), e o
--            garçom não tira item pela API (a parte dele na TD040).
--            specs/transferir-itens-pelo-celular.md
--
-- O QUE FALTAVA
-- 1. O Palm não transferia itens entre comandas. Só a Frente de Caixa, que o
--    garçom não abre, com duas gravações do app em seguida. O dono decidiu em
--    2026-12-30: o garçom transfere, mas só com a senha de um gerente ou
--    administrador.
-- 2. O banco já aceitava dele o que a tela não oferecia: a regra
--    pending_all_auth deixa qualquer login do estabelecimento reescrever a
--    comanda. Pela API, sem senha nenhuma, o garçom baixava a quantidade ou o
--    preço de um item já lançado, tirava a linha e apagava a comanda inteira. A
--    senha na tela sozinha não valeria nada.
--
-- A CORREÇÃO
-- 1. transferir_itens_comanda faz a transferência inteira num passo só: tira da
--    origem, soma no destino (uma comanda aberta, ou uma nova), refaz os dois
--    totais, e tira das abertas a origem que ficou sem item ativo, com a cópia
--    no arquivo. Ou acontece tudo, ou nada. O molde é cancelar_itens_comanda
--    (20270209), nesta ordem:
--      quem: garçom, caixa, gerente ou administrador, ativo no cadastro
--        (42501). Só quem é caixa, gerente ou administrador no token E no
--        cadastro transfere sem senha: o rebaixado a garçom com o token velho
--        ainda valendo precisa dela;
--      mensalidade em atraso recusa (42501);
--      comandas: as do estabelecimento do login, travadas sempre na ordem do id
--        (duas transferências cruzadas não travam uma à outra). A de outro
--        estabelecimento, a que não existe e a que já fechou são a mesma recusa
--        (P0002). A do delivery (id dlv_) é recusada pelo próprio id, antes de
--        procurar;
--      comanda em uso por outro aparelho (a trava da Leva 14): recusa (GMC07), para
--        a conta não mudar com alguém recebendo o pagamento dela;
--      comanda nova com o nome de uma aberta: recusa (GMC08);
--      item: ainda ativo e com a quantidade pedida, senão GMC03;
--      senha: por último, pela autorizador_pela_senha (mesma tabela e mesmo
--        limite de tentativas). A errada DEVOLVE a recusa, para a tentativa
--        contada valer. A de quem não precisa dela nem é olhada: a resposta não
--        pode dizer se uma senha está certa.
--    A resposta que se perdeu no caminho: a tela manda a chave da tentativa
--    (p_transferencia), que fica gravada nas duas comandas, em itens_transferidos.
--    A mesma chave de novo devolve o que já aconteceu, sem transferir outra vez,
--    também com o destino já pago (a origem é quem diz).
--    O registro vai para operator_logs no mesmo passo, com a origem, o destino, os
--    itens e o nome de quem autorizou. A senha não entra em registro, erro nem
--    resposta.
--
-- 2. Na cozinha, o que muda de comanda leva a situação dele: a função passa ao
--    destino as mesmas unidades que o gatilho tira da origem (as menos
--    adiantadas, e entre iguais as mais novas), com as horas delas. Nada volta
--    para Aguardando nem some. E a linha que chega guarda a hora do lançamento em
--    `lancado_em`, com `launched_at` vazio: o computador do caixa imprime como
--    pedido novo toda comanda com um `launched_at` que ele ainda não viu, e a
--    transferência da Frente de Caixa sai em papel de novo na cozinha por isso
--    (resíduo do spec, ela não muda aqui). A cozinha_itens_da_comanda (20270311) passa a
--    ler o item sem a marca `transferencias` (item 3) e com o preço que falta como zero
--    (item 4): nenhum dos dois faz da linha outro item.
--
-- 3. A lista velha (fila sem internet, outro aparelho) não ressuscita item
--    transferido, nem apaga o que chegou. pending.itens_transferidos, que só as
--    funções do banco gravam, guarda o que cada transferência mudou em cada linha:
--    [{uid, chave, qtd}], qtd negativa na origem e positiva no destino. A linha leva
--    em `transferencias` as chaves por que passou, e o app as devolve com ela: a que
--    falta é a que o chamador não viu. gravar_itens_comanda soma essas diferenças à
--    quantidade que ele mandou, nunca abaixo de zero. A Frente de Caixa com a lista
--    atrasada, que somou duas cervejas numa linha em que o celular pôs mais uma, não
--    perde nem as dela nem a do celular. A linha que ele conhecia e tirou inteira
--    fica com o que ele não viu chegar: em p_base_uids, "uid#chave" diz o que ele via.
--    A unidade cancelada com senha também sai da quantidade dele quando o resto da linha
--    já saiu: com três cervejas na lista velha, uma cancelada e duas transferidas, sobrava
--    uma, que o cliente pagaria.
--
-- 4. A trava do garçom: comanda_garcom_nao_tira_item, gatilho em pending. Para
--    quem grava pelo app e não é caixa, gerente nem administrador, recusa
--    (GMC09): baixar a quantidade ou o preço de item ativo, tirar linha ativa, pôr
--    linha com valor negativo, mudar a situação da comanda que tem item ativo (a
--    fechada some do salão, como a apagada) e apagar a comanda com item ativo. E a
--    linha nova que a tela de receber não soma como o banco (um nulo, uma lista, um texto
--    que não é número, um número que o navegador não conta): com ela a conta inteira
--    aparecia como R$ 0,00. A comanda antiga que já tem uma assim continua recebendo pedido.
--    A linha sem o preço, ou com o número em texto, fazia o mesmo e não é recusada: é
--    gravada com o número que ela vale aqui.
--    Lançar, somar, mudar mesa e apelido, a trava de edição e a cozinha passam.
--    Dentro das funções que rodam como dono, current_user é o dono, e elas passam.
--    A lista velha do garçom não é recusada: se outro aparelho somou na mesma linha,
--    ela chega com a quantidade menor, e gravar_itens_comanda fica com a maior e
--    grava o lançamento dele. Só a linha que o chamador CONHECIA (está em
--    p_base_uids) e não mandou é recusada: o celular nunca faz isso.
--    Caixa, gerente e administrador continuam como estavam.
--
-- 5. A exclusão da comanda cobrada sem internet. Ela subia com o login de quem
--    estivesse no aparelho; com a trava, a do garçom é recusada e espera na fila um
--    caixa entrar ali, e até lá a comanda paga aparece aberta para o salão. O que for
--    lançado nela para o cliente seguinte não pode sair junto, sem ser cobrado.
--    excluir_comanda_conferida recebe as linhas que o aparelho conhecia quando a
--    comanda saiu da tela dele: só elas saem, com a cópia no arquivo. Se sobrou item
--    ativo, a comanda continua aberta só com ele, sem o cliente nem o pedido de conta de
--    quem já pagou. A mesma chave de novo não tira mais nada: a resposta pode ter se
--    perdido no caminho. Sem item ativo saindo ninguém pagou nada, e nada sai: a linha
--    cancelada, que guarda o motivo e quem autorizou, só vai com a conta (20270209).
--
-- O QUE FICA ABERTO está no spec, seção de resíduos.
--
-- ORDEM: depois do deploy do app. O app novo sem esta migration não mostra o
-- botão. O app velho com ela continua lançando, somando e cancelando item.
--
-- PARA VOLTAR ATRÁS, o texto pronto está no spec, seção "Como voltar atrás": o
-- gatilho sai primeiro, a gravar_itens_comanda volta a ser a da 20270209, a
-- cozinha_itens_da_comanda volta a ser a da 20270311, e as funções novas e a coluna
-- itens_transferidos saem juntas (é pela coluna que o app sabe que pode mostrar o
-- botão). O que já foi transferido fica como está.
--
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase, como um arquivo só.
-- ══════════════════════════════════════════════════════════════════

-- Criar coluna e gatilho pede um bloqueio forte e curto em pending. Com uma
-- consulta longa aberta, a migration falha em 5 segundos e pode ser repetida, em
-- vez de deixar o salão na fila atrás dela.
SET lock_timeout = '5s';

ALTER TABLE public.pending ADD COLUMN IF NOT EXISTS itens_transferidos jsonb;

COMMENT ON COLUMN public.pending.itens_transferidos IS
  'O que cada transferência mudou em cada linha desta comanda, em [{uid, chave, qtd, pedaco}]: qtd negativa no que saiu, positiva no que somou, zero na linha que chegou nova. Com pedaco, é a unidade da linha que tinha sido cancelada e saiu com a conta paga: o uid do pedaço cancelado, que diz quem já sabia dela. A lista velha de outro aparelho é corrigida por ela. Escrita só por transferir_itens_comanda e excluir_comanda_conferida (20270521).';

-- ── 1. Como o banco lê o item ─────────────────────────────────────

-- O número do item como o app o lê: ausente, nulo ou vazio vale p_padrao. O texto
-- que não é número vale zero: na trava do garçom, é o mesmo que baixar. Do texto com
-- milhares de casas decimais, que não cabe em numeric, valem as seis primeiras (como na
-- cozinha, 20270311).
CREATE OR REPLACE FUNCTION public.numero_do_item(p_valor jsonb, p_padrao numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
           WHEN COALESCE(p_valor, 'null'::jsonb) IN ('null'::jsonb, '""'::jsonb) THEN p_padrao
           WHEN jsonb_typeof(p_valor) = 'number' THEN (p_valor #>> '{}')::numeric
           WHEN jsonb_typeof(p_valor) = 'string' AND p_valor #>> '{}' ~ '^-?[0-9]{1,12}(\.[0-9]+)?$'
             THEN substring(p_valor #>> '{}' FROM '^-?[0-9]+(?:\.[0-9]{1,6})?')::numeric
           ELSE 0
         END;
$$;

REVOKE ALL ON FUNCTION public.numero_do_item(jsonb, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.numero_do_item(jsonb, numeric) TO authenticated;

-- As linhas ativas da comanda, com o que a conta usa.
CREATE OR REPLACE FUNCTION public.linhas_ativas_da_comanda(p_items jsonb)
RETURNS TABLE (ord bigint, uid text, nome text, qtd numeric, preco numeric, item jsonb)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT t.o, NULLIF(t.e ->> 'uid', ''), t.e ->> 'name',
         public.numero_do_item(t.e -> 'qty', 1), public.numero_do_item(t.e -> 'price', 0), t.e
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END)
         WITH ORDINALITY AS t(e, o)
   WHERE jsonb_typeof(t.e) = 'object'
     AND NOT public.item_da_comanda_cancelado(t.e);
$$;

REVOKE ALL ON FUNCTION public.linhas_ativas_da_comanda(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.linhas_ativas_da_comanda(jsonb) TO authenticated;

-- ── 2. Quando duas linhas viram uma no destino ────────────────────
-- A mesma regra do app (podeJuntarNaTransferencia, em
-- src/features/comandas/regras/juntarNaTransferencia.js), com os mesmos casos nos
-- dois lados: o mesmo produto ou combo com as mesmas escolhas, o mesmo preço, o
-- mesmo dono (a marca do pedido da mesa) e as MESMAS observações. O "sem glúten" é
-- outra linha: junto com a que não tem, ele sumiria, e pode ser alergia.
CREATE OR REPLACE FUNCTION public.junta_na_transferencia(p_a jsonb, p_b jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH linha AS (
    SELECT l.lado,
           jsonb_build_array(
             -- Sem produto do cadastro, o que diz qual é o item é o nome.
             COALESCE(NULLIF(l.e -> 'id', 'null'::jsonb), jsonb_build_object('nome', l.e -> 'name')),
             l.e #> '{combo,comboId}',
             (SELECT jsonb_agg(x.escolha ORDER BY x.escolha)
                FROM (SELECT concat_ws(':', c -> 'produtoId',
                               trim_scale(COALESCE(NULLIF(public.numero_do_item(c -> 'qtd', 1), 0), 1))) AS escolha
                        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(l.e #> '{combo,escolhas}') = 'array'
                                                       THEN l.e #> '{combo,escolhas}' ELSE '[]'::jsonb END) AS c) AS x),
             trim_scale(public.numero_do_item(l.e -> 'price', 0)),
             l.e -> 'pedidoDaMesa',
             (SELECT jsonb_agg(DISTINCT o)
                FROM jsonb_array_elements(CASE jsonb_typeof(l.e -> 'obs')
                                            WHEN 'array' THEN l.e -> 'obs'
                                            WHEN 'string' THEN jsonb_build_array(l.e -> 'obs')
                                            ELSE '[]'::jsonb END) AS o
               WHERE o NOT IN ('null'::jsonb, '""'::jsonb))
           ) AS igual
      FROM (VALUES ('a', p_a), ('b', p_b)) AS l(lado, e)
  )
  SELECT COALESCE((SELECT igual FROM linha WHERE lado = 'a') = (SELECT igual FROM linha WHERE lado = 'b'), false);
$$;

REVOKE ALL ON FUNCTION public.junta_na_transferencia(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ── 3. Quem só lança na comanda ───────────────────────────────────
-- O garçom, e quem grava pelo app sem um cargo do caixa no token: a dúvida fecha.
-- NÃO é SECURITY DEFINER: dentro das funções que rodam como dono, e no servidor,
-- current_user não é authenticated nem anon, e a trava não vale.
CREATE OR REPLACE FUNCTION public.so_lanca_na_comanda()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT current_user IN ('authenticated', 'anon')
     AND ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')) IS NOT TRUE;
$$;

REVOKE ALL ON FUNCTION public.so_lanca_na_comanda() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.so_lanca_na_comanda() TO authenticated;

-- ── 4. Alguma coisa já lançada baixou? ────────────────────────────
-- Por uid, em qualquer ordem: a quantidade, o valor e o preço não descem. Com duas
-- linhas do mesmo uid (o app de antes da 20270209 as deixava), valem as somas: comparar
-- preço a preço recusaria o lançamento do garçom com a lista velha. A linha de comanda
-- antiga, sem uid, é conhecida pelo nome e pelo preço, e pode ter ganhado uid ao ser
-- regravada. E o que tem valor negativo não cresce: uma linha nova de R$ -50,00
-- baixaria a conta do mesmo jeito.
-- Conta também o que nenhuma tela grava e a de receber não soma como o banco: o elemento
-- que não é linha (nulo, número, lista), e o preço ou a quantidade que não é número ou passa
-- de 999.999.999 (o navegador lê 1e309 como infinito). Só conta o que é novo: o mesmo campo,
-- com o mesmo valor, na linha que já estava lá (o uid, ou o nome na que ainda não tinha uid)
-- é da comanda antiga, e recusá-la perderia o lançamento. A linha sem o preço e o número em
-- texto não chegam aqui: o gatilho escreve o número antes (parte 6).
CREATE OR REPLACE FUNCTION public.itens_da_comanda_baixaram(p_antes jsonb, p_depois jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH antes AS MATERIALIZED (
    SELECT * FROM public.linhas_ativas_da_comanda(p_antes)
  ), depois AS MATERIALIZED (
    SELECT * FROM public.linhas_ativas_da_comanda(p_depois)
  )
  SELECT EXISTS (
           SELECT 1
             FROM (SELECT uid, sum(qtd) AS qtd, sum(qtd * preco) AS valor, min(preco) AS preco
                     FROM antes WHERE uid IS NOT NULL GROUP BY uid) AS a
             LEFT JOIN (SELECT uid, sum(qtd) AS qtd, sum(qtd * preco) AS valor, min(preco) AS preco, count(*) AS linhas
                          FROM depois WHERE uid IS NOT NULL GROUP BY uid) AS d ON d.uid = a.uid
            WHERE d.uid IS NULL OR d.qtd < a.qtd OR d.valor < a.valor OR (d.linhas = 1 AND d.preco < a.preco))
      OR EXISTS (
           SELECT 1
             FROM (SELECT nome, preco, sum(qtd) AS qtd FROM antes WHERE uid IS NULL GROUP BY nome, preco) AS a
            WHERE a.qtd > COALESCE((SELECT sum(d.qtd) FROM depois d
                                     WHERE d.nome IS NOT DISTINCT FROM a.nome AND d.preco = a.preco
                                       AND (d.uid IS NULL OR d.uid NOT IN (SELECT x.uid FROM antes x WHERE x.uid IS NOT NULL))), 0))
      OR COALESCE((SELECT sum(least(d.qtd * d.preco, 0)) FROM depois d), 0)
         < COALESCE((SELECT sum(least(a.qtd * a.preco, 0)) FROM antes a), 0)
      OR EXISTS (
           SELECT 1
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_depois) = 'array' THEN p_depois ELSE '[]'::jsonb END) AS d(e)
             CROSS JOIN LATERAL (VALUES ('price', d.e -> 'price'), ('qty', d.e -> 'qty')) AS c(campo, v)
            WHERE NOT public.item_da_comanda_cancelado(d.e)
              AND (jsonb_typeof(d.e) = 'object'
                   AND jsonb_typeof(COALESCE(c.v, 'null'::jsonb)) IN ('null', 'number')
                   AND abs(public.numero_do_item(c.v, 0)) <= 999999999) IS NOT TRUE
              AND NOT EXISTS (
                    SELECT 1
                      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_antes) = 'array' THEN p_antes ELSE '[]'::jsonb END) AS a(e)
                     WHERE CASE WHEN jsonb_typeof(d.e) <> 'object' OR jsonb_typeof(a.e) <> 'object' THEN a.e = d.e
                                ELSE (a.e ->> 'uid' = d.e ->> 'uid' OR (COALESCE(a.e ->> 'uid', '') = '' AND a.e -> 'name' IS NOT DISTINCT FROM d.e -> 'name'))
                                 AND a.e -> c.campo IS NOT DISTINCT FROM c.v END));
$$;

REVOKE ALL ON FUNCTION public.itens_da_comanda_baixaram(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.itens_da_comanda_baixaram(jsonb, jsonb) TO authenticated;

-- ── 5. A marca da transferência na linha ──────────────────────────
-- As chaves das transferências por que a linha passou vão nela, em `transferencias`,
-- e o app as devolve junto: é como o banco sabe o que o aparelho já tinha visto. A que
-- faltar é posta de volta. Sem isso, apagar a marca pela API faria a lista certa de outro
-- aparelho parecer velha, e a diferença seria descontada de novo.
CREATE OR REPLACE FUNCTION public.com_as_transferencias(p_items jsonb, p_movidas jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_movidas IS NULL OR p_movidas = '[]'::jsonb OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN p_items
         ELSE (SELECT COALESCE(jsonb_agg(CASE WHEN f.faltam IS NULL THEN t.e
                                              ELSE t.e || jsonb_build_object('transferencias', COALESCE(t.e -> 'transferencias', '[]'::jsonb) || f.faltam) END
                                         ORDER BY t.o), '[]'::jsonb)
                 FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(e, o)
                 LEFT JOIN LATERAL (
                   SELECT jsonb_agg(DISTINCT m.chave) AS faltam
                     FROM jsonb_to_recordset(p_movidas) AS m(uid text, chave text, qtd numeric)
                    WHERE m.uid = t.e ->> 'uid'
                      AND NOT public.item_da_comanda_cancelado(t.e)
                      AND (t.e -> 'transferencias' ? m.chave) IS NOT TRUE) AS f ON true) END;
$$;

REVOKE ALL ON FUNCTION public.com_as_transferencias(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.com_as_transferencias(jsonb, jsonb) TO authenticated;

-- A marca não faz da linha outro item. A cozinha procura de onde veio o item transferido
-- comparando a linha inteira (cozinha_conferir_rodadas, 20270311), e a Frente de Caixa com a lista
-- atrasada manda a linha sem a marca: sem achar a origem, o hambúrguer pronto voltava para a fila
-- como pedido novo. Muda só a leitura do item, que passa a vir sem ela. E com o preço que falta
-- lido como zero, porque a trava o escreve na linha (parte 6): com ele ou sem ele, é a mesma.
CREATE OR REPLACE FUNCTION public.cozinha_itens_da_comanda(p_items jsonb)
RETURNS TABLE (ord integer, chave text, item jsonb, qtd numeric)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT x.ord, x.chave, x.item, x.qtd
    FROM (SELECT (t.o - 1)::integer AS ord,
                 COALESCE(NULLIF(t.e ->> 'uid', ''), '#' || (t.o - 1)) AS chave,
                 '{"price": 0}'::jsonb || (t.e - 'transferencias') AS item,
                 CASE WHEN t.e ->> 'qty' ~ '^[0-9]{1,9}(\.[0-9]+)?$'
                      THEN trim_scale(round(substring(t.e ->> 'qty' FROM '^[0-9]+(?:\.[0-9]{1,6})?')::numeric, 3))
                      ELSE 1 END AS qtd
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END)
                 WITH ORDINALITY AS t(e, o)
           WHERE jsonb_typeof(t.e) = 'object'
             AND NOT public.item_da_comanda_cancelado(t.e)) AS x
   WHERE x.qtd > 0;
$$;

REVOKE ALL ON FUNCTION public.cozinha_itens_da_comanda(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ── 6. A trava do garçom ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.comanda_garcom_nao_tira_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- O que cada transferência mudou só as funções gravam: o que o navegador mandar, de
  -- qualquer cargo, é jogado fora sem recusar, como as rodadas da cozinha (20270311).
  IF TG_OP <> 'DELETE' AND current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.itens_transferidos := NULL;
    ELSE
      NEW.itens_transferidos := OLD.itens_transferidos;
      NEW.items := public.com_as_transferencias(NEW.items, OLD.itens_transferidos);
    END IF;
  END IF;

  IF public.so_lanca_na_comanda() IS NOT TRUE THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.linhas_ativas_da_comanda(OLD.items)) THEN
      RAISE EXCEPTION 'O garçom não apaga comanda com item lançado. Chame o caixa, o gerente ou o administrador.'
        USING ERRCODE = 'GMC09';
    END IF;
    RETURN OLD;
  END IF;

  -- A linha sem o preço, ou com o número em texto ("1.0"), a tela de receber de antes não somava como o banco: a
  -- conta inteira virava R$ 0,00. Nenhuma tela a grava, e recusar perderia um pedido se alguma viesse a gravar:
  -- ela entra com o número que o banco lê escrito na linha.
  IF jsonb_typeof(NEW.items) = 'array' AND EXISTS (SELECT 1 FROM public.linhas_ativas_da_comanda(NEW.items) l
       WHERE NOT l.item ? 'price' OR 'string' IN (jsonb_typeof(l.item -> 'price'), jsonb_typeof(l.item -> 'qty'))) THEN
    SELECT jsonb_agg(CASE WHEN jsonb_typeof(t.e) = 'object' AND NOT public.item_da_comanda_cancelado(t.e)
                          THEN '{"price": 0}'::jsonb || t.e || COALESCE((
                            SELECT jsonb_object_agg(c.campo, trim_scale(public.numero_do_item(c.v, 0)))
                              FROM (VALUES ('price', t.e -> 'price'), ('qty', t.e -> 'qty')) AS c(campo, v)
                             WHERE jsonb_typeof(c.v) = 'string' AND c.v #>> '{}' ~ '^-?[0-9]{1,12}(\.[0-9]+)?$'), '{}'::jsonb)
                          ELSE t.e END ORDER BY t.o)
      INTO NEW.items
      FROM jsonb_array_elements(NEW.items) WITH ORDINALITY AS t(e, o);
  END IF;

  IF public.itens_da_comanda_baixaram(CASE WHEN TG_OP = 'UPDATE' THEN OLD.items END, NEW.items) IS NOT FALSE THEN
    RAISE EXCEPTION 'O garçom não tira nem diminui item já lançado. Use a lixeira do item ou “Transferir itens”, com a senha do administrador ou do gerente.'
      USING ERRCODE = 'GMC09';
  END IF;
  -- A comanda marcada como fechada some do salão e do Fechar Caixa, como a apagada.
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status
     AND EXISTS (SELECT 1 FROM public.linhas_ativas_da_comanda(OLD.items)) THEN
    RAISE EXCEPTION 'O garçom não fecha comanda com item lançado. Chame o caixa, o gerente ou o administrador.'
      USING ERRCODE = 'GMC09';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.comanda_garcom_nao_tira_item() FROM PUBLIC, anon, authenticated;

-- ── 7. Lançar com a lista velha ───────────────────────────────────
-- A versão anterior é a da 20270209. Muda a mescla: a linha que passou por uma
-- transferência que o chamador não viu fica com a quantidade dele mais o que ela mudou,
-- e a lista velha do garçom não diminui nada. E o total é somado como a trava lê os
-- números: um preço que não é número vale zero, e não derruba o lançamento.
CREATE OR REPLACE FUNCTION public.gravar_itens_comanda(
  p_id        text,
  p_items     jsonb,
  p_base_uids text[]  DEFAULT NULL,
  p_total     numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
DECLARE
  v_banco        jsonb;
  v_movidas      jsonb;
  -- O espelho do delivery fica de fora: a lista dele não muda pelo app, e quem recusa é
  -- a trava da 20270513, com a frase dela.
  v_so_lanca     boolean := public.so_lanca_na_comanda() IS TRUE AND (left(p_id, 4) = 'dlv_') IS NOT TRUE;
  v_enviados     text[];
  v_conhecidos   text[];
  v_items        jsonb;
  v_remotos      jsonb;
  v_antigos      jsonb;
  v_mudou        boolean;
  v_total        numeric;
BEGIN
  IF p_id IS NULL OR btrim(p_id) = '' THEN
    RAISE EXCEPTION 'gravar_itens_comanda: id da comanda é obrigatório.'
      USING ERRCODE = '22023';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'gravar_itens_comanda: items precisa ser uma lista JSON.'
      USING ERRCODE = '22023';
  END IF;

  -- A linha travada até o fim da chamada: quem chegar em segundo mescla em
  -- cima do que o primeiro gravou.
  SELECT p.items, COALESCE(p.itens_transferidos, '[]'::jsonb) INTO v_banco, v_movidas
    FROM public.pending p
   WHERE p.id = p_id
     FOR UPDATE;

  -- Comanda que não existe (ou é de outro estabelecimento, pela RLS).
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_banco := CASE WHEN jsonb_typeof(v_banco) = 'array' THEN v_banco ELSE '[]'::jsonb END;

  SELECT COALESCE(array_agg(e ->> 'uid') FILTER (WHERE e ->> 'uid' IS NOT NULL), '{}'::text[])
    INTO v_enviados
    FROM jsonb_array_elements(p_items) AS e;
  -- array_remove tira NULL: um NULL dentro do array faria `= ANY(...)`
  -- devolver NULL em vez de false.
  v_conhecidos := COALESCE(array_remove(p_base_uids, NULL), '{}'::text[]) || v_enviados;

  -- O garçom que conhecia a linha e não a mandou de volta quer tirá-la. O celular
  -- nunca faz isso: só a API, e o que o caixa fez sem internet e outro login está
  -- mandando. Recusar guarda a operação para quem pode (dados/comandas.js).
  IF v_so_lanca AND EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_banco) AS l
        WHERE l ->> 'uid' = ANY (array_remove(p_base_uids, NULL)) AND NOT (l ->> 'uid' = ANY (v_enviados))
          AND NOT public.item_da_comanda_cancelado(l)) THEN
    RAISE EXCEPTION 'O garçom não tira nem diminui item já lançado. Use a lixeira do item ou “Transferir itens”, com a senha do administrador ou do gerente.'
      USING ERRCODE = 'GMC09';
  END IF;

  -- A lista que chega, com o que o banco sabe por cima: a linha cancelada no banco
  -- vence a versão que chega com o mesmo uid, e a linha ativa de onde saiu um
  -- cancelamento parcial que o chamador não viu (o pedaço cancelado tem uid que
  -- ele não conhece) fica como está no banco. Nas outras, a quantidade é a que ele
  -- mandou mais o que mudaram as transferências que ele não viu (`m.mudou`): a que
  -- não deixa nada sai da lista, e por isso a linha transferida inteira não volta. Se a
  -- linha já saiu do banco, sai também da quantidade dele o que dela foi cancelado sem ele
  -- ver (`k.qtd`): o pedaço cancelado que ficou aqui, ou que saiu com a conta paga
  -- (`pedaco`, em m). A linha cancelada que saiu com a conta também não volta: a trava do
  -- cancelamento recusaria a lista inteira, com o que ele lançou.
  -- Cada linha que chega é comparada com a do banco de mesmo uid e mesma vez
  -- entre as de mesmo uid: o cancelamento parcial do app de antes deixava o
  -- pedaço cancelado com o uid da linha ativa, logo depois dela, e comparar
  -- tudo com a primeira trocava o pedaço pela linha ativa (ajuste 1).
  SELECT COALESCE(jsonb_agg(f.linha ORDER BY f.ord) FILTER (WHERE f.linha IS NOT NULL), '[]'::jsonb)
    INTO v_items
    FROM (
      SELECT t.ord,
             CASE
               WHEN b.e IS NOT NULL AND public.item_da_comanda_cancelado(b.e) THEN b.e
               WHEN b.e IS NOT NULL AND NOT public.item_da_comanda_cancelado(t.e)
                    AND EXISTS (SELECT 1
                                  FROM jsonb_array_elements(v_banco) AS c
                                 WHERE public.item_da_comanda_cancelado(c)
                                   AND c ->> 'canceladoDe' = t.e ->> 'uid'
                                   AND NOT (COALESCE(c ->> 'uid', '') = ANY (v_conhecidos)))
                 THEN b.e
               WHEN b.e IS NULL AND m.mudou <> 0 AND public.item_da_comanda_cancelado(t.e) THEN NULL
               WHEN public.item_da_comanda_cancelado(t.e) OR jsonb_typeof(t.e) <> 'object' THEN t.e
               WHEN (m.mudou <> 0 OR k.qtd > 0) AND q.qtd <= 0 THEN NULL
               ELSE t.e
                 || CASE WHEN q.qtd <> n.qtd THEN jsonb_build_object('qty', q.qtd) ELSE '{}'::jsonb END
                 || CASE WHEN v_so_lanca AND b.e IS NOT NULL
                              AND public.numero_do_item(t.e -> 'price', 0) < public.numero_do_item(b.e -> 'price', 0)
                         THEN jsonb_build_object('price', b.e -> 'price') ELSE '{}'::jsonb END
             END AS linha
        FROM (SELECT x.e, x.ord,
                     row_number() OVER (PARTITION BY x.e ->> 'uid' ORDER BY x.ord) AS vez
                FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(e, ord)) AS t
        LEFT JOIN (SELECT d.e,
                          row_number() OVER (PARTITION BY d.e ->> 'uid' ORDER BY d.o) AS vez
                     FROM jsonb_array_elements(v_banco) WITH ORDINALITY AS d(e, o)
                    WHERE d.e ->> 'uid' IS NOT NULL) AS b
          ON t.e ->> 'uid' IS NOT NULL
         AND b.e ->> 'uid' = t.e ->> 'uid'
         AND b.vez = t.vez
       CROSS JOIN LATERAL (
         SELECT COALESCE(sum(x.qtd), 0) AS mudou
           FROM jsonb_to_recordset(v_movidas) AS x(uid text, chave text, qtd numeric, pedaco text)
          WHERE t.vez = 1
            AND x.uid = t.e ->> 'uid'
            AND (x.pedaco = ANY (v_conhecidos)) IS NOT TRUE
            AND (t.e -> 'transferencias' ? x.chave) IS NOT TRUE) AS m
       CROSS JOIN LATERAL (
         SELECT COALESCE(sum(public.numero_do_item(c -> 'qty', 1)), 0) AS qtd
           FROM jsonb_array_elements(v_banco) AS c
          WHERE b.e IS NULL
            AND t.vez = 1
            AND public.item_da_comanda_cancelado(c)
            AND c ->> 'canceladoDe' = t.e ->> 'uid'
            AND NOT (COALESCE(c ->> 'uid', '') = ANY (v_conhecidos))) AS k
       CROSS JOIN LATERAL (SELECT public.numero_do_item(t.e -> 'qty', 1) AS qtd) AS n
       -- Outro aparelho mexeu na mesma linha sem deixar marca: a lista velha do garçom
       -- chega com a quantidade menor. Fica a maior, e o lançamento dele entra.
       CROSS JOIN LATERAL (
         SELECT greatest(n.qtd + m.mudou - k.qtd,
                         CASE WHEN v_so_lanca AND b.e IS NOT NULL THEN public.numero_do_item(b.e -> 'qty', 1) END) AS qtd) AS q
    ) AS f;

  -- Voltam para o fim da lista: o que outro aparelho lançou (uid que o
  -- chamador não conhece, como na 20261202), a linha cancelada que não veio, e
  -- toda linha ativa que não veio na lista do garçom. A que ele conhecia e tirou
  -- volta só com o que chegou nela por transferência sem ele ver.
  SELECT COALESCE(jsonb_agg(CASE WHEN d.so_a_que_chegou THEN d.e || jsonb_build_object('qty', least(d.chegou, public.numero_do_item(d.e -> 'qty', 1))) ELSE d.e END
                            ORDER BY d.o), '[]'::jsonb)
    INTO v_remotos
    FROM (SELECT x.*, m.chegou,
                 NOT x.veio AND x.conhecia AND NOT x.cancelada AND x.vez = 1 AND m.chegou > 0 AS so_a_que_chegou
            FROM (SELECT l.e, l.o, row_number() OVER (PARTITION BY l.e ->> 'uid' ORDER BY l.o) AS vez,
                         l.e ->> 'uid' = ANY (v_enviados) AS veio,
                         p_base_uids IS NULL OR l.e ->> 'uid' = ANY (v_conhecidos) AS conhecia,
                         public.item_da_comanda_cancelado(l.e) AS cancelada
                    FROM jsonb_array_elements(v_banco) WITH ORDINALITY AS l(e, o)
                   WHERE l.e ->> 'uid' IS NOT NULL) AS x
           CROSS JOIN LATERAL (
             SELECT COALESCE(sum(y.qtd), 0) AS chegou
               FROM jsonb_to_recordset(v_movidas) AS y(uid text, chave text, qtd numeric, pedaco text)
              WHERE p_base_uids IS NOT NULL
                AND y.pedaco IS NULL
                AND y.uid = x.e ->> 'uid'
                AND NOT ((y.uid || '#' || y.chave) = ANY (v_conhecidos))) AS m) AS d
   WHERE (NOT d.veio AND (NOT d.conhecia OR d.cancelada))
      OR d.so_a_que_chegou
      OR (v_so_lanca AND NOT d.cancelada
          AND d.vez > (SELECT count(*) FROM jsonb_array_elements(p_items) AS t WHERE t ->> 'uid' = d.e ->> 'uid'));

  v_items := public.com_as_transferencias(v_items || v_remotos, v_movidas);

  -- A comanda antiga, com linha sem uid: o que faltar dela na lista do garçom, pelo
  -- nome e pelo preço, volta. Sem isto a trava recusaria o lançamento inteiro.
  IF v_so_lanca AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_banco) AS e WHERE jsonb_typeof(e) = 'object' AND COALESCE(e ->> 'uid', '') = '') THEN
    SELECT jsonb_agg(f.item || jsonb_build_object('qty', f.falta))
      INTO v_antigos
      FROM (SELECT (array_agg(a.item ORDER BY a.ord))[1] AS item, min(a.ord) AS ord,
                   sum(a.qtd) - COALESCE((SELECT sum(n.qtd) FROM public.linhas_ativas_da_comanda(v_items) n
                                           WHERE n.nome IS NOT DISTINCT FROM a.nome AND n.preco = a.preco
                                             AND (n.uid IS NULL OR n.uid NOT IN (
                                                    SELECT u.uid FROM public.linhas_ativas_da_comanda(v_banco) u WHERE u.uid IS NOT NULL))), 0) AS falta
              FROM public.linhas_ativas_da_comanda(v_banco) a
             WHERE a.uid IS NULL
             GROUP BY a.nome, a.preco) AS f
     WHERE f.falta > 0;
    v_items := v_items || COALESCE(v_antigos, '[]'::jsonb);
  END IF;

  v_mudou := v_items IS DISTINCT FROM p_items;

  -- Total: o do chamador, refeito quando a lista gravada não é a que ele
  -- mandou. Mesma regra de totalItensAtivos: só os itens não cancelados.
  IF p_total IS NULL THEN
    v_total := NULL;
  ELSIF v_mudou THEN
    SELECT round(COALESCE(sum(l.qtd * l.preco), 0), 2) INTO v_total FROM public.linhas_ativas_da_comanda(v_items) l;
  ELSE
    v_total := p_total;
  END IF;

  UPDATE public.pending p
     SET items      = v_items,
         total      = CASE WHEN p_total IS NULL THEN p.total ELSE v_total END,
         updated_at = now()
   WHERE p.id = p_id;

  RETURN jsonb_build_object(
    'items',        v_items,
    'total',        CASE WHEN p_total IS NULL THEN NULL ELSE v_total END,
    'houve_mescla', v_mudou
  );
END
$fn$;

REVOKE EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)
  TO authenticated;

-- A trava entra depois da mescla: ligada antes dela, a lista velha do garçom seria
-- recusada. Só quando os itens, a situação ou os transferidos entram na gravação: a
-- trava de edição, que o app renova a cada 30 segundos, e a cozinha não passam por aqui.
CREATE OR REPLACE TRIGGER pending_garcom_nao_tira_item
  BEFORE INSERT OR DELETE OR UPDATE OF items, status, itens_transferidos ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.comanda_garcom_nao_tira_item();

RESET lock_timeout;

-- ── 8. A comanda como a resposta a devolve ────────────────────────
-- Só o que a tela mostra, e só do que a função já conferiu ser do estabelecimento.
CREATE OR REPLACE FUNCTION public.comanda_depois_da_transferencia(p_comanda public.pending)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_comanda.id IS NULL THEN NULL ELSE jsonb_build_object(
    'id', p_comanda.id, 'comanda', p_comanda.comanda, 'mesa', p_comanda.mesa, 'apelido', p_comanda.apelido,
    'status', p_comanda.status, 'garcom', p_comanda.garcom, 'created_by', p_comanda.created_by,
    'created_at', p_comanda.created_at, 'updated_at', p_comanda.updated_at,
    'items', p_comanda.items, 'total', p_comanda.total) END;
$$;

REVOKE ALL ON FUNCTION public.comanda_depois_da_transferencia(public.pending) FROM PUBLIC, anon, authenticated, service_role;

-- ── 9. Transferir ─────────────────────────────────────────────────
-- p_itens: [{"uid": "...", "qty": 1}, ...], ou {"indice": n, "name": ..., "price":
-- ..., "qty": 1} para a linha antiga, sem uid, como em cancelar_itens_comanda.
-- O destino é p_destino_id (comanda aberta) OU p_destino_nome (comanda nova).
-- p_aparelho: quem segura a trava de edição neste aparelho (donoDaTrava).
-- p_transferencia: a chave da tentativa, uma por janela aberta na tela.
CREATE OR REPLACE FUNCTION public.transferir_itens_comanda(
  p_origem_id     text,
  p_itens         jsonb,
  p_destino_id    text DEFAULT NULL,
  p_destino_nome  text DEFAULT NULL,
  p_senha         text DEFAULT NULL,
  p_aparelho      text DEFAULT NULL,
  p_transferencia uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_cargo_token text := COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '');
  v_cargo       text;
  v_quem        text;
  v_login       text;
  v_nome        text := btrim(COALESCE(p_destino_nome, ''));
  v_nova        boolean := p_destino_id IS NULL;
  v_chave       text := COALESCE(p_transferencia, gen_random_uuid())::text;
  v_origem      public.pending;
  v_destino     public.pending;
  v_itens       jsonb;
  v_no_destino  jsonb;
  v_pedido      jsonb;
  v_qtd         numeric;
  v_indice      numeric;
  v_posicao     integer;
  v_linha       jsonb;
  v_alvos       jsonb := '{}'::jsonb;
  v_autorizador text;
  v_alvo        record;
  v_rodada      record;
  v_uid         text;
  v_onde        integer;
  v_hora        text;
  v_resta       numeric;
  v_levar       numeric;
  v_rodadas     jsonb;
  v_do_destino  jsonb;
  v_levadas     jsonb := '{}'::jsonb;
  v_da_origem   jsonb := '[]'::jsonb;  -- o que mudou em cada linha, dos dois lados
  v_no_que_chega jsonb := '[]'::jsonb;
  v_registro    jsonb := '[]'::jsonb;
  v_total       numeric;
  v_qtd_total   numeric := 0;
  v_saiu        boolean;
BEGIN
  -- Quem: um cargo do estabelecimento no token e o cadastro ativo agora. O
  -- desligado, com o token ainda valendo, não passa.
  IF v_cargo_token IN ('garcom', 'caixa', 'gerente', 'admin') THEN
    SELECT u.role, COALESCE(NULLIF(btrim(u.name), ''), u.username), u.username
      INTO v_cargo, v_quem, v_login
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = v_tenant
       AND u.active IS TRUE
       AND u.role IN ('garcom', 'caixa', 'gerente', 'admin')
     ORDER BY u.id
     LIMIT 1;
  END IF;
  IF v_cargo IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode transferir itens.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Escolha o item a transferir.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_origem_id IS NULL OR (v_nova AND v_nome = '') OR (NOT v_nova AND p_destino_nome IS NOT NULL) THEN
    RAISE EXCEPTION 'Escolha a comanda que vai receber os itens.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_nova AND (char_length(v_nome) > 40 OR v_nome ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'O nome da comanda nova vai até 40 letras, numa linha só.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Pelo que foi pedido, e não pelo que existe: a resposta não diz se a comanda
  -- existe. O espelho do delivery é cobrado pelo pedido dele, e nada entra nem sai.
  IF left(p_origem_id, 4) = 'dlv_' OR left(COALESCE(p_destino_id, ''), 4) = 'dlv_' THEN
    RAISE EXCEPTION 'A comanda do delivery não entra na transferência.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_destino_id = p_origem_id THEN
    RAISE EXCEPTION 'Os itens já estão nesta comanda. Escolha outra.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Duas comandas novas com o mesmo nome ao mesmo tempo: a segunda espera a
  -- primeira, e vê a que ela abriu.
  IF v_nova THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('transferir_itens_comanda:' || v_tenant::text || ':' || v_nome, 0));
  END IF;

  -- As duas linhas travadas de uma vez, sempre na ordem do id.
  PERFORM p.id
     FROM public.pending p
    WHERE p.tenant_id = v_tenant
      AND p.id IN (p_origem_id, p_destino_id)
    ORDER BY p.id
      FOR UPDATE;
  SELECT * INTO v_origem FROM public.pending p WHERE p.tenant_id = v_tenant AND p.id = p_origem_id;
  SELECT * INTO v_destino FROM public.pending p WHERE p.tenant_id = v_tenant AND p.id = p_destino_id;

  -- A resposta desta mesma tentativa se perdeu no caminho: já aconteceu, e não
  -- acontece de novo. Antes das recusas, porque a origem esvaziada já saiu. O destino
  -- também pode ter saído, pago: aí quem diz é a origem, e ele volta nulo.
  IF p_transferencia IS NOT NULL THEN
    SELECT * INTO v_destino
      FROM public.pending p
     WHERE p.tenant_id = v_tenant
       AND p.id <> p_origem_id
       AND p.itens_transferidos @> jsonb_build_array(jsonb_build_object('chave', v_chave))
     ORDER BY p.id
     LIMIT 1;
    IF FOUND OR v_origem.itens_transferidos @> jsonb_build_array(jsonb_build_object('chave', v_chave)) THEN
      RETURN jsonb_build_object('transferido', true, 'ja_feita', true, 'autorizado_por', NULL,
        'origem', public.comanda_depois_da_transferencia(v_origem),
        'destino', public.comanda_depois_da_transferencia(v_destino));
    END IF;
    SELECT * INTO v_destino FROM public.pending p WHERE p.tenant_id = v_tenant AND p.id = p_destino_id;
  END IF;

  IF v_origem.id IS NULL OR v_origem.status IN ('closed', 'cancelada') THEN
    RAISE EXCEPTION 'Esta comanda não está mais aberta.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT v_nova AND (v_destino.id IS NULL OR v_destino.status IN ('closed', 'cancelada')) THEN
    RAISE EXCEPTION 'A comanda de destino não está mais aberta.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- A trava da comanda aberta em outro aparelho (cinco minutos sem renovar e ela
  -- vence, como em comandaLock.js): o caixa pode estar recebendo o pagamento.
  IF v_origem.editando_por IS DISTINCT FROM p_aparelho AND v_origem.editando_por IS NOT NULL
     AND v_origem.editando_desde > now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'A comanda % está em uso por %. Espere ela ser liberada e tente de novo.',
      v_origem.comanda, COALESCE(NULLIF(v_origem.editando_nome, ''), 'outra pessoa')
      USING ERRCODE = 'GMC07';
  END IF;
  IF NOT v_nova AND v_destino.editando_por IS DISTINCT FROM p_aparelho AND v_destino.editando_por IS NOT NULL
     AND v_destino.editando_desde > now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'A comanda % está em uso por %. Espere ela ser liberada e tente de novo.',
      v_destino.comanda, COALESCE(NULLIF(v_destino.editando_nome, ''), 'outra pessoa')
      USING ERRCODE = 'GMC07';
  END IF;

  IF v_nova AND EXISTS (
       SELECT 1 FROM public.pending p
        WHERE p.tenant_id = v_tenant
          AND btrim(p.comanda) = v_nome
          AND p.status IS DISTINCT FROM 'closed'
          AND left(p.id, 4) <> 'dlv_') THEN
    RAISE EXCEPTION 'Já existe uma comanda aberta com este número ou nome. Escolha ela na lista.'
      USING ERRCODE = 'GMC08';
  END IF;

  v_itens := CASE WHEN jsonb_typeof(v_origem.items) = 'array' THEN v_origem.items ELSE '[]'::jsonb END;
  IF jsonb_array_length(p_itens) > jsonb_array_length(v_itens) THEN
    RAISE EXCEPTION 'Um dos itens já saiu ou mudou em outro aparelho.'
      USING ERRCODE = 'GMC03';
  END IF;

  -- Cada item pedido: onde está, se ainda está ativo e se tem a quantidade.
  FOR v_pedido IN SELECT e FROM jsonb_array_elements(p_itens) AS e LOOP
    IF jsonb_typeof(v_pedido) IS DISTINCT FROM 'object' OR jsonb_typeof(v_pedido -> 'qty') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'A lista de itens para transferir não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_qtd := (v_pedido ->> 'qty')::numeric;

    v_posicao := NULL;
    IF jsonb_typeof(v_pedido -> 'uid') = 'string' AND v_pedido ->> 'uid' <> '' THEN
      SELECT (l.ord - 1)::integer INTO v_posicao
        FROM public.linhas_ativas_da_comanda(v_itens) l
       WHERE l.uid = v_pedido ->> 'uid'
       ORDER BY l.ord
       LIMIT 1;
    ELSIF jsonb_typeof(v_pedido -> 'indice') = 'number' THEN
      -- Linha antiga, sem uid: pela posição, conferindo nome e preço.
      v_indice := (v_pedido ->> 'indice')::numeric;
      IF v_indice < 0 OR v_indice <> trunc(v_indice) OR v_indice > 100000 THEN
        RAISE EXCEPTION 'A lista de itens para transferir não é válida.'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
      SELECT (l.ord - 1)::integer INTO v_posicao
        FROM public.linhas_ativas_da_comanda(v_itens) l
       WHERE l.ord - 1 = v_indice
         AND l.uid IS NULL
         AND l.nome IS NOT DISTINCT FROM v_pedido ->> 'name'
         AND l.item -> 'price' IS NOT DISTINCT FROM v_pedido -> 'price';
    ELSE
      RAISE EXCEPTION 'A lista de itens para transferir não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF v_posicao IS NULL OR public.numero_do_item(v_itens -> v_posicao -> 'qty', 1) < v_qtd THEN
      RAISE EXCEPTION 'Um dos itens já saiu ou mudou em outro aparelho.'
        USING ERRCODE = 'GMC03';
    END IF;
    -- Unidade inteira, ou a linha toda (o que é vendido por peso).
    IF v_qtd <= 0 OR (v_qtd <> trunc(v_qtd) AND v_qtd <> public.numero_do_item(v_itens -> v_posicao -> 'qty', 1))
       OR v_alvos ? v_posicao::text THEN
      RAISE EXCEPTION 'A lista de itens para transferir não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_alvos := v_alvos || jsonb_build_object(v_posicao::text, v_qtd);
  END LOOP;

  -- Por último, para as recusas acima não gastarem tentativa. A errada devolve em
  -- vez de levantar erro: o erro desfaria a falha contada. Quem transfere sem senha
  -- não tem a dele olhada: a resposta diria se ela está certa.
  IF (v_cargo_token IN ('caixa', 'gerente', 'admin') AND v_cargo IN ('caixa', 'gerente', 'admin')) IS NOT TRUE THEN
    IF btrim(COALESCE(p_senha, '')) = '' THEN
      RETURN jsonb_build_object('transferido', false, 'recusa', 'senha_necessaria',
        'mensagem', 'Para transferir, digite a senha do administrador ou do gerente.');
    END IF;
    v_autorizador := public.autorizador_pela_senha(p_senha);
    IF v_autorizador IS NULL THEN
      RETURN jsonb_build_object('transferido', false, 'recusa', 'senha_incorreta',
        'mensagem', 'Senha incorreta. Apenas admin ou gerente pode transferir itens.');
    END IF;
  END IF;

  -- As rodadas da cozinha na origem, conferidas com os itens, e as do destino.
  v_rodadas := public.cozinha_conferir_rodadas(
    COALESCE(v_origem.cozinha_rodadas, public.cozinha_rodada_inicial(v_itens, v_origem.status_cozinha,
      v_origem.created_at, v_origem.em_preparo_em, v_origem.pronto_em)),
    v_itens, v_itens, v_origem.id, v_tenant);

  IF v_nova THEN
    -- Nasce vazia e recebe os itens logo abaixo, no mesmo passo: no INSERT o
    -- gatilho da cozinha não aceita as rodadas, e tudo entraria em Aguardando.
    INSERT INTO public.pending (id, comanda, mesa, apelido, garcom, created_by, items, total, status, tenant_id)
    VALUES (gen_random_uuid()::text, v_nome, COALESCE(v_origem.mesa, ''), COALESCE(v_origem.apelido, ''),
            v_quem, v_login, '[]'::jsonb, 0, 'open', v_tenant)
    RETURNING * INTO v_destino;
  END IF;
  v_no_destino := CASE WHEN jsonb_typeof(v_destino.items) = 'array' THEN v_destino.items ELSE '[]'::jsonb END;
  v_do_destino := COALESCE(v_destino.cozinha_rodadas, public.cozinha_rodada_inicial(v_no_destino, v_destino.status_cozinha,
    v_destino.created_at, v_destino.em_preparo_em, v_destino.pronto_em));

  FOR v_alvo IN SELECT a.key::integer AS posicao, a.value::numeric AS qtd FROM jsonb_each_text(v_alvos) AS a ORDER BY a.key::integer LOOP
    v_linha := v_itens -> v_alvo.posicao;
    v_qtd_total := v_qtd_total + v_alvo.qtd;
    v_registro := v_registro || jsonb_build_object('nome', v_linha ->> 'name', 'qtd', v_alvo.qtd);

    -- A linha igual que já está lá (com uid, para a diferença valer), ou uma nova com
    -- uid próprio: com o uid da origem, a cerveja transferida, cancelada no destino
    -- e transferida de novo deixaria lá duas linhas com o mesmo uid. O que não vai para
    -- a cozinha preparar não soma na linha que vai (o cadastro mudou entre os dois
    -- lançamentos): as unidades dele entrariam na fila dela.
    SELECT (l.ord - 1)::integer, l.uid INTO v_onde, v_uid
      FROM public.linhas_ativas_da_comanda(v_no_destino) l
     WHERE l.uid IS NOT NULL
       AND public.junta_na_transferencia(l.item, v_linha)
       AND ((l.item -> 'produzivel' = 'false'::jsonb) IS TRUE) = ((v_linha -> 'produzivel' = 'false'::jsonb) IS TRUE)
     ORDER BY l.ord
     LIMIT 1;
    IF v_onde IS NOT NULL THEN
      v_no_destino := jsonb_set(v_no_destino, ARRAY[v_onde::text], (v_no_destino -> v_onde)
        || jsonb_build_object('qty', public.numero_do_item(v_no_destino -> v_onde -> 'qty', 1) + v_alvo.qtd));
      v_no_que_chega := v_no_que_chega || jsonb_build_object('uid', v_uid, 'chave', v_chave, 'qtd', v_alvo.qtd);
    ELSE
      v_uid := gen_random_uuid()::text;
      v_hora := COALESCE(NULLIF(v_linha ->> 'launched_at', ''), v_linha ->> 'lancado_em');
      v_no_destino := v_no_destino || jsonb_build_array((v_linha - 'transferencias')
        || jsonb_build_object('qty', v_alvo.qtd, 'uid', v_uid)
        || CASE WHEN v_hora IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('launched_at', '', 'lancado_em', v_hora) END);
      -- Zero: quem conhece esta linha já a conheceu com o que chegou.
      v_no_que_chega := v_no_que_chega || jsonb_build_object('uid', v_uid, 'chave', v_chave, 'qtd', 0);
    END IF;
    v_da_origem := v_da_origem || jsonb_build_object('uid', NULLIF(v_linha ->> 'uid', ''), 'chave', v_chave, 'qtd', -v_alvo.qtd);

    -- As unidades que o gatilho vai tirar da origem (20270311): as menos
    -- adiantadas e, entre iguais, as da rodada mais nova.
    v_resta := v_alvo.qtd;
    FOR v_rodada IN
      SELECT (r.v ->> 'n')::integer AS n, k.value::numeric AS qtd
        FROM jsonb_array_elements(v_rodadas) AS r(v)
        CROSS JOIN LATERAL jsonb_each_text(r.v -> 'itens') AS k
       WHERE k.key = COALESCE(NULLIF(v_linha ->> 'uid', ''), '#' || v_alvo.posicao)
       ORDER BY CASE r.v ->> 'situacao' WHEN 'pronto' THEN 3 WHEN 'em_preparo' THEN 2 ELSE 1 END, (r.v ->> 'n')::integer DESC
    LOOP
      EXIT WHEN v_resta <= 0;
      v_levar := least(v_resta, v_rodada.qtd);
      v_resta := v_resta - v_levar;
      v_levadas := jsonb_set(
        CASE WHEN v_levadas ? v_rodada.n::text THEN v_levadas ELSE v_levadas || jsonb_build_object(v_rodada.n::text, '{}'::jsonb) END,
        ARRAY[v_rodada.n::text, v_uid],
        to_jsonb(COALESCE((v_levadas #>> ARRAY[v_rodada.n::text, v_uid])::numeric, 0) + v_levar));
    END LOOP;
  END LOOP;
  v_no_destino := public.com_as_transferencias(v_no_destino, v_no_que_chega);

  -- Cada rodada de onde saiu alguma coisa vira uma do destino, com as horas dela.
  -- Quem preparou fica na origem: ninguém assina na outra (20270311).
  SELECT v_do_destino || COALESCE(jsonb_agg((x.v - 'em_preparo_por' - 'pronto_por')
           || jsonb_build_object('n', x.vez + COALESCE((SELECT max((d.v ->> 'n')::integer) FROM jsonb_array_elements(v_do_destino) AS d(v)), 0),
                                 'itens', v_levadas -> (x.v ->> 'n')) ORDER BY x.vez), '[]'::jsonb)
    INTO v_do_destino
    FROM (SELECT r.v, row_number() OVER (ORDER BY (r.v ->> 'chegou_em')::timestamptz, (r.v ->> 'n')::integer) AS vez
            FROM jsonb_array_elements(v_rodadas) AS r(v)
           WHERE v_levadas ? (r.v ->> 'n')) AS x;

  SELECT round(COALESCE(sum(l.qtd * l.preco), 0), 2) INTO v_total FROM public.linhas_ativas_da_comanda(v_no_destino) l;
  UPDATE public.pending p
     SET items              = v_no_destino,
         total              = v_total,
         cozinha_rodadas    = v_do_destino,
         itens_transferidos = COALESCE(p.itens_transferidos, '[]'::jsonb) || v_no_que_chega,
         updated_at         = now()
   WHERE p.id = v_destino.id
     AND p.tenant_id = v_tenant
  RETURNING * INTO v_destino;

  -- A origem: a linha inteira sai; a que foi em parte fica com o resto e a marca. Quem
  -- tira as unidades da cozinha é o gatilho.
  SELECT COALESCE(jsonb_agg(CASE
             WHEN NOT (v_alvos ? (t.o - 1)::text) THEN t.e
             ELSE t.e || jsonb_build_object('qty', public.numero_do_item(t.e -> 'qty', 1) - (v_alvos ->> (t.o - 1)::text)::numeric)
           END ORDER BY t.o), '[]'::jsonb)
    INTO v_itens
    FROM jsonb_array_elements(v_itens) WITH ORDINALITY AS t(e, o)
   WHERE NOT (v_alvos ? (t.o - 1)::text)
      OR (v_alvos ->> (t.o - 1)::text)::numeric < public.numero_do_item(t.e -> 'qty', 1);

  SELECT round(COALESCE(sum(l.qtd * l.preco), 0), 2), count(*) = 0 INTO v_total, v_saiu
    FROM public.linhas_ativas_da_comanda(v_itens) l;
  UPDATE public.pending p
     SET items              = public.com_as_transferencias(v_itens, v_da_origem),
         total              = v_total,
         itens_transferidos = COALESCE(p.itens_transferidos, '[]'::jsonb) || v_da_origem,
         updated_at         = now()
   WHERE p.id = v_origem.id
     AND p.tenant_id = v_tenant
  RETURNING * INTO v_origem;

  -- Sem item ativo, sai das abertas. O gatilho de arquivo guarda a cópia.
  IF v_saiu THEN
    DELETE FROM public.pending p WHERE p.id = v_origem.id AND p.tenant_id = v_tenant;
  END IF;

  -- A trilha, no mesmo passo. O login, o nome e o cargo de quem fez quem escreve é o
  -- gatilho da tabela (20270511). A frase é a que o Histórico de ações mostra.
  INSERT INTO public.operator_logs (operator_id, action_type, payload, tenant_id)
  VALUES (v_login, 'itens:transferir', jsonb_build_object(
    'msg', 'Transferência: ' || trim_scale(v_qtd_total) || CASE WHEN v_qtd_total = 1 THEN ' item da ' ELSE ' itens da ' END
           || CASE WHEN v_origem.comanda ~ '^[0-9]+$' THEN 'Comanda ' ELSE 'comanda ' END || COALESCE(v_origem.comanda, '')
           || CASE WHEN v_destino.comanda ~ '^[0-9]+$' THEN ' para a Comanda ' ELSE ' para a comanda ' END || COALESCE(v_destino.comanda, '')
           || CASE WHEN v_autorizador IS NULL THEN '' ELSE ', autorizada por ' || v_autorizador END,
    'de', v_origem.comanda, 'para', v_destino.comanda, 'qtd', v_qtd_total, 'itens', v_registro,
    'comanda_nova', v_nova, 'autorizado_por', v_autorizador, 'transferencia', v_chave), v_tenant);

  RETURN jsonb_build_object('transferido', true, 'ja_feita', false, 'autorizado_por', v_autorizador,
    'origem', CASE WHEN v_saiu THEN NULL ELSE public.comanda_depois_da_transferencia(v_origem) END,
    'destino', public.comanda_depois_da_transferencia(v_destino));
END;
$$;

COMMENT ON FUNCTION public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid) IS
  'Transfere itens lançados de uma comanda para outra num passo só. O garçom precisa da senha de um gerente ou administrador ativo do estabelecimento (20270521).';

REVOKE ALL ON FUNCTION public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid) TO authenticated;

-- ── 10. A exclusão que esperou na fila ────────────────────────────
-- p_linhas: as linhas que o aparelho conhecia quando a comanda saiu da tela dele,
-- [{"uid", "name", "price", "qty", "cancelado"}]. A linha antiga, sem uid, é conhecida pelo
-- nome e pelo preço, e pode ter ganhado uid ao ser regravada. p_chave: a da operação na fila.
-- Devolve {saiu, comanda}: a comanda inteira saiu; ou ela continua, só com o que
-- entrou depois (com o cliente dela, para a tela não ficar com o de quem pagou), ou como
-- estava, quando nada que foi pago estava nela; ou as duas coisas falsas, quando ela já
-- não estava aberta.
CREATE OR REPLACE FUNCTION public.excluir_comanda_conferida(p_id text, p_linhas jsonb, p_chave text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant  uuid := public.tenant_atual_id();
  v_chave   text := COALESCE(p_chave, gen_random_uuid()::text);
  v_comanda public.pending;
  v_fica    jsonb;
  v_sai     jsonb;
  v_movidas jsonb;
  v_quanto  jsonb;
  v_rodadas jsonb;
  v_total   numeric;
BEGIN
  IF p_id IS NULL OR left(p_id, 4) = 'dlv_' OR jsonb_typeof(p_linhas) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'excluir_comanda_conferida: a comanda e as linhas dela são obrigatórias.'
      USING ERRCODE = '22023';
  END IF;
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_comanda FROM public.pending p WHERE p.tenant_id = v_tenant AND p.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('saiu', false, 'comanda', NULL);
  END IF;

  -- A mesma trava do gatilho, que aqui dentro não vale: quem fecha comanda com item
  -- ativo é o caixa, o gerente ou o administrador. A dúvida fecha.
  IF ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')) IS NOT TRUE
     AND EXISTS (SELECT 1 FROM public.linhas_ativas_da_comanda(v_comanda.items)) THEN
    RAISE EXCEPTION 'O garçom não apaga comanda com item lançado. Chame o caixa, o gerente ou o administrador.'
      USING ERRCODE = 'GMC09';
  END IF;

  -- Já aconteceu, e a resposta se perdeu: o que sobrou não sai agora.
  IF v_comanda.itens_transferidos @> jsonb_build_array(jsonb_build_object('chave', v_chave)) THEN
    RETURN jsonb_build_object('saiu', false, 'comanda', public.comanda_depois_da_transferencia(v_comanda)
      || jsonb_build_object('cliente_id', v_comanda.cliente_id, 'cliente_nome', v_comanda.cliente_nome));
  END IF;

  -- De cada linha fica o que passa do que o aparelho conhecia.
  WITH sabia AS (
    SELECT COALESCE(to_jsonb(NULLIF(l.e ->> 'uid', '')),
                    jsonb_build_array(l.e -> 'name', trim_scale(public.numero_do_item(l.e -> 'price', 0)))) AS quem,
           public.item_da_comanda_cancelado(l.e) AS cancelada, sum(public.numero_do_item(l.e -> 'qty', 1)) AS qtd
      FROM jsonb_array_elements(p_linhas) AS l(e)
     WHERE jsonb_typeof(l.e) = 'object'
     GROUP BY 1, 2
  ), banco AS (
    SELECT t.o, t.e, NULLIF(t.e ->> 'uid', '') AS uid, public.item_da_comanda_cancelado(t.e) AS cancelada,
           public.numero_do_item(t.e -> 'qty', 1) AS qtd,
           CASE WHEN EXISTS (SELECT 1 FROM sabia s WHERE s.quem = to_jsonb(NULLIF(t.e ->> 'uid', ''))) THEN to_jsonb(t.e ->> 'uid')
                ELSE jsonb_build_array(t.e -> 'name', trim_scale(public.numero_do_item(t.e -> 'price', 0))) END AS quem
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_comanda.items) = 'array' THEN v_comanda.items ELSE '[]'::jsonb END)
           WITH ORDINALITY AS t(e, o)
     WHERE jsonb_typeof(t.e) = 'object'
  ), conta AS (
    SELECT b.o, b.e, b.uid, b.qtd,
           least(b.qtd, greatest(sum(b.qtd) OVER (PARTITION BY b.quem, b.cancelada ORDER BY b.o) - COALESCE(s.qtd, 0), 0)) AS fica
      FROM banco b LEFT JOIN sabia s ON s.quem = b.quem AND s.cancelada = b.cancelada
  )
  SELECT COALESCE(jsonb_agg(CASE WHEN c.fica < c.qtd THEN c.e || jsonb_build_object('qty', c.fica) ELSE c.e END ORDER BY c.o) FILTER (WHERE c.fica > 0), '[]'::jsonb),
         COALESCE(jsonb_agg(c.e || jsonb_build_object('qty', c.qtd - c.fica) ORDER BY c.o) FILTER (WHERE c.fica < c.qtd), '[]'::jsonb),
         COALESCE(jsonb_agg(jsonb_build_object('uid', c.uid, 'chave', v_chave, 'qtd', c.fica - c.qtd) ORDER BY c.o) FILTER (WHERE c.fica < c.qtd), '[]'::jsonb),
         COALESCE(jsonb_object_agg(c.uid, c.fica) FILTER (WHERE c.uid IS NOT NULL AND c.fica > 0 AND c.fica < c.qtd), '{}'::jsonb)
    INTO v_fica, v_sai, v_movidas, v_quanto
    FROM conta c;

  -- Nada ativo além do que ele conhecia: a comanda sai, e o gatilho de arquivo a copia.
  IF NOT EXISTS (SELECT 1 FROM public.linhas_ativas_da_comanda(v_fica)) THEN
    DELETE FROM public.pending p WHERE p.id = v_comanda.id AND p.tenant_id = v_tenant;
    RETURN jsonb_build_object('saiu', true, 'comanda', NULL);
  END IF;

  -- Nenhum item ativo sai: ninguém pagou nada, e a comanda fica como está. É a que a Frente de Caixa
  -- esvaziou transferindo e recebeu um item no meio tempo. A linha cancelada também fica: ela guarda o motivo e
  -- quem autorizou, e só sai com a conta (20270209).
  IF NOT EXISTS (SELECT 1 FROM public.linhas_ativas_da_comanda(v_sai)) THEN
    RETURN jsonb_build_object('saiu', false, 'comanda', public.comanda_depois_da_transferencia(v_comanda)
      || jsonb_build_object('cliente_id', v_comanda.cliente_id, 'cliente_nome', v_comanda.cliente_nome));
  END IF;

  -- O pedaço cancelado que sai com a conta: a lista velha que não o conhece ainda conta aquela unidade na linha.
  SELECT v_movidas || COALESCE(jsonb_agg(jsonb_build_object('uid', e ->> 'canceladoDe', 'chave', v_chave, 'qtd', -public.numero_do_item(e -> 'qty', 1), 'pedaco', e ->> 'uid')), '[]'::jsonb)
    INTO v_movidas
    FROM jsonb_array_elements(v_sai) AS e
   WHERE public.item_da_comanda_cancelado(e) AND e ->> 'canceladoDe' <> '' AND e ->> 'uid' <> '';

  -- O que sai vai para o arquivo como a comanda que era, com a conta dela.
  SELECT round(COALESCE(sum(l.qtd * l.preco), 0), 2) INTO v_total FROM public.linhas_ativas_da_comanda(v_sai) l;
  INSERT INTO public.comandas_arquivadas (id, comanda, mesa, total, garcom, criada_em, dados, tenant_id)
  VALUES (v_comanda.id || ':' || gen_random_uuid()::text, v_comanda.comanda, v_comanda.mesa, v_total, v_comanda.garcom, v_comanda.created_at,
          to_jsonb(v_comanda) || jsonb_build_object('items', v_sai, 'total', v_total), v_tenant);

  -- Na cozinha, da linha que fica em parte fica o que está mais atrasado: é o que entrou
  -- depois da conta. O gatilho faria o contrário, e a cozinha não prepararia.
  SELECT jsonb_agg(r.v || jsonb_build_object('itens', COALESCE((
           SELECT jsonb_object_agg(k.chave, k.qtd)
             FROM (SELECT g.n, g.chave,
                          CASE WHEN v_quanto ? g.chave
                               THEN least(g.qtd, (v_quanto ->> g.chave)::numeric - COALESCE(sum(g.qtd) OVER (
                                      PARTITION BY g.chave ORDER BY g.posto, g.n DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0))
                               ELSE g.qtd END AS qtd
                     FROM (SELECT (x.v ->> 'n')::integer AS n, i.key AS chave, i.value::numeric AS qtd,
                                  CASE x.v ->> 'situacao' WHEN 'pronto' THEN 3 WHEN 'em_preparo' THEN 2 ELSE 1 END AS posto
                             FROM jsonb_array_elements(v_comanda.cozinha_rodadas) AS x(v) CROSS JOIN LATERAL jsonb_each_text(x.v -> 'itens') AS i) AS g) AS k
            WHERE k.n = (r.v ->> 'n')::integer AND k.qtd > 0), '{}'::jsonb)) ORDER BY r.o)
    INTO v_rodadas
    FROM jsonb_array_elements(v_comanda.cozinha_rodadas) WITH ORDINALITY AS r(v, o);

  -- Quem pagou foi embora, e leva os dados dele: a conta seguinte iria para o fiado, ou para o CPF na
  -- nota, do cliente de antes. O pedido de conta dele termina junto. O que já conta alguma coisa do que
  -- fica foi feito depois, pelo cliente seguinte, e continua esperando.
  UPDATE public.pedidos_de_conta c
     SET encerrado_em = now(), desfecho = 'comanda_fechada'
   WHERE c.tenant_id = v_tenant
     AND c.comanda_id = v_comanda.id
     AND c.encerrado_em IS NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.linhas_ativas_da_comanda(v_fica) l
         LEFT JOIN jsonb_to_recordset(v_movidas) AS m(uid text, qtd numeric, pedaco text) ON m.uid = l.uid AND m.pedaco IS NULL
        WHERE l.uid IS NOT NULL
          AND public.numero_do_item(c.itens_no_pedido -> l.uid, 0) > COALESCE(-m.qtd, 0));

  SELECT round(COALESCE(sum(l.qtd * l.preco), 0), 2) INTO v_total FROM public.linhas_ativas_da_comanda(v_fica) l;
  UPDATE public.pending p
     SET items              = public.com_as_transferencias(v_fica, v_movidas),
         total              = v_total,
         cliente_id         = NULL,
         cliente_nome       = NULL,
         cozinha_rodadas    = COALESCE(v_rodadas, p.cozinha_rodadas),
         itens_transferidos = COALESCE(p.itens_transferidos, '[]'::jsonb) || v_movidas,
         updated_at         = now()
   WHERE p.id = v_comanda.id
     AND p.tenant_id = v_tenant
  RETURNING * INTO v_comanda;
  RETURN jsonb_build_object('saiu', false, 'comanda', public.comanda_depois_da_transferencia(v_comanda)
      || jsonb_build_object('cliente_id', v_comanda.cliente_id, 'cliente_nome', v_comanda.cliente_nome));
END;
$$;

COMMENT ON FUNCTION public.excluir_comanda_conferida(text, jsonb, text) IS
  'A exclusão de comanda feita sem internet, no reenvio da fila: só saem as linhas que o aparelho conhecia, com a cópia no arquivo. O que entrou depois continua na comanda aberta (20270521).';

REVOKE ALL ON FUNCTION public.excluir_comanda_conferida(text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_comanda_conferida(text, jsonb, text) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270521_transferir_itens_com_autorizacao');
