// Guarda da 20270420 (rodada 300): agendar pedido com a loja fechada.
//
// Cinco funções públicas ou de gatilho foram copiadas da última definição para
// ganhar poucas linhas. O jeito mais fácil de estragar é copiar de uma versão
// velha, ou uma cópia futura perder o agendado: aqui se compara linha a linha com
// a definição de onde cada uma saiu, e as regras do agendado são cobradas da
// última definição, seja ela qual for.
//
// Não há Postgres no CI. O comportamento está provado em
// scripts/cenarios-banco/180-agendar-pedido-do-delivery.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { CARGOS_QUE_COMECAM, OPCOES_DE_DIAS, TOLERANCIA_MIN } from "@/features/delivery/regras/agendamento";

const NOME = "20270420_agendar_pedido_do_delivery";
const RAIZ = join(__dirname, "../..");
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
const semComentario = (sql) => sql.replace(/--.*$/gm, "");
const enxuto = (sql) => sql.replace(/\s+/g, " ").trim();

const EXISTE = migracoes().includes(`${NOME}.sql`);
const INTEIRO = EXISTE ? ler(`${NOME}.sql`) : "";
const SQL = semComentario(INTEIRO);

function corpoEm(arquivo, funcao) {
  const sql = semComentario(ler(arquivo));
  const inicio = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${funcao}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}
/** O corpo da última definição da função, em qualquer migration. */
const vigente = (funcao) => corpoEm(migracoes().filter((f) => corpoEm(f, funcao)).at(-1) ?? `${NOME}.sql`, funcao);

/** As linhas de `antes` que não estão em `depois`, sem contar o recuo. */
function linhasQueSumiram(antes, depois) {
  const restam = new Map();
  for (const l of depois.split("\n").map((x) => x.trim())) restam.set(l, (restam.get(l) ?? 0) + 1);
  return antes.split("\n").map((x) => x.trim()).filter((l) => {
    if (!l) return false;
    const n = restam.get(l) ?? 0;
    restam.set(l, n - 1);
    return n <= 0;
  });
}

describe("a migration", () => {
  it("existe, avisa o vigia por último e entra na reaplicação dos cenários", () => {
    expect(EXISTE).toBe(true);
    expect(INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    const rodar = readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8");
    expect(rodar).toContain(`20270411_venda_sem_valor_invalido ${NOME}`);
  });

  it("as recusas que o cliente e o funcionário leem não têm travessão", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '((?:[^']|'')*)'/g)].map((x) => x[1]);
    expect(recados.length).toBeGreaterThan(10);
    for (const r of recados) expect(r).not.toMatch(/—/);
  });

  it("toda função SECURITY DEFINER tem search_path fixo, e as de dentro ficam fechadas a quem não é o servidor", () => {
    for (const bloco of SQL.split("CREATE OR REPLACE FUNCTION public.").slice(1)) {
      expect(bloco.slice(0, bloco.indexOf("AS $$")), bloco.slice(0, 40)).toMatch(/SET search_path = public\n/);
    }
    for (const f of ["delivery_faixas_do_horario(jsonb)", "delivery_janelas(jsonb, integer, integer, timestamp)",
      "delivery_abertura(jsonb, text, integer, integer, timestamptz)", "delivery_lancar_comanda(uuid, text, jsonb, timestamptz)",
      "delivery_em_falta(uuid, uuid)", "delivery_freio_do_agendado(uuid, text)", "delivery_pedido_so_operacao()"]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated`);
    }
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.comecar_pedido_agendado(uuid, boolean) FROM PUBLIC, anon, service_role;");
    expect([...SQL.matchAll(/GRANT EXECUTE ON FUNCTION public\.(\w+)[^;]*TO ([^;]+);/g)].map((x) => `${x[1]}: ${x[2]}`).sort()).toEqual([
      "cardapio_publico: anon, authenticated",
      "comecar_pedido_agendado: authenticated",
      "criar_pedido_delivery: anon, authenticated, service_role",
      "meus_pedidos_delivery: anon, authenticated",
    ]);
  });
});

describe("as funções copiadas não perderam nada", () => {
  it("cardapio_publico: tudo da 20270307 continua", () => {
    expect(linhasQueSumiram(corpoEm("20270307_combo_no_delivery.sql", "cardapio_publico"), corpoEm(`${NOME}.sql`, "cardapio_publico"))).toEqual([]);
  });

  it("meus_pedidos_delivery: da 20270303 só muda a linha que junta a chave do agendado", () => {
    expect(linhasQueSumiram(corpoEm("20270303_pedir_de_novo.sql", "meus_pedidos_delivery"), corpoEm(`${NOME}.sql`, "meus_pedidos_delivery")))
      .toEqual(["SELECT COALESCE(jsonb_agg(p ORDER BY p->>'created_at' DESC), '[]'::jsonb)"]);
  });

  it("o gatilho de status só ganhou a linha do agendado no começo da lista", () => {
    expect(linhasQueSumiram(corpoEm("20270207_delivery_seguranca_pedido.sql", "delivery_status_transicao_check"), corpoEm(`${NOME}.sql`, "delivery_status_transicao_check")))
      .toEqual(["IF NOT ((OLD.status = 'recebido'     AND NEW.status IN ('em_preparo', 'cancelado'))"]);
  });

  it("o que o app muda direto na tabela só ganhou a recusa do agendado, logo depois da saída do servidor", () => {
    const antes = corpoEm("20270207_delivery_seguranca_pedido.sql", "delivery_pedido_so_operacao");
    const agora = corpoEm(`${NOME}.sql`, "delivery_pedido_so_operacao");
    expect(antes).toContain("current_user");
    const aRecusa = `
  IF OLD.status = 'agendado' AND NEW.status = 'em_preparo' THEN
    RAISE EXCEPTION 'Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
      USING ERRCODE = 'check_violation';
  END IF;`;
    const saida = "    RETURN NEW;\n  END IF;";
    expect(agora).toBe(antes.replace(saida, saida + aRecusa));
    // E é ela que o banco usa: nenhuma migration depois a perdeu.
    expect(enxuto(vigente("delivery_pedido_so_operacao"))).toContain(enxuto(saida + aRecusa));
  });

  it("criar_pedido_delivery: só saem o INSERT da comanda, que foi para uma função, e as pontas das linhas mudadas", () => {
    const sumiram = linhasQueSumiram(corpoEm("20270302_produto_acabou.sql", "criar_pedido_delivery"), corpoEm(`${NOME}.sql`, "criar_pedido_delivery"));
    expect(sumiram).toEqual([
      "entrega_lat, entrega_lng, entrega_km",
      "THEN 'em_preparo' ELSE 'recebido' END,",
      "v_lat, v_lng, v_km",
      "INSERT INTO public.pending (",
      "id, tenant_id, comanda, items, status, note, total, created_by, apelido",
      ") VALUES (",
      "v_pending_id,",
      "v_tenant,",
      "CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,",
      "v_pending_items,",
      "'open',",
      "concat_ws(' · ',",
      "v_subtotal + v_taxa,",
      "'delivery',",
      "COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')",
      "'status', 'recebido',",
    ]);
  });
});

describe("o que o pedido agendado garante, na definição que vale hoje", () => {
  const PEDIDO = enxuto(vigente("criar_pedido_delivery"));

  it("o horário é conferido na lista que o cardápio ofereceu, e a recusa vem antes de gravar", () => {
    expect(PEDIDO).toContain("FROM public.delivery_janelas(v_cfg.horario, v_cfg.tempo_preparo_min, v_cfg.agendar_dias, timezone(v_fuso, now())) j WHERE public.delivery_dia_e_hora(j) = p_payload -> 'agendar_para';");
    expect(enxuto(vigente("delivery_abertura"))).toContain("FROM public.delivery_janelas(p_horario, p_preparo, p_dias, v_agora) j");
    expect(enxuto(vigente("cardapio_publico"))).toContain("public.delivery_abertura( v_cfg.horario, v_cfg.fuso, v_cfg.tempo_preparo_min, v_cfg.agendar_dias)");
    expect(PEDIDO.indexOf("ERRCODE = 'GMV02'")).toBeGreaterThan(PEDIDO.indexOf("ERRCODE = 'GMV01'"));
    expect(PEDIDO.indexOf("ERRCODE = 'GMV02'")).toBeLessThan(PEDIDO.indexOf("INSERT INTO"));
  });

  it("sem horário marcado, a loja fechada recusa como sempre", () => {
    expect(PEDIDO).toMatch(/ELSE IF NOT COALESCE\(public\.delivery_aberto_agora\(v_cfg\.horario, v_cfg\.aberto, v_fuso\), false\) THEN RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento\.';/);
  });

  it("o agendado nasce agendado, com ou sem o aceite automático, e a comanda dele não é gravada", () => {
    expect(PEDIDO).toContain("CASE WHEN v_agendado_para IS NOT NULL THEN 'agendado' ELSE CASE WHEN COALESCE(v_cfg.aceite_automatico, false)");
    expect(PEDIDO).toContain("IF v_agendado_para IS NULL THEN PERFORM public.delivery_lancar_comanda(v_tenant, v_pending_id, v_comanda, v_agora); END IF;");
    // A comanda nasce num lugar só.
    const quemGrava = [...SQL.slice(0, SQL.indexOf("DO $conf$")).matchAll(/INSERT INTO public\.pending\b/g)];
    expect(quemGrava).toHaveLength(1);
    expect(vigente("delivery_lancar_comanda")).toContain("INSERT INTO public.pending");
  });

  it("começar confere o cargo do aceite, o cadastro depois da espera e a mensalidade, e só no próprio estabelecimento", () => {
    const C = enxuto(vigente("comecar_pedido_agendado"));
    // Os mesmos cargos que a policy de UPDATE do pedido aceita hoje.
    const policy = semComentario(ler("20270207_delivery_seguranca_pedido.sql")).match(/CREATE POLICY "delivery_pedidos_update_caixa_up"[^;]*USING \(\(auth\.jwt\(\)[^)]*\) IN \(([^)]*)\)/)?.[1];
    expect(policy).toBe("'caixa', 'gerente', 'admin'");
    expect(C).toContain(`NOT IN (${policy})`);
    // E são eles que o app avisa e deixa tocar no botão: um cargo a menos aqui é o
    // Caixa que passa da hora sem ninguém saber.
    expect(CARGOS_QUE_COMECAM.map((c) => `'${c}'`).join(", ")).toBe(policy);
    expect(C).toContain("WHERE id = p_pedido_id AND tenant_id = v_tenant FOR UPDATE;");
    const espera = C.indexOf("FOR UPDATE;");
    const cadastro = C.indexOf("(public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()) IS NOT TRUE");
    const mensalidade = C.indexOf("public.assinatura_ativa(v_tenant) IS NOT TRUE");
    const grava = C.indexOf("PERFORM public.delivery_lancar_comanda(");
    expect(espera).toBeGreaterThan(0);
    expect(cadastro).toBeGreaterThan(espera);
    expect(mensalidade).toBeGreaterThan(espera);
    expect(grava).toBeGreaterThan(Math.max(cadastro, mensalidade));
    expect(C).toContain("WHERE id = v_pedido.id AND tenant_id = v_tenant;");
  });

  it("o id da comanda do agendado é sorteado ao começar, e até lá ninguém o lê no pedido", () => {
    expect(PEDIDO).toMatch(/IF v_marcado IS NOT NULL THEN v_dia := to_char\(v_marcado, 'YYMMDD'\); v_pending_id := NULL; END IF;/);
    const C = enxuto(vigente("comecar_pedido_agendado"));
    expect(C).toContain("v_pending_id text := 'dlv_' || replace(gen_random_uuid()::text, '-', '');");
    expect(C).toContain("PERFORM public.delivery_lancar_comanda(v_tenant, v_pending_id, v_pedido.comanda_agendada, now()); UPDATE public.delivery_pedidos SET status = 'em_preparo', pending_id = v_pending_id,");
    expect(C).not.toContain("v_pedido.pending_id");
    const completo = SQL.match(/CHECK \(status <> 'agendado' OR \(([\s\S]*?)\)\);/)?.[1];
    expect(completo).toContain("comanda_agendada IS NOT NULL");
    expect(completo).not.toContain("pending_id");
    // A foto do banco no repositório diz o mesmo.
    expect(enxuto(readFileSync(join(RAIZ, "supabase/schema.sql"), "utf8"))).toContain(`CHECK (status <> 'agendado' OR (${enxuto(completo)}))`);
  });

  it("uma pessoa não junta agendados falsos a noite toda: conta o que está em aberto, dentro da fila da loja e antes de gravar", () => {
    const fila = PEDIDO.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || v_tenant::text, 0));");
    const freio = PEDIDO.indexOf("IF v_marcado IS NOT NULL THEN PERFORM public.delivery_freio_do_agendado(v_tenant, v_dispositivo_hash); END IF;");
    expect(fila).toBeGreaterThan(0);
    expect(freio).toBeGreaterThan(fila);
    expect(freio).toBeLessThan(PEDIDO.indexOf("INSERT INTO"));
    const F = enxuto(vigente("delivery_freio_do_agendado"));
    // Nem por telefone: quem sabe o de outra pessoa ocuparia as vagas dela, e a recusa
    // diria que ela tem pedido marcado ali.
    expect(F).not.toMatch(/telefone/);
    expect(F).toContain("p.tenant_id = p_tenant AND p.status = 'agendado' AND p.dispositivo_hash = p_aparelho) >= 3");
    // Sem teto por loja: uma pessoa fecharia a agenda para os clientes de verdade.
    expect([...F.matchAll(/SELECT count\(\*\)/g)]).toHaveLength(2);
    // Doze horas por endereço de rede: a linha entra onze horas à frente, e a limpeza
    // de uma hora que já existe a leva. As duas contas têm de continuar somando doze.
    expect(F).toContain("md5(p_tenant::text || '|agendado|' || v_origem)");
    expect(F).toContain("o.criado_em > now() - interval '1 hour') >= 20");
    // A espera pode ser de doze horas, e a frase do pedido comum manda esperar minutos.
    expect(F).toContain("'Já foram agendados muitos pedidos por esta internet. Tente por outra internet, ou peça quando o estabelecimento abrir.'");
    expect(F).not.toMatch(/alguns minutos/);
    expect(F).toContain("VALUES (p_tenant, v_origem, now() + interval '11 hours');");
    for (const quemLimpa of ["delivery_rate_limit_check", "registrar_feedback_cliente"]) {
      expect(vigente(quemLimpa)).toContain("DELETE FROM public.delivery_origens WHERE criado_em < now() - interval '1 hour';");
    }
  });

  it("fora da função, o agendado não entra em preparo sem a comanda", () => {
    const S = enxuto(vigente("delivery_status_transicao_check"));
    expect(S).toContain("(OLD.status = 'agendado' AND NEW.status IN ('em_preparo', 'cancelado'))");
    expect(S).toMatch(/IF OLD\.status = 'agendado' THEN IF NEW\.status = 'em_preparo' AND NOT EXISTS \( SELECT 1 FROM public\.pending c WHERE c\.id = NEW\.pending_id AND c\.tenant_id = NEW\.tenant_id \) THEN RAISE EXCEPTION/);
  });

  it("com a loja aberta, só entra o que ainda dá tempo de preparar, com a mesma folga do atrasado na tela", () => {
    expect(enxuto(vigente("delivery_janelas"))).toContain(
      `AND j.em - make_interval(mins => GREATEST(COALESCE(p_preparo, 30), 0)) > p_agora - interval '${TOLERANCIA_MIN} minutes'`,
    );
  });

  it("a hora marcada vai no nome da comanda, que é o que a via e a Cozinha mostram", () => {
    expect(PEDIDO).toContain("CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero || COALESCE(', para ' || to_char(v_marcado, 'HH24:MI'), ''));");
  });

  it("os prazos do banco são os da tela", () => {
    const m = SQL.match(/CHECK \(agendar_dias IS NULL OR agendar_dias IN \(([^)]*)\)\)/);
    expect(m?.[1].split(",").map(Number)).toEqual(OPCOES_DE_DIAS.map((o) => o.dias));
  });
});
