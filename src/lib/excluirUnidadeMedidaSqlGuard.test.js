import { readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da RPC `excluir_unidade_medida`.
 *
 * Tarefa 1.3 do plano de refatoração: desvincular dos produtos e excluir a
 * unidade acontecem juntos, ou nada acontece. O caso que motivou a função é o
 * DELETE barrado pela RLS, que não dá erro: a função tem de conferir que apagou
 * e, se não, levantar erro para desfazer os UPDATE.
 *
 * TD022 (migration 20270129): a função limpa só o campo do produto que
 * corresponde ao TIPO da unidade. Antes ela procurava pela abreviação nos três
 * campos, e excluir a unidade de compra "un" limpava também a unidade de
 * estoque "un" dos produtos.
 *
 * Comportamento real em scripts/cenarios-banco/30-excluir-unidade.sql.
 */

const RAIZ = process.cwd();
const ler = (arquivo) => readFileSync(join(RAIZ, "supabase/migrations", arquivo), "utf8").replace(/\r/g, "");
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const corpoDe = (sql) => sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.excluir_unidade_medida"));

const SQL = semComentario(ler("20270129_excluir_unidade_por_tipo.sql"));
const CORPO = corpoDe(SQL);
const ANTIGA = corpoDe(semComentario(ler("20261125_excluir_unidade_medida_atomica.sql")));

// Campo do produto que cada tipo de unidade pode limpar.
const CAMPO_DO_TIPO = {
  estoque: "SET unidade_estoque = ''",
  consumo: "SET unidade_consumo = NULL",
  compra: "SET unidades_compra =",
};

/**
 * Proíbe a forma do defeito: UPDATE em products que não está dentro do ramo do
 * tipo certo. Devolve a lista de problemas; vazia é corpo correto.
 */
function problemasDePorTipo(corpo) {
  const problemas = [];
  const ramos = {};
  const re = /(?:ELSIF|IF) v_tipo = '(\w+)' THEN([\s\S]*?)(?=\bELSIF\b|\bELSE\b|\bEND IF\b)/g;
  for (const [, tipo, trecho] of corpo.matchAll(re)) ramos[tipo] = trecho;

  for (const [tipo, campo] of Object.entries(CAMPO_DO_TIPO)) {
    const trecho = ramos[tipo];
    if (trecho === undefined) { problemas.push(`sem o ramo do tipo ${tipo}`); continue; }
    if (!trecho.includes(campo)) problemas.push(`o ramo ${tipo} não limpa ${campo}`);
    for (const [outro, campoOutro] of Object.entries(CAMPO_DO_TIPO)) {
      if (outro !== tipo && trecho.includes(campoOutro)) problemas.push(`o ramo ${tipo} limpa o campo de ${outro}`);
    }
  }

  const dentro = Object.values(ramos).join("").match(/UPDATE public\.products/g)?.length ?? 0;
  const total = corpo.match(/UPDATE public\.products/g)?.length ?? 0;
  if (total !== dentro) problemas.push(`${total - dentro} UPDATE em products fora do ramo de um tipo`);
  return problemas;
}

describe("excluir_unidade_medida, migration 20270129 (TD022)", () => {
  it("lê o tipo da unidade junto com a abreviação", () => {
    expect(CORPO).toMatch(/SELECT u\.abreviacao, u\.tipo INTO v_abbr, v_tipo FROM public\.unidades_medida u WHERE u\.id = p_unidade_id;/);
  });

  it("cada tipo limpa só o próprio campo do produto", () => {
    expect(problemasDePorTipo(CORPO)).toEqual([]);
  });

  it("a conferência pega o defeito da versão antiga (prova da regex)", () => {
    const problemas = problemasDePorTipo(ANTIGA);
    expect(problemas).toContain("sem o ramo do tipo estoque");
    expect(problemas).toContain("3 UPDATE em products fora do ramo de um tipo");
  });

  it("a conferência pega o ramo que limpa o campo de outro tipo", () => {
    const trocado = CORPO.replace("SET unidade_consumo = NULL", "SET unidade_estoque = ''");
    expect(problemasDePorTipo(trocado)).toContain("o ramo consumo limpa o campo de estoque");
  });

  it("roda com as permissões de quem chama, nunca como dono", () => {
    expect(CORPO).toMatch(/SECURITY INVOKER/);
    expect(CORPO).not.toMatch(/SECURITY DEFINER/);
    expect(CORPO).toMatch(/SET search_path = public/);
  });

  it("anônimo não executa; autenticado executa", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.excluir_unidade_medida(uuid) FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.excluir_unidade_medida(uuid) TO authenticated;");
  });

  it("desvincula o produto antes de apagar a unidade", () => {
    const apagar = CORPO.indexOf("DELETE FROM public.unidades_medida");
    expect(apagar).toBeGreaterThan(-1);
    for (const passo of Object.values(CAMPO_DO_TIPO)) {
      const i = CORPO.indexOf(passo);
      expect(i, passo).toBeGreaterThan(-1);
      expect(i, passo).toBeLessThan(apagar);
    }
  });

  it("confere que o DELETE apagou de fato, senão levanta erro e desfaz tudo", () => {
    expect(CORPO).toMatch(/DELETE FROM public\.unidades_medida WHERE id = p_unidade_id RETURNING id INTO v_apagada;\s*IF v_apagada IS NULL THEN\s*RAISE EXCEPTION/);
  });

  it("cada recusa declara o próprio SQLSTATE", () => {
    const raises = CORPO.match(/RAISE EXCEPTION[^;]+;/g) ?? [];
    expect(raises).toHaveLength(2);
    expect(raises[0]).toMatch(/USING ERRCODE = 'P0002'/);
    expect(raises[1]).toMatch(/USING ERRCODE = '42501'/);
  });

  it("a frase dublada nos testes das duas telas é a mesma que o banco levanta", () => {
    for (const arquivo of [
      "src/features/configuracoes/desktop/UnidadesMedidaTab.test.jsx",
      "src/pages/mobile/modulos/configuracoes/SecaoUnidades.test.jsx",
    ]) {
      const teste = readFileSync(join(RAIZ, arquivo), "utf8");
      const dublada = teste.match(/code: "42501",\s*message: "([^"]+)"/)[1];
      expect(CORPO, arquivo).toContain(`'${dublada}' USING ERRCODE = '42501'`);
    }
  });

  it("avisa o vigia do banco", () => {
    expect(SQL).toContain("SELECT public.vigia_aceitar('20270129_excluir_unidade_por_tipo');");
  });
});
