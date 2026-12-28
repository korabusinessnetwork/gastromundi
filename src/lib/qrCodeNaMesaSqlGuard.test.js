// Guarda da 20270421 (rodada 301): o QR Code na mesa abre funções para visitante.
//
// Não há Postgres no CI: aqui se confere o TEXTO, na última definição de cada função. O
// comportamento está provado em scripts/cenarios-banco/181-qr-code-na-mesa.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";

const NOME = "20270421_qr_code_na_mesa";
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "").replace(/--.*$/gm, "");
const SQL_INTEIRO = readFileSync(join(MIGRATIONS_DIR, `${NOME}.sql`), "utf8");
const SQL = ler(`${NOME}.sql`);
const DAQUI_EM_DIANTE = migracoes().filter((f) => f >= `${NOME}.sql`).map(ler).join("\n");
const TABELAS = ["mesa_qr_config", "mesa_qr_codigos", "mesa_qr_origens", "chamados_da_mesa"];
const DO_VISITANTE = ["mesa_publica", "mesa_situacao", "mesa_chamar"];
// O pedido pela mesa (20270501) abriu mais duas; a guarda delas é a pedidoDaMesaSqlGuard.
const DO_PEDIDO = ["mesa_pedir", "mesa_meus_pedidos"];

/** O corpo da função na ÚLTIMA migration que a define. */
function corpoVigente(nome) {
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const sql = ler(migracoes().filter((f) => ler(f).includes(marca)).at(-1));
  const inicio = sql.lastIndexOf(marca);
  return sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}
const gravacoes = (corpo) => [...new Set([...corpo.matchAll(/(?:UPDATE|INSERT INTO|DELETE FROM)\s+public\.(\w+)/g)].map((m) => m[1]))].sort();

describe("as tabelas", () => {
  it("a migration existe e termina avisando o vigia", () => {
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it.each(TABELAS)("%s nasce com RLS e a RESTRICTIVE do estabelecimento", (t) => {
    expect(SQL).toMatch(new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY;`));
    expect(SQL).toMatch(new RegExp(`${t}_tenant_isolation ON public\\.${t} AS RESTRICTIVE FOR ALL\\s+USING \\(tenant_id = public\\.tenant_atual_id\\(\\)\\)\\s+WITH CHECK \\(tenant_id = public\\.tenant_atual_id\\(\\)\\);`));
  });

  it("ninguém grava pelo app, o visitante não lê nenhuma, e o código da mesa nem a equipe lê", () => {
    expect(SQL).toMatch(/REVOKE ALL ON public\.mesa_qr_config, public\.mesa_qr_codigos, public\.mesa_qr_origens, public\.chamados_da_mesa\s+FROM PUBLIC, anon, authenticated, service_role;/);
    const permissoes = [...DAQUI_EM_DIANTE.matchAll(/GRANT ([A-Z, ]+) ON (?:TABLE )?public\.(mesa_qr_\w+|chamados_da_mesa) TO ([^;]+);/g)].map((m) => m.slice(1).join(" "));
    expect(permissoes).toEqual(["SELECT mesa_qr_config authenticated", "SELECT chamados_da_mesa authenticated"]);
    expect(SQL).toMatch(/mesa_qr_config_select_gerencia ON public\.mesa_qr_config FOR SELECT\s+USING \(\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role'\) IN \('gerente', 'admin'\)\);/);
  });

  it("só o chamado vai no tempo real, nas duas formas e na etapa 2; o código e a configuração, nunca", () => {
    expect([...DAQUI_EM_DIANTE.matchAll(/CREATE TRIGGER gm_transmitir [^;]*ON public\.(mesa_qr_\w+|chamados_da_mesa)/g)].map((m) => m[1])).toEqual(["chamados_da_mesa"]);
    expect([...DAQUI_EM_DIANTE.matchAll(/ADD TABLE public\.(mesa_qr_\w+|chamados_da_mesa)/g)].map((m) => m[1])).toEqual(["chamados_da_mesa"]);
    const etapa2 = readFileSync(join(MIGRATIONS_DIR, "../ops/TEMPO_REAL_BROADCAST_ETAPA2.sql"), "utf8");
    expect(etapa2.match(/'chamados_da_mesa'/g)).toHaveLength(2);
  });

  it("um chamado por mesa e motivo: abuso não enche a tabela", () => {
    expect(SQL).toMatch(/CONSTRAINT chamados_da_mesa_um_por_motivo UNIQUE \(tenant_id, mesa, motivo\)/);
    expect(corpoVigente("mesa_chamar")).toMatch(/ON CONFLICT \(tenant_id, mesa, motivo\) DO UPDATE/);
  });
});

describe("o que fica aberto para o visitante", () => {
  it("são só as três funções da página e as duas do pedido, e a página só chama essas", () => {
    const abertas = [...DAQUI_EM_DIANTE.matchAll(/GRANT EXECUTE ON FUNCTION public\.(\w+)\([^)]*\) TO ([^;]*\banon\b[^;]*);/g)].map((m) => m[1]);
    // mesa_publica é recriada na 20270501, com a mesma permissão.
    expect([...new Set(abertas.filter((f) => /mesa|qr|chamado|conta/.test(f)))]).toEqual([...DO_VISITANTE, ...DO_PEDIDO]);
    const dados = readFileSync(join(__dirname, "../features/qrNaMesa/dados/mesaPublica.js"), "utf8");
    expect([...dados.matchAll(/chamarFuncao\("(\w+)"/g)].map((m) => m[1])).toEqual([...DO_VISITANTE, ...DO_PEDIDO]);
    expect(dados).not.toMatch(/\.from\(/);
  });

  it("toda função tem search_path fixo e fecha o que a permissão padrão abriria", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION public.").slice(1);
    expect(blocos.length).toBeGreaterThan(15);
    for (const bloco of blocos) {
      const nome = bloco.slice(0, bloco.indexOf("("));
      expect(bloco.slice(0, bloco.indexOf("AS $$")), nome).toMatch(/SET search_path = public/);
      const revoga = bloco.match(new RegExp(`REVOKE ALL ON FUNCTION public\\.${nome}\\([^)]*\\) FROM ([^;]+);`))?.[1] ?? "";
      expect(revoga, nome).toMatch(/PUBLIC/);
      expect(revoga, nome).toMatch(/service_role/);
      if (!DO_VISITANTE.includes(nome)) expect(revoga, nome).toMatch(/\banon\b/);
    }
  });

  it("as três partem do código, e ele só vale ligado, com o plano e a mensalidade em dia", () => {
    for (const nome of DO_VISITANTE) {
      const corpo = corpoVigente(nome);
      expect(corpo).toMatch(/FROM public\.mesa_do_codigo\(p_codigo\) m/);
      expect(corpo).not.toMatch(/tenant_atual_id|auth\.uid|auth\.jwt/);
      expect(corpo.slice(0, corpo.indexOf(")"))).not.toMatch(/tenant|mesa_numero|slug/);
    }
    const porta = corpoVigente("mesa_do_codigo");
    expect(porta).toMatch(/AND c\.ligado/);
    expect(porta).toMatch(/WHERE q\.codigo = p_codigo/);
    expect(porta).toMatch(/public\.tenant_tem_modulo\(q\.tenant_id, 'mesas_comandas'\) IS TRUE/);
    expect(porta).toMatch(/public\.assinatura_ativa\(q\.tenant_id\) IS TRUE/);
  });

  it("a resposta tem só estas chaves: nada de id, loja, custo, estoque, comanda, total ou nome de gente", () => {
    // Os nomes dentro de cada jsonb_build_object, que é o que sai para o visitante.
    const chaves = (nome) => {
      const corpo = corpoVigente(nome);
      const partes = corpo.split("jsonb_build_object(").slice(1);
      return [...new Set(partes.flatMap((p) => [...p.slice(0, p.search(/ORDER BY|\bFROM\b|;/)).matchAll(/'(\w+)',\s/g)].map((m) => m[1])))];
    };
    expect(chaves("cardapio_do_salao")).toEqual(["nome", "preco", "categoria", "foto_url", "descricao", "acabou", "inclui"]);
    expect(chaves("itens_do_salao")).toEqual(["nome", "qtd"]); // o que vem no combo
    expect(chaves("mesa_publica")).toEqual(["nome", "tema", "mesa", "itens", "situacao"]);
    expect(chaves("situacao_da_mesa")).toEqual(["estado", "hora", "de_novo_em", "atendendo"]);
    expect(chaves("mesa_chamar").sort()).toEqual(["avisado", "muitos", "resultado", "sem_pedido", "situacao"]);
    expect(chaves("mesa_situacao")).toEqual([]);
    for (const nome of ["cardapio_do_salao", "itens_do_salao"]) expect(corpoVigente(nome)).not.toMatch(/public\.estoque|unidades_compra|codigo_barras|preco_customizado|custo/);
  });

  it("o cardápio é o do salão: ligado, com preço, fora das internas e nas categorias escolhidas", () => {
    // Desde a 20270501 o corpo mora em itens_do_salao, de onde o cardápio lê.
    const corpo = corpoVigente("itens_do_salao");
    expect(corpoVigente("cardapio_do_salao")).toMatch(/FROM public\.itens_do_salao\(p_tenant, p_categorias\) i;/);
    expect(corpo).toMatch(/AND p\.active\s+AND p\.price > 0\s+AND NOT public\.categoria_interna\(p\.category\)/);
    expect(corpo).toMatch(/WHERE p_categorias IS NULL OR i\.categoria = ANY \(p_categorias\)/);
    expect(corpoVigente("mesa_publica")).toMatch(/public\.cardapio_do_salao\(m\.tenant_id, c\.categorias\)/);
    expect(corpo).toMatch(/public\.produto_acabou\(p\.id, p_tenant\)/);
  });

  it("chamar tem freio: caixa aberto, um aberto por mesa, intervalo e limite por origem antes de gravar", () => {
    const corpo = corpoVigente("mesa_chamar");
    const ordem = ["mesa_do_codigo(p_codigo)", "pg_advisory_xact_lock", "'atendendo'", "'ja_avisado'", "'aguarde'", "mesa_qr_origem_liberada(", "registrar_pedido_de_conta(", "INSERT INTO public.chamados_da_mesa"].map((t) => corpo.indexOf(t));
    expect(ordem.every((p) => p > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(corpoVigente("mesa_qr_origem_liberada")).toMatch(/public\.delivery_origem_do_freio\(\)/);
    expect(corpoVigente("situacao_da_mesa")).toMatch(/interval '2 minutes'/);
  });

  it("o chamado sem resposta se solta em cinco minutos, renova a mesma linha e passa pelo limite", () => {
    expect(corpoVigente("situacao_da_mesa")).toMatch(/WHEN ch\.atendido_em IS NULL THEN ch\.chamado_em \+ interval '5 minutes'/);
    const corpo = corpoVigente("mesa_chamar");
    expect(corpo).toMatch(/v_insiste := COALESCE\(v_situacao #>> ARRAY\[p_motivo, 'estado'\] = 'esperando', false\);/);
    expect(corpo).toMatch(/ELSIF v_insiste AND v_situacao #> ARRAY\[p_motivo, 'de_novo_em'\] <> '0'::jsonb THEN\s+v_resultado := 'ja_avisado'/);
    expect(corpo).toMatch(/SET vez = ch\.vez \+ 1, chamado_em = now\(\), atendido_em = NULL/);
  });

  it("quem insiste não perde o lugar na fila: a espera só recomeça num chamado novo, e a equipe a recebe", () => {
    expect(corpoVigente("mesa_chamar")).toMatch(/esperando_desde = CASE WHEN v_insiste THEN ch\.esperando_desde ELSE now\(\) END;/);
    expect(corpoVigente("atender_chamado_da_mesa")).toMatch(/'esperando_desde', v_chamado\.esperando_desde/);
  });

  it("chamado vencido não sai do banco: o aparelho com o relógio errado não precisa adivinhar", () => {
    expect(SQL).toMatch(/chamados_da_mesa_select_auth ON public\.chamados_da_mesa FOR SELECT\s+USING \(auth\.role\(\) = 'authenticated' AND chamado_em > now\(\) - interval '2 hours'\);/);
  });
});

describe("a conta e a venda", () => {
  it("a comanda só é escolhida quando há uma, sem dúvida, e o pedido sai como do cliente", () => {
    const corpo = corpoVigente("mesa_chamar");
    expect(corpo).toMatch(/CASE WHEN count\(\*\) = 1 AND bool_and\(cm\.certa\) THEN min\(cm\.comanda_id\) END/);
    expect(corpo).toMatch(/public\.registrar_pedido_de_conta\(v_mesa\.tenant_id, v_comanda, 'cliente', 'O cliente', NULL\)/);
  });

  it("o chamado de conta é das comandas de quem pediu, e insistir renova ele em vez de abrir um pedido ao lado", () => {
    const situacao = corpoVigente("situacao_da_mesa");
    expect(situacao).toMatch(/WITH da_mesa AS \(SELECT \* FROM public\.comandas_da_mesa\(p_tenant, p_mesa\)\)/);
    expect(situacao).toMatch(/ch\.motivo <> 'conta' OR EXISTS \(SELECT 1 FROM da_mesa cm WHERE ch\.comandas \? cm\.comanda_id\)/);
    const corpo = corpoVigente("mesa_chamar");
    expect(corpo).toMatch(/v_resultado := 'sem_pedido';\s+ELSIF v_insiste THEN\s+v_comanda := NULL;/);
    expect(corpo).toMatch(/comandas = EXCLUDED\.comandas/);
  });

  it("o pedido de uma comanda não responde pelas outras: só vale para a mesa quando nenhuma falta", () => {
    const situacao = corpoVigente("situacao_da_mesa");
    expect(situacao).toMatch(/JOIN public\.pedidos_de_conta pc ON pc\.id = cm\.pedido_id\s+WHERE NOT EXISTS \(SELECT 1 FROM da_mesa falta WHERE falta\.pedido_id IS NULL\)/);
    expect(situacao).toMatch(/ORDER BY s\.motivo, \(s\.estado = 'esperando'\) DESC, \(s\.solta_em IS NOT NULL\) DESC, s\.quando DESC/);
    // A cancelada pela equipe só conta quando não há outra comanda na mesa que valha.
    expect(corpoVigente("comandas_da_mesa")).toMatch(/CASE WHEN pedido\.desfecho = 'cancelado'\s+AND bool_or\(pedido\.desfecho IS DISTINCT FROM 'cancelado'\) OVER \(\) THEN NULL\s+ELSE pedido\.id END/);
    expect(corpoVigente("mesa_chamar")).toMatch(/COALESCE\(jsonb_agg\(cm\.comanda_id\) FILTER \(WHERE cm\.pedido_id IS NULL\), jsonb_agg\(cm\.comanda_id\)\)/);
    expect(corpoVigente("comandas_da_mesa")).toMatch(/WHERE d\.certa\s+AND pc\.tenant_id = p_tenant\s+AND pc\.comanda_id = d\.id\s+AND \(pc\.encerrado_em IS NULL\s+OR \(pc\.encerrado_em > now\(\) - interval '10 minutes'\s+AND \(pc\.desfecho = 'entregue' OR \(pc\.desfecho = 'cancelado' AND pc\.origem = 'cliente'\)\)\)\)/);
  });

  it("nada daqui grava, trava ou se pendura na comanda", () => {
    expect(SQL).not.toMatch(/(UPDATE|INSERT INTO|DELETE FROM|ALTER TABLE)\s+(ONLY\s+)?public\.(pending|sales|vendas|venda_itens|venda_pagamentos)\b/);
    expect(SQL).not.toMatch(/REFERENCES public\.pending/);
    expect(SQL).not.toMatch(/CREATE TRIGGER \w+[^;]*ON public\.(pending|mesas)\b/);
    expect(corpoVigente("comandas_da_mesa")).not.toMatch(/FOR (NO KEY )?(UPDATE|SHARE)/);
    expect(gravacoes(corpoVigente("mesa_chamar"))).toEqual(["chamados_da_mesa"]);
    expect(gravacoes(corpoVigente("mesa_qr_origem_liberada"))).toEqual(["mesa_qr_origens"]);
    expect(gravacoes(corpoVigente("atender_chamado_da_mesa"))).toEqual(["chamados_da_mesa"]);
  });
});

describe("a equipe e a gestão", () => {
  it("atender confere quem é, a loja e a vez que a pessoa viu", () => {
    const corpo = corpoVigente("atender_chamado_da_mesa");
    expect(corpo.indexOf("public.conta_quem_pede()")).toBeGreaterThan(0);
    expect(corpo.indexOf("public.conta_quem_pede()")).toBeLessThan(corpo.indexOf("UPDATE public.chamados_da_mesa"));
    expect(corpo).toMatch(/WHERE c\.id = p_id\s+AND c\.tenant_id = v_tenant\s+AND c\.vez = p_vez\s+AND c\.atendido_em IS NULL/);
    expect(corpo).toMatch(/WHERE c\.id = p_id\s+AND c\.tenant_id = v_tenant;/);
  });

  it("configurar, ver os códigos, trocar e a prévia começam pela conferência da gestão ativa", () => {
    for (const nome of ["salvar_qr_da_mesa", "previa_do_cardapio_da_mesa", "codigos_das_mesas", "trocar_codigo_da_mesa"]) {
      const corpo = corpoVigente(nome);
      const inicio = corpo.slice(corpo.indexOf("\nBEGIN") + 6).trim();
      expect(inicio, nome).toMatch(/^(PERFORM public\.qr_da_mesa_quem_configura\(true\)|v_quem := public\.qr_da_mesa_quem_configura\(p_ligado\));/);
      expect(corpo, nome).toMatch(/public\.tenant_atual_id\(\)/);
    }
    const quem = corpoVigente("qr_da_mesa_quem_configura");
    expect(quem).toMatch(/OR public\.gestao_ativa_no_cadastro\(\) IS NOT TRUE THEN/);
    expect(quem).toMatch(/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN/);
    expect(quem).toMatch(/IF p_exige_plano IS NOT FALSE AND public\.tenant_tem_modulo\(v_tenant, 'mesas_comandas'\) IS NOT TRUE THEN/);
  });

  it("o código da mesa vem do gerador criptográfico, com 128 bits", () => {
    expect(corpoVigente("novo_codigo_de_mesa")).toMatch(/extensions\.gen_random_bytes\(16\)/);
  });

  it("gravar em mesas exige a gestão ativa agora: excluir a mesa mata o QR Code impresso", () => {
    const quem = "\\(public\\.gestao_ativa_no_cadastro\\(\\) OR public\\.is_super_admin\\(\\) IS TRUE\\)";
    const regras = { insert: `WITH CHECK ${quem}`, update: `USING ${quem}\\s+WITH CHECK ${quem}`, delete: `USING ${quem}` };
    for (const [comando, regra] of Object.entries(regras)) {
      const nome = `mesas_${comando}_so_gestao_ativa ON public\\.mesas`;
      expect(SQL, comando).toMatch(new RegExp(`DROP POLICY IF EXISTS ${nome};\\s+CREATE POLICY ${nome} AS RESTRICTIVE FOR ${comando.toUpperCase()}\\s+${regra};`));
    }
    // A leitura continua de todos os cargos, e ninguém tira as travas depois.
    expect([...DAQUI_EM_DIANTE.matchAll(/(?:CREATE|DROP|ALTER) POLICY (?:IF EXISTS )?"?(\w+)"?\s+ON (?:public\.)?mesas\b/g)].map((m) => m[1]))
      .toEqual(["insert", "update", "delete"].flatMap((c) => Array(2).fill(`mesas_${c}_so_gestao_ativa`)));
    // Espera curta: quem abre o mapa de mesas espera junto com a migration.
    const trava = SQL.slice(SQL.indexOf("DO $travas$"), SQL.indexOf("$travas$;"));
    expect(trava).toMatch(/set_config\('lock_timeout', '500ms', true\);\s+LOCK TABLE public\.mesas IN ACCESS EXCLUSIVE MODE;/);
    expect(trava).toMatch(/set_config\('lock_timeout', v_espera, true\);\s+END;\s*$/);
  });
});
