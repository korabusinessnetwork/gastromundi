-- ══════════════════════════════════════════════════════════════════
-- 20270208 · Referências entre estabelecimentos, grafo de subgrupos e
--            bloqueio do login (teste de intrusão defensivo de 2026-12-18,
--            frente BANCO, passo 2)
--
-- O QUE ESTAVA ERRADO (cada item foi reproduzido num banco descartável; o
-- cenário 99 refaz o ataque e confere a recusa)
-- 1. O estoque de um produto aceitava linha de outro estabelecimento. A chave
--    de estoque é só produto_id; baixar_estoque cria a linha com o
--    estabelecimento de quem chama sem conferir de quem é o produto, e a
--    policy de INSERT olha só o estabelecimento da linha nova. O caixa de B
--    chamava baixar_estoque(<produto de A>, 0), ou fazia INSERT direto, e A
--    perdia o estoque daquele produto: a entrada dava erro, a baixa da venda
--    (inclusive a do delivery) mexia em 0 linhas, e A não via nem apagava a
--    linha. O mesmo valia para estoque_subprodutos e estoque_entradas.
-- 2. As tabelas de ligação do cardápio aceitavam referência a linha de outro
--    estabelecimento. As chaves únicas (produto, grupo), (pai, filho) e
--    (grupo, produto) não levam o estabelecimento, e a policy de escrita só
--    confere o estabelecimento da linha nova. O gerente de B ocupava o par de
--    A e A não conseguia mais ligar o próprio grupo ao próprio produto (o app
--    liga com upsert que ignora repetido, então a falha passava calada).
--    itens_fiscal tem o mesmo defeito na chave única item_id: B ocupava o
--    cadastro fiscal de um produto de A.
-- 3. grupo_subgrupos aceitava ciclo pela API (a tela recusa, o banco não), e
--    montar_grupo_delivery, aberta ao anon, recebia a profundidade de quem
--    chama: com p_depth negativo o teto de 6 níveis sumia. Mesmo sem ciclo,
--    grupos reaproveitados em muitos caminhos davam custo exponencial: um
--    DAG de 14 grupos levava 7,3 s e 460 KB numa abertura anônima do
--    cardápio, no banco que todos os estabelecimentos dividem.
-- 4. login_tentativas_falha, aberta ao anon, somava falha para qualquer
--    identidade. Cinco chamadas com 'admin@<loja>.local' de qualquer lugar
--    deixavam o dono daquela loja fora do app por 2 minutos, repetidamente.
--
-- A CORREÇÃO (no banco, que é o último ponto confiável: o atacante chama a
-- API direto, sem tela)
-- 1 e 2. Gatilho referencia_do_mesmo_estabelecimento: toda linha que aponta
--    para produto, subproduto, grupo, grupo de escolha, combo ou grupo de
--    categorias só é gravada se a linha apontada for do mesmo
--    estabelecimento da linha nova. É gatilho, e não só WITH CHECK, porque
--    as funções SECURITY DEFINER (baixar_estoque) e as de cadastro passam por
--    cima da RLS. Na alteração, só a referência que mudou é conferida, para
--    linha antiga já suja não travar edição nem o SET NULL de uma chave
--    estrangeira. Referência a linha que não existe continua com o erro da
--    chave estrangeira, como antes.
-- 3. Gatilho grupo_subgrupos_sem_ciclo recusa a ligação que fecharia ciclo
--    (com fila por estabelecimento, para duas ligações gravadas ao mesmo
--    tempo se enxergarem). montar_grupo_delivery recusa profundidade fora de
--    0 a 6, não repete grupo no mesmo caminho e monta no máximo 50 grupos
--    por árvore e 10000 subgrupos por abertura do cardápio; dentro disso o
--    resultado é o mesmo de antes. O saldo por abertura veio da revisão de
--    segurança: com o teto só por árvore, um DAG sem ciclo de 12 grupos (66
--    ligações) ligado a 150 produtos ainda dava 10,3 MB em 6,4 s por
--    abertura anônima; com o saldo, 2,25 MB em 0,8 a 1,0 s (sem o DAG, as
--    mesmas ligações dão 363 KB). Passado o saldo, o grupo aparece com os
--    itens e sem os subgrupos. O saldo começou em 2000, e a segunda revisão
--    de segurança mostrou que isso cortava, sem aviso, um cardápio honesto
--    de 250 produtos ligados a 2 grupos de 5 subgrupos (2500): 50 produtos
--    saíam sem o subgrupo obrigatório e o pedido deles era recusado. Com
--    10000 esse cardápio sai inteiro, e a função
--    cardapio_subgrupos_por_abertura() mostra quanto cada cardápio monta,
--    para o limite ficar à vista antes de morder (a conferência do fim
--    avisa quem está perto dele). A montagem, grupos_do_produto e
--    delivery_tenant_por_slug deixam de ser executáveis por anon e
--    authenticated: só funções do dono as chamam (o front, o bot e as
--    funções de borda não chamam nenhuma das três).
-- 4. O contador de falhas do login passa a ter duas contas:
--    • por identidade E origem da requisição (a mesma origem dos freios do
--      delivery: IPv4 pelo endereço, IPv6 pelo /64): 5 falhas bloqueiam 2
--      minutos, exatamente o que a tela promete a quem está digitando;
--    • por identidade, somando as origens: 20 falhas em 15 minutos bloqueiam
--      2 minutos para todo mundo, e cada grupo de origem soma no máximo as
--      5 primeiras falhas da janela dele. O grupo é a origem, menos no
--      IPv6, que soma pelo /48 (o bloco que um provedor doméstico ou um
--      túnel gratuito entrega a um único cliente): a revisão de segurança
--      travou a conta do dono com 4 blocos /64 do mesmo /62, 5 falhas em
--      cada. Um grupo sozinho não chega lá.
--    Chamada feita durante um bloqueio não conta nem estica o bloqueio. O
--    acerto limpa só a conta da origem (e do grupo) de quem entrou. As três
--    funções mantêm nome, parâmetros e formato de resposta: o app não muda.
--
-- O QUE DEPENDE DO PROXY DO SUPABASE (item 4, fora do repositório)
-- A origem vem de delivery_origem_do_freio (20270207), que lê
-- cf-connecting-ip, o primeiro elemento do x-forwarded-for e x-real-ip. Se
-- o cf-connecting-ip chega em toda requisição, a origem não é forjável e
-- travar a conta de alguém exige falhas de pelo menos 2 endereços IPv4 ou
-- blocos IPv6 /48, em geral 4. Se não chega e o primeiro elemento do
-- x-forwarded-for é o que o cliente escreveu, o atacante inventa origens:
-- ainda precisa de 20 chamadas em vez de 5, mas a garantia cai. Sem nenhum
-- cabeçalho de origem, todas as chamadas daquela identidade dividem a mesma
-- conta 'sem-origem', que é o comportamento de antes. A conferência dos
-- cabeçalhos que chegam está pedida no cabeçalho da 20270207.
--
-- FICA PARA O DONO
-- • Esta migration não apaga nada. A conferência do fim conta, por tabela,
--   as linhas já gravadas que apontam para outro estabelecimento e os grupos
--   que já estão em ciclo, e escreve o resultado no aviso. Para repetir a
--   contagem depois: SELECT public.referencias_entre_estabelecimentos();
--   Linha de estoque de outro estabelecimento num produto continua
--   bloqueando o estoque daquele produto até ser apagada.
-- • Quem tem 4 endereços IPv4 ou 4 blocos IPv6 /48 ainda trava a
--   identidade de outra pessoa por 2 minutos com 20 falhas: é o teto contra
--   ataque espalhado, como o desenho pediu. A correção de fundo (contar a
--   falha pelo resultado do próprio Supabase Auth, ou pedir o desafio da
--   tela depois de algumas falhas) é decisão do dono.
-- • Com a soma por /48, o teto por identidade passou a proteger contra
--   trancar o dono, e não contra tentativa de senha: quem tem um /48 e troca
--   de /64 a cada 5 tentativas nunca chega a ele. Tentativa de senha fica
--   com o Supabase Auth, que é quem confere a senha e é chamado direto por
--   quem tenta senhas, sem passar por este contador.
-- • Uma abertura do cardápio monta no máximo 10000 subgrupos (item 3).
--   Passado o saldo, o produto aparece com os grupos e sem os subgrupos; se
--   algum subgrupo for obrigatório, o cliente não tem como escolher e o
--   pedido daquele produto é recusado. Quais produtos perdem segue a ordem
--   de leitura do banco, não a da tela, e nem a loja nem o cliente veem
--   aviso. A conferência do fim escreve um aviso para cada estabelecimento
--   que já monta 8000 ou mais; para repetir a medida depois:
--   SELECT * FROM public.cardapio_subgrupos_por_abertura();
--   Se algum chegar perto, a saída é subir o saldo (c_teto_subgrupos em
--   montar_grupo_delivery) ou montar a árvore de cada grupo uma vez por
--   abertura.
-- • O bloqueio do login é do app oficial; o Supabase Auth tem o próprio
--   limite e o captcha da tela (I-10). Em produção a tabela login_tentativas
--   tinha outra forma (coluna email); a 20270105 corrige, e esta exige a
--   coluna chave para aplicar.
--
-- Depende da 20270207 (delivery_origem_do_freio) e da 20270105 (coluna chave
-- de login_tentativas). A conferência do começo recusa aplicar sem elas.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF to_regprocedure('public.delivery_origem_do_freio()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'login_tentativas'
                      AND column_name = 'chave')
     OR to_regclass('public.grupo_subgrupos') IS NULL THEN
    RAISE EXCEPTION 'Referências e login: aplique a 20270105_trancar_banco e a 20270207_delivery_seguranca_pedido antes desta.';
  END IF;
END
$dep$;

-- ── 1. A linha apontada é do mesmo estabelecimento ────────────────
-- Argumentos do gatilho, em pares: coluna desta tabela, tabela apontada (que
-- tem id e tenant_id). SECURITY DEFINER porque precisa ver de quem é a linha
-- apontada mesmo quando a RLS a esconde de quem está gravando; os nomes vêm
-- só da definição do gatilho, nunca de quem grava.
CREATE OR REPLACE FUNCTION public.referencia_do_mesmo_estabelecimento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  i        integer;
  v_coluna text;
  v_tabela text;
  v_dono   uuid;
BEGIN
  FOR i IN 0 .. (TG_NARGS / 2) - 1 LOOP
    v_coluna := TG_ARGV[2 * i];
    v_tabela := TG_ARGV[2 * i + 1];

    -- Na alteração, só a referência que mudou (ou o estabelecimento da
    -- linha). Linha antiga que já aponta para fora não trava a edição de
    -- outra coluna nem o SET NULL de uma chave estrangeira.
    IF TG_OP = 'UPDATE'
       AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id
       AND (to_jsonb(NEW) -> v_coluna) IS NOT DISTINCT FROM (to_jsonb(OLD) -> v_coluna) THEN
      CONTINUE;
    END IF;

    v_dono := NULL;
    EXECUTE format('SELECT r.tenant_id FROM public.%I r WHERE r.id = ($1).%I', v_tabela, v_coluna)
      INTO v_dono
      USING NEW;

    -- Coluna vazia, ou linha apontada que não existe: a chave estrangeira
    -- decide, como antes.
    CONTINUE WHEN v_dono IS NULL;

    -- P0001, como as recusas escritas para o operador: o app mostra o
    -- recado, e quem já esperava a recusa de entrada_estoque (importar a
    -- nota com produto de fora) continua recebendo o mesmo código.
    IF v_dono IS DISTINCT FROM NEW.tenant_id THEN
      RAISE EXCEPTION 'Esse item é de outro estabelecimento e não pode ser usado aqui.'
        USING ERRCODE = 'raise_exception';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.referencia_do_mesmo_estabelecimento() IS
  'Gatilho: recusa gravar linha que aponte para linha de outro estabelecimento. Argumentos em pares (coluna, tabela apontada). Na alteração confere só a referência que mudou.';

REVOKE ALL ON FUNCTION public.referencia_do_mesmo_estabelecimento() FROM PUBLIC, anon, authenticated;

-- Estoque (item 1).
DROP TRIGGER IF EXISTS estoque_mesmo_estabelecimento ON public.estoque;
CREATE TRIGGER estoque_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF produto_id, tenant_id ON public.estoque
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('produto_id', 'products');

DROP TRIGGER IF EXISTS estoque_subprodutos_mesmo_estabelecimento ON public.estoque_subprodutos;
CREATE TRIGGER estoque_subprodutos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF subproduto_id, tenant_id ON public.estoque_subprodutos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('subproduto_id', 'subprodutos');

DROP TRIGGER IF EXISTS estoque_entradas_mesmo_estabelecimento ON public.estoque_entradas;
CREATE TRIGGER estoque_entradas_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF product_id, tenant_id ON public.estoque_entradas
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('product_id', 'products');

-- Cardápio (item 2): toda tabela que liga produto, subproduto, grupo,
-- grupo de escolha, combo ou grupo de categorias.
DROP TRIGGER IF EXISTS produto_grupos_mesmo_estabelecimento ON public.produto_grupos;
CREATE TRIGGER produto_grupos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF produto_id, grupo_id, tenant_id ON public.produto_grupos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('produto_id', 'products', 'grupo_id', 'grupos_complemento');

DROP TRIGGER IF EXISTS grupo_subgrupos_mesmo_estabelecimento ON public.grupo_subgrupos;
CREATE TRIGGER grupo_subgrupos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF grupo_pai_id, grupo_filho_id, tenant_id ON public.grupo_subgrupos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('grupo_pai_id', 'grupos_complemento', 'grupo_filho_id', 'grupos_complemento');

DROP TRIGGER IF EXISTS grupo_escolha_itens_mesmo_estabelecimento ON public.grupo_escolha_itens;
CREATE TRIGGER grupo_escolha_itens_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF grupo_id, produto_id, tenant_id ON public.grupo_escolha_itens
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('grupo_id', 'grupos_escolha', 'produto_id', 'products');

DROP TRIGGER IF EXISTS grupos_escolha_mesmo_estabelecimento ON public.grupos_escolha;
CREATE TRIGGER grupos_escolha_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF produto_id, combo_id, tenant_id ON public.grupos_escolha
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('produto_id', 'products', 'combo_id', 'combos');

DROP TRIGGER IF EXISTS grupos_complemento_mesmo_estabelecimento ON public.grupos_complemento;
CREATE TRIGGER grupos_complemento_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF produto_id, tenant_id ON public.grupos_complemento
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('produto_id', 'products');

DROP TRIGGER IF EXISTS complementos_mesmo_estabelecimento ON public.complementos;
CREATE TRIGGER complementos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF grupo_id, produto_id, tenant_id ON public.complementos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('grupo_id', 'grupos_complemento', 'produto_id', 'products');

DROP TRIGGER IF EXISTS produto_delivery_mesmo_estabelecimento ON public.produto_delivery;
CREATE TRIGGER produto_delivery_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF produto_id, tenant_id ON public.produto_delivery
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('produto_id', 'products');

DROP TRIGGER IF EXISTS combos_mesmo_estabelecimento ON public.combos;
CREATE TRIGGER combos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF item_principal_id, tenant_id ON public.combos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('item_principal_id', 'products');

DROP TRIGGER IF EXISTS combo_produtos_mesmo_estabelecimento ON public.combo_produtos;
CREATE TRIGGER combo_produtos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF combo_id, produto_id, tenant_id ON public.combo_produtos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('combo_id', 'combos', 'produto_id', 'products');

DROP TRIGGER IF EXISTS combo_subprodutos_mesmo_estabelecimento ON public.combo_subprodutos;
CREATE TRIGGER combo_subprodutos_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF combo_id, subproduto_id, tenant_id ON public.combo_subprodutos
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('combo_id', 'combos', 'subproduto_id', 'subprodutos');

DROP TRIGGER IF EXISTS categoria_grupo_mesmo_estabelecimento ON public.categoria_grupo;
CREATE TRIGGER categoria_grupo_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF grupo_id, tenant_id ON public.categoria_grupo
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('grupo_id', 'grupos_categoria');

-- O cadastro fiscal do produto tem a mesma chave única sem estabelecimento.
DROP TRIGGER IF EXISTS itens_fiscal_mesmo_estabelecimento ON public.itens_fiscal;
CREATE TRIGGER itens_fiscal_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF item_id, tenant_id ON public.itens_fiscal
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('item_id', 'products');

-- ── 2. Subgrupo sem ciclo (item 3) ─────────────────────────────────
-- Roda depois do gatilho de estabelecimento (ordem alfabética do nome), então
-- as duas pontas já são do mesmo estabelecimento da ligação.
CREATE OR REPLACE FUNCTION public.grupo_subgrupos_sem_ciclo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Grupo dentro dele mesmo: a trava grupo_subgrupos_sem_auto responde,
  -- com o recado de antes.
  IF NEW.grupo_pai_id = NEW.grupo_filho_id THEN
    RETURN NEW;
  END IF;

  -- Duas ligações gravadas ao mesmo tempo (A em B e B em A) não se veriam;
  -- a fila por estabelecimento faz a segunda enxergar a primeira.
  PERFORM pg_advisory_xact_lock(hashtextextended('grupo_subgrupos:' || NEW.tenant_id::text, 0));

  IF EXISTS (
    WITH RECURSIVE abaixo(grupo_id) AS (
      SELECT NEW.grupo_filho_id
      UNION
      SELECT gs.grupo_filho_id
        FROM public.grupo_subgrupos gs
        JOIN abaixo a ON gs.grupo_pai_id = a.grupo_id
       WHERE gs.tenant_id = NEW.tenant_id
         AND gs.id IS DISTINCT FROM NEW.id
    )
    SELECT 1 FROM abaixo WHERE grupo_id = NEW.grupo_pai_id
  ) THEN
    RAISE EXCEPTION 'Esse subgrupo já tem este grupo dentro dele. Ligar os dois deixaria um dentro do outro sem fim.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.grupo_subgrupos_sem_ciclo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS grupo_subgrupos_sem_ciclo ON public.grupo_subgrupos;
CREATE TRIGGER grupo_subgrupos_sem_ciclo
  BEFORE INSERT OR UPDATE OF grupo_pai_id, grupo_filho_id, tenant_id ON public.grupo_subgrupos
  FOR EACH ROW EXECUTE FUNCTION public.grupo_subgrupos_sem_ciclo();

-- ── 3. Montagem do grupo com teto (item 3) ─────────────────────────
-- Vem de 20260822 (a única definição de montar_grupo_delivery). O objeto de
-- cada grupo é o mesmo de antes (id, nome, min, max, itens, subgrupos, na
-- mesma ordem). Mudanças:
--   • profundidade fora de 0 a 6 devolve NULL (antes, negativa passava);
--   • grupo que já está no caminho não é montado de novo (ciclo antigo que
--     já esteja gravado não se repete);
--   • cada subgrupo é montado uma vez (antes, a chamada se repetia na lista
--     do SELECT e no WHERE, dobrando a cada nível);
--   • no máximo 50 grupos por árvore, gastos na ordem da tela, e 10000
--     subgrupos por abertura do cardápio (o saldo, na função de fora). O
--     saldo não distingue grafo montado para pesar de cardápio grande de
--     verdade: cardapio_subgrupos_por_abertura() mostra quanto cada cardápio
--     monta, e a conferência do fim avisa quem está perto do saldo.
CREATE OR REPLACE FUNCTION public.montar_grupo_delivery_no(
  p_grupo_id uuid,
  p_tenant   uuid,
  p_depth    integer,
  p_caminho  uuid[],
  p_restante integer,
  OUT grupo    jsonb,
  OUT restante integer
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_grupo public.grupos_complemento;
  v_filho uuid;
  v_sub   jsonb;
  v_subs  jsonb := '[]'::jsonb;
BEGIN
  grupo    := NULL;
  restante := coalesce(p_restante, 0);

  IF p_depth IS NULL OR p_depth < 0 OR p_depth > 6
     OR restante <= 0
     OR p_grupo_id = ANY (coalesce(p_caminho, '{}'::uuid[])) THEN
    RETURN;
  END IF;

  SELECT * INTO v_grupo
  FROM public.grupos_complemento
  WHERE id = p_grupo_id AND tenant_id = p_tenant;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  restante := restante - 1;

  FOR v_filho IN
    SELECT gs.grupo_filho_id
      FROM public.grupo_subgrupos gs
     WHERE gs.grupo_pai_id = v_grupo.id AND gs.tenant_id = p_tenant
     ORDER BY gs.ordem
  LOOP
    EXIT WHEN restante <= 0;
    SELECT m.grupo, m.restante INTO v_sub, restante
      FROM public.montar_grupo_delivery_no(v_filho, p_tenant, p_depth + 1,
                                           coalesce(p_caminho, '{}'::uuid[]) || v_grupo.id, restante) m;
    IF v_sub IS NOT NULL THEN
      v_subs := v_subs || jsonb_build_array(v_sub);
    END IF;
  END LOOP;

  grupo := jsonb_build_object(
    'id',   v_grupo.id,
    'nome', v_grupo.nome,
    'min',  v_grupo.min_escolhas,
    'max',  v_grupo.max_escolhas,
    'itens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'preco', c.preco)
                       ORDER BY c.ordem, c.nome)
      FROM public.complementos c
      WHERE c.grupo_id = v_grupo.id AND c.tenant_id = p_tenant AND c.disponivel
    ), '[]'::jsonb),
    'subgrupos', v_subs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer) TO service_role;

-- O saldo de subgrupos por abertura do cardápio. A revisão de segurança
-- mediu, como anônimo, um DAG sem ciclo de 12 grupos (66 ligações) ligado a
-- 150 produtos: 10,3 MB em 6,4 s por abertura, porque cada par (produto,
-- grupo) montava a própria árvore de até 50 grupos. cardapio_publico chama
-- esta função uma vez por par dentro de um único comando, então o saldo fica
-- numa configuração local da transação (gm.cardapio_subgrupos), marcada com
-- o horário do comando: comando novo, saldo cheio. Com o saldo no fim, o
-- grupo continua aparecendo com os itens dele, só sem os subgrupos (nunca
-- some da lista nem vira nulo), e o custo volta a crescer só com o número
-- de ligações. O saldo era 2000 e cortava, sem aviso, um cardápio honesto
-- de 2500 subgrupos (segunda revisão de segurança); com 10000, esse sai
-- inteiro e o DAG acima fica em 2,25 MB e menos de 1 s com 1 opção por
-- grupo. O saldo conta subgrupos, não opções: com 20 opções em cada grupo
-- do DAG, a terceira revisão mediu 25,2 MB em 2,9 s (sem o DAG, 3,9 MB em
-- 0,34 s). O custo fica na própria loja e o statement_timeout do anon corta
-- a chamada; contar as opções no saldo é decisão do dono.
-- VOLATILE porque guarda o saldo; como efeito, o planejador deixa de montar
-- cada par duas vezes (no filtro e na lista do subselect do cardápio).
CREATE OR REPLACE FUNCTION public.montar_grupo_delivery(p_grupo_id uuid, p_tenant uuid, p_depth integer)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c_teto_grupos     constant integer := 50;
  c_teto_subgrupos  constant integer := 10000;
  v_comando text := statement_timestamp()::text;
  v_guardado text := current_setting('gm.cardapio_subgrupos', true);
  v_saldo   integer := c_teto_subgrupos;
  v_teto    integer;
  v_json    jsonb;
  v_resto   integer;
BEGIN
  IF p_depth IS NULL OR p_depth < 0 OR p_depth > 6 THEN
    RETURN NULL;
  END IF;

  -- O saldo deste comando, se já começou a ser gasto. Valor de outro
  -- comando, ou fora da forma, vale como saldo cheio.
  IF split_part(coalesce(v_guardado, ''), '|', 1) = v_comando
     AND split_part(v_guardado, '|', 2) ~ '^[0-9]{1,9}$' THEN
    v_saldo := least(split_part(v_guardado, '|', 2)::integer, c_teto_subgrupos);
  END IF;

  -- A raiz sempre; os subgrupos até o teto da árvore e o saldo.
  v_teto := 1 + least(c_teto_grupos - 1, v_saldo);
  SELECT m.grupo, m.restante INTO v_json, v_resto
    FROM public.montar_grupo_delivery_no(p_grupo_id, p_tenant, p_depth, '{}'::uuid[], v_teto) m;

  IF v_json IS NOT NULL THEN
    v_saldo := v_saldo - (v_teto - v_resto - 1);
    PERFORM set_config('gm.cardapio_subgrupos', v_comando || '|' || v_saldo, true);
  END IF;

  RETURN v_json;
END;
$$;

-- ── 4. Ajudantes só por dentro (item 3) ────────────────────────────
-- Chamadas só por cardapio_publico, criar_pedido_delivery,
-- registrar_venda_delivery, meus_pedidos_delivery, calcular_taxa_entrega e
-- registrar_feedback_cliente, todas SECURITY DEFINER do dono. Sem isto o
-- anon lia grupos e complementos de loja sem o módulo de delivery pelo uuid
-- do estabelecimento, e escolhia a profundidade da montagem.
REVOKE ALL ON FUNCTION public.montar_grupo_delivery(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grupos_do_produto(bigint, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_tenant_por_slug(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.montar_grupo_delivery(uuid, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.grupos_do_produto(bigint, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_tenant_por_slug(text) TO service_role;

-- ── 5. Bloqueio do login por identidade e origem (item 4) ──────────
-- Vem de 20260927 (a única definição das três funções). Parâmetros e
-- formato de resposta iguais; muda o que é contado (cabeçalho, item 4).
--
-- As contas moram na mesma tabela, com chaves que não se confundem:
--   conta da identidade: md5(identidade), a mesma chave de antes;
--   conta da origem:     'o:' || md5(identidade || '|' || origem);
--   conta do grupo:      'g:' || md5(identidade || '|' || grupo), que só
--                        limita quanto o grupo soma na conta da identidade
--                        e nunca bloqueia ninguém.

-- A chave da conta de uma identidade vista desta origem.
CREATE OR REPLACE FUNCTION public.login_tentativas_chave_origem(p_chave text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT 'o:' || md5(lower(p_chave) || '|' || coalesce(public.delivery_origem_do_freio(), 'sem-origem'));
$$;

REVOKE ALL ON FUNCTION public.login_tentativas_chave_origem(text) FROM PUBLIC, anon, authenticated;

-- A chave do grupo de origem de uma identidade: o que soma na conta da
-- identidade. IPv6 pelo /48 (delivery_origem_do_freio já entrega o /64);
-- IPv4, IPv4 mapeado, 'invalida' e sem origem ficam como na conta da origem,
-- então para eles nada muda. O /64 continua valendo para o bloqueio de quem
-- está digitando.
CREATE OR REPLACE FUNCTION public.login_tentativas_chave_grupo(p_chave text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT 'g:' || md5(lower(p_chave) || '|' || coalesce(
           CASE WHEN s.origem LIKE '%/64' THEN set_masklen(s.origem::cidr, 48)::text ELSE s.origem END,
           'sem-origem'))
    FROM (SELECT public.delivery_origem_do_freio() AS origem) s;
$$;

REVOKE ALL ON FUNCTION public.login_tentativas_chave_grupo(text) FROM PUBLIC, anon, authenticated;

-- Leitura do estado (anon, pré-login). Consulta, não conta. Bloqueado se a
-- conta desta origem ou a conta da identidade estiver bloqueada; o que
-- resta é o desta origem, que é o que a tela mostra a quem está digitando.
CREATE OR REPLACE FUNCTION public.login_tentativas_estado(p_chave text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_max     constant integer  := 5;
  v_janela  constant interval := interval '15 minutes';
  v_conta   public.login_tentativas%ROWTYPE;
  v_origem  public.login_tentativas%ROWTYPE;
  v_ate     timestamptz;
  v_restam  integer := v_max;
BEGIN
  IF p_chave IS NULL OR length(p_chave) = 0 OR length(p_chave) > 200 THEN
    RETURN jsonb_build_object('bloqueado', false, 'restantes', v_max, 'segundos', 0);
  END IF;

  SELECT * INTO v_conta  FROM public.login_tentativas WHERE chave = md5(lower(p_chave));
  SELECT * INTO v_origem FROM public.login_tentativas WHERE chave = public.login_tentativas_chave_origem(p_chave);

  v_ate := greatest(
    CASE WHEN v_conta.bloqueado_ate  > now() THEN v_conta.bloqueado_ate  END,
    CASE WHEN v_origem.bloqueado_ate > now() THEN v_origem.bloqueado_ate END
  );
  IF v_ate IS NOT NULL THEN
    RETURN jsonb_build_object(
      'bloqueado', true,
      'restantes', 0,
      'segundos',  ceil(extract(epoch FROM (v_ate - now())))::integer
    );
  END IF;

  -- Janela vencida ou sem falha: o limite cheio. Dentro da janela, o que
  -- falta até o próximo bloqueio (a cada 5 falhas).
  IF v_origem.chave IS NOT NULL AND v_origem.janela_inicio >= now() - v_janela THEN
    v_restam := v_max - (v_origem.falhas % v_max);
  END IF;

  RETURN jsonb_build_object('bloqueado', false, 'restantes', v_restam, 'segundos', 0);
END;
$fn$;

-- Somar uma falha (anon, pré-login). Só SOMA, e só fora de bloqueio.
CREATE OR REPLACE FUNCTION public.login_tentativas_falha(p_chave text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_max          constant integer  := 5;   -- falhas de uma origem até o bloqueio dela
  v_max_conta    constant integer  := 20;  -- falhas da identidade, somando as origens
  v_janela       constant interval := interval '15 minutes';
  v_bloqueio     constant interval := interval '2 minutes';
  v_chave_conta  text;
  v_chave_origem text;
  v_chave_grupo  text;
  v_conta        public.login_tentativas%ROWTYPE;
  v_origem       public.login_tentativas%ROWTYPE;
  v_grupo        public.login_tentativas%ROWTYPE;
  v_falhas       integer;
  v_inicio       timestamptz;
  v_ate_origem   timestamptz;
  v_falhas_grupo integer;
  v_inicio_grupo timestamptz;
  v_falhas_conta integer;
  v_inicio_conta timestamptz;
  v_ate_conta    timestamptz;
  v_ate          timestamptz;
BEGIN
  IF p_chave IS NULL OR length(p_chave) = 0 OR length(p_chave) > 200 THEN
    RAISE EXCEPTION 'Identificador de login inválido.' USING ERRCODE = 'check_violation';
  END IF;

  -- Limpeza oportunista, como antes: linha parada há mais de uma hora não
  -- tem mais efeito nenhum sobre a regra.
  DELETE FROM public.login_tentativas
   WHERE janela_inicio < now() - interval '1 hour'
     AND (bloqueado_ate IS NULL OR bloqueado_ate < now());

  v_chave_conta  := md5(lower(p_chave));
  v_chave_origem := public.login_tentativas_chave_origem(p_chave);
  v_chave_grupo  := public.login_tentativas_chave_grupo(p_chave);

  -- Uma falha de cada vez por identidade: duas chamadas juntas não perdem
  -- a soma uma da outra.
  PERFORM pg_advisory_xact_lock(hashtextextended('login_tentativas:' || v_chave_conta, 0));

  SELECT * INTO v_conta  FROM public.login_tentativas WHERE chave = v_chave_conta;
  SELECT * INTO v_origem FROM public.login_tentativas WHERE chave = v_chave_origem;
  SELECT * INTO v_grupo  FROM public.login_tentativas WHERE chave = v_chave_grupo;

  -- Bloqueada agora (esta origem ou a identidade): a chamada não conta e
  -- não estica o bloqueio.
  v_ate := greatest(
    CASE WHEN v_conta.bloqueado_ate  > now() THEN v_conta.bloqueado_ate  END,
    CASE WHEN v_origem.bloqueado_ate > now() THEN v_origem.bloqueado_ate END
  );
  IF v_ate IS NOT NULL THEN
    RETURN jsonb_build_object(
      'bloqueado', true,
      'restantes', 0,
      'segundos',  ceil(extract(epoch FROM (v_ate - now())))::integer
    );
  END IF;

  -- Esta origem: falhas somadas na janela de 15 minutos; a cada 5, dois
  -- minutos de bloqueio (5 erradas, espera, mais 5, como a tela promete).
  IF v_origem.chave IS NULL OR v_origem.janela_inicio < now() - v_janela THEN
    v_falhas := 1;
    v_inicio := now();
  ELSE
    v_falhas := v_origem.falhas + 1;
    v_inicio := v_origem.janela_inicio;
  END IF;
  v_ate_origem := CASE WHEN v_falhas % v_max = 0 THEN now() + v_bloqueio END;

  INSERT INTO public.login_tentativas (chave, falhas, janela_inicio, bloqueado_ate)
  VALUES (v_chave_origem, v_falhas, v_inicio, v_ate_origem)
  ON CONFLICT (chave) DO UPDATE
    SET falhas        = EXCLUDED.falhas,
        janela_inicio = EXCLUDED.janela_inicio,
        bloqueado_ate = EXCLUDED.bloqueado_ate;

  -- O grupo desta origem (o /48 no IPv6, a própria origem no resto): só
  -- conta, nunca bloqueia. Para IPv4 ele soma exatamente o que a conta da
  -- origem soma, então a regra de antes não muda.
  IF v_grupo.chave IS NULL OR v_grupo.janela_inicio < now() - v_janela THEN
    v_falhas_grupo := 1;
    v_inicio_grupo := now();
  ELSE
    v_falhas_grupo := v_grupo.falhas + 1;
    v_inicio_grupo := v_grupo.janela_inicio;
  END IF;

  INSERT INTO public.login_tentativas (chave, falhas, janela_inicio, bloqueado_ate)
  VALUES (v_chave_grupo, v_falhas_grupo, v_inicio_grupo, NULL)
  ON CONFLICT (chave) DO UPDATE
    SET falhas        = EXCLUDED.falhas,
        janela_inicio = EXCLUDED.janela_inicio,
        bloqueado_ate = NULL;

  -- A identidade, somando os grupos: cada grupo entra com no máximo as 5
  -- primeiras falhas da janela dele, então um grupo sozinho soma no máximo
  -- 10 numa janela da identidade e nunca chega às 20. Trocar de /64 dentro
  -- do mesmo /48 não abre conta nova aqui.
  IF v_falhas_grupo <= v_max THEN
    IF v_conta.chave IS NULL OR v_conta.janela_inicio < now() - v_janela THEN
      v_falhas_conta := 1;
      v_inicio_conta := now();
    ELSE
      v_falhas_conta := v_conta.falhas + 1;
      v_inicio_conta := v_conta.janela_inicio;
    END IF;
    v_ate_conta := CASE WHEN v_falhas_conta % v_max_conta = 0 THEN now() + v_bloqueio END;

    INSERT INTO public.login_tentativas (chave, falhas, janela_inicio, bloqueado_ate)
    VALUES (v_chave_conta, v_falhas_conta, v_inicio_conta, v_ate_conta)
    ON CONFLICT (chave) DO UPDATE
      SET falhas        = EXCLUDED.falhas,
          janela_inicio = EXCLUDED.janela_inicio,
          bloqueado_ate = EXCLUDED.bloqueado_ate;
  END IF;

  v_ate := greatest(v_ate_origem, v_ate_conta);
  RETURN jsonb_build_object(
    'bloqueado', v_ate IS NOT NULL,
    'restantes', CASE WHEN v_ate IS NULL THEN v_max - (v_falhas % v_max) ELSE 0 END,
    'segundos',  CASE WHEN v_ate IS NULL THEN 0
                      ELSE ceil(extract(epoch FROM (v_ate - now())))::integer END
  );
END;
$fn$;

-- Zerar no acerto (só authenticated, identidade vinda do JWT). Limpa só a
-- conta da origem de quem entrou e a do grupo dela: o acerto de uma pessoa
-- não apaga as falhas que outras origens somaram na identidade.
CREATE OR REPLACE FUNCTION public.login_tentativas_sucesso()
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth
AS $fn$
DECLARE
  v_email text;
BEGIN
  v_email := nullif(auth.jwt() ->> 'email', '');
  IF v_email IS NULL THEN
    RETURN;  -- sem token não há o que limpar; não é erro do usuário
  END IF;

  DELETE FROM public.login_tentativas
   WHERE chave IN (public.login_tentativas_chave_origem(v_email), public.login_tentativas_chave_grupo(v_email));
END;
$fn$;

REVOKE ALL ON FUNCTION public.login_tentativas_estado(text)  FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_tentativas_falha(text)   FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_tentativas_sucesso()     FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.login_tentativas_estado(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_tentativas_falha(text)  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_tentativas_sucesso()    TO authenticated;

-- ── 6. Contagem do que já está gravado (para o dono) ───────────────
-- Só conta, não altera. Uma entrada por referência travada no item 1 e 2
-- (lida dos próprios gatilhos, então gatilho novo entra sozinho) e o número
-- de grupos que já estão em ciclo.
CREATE OR REPLACE FUNCTION public.referencias_entre_estabelecimentos()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_gatilho  record;
  v_args     text[];
  i          integer;
  v_n        bigint;
  v_contagem jsonb := '{}'::jsonb;
BEGIN
  FOR v_gatilho IN
    SELECT c.relname AS tabela,
           array_remove(string_to_array(encode(t.tgargs, 'escape'), E'\\000'), '') AS args
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
     WHERE t.tgfoid = 'public.referencia_do_mesmo_estabelecimento()'::regprocedure
       AND NOT t.tgisinternal
     ORDER BY c.relname
  LOOP
    v_args := v_gatilho.args;
    FOR i IN 0 .. (coalesce(array_length(v_args, 1), 0) / 2) - 1 LOOP
      EXECUTE format(
        'SELECT count(*) FROM public.%I x JOIN public.%I r ON r.id = x.%I WHERE r.tenant_id IS DISTINCT FROM x.tenant_id',
        v_gatilho.tabela, v_args[2 * i + 2], v_args[2 * i + 1])
        INTO v_n;
      v_contagem := v_contagem || jsonb_build_object(v_gatilho.tabela || '.' || v_args[2 * i + 1], v_n);
    END LOOP;
  END LOOP;

  WITH RECURSIVE alcance(tenant_id, origem, atual) AS (
    SELECT gs.tenant_id, gs.grupo_pai_id, gs.grupo_filho_id
      FROM public.grupo_subgrupos gs
    UNION
    SELECT a.tenant_id, a.origem, gs.grupo_filho_id
      FROM alcance a
      JOIN public.grupo_subgrupos gs
        ON gs.grupo_pai_id = a.atual AND gs.tenant_id = a.tenant_id
  )
  SELECT count(DISTINCT origem) INTO v_n FROM alcance WHERE origem = atual;
  v_contagem := v_contagem || jsonb_build_object('grupo_subgrupos.grupos_em_ciclo', v_n);

  RETURN v_contagem;
END;
$$;

COMMENT ON FUNCTION public.referencias_entre_estabelecimentos() IS
  'Conta, sem alterar, as linhas que apontam para linha de outro estabelecimento (por tabela.coluna) e os grupos de complemento que estão em ciclo. Só o dono e o servidor executam.';

REVOKE ALL ON FUNCTION public.referencias_entre_estabelecimentos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referencias_entre_estabelecimentos() TO service_role;

-- Quantos subgrupos uma abertura do cardápio de cada estabelecimento monta
-- hoje, sem o saldo (item 3). Achado da segunda revisão de segurança: o
-- saldo corta sem aviso o cardápio que passa dele, e nem a loja nem o dono
-- tinham como saber. Mesmo critério de cardapio_publico (produto ativo,
-- publicado, disponível, fora de categoria interna e com preço) e de
-- montar_grupo_delivery (cada par produto e grupo gasta os subgrupos da
-- própria árvore, até 49 abaixo da raiz). A árvore de cada grupo é montada
-- uma vez só, com o mesmo teto, então o custo da contagem cresce com o
-- número de grupos ligados, e não com o de produtos. Só conta, não altera.
CREATE OR REPLACE FUNCTION public.cardapio_subgrupos_por_abertura()
RETURNS TABLE (tenant_id uuid, slug text, subgrupos bigint)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH pares AS (
    SELECT p.tenant_id, pg.grupo_id, count(*) AS n
      FROM public.config_delivery cfg
      JOIN public.products p
        ON p.tenant_id = cfg.tenant_id
      JOIN public.produto_delivery pd
        ON pd.produto_id = p.id AND pd.tenant_id = p.tenant_id
      JOIN public.produto_grupos pg
        ON pg.produto_id = p.id AND pg.tenant_id = p.tenant_id
     WHERE p.active
       AND pd.disponivel
       AND NOT public.categoria_interna(p.category)
       AND COALESCE(p.price, 0) > 0
     GROUP BY p.tenant_id, pg.grupo_id
  )
  SELECT pr.tenant_id, t.slug,
         sum(CASE WHEN m.grupo IS NULL THEN 0 ELSE pr.n * (50 - m.restante - 1) END)::bigint
    FROM pares pr
    JOIN public.tenants t ON t.id = pr.tenant_id
    CROSS JOIN LATERAL public.montar_grupo_delivery_no(pr.grupo_id, pr.tenant_id, 0, '{}'::uuid[], 50) m
   GROUP BY pr.tenant_id, t.slug
   ORDER BY 3 DESC, 2;
$$;

COMMENT ON FUNCTION public.cardapio_subgrupos_por_abertura() IS
  'Quantos subgrupos uma abertura do cardápio de cada estabelecimento monta hoje, sem o saldo de montar_grupo_delivery. Acima do saldo, produtos aparecem sem os subgrupos. Só o dono e o servidor executam.';

REVOKE ALL ON FUNCTION public.cardapio_subgrupos_por_abertura() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cardapio_subgrupos_por_abertura() TO service_role;

-- ── 7. Conferência ─────────────────────────────────────────────────
DO $conf$
DECLARE
  v_esperado record;
  v_args     text[];
  v_def      text;
  v_tabela   text;
  i          integer;
  v_contagem jsonb;
  v_sujas    bigint;
  v_cabecalho text := coalesce(current_setting('request.headers', true), '');
  -- O saldo de montar_grupo_delivery (conferido no texto dela, abaixo) e a
  -- partir de quanto o cardápio de um estabelecimento está perto dele.
  c_saldo    constant integer := 10000;
  c_perto    constant integer := 8000;
  v_loja     record;
  v_perto    integer := 0;
BEGIN
  -- Cada gatilho de referência existe, roda antes de gravar, por linha, e
  -- aponta para colunas e tabelas de verdade (com id e tenant_id).
  FOR v_esperado IN
    SELECT * FROM (VALUES
      ('estoque',             ARRAY['produto_id', 'products']),
      ('estoque_subprodutos', ARRAY['subproduto_id', 'subprodutos']),
      ('estoque_entradas',    ARRAY['product_id', 'products']),
      ('produto_grupos',      ARRAY['produto_id', 'products', 'grupo_id', 'grupos_complemento']),
      ('grupo_subgrupos',     ARRAY['grupo_pai_id', 'grupos_complemento', 'grupo_filho_id', 'grupos_complemento']),
      ('grupo_escolha_itens', ARRAY['grupo_id', 'grupos_escolha', 'produto_id', 'products']),
      ('grupos_escolha',      ARRAY['produto_id', 'products', 'combo_id', 'combos']),
      ('grupos_complemento',  ARRAY['produto_id', 'products']),
      ('complementos',        ARRAY['grupo_id', 'grupos_complemento', 'produto_id', 'products']),
      ('produto_delivery',    ARRAY['produto_id', 'products']),
      ('combos',              ARRAY['item_principal_id', 'products']),
      ('combo_produtos',      ARRAY['combo_id', 'combos', 'produto_id', 'products']),
      ('combo_subprodutos',   ARRAY['combo_id', 'combos', 'subproduto_id', 'subprodutos']),
      ('categoria_grupo',     ARRAY['grupo_id', 'grupos_categoria']),
      ('itens_fiscal',        ARRAY['item_id', 'products'])
    ) AS e(tabela, args)
  LOOP
    SELECT array_remove(string_to_array(encode(t.tgargs, 'escape'), E'\\000'), ''),
           pg_get_triggerdef(t.oid)
      INTO v_args, v_def
      FROM pg_trigger t
     WHERE t.tgrelid = ('public.' || v_esperado.tabela)::regclass
       AND t.tgname = v_esperado.tabela || '_mesmo_estabelecimento'
       AND t.tgfoid = 'public.referencia_do_mesmo_estabelecimento()'::regprocedure
       AND t.tgenabled <> 'D';
    IF v_args IS DISTINCT FROM v_esperado.args THEN
      RAISE EXCEPTION 'Gatilho de estabelecimento de % ausente, desligado ou com argumentos %.', v_esperado.tabela, v_args;
    END IF;
    IF v_def NOT LIKE '%BEFORE INSERT OR UPDATE OF%' OR v_def NOT LIKE '%FOR EACH ROW%' THEN
      RAISE EXCEPTION 'Gatilho de estabelecimento de % não roda antes de gravar, por linha.', v_esperado.tabela;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = v_esperado.tabela AND column_name = 'tenant_id') THEN
      RAISE EXCEPTION '% não tem tenant_id.', v_esperado.tabela;
    END IF;
    FOR i IN 0 .. (array_length(v_args, 1) / 2) - 1 LOOP
      v_tabela := v_args[2 * i + 2];
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = v_esperado.tabela AND column_name = v_args[2 * i + 1])
         OR (SELECT count(*) FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = v_tabela AND column_name IN ('id', 'tenant_id')) <> 2 THEN
        RAISE EXCEPTION 'Referência %.% para % não confere com as tabelas.', v_esperado.tabela, v_args[2 * i + 1], v_tabela;
      END IF;
    END LOOP;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                 WHERE tgrelid = 'public.grupo_subgrupos'::regclass AND tgname = 'grupo_subgrupos_sem_ciclo'
                   AND tgfoid = 'public.grupo_subgrupos_sem_ciclo()'::regprocedure AND tgenabled <> 'D') THEN
    RAISE EXCEPTION 'grupo_subgrupos ficou sem a trava de ciclo.';
  END IF;

  -- As funções que decidem com poder de dono têm search_path fixo.
  IF EXISTS (SELECT 1 FROM pg_proc p
              WHERE p.oid IN ('public.referencia_do_mesmo_estabelecimento()'::regprocedure,
                              'public.grupo_subgrupos_sem_ciclo()'::regprocedure,
                              'public.montar_grupo_delivery(uuid, uuid, integer)'::regprocedure,
                              'public.login_tentativas_estado(text)'::regprocedure,
                              'public.login_tentativas_falha(text)'::regprocedure)
                AND (NOT p.prosecdef OR NOT coalesce(p.proconfig::text LIKE '%search_path=public%', false))) THEN
    RAISE EXCEPTION 'Uma função desta migration perdeu o SECURITY DEFINER ou o search_path fixo.';
  END IF;

  -- A montagem recusa profundidade de fora (sem ler nada).
  IF public.montar_grupo_delivery(gen_random_uuid(), gen_random_uuid(), -60) IS NOT NULL
     OR public.montar_grupo_delivery(gen_random_uuid(), gen_random_uuid(), 7) IS NOT NULL THEN
    RAISE EXCEPTION 'montar_grupo_delivery aceitou profundidade fora de 0 a 6.';
  END IF;
  IF position('montar_grupo_delivery_no' in pg_get_functiondef('public.montar_grupo_delivery(uuid, uuid, integer)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'montar_grupo_delivery sem o teto de grupos.';
  END IF;
  -- E o saldo de subgrupos por abertura do cardápio: guardado por comando,
  -- então a função é VOLATILE (o planejador não a repete nem a guarda).
  v_def := regexp_replace(pg_get_functiondef('public.montar_grupo_delivery(uuid, uuid, integer)'::regprocedure), '--.*', '', 'gn');
  IF (SELECT provolatile FROM pg_proc WHERE oid = 'public.montar_grupo_delivery(uuid, uuid, integer)'::regprocedure) <> 'v'
     OR position('c_teto_subgrupos  constant integer := ' || c_saldo || ';' in v_def) = 0
     OR position('current_setting(''gm.cardapio_subgrupos'', true)' in v_def) = 0
     OR position('set_config(''gm.cardapio_subgrupos'', v_comando || ''|'' || v_saldo, true)' in v_def) = 0
     OR position('v_comando text := statement_timestamp()::text;' in v_def) = 0
     OR position('v_teto := 1 + least(c_teto_grupos - 1, v_saldo);' in v_def) = 0 THEN
    RAISE EXCEPTION 'montar_grupo_delivery sem o saldo de subgrupos por abertura do cardápio.';
  END IF;

  -- O login conta por origem.
  IF position('login_tentativas_chave_origem' in pg_get_functiondef('public.login_tentativas_estado(text)'::regprocedure)) = 0
     OR position('login_tentativas_chave_origem' in pg_get_functiondef('public.login_tentativas_falha(text)'::regprocedure)) = 0
     OR position('login_tentativas_chave_origem' in pg_get_functiondef('public.login_tentativas_sucesso()'::regprocedure)) = 0
     OR position('delivery_origem_do_freio' in pg_get_functiondef('public.login_tentativas_chave_origem(text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'O bloqueio do login não conta por origem.';
  END IF;
  -- A soma da identidade conta o IPv6 pelo /48, e o resto como a origem.
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "2001:db8:aa:bb::1"}', true);
  v_def := public.login_tentativas_chave_grupo('x@y');
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "2001:db8:aa:1::9"}', true);
  IF v_def IS DISTINCT FROM public.login_tentativas_chave_grupo('X@y')
     OR v_def IS DISTINCT FROM 'g:' || md5('x@y|2001:db8:aa::/48') THEN
    RAISE EXCEPTION 'A soma da identidade no login não agrupa o IPv6 pelo /48.';
  END IF;
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "2001:db8:ab:1::9"}', true);
  IF v_def = public.login_tentativas_chave_grupo('x@y') THEN
    RAISE EXCEPTION 'A soma da identidade no login juntou dois blocos /48 diferentes.';
  END IF;
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "198.51.100.7"}', true);
  IF public.login_tentativas_chave_grupo('x@y') IS DISTINCT FROM 'g:' || md5('x@y|198.51.100.7') THEN
    RAISE EXCEPTION 'A soma da identidade no login mudou a conta do IPv4.';
  END IF;
  PERFORM set_config('request.headers', v_cabecalho, true);
  IF position('v_falhas_grupo <= v_max' in pg_get_functiondef('public.login_tentativas_falha(text)'::regprocedure)) = 0
     OR position('login_tentativas_chave_grupo' in pg_get_functiondef('public.login_tentativas_sucesso()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'A conta da identidade no login não soma pelo grupo de origem.';
  END IF;

  -- Permissões: as portas públicas abertas, os ajudantes fechados.
  IF NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.meus_pedidos_delivery(text, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.calcular_taxa_entrega(text, text, text, numeric, numeric)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.registrar_feedback_cliente(text, integer, text, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.login_tentativas_estado(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.login_tentativas_falha(text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.login_tentativas_sucesso()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Uma porta pública da vitrine ou do login ficou fechada.';
  END IF;
  IF has_function_privilege('anon', 'public.login_tentativas_sucesso()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon consegue executar login_tentativas_sucesso(): o bloqueio seria zerável pelo atacante.';
  END IF;
  FOR v_def IN SELECT unnest(ARRAY[
      'public.montar_grupo_delivery(uuid, uuid, integer)',
      'public.montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer)',
      'public.grupos_do_produto(bigint, uuid)',
      'public.delivery_tenant_por_slug(text)',
      'public.login_tentativas_chave_origem(text)',
      'public.login_tentativas_chave_grupo(text)',
      'public.referencias_entre_estabelecimentos()',
      'public.cardapio_subgrupos_por_abertura()'])
  LOOP
    IF has_function_privilege('anon', v_def, 'EXECUTE')
       OR has_function_privilege('authenticated', v_def, 'EXECUTE') THEN
      RAISE EXCEPTION 'O ajudante interno % ficou aberto a anon ou authenticated.', v_def;
    END IF;
  END LOOP;

  -- O que já estava gravado antes desta migration. Nada é apagado.
  v_contagem := public.referencias_entre_estabelecimentos();
  SELECT coalesce(sum(value::bigint), 0) INTO v_sujas FROM jsonb_each_text(v_contagem);
  IF v_sujas > 0 THEN
    RAISE WARNING 'Já há linhas apontando para outro estabelecimento ou grupos em ciclo (nada foi apagado): %', v_contagem;
  ELSE
    RAISE NOTICE 'Nenhuma linha apontando para outro estabelecimento e nenhum grupo em ciclo: %', v_contagem;
  END IF;

  -- O saldo de subgrupos à vista: o cardápio perto dele ou acima dele tem
  -- produto que pode aparecer sem os subgrupos (e sem como pedir, se um
  -- deles for obrigatório). Nada é alterado.
  FOR v_loja IN
    SELECT c.tenant_id, c.slug, c.subgrupos
      FROM public.cardapio_subgrupos_por_abertura() c
     WHERE c.subgrupos >= c_perto
  LOOP
    v_perto := v_perto + 1;
    RAISE WARNING 'O cardápio de % (estabelecimento %) monta % subgrupos por abertura, e o saldo é %. Acima do saldo, produtos aparecem sem os subgrupos e, se algum for obrigatório, sem como pedir.',
      v_loja.slug, v_loja.tenant_id, v_loja.subgrupos, c_saldo;
  END LOOP;
  IF v_perto = 0 THEN
    RAISE NOTICE 'Nenhum cardápio perto do saldo de % subgrupos por abertura; o maior monta %.',
      c_saldo, coalesce((SELECT max(c.subgrupos) FROM public.cardapio_subgrupos_por_abertura() c), 0);
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270208_seguranca_referencias_e_login');
