// Guarda da 20270502 (rodada 321): os dias em que a loja não abre e o limite de pedidos
// agendados por horário.
//
// Cinco funções que já estavam em produção foram copiadas da última definição para
// ganhar poucas linhas. O jeito mais fácil de estragar é copiar de uma versão velha, ou
// uma cópia futura perder o dia fechado: aqui se compara linha a linha com a definição
// de onde cada uma saiu, e as regras são cobradas da última definição, seja ela qual
// for.
//
// Não há Postgres no CI. O comportamento está provado em
// scripts/cenarios-banco/191-dias-fechados-e-limite-por-horario.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { OPCOES_DE_LIMITE } from "@/features/delivery/regras/agendamento";

const NOME = "20270502_dias_fechados_e_limite_por_horario";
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
const vigente = (funcao) => corpoEm(migracoes().filter((f) => corpoEm(f, funcao)).at(-1) ?? `${NOME}.sql`, funcao);

const linhas = (corpo) => corpo.split("\n").map((l) => l.trim()).filter(Boolean);
/** As linhas de `a` que não estão em `b`, contando repetição e sem contar o recuo. */
function aMais(a, b) {
  const restam = new Map();
  for (const l of linhas(b)) restam.set(l, (restam.get(l) ?? 0) + 1);
  return linhas(a).filter((l) => {
    const n = restam.get(l) ?? 0;
    restam.set(l, n - 1);
    return n <= 0;
  });
}
const JUNTA = "v_cfg.horario := public.delivery_horario_com_fechados(v_cfg.horario, v_cfg.dias_fechados);";

describe("a migration", () => {
  it("existe, avisa o vigia por último e entra na reaplicação dos cenários", () => {
    expect(EXISTE).toBe(true);
    expect(INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toMatch(new RegExp(`20270420_agendar_pedido_do_delivery .*${NOME}`));
  });

  it("espera pouco pela tabela, e só acrescenta: nenhuma coluna sai", () => {
    expect(SQL).toContain("set_config('lock_timeout', '500ms', true)");
    expect(SQL).not.toMatch(/DROP (COLUMN|TABLE|FUNCTION)/);
    expect(enxuto(SQL)).toContain("ADD COLUMN IF NOT EXISTS dias_fechados jsonb NOT NULL DEFAULT '[]'::jsonb, ADD COLUMN IF NOT EXISTS agendar_limite smallint;");
  });

  it("a coluna confere cada item da lista, e que as duas datas existem no calendário", () => {
    const regra = enxuto(SQL).match(/ADD CONSTRAINT config_delivery_dias_fechados_valido CHECK \((.*?) ELSE false END\)/)?.[1] ?? "";
    // No modo strict, a lista dentro da lista não passa por ser desembrulhada. O ano vai
    // de 1000 em diante: no 0000 o banco aceita o 31 de fevereiro.
    expect(regra).toContain("jsonb_array_length(dias_fechados) = jsonb_array_length(jsonb_path_query_array(dias_fechados, 'strict $[*] ? (");
    expect([...regra.matchAll(/@\.(\w+) like_regex "\^\[1-9\]\[0-9\]\{3\}-\(0\[1-9\]\|1\[0-2\]\)-\(0\[1-9\]\|\[12\]\[0-9\]\|3\[01\]\)\$"/g)].map((x) => x[1])).toEqual(["de", "ate"]);
    expect(regra).toContain('@.de.datetime("YYYY-MM-DD") <= @.ate.datetime("YYYY-MM-DD")');
  });

  it("gravar em config_delivery exige a gestão ativa agora: os dias marcados fecham o cardápio por meses", () => {
    const quem = "\\(public\\.gestao_ativa_no_cadastro\\(\\) OR public\\.is_super_admin\\(\\) IS TRUE\\)";
    const regras = { insert: `WITH CHECK ${quem}`, update: `USING ${quem}\\s+WITH CHECK ${quem}`, delete: `USING ${quem}` };
    for (const [comando, regra] of Object.entries(regras)) {
      const nome = `config_delivery_${comando}_so_gestao_ativa ON public\\.config_delivery`;
      expect(SQL, comando).toMatch(new RegExp(`DROP POLICY IF EXISTS ${nome};\\s+CREATE POLICY ${nome} AS RESTRICTIVE FOR ${comando.toUpperCase()}\\s+${regra};`));
    }
    // A leitura continua de todos os cargos, e ninguém tira as travas depois.
    const daquiEmDiante = migracoes().filter((f) => f >= `${NOME}.sql`).map((f) => semComentario(ler(f))).join("\n");
    expect([...daquiEmDiante.matchAll(/(?:CREATE|DROP|ALTER) POLICY (?:IF EXISTS )?"?(\w+)"?\s+ON (?:public\.)?config_delivery\b/g)].map((m) => m[1]))
      .toEqual(["insert", "update", "delete"].flatMap((c) => Array(2).fill(`config_delivery_${c}_so_gestao_ativa`)));
    // Espera curta: quem abre o cardápio espera junto com a migration.
    const trava = SQL.slice(SQL.indexOf("DO $travas$"), SQL.indexOf("$travas$;"));
    expect(trava).toMatch(/set_config\('lock_timeout', '500ms', true\);\s+LOCK TABLE public\.config_delivery IN ACCESS EXCLUSIVE MODE;/);
    expect(trava).toMatch(/set_config\('lock_timeout', v_espera, true\);\s+END;\s*$/);
    expect(readFileSync(join(RAIZ, "supabase/schema.sql"), "utf8")).toContain("config_delivery_{insert,update,delete}_so_gestao_ativa");
  });

  it("os números do limite são os da tela, nos dois lugares", () => {
    const m = SQL.match(/CHECK \(agendar_limite IS NULL OR agendar_limite IN \(([^)]*)\)\)/);
    expect(m?.[1].split(",").map(Number)).toEqual(OPCOES_DE_LIMITE);
    expect(readFileSync(join(RAIZ, "supabase/schema.sql"), "utf8")).toContain(`CHECK (agendar_limite IS NULL OR agendar_limite IN (${m[1]}))`);
  });

  it("toda função tem search_path fixo, as de dentro ficam fechadas, e as assinaturas são as mesmas", () => {
    for (const bloco of SQL.split("CREATE OR REPLACE FUNCTION public.").slice(1)) {
      expect(bloco.slice(0, bloco.indexOf("AS $$")), bloco.slice(0, 40)).toMatch(/SET search_path = public\n/);
    }
    for (const f of ["delivery_horario_com_fechados(jsonb, jsonb)", "delivery_dia_fechado(jsonb, date)",
      "delivery_separar_lotados(jsonb, uuid, integer, text)", "delivery_janelas(jsonb, integer, integer, timestamp)",
      "delivery_abertura(jsonb, text, integer, integer, timestamptz)"]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated`);
    }
    expect([...SQL.matchAll(/GRANT EXECUTE ON FUNCTION public\.(\w+)[^;]*TO ([^;]+);/g)].map((x) => `${x[1]}: ${x[2]}`).sort()).toEqual([
      "cardapio_publico: anon, authenticated",
      "criar_pedido_delivery: anon, authenticated, service_role",
    ]);
    const assinatura = (corpo) => enxuto(corpo.slice(0, corpo.indexOf("AS $$")));
    for (const [f, origem] of [["delivery_aberto_agora", "20260903_delivery_horario_e_numero_no_fuso.sql"],
      ...["delivery_janelas", "delivery_abertura", "cardapio_publico", "criar_pedido_delivery"].map((x) => [x, "20270420_agendar_pedido_do_delivery.sql"])]) {
      expect(assinatura(corpoEm(`${NOME}.sql`, f)), f).toBe(assinatura(corpoEm(origem, f)));
    }
  });

  it("a recusa que o cliente lê não tem travessão", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '((?:[^']|'')*)'/g)].map((x) => x[1]);
    expect(recados.length).toBeGreaterThan(10);
    for (const r of recados) expect(r).not.toMatch(/—/);
  });
});

describe("as funções copiadas não perderam nada, e só ganharam o que é desta rodada", () => {
  const conferir = (funcao, origem) => {
    const antes = corpoEm(origem, funcao);
    const agora = corpoEm(`${NOME}.sql`, funcao);
    expect(antes).not.toBe("");
    return { sumiram: aMais(antes, agora), entraram: aMais(agora, antes) };
  };
  const DA_300 = "20270420_agendar_pedido_do_delivery.sql";

  it("delivery_aberto_agora: só o bloco do dia fechado", () => {
    expect(conferir("delivery_aberto_agora", "20260903_delivery_horario_e_numero_no_fuso.sql")).toEqual({
      sumiram: [],
      entraram: [
        "IF public.delivery_dia_fechado(p_horario, v_local::date) THEN", "v_dia := NULL;",
        "IF public.delivery_dia_fechado(p_horario, v_local::date - 1) THEN", "v_ontem := NULL;",
        "END IF;", "END IF;",
      ],
    });
  });

  it("delivery_janelas: só a linha do dia fechado, que olha o dia em que a faixa começa", () => {
    expect(conferir("delivery_janelas", DA_300)).toEqual({ sumiram: [], entraram: ["AND NOT public.delivery_dia_fechado(p_horario, p_agora::date + d)"] });
  });

  it("delivery_abertura: o dia fechado, e a procura mais longe só quando há dia marcado", () => {
    expect(conferir("delivery_abertura", DA_300)).toEqual({
      sumiram: ["CROSS JOIN generate_series(0, 7) d", "AND a.em > v_agora;"],
      entraram: [
        "v_ate   integer := CASE WHEN COALESCE(p_horario -> 'fechados', '[]'::jsonb) = '[]'::jsonb THEN 7 ELSE 400 END;",
        "CROSS JOIN generate_series(0, 400) d",
        "AND a.em > v_agora", "AND d <= v_ate",
        "AND NOT public.delivery_dia_fechado(p_horario, v_agora::date + d);",
      ],
    });
  });

  it("cardapio_publico: os dias fechados no horário, e o horário cheio à parte", () => {
    expect(conferir("cardapio_publico", DA_300)).toEqual({
      sumiram: [],
      entraram: [
        JUNTA,
        "IF v_cfg.agendar_limite IS NOT NULL THEN",
        "v_result := v_result || jsonb_build_object('abertura', public.delivery_separar_lotados(",
        "v_result -> 'abertura', v_tenant, v_cfg.agendar_limite, v_cfg.fuso));",
        "END IF;",
      ],
    });
  });

  it("criar_pedido_delivery: os dias fechados no horário, e a conta do horário cheio", () => {
    expect(conferir("criar_pedido_delivery", DA_300)).toEqual({
      sumiram: [],
      entraram: [
        JUNTA,
        "IF (SELECT count(*) FROM public.delivery_pedidos p",
        "WHERE p.tenant_id = v_tenant AND p.agendado_para = v_agendado_para AND p.status <> 'cancelado')",
        ">= v_cfg.agendar_limite THEN",
        "RAISE EXCEPTION 'Esse horário acabou de lotar. Escolha outro horário para agendar.'",
        "USING ERRCODE = 'GMV02', DETAIL = 'lotado';",
        "END IF;",
      ],
    });
  });
});

describe("o que a rodada garante, na definição que vale hoje", () => {
  const PEDIDO = enxuto(vigente("criar_pedido_delivery"));
  const CARDAPIO = enxuto(vigente("cardapio_publico"));

  it("todo mundo que decide se a loja está aberta junta os dias fechados antes", () => {
    for (const [nome, corpo] of [["criar_pedido_delivery", PEDIDO], ["cardapio_publico", CARDAPIO]]) {
      const junta = corpo.indexOf(JUNTA);
      expect(junta, nome).toBeGreaterThan(corpo.indexOf("FROM public.config_delivery WHERE tenant_id = v_tenant;"));
      for (const f of ["delivery_aberto_agora(", "delivery_janelas(", "delivery_abertura("]) {
        const uso = corpo.indexOf(`public.${f}`);
        if (uso >= 0) expect(uso, `${nome}, ${f}`).toBeGreaterThan(junta);
      }
    }
    // E ninguém mais as chama: a função nova que chamar sem juntar os dias passa por aqui.
    // Uma leitura só de cada migration, em ordem: fica a última definição de cada função.
    const ultima = new Map();
    for (const arquivo of migracoes()) {
      for (const bloco of semComentario(ler(arquivo)).split(/CREATE OR REPLACE FUNCTION public\./).slice(1)) {
        const fim = bloco.indexOf("\n$$;");
        ultima.set(bloco.slice(0, bloco.indexOf("(")), fim < 0 ? bloco : bloco.slice(0, fim));
      }
    }
    const chamam = [...ultima].filter(([, corpo]) => /public\.delivery_(aberto_agora|janelas|abertura)\(/.test(corpo)).map(([funcao]) => funcao);
    expect(chamam.sort()).toEqual(["cardapio_publico", "criar_pedido_delivery", "delivery_abertura"]);
  });

  it("a última vaga é contada dentro da fila da loja, depois do freio de cada pessoa e antes de gravar", () => {
    const fila = PEDIDO.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || v_tenant::text, 0));");
    const freio = PEDIDO.indexOf("PERFORM public.delivery_freio_do_agendado(v_tenant, v_dispositivo_hash)");
    const conta = PEDIDO.indexOf("p.agendado_para = v_agendado_para AND p.status <> 'cancelado') >= v_cfg.agendar_limite");
    expect(fila).toBeGreaterThan(0);
    expect(freio).toBeGreaterThan(fila);
    expect(conta).toBeGreaterThan(freio);
    expect(conta).toBeLessThan(PEDIDO.indexOf("INSERT INTO"));
  });

  it("o cardápio conta como o pedido, e não diz quantos são", () => {
    const S = enxuto(vigente("delivery_separar_lotados"));
    expect(S).toContain("p.tenant_id = p_tenant AND p.agendado_para > now() AND p.status <> 'cancelado' GROUP BY p.agendado_para HAVING count(*) >= p_limite");
    expect([...S.matchAll(/count\(/g)]).toHaveLength(1);
    expect([...S.matchAll(/jsonb_build_object\('(\w+)', \w+, '(\w+)', \w+\)/g)].map((x) => [x[1], x[2]])).toEqual([["dia", "horas"], ["dia", "horas"]]);
  });

  it("a lista do que dá para marcar continua na chave que a vitrine antiga lê", () => {
    expect(enxuto(vigente("delivery_separar_lotados"))).toMatch(/'janelas', \(SELECT [^;]*FROM dias WHERE NOT lotado\), 'lotados', \(SELECT [^;]*FROM dias WHERE lotado\)/);
  });
});
