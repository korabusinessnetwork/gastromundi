// Guarda da 20270501 (rodada 320): o visitante manda pedido pela página da mesa, e nada
// dele chega à comanda sem alguém da equipe lançar.
//
// Não há Postgres no CI: aqui se confere o TEXTO, na última definição de cada função. O
// comportamento está provado em scripts/cenarios-banco/190-pedido-da-mesa.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";

const NOME = "20270501_pedido_da_mesa";
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "").replace(/--.*$/gm, "");
const SQL_INTEIRO = readFileSync(join(MIGRATIONS_DIR, `${NOME}.sql`), "utf8");
const SQL = ler(`${NOME}.sql`);
const DAQUI_EM_DIANTE = migracoes().filter((f) => f >= `${NOME}.sql`).map(ler).join("\n");
const DO_VISITANTE = ["mesa_pedir", "mesa_meus_pedidos"];
const DA_EQUIPE = ["pegar_pedido_da_mesa", "recusar_pedido_da_mesa", "anotar_pedido_da_mesa"];

const corpoEm = (sql, nome) => {
  const inicio = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
};
/** O corpo da função na ÚLTIMA migration que a define. */
const corpoVigente = (nome) => corpoEm(ler(migracoes().filter((f) => corpoEm(ler(f), nome)).at(-1)), nome);
const gravacoes = (corpo) => [...new Set([...corpo.matchAll(/(?:UPDATE|INSERT INTO|DELETE FROM)\s+public\.(\w+)/g)].map((m) => m[1]))].sort();
const semEspaco = (texto) => texto.replace(/\s+/g, " ").trim();
const chaves = (nome) => [...new Set([...corpoVigente(nome).matchAll(/'(\w+)',\s/g)].map((m) => m[1]))];

describe("a tabela", () => {
  it("a migration existe, termina avisando o vigia e nasce com RLS e as duas RESTRICTIVE", () => {
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(SQL).toMatch(/ALTER TABLE public\.pedidos_da_mesa ENABLE ROW LEVEL SECURITY;/);
    expect(SQL).toMatch(/pedidos_da_mesa_tenant_isolation ON public\.pedidos_da_mesa AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = public\.tenant_atual_id\(\)\)\s+WITH CHECK \(tenant_id = public\.tenant_atual_id\(\)\);/);
    expect(SQL).toMatch(/pedidos_da_mesa_assinatura ON public\.pedidos_da_mesa AS RESTRICTIVE FOR ALL\s+USING \(public\.assinatura_atual_ativa\(\)\)\s+WITH CHECK \(public\.assinatura_atual_ativa\(\)\);/);
    expect(SQL).toMatch(/pedidos_da_mesa_select_auth ON public\.pedidos_da_mesa FOR SELECT\s+USING \(auth\.role\(\) = 'authenticated' AND enviado_em > now\(\) - interval '2 hours'\);/);
  });

  it("ninguém grava pelo app, e o visitante não lê", () => {
    expect(SQL).toMatch(/REVOKE ALL ON public\.pedidos_da_mesa FROM PUBLIC, anon, authenticated, service_role;/);
    expect([...DAQUI_EM_DIANTE.matchAll(/GRANT ([A-Z, ]+) ON (?:TABLE )?public\.pedidos_da_mesa TO ([^;]+);/g)].map((m) => m.slice(1).join(" "))).toEqual(["SELECT authenticated"]);
  });

  it("vai no tempo real nas duas formas e na etapa 2, e a chave é só o id", () => {
    expect(SQL).toMatch(/CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public\.pedidos_da_mesa/);
    expect(SQL).toMatch(/ADD TABLE public\.pedidos_da_mesa;/);
    expect(SQL).toMatch(/id\s+uuid\s+PRIMARY KEY DEFAULT gen_random_uuid\(\)/);
    expect(readFileSync(join(MIGRATIONS_DIR, "../ops/TEMPO_REAL_BROADCAST_ETAPA2.sql"), "utf8").match(/'pedidos_da_mesa'/g)).toHaveLength(2);
  });

  it("a chave do dono nasce desligada", () => {
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS aceita_pedidos boolean NOT NULL DEFAULT false;/);
  });
});

describe("o cardápio é um só", () => {
  it("itens_do_salao é o corpo que era da cardapio_do_salao, linha a linha, só com os dois ids a mais", () => {
    const antes = corpoEm(ler("20270421_qr_code_na_mesa.sql"), "cardapio_do_salao");
    const miolo = (corpo) => semEspaco(corpo.slice(corpo.indexOf("FROM ("), corpo.lastIndexOf(";")));
    const agora = corpoVigente("itens_do_salao").replace("p.id AS produto_id, NULL::uuid AS combo_id,", "").replace("NULL::bigint, cb.id,", "");
    expect(miolo(agora)).toBe(miolo(antes));
  });

  it("a resposta de quem não pode pedir continua a mesma: as mesmas chaves, na mesma ordem", () => {
    const antes = corpoEm(ler("20270421_qr_code_na_mesa.sql"), "cardapio_do_salao");
    const ate = (corpo) => semEspaco(corpo.slice(corpo.indexOf("SELECT COALESCE"), corpo.indexOf("'[]'::jsonb)") + 12));
    expect(ate(corpoVigente("cardapio_do_salao"))).toBe(ate(antes));
    expect(corpoVigente("mesa_publica")).toMatch(/CASE WHEN c\.aceita_pedidos THEN public\.cardapio_para_pedir\(m\.tenant_id, c\.categorias\)\s+ELSE public\.cardapio_do_salao\(m\.tenant_id, c\.categorias\) END/);
    expect(corpoVigente("mesa_publica")).toMatch(/\|\| CASE WHEN c\.aceita_pedidos THEN '\{"pede": true\}'::jsonb ELSE '\{\}'::jsonb END/);
  });

  it("o que se pode pedir é o que está à vista: o pedido é conferido na mesma lista, e o que acabou não tem referência", () => {
    expect(corpoVigente("mesa_pedir")).toMatch(/FROM public\.itens_do_salao\(v_mesa\.tenant_id, v_config\.categorias\) i\s+WHERE NOT i\.acabou\) s ON s\.ref = x\.e ->> 'ref'/);
    expect(corpoVigente("cardapio_para_pedir")).toMatch(/'ref',\s+CASE WHEN NOT i\.acabou THEN public\.ref_do_item\(i\.produto_id, i\.combo_id\) END/);
  });
});

describe("o que fica aberto para o visitante", () => {
  it("toda função fecha o que a permissão padrão abriria, e só as da página ficam para ele", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION public.").slice(1);
    expect(blocos.length).toBeGreaterThan(18);
    for (const bloco of blocos) {
      const nome = bloco.slice(0, bloco.indexOf("("));
      expect(bloco.slice(0, bloco.indexOf("AS $$")), nome).toMatch(/SET search_path = public/);
      const revoga = SQL.match(new RegExp(`REVOKE ALL ON FUNCTION public\\.${nome}\\([^)]*\\) FROM ([^;]+);`))?.[1] ?? "";
      expect(revoga, nome).toMatch(/PUBLIC/);
      expect(revoga, nome).toMatch(/service_role/);
      if (![...DO_VISITANTE, "mesa_publica"].includes(nome)) expect(revoga, nome).toMatch(/\banon\b/);
      if (![...DO_VISITANTE, ...DA_EQUIPE, "mesa_publica", "salvar_pedido_pela_mesa"].includes(nome)) expect(revoga, nome).toMatch(/\bauthenticated\b/);
    }
  });

  it("as duas partem do código, e nunca do login de quem está no aparelho", () => {
    for (const nome of DO_VISITANTE) {
      expect(corpoVigente(nome)).toMatch(/FROM public\.mesa_do_codigo\(p_codigo\) m;\s+IF NOT FOUND THEN\s+RETURN NULL;/);
      expect(corpoVigente(nome)).not.toMatch(/tenant_atual_id|auth\.uid|auth\.jwt/);
    }
  });

  it("a resposta tem só estas chaves: nada de id, comanda, nome de gente ou pedido de outro aparelho", () => {
    // `ref` é a que o próprio celular mandou, a do cardápio à vista: diz o que já foi e não pode ir de novo.
    expect(chaves("pedidos_do_aparelho")).toEqual(["envio", "estado", "hora", "itens", "ref", "nome", "qtd", "preco", "obs"]);
    expect(corpoVigente("pedidos_do_aparelho")).toMatch(/'ref', public\.ref_do_item\(/);
    expect(corpoVigente("mesa_pedir")).toMatch(/RETURN jsonb_build_object\('resultado', v_resultado,\s+'fora',\s+COALESCE\(v_fora, '\[\]'::jsonb\),\s+'pedidos',\s+public\.pedidos_do_aparelho\(v_mesa\.tenant_id, v_mesa\.mesa, v_aparelho\)\);/);
    expect(corpoVigente("mesa_meus_pedidos")).toMatch(/RETURN public\.pedidos_do_aparelho\(v_mesa\.tenant_id, v_mesa\.mesa, v_aparelho\);/);
    expect(corpoVigente("pedidos_do_aparelho")).toMatch(/WHERE p\.tenant_id = p_tenant\s+AND p\.mesa = p_mesa\s+AND p\.aparelho = p_aparelho/);
  });

  it("do que o celular manda, só entram a referência, a quantidade e a observação limpa: nome e preço são do banco", () => {
    const corpo = corpoVigente("mesa_pedir");
    expect([...new Set([...corpo.matchAll(/(?:\be|x\.e) ->>? '(\w+)'/g)].map((m) => m[1]))].sort()).toEqual(["obs", "qtd", "ref"]);
    expect(corpo).toMatch(/'nome', s\.nome, 'preco', s\.preco/);
    expect(corpo).toMatch(/'obs', public\.texto_do_cliente\(x\.e ->> 'obs'\)/);
  });

  it("mandar tem freio, na ordem: formato, trava da mesa, repetido, chave do dono, caixa, item à venda, limites, gravar", () => {
    const corpo = corpoVigente("mesa_pedir");
    const ordem = ["mesa_do_codigo(p_codigo)", "impressao_do_aparelho(", "jsonb_array_length(p_itens) NOT BETWEEN 1 AND 20", "travar_pedidos_da_mesa(", "anotar_pedidos_lancados(", "'ja_recebido'", "'desligado'", "'fechado'",
      "itens_do_salao(", "'mudou'", ">= 8", "pedido_da_mesa_origem_liberada(", "'espere'", "INSERT INTO public.pedidos_da_mesa"].map((t) => corpo.indexOf(t));
    expect(ordem.every((p) => p > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(corpo).toMatch(/p\.aparelho = v_aparelho AND p\.envio = p_envio\) THEN\s+v_resultado := 'ja_recebido';/);
    expect(corpo).toMatch(/c\.key = 'caixa_aberto'\s+AND c\.value IN \('true'::jsonb, '"true"'::jsonb\)\) THEN\s+v_resultado := 'fechado';/);
    expect(corpo).toMatch(/p\.situacao = 'aberto'\s+AND p\.enviado_em > now\(\) - interval '2 hours'\) >= 8\s+OR NOT public\.pedido_da_mesa_origem_liberada/);
    // O limite da mesa e o da origem não se distinguem na resposta.
    expect(corpo.match(/v_resultado := 'espere'/g)).toHaveLength(1);
    expect(SQL).toMatch(/CONSTRAINT pedidos_da_mesa_um_por_envio UNIQUE \(tenant_id, mesa, aparelho, envio\)/);
  });

  it("o que se acumula na mesa não pesa: cada chamada só procura nas comandas a marca dos pedidos que diz", () => {
    const lista = (nome) => semEspaco(corpoVigente(nome).match(/anotar_pedidos_lancados\(([\s\S]+?)\);/)[1]);
    expect(corpoVigente("anotar_pedidos_lancados")).toMatch(/WHERE x\.id = ANY \(p_ids\)\s+AND x\.tenant_id = p_tenant\s+AND x\.situacao <> 'anotado'\s+AND public\.comanda_do_pedido_da_mesa\(/);
    // Os que contam no limite, no mesmo prazo dele.
    expect(lista("mesa_pedir")).toMatch(/p\.mesa = v_mesa\.mesa AND p\.situacao = 'aberto' AND p\.enviado_em > now\(\) - interval '2 hours'\)$/);
    // Os deste aparelho, no mesmo prazo da resposta.
    expect(lista("mesa_meus_pedidos")).toMatch(/p\.aparelho = v_aparelho AND p\.situacao <> 'anotado' AND p\.enviado_em > now\(\) - interval '6 hours'\)$/);
    expect(corpoVigente("pedidos_do_aparelho")).toMatch(/p\.enviado_em > now\(\) - interval '6 hours'/);
    // E a equipe, só o que ela tocou.
    for (const nome of ["pedido_da_mesa_da_equipe", "anotar_pedido_da_mesa"]) expect(lista(nome), nome).toMatch(/, ARRAY\[p_id\]$/);
  });

  it("só trava a mesa quem decide: a página do cliente, que consulta a toda hora, não segura a equipe", () => {
    const travam = ["mesa_pedir", "mesa_meus_pedidos", "pedido_da_mesa_da_equipe", "anotar_pedidos_lancados", "anotar_pedido_da_mesa"].filter((nome) => /travar_pedidos_da_mesa\(/.test(corpoVigente(nome)));
    expect(travam).toEqual(["mesa_pedir", "pedido_da_mesa_da_equipe"]);
    // Sem a trava, a linha a mudar é travada sempre na mesma ordem, e o já anotado não muda de novo.
    expect(corpoVigente("anotar_pedidos_lancados")).toMatch(/ORDER BY x\.id\s+FOR UPDATE\);/);
  });

  it("a tabela não cresce sem limite", () => {
    expect(corpoVigente("mesa_pedir")).toMatch(/DELETE FROM public\.pedidos_da_mesa p[\s\S]+x\.tenant_id = v_mesa\.tenant_id AND x\.enviado_em < now\(\) - interval '3 days'/);
  });
});

describe("a equipe e a comanda", () => {
  it("nada daqui grava, trava ou se pendura na comanda nem na venda", () => {
    expect(SQL).not.toMatch(/(UPDATE|INSERT INTO|DELETE FROM|ALTER TABLE)\s+(ONLY\s+)?public\.(pending|sales|vendas|venda_itens|venda_pagamentos|comandas_arquivadas)\b/);
    expect(SQL).not.toMatch(/REFERENCES public\.pending/);
    expect([...DAQUI_EM_DIANTE.matchAll(/CREATE TRIGGER \w+[^;]*ON public\.(\w+)\s+FOR EACH[^;]*;/g)].filter((m) => /pedidos?_da_mesa/.test(m[0])).map((m) => m[1])).toEqual(["pedidos_da_mesa"]);
    expect(corpoVigente("comanda_do_pedido_da_mesa")).not.toMatch(/FOR (NO KEY )?(UPDATE|SHARE)/);
    expect(gravacoes(corpoVigente("mesa_pedir"))).toEqual(["pedidos_da_mesa"]);
    for (const nome of ["pegar_pedido_da_mesa", "recusar_pedido_da_mesa", "anotar_pedidos_lancados"]) expect(gravacoes(corpoVigente(nome)), nome).toEqual(["pedidos_da_mesa"]);
  });

  it("anotado é o que tem a marca numa comanda da loja, aberta ou arquivada, e o app usa o mesmo nome de campo", () => {
    const corpo = corpoVigente("comanda_do_pedido_da_mesa");
    expect(corpo.match(/tenant_id = p_tenant/g)).toHaveLength(2);
    expect(corpo).toMatch(/a\.arquivada_em >= p_enviado_em/);
    expect(corpo.match(/@> jsonb_build_array\(jsonb_build_object\('pedidoDaMesa', p_id\)\)/g)).toHaveLength(2);
    expect(readFileSync(join(__dirname, "../features/qrNaMesa/regras/pedidoDaMesa.js"), "utf8")).toMatch(/pedidoDaMesa: id, _key/);
  });

  it("as três da equipe conferem quem é antes de tudo, e só alcançam a loja do login", () => {
    for (const nome of DA_EQUIPE) {
      const corpo = corpoVigente(nome);
      expect(corpo.slice(corpo.indexOf("\nBEGIN") + 6).trim(), nome).toMatch(/^(SELECT q\.id, q\.nome INTO v_quem FROM|PERFORM) public\.conta_quem_pede\(\)/);
    }
    expect(corpoVigente("pedido_da_mesa_da_equipe")).toMatch(/v_tenant uuid := public\.tenant_atual_id\(\);/);
    expect(corpoVigente("pedido_da_mesa_da_equipe").match(/WHERE p\.id = p_id AND p\.tenant_id = v_tenant/g)).toHaveLength(2);
    expect(corpoVigente("anotar_pedido_da_mesa")).toMatch(/WHERE p\.id = p_id AND p\.tenant_id = public\.tenant_atual_id\(\);/);
  });

  it("um aparelho de cada vez: por um minuto ninguém toma o lugar, nem recusa", () => {
    expect(corpoVigente("pegar_pedido_da_mesa")).toMatch(/IF NOT v_meu AND v_pedido\.pego_em > now\(\) - interval '1 minute' THEN\s+RETURN public\.resposta_do_pedido_da_mesa\('com_outro', v_pedido\);/);
    expect(corpoVigente("recusar_pedido_da_mesa")).toMatch(/IF v_pedido\.pego_aparelho <> p_aparelho AND v_pedido\.pego_em > now\(\) - interval '1 minute' THEN\s+RETURN public\.resposta_do_pedido_da_mesa\('com_outro', v_pedido\);/);
    // Ler e gravar com a mesa travada, na ordem: a trava, passar a limpo, e só então ler.
    const equipe = corpoVigente("pedido_da_mesa_da_equipe");
    const ordem = ["travar_pedidos_da_mesa(", "anotar_pedidos_lancados(", "SELECT p.* INTO v_pedido"].map((t) => equipe.indexOf(t));
    expect(ordem.every((p) => p > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });

  it("a chave do dono passa pela conferência da gestão ativa, e não mexe nas categorias nem no QR Code", () => {
    const corpo = corpoVigente("salvar_pedido_pela_mesa");
    expect(corpo.slice(corpo.indexOf("\nBEGIN") + 6).trim()).toMatch(/^v_quem := public\.qr_da_mesa_quem_configura\(p_ligado\);/);
    expect(corpo).toMatch(/SET aceita_pedidos = EXCLUDED\.aceita_pedidos, atualizado_em = now\(\), atualizado_por = EXCLUDED\.atualizado_por;/);
  });
});
