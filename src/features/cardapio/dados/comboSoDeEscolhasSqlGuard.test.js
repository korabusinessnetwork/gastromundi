import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { RECUSAS_DO_COMBO, RECUSA_ABA_ANTIGA } from "../regras/composicaoDoCombo";

/**
 * Guarda da `salvar_combo` da rodada 296 (g11 do QA de 24/12/2026).
 *
 * O que a migration promete, e que só o texto dela prova aqui (o cenário de
 * banco 171 prova rodando):
 * - o combo, a composição e as escolhas gravam na mesma transação, então não
 *   existe mais a janela em que o combo fica salvo sem composição e sem grupo;
 * - o banco recusa exatamente o que a tela recusa, com a mesma frase;
 * - a aba aberta antes do deploy (que chama com sete parâmetros) continua
 *   achando a função, e recebe uma recusa clara no combo só de escolhas;
 * - nada de privilégio novo: SECURITY INVOKER, como a 20261123.
 */

const RAIZ = process.cwd();
const ARQUIVO = join(RAIZ, "supabase/migrations/20270413_combo_so_de_escolhas.sql");
const SQL = existsSync(ARQUIVO) ? readFileSync(ARQUIVO, "utf8") : "";
const SEM_COMENTARIO = SQL.replace(/--.*$/gm, "");
const INICIO = SEM_COMENTARIO.indexOf("CREATE OR REPLACE FUNCTION public.salvar_combo");
const CORPO = INICIO < 0 ? "" : SEM_COMENTARIO.slice(INICIO, SEM_COMENTARIO.indexOf("$$;", INICIO));
const ANTIGA = "public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb)";
const NOVA = "public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)";

describe("salvar_combo, migration 20270413 (combo só de escolhas)", () => {
  it("a migration existe", () => {
    expect(existsSync(ARQUIVO)).toBe(true);
    expect(CORPO).not.toBe("");
  });

  it("a assinatura de sete parâmetros sai antes, e a nova recebe os grupos com padrão nulo (a aba antiga continua chamando)", () => {
    const drop = SEM_COMENTARIO.indexOf(`DROP FUNCTION IF EXISTS ${ANTIGA};`);
    expect(drop).toBeGreaterThan(-1);
    expect(drop).toBeLessThan(INICIO);
    expect(CORPO).toMatch(/p_grupos\s+jsonb\s+DEFAULT\s+NULL\s*\)/);
  });

  it("roda com as permissões de quem chama, nunca como dono", () => {
    expect(CORPO).toMatch(/SECURITY INVOKER/);
    expect(CORPO).not.toMatch(/SECURITY DEFINER/);
    expect(CORPO).toMatch(/SET search_path = public/);
  });

  it("anônimo não executa; autenticado executa", () => {
    expect(SEM_COMENTARIO).toContain(`REVOKE ALL ON FUNCTION ${NOVA} FROM PUBLIC, anon;`);
    expect(SEM_COMENTARIO).toContain(`GRANT EXECUTE ON FUNCTION ${NOVA} TO authenticated;`);
  });

  it("cada recusa da tela é levantada pelo banco com a mesma frase, byte a byte", () => {
    for (const frase of Object.values(RECUSAS_DO_COMBO)) {
      expect(CORPO).toContain(`'${frase.replace(/'/g, "''")}' USING ERRCODE = 'P0001'`);
    }
  });

  // Ajuste da revisão do segundo ajuste: o item negativo puxava o total
  // calculado para zero ou menos, e o banco (como a tela) respondia "Informe o
  // preço do combo.", escondendo o item errado.
  it("o preço dos itens é conferido antes do preço do combo", () => {
    const precoItem = CORPO.indexOf(`'${RECUSAS_DO_COMBO.precoItem}' USING ERRCODE = 'P0001'`);
    const preco = CORPO.indexOf(`'${RECUSAS_DO_COMBO.preco}' USING ERRCODE = 'P0001'`);
    expect(precoItem).toBeGreaterThan(-1);
    expect(preco).toBeGreaterThan(precoItem);
  });

  it("as recusas vêm na mesma ordem na tela e no banco, para o mesmo combo errado dar a mesma frase", () => {
    const regra = readFileSync(join(RAIZ, "src/features/cardapio/regras/composicaoDoCombo.js"), "utf8");
    const inicio = regra.indexOf("export function recusaDoCombo");
    const corpoDaRegra = regra.slice(inicio, regra.indexOf("\n}\n", inicio));
    const naTela = [...corpoDaRegra.matchAll(/RECUSAS_DO_COMBO\.(\w+)/g)].map((m) => m[1]);
    const noBanco = Object.keys(RECUSAS_DO_COMBO)
      .map((chave) => [chave, CORPO.indexOf(`'${RECUSAS_DO_COMBO[chave].replace(/'/g, "''")}' USING ERRCODE`)])
      .sort((a, b) => a[1] - b[1])
      .map(([chave]) => chave);
    // Cada frase uma vez na regra da tela, e todas no banco.
    expect([...naTela].sort()).toEqual(Object.keys(RECUSAS_DO_COMBO).sort());
    expect(noBanco).toEqual(naTela);
  });

  it("a aba antiga, sem os grupos, recebe a frase de recarregar no combo sem nada fixo", () => {
    const semGrupos = CORPO.indexOf("IF p_grupos IS NULL THEN");
    const frase = CORPO.indexOf(`'${RECUSA_ABA_ANTIGA}' USING ERRCODE = 'P0001'`);
    expect(semGrupos).toBeGreaterThan(-1);
    expect(frase).toBeGreaterThan(semGrupos);
  });

  it("o preço é conferido já arredondado ao centavo, como a coluna guarda (ajuste da rodada 296)", () => {
    expect(CORPO).toMatch(/round\(p_preco_total, 2\) <= 0/);
    expect(CORPO).not.toMatch(/OR p_preco_total <= 0/);
  });

  it("todas as recusas acontecem antes de gravar qualquer coisa", () => {
    const primeiraGravacao = CORPO.indexOf("INSERT INTO public.combos");
    const ultimaRecusa = CORPO.lastIndexOf("USING ERRCODE = 'P0001'");
    expect(primeiraGravacao).toBeGreaterThan(-1);
    expect(ultimaRecusa).toBeLessThan(primeiraGravacao);
  });

  it("os grupos são trocados dentro da mesma função, só depois de confirmar que o combo existe", () => {
    const recusaDaEdicao = CORPO.indexOf("IF v_id IS NULL THEN");
    const soComGrupos = CORPO.indexOf("IF p_grupos IS NOT NULL THEN");
    const apagaGrupos = CORPO.indexOf("DELETE FROM public.grupos_escolha WHERE combo_id = v_id");
    const insereGrupo = CORPO.indexOf("INSERT INTO public.grupos_escolha");
    const insereOpcao = CORPO.indexOf("INSERT INTO public.grupo_escolha_itens");
    expect(recusaDaEdicao).toBeGreaterThan(-1);
    expect(soComGrupos).toBeGreaterThan(recusaDaEdicao);
    expect(apagaGrupos).toBeGreaterThan(soComGrupos);
    expect(insereGrupo).toBeGreaterThan(apagaGrupos);
    expect(insereOpcao).toBeGreaterThan(insereGrupo);
  });

  it("o grupo nasce do próprio combo, nunca de um id que veio de fora", () => {
    const insereGrupo = CORPO.slice(CORPO.indexOf("INSERT INTO public.grupos_escolha"));
    expect(insereGrupo).toMatch(/VALUES\s*\(\s*v_id,/);
    expect(insereGrupo).not.toMatch(/->>\s*'(combo_id|produto_id|tenant_id|id)'\s*\)?\s*::\s*uuid/);
  });

  it("cada recusa declara o próprio SQLSTATE", () => {
    const raises = CORPO.match(/RAISE EXCEPTION[^;]+;/g) ?? [];
    expect(raises.length).toBeGreaterThan(0);
    for (const r of raises) expect(r).toMatch(/USING ERRCODE = 'P000[12]'/);
  });

  it("a frase que o teste da tela dubla na edição recusada é a mesma que o banco levanta", () => {
    const teste = readFileSync(join(RAIZ, "src/features/cardapio/desktop/CombosView.test.jsx"), "utf8");
    const dublada = teste.match(/code: "P0002",\s*message: "([^"]+)"/)[1];
    expect(CORPO).toContain(`'${dublada}' USING ERRCODE = 'P0002'`);
  });

  // Ajuste da rodada 296 (B-1 da revisão de segurança): a regra só existia
  // dentro de salvar_combo, e a gravação direta nas tabelas deixava o combo
  // vazio à venda. O cenário 171 (bloco 11) prova rodando.
  describe("o combo não fica vazio por fora da função", () => {
    const INICIO_GATILHO = SEM_COMENTARIO.indexOf("CREATE OR REPLACE FUNCTION public.combo_nao_fica_vazio()");
    const GATILHO = INICIO_GATILHO < 0 ? "" : SEM_COMENTARIO.slice(INICIO_GATILHO, SEM_COMENTARIO.indexOf("$$;", INICIO_GATILHO));
    const TABELAS = ["combos", "combo_produtos", "combo_subprodutos", "grupos_escolha", "grupo_escolha_itens"];

    it("o gatilho levanta as mesmas frases da tela para o combo vazio e para as escolhas que não garantem nada", () => {
      expect(GATILHO).not.toBe("");
      for (const frase of [RECUSAS_DO_COMBO.vazio, RECUSAS_DO_COMBO.escolhaObrigatoria]) {
        expect(GATILHO).toContain(`'${frase}' USING ERRCODE = 'P0001'`);
      }
    });

    it("roda com as permissões de quem gravou e não abre para o visitante", () => {
      expect(GATILHO).toMatch(/SECURITY INVOKER/);
      expect(GATILHO).not.toMatch(/SECURITY DEFINER/);
      expect(GATILHO).toMatch(/SET search_path = public/);
      expect(SEM_COMENTARIO).toContain("REVOKE ALL ON FUNCTION public.combo_nao_fica_vazio() FROM PUBLIC, anon;");
    });

    it("é de restrição e adiado nas cinco tabelas, só na gravação direta, e se recria na reaplicação", () => {
      for (const tabela of TABELAS) {
        const drop = SEM_COMENTARIO.indexOf(`DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public.${tabela};`);
        expect(drop, tabela).toBeGreaterThan(-1);
        const criacao = SEM_COMENTARIO.slice(drop).match(/CREATE CONSTRAINT TRIGGER combo_nao_fica_vazio[^;]+;/)?.[0] ?? "";
        expect(criacao, tabela).toContain(`ON public.${tabela}`);
        expect(criacao, tabela).toMatch(/DEFERRABLE INITIALLY DEFERRED/);
        expect(criacao, tabela).toMatch(/FOR EACH ROW WHEN \(pg_trigger_depth\(\) = 0\)/);
        expect(criacao, tabela).toContain("EXECUTE FUNCTION public.combo_nao_fica_vazio()");
      }
    });

    // Segundo ajuste da rodada 296: sem trava, duas requisições ao mesmo tempo
    // (cada uma apagando uma das duas escolhas obrigatórias) conferiam o combo
    // no COMMIT vendo a escolha que a outra apagou e ainda não tinha gravado; as
    // duas passavam e o combo ficava vazio à venda. A trava é do estabelecimento
    // e de transação (o padrão das outras travas do sistema), tomada antes de
    // ler o combo: a segunda conferência espera a primeira gravar e já enxerga o
    // que ela apagou. A trava da linha do combo (FOR NO KEY UPDATE) também
    // fechava a corrida, mas entrava em impasse com a salvar_combo e com a
    // exclusão do combo, que já travam a linha e esperam a escolha que a outra
    // requisição apagou. O cenário 171 (bloco 12) prova as duas coisas com duas
    // conexões.
    it("trava o estabelecimento antes de conferir, para duas gravações ao mesmo tempo não esvaziarem o combo", () => {
      const nulo = GATILHO.indexOf("IF v_combo IS NULL THEN");
      const loja = GATILHO.indexOf("SELECT c.tenant_id INTO v_tenant FROM public.combos c WHERE c.id = v_combo;");
      const trava = GATILHO.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('combo_nao_fica_vazio:' || v_tenant::text, 0));");
      const conferencia = GATILHO.indexOf("SELECT c.item_principal_id IS NOT NULL");
      expect(nulo).toBeGreaterThan(-1);
      expect(loja).toBeGreaterThan(nulo);
      expect(trava).toBeGreaterThan(loja);
      expect(conferencia).toBeGreaterThan(trava);
      expect(GATILHO).not.toMatch(/FOR (NO KEY )?UPDATE/);
    });

    // Ajuste da revisão do segundo ajuste: o gatilho é SECURITY INVOKER, então
    // quem grava o combo (authenticated) executa a trava. Num banco em que esse
    // papel não pudesse, a migration aplicaria sem erro e toda gravação de
    // combo cairia no COMMIT com 42501 ("Seu usuário não pode alterar
    // combos."), frase enganosa para o próprio gerente. A conferência da
    // migration recusa aplicar nesse banco; o cenário 171 (bloco 13) prova.
    it("a conferência da migration recusa aplicar onde quem grava o combo não pode tomar a trava", () => {
      const inicio = SEM_COMENTARIO.indexOf("DO $conf$");
      const conferencia = inicio < 0 ? "" : SEM_COMENTARIO.slice(inicio, SEM_COMENTARIO.indexOf("$conf$;", inicio));
      for (const funcao of ["pg_catalog.pg_advisory_xact_lock(bigint)", "pg_catalog.hashtextextended(text, bigint)"]) {
        expect(conferencia, funcao).toContain(`NOT has_function_privilege('authenticated', '${funcao}', 'EXECUTE')`);
      }
      expect(conferencia).toMatch(/NOT has_function_privilege\('authenticated', 'pg_catalog\.pg_advisory_xact_lock\(bigint\)', 'EXECUTE'\)[^;]*THEN\s+RAISE EXCEPTION 'combo_nao_fica_vazio: quem grava o combo/);
    });

    it("dispara no que pode esvaziar o combo, e não na troca de foto, descrição ou chave do site", () => {
      expect(SEM_COMENTARIO).toMatch(/AFTER INSERT OR UPDATE OF item_principal_id ON public\.combos/);
      expect(SEM_COMENTARIO).toMatch(/AFTER DELETE OR UPDATE OF combo_id ON public\.combo_produtos/);
      expect(SEM_COMENTARIO).toMatch(/AFTER DELETE OR UPDATE OF combo_id ON public\.combo_subprodutos/);
      expect(SEM_COMENTARIO).toMatch(/AFTER DELETE OR UPDATE OF combo_id, minimo, origem, categoria ON public\.grupos_escolha/);
      expect(SEM_COMENTARIO).toMatch(/AFTER DELETE OR UPDATE OF grupo_id ON public\.grupo_escolha_itens/);
    });
  });

  describe("as travas das tabelas na hora de aplicar (integração com a 20270331 da main)", () => {
    // Trocar o gatilho (DROP TRIGGER) pede a tabela só para si, e quem chega
    // depois espera na fila atrás da migration, inclusive o cardápio online.
    const TABELAS_DO_GATILHO = ["combos", "combo_subprodutos", "combo_produtos", "grupos_escolha", "grupo_escolha_itens"];
    // Revisão da integração: a espera contada por tabela (lock_timeout) deixava
    // a migration segurar combos enquanto esperava as outras, e o cliente do
    // cardápio online, atrás dela, passava de 1 s esperando e caía por impasse.
    // O pedido é sem espera, repetido até um prazo total.
    const PEDIDO = "DO $travas$ DECLARE v_prazo timestamptz := clock_timestamp() + interval '3 seconds'; BEGIN LOOP BEGIN "
      + `LOCK TABLE ${TABELAS_DO_GATILHO.map((t) => `public.${t}`).join(", ")} IN ACCESS EXCLUSIVE MODE NOWAIT; EXIT; `
      + "EXCEPTION WHEN lock_not_available THEN IF clock_timestamp() >= v_prazo THEN "
      + "RAISE EXCEPTION 'As tabelas dos combos estão em uso agora. Nada mudou: rode a migration de novo em alguns instantes.' "
      + "USING ERRCODE = 'lock_not_available'; END IF; PERFORM pg_sleep(0.05); END; END LOOP; END; $travas$;";
    const UMA_LINHA = SEM_COMENTARIO.replace(/\s+/g, " ");

    it("pede as cinco tabelas de uma vez, sem esperar, de novo a cada 50 ms por até 3 segundos, antes de trocar o primeiro gatilho", () => {
      const onde = UMA_LINHA.indexOf(PEDIDO);
      expect(onde).toBeGreaterThan(-1);
      expect(onde).toBeLessThan(UMA_LINHA.indexOf("DROP TRIGGER"));
      expect(UMA_LINHA.split("LOCK TABLE").length).toBe(2);
    });

    it("não conta a espera por tabela: nenhum lock_timeout na migration", () => {
      expect(SEM_COMENTARIO).not.toMatch(/lock_timeout/);
    });

    it("na mesma ordem da 20270331, que é a do pedido do site e do salvar combo: ao contrário, o banco derruba o pedido do cliente", () => {
      const daMain = readFileSync(join(RAIZ, "supabase/migrations/20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql"), "utf8")
        .replace(/--.*$/gm, "").replace(/\s+/g, " ");
      const lista = /LOCK TABLE (.*?) IN ACCESS EXCLUSIVE MODE;/.exec(daMain)[1].split(", ").map((t) => t.replace("public.", ""));
      const naOrdemDaMain = lista.filter((t) => TABELAS_DO_GATILHO.includes(t));
      expect(naOrdemDaMain).toEqual(TABELAS_DO_GATILHO);
    });

    it("cada tabela que ganha o gatilho está no pedido", () => {
      const comGatilho = [...SEM_COMENTARIO.matchAll(/DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public\.(\w+);/g)].map((m) => m[1]);
      expect([...comGatilho].sort()).toEqual([...TABELAS_DO_GATILHO].sort());
    });
  });

  it("termina gravando a referência do vigia do banco", () => {
    expect(SEM_COMENTARIO.trim().endsWith("SELECT public.vigia_aceitar('20270413_combo_so_de_escolhas');")).toBe(true);
  });

  it("a reaplicação dos cenários de banco inclui a migration", () => {
    const rodar = readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8");
    expect(rodar).toMatch(/\b20270413_combo_so_de_escolhas\b/);
  });
});
