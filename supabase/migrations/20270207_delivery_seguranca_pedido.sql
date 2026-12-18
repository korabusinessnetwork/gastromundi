-- ══════════════════════════════════════════════════════════════════
-- 20270207 · Segurança do pedido do delivery: o pedido anônimo e o painel
--            (teste de intrusão defensivo de 2026-12-18, frente BANCO,
--            passo 1)
--
-- O QUE ESTAVA ERRADO (cada item foi reproduzido num banco descartável; o
-- cenário 98 refaz o ataque e confere a recusa)
-- 1. Texto sem teto no pedido anônimo. Os gatilhos de 20260905 limitam nome,
--    telefone, CEP, bairro, endereço, complemento e observação, mas a cidade
--    (coluna de 20261207) ficou de fora, e criar_pedido_delivery gravava
--    delivery_pedido_itens.complementos do jeito que o cliente mandou: texto,
--    objeto ou lista com chave extra passavam crus. Um visitante sem login
--    gravava dezenas de MB por pedido no banco que todos os estabelecimentos
--    dividem, e a loja não conseguia apagar.
-- 2. A mesma opção escrita de outro jeito ("cat:009402" e "cat:9402", uuid em
--    maiúsculas e em minúsculas) virava chaves diferentes no agrupamento. A
--    cobrança, o teto de 500 porções e o máximo do grupo liam só a forma
--    canônica (que valia 1), e a 20270205 relia a lista crua somando todas as
--    variantes: o cliente pagava 1 porção e a entrega mandava baixar milhares
--    do estoque.
-- 3. O id do aparelho (dispositivo_id) ficava legível pelo caixa, no SELECT e
--    no tempo real, e meus_pedidos_delivery aceitava o mesmo id em qualquer
--    loja. Como a vitrine usa a mesma chave do navegador em todas as lojas da
--    origem compartilhada, o funcionário de A lia os pedidos que o mesmo
--    cliente fez em B (número, total, endereço e itens).
-- 4. O cargo Caixa (e gerente e admin) tinha escrita livre em
--    delivery_pedidos e delivery_pedido_itens (policies FOR ALL de 20260807):
--    reescrevia total, forma de pagamento e preço do pedido antes de fechar a
--    venda, criava pedido falso já em rota e levava pedido até entregue sem
--    venda nenhuma.
-- 5. Freios de aparelho e de origem (20270127) contornáveis: o IPv6 contava
--    por endereço exato (um bloco /64 dava endereços sem fim), lixo no
--    primeiro cabeçalho de origem desligava o freio em vez de cair para o
--    próximo, e pedido sem aparelho pulava o freio de aparelho.
-- 6. A avaliação pública (20270109) achava a loja direto em tenants, então
--    loja sem o módulo de delivery recebia avaliação anônima, e o único freio
--    era a cota de 30 por hora da loja inteira: um anônimo sozinho esgotava a
--    cota e calava os clientes de verdade.
-- 7. A taxa e a área de entrega saem da coordenada que o cliente declara
--    (decisão registrada: a geocodificação é no navegador, por custo), mas a
--    coordenada não ficava gravada, e o dono não tinha como conferir.
-- 8. cardapio_publico recalculava o objeto de cada produto em cada referência
--    do ORDER BY do jsonb_agg (cerca de 3,4 vezes o custo necessário).
--
-- A CORREÇÃO (no banco, que é o último ponto confiável: o atacante chama a
-- API direto, sem tela)
-- 1. delivery_pedido_limites ganha a cidade (até 120, como o bairro).
--    delivery_complementos_forma_ok confere a FORMA da lista de escolhas:
--    lista; cada entrada é texto com id de opção (uuid ou cat:<número>) ou
--    objeto só com id e qtd; nada mais. criar_pedido_delivery recusa o resto
--    antes de qualquer conta, e delivery_item_limites recusa no INSERT por
--    qualquer caminho (forma e no máximo 100 entradas).
-- 2. delivery_opcao_canonica escreve o id de um jeito só (uuid em minúsculas,
--    cat: com o número sem zeros à esquerda), ANTES de agrupar, cobrar, aplicar
--    o teto de porções e o máximo do grupo. delivery_pedido_itens.complementos
--    passa a guardar a lista que o servidor cobrou, já normalizada:
--    [{"id": ..., "qtd": n}]. registrar_venda_delivery (20270205) já lê esse
--    formato (objeto com id e qtd numérica) e continua lendo os pedidos
--    antigos como antes; ela não muda.
-- 3. O pedido guarda só dispositivo_hash, a impressão sha256 de
--    "<aparelho>:<estabelecimento>". A impressão de uma loja não serve para
--    calcular a de outra, e o id cru nunca mais é gravado: o gatilho
--    delivery_pedidos_aparelho_em_hash troca qualquer id cru que chegue (de
--    uma versão antiga da função ou do servidor) pela impressão, e a trava
--    delivery_pedidos_dispositivo_id_vazio garante a coluna antiga vazia. As
--    linhas que já existiam são convertidas aqui. meus_pedidos_delivery e o
--    freio por aparelho comparam a mesma impressão. A vitrine continua
--    mandando o mesmo campo dispositivo_id.
-- 4. Funcionário (qualquer cargo) não insere nem altera item e não insere
--    pedido: a policy FOR ALL vira FOR UPDATE só no pedido, e o item fica só
--    com leitura. No pedido, o gatilho delivery_pedidos_so_operacao deixa o
--    usuário do app mudar só status, entregador_id, valor_entregador,
--    entregador_pago_em e updated_at, exatamente as colunas que o painel grava
--    (atualizarStatusPedido, atribuirEntregadorPedido e
--    registrarPagamentoEntregador). O gatilho de status (20260815) ganha duas
--    regras: virar 'entregue' exige a venda já registrada
--    (vendas.delivery_pedido_id), e pedido com venda valendo não vira
--    'cancelado' (cancele a venda no caixa antes). O painel já chama
--    registrar_venda_delivery antes de mudar o status (avancarPedido).
--    A venda do pedido nasce só pela registrar_venda_delivery: o gatilho
--    venda_delivery_so_pelo_servidor recusa ao usuário do app INSERT em
--    vendas com delivery_pedido_id ou com origem 'delivery'. Achado da
--    revisão de segurança: sem ele, o caixa inseria pela API (policy
--    vendas_all_caixa_up, FOR ALL) uma venda de R$ 1,00 com o id do pedido,
--    a trava de 'entregue' passava, e a registrar_venda_delivery devolvia a
--    venda falsa como já existente; a venda calculada pelo servidor nunca
--    nascia. Mudar a venda depois de gravada já era recusado
--    (venda_so_cancelamento, 20270203).
-- 5. O freio de origem agrupa IPv6 pelo /64 (IPv4 mapeado em IPv6 continua
--    pelo endereço). Cabeçalho com lixo cai para o próximo cabeçalho; se há
--    cabeçalho de origem e nenhum é endereço válido, a origem é o balde comum
--    'invalida' da loja, em vez de desligar o freio. Pedido sem aparelho conta
--    num balde comum por origem: no máximo 10 por hora de uma mesma origem
--    (com aparelho, continuam 10 em 10 minutos por origem e 5 em 10 minutos
--    por aparelho). O freio passa a atender um pedido de cada vez por
--    estabelecimento (pg_advisory_xact_lock): numa rajada simultânea, todos
--    contavam antes de qualquer um gravar, e o teste de intrusão mediu 25
--    aceitos de 60 contra o teto de 20 por minuto. A criar_pedido_delivery
--    pega a mesma fila antes de calcular o número do pedido: com a fila só
--    no gatilho, quem esperava nela trazia um número velho, e a segunda
--    revisão de segurança mediu de 1 a 4 recusas "Não foi possível gerar o
--    número do pedido" em 18 pedidos honestos simultâneos numa loja.
-- 6. registrar_feedback_cliente acha a loja por delivery_tenant_por_slug (só
--    loja com o módulo de delivery) e, antes da cota da loja, conta 5
--    avaliações por hora por origem, guardadas como impressão em
--    delivery_origens, como o pedido.
-- 7. O pedido grava entrega_lat, entrega_lng (arredondadas a 7 casas) e
--    entrega_km (coluna nova, distância em linha reta até a origem do
--    estabelecimento, quando as duas pontas existem). Coordenada fora do
--    globo deixa de ser coordenada. A decisão de confiar na posição
--    declarada continua; agora fica o rastro para o dono conferir.
-- 8. OFFSET 0 no subselect dos produtos de cardapio_publico: o objeto de cada
--    produto é montado uma vez. O cenário 98 compara o resultado com a versão
--    sem OFFSET.
--
-- O QUE DEPENDE DO PROXY DO SUPABASE (fora do repositório, não adivinhado)
-- A origem vem de request.headers, que o PostgREST preenche com os
-- cabeçalhos que chegam até ele. A ordem lida é: cf-connecting-ip, o
-- PRIMEIRO elemento do x-forwarded-for, x-real-ip; vale o primeiro que for
-- endereço válido. O que este repositório não sabe:
--   • se o cf-connecting-ip chega em toda requisição (a Cloudflare o
--     preenche com o endereço que ela viu, e ele vence os outros);
--   • se, sem ele, o primeiro elemento do x-forwarded-for é o que o cliente
--     mandou (forjável) ou o que um proxy confiável escreveu;
--   • se algum desses cabeçalhos chega quando a chamada não passa pela
--     Cloudflare.
-- Sem nenhum desses cabeçalhos, o freio de origem não age (o de aparelho, o
-- de telefone e o teto de 20 por minuto da loja continuam). Conferir num
-- projeto que não seja produção, com uma função temporária que devolva as
-- chaves de request.headers, decide se vale fixar só o cf-connecting-ip.
--
-- FICA PARA O DONO
-- • A conversão das linhas antigas (item 3) dispara o tempo real uma vez por
--   pedido convertido (gatilho gm_transmitir), e os painéis abertos releem a
--   lista. Rodar fora do horário de pico.
-- • Pedidos antigos ainda abertos guardam a lista crua de escolhas; se algum
--   foi feito com variantes do mesmo id, a 20270205 ainda soma as variantes
--   na entrega. Consulta para conferir antes de aplicar:
--   SELECT p.numero FROM delivery_pedido_itens i JOIN delivery_pedidos p
--   ON p.id = i.pedido_id WHERE p.status NOT IN ('entregue', 'cancelado')
--   AND jsonb_typeof(i.complementos) = 'array'
--   AND jsonb_array_length(i.complementos) > 0;
-- • A barreira forte contra rodízio de endereços IPv4 é um desafio como o
--   Turnstile da Cloudflare (gratuito), conferido antes da função. Fora do
--   escopo desta migration. O mesmo vale para o rodízio de blocos /64 dentro
--   de um /56, que o provedor de casa costuma entregar a um cliente só: a
--   terceira revisão de segurança ocupou o teto de 20 por minuto da loja com
--   3 blocos /64 do mesmo /56, e a avaliação (5 por hora por origem) com 6.
--   Agrupar o freio por /56 fecharia isso no banco, ao custo de juntar num
--   balde só clientes honestos da mesma operadora móvel. Decisão do dono.
-- • O que já foi gravado antes desta correção não é apagado. A conferência
--   do fim conta os pedidos com cidade acima de 120 caracteres e os itens
--   com escolhas fora da forma (com o tamanho em bytes) e escreve o
--   resultado no aviso (WARNING quando há algum). Para repetir a contagem
--   depois: SELECT public.delivery_gravados_fora_do_teto(); Apagar é
--   decisão do dono.
-- • O id cru do aparelho que alguém já tenha lido antes desta migration
--   continua servindo para acompanhar os pedidos daquele aparelho em
--   qualquer loja, porque a impressão é calculada a partir dele. A única
--   forma de invalidar ids já vazados é a vitrine trocar o id guardado no
--   navegador, ao custo do histórico de Meus pedidos daquele aparelho.
-- • Cancelar pedido que já saiu para entrega e ainda não virou venda não
--   pede autorização nenhuma: o caixa que fica com o dinheiro de uma
--   entrega paga em espécie pode cancelar em vez de confirmar. Exigir a
--   senha de gerente (como cancelar venda, 20270203) ou registrar com
--   destaque é decisão do dono; esta migration não muda isso.
--
-- Depende da 20270204 e da 20270205 (colunas cartao_tipo e escolhas_texto,
-- texto_comparavel, texto_reais, delivery_qtd_do_payload). A conferência do
-- começo recusa aplicar sem elas.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'delivery_pedidos'
                   AND column_name = 'cartao_tipo')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'delivery_pedido_itens'
                      AND column_name = 'escolhas_texto')
     OR to_regprocedure('public.delivery_qtd_do_payload(jsonb)') IS NULL
     OR to_regprocedure('public.registrar_venda_delivery(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Segurança do pedido: aplique a 20270204_delivery_revisao_pedido e a 20270205_delivery_venda_completa antes desta.';
  END IF;
END
$dep$;

-- ── 1. Colunas ─────────────────────────────────────────────────────
ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS dispositivo_hash text,
  ADD COLUMN IF NOT EXISTS entrega_km numeric;

DO $col$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_pedidos_dispositivo_hash_formato'
      AND conrelid = 'public.delivery_pedidos'::regclass
  ) THEN
    ALTER TABLE public.delivery_pedidos
      ADD CONSTRAINT delivery_pedidos_dispositivo_hash_formato
      CHECK (dispositivo_hash ~ '^[0-9a-f]{64}$');
  END IF;
END
$col$;

COMMENT ON COLUMN public.delivery_pedidos.dispositivo_hash IS
  'Impressão do aparelho que fez o pedido: sha256 de "<dispositivo>:<estabelecimento>" em hexadecimal (delivery_dispositivo_hash). Só serve neste estabelecimento. NULL quando a vitrine não mandou aparelho.';
COMMENT ON COLUMN public.delivery_pedidos.entrega_km IS
  'Distância em linha reta, em km, da origem do estabelecimento até a coordenada que o cliente declarou. NULL sem coordenada ou sem origem configurada, e na retirada.';

-- Pedido sem aparelho conta num balde comum por origem (freio da seção 5).
ALTER TABLE public.delivery_origens
  ADD COLUMN IF NOT EXISTS sem_aparelho boolean NOT NULL DEFAULT false;

-- ── 2. Funções pequenas ────────────────────────────────────────────

-- A impressão do aparelho por estabelecimento. O id do aparelho é um uuid
-- aleatório (122 bits), então a impressão não volta ao id; e a de uma loja
-- não serve para calcular a de outra sem o id.
CREATE OR REPLACE FUNCTION public.delivery_dispositivo_hash(p_dispositivo uuid, p_tenant uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_dispositivo IS NULL OR p_tenant IS NULL THEN NULL
    ELSE encode(sha256(convert_to(p_dispositivo::text || ':' || p_tenant::text, 'UTF8')), 'hex')
  END;
$$;

COMMENT ON FUNCTION public.delivery_dispositivo_hash(uuid, uuid) IS
  'Impressão do aparelho da vitrine por estabelecimento: sha256 de "<dispositivo>:<estabelecimento>" em hexadecimal.';

REVOKE ALL ON FUNCTION public.delivery_dispositivo_hash(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- O id de uma opção escrito de um jeito só: uuid em minúsculas, 'cat:' com
-- o número sem zeros à esquerda. NULL para o que não é id de opção. SET
-- search_path impede que o planejador embuta a função e converta antes do
-- CASE (mesmo cuidado de delivery_qtd_do_payload).
CREATE OR REPLACE FUNCTION public.delivery_opcao_canonica(p_id text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      THEN lower(p_id)
    WHEN p_id ~ '^cat:[0-9]{1,18}$'
      THEN 'cat:' || (substring(p_id from 5)::bigint)::text
    ELSE NULL
  END;
$$;

COMMENT ON FUNCTION public.delivery_opcao_canonica(text) IS
  'Id de opção da vitrine na forma única (uuid minúsculo ou cat:<número sem zeros>); NULL quando não é id de opção.';

REVOKE ALL ON FUNCTION public.delivery_opcao_canonica(text) FROM PUBLIC, anon, authenticated;

-- A forma da lista de escolhas de um item. Ausente ou null é a lista vazia.
-- Fora isso: uma lista, e cada entrada é texto com id de opção, ou objeto só
-- com "id" (texto com id de opção) e "qtd" opcional (número ou texto de
-- número). Nada mais: chave extra, número solto, null, lista dentro de
-- lista, texto qualquer.
CREATE OR REPLACE FUNCTION public.delivery_complementos_forma_ok(p_lista jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_lista IS NULL OR jsonb_typeof(p_lista) = 'null' THEN true
    WHEN jsonb_typeof(p_lista) <> 'array' THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_lista) e
      WHERE NOT CASE jsonb_typeof(e)
        WHEN 'string' THEN public.delivery_opcao_canonica(e #>> '{}') IS NOT NULL
        WHEN 'object' THEN
              jsonb_typeof(e -> 'id') = 'string'
          AND public.delivery_opcao_canonica(e ->> 'id') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(e) k WHERE k NOT IN ('id', 'qtd'))
          AND public.delivery_qtd_do_payload(e -> 'qtd') IS NOT NULL
        ELSE false
      END
    )
  END;
$$;

COMMENT ON FUNCTION public.delivery_complementos_forma_ok(jsonb) IS
  'A lista de escolhas de um item do delivery tem a forma aceita: lista de ids de opção ou de objetos só com id e qtd.';

REVOKE ALL ON FUNCTION public.delivery_complementos_forma_ok(jsonb) FROM PUBLIC, anon, authenticated;

-- ── 3. O aparelho só como impressão ────────────────────────────────
-- Qualquer id cru que chegue à coluna antiga (uma versão anterior de
-- criar_pedido_delivery reaplicada, o servidor, um script) vira impressão
-- antes de gravar. O nome começa por "aparelho" para o gatilho rodar antes
-- do freio (delivery_pedidos_rate_limit), que conta pela impressão: os
-- gatilhos BEFORE do mesmo evento rodam em ordem alfabética.
CREATE OR REPLACE FUNCTION public.delivery_pedido_aparelho_em_hash()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.dispositivo_id IS NOT NULL THEN
    NEW.dispositivo_hash := public.delivery_dispositivo_hash(NEW.dispositivo_id, NEW.tenant_id);
    NEW.dispositivo_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_pedido_aparelho_em_hash() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS delivery_pedidos_aparelho_em_hash ON public.delivery_pedidos;
CREATE TRIGGER delivery_pedidos_aparelho_em_hash
  BEFORE INSERT OR UPDATE OF dispositivo_id ON public.delivery_pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.delivery_pedido_aparelho_em_hash();

-- As linhas que já existiam: a impressão no lugar do id cru.
UPDATE public.delivery_pedidos
   SET dispositivo_hash = public.delivery_dispositivo_hash(dispositivo_id, tenant_id),
       dispositivo_id   = NULL
 WHERE dispositivo_id IS NOT NULL;

DO $cru$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_pedidos_dispositivo_id_vazio'
      AND conrelid = 'public.delivery_pedidos'::regclass
  ) THEN
    ALTER TABLE public.delivery_pedidos
      ADD CONSTRAINT delivery_pedidos_dispositivo_id_vazio
      CHECK (dispositivo_id IS NULL);
  END IF;
END
$cru$;

COMMENT ON COLUMN public.delivery_pedidos.dispositivo_id IS
  'Sem uso desde 20270207 e sempre NULL (trava delivery_pedidos_dispositivo_id_vazio): o aparelho fica só como impressão em dispositivo_hash.';

CREATE INDEX IF NOT EXISTS delivery_pedidos_dispositivo_hash_idx
  ON public.delivery_pedidos (tenant_id, dispositivo_hash, created_at DESC)
  WHERE dispositivo_hash IS NOT NULL;

-- ── 4. Tetos de texto e forma das escolhas ─────────────────────────
-- Vem de 20260905 (a única definição). Entra a cidade, com o teto do bairro.
CREATE OR REPLACE FUNCTION public.delivery_pedido_limites()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Limites com folga sobre o maxLength da vitrine: quem usa a tela
  -- nunca esbarra nisso. A mensagem existe para quem chama a API direto.
  IF char_length(COALESCE(NEW.cliente_nome, '')) > 120 THEN
    RAISE EXCEPTION 'O nome está muito longo. Use até 120 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(COALESCE(NEW.cliente_telefone, '')) > 30 THEN
    RAISE EXCEPTION 'O telefone está muito longo. Use até 30 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(COALESCE(NEW.cep, '')) > 20 THEN
    RAISE EXCEPTION 'O CEP está muito longo. Use até 20 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(COALESCE(NEW.bairro, '')) > 120 THEN
    RAISE EXCEPTION 'O bairro está muito longo. Use até 120 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(COALESCE(NEW.cidade, '')) > 120 THEN
    RAISE EXCEPTION 'A cidade está muito longa. Use até 120 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(COALESCE(NEW.endereco, '')) > 300 THEN
    RAISE EXCEPTION 'O endereço está muito longo. Use até 300 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(COALESCE(NEW.complemento_endereco, '')) > 200 THEN
    RAISE EXCEPTION 'O complemento está muito longo. Use até 200 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_pedido_limites() FROM PUBLIC, anon, authenticated;

-- Vem de 20260905 (a única definição). Entra a forma das escolhas e o teto
-- de 100 entradas, para valer em qualquer caminho de INSERT.
CREATE OR REPLACE FUNCTION public.delivery_item_limites()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF char_length(COALESCE(NEW.nome, '')) > 200 THEN
    RAISE EXCEPTION 'O nome do item está muito longo. Use até 200 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- A observação vai inteira para a impressora térmica e para o cartão da
  -- Cozinha.
  IF char_length(COALESCE(NEW.obs, '')) > 400 THEN
    RAISE EXCEPTION 'A observação está muito longa. Use até 400 caracteres.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF COALESCE(NEW.qtd, 1) > 500 THEN
    RAISE EXCEPTION 'Quantidade acima do permitido por item (máximo 500).'
      USING ERRCODE = 'check_violation';
  END IF;

  -- As escolhas: só a forma que a vitrine manda e o servidor grava, e no
  -- máximo 100. Sem isto, texto ou objeto de megabytes entrava cru.
  IF NOT public.delivery_complementos_forma_ok(NEW.complementos)
     OR (jsonb_typeof(NEW.complementos) = 'array' AND jsonb_array_length(NEW.complementos) > 100) THEN
    RAISE EXCEPTION 'As escolhas do item vieram num formato que não dá para gravar. Revise o item na sacola.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_item_limites() FROM PUBLIC, anon, authenticated;

-- ── 5. Origem da requisição e freios ───────────────────────────────
-- Vem de 20270127 (a única definição). Mudanças: cada cabeçalho só vale se
-- for endereço válido; lixo num deles cai para o próximo, em vez de devolver
-- NULL e desligar o freio. A porta que um proxy acrescente ("1.2.3.4:5678",
-- "[2001:db8::1]:443") é tirada antes de ler o endereço, para o cliente de
-- verdade não cair no balde de origem inválida. A ordem e o que depende do
-- proxy estão no cabeçalho desta migration.
CREATE OR REPLACE FUNCTION public.delivery_origem_da_requisicao()
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_cab   json;
  v_bruto text;
  v_ip    inet;
BEGIN
  BEGIN
    v_cab := nullif(current_setting('request.headers', true), '')::json;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
  IF v_cab IS NULL OR json_typeof(v_cab) <> 'object' THEN
    RETURN NULL;
  END IF;

  FOREACH v_bruto IN ARRAY ARRAY[
    v_cab ->> 'cf-connecting-ip',
    split_part(coalesce(v_cab ->> 'x-forwarded-for', ''), ',', 1),
    v_cab ->> 'x-real-ip'
  ]
  LOOP
    v_bruto := nullif(btrim(coalesce(v_bruto, '')), '');
    CONTINUE WHEN v_bruto IS NULL;
    IF v_bruto ~ '^\[[0-9A-Fa-f:.]+\](:[0-9]{1,5})?$' THEN
      v_bruto := substring(v_bruto from '^\[([0-9A-Fa-f:.]+)\]');
    ELSIF v_bruto ~ '^[0-9]{1,3}(\.[0-9]{1,3}){3}:[0-9]{1,5}$' THEN
      v_bruto := split_part(v_bruto, ':', 1);
    END IF;
    BEGIN
      v_ip := v_bruto::inet;
    EXCEPTION WHEN OTHERS THEN
      v_ip := NULL;
    END;
    IF v_ip IS NOT NULL THEN
      RETURN host(v_ip);
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_origem_da_requisicao() FROM PUBLIC, anon, authenticated, service_role;

-- A chave de origem que os freios contam:
--   IPv4 (e IPv4 mapeado em IPv6)  → o endereço;
--   IPv6                           → o bloco /64, a menor fatia que o
--                                    provedor entrega a um cliente (o de
--                                    casa costuma entregar um /56, com 256
--                                    blocos /64; ver FICA PARA O DONO);
--   cabeçalho de origem presente,
--   nenhum endereço válido         → 'invalida', um balde comum da loja;
--   nenhum cabeçalho de origem     → NULL, o freio de origem não age.
CREATE OR REPLACE FUNCTION public.delivery_origem_do_freio()
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_host text := public.delivery_origem_da_requisicao();
  v_ip   inet;
  v_cab  json;
BEGIN
  IF v_host IS NOT NULL THEN
    v_ip := v_host::inet;
    IF family(v_ip) = 6 AND NOT (v_ip <<= '::ffff:0:0/96'::inet) THEN
      RETURN host(network(set_masklen(v_ip, 64))) || '/64';
    END IF;
    RETURN v_host;
  END IF;

  BEGIN
    v_cab := nullif(current_setting('request.headers', true), '')::json;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
  IF v_cab IS NULL OR json_typeof(v_cab) <> 'object' THEN
    RETURN NULL;
  END IF;
  IF nullif(btrim(coalesce(v_cab ->> 'cf-connecting-ip', '')), '') IS NOT NULL
     OR nullif(btrim(coalesce(v_cab ->> 'x-forwarded-for', '')), '') IS NOT NULL
     OR nullif(btrim(coalesce(v_cab ->> 'x-real-ip', '')), '') IS NOT NULL THEN
    RETURN 'invalida';
  END IF;
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.delivery_origem_do_freio() IS
  'Chave de origem dos freios da vitrine: IPv4 pelo endereço, IPv6 pelo /64, ''invalida'' quando há cabeçalho de origem sem endereço válido, NULL sem cabeçalho.';

REVOKE ALL ON FUNCTION public.delivery_origem_do_freio() FROM PUBLIC, anon, authenticated, service_role;

-- O freio da vitrine. Vem de 20270127 (a última definição). Mudanças:
--   • um pedido de cada vez por estabelecimento (fila abaixo);
--   • o aparelho conta pela impressão (dispositivo_hash);
--   • a origem é a chave de delivery_origem_do_freio (IPv6 pelo /64, lixo
--     no cabeçalho não desliga o freio);
--   • pedido sem aparelho conta num balde comum por origem: 10 por hora.
-- O resto é o mesmo texto: teto de 20 por minuto da loja, 5 em 10 minutos
-- por aparelho, 10 em 10 minutos por origem, balde sem telefone e 3 do mesmo
-- telefone em 2 minutos.
CREATE OR REPLACE FUNCTION public.delivery_rate_limit_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_tel    text := NULLIF(regexp_replace(COALESCE(NEW.cliente_telefone, ''), '\D', '', 'g'), '');
  v_count  integer;
  v_origem text;
BEGIN
  -- ── Um pedido de cada vez por estabelecimento ─────────────────────
  -- Sem a fila, pedidos simultâneos contavam todos antes de qualquer um
  -- gravar, e os tetos abaixo só valiam para quem chegava em sequência (25
  -- aceitos numa rajada de 60, no teste de intrusão). A fila dura até o fim
  -- da transação do pedido; quem estava esperando conta já com o pedido
  -- anterior gravado, porque cada consulta daqui para baixo lê o que já foi
  -- confirmado. A criar_pedido_delivery já pega esta mesma trava antes de
  -- calcular o número do pedido (nenhuma escrita acontece antes disso, então
  -- a fila não cruza com outra trava); aqui ela é reentrante para aquele
  -- caminho e vale sozinha para os outros caminhos de INSERT.
  PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || NEW.tenant_id::text, 0));

  -- ── Teto geral do estabelecimento, 20 pedidos por minuto ──────────
  SELECT count(*) INTO v_count
  FROM public.delivery_pedidos
  WHERE tenant_id = NEW.tenant_id
    AND created_at > now() - interval '1 minute';

  IF v_count >= 20 THEN
    RAISE EXCEPTION 'Muitos pedidos ao mesmo tempo neste estabelecimento. Aguarde um minuto e tente de novo.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── O mesmo aparelho, 5 pedidos em 10 minutos ─────────────────────
  -- Pela impressão: o gatilho delivery_pedidos_aparelho_em_hash, que roda
  -- antes deste, já trocou qualquer id cru por ela.
  IF NEW.dispositivo_hash IS NOT NULL THEN
    SELECT count(*) INTO v_count
    FROM public.delivery_pedidos
    WHERE tenant_id = NEW.tenant_id
      AND dispositivo_hash = NEW.dispositivo_hash
      AND created_at > now() - interval '10 minutes';

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- ── A mesma origem de rede, 10 pedidos em 10 minutos ──────────────
  -- Guarda só a impressão (origem + estabelecimento) por uma hora, nunca o
  -- endereço. Sem cabeçalho de origem, não limita.
  v_origem := public.delivery_origem_do_freio();
  IF v_origem IS NOT NULL THEN
    v_origem := md5(NEW.tenant_id::text || '|' || v_origem);
    DELETE FROM public.delivery_origens WHERE criado_em < now() - interval '1 hour';

    SELECT count(*) INTO v_count
    FROM public.delivery_origens
    WHERE tenant_id = NEW.tenant_id
      AND origem_hash = v_origem
      AND criado_em > now() - interval '10 minutes';

    IF v_count >= 10 THEN
      RAISE EXCEPTION 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.'
        USING ERRCODE = 'check_violation';
    END IF;

    -- Sem aparelho: o freio de aparelho não tem o que contar, então a
    -- origem inteira vira um aparelho só para esses pedidos, com janela de
    -- uma hora. A vitrine manda o aparelho sempre que o navegador guarda.
    IF NEW.dispositivo_hash IS NULL THEN
      SELECT count(*) INTO v_count
      FROM public.delivery_origens
      WHERE tenant_id = NEW.tenant_id
        AND origem_hash = v_origem
        AND sem_aparelho
        AND criado_em > now() - interval '1 hour';

      IF v_count >= 10 THEN
        RAISE EXCEPTION 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    INSERT INTO public.delivery_origens (tenant_id, origem_hash, sem_aparelho)
    VALUES (NEW.tenant_id, v_origem, NEW.dispositivo_hash IS NULL);
  END IF;

  -- ── Sem telefone: teto do balde anônimo do estabelecimento ────────
  IF v_tel IS NULL THEN
    SELECT count(*) INTO v_count
    FROM public.delivery_pedidos
    WHERE tenant_id = NEW.tenant_id
      AND created_at > now() - interval '2 minutes'
      AND NULLIF(regexp_replace(COALESCE(cliente_telefone, ''), '\D', '', 'g'), '') IS NULL;

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Muitos pedidos sem telefone neste momento. Informe seu telefone para concluir o pedido agora.'
        USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END IF;

  -- ── Com telefone: 3 do mesmo número em 2 minutos ──────────────────
  SELECT count(*) INTO v_count
  FROM public.delivery_pedidos
  WHERE tenant_id = NEW.tenant_id
    AND created_at > now() - interval '2 minutes'
    AND regexp_replace(COALESCE(cliente_telefone, ''), '\D', '', 'g') = v_tel;

  IF v_count >= 3 THEN
    RAISE EXCEPTION 'Muitos pedidos em sequência. Aguarde um instante e tente de novo.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_rate_limit_check() FROM PUBLIC, anon, authenticated;

-- ── 6. O painel: o que o funcionário muda no pedido ────────────────
-- O pedido nasce só pela criar_pedido_delivery (SECURITY DEFINER, passa por
-- cima da RLS). O funcionário lê (delivery_*_select_caixa_up, de 20260814) e,
-- no pedido, só atualiza. A RESTRICTIVE de estabelecimento e a sem_delete
-- continuam. A RLS já estava ligada (20260804, por format); fica escrita
-- aqui para quem lê a policy saber que ela vale.
ALTER TABLE public.delivery_pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_pedido_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "delivery_pedidos_write_caixa_up" ON public.delivery_pedidos;
DROP POLICY IF EXISTS "delivery_pedidos_update_caixa_up" ON public.delivery_pedidos;
CREATE POLICY "delivery_pedidos_update_caixa_up" ON public.delivery_pedidos
  FOR UPDATE
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'))
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'));

DROP POLICY IF EXISTS "delivery_pedido_itens_write_caixa_up" ON public.delivery_pedido_itens;

-- As colunas que o painel muda. "Usuário do app" é decidido por
-- current_user ('authenticated' ou 'anon'), como em venda_so_cancelamento
-- (20270203): dentro de uma função SECURITY DEFINER, current_user é o dono,
-- e o servidor roda como service_role. Por isso esta função NÃO é SECURITY
-- DEFINER.
CREATE OR REPLACE FUNCTION public.delivery_pedido_so_operacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at']) THEN
    RAISE EXCEPTION 'No pedido do delivery, o painel só muda a etapa e o entregador. Valores, pagamento e dados do cliente ficam como o cliente pediu.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_pedido_so_operacao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS delivery_pedidos_so_operacao ON public.delivery_pedidos;
CREATE TRIGGER delivery_pedidos_so_operacao
  BEFORE UPDATE ON public.delivery_pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.delivery_pedido_so_operacao();

-- O gatilho de status. Vem de 20260815 (a única definição): as transições
-- são as mesmas. Entram duas regras sobre a venda, que valem para qualquer
-- caminho:
--   • 'entregue' só com a venda registrada. O painel chama
--     registrar_venda_delivery antes de mudar o status; sem ela, o pedido
--     some do painel sem virar venda;
--   • pedido com venda valendo não é cancelado. Para desfazer, a venda é
--     cancelada no caixa (com a senha de gerente, 20270203), e então o
--     pedido.
-- SECURITY DEFINER para ler vendas por cima da RLS (a regra é do dado, não
-- de quem olha).
CREATE OR REPLACE FUNCTION public.delivery_status_transicao_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- UPDATE que não altera o status: nada a validar.
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Estado terminal não avança nem volta.
  IF OLD.status IN ('entregue', 'cancelado') THEN
    RAISE EXCEPTION 'Pedido % não pode mudar de status (já está %).', NEW.id, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT ((OLD.status = 'recebido'     AND NEW.status IN ('em_preparo', 'cancelado'))
       OR (OLD.status = 'em_preparo'   AND NEW.status IN ('saiu_entrega', 'cancelado'))
       OR (OLD.status = 'saiu_entrega' AND NEW.status IN ('entregue', 'cancelado'))) THEN
    RAISE EXCEPTION 'Transição de status inválida: % → %.', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'entregue' AND NOT EXISTS (
    SELECT 1 FROM public.vendas v
     WHERE v.delivery_pedido_id = NEW.id AND v.tenant_id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'O pedido só fica entregue depois que a venda dele é registrada. Confirme a entrega pelo painel do delivery.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'cancelado' AND EXISTS (
    SELECT 1 FROM public.vendas v
     WHERE v.delivery_pedido_id = NEW.id AND v.tenant_id = NEW.tenant_id
       AND v.cancelada IS NOT TRUE
  ) THEN
    RAISE EXCEPTION 'Este pedido já virou venda e não pode ser cancelado aqui. Para desfazer, cancele a venda no caixa.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_status_transicao_check() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS delivery_pedidos_status_guard ON public.delivery_pedidos;
CREATE TRIGGER delivery_pedidos_status_guard
  BEFORE UPDATE ON public.delivery_pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.delivery_status_transicao_check();

-- A venda do pedido nasce só pela registrar_venda_delivery, que calcula o
-- valor no servidor. A regra de 'entregue' acima confia na linha de vendas
-- com delivery_pedido_id, e a policy vendas_all_caixa_up (FOR ALL) deixava o
-- caixa inserir essa linha direto, com o total que quisesse. Mudar a venda
-- depois de gravada já é recusado (venda_so_cancelamento, 20270203), então
-- basta o INSERT. Nada no app, no bot ou nas funções de borda grava
-- delivery_pedido_id nem origem 'delivery'; a venda do balcão
-- (registrar_venda_completa) não grava nenhuma das duas. Mesmo molde de
-- venda_nasce_sem_cancelamento (20270203): decide por current_user, por
-- isso NÃO é SECURITY DEFINER. Dentro da registrar_venda_delivery (SECURITY
-- DEFINER) current_user é o dono, e o servidor roda como service_role. Os
-- gatilhos BEFORE INSERT rodam antes da conferência do ON CONFLICT, então o
-- upsert também é pego.
CREATE OR REPLACE FUNCTION public.venda_delivery_so_pelo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND (NEW.delivery_pedido_id IS NOT NULL OR NEW.origem = 'delivery') THEN
    RAISE EXCEPTION 'A venda do delivery nasce só pelo painel do delivery, quando a entrega é confirmada.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.venda_delivery_so_pelo_servidor() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS venda_delivery_so_pelo_servidor ON public.vendas;
CREATE TRIGGER venda_delivery_so_pelo_servidor BEFORE INSERT ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_delivery_so_pelo_servidor();

-- ── 7. Acompanhar o pedido pela impressão ──────────────────────────
-- Vem de 20261207 (a única definição). Só a comparação muda: a impressão do
-- id recebido, calculada com o estabelecimento do slug. O mesmo id cru em
-- outra loja dá outra impressão.
CREATE OR REPLACE FUNCTION public.meus_pedidos_delivery(
  p_slug        text,
  p_dispositivo uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_result jsonb;
BEGIN
  -- Sem tenant ou sem identidade: lista vazia, não erro.
  IF v_tenant IS NULL OR p_dispositivo IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(p ORDER BY p->>'created_at' DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'numero',       d.numero,
      'status',       d.status,
      'total',        d.total,
      'taxa_entrega', d.taxa_entrega,
      'tipo_entrega', d.tipo_entrega,
      -- Telefone e complemento ficam de fora de propósito.
      'endereco',     d.endereco,
      'created_at',   d.created_at,
      'itens', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('nome', i.nome, 'qtd', i.qtd) ORDER BY i.nome)
        FROM public.delivery_pedido_itens i
        WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant
      ), '[]'::jsonb)
    ) AS p
    FROM public.delivery_pedidos d
    WHERE d.tenant_id = v_tenant
      AND d.dispositivo_hash = public.delivery_dispositivo_hash(p_dispositivo, v_tenant)
    ORDER BY d.created_at DESC
    LIMIT 20
  ) sub;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.meus_pedidos_delivery(text, uuid) IS
  'Pedidos de UM aparelho na vitrine pública (acompanhamento sem conta), comparados pela impressão do aparelho neste estabelecimento. Devolve no máximo 20, sem telefone e sem complemento do endereço.';

REVOKE ALL ON FUNCTION public.meus_pedidos_delivery(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meus_pedidos_delivery(text, uuid) TO anon, authenticated;

-- ── 8. Avaliação pública ───────────────────────────────────────────
-- Vem de 20270109 (a última definição). Mudanças: a loja é achada por
-- delivery_tenant_por_slug (o formulário mora na vitrine do delivery), e uma
-- mesma origem avalia no máximo 5 vezes por hora, ANTES da cota de 30 por
-- hora da loja, para um anônimo sozinho não esgotar a cota. O resto é o
-- mesmo texto.
CREATE OR REPLACE FUNCTION public.registrar_feedback_cliente(
  p_slug text, p_nota integer, p_texto text, p_pedido_id uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_texto  text;
  v_pedido uuid;
  v_origem text;
  v_id     uuid;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  IF p_nota IS NULL OR p_nota < 1 OR p_nota > 5 THEN
    RAISE EXCEPTION 'A nota precisa ser de 1 a 5.';
  END IF;

  v_texto := btrim(coalesce(p_texto, ''));
  IF v_texto = '' THEN
    v_texto := p_nota || ' de 5';
  END IF;
  v_texto := left(v_texto, 2000);

  -- Pedido de OUTRO estabelecimento não se cola aqui.
  SELECT id INTO v_pedido FROM public.delivery_pedidos
   WHERE id = p_pedido_id AND tenant_id = v_tenant;

  -- Um pedido, uma avaliação.
  IF v_pedido IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.feedbacks WHERE tenant_id = v_tenant AND pedido_id = v_pedido
  ) THEN
    RAISE EXCEPTION 'Este pedido já foi avaliado. Obrigado!';
  END IF;

  -- A mesma origem, 5 avaliações por hora, antes da cota da loja. Guarda só
  -- a impressão, como o freio do pedido, num espaço de nomes próprio. Uma
  -- avaliação de cada vez por estabelecimento, como o freio do pedido: sem a
  -- fila, numa rajada simultânea todas contavam antes de qualquer uma gravar
  -- (revisão de segurança: 21 de 40 passaram contra o limite de 5).
  PERFORM pg_advisory_xact_lock(hashtextextended('delivery_avaliacao:' || v_tenant::text, 0));
  v_origem := public.delivery_origem_do_freio();
  IF v_origem IS NOT NULL THEN
    v_origem := md5(v_tenant::text || '|avaliacao|' || v_origem);
    DELETE FROM public.delivery_origens WHERE criado_em < now() - interval '1 hour';
    IF (SELECT count(*) FROM public.delivery_origens
         WHERE tenant_id = v_tenant AND origem_hash = v_origem
           AND criado_em > now() - interval '1 hour') >= 5 THEN
      RAISE EXCEPTION 'Recebemos várias avaliações daqui agora. Tente de novo mais tarde.';
    END IF;
  END IF;

  -- Até 30 avaliações públicas por hora em cada estabelecimento.
  IF (SELECT count(*) FROM public.feedbacks
       WHERE tenant_id = v_tenant AND origem = 'cliente'
         AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Recebemos muitas avaliações agora. Tente de novo mais tarde.';
  END IF;

  INSERT INTO public.feedbacks (tenant_id, origem, nota, texto, pedido_id)
       VALUES (v_tenant, 'cliente', p_nota, v_texto, v_pedido)
    RETURNING id INTO v_id;

  IF v_origem IS NOT NULL THEN
    INSERT INTO public.delivery_origens (tenant_id, origem_hash) VALUES (v_tenant, v_origem);
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) TO anon, authenticated;

-- ── 9. O cardápio: o objeto de cada produto montado uma vez ────────
-- Vem de 20270204 (a última definição). A única mudança é o OFFSET 0 no fim
-- do subselect sub: ele impede o planejador de achatar o subselect, e o
-- ORDER BY do jsonb_agg passa a ler o objeto pronto em vez de montá-lo de
-- novo em cada referência. Resultado idêntico (o cenário 98 compara).
CREATE OR REPLACE FUNCTION public.cardapio_publico(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg    public.config_delivery;
  v_recebe boolean;
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_recebe := public.assinatura_ativa(v_tenant) IS TRUE;

  SELECT jsonb_build_object(
    'aberto',            public.delivery_aberto_agora(
                           v_cfg.horario, v_cfg.aberto, v_cfg.fuso),
    'recebe_pedidos',    v_recebe,
    'pedido_minimo',     COALESCE(v_cfg.pedido_minimo, 0),
    'tempo_preparo_min', COALESCE(v_cfg.tempo_preparo_min, 30),
    'permite_retirada',  COALESCE(v_cfg.permite_retirada, false)
                           AND NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), '') IS NOT NULL,
    'endereco_retirada', NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
    'produtos', COALESCE((
      SELECT jsonb_agg(prod ORDER BY prod->>'categoria', (prod->>'ordem')::int, prod->>'nome')
      FROM (
        SELECT jsonb_build_object(
          'produto_id', p.id,
          'nome',       p.name,
          'preco',      p.price,
          'categoria',  p.category,
          'emoji',      p.emoji,
          'foto_url',   pd.foto_url,
          'descricao',  pd.descricao,
          'ordem',      pd.ordem,
          'grupos', COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_delivery(pg.grupo_id, v_tenant, 0) AS g_json,
                     pg.ordem AS g_ordem
              FROM public.produto_grupos pg
              WHERE pg.produto_id = p.id AND pg.tenant_id = v_tenant
            ) gg
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
          || COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_escolha_delivery(ge.id, v_tenant) AS g_json,
                     ge.ordem AS g_ordem
              FROM public.grupos_escolha ge
              WHERE ge.produto_id = p.id AND ge.tenant_id = v_tenant
            ) ge2
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
        ) AS prod
        FROM public.products p
        JOIN public.produto_delivery pd
          ON pd.produto_id = p.id AND pd.tenant_id = v_tenant
        WHERE p.tenant_id = v_tenant
          AND p.active
          AND pd.disponivel
          AND NOT public.categoria_interna(p.category)
          AND COALESCE(p.price, 0) > 0
        OFFSET 0
      ) sub
    ), '[]'::jsonb),
    'combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'combo_id', cb.id,
        'nome',     cb.nome,
        'preco',    cb.preco_total,
        'inclui',   COALESCE((
          SELECT jsonb_agg(jsonb_build_object('nome', x.nome, 'qtd', x.qtd)
                           ORDER BY x.ordem, x.nome)
          FROM (
            SELECT 0 AS ordem, pp.name AS nome, 1 AS qtd
            FROM public.products pp
            WHERE pp.id = cb.item_principal_id AND pp.tenant_id = v_tenant
            UNION ALL
            SELECT 1, pp.name, cp.quantidade
            FROM public.combo_produtos cp
            JOIN public.products pp
              ON pp.id = cp.produto_id AND pp.tenant_id = v_tenant
            WHERE cp.combo_id = cb.id
            UNION ALL
            SELECT 2, s.nome, cs.quantidade
            FROM public.combo_subprodutos cs
            JOIN public.subprodutos s
              ON s.id = cs.subproduto_id AND s.tenant_id = v_tenant
            WHERE cs.combo_id = cb.id
          ) x
        ), '[]'::jsonb),
        'grupos',   COALESCE((
          SELECT jsonb_agg(g_json ORDER BY g_ordem, g_nome)
          FROM (
            SELECT public.montar_grupo_escolha_delivery(ge.id, v_tenant) AS g_json,
                   ge.ordem AS g_ordem, ge.nome AS g_nome
            FROM public.grupos_escolha ge
            WHERE ge.combo_id = cb.id AND ge.tenant_id = v_tenant
          ) gc
          WHERE g_json IS NOT NULL
        ), '[]'::jsonb)
      ) ORDER BY cb.nome)
      FROM public.combos cb
      WHERE cb.tenant_id = v_tenant AND cb.ativo
        AND NOT public.combo_indisponivel(cb.id, v_tenant)
        AND COALESCE(cb.preco_total, 0) > 0
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cardapio_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cardapio_publico(text) TO anon, authenticated;

-- ── 10. O pedido ───────────────────────────────────────────────────
-- Vem de 20270204 (a última definição). Mudanças, na ordem em que aparecem:
--   • o aparelho vira impressão por estabelecimento (dispositivo_hash), e o
--     id cru não é gravado;
--   • as escolhas de cada item: a forma é conferida antes de tudo (lista de
--     ids ou de objetos só com id e qtd), e o id é canonizado ANTES de
--     agrupar, de forma que as variantes do mesmo id se somam antes do teto
--     de porções, do máximo do grupo e do preço;
--   • o item grava em complementos a lista que o servidor cobrou,
--     normalizada como [{"id": ..., "qtd": n}], e nunca o que o cliente
--     mandou;
--   • a coordenada declarada só vale dentro do globo, e o pedido grava
--     entrega_lat, entrega_lng e entrega_km;
--   • o número do pedido é calculado já dentro da fila do freio da loja
--     (a mesma trava de delivery_rate_limit_check, que é reentrante).
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  -- Tetos. Linhas e unidades são os mesmos dos gatilhos de 20260905, que
  -- só agem no INSERT, depois dos laços; aqui eles chegam antes.
  c_teto_linhas  CONSTANT integer := 100;
  c_teto_item    CONSTANT integer := 500;
  c_teto_opcoes  CONSTANT integer := 100;
  -- Porções de UMA opção. Não é regra de cardápio (essa é o máximo do
  -- grupo, conferido adiante): é só a trava contra número absurdo, o mesmo
  -- teto do item, e a vitrine para o "+" da opção nele.
  c_teto_porcoes CONSTANT integer := 500;
  c_uuid       CONSTANT text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  -- Dono das escolhas do item: o produto OU o combo (o outro fica NULL).
  v_dono_prod  bigint;
  v_dono_combo uuid;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  -- As opções escolhidas DESTE item, já normalizadas: id (texto) → quantas.
  -- A lista crua aceita as duas formas, o id solto de sempre e
  -- { "id": ..., "qtd": n }, porque o navegador guarda o app em cache.
  v_opcoes     jsonb;
  -- A lista de escolhas como veio (já conferida na forma) e a lista que o
  -- servidor cobrou, normalizada, que é o que fica gravado no item.
  v_compl      jsonb;
  v_lista      jsonb;
  v_opcao_ruim boolean;
  v_maior_qtd  integer;
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_esc_ids    uuid[];
  v_cat_ids    bigint[];
  v_esc_soma   numeric;
  v_esc_nomes  text;
  v_esc_validos integer;
  v_ge         record;
  v_ge_preco   numeric;
  v_ge_qtd     integer;
  v_escolhas   text;
  v_linhas     jsonb := '[]'::jsonb;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_km         numeric;
  v_motivo     text;
  v_forma      text;
  v_cartao_tipo text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_dispositivo_hash text;
  v_telefone   text;
  v_nascimento date;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  -- Antes de tudo, e antes da recusa do horário (20270201).
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'Este estabelecimento não está recebendo pedidos pelo cardápio online agora.'
      USING ERRCODE = 'GMV01';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Crédito ou débito (C1). Só vale para cartão; nas outras formas é
  -- ignorado. Sem o campo (vitrine antiga em cache) grava NULL: o painel
  -- lida com o pedido sem o tipo, e recusar derrubaria o pedido de quem só
  -- está com a tela velha aberta.
  IF v_forma = 'cartao' THEN
    v_cartao_tipo := NULLIF(lower(btrim(COALESCE(p_payload -> 'pagamento' ->> 'cartao_tipo', ''))), '');
    IF v_cartao_tipo IS NOT NULL AND v_cartao_tipo NOT IN ('credito', 'debito') THEN
      RAISE EXCEPTION 'Escolha se o cartão é de crédito ou de débito.';
    END IF;
  END IF;

  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;
  -- Só a impressão por estabelecimento vai para o pedido (20270207): o id
  -- cru não é gravado, e a impressão desta loja não serve em outra.
  v_dispositivo_hash := public.delivery_dispositivo_hash(v_dispositivo, v_tenant);

  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  BEGIN
    v_nascimento := NULLIF(btrim(COALESCE(p_payload -> 'cliente' ->> 'data_nascimento', '')), '')::date;
  EXCEPTION WHEN others THEN
    v_nascimento := NULL;
  END;
  IF v_nascimento IS NOT NULL
     AND (v_nascimento > CURRENT_DATE OR v_nascimento < CURRENT_DATE - INTERVAL '120 years') THEN
    v_nascimento := NULL;
  END IF;

  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  -- IS DISTINCT FROM: sem a lista, `<> 'array'` dava NULL e o pedido
  -- seguia vazio.
  IF jsonb_typeof(p_payload -> 'itens') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;
  IF jsonb_array_length(p_payload -> 'itens') > c_teto_linhas THEN
    RAISE EXCEPTION 'Pedido com itens demais (máximo % linhas).', c_teto_linhas;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;
    v_opcoes := '{}'::jsonb;
    v_lista := '[]'::jsonb;
    v_esc_ids := NULL;
    v_cat_ids := NULL;
    v_esc_soma := 0;
    v_esc_nomes := NULL;
    v_escolhas := NULL;
    v_grupo_ids := NULL;
    v_dono_prod := NULL;
    v_dono_combo := NULL;

    -- ── O item: produto ou combo, sempre deste estabelecimento ─────
    -- O id só é convertido quando tem a forma certa: texto qualquer viraria
    -- erro de conversão, e o cliente leria o recado genérico.
    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = CASE WHEN btrim(v_item->>'combo_id') ~ c_uuid
                      THEN btrim(v_item->>'combo_id')::uuid END
        AND tenant_id = v_tenant;
      -- Combo desativado responde como o que não existe: o nome só sai na
      -- recusa de combo que está ativo (e que por isso esteve na vitrine).
      IF NOT FOUND OR NOT v_combo.ativo THEN
        RAISE EXCEPTION 'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant)
         OR COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_combo.nome;
      END IF;
      v_dono_combo := v_combo.id;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = CASE WHEN btrim(COALESCE(v_item->>'produto_id', '')) ~ '^[0-9]{1,18}$'
                      THEN btrim(v_item->>'produto_id')::bigint END
        AND tenant_id = v_tenant;
      -- O id do produto é sequencial. Dizer o nome de qualquer id deixaria
      -- um visitante listar pelo slug o cadastro inteiro da loja (insumo,
      -- produto que nunca foi ao delivery). O nome só sai na recusa do
      -- produto publicado no delivery (tem linha em produto_delivery) e que
      -- não é de categoria interna; o resto lê o recado genérico.
      IF NOT FOUND
         OR NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant
            )
         OR public.categoria_interna(v_prod.category) THEN
        RAISE EXCEPTION 'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.';
      END IF;
      IF NOT v_prod.active
         OR NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
            )
         OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_prod.name;
      END IF;
      v_dono_prod := v_prod.id;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );
    END IF;

    -- ── Quantidade do item, com teto antes de qualquer conta ───────
    v_qtd := public.delivery_qtd_do_payload(v_item -> 'qtd');
    IF v_qtd IS NULL THEN
      RAISE EXCEPTION 'A quantidade de % não é um número. Revise o item na sacola.', v_nome;
    END IF;
    IF v_qtd > c_teto_item THEN
      RAISE EXCEPTION 'Quantidade de % acima do permitido (máximo %).', v_nome, c_teto_item;
    END IF;

    -- ── As escolhas, conferidas, canonizadas e limitadas ───────────
    -- Ausente ou null é a lista vazia. Fora isso, a FORMA é conferida antes
    -- de tudo (20270207): uma lista, e cada entrada é o id solto (uma
    -- porção) ou { "id": ..., "qtd": n }, sem nenhuma outra chave. Texto,
    -- objeto ou chave extra eram gravados crus e engordavam o banco.
    v_compl := v_item -> 'complementos';
    IF v_compl IS NULL OR jsonb_typeof(v_compl) = 'null' THEN
      v_compl := '[]'::jsonb;
    END IF;
    IF jsonb_typeof(v_compl) <> 'array' THEN
      RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
    END IF;
    IF jsonb_array_length(v_compl) > c_teto_opcoes THEN
      RAISE EXCEPTION 'Escolhas demais em %. Revise o item na sacola.', v_nome;
    END IF;
    IF NOT public.delivery_complementos_forma_ok(v_compl) THEN
      RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
    END IF;

    IF jsonb_array_length(v_compl) > 0 THEN
      -- O id é canonizado ANTES de agrupar (uuid em minúsculas, cat: sem
      -- zeros à esquerda): "cat:09402" e "cat:9402" são a mesma opção e se
      -- somam aqui, antes do teto de porções, do máximo do grupo e do
      -- preço. Id repetido SOMA.
      WITH entradas AS (
        SELECT public.delivery_opcao_canonica(
                 CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                      ELSE e #>> '{}' END) AS id,
               CASE WHEN jsonb_typeof(e) = 'object'
                      THEN public.delivery_qtd_do_payload(e -> 'qtd')
                    ELSE 1 END AS q
        FROM jsonb_array_elements(v_compl) e
      ), por_id AS (
        SELECT id, sum(q)::int AS qtd, bool_or(q IS NULL OR id IS NULL) AS ruim
        FROM entradas
        GROUP BY id
      )
      SELECT COALESCE(jsonb_object_agg(id, qtd) FILTER (WHERE id IS NOT NULL), '{}'::jsonb),
             COALESCE(bool_or(ruim), false),
             COALESCE(max(qtd), 0)
      INTO v_opcoes, v_opcao_ruim, v_maior_qtd
      FROM por_id;

      IF v_opcao_ruim THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
      IF v_maior_qtd > c_teto_porcoes THEN
        RAISE EXCEPTION 'Em %, cada opção pode ir no máximo % vezes.', v_nome, c_teto_porcoes;
      END IF;

      SELECT array_agg(DISTINCT substring(k from 5)::bigint) INTO v_cat_ids
      FROM jsonb_object_keys(v_opcoes) k
      WHERE k LIKE 'cat:%';

      SELECT array_agg(DISTINCT k::uuid) INTO v_comp_ids
      FROM jsonb_object_keys(v_opcoes) k
      WHERE k NOT LIKE 'cat:%';

      -- O que fica gravado no item: a lista que o servidor cobra, uma
      -- entrada por opção, com a quantidade somada. Toda opção daqui passa
      -- pela validação abaixo, ou o pedido inteiro é recusado.
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k, 'qtd', v::int) ORDER BY k), '[]'::jsonb)
        INTO v_lista
      FROM jsonb_each_text(v_opcoes) AS o(k, v);
    END IF;

    -- Os uuids que são opção de grupo de escolha DESTE produto ou DESTE
    -- combo saem da lista de complementos: são outro modelo, com outra
    -- validação e outra conta.
    IF v_comp_ids IS NOT NULL THEN
      SELECT array_agg(DISTINCT gei.id) INTO v_esc_ids
      FROM public.grupo_escolha_itens gei
      JOIN public.grupos_escolha ge
        ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
      WHERE gei.id = ANY(v_comp_ids)
        AND gei.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo);

      IF v_esc_ids IS NOT NULL THEN
        SELECT array_agg(c) INTO v_comp_ids
        FROM unnest(v_comp_ids) c
        WHERE NOT (c = ANY(v_esc_ids));
      END IF;
    END IF;

    -- ── Complementos do delivery (só produto tem; no combo, v_grupo_ids
    -- é vazio e qualquer id que sobrou é recusado) ───────────────────
    IF v_comp_ids IS NOT NULL THEN
      SELECT count(DISTINCT c.id) INTO v_comp_validos
      FROM public.complementos c
      WHERE c.id = ANY(v_comp_ids)
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.grupo_id = ANY(v_grupo_ids);
      IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;

      SELECT COALESCE(sum(c.preco * public.qtd_da_opcao(v_opcoes, c.id::text)), 0),
             string_agg(
               CASE WHEN public.qtd_da_opcao(v_opcoes, c.id::text) > 1
                      THEN public.qtd_da_opcao(v_opcoes, c.id::text) || 'x ' || c.nome
                    ELSE c.nome END,
               ', ' ORDER BY c.nome)
      INTO v_comp_soma, v_comp_nomes
      FROM public.complementos c
      WHERE c.id = ANY(v_comp_ids)
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.grupo_id = ANY(v_grupo_ids);
    END IF;

    FOR v_grp IN
      SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
      FROM public.grupos_complemento g
      WHERE g.tenant_id = v_tenant
        AND g.id = ANY(v_grupo_ids)
    LOOP
      SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, c.id::text)), 0) INTO v_grp_qtd
      FROM public.complementos c
      WHERE c.grupo_id = v_grp.id
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

      IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
        RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
          v_grp.min_escolhas, v_grp.nome;
      END IF;
      -- max_escolhas = 0 é "sem limite".
      IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
         AND v_grp_qtd > v_grp.max_escolhas THEN
        RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
          v_grp.max_escolhas, v_grp.nome;
      END IF;
    END LOOP;

    -- ── Grupos de escolha (produto ou combo) ───────────────────────
    -- Toda opção tem de ser viva, de um grupo DESTE dono, e não pausada no
    -- delivery: o mesmo filtro de montar_grupo_escolha_delivery, que é o
    -- que a vitrine ofereceu.
    IF v_esc_ids IS NOT NULL THEN
      SELECT count(*) INTO v_esc_validos
      FROM public.grupo_escolha_itens gei
      JOIN public.grupos_escolha ge
        ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
      JOIN public.products pr
        ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
      WHERE gei.id = ANY(v_esc_ids)
        AND gei.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
        AND COALESCE(gei.ativo, true)
        AND pr.active
        AND NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = pr.id
                AND pd.tenant_id  = v_tenant
                AND NOT COALESCE(pd.disponivel, false)
            );
      IF v_esc_validos <> COALESCE(array_length(v_esc_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
    END IF;

    -- A opção de categoria também é conferida: produto ativo, da categoria
    -- de um grupo deste dono, que não é de sistema nem está pausado. Antes
    -- ela era só ignorada quando não casava, e a opção pausada sumia do
    -- pedido sem ninguém saber.
    IF v_cat_ids IS NOT NULL THEN
      SELECT count(DISTINCT pr.id) INTO v_esc_validos
      FROM public.products pr
      WHERE pr.tenant_id = v_tenant
        AND pr.id = ANY(v_cat_ids)
        AND pr.active
        AND NOT public.categoria_interna(pr.category)
        AND EXISTS (
              SELECT 1 FROM public.grupos_escolha ge
              WHERE ge.tenant_id = v_tenant
                AND ge.origem = 'categoria'
                AND ge.categoria = pr.category
                AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
            )
        AND NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = pr.id
                AND pd.tenant_id  = v_tenant
                AND NOT COALESCE(pd.disponivel, false)
            );
      IF v_esc_validos <> COALESCE(array_length(v_cat_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
    END IF;

    -- Cada grupo cobra pela SUA regra; grupos diferentes se somam. A regra
    -- desconhecida vira 'soma', como montar_grupo_escolha_delivery mostra.
    FOR v_ge IN
      SELECT ge.id, ge.nome, ge.minimo, ge.maximo, ge.origem, ge.categoria,
             CASE WHEN ge.regra_preco IN ('soma', 'maior', 'media')
                    THEN ge.regra_preco ELSE 'soma' END AS regra
      FROM public.grupos_escolha ge
      WHERE ge.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
      ORDER BY ge.ordem, ge.nome
    LOOP
      -- 1. Quantas porções, antes de qualquer conta de preço.
      IF v_ge.origem = 'categoria' THEN
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id)), 0)
          INTO v_ge_qtd
        FROM public.products pr
        WHERE pr.tenant_id = v_tenant
          AND pr.category = v_ge.categoria
          AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]));
      ELSE
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, gei.id::text)), 0)
          INTO v_ge_qtd
        FROM public.grupo_escolha_itens gei
        WHERE gei.grupo_id = v_ge.id
          AND gei.tenant_id = v_tenant
          AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]));
      END IF;

      -- 2. Mínimo e máximo. Grupo obrigatório sem nenhuma opção para
      -- escolher é o item indisponível, que é o que a vitrine mostra.
      IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN
        IF jsonb_array_length(COALESCE(
             public.montar_grupo_escolha_delivery(v_ge.id, v_tenant) -> 'itens',
             '[]'::jsonb)) = 0 THEN
          RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_nome;
        END IF;
        RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
          v_ge.minimo, v_ge.nome;
      END IF;
      -- maximo = 0 é "sem limite", igual ao resto do sistema.
      IF v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo THEN
        RAISE EXCEPTION 'No máximo % opção(ões) em "%".', v_ge.maximo, v_ge.nome;
      END IF;

      -- 3. Preço e nomes, pela quantidade e sem montar lista: 'soma' é o
      -- preço vezes as porções, 'maior' é o preço da mais cara entre as
      -- escolhidas, 'media' é a média ponderada pelas porções. É o mesmo
      -- valor (e a mesma escala) de preco_grupo_escolha_delivery com o
      -- preço repetido pela quantidade, e o mesmo de precoDoGrupo no JS.
      -- Antes a lista era montada com generate_series, e o custo crescia
      -- com as porções; agora um "cento" com 50 e 50 é uma conta de duas
      -- linhas. A quantidade já passou pelo teto e pelo máximo do grupo.
      IF v_ge_qtd > 0 THEN
        IF v_ge.origem = 'categoria' THEN
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE WHEN v_ge.regra = 'soma' THEN 0
                        ELSE COALESCE(pr.price, 0) END AS preco,
                   public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id) AS q
            FROM public.products pr
            WHERE pr.tenant_id = v_tenant
              AND pr.category = v_ge.categoria
              AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]))
          )
          SELECT CASE v_ge.regra
                   WHEN 'maior' THEN max(e.preco)
                   WHEN 'media' THEN sum(e.preco * e.q) / sum(e.q)
                   ELSE sum(e.preco * e.q)
                 END,
                 string_agg(
                   CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                   ', ' ORDER BY e.nome)
          INTO v_ge_preco, v_esc_nomes
          FROM escolhidas e;
        ELSE
          -- Mesma regra de preço do PDV (precoDaOpcao): preço próprio
          -- manda; sem ele, 'soma' não cobra e as outras usam o preço do
          -- produto no cadastro.
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE
                     WHEN COALESCE(gei.preco_customizado, 0) > 0
                       THEN gei.preco_customizado
                     WHEN v_ge.regra = 'soma' THEN 0
                     ELSE COALESCE(pr.price, 0)
                   END AS preco,
                   public.qtd_da_opcao(v_opcoes, gei.id::text) AS q,
                   gei.ordem AS ordem
            FROM public.grupo_escolha_itens gei
            JOIN public.products pr
              ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
            WHERE gei.grupo_id = v_ge.id
              AND gei.tenant_id = v_tenant
              AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]))
          )
          SELECT CASE v_ge.regra
                   WHEN 'maior' THEN max(e.preco)
                   WHEN 'media' THEN sum(e.preco * e.q) / sum(e.q)
                   ELSE sum(e.preco * e.q)
                 END,
                 string_agg(
                   CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                   ', ' ORDER BY e.ordem, e.nome)
          INTO v_ge_preco, v_esc_nomes
          FROM escolhidas e;
        END IF;

        v_esc_soma := COALESCE(v_esc_soma, 0) + COALESCE(v_ge_preco, 0);
        -- "Borda: Catupiry": o nome do grupo na frente, para a cozinha e o
        -- painel saberem o que cada escolha responde.
        v_escolhas := concat_ws(', ', v_escolhas, v_ge.nome || ': ' || v_esc_nomes);
      END IF;
    END LOOP;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0) + COALESCE(v_esc_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    -- O texto do que foi escolhido (C2): complementos primeiro, depois os
    -- grupos de escolha. É o mesmo na via da cozinha e no item gravado.
    v_escolhas := NULLIF(concat_ws(', ', v_comp_nomes, v_escolhas), '');
    v_obs_txt := NULLIF(concat_ws(' · ', v_escolhas, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_dono_prod::text, v_dono_combo::text),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O carimbo que faz a via de produção sair sozinha (20261209). Todos
      -- os itens do pedido levam o MESMO instante: é um lançamento só.
      'launched_at', v_agora
    );

    v_linhas := v_linhas || jsonb_build_object(
      'produto_id', v_dono_prod,
      'combo_id',   v_dono_combo,
      'escolhas',   v_escolhas,
      'complementos', v_lista
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de %.', public.texto_reais(v_cfg.pedido_minimo);
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- Fora do globo não é coordenada (e um número gigante não vai para a
    -- conta nem para o pedido). Sete casas é cerca de um centímetro.
    IF v_lat IS NOT NULL
       AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180) THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;
    IF v_lat IS NOT NULL THEN
      v_lat := round(v_lat, 7);
      v_lng := round(v_lng, 7);
      -- O rastro para o dono conferir a taxa: a distância em linha reta
      -- até a origem do estabelecimento, quando ela está configurada.
      BEGIN
        v_km := round(public.delivery_distancia_km(v_cfg.origem_lat, v_cfg.origem_lng, v_lat, v_lng), 2);
      EXCEPTION WHEN OTHERS THEN
        v_km := NULL;
      END;
    END IF;

    -- O CEP entra como está; vazio, a taxa resolve pelo bairro, que agora
    -- é comparado sem acento (texto_comparavel, dentro da função da taxa).
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  -- A fila do freio da loja antes de calcular o número. Achado da revisão de
  -- segurança: com a fila só no gatilho do INSERT, quem esperava nela já
  -- trazia um número velho, colidia, voltava para a fila e, com uns 12
  -- pedidos honestos no mesmo instante numa loja, alguns esgotavam as 8
  -- tentativas. Aqui, fora do bloco de cada tentativa, a trava dura até o
  -- fim da transação e o máximo é lido com os pedidos anteriores já
  -- gravados. O gatilho pega a mesma trava de novo (é reentrante) e continua
  -- valendo para os outros caminhos de INSERT. Nenhuma escrita acontece
  -- antes deste ponto, então a fila não cruza com outra trava.
  PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || v_tenant::text, 0));

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_hash, cartao_tipo,
        entrega_lat, entrega_lng, entrega_km
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        -- Na retirada não há maquininha a levar: a vitrine nova nem pergunta,
        -- e a antiga em cache ainda pode mandar true.
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false) AND NOT v_retirada,
        -- ACEITE AUTOMÁTICO: com a chave ligada o pedido já nasce aceito,
        -- na mesma transação, sem janela em que esteja 'recebido'.
        CASE WHEN COALESCE(v_cfg.aceite_automatico, false)
               THEN 'em_preparo' ELSE 'recebido' END,
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo_hash,
        v_cartao_tipo,
        v_lat, v_lng, v_km
      ) RETURNING * INTO v_pedido;

      -- Cadastro do cliente: nasce aqui (a vitrine é anônima), com o
      -- tenant EXPLÍCITO, casado pelo telefone. Cadastro existente não é
      -- sobrescrito; a data de nascimento só entra quando está vazia.
      IF v_telefone IS NOT NULL AND v_telefone <> '' THEN
        UPDATE public.clientes
           SET data_nascimento = v_nascimento,
               updated_at = now()
         WHERE tenant_id = v_tenant
           AND telefone = v_telefone
           AND data_nascimento IS NULL
           AND v_nascimento IS NOT NULL;

        IF NOT EXISTS (
          SELECT 1 FROM public.clientes
           WHERE tenant_id = v_tenant AND telefone = v_telefone
        ) THEN
          INSERT INTO public.clientes (tenant_id, nome, telefone, data_nascimento, endereco, criado_por)
          VALUES (
            v_tenant,
            COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
            v_telefone,
            v_nascimento,
            CASE WHEN v_retirada THEN NULL ELSE v_endereco END,
            'delivery'
          );
        END IF;
      END IF;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  -- Os três arrays andam juntos pela posição: o que o cliente mandou (a
  -- observação), o espelho (nome, preço, quantidade) e o que o servidor
  -- conferiu (produto ou combo, o texto das escolhas e a lista cobrada).
  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs,
    escolhas_texto
  )
  SELECT
    v_tenant, v_pedido.id,
    (ln->>'produto_id')::bigint,
    (ln->>'combo_id')::uuid,
    COALESCE(pi->>'name', 'Item'),
    (pi->>'qty')::int,
    (pi->>'price')::numeric,
    COALESCE(ln->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), ''),
    ln->>'escolhas'
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2
  JOIN jsonb_array_elements(v_linhas)             WITH ORDINALITY AS c(ln,   o3)
    ON o1 = o3;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' || CASE v_cartao_tipo
                                      WHEN 'credito' THEN ' de crédito'
                                      WHEN 'debito'  THEN ' de débito'
                                      ELSE '' END
      END
      || CASE WHEN NOT v_retirada
                   AND COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.criar_pedido_delivery(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.criar_pedido_delivery(text, jsonb) TO anon, authenticated, service_role;

-- ── 11. O que já estava gravado (para o dono) ──────────────────────
-- Só conta, não altera. Os gatilhos desta migration valem para o que entra
-- daqui em diante; o que um visitante já gravou antes dela continua lá.
-- Conta os pedidos com cidade acima do teto e os itens com escolhas fora da
-- forma ou com mais de 100 entradas, com o tamanho delas em bytes (como
-- gravado, já comprimido). A conferência do fim chama esta função; o dono
-- repete a contagem com SELECT public.delivery_gravados_fora_do_teto();
CREATE OR REPLACE FUNCTION public.delivery_gravados_fora_do_teto()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'pedidos_cidade_acima_de_120',
      (SELECT count(*) FROM public.delivery_pedidos WHERE char_length(cidade) > 120),
    'itens_escolhas_fora_da_forma', i.n,
    'bytes_escolhas_fora_da_forma', i.bytes,
    'maior_escolhas_fora_da_forma', i.maior)
  FROM (SELECT count(*) AS n,
               coalesce(sum(pg_column_size(complementos)), 0) AS bytes,
               coalesce(max(pg_column_size(complementos)), 0) AS maior
          FROM public.delivery_pedido_itens
         WHERE NOT public.delivery_complementos_forma_ok(complementos)
            OR (jsonb_typeof(complementos) = 'array' AND jsonb_array_length(complementos) > 100)) i;
$$;

COMMENT ON FUNCTION public.delivery_gravados_fora_do_teto() IS
  'Conta, sem alterar, os pedidos do delivery com cidade acima de 120 caracteres e os itens com escolhas fora da forma ou com mais de 100 entradas (com os bytes). Só o dono executa.';

REVOKE ALL ON FUNCTION public.delivery_gravados_fora_do_teto() FROM PUBLIC, anon, authenticated;

-- ── 12. Conferência ao vivo ────────────────────────────────────────
-- Funções puras executadas com casos fixos; o resto conferido no catálogo.
-- Nada aqui escreve em tabela. Comentário fica de fora da busca no texto das
-- funções.
DO $conf$
DECLARE
  v_pedido    text;
  v_cardapio  text;
  v_meus      text;
  v_freio     text;
  v_feedback  text;
  v_status    text;
  v_venda     text;
  v_trava_venda text;
  v_sujeira   jsonb;
  v_cabecalho text := current_setting('request.headers', true);
  v_a         uuid := '00000000-0000-4000-8000-00000000000a';
  v_b         uuid := '00000000-0000-4000-8000-00000000000b';
  v_d         uuid := '00000000-0000-4000-8000-0000000000dd';
BEGIN
  SELECT regexp_replace(pg_get_functiondef('public.criar_pedido_delivery(text, jsonb)'::regprocedure), '--.*', '', 'gn') INTO v_pedido;
  SELECT regexp_replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure), '--.*', '', 'gn') INTO v_cardapio;
  SELECT regexp_replace(pg_get_functiondef('public.meus_pedidos_delivery(text, uuid)'::regprocedure), '--.*', '', 'gn') INTO v_meus;
  SELECT regexp_replace(pg_get_functiondef('public.delivery_rate_limit_check()'::regprocedure), '--.*', '', 'gn') INTO v_freio;
  SELECT regexp_replace(pg_get_functiondef('public.registrar_feedback_cliente(text, integer, text, uuid)'::regprocedure), '--.*', '', 'gn') INTO v_feedback;
  SELECT regexp_replace(pg_get_functiondef('public.delivery_status_transicao_check()'::regprocedure), '--.*', '', 'gn') INTO v_status;
  SELECT regexp_replace(pg_get_functiondef('public.registrar_venda_delivery(uuid)'::regprocedure), '--.*', '', 'gn') INTO v_venda;

  -- 1 e 2. As funções puras, executadas.
  IF public.delivery_opcao_canonica('A9430000-0000-0000-0000-00000000000F') <> 'a9430000-0000-0000-0000-00000000000f'
     OR public.delivery_opcao_canonica('cat:0009402') <> 'cat:9402'
     OR public.delivery_opcao_canonica('cat:9402') <> 'cat:9402'
     OR public.delivery_opcao_canonica('CAT:9402') IS NOT NULL
     OR public.delivery_opcao_canonica(' cat:9402') IS NOT NULL
     OR public.delivery_opcao_canonica('9402') IS NOT NULL
     OR public.delivery_opcao_canonica(NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'delivery_opcao_canonica não escreve o id de opção de um jeito só.';
  END IF;
  IF public.delivery_complementos_forma_ok(NULL) IS NOT TRUE
     OR public.delivery_complementos_forma_ok('null') IS NOT TRUE
     OR public.delivery_complementos_forma_ok('[]') IS NOT TRUE
     OR public.delivery_complementos_forma_ok('["cat:1", "a9430000-0000-0000-0000-000000000001"]') IS NOT TRUE
     OR public.delivery_complementos_forma_ok('[{"id": "cat:1", "qtd": 2}, {"id": "cat:2"}, {"id": "cat:3", "qtd": "4"}]') IS NOT TRUE
     OR public.delivery_complementos_forma_ok('"cat:1"') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('{"id": "cat:1"}') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[{"id": "cat:1", "qtd": 1, "lixo": "x"}]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[{"id": "cat:1", "qtd": "muitos"}]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[{"qtd": 1}]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[{"id": 7}]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[null]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[7]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('[["cat:1"]]') IS NOT FALSE
     OR public.delivery_complementos_forma_ok('["texto qualquer"]') IS NOT FALSE THEN
    RAISE EXCEPTION 'delivery_complementos_forma_ok aceita ou recusa a forma errada.';
  END IF;

  -- 3. A impressão do aparelho: hexadecimal de 64, determinística, uma por
  -- estabelecimento; e nenhum id cru sobrou.
  IF public.delivery_dispositivo_hash(v_d, v_a) !~ '^[0-9a-f]{64}$'
     OR public.delivery_dispositivo_hash(v_d, v_a) <> public.delivery_dispositivo_hash(v_d, v_a)
     OR public.delivery_dispositivo_hash(v_d, v_a) = public.delivery_dispositivo_hash(v_d, v_b)
     OR public.delivery_dispositivo_hash(NULL, v_a) IS NOT NULL THEN
    RAISE EXCEPTION 'delivery_dispositivo_hash não dá uma impressão por estabelecimento.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.delivery_pedidos WHERE dispositivo_id IS NOT NULL)
     OR NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conname = 'delivery_pedidos_dispositivo_id_vazio'
                      AND conrelid = 'public.delivery_pedidos'::regclass)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger
                    WHERE tgname = 'delivery_pedidos_aparelho_em_hash'
                      AND tgrelid = 'public.delivery_pedidos'::regclass)
     OR NOT EXISTS (SELECT 1 FROM pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'delivery_pedidos_dispositivo_hash_idx') THEN
    RAISE EXCEPTION 'O id cru do aparelho ainda pode ficar gravado no pedido.';
  END IF;
  IF position('public.delivery_dispositivo_hash(p_dispositivo, v_tenant)' in v_meus) = 0
     OR position('d.dispositivo_id' in v_meus) > 0 THEN
    RAISE EXCEPTION 'meus_pedidos_delivery ainda compara o id cru do aparelho.';
  END IF;

  -- 5. A origem: lixo cai para o próximo cabeçalho, IPv6 pelo /64, lixo sem
  -- outro cabeçalho vira o balde comum, sem cabeçalho não há origem.
  PERFORM set_config('request.headers', '{"x-forwarded-for": "lixo, 203.0.113.5", "x-real-ip": "203.0.113.5"}', true);
  IF public.delivery_origem_da_requisicao() IS DISTINCT FROM '203.0.113.5' THEN
    RAISE EXCEPTION 'Lixo no x-forwarded-for ainda desliga o freio de origem.';
  END IF;
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "lixo", "x-real-ip": "203.0.113.5"}', true);
  IF public.delivery_origem_da_requisicao() IS DISTINCT FROM '203.0.113.5' THEN
    RAISE EXCEPTION 'Lixo no cf-connecting-ip ainda desliga o freio de origem.';
  END IF;
  PERFORM set_config('request.headers', '{"x-forwarded-for": "198.51.100.7:4321"}', true);
  IF public.delivery_origem_da_requisicao() IS DISTINCT FROM '198.51.100.7' THEN
    RAISE EXCEPTION 'A porta acrescentada pelo proxy derruba o endereço de origem.';
  END IF;
  PERFORM set_config('request.headers', '{"x-forwarded-for": "[2001:db8::7]:443"}', true);
  IF public.delivery_origem_da_requisicao() IS DISTINCT FROM '2001:db8::7' THEN
    RAISE EXCEPTION 'A porta acrescentada pelo proxy derruba o endereço IPv6 de origem.';
  END IF;
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "2001:db8:aa:bb::1"}', true);
  IF public.delivery_origem_do_freio() IS DISTINCT FROM '2001:db8:aa:bb::/64' THEN
    RAISE EXCEPTION 'O freio de origem não agrupa o IPv6 pelo /64.';
  END IF;
  PERFORM set_config('request.headers', '{"cf-connecting-ip": "::ffff:198.51.100.7"}', true);
  IF public.delivery_origem_do_freio() IS DISTINCT FROM '::ffff:198.51.100.7' THEN
    RAISE EXCEPTION 'O freio de origem juntou os IPv4 mapeados em IPv6 num balde só.';
  END IF;
  PERFORM set_config('request.headers', '{"x-forwarded-for": "lixo"}', true);
  IF public.delivery_origem_do_freio() IS DISTINCT FROM 'invalida' THEN
    RAISE EXCEPTION 'Cabeçalho de origem só com lixo ainda desliga o freio.';
  END IF;
  PERFORM set_config('request.headers', '{"accept": "*/*"}', true);
  IF public.delivery_origem_do_freio() IS NOT NULL THEN
    RAISE EXCEPTION 'Sem cabeçalho de origem, o freio não pode inventar uma.';
  END IF;
  PERFORM set_config('request.headers', coalesce(v_cabecalho, ''), true);

  IF position('dispositivo_hash = NEW.dispositivo_hash' in v_freio) = 0
     OR position('public.delivery_origem_do_freio()' in v_freio) = 0
     OR position('sem_aparelho' in v_freio) = 0
     OR position('IF v_count >= 20 THEN' in v_freio) = 0 THEN
    RAISE EXCEPTION 'delivery_rate_limit_check sem o freio por impressão do aparelho e por origem agrupada.';
  END IF;
  IF position('pg_advisory_xact_lock(hashtextextended(''delivery_freio:'' || NEW.tenant_id::text, 0))' in v_freio) = 0
     OR position('pg_advisory_xact_lock' in v_freio) > position('SELECT count(*)' in v_freio) THEN
    RAISE EXCEPTION 'delivery_rate_limit_check sem a fila por estabelecimento antes de contar.';
  END IF;
  -- O número do pedido é calculado já dentro da mesma fila.
  IF position('pg_advisory_xact_lock(hashtextextended(''delivery_freio:'' || v_tenant::text, 0))' in v_pedido) = 0
     OR position('pg_advisory_xact_lock' in v_pedido) > position('FOR v_try IN 1..8 LOOP' in v_pedido) THEN
    RAISE EXCEPTION 'criar_pedido_delivery calcula o número do pedido fora da fila do freio da loja.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t1, pg_trigger t2
     WHERE t1.tgrelid = 'public.delivery_pedidos'::regclass AND t1.tgname = 'delivery_pedidos_aparelho_em_hash'
       AND t2.tgrelid = 'public.delivery_pedidos'::regclass AND t2.tgname = 'delivery_pedidos_rate_limit'
       AND t1.tgname < t2.tgname
  ) THEN
    RAISE EXCEPTION 'O gatilho da impressão do aparelho tem de rodar antes do freio.';
  END IF;

  -- 4. O painel: nenhuma escrita além do UPDATE no pedido, e o gatilho das
  -- colunas não é SECURITY DEFINER (precisa enxergar current_user).
  IF EXISTS (SELECT 1 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'delivery_pedidos'
                AND permissive = 'PERMISSIVE' AND cmd IN ('ALL', 'INSERT', 'DELETE'))
     OR EXISTS (SELECT 1 FROM pg_policies
                 WHERE schemaname = 'public' AND tablename = 'delivery_pedido_itens'
                   AND permissive = 'PERMISSIVE' AND cmd <> 'SELECT')
     OR NOT EXISTS (SELECT 1 FROM pg_policies
                     WHERE schemaname = 'public' AND tablename = 'delivery_pedidos'
                       AND policyname = 'delivery_pedidos_update_caixa_up' AND cmd = 'UPDATE')
     OR NOT EXISTS (SELECT 1 FROM pg_policies
                     WHERE schemaname = 'public' AND tablename = 'delivery_pedidos'
                       AND policyname = 'delivery_pedidos_tenant_isolamento' AND permissive = 'RESTRICTIVE') THEN
    RAISE EXCEPTION 'O funcionário ainda cria, apaga ou reescreve pedido e item do delivery direto na tabela.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'delivery_pedidos_so_operacao'
                    AND tgrelid = 'public.delivery_pedidos'::regclass)
     OR (SELECT prosecdef FROM pg_proc WHERE oid = 'public.delivery_pedido_so_operacao()'::regprocedure) THEN
    RAISE EXCEPTION 'Falta a trava das colunas que o painel muda no pedido.';
  END IF;
  IF position('v.delivery_pedido_id = NEW.id' in v_status) = 0
     OR position('NEW.status = ''entregue'' AND NOT EXISTS' in v_status) = 0
     OR position('NEW.status = ''cancelado'' AND EXISTS' in v_status) = 0
     OR position('OLD.status IN (''entregue'', ''cancelado'')' in v_status) = 0 THEN
    RAISE EXCEPTION 'O gatilho de status não amarra a entrega e o cancelamento à venda.';
  END IF;
  -- A venda que a regra de 'entregue' confere só nasce pelo servidor.
  SELECT regexp_replace(pg_get_functiondef('public.venda_delivery_so_pelo_servidor()'::regprocedure), '--.*', '', 'gn')
    INTO v_trava_venda;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'venda_delivery_so_pelo_servidor'
                    AND tgrelid = 'public.vendas'::regclass
                    AND tgfoid = 'public.venda_delivery_so_pelo_servidor()'::regprocedure
                    AND tgenabled <> 'D'
                    AND pg_get_triggerdef(oid) LIKE '%BEFORE INSERT ON public.vendas FOR EACH ROW%')
     OR (SELECT prosecdef FROM pg_proc WHERE oid = 'public.venda_delivery_so_pelo_servidor()'::regprocedure)
     OR position('current_user IN (''authenticated'', ''anon'')' in v_trava_venda) = 0
     OR position('NEW.delivery_pedido_id IS NOT NULL OR NEW.origem = ''delivery''' in v_trava_venda) = 0
     OR NOT EXISTS (SELECT 1 FROM pg_trigger
                     WHERE tgname = 'venda_so_cancelamento'
                       AND tgrelid = 'public.vendas'::regclass AND tgenabled <> 'D') THEN
    RAISE EXCEPTION 'O usuário do app ainda grava a venda do pedido do delivery direto na tabela vendas.';
  END IF;

  -- 1, 2, 3 e 7. O pedido.
  IF position('public.delivery_complementos_forma_ok(' in v_pedido) = 0
     OR position('public.delivery_opcao_canonica(' in v_pedido) = 0
     OR position('ln->''complementos''' in v_pedido) = 0
     OR position('orig->''complementos''' in v_pedido) > 0
     OR position('public.delivery_dispositivo_hash(v_dispositivo, v_tenant)' in v_pedido) = 0
     OR position('dispositivo_id,' in v_pedido) > 0
     OR position('entrega_km' in v_pedido) = 0 THEN
    RAISE EXCEPTION 'criar_pedido_delivery sem as correções desta migration.';
  END IF;
  IF position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_pedido) = 0
     OR position('GMV01' in v_pedido) = 0
     OR position('c_teto_porcoes' in v_pedido) = 0
     OR position('public.combo_indisponivel(' in v_pedido) = 0
     OR position('telefone_br_valido' in v_pedido) = 0
     OR position('launched_at' in v_pedido) = 0
     OR position('aceite_automatico' in v_pedido) = 0
     OR position('escolhas_texto' in v_pedido) = 0
     OR position('generate_series' in v_pedido) > 0 THEN
    RAISE EXCEPTION 'criar_pedido_delivery perdeu uma guarda das migrations anteriores.';
  END IF;
  -- A venda do delivery lê o formato que o pedido grava agora.
  IF position('x ->> ''id''' in v_venda) = 0 OR position('x -> ''qtd''' in v_venda) = 0 THEN
    RAISE EXCEPTION 'registrar_venda_delivery não lê mais a lista [{id, qtd}] das escolhas.';
  END IF;

  -- 6. A avaliação.
  IF position('public.delivery_tenant_por_slug(p_slug)' in v_feedback) = 0
     OR position('public.delivery_origem_do_freio()' in v_feedback) = 0
     OR position('''|avaliacao|''' in v_feedback) = 0 THEN
    RAISE EXCEPTION 'registrar_feedback_cliente sem o módulo de delivery ou sem o freio por origem.';
  END IF;

  -- 8. O cardápio.
  IF position('OFFSET 0' in v_cardapio) = 0
     OR position('public.assinatura_ativa(v_tenant) IS TRUE' in v_cardapio) = 0
     OR position('public.combo_indisponivel(cb.id, v_tenant)' in v_cardapio) = 0
     OR position('''inclui''' in v_cardapio) = 0 THEN
    RAISE EXCEPTION 'cardapio_publico sem o OFFSET 0 ou sem as guardas de antes.';
  END IF;

  -- Permissões: as portas públicas abertas, os ajudantes fechados.
  IF NOT has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.meus_pedidos_delivery(text, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.registrar_feedback_cliente(text, integer, text, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A vitrine perdeu acesso a uma função pública do delivery.';
  END IF;
  IF has_function_privilege('anon', 'public.delivery_dispositivo_hash(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_dispositivo_hash(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_opcao_canonica(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_complementos_forma_ok(jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_origem_do_freio()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_origem_da_requisicao()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Um ajudante interno do delivery ficou aberto ao anon.';
  END IF;

  -- A contagem do que já estava gravado é só leitura.
  IF (SELECT provolatile FROM pg_proc WHERE oid = 'public.delivery_gravados_fora_do_teto()'::regprocedure) <> 's'
     OR has_function_privilege('anon', 'public.delivery_gravados_fora_do_teto()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_gravados_fora_do_teto()', 'EXECUTE') THEN
    RAISE EXCEPTION 'A contagem do que já estava gravado no delivery mudou de forma ou ficou aberta ao app.';
  END IF;

  -- O que já estava gravado antes desta correção, só contado: os gatilhos
  -- valem para o que entra daqui em diante, e nada aqui apaga.
  v_sujeira := public.delivery_gravados_fora_do_teto();
  IF (v_sujeira ->> 'pedidos_cidade_acima_de_120')::bigint > 0
     OR (v_sujeira ->> 'itens_escolhas_fora_da_forma')::bigint > 0 THEN
    RAISE WARNING 'Segurança do pedido: já estão gravados % pedido(s) com cidade acima de 120 caracteres e % item(ns) com escolhas fora da forma (% bytes gravados nas escolhas, já comprimidos; o maior com % bytes). Nada foi apagado. Para contar de novo: SELECT public.delivery_gravados_fora_do_teto(); para listar: SELECT tenant_id, pedido_id, pg_column_size(complementos) FROM public.delivery_pedido_itens WHERE NOT public.delivery_complementos_forma_ok(complementos) OR (jsonb_typeof(complementos) = ''array'' AND jsonb_array_length(complementos) > 100); e SELECT tenant_id, numero, char_length(cidade) FROM public.delivery_pedidos WHERE char_length(cidade) > 120;',
      v_sujeira ->> 'pedidos_cidade_acima_de_120', v_sujeira ->> 'itens_escolhas_fora_da_forma',
      v_sujeira ->> 'bytes_escolhas_fora_da_forma', v_sujeira ->> 'maior_escolhas_fora_da_forma';
  ELSE
    RAISE NOTICE 'Segurança do pedido: nenhum pedido gravado com cidade acima de 120 caracteres nem item com escolhas fora da forma: %', v_sujeira;
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270207_delivery_seguranca_pedido');
