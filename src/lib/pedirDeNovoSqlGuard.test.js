// Guarda da 20270303 (rodada 232): Pedir de novo, em Meus pedidos.
//
// A meus_pedidos_delivery é pública (o id do aparelho é o segredo), então o que
// ela DEVOLVE importa tanto quanto o que ela filtra. A rodada abriu cinco
// campos por item, o que falta para refazer a sacola, e nada além disso. Aqui se
// confere o texto da última definição: uma cópia futura que acrescente telefone,
// id do pedido ou preço antigo, ou que perca o filtro do aparelho, reprova.
//
// Não há Postgres no CI. O comportamento está provado em
// scripts/cenarios-banco/132-pedir-de-novo.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes, ultimaDefinicaoDe } from "@/test/migracoes";
import { pedidoPodeSerRefeito, refazerPedido } from "@/features/delivery/regras/pedirDeNovo";

const NOME = "20270303_pedir_de_novo";
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
const semComentario = (sql) => sql.replace(/--.*$/gm, "");
const enxuto = (sql) => sql.replace(/\s+/g, " ").trim();

const MARCA = "CREATE OR REPLACE FUNCTION public.meus_pedidos_delivery(";
function corpoEm(arquivo) {
  const sql = semComentario(ler(arquivo));
  const inicio = sql.lastIndexOf(MARCA);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}

const SQL = semComentario(ler(`${NOME}.sql`));
const VIGENTE = corpoEm(migracoes().filter((f) => semComentario(ler(f)).includes(MARCA)).at(-1));

/** O objeto de cada item, do jsonb_build_object de 'nome' até o ORDER BY da lista. */
const INICIO_DO_ITEM = "SELECT jsonb_agg(jsonb_build_object(";
const FIM_DO_ITEM = "ORDER BY i.nome)";
const ITEM = VIGENTE.slice(VIGENTE.indexOf(INICIO_DO_ITEM), VIGENTE.indexOf(FIM_DO_ITEM));

/** De onde os itens saem, com a conta do teto: do ORDER BY da lista até o fim da subconsulta. */
const FIM_DOS_ITENS = "), '[]'::jsonb) ) AS p";
const fonteEm = (corpo) => {
  const texto = enxuto(corpo);
  return texto.slice(texto.indexOf(FIM_DO_ITEM) + FIM_DO_ITEM.length, texto.indexOf(FIM_DOS_ITENS)).trim();
};

/** As colunas lidas de um apelido de tabela, sem repetir e em ordem. */
const colunas = (sql, apelido) => [...new Set([...sql.matchAll(new RegExp(`\\b${apelido}\\.(\\w+)`, "g"))].map((m) => m[1]))].sort();

describe("o que Meus pedidos devolve", () => {
  it("por item, só o que a pessoa escolheu: nada de preço antigo nem id da linha", () => {
    expect(colunas(ITEM, "i")).toEqual(["combo_id", "complementos", "escolhas_texto", "nome", "obs", "passou_do_teto", "produto_id", "qtd"]);
  });

  it("os itens vêm da tabela do delivery, pelo pedido e pela loja, com o teto de 200 escolhas por pedido", () => {
    // Do item com menos escolhas para o com mais, para caber o maior número de
    // itens; o desempate pelo id faz a mesma leitura dar sempre a mesma resposta.
    expect(fonteEm(VIGENTE)).toBe(enxuto(`
      FROM (
        SELECT i.nome, i.qtd, i.produto_id, i.combo_id, i.complementos, i.escolhas_texto, i.obs,
               sum(t.escolhas) OVER (ORDER BY t.escolhas, i.id) > 200 AS passou_do_teto
        FROM public.delivery_pedido_itens i
        CROSS JOIN LATERAL (
          SELECT CASE WHEN jsonb_typeof(i.complementos) <> 'array' THEN 0
                      WHEN jsonb_array_length(i.complementos) > 100 THEN 0
                      ELSE jsonb_array_length(i.complementos) END AS escolhas
        ) t
        WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant
      ) i`));
  });

  it("o item que passa do teto volta sem a lista e sem o texto: nulo, que a página põe para conferir", () => {
    expect(enxuto(ITEM)).toContain("'complementos', CASE WHEN i.passou_do_teto THEN NULL WHEN");
    expect(enxuto(ITEM)).toContain("'escolhas', CASE WHEN NOT i.passou_do_teto THEN i.escolhas_texto END,");
    const doTeto = { nome: "Pizza", qtd: 1, produto_id: 8, combo_id: null, complementos: null, escolhas: null, obs: null };
    const { linhas, revisar } = refazerPedido({ itens: [doTeto] }, { produtos: [{ produto_id: 8, nome: "Pizza", preco: 50, grupos: [] }], combos: [] });
    expect(linhas).toEqual([]);
    expect(revisar).toHaveLength(1);
  });

  // A 20270420 acrescentou para quando o pedido agendado é.
  it("do pedido, as mesmas colunas de antes e o horário marcado; o id só liga os itens", () => {
    expect(colunas(VIGENTE, "d")).toEqual([
      "agendado_para", "created_at", "dispositivo_hash", "endereco", "id", "numero", "status", "taxa_entrega", "tenant_id", "tipo_entrega", "total",
    ]);
    expect([...VIGENTE.matchAll(/\bd\.id\b/g)]).toHaveLength(1);
    expect(VIGENTE).toContain("WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant");
    expect(VIGENTE).not.toMatch(/cliente_|complemento_endereco|entrega_lat|entrega_lng/);
  });

  it("só ao mesmo aparelho, na mesma loja, no máximo 20", () => {
    expect(enxuto(VIGENTE)).toContain(
      "WHERE d.tenant_id = v_tenant AND d.dispositivo_hash = public.delivery_dispositivo_hash(p_dispositivo, v_tenant) ORDER BY d.created_at DESC LIMIT 20"
    );
    expect(VIGENTE).toMatch(/IF v_tenant IS NULL OR p_dispositivo IS NULL THEN\s+RETURN '\[\]'::jsonb;/);
    expect(VIGENTE).toMatch(/SECURITY DEFINER\s+SET search_path = public\s+STABLE/);
  });

  it("texto antigo sem teto não vira resposta de megabytes: a lista só é aberta depois do tipo e do tamanho", () => {
    const ordem = [
      "i.passou_do_teto THEN NULL",
      "jsonb_typeof(i.complementos) = 'null' THEN '[]'",
      "jsonb_typeof(i.complementos) <> 'array' THEN NULL",
      "jsonb_array_length(i.complementos) > 100 THEN NULL",
      "jsonb_array_elements(i.complementos)",
    ].map((trecho) => ITEM.indexOf(trecho));
    expect(ordem.every((p) => p > 0)).toBe(true);
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    expect(ITEM).toContain("left(i.obs, 400)");
  });

  it("a lista de escolhas é aberta uma vez só: a função é pública, e cada volta a mais custa por escolha", () => {
    const vezes = (trecho) => ITEM.split(trecho).length - 1;
    expect(vezes("jsonb_array_elements(")).toBe(1);
    expect(vezes("public.delivery_opcao_canonica(")).toBe(1);
    expect(vezes("public.delivery_qtd_do_payload(")).toBe(1);
    expect(ITEM).not.toContain("delivery_complementos_forma_ok");
  });
});

describe("a migration", () => {
  it("muda só os itens: o resto é a função da 20270207 linha a linha", () => {
    const semItens = (corpo) => {
      const texto = enxuto(corpo);
      const [inicio, fim] = [texto.indexOf(INICIO_DO_ITEM), texto.indexOf(FIM_DOS_ITENS)];
      expect(inicio).toBeGreaterThan(0);
      expect(fim).toBeGreaterThan(inicio);
      return texto.slice(0, inicio) + texto.slice(fim);
    };
    const antes = corpoEm("20270207_delivery_seguranca_pedido.sql");
    expect(semItens(corpoEm(`${NOME}.sql`))).toBe(semItens(antes));
    // E os itens saem do mesmo lugar, pelo mesmo filtro.
    expect(fonteEm(antes)).toBe("FROM public.delivery_pedido_itens i WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant");
  });

  it("não mexe em mais nada do banco, repete as permissões e avisa o vigia por último", () => {
    expect([...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((m) => m[1])).toEqual(["meus_pedidos_delivery"]);
    expect(SQL).not.toMatch(/\b(DROP|ALTER|INSERT|UPDATE|DELETE|CREATE (TABLE|POLICY|TRIGGER|INDEX))\b/);
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.meus_pedidos_delivery(text, uuid) FROM PUBLIC;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.meus_pedidos_delivery(text, uuid) TO anon, authenticated;");
    expect(SQL.trim().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("entra na lista que os cenários reaplicam", () => {
    const rodar = readFileSync(join(MIGRATIONS_DIR, "../../scripts/cenarios-banco/rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`\\b${NOME}\\b`));
  });
});

describe("os dois lados falam a mesma língua", () => {
  it("as chaves que a função escreve são as que a página lê", () => {
    // O item montado com as chaves tiradas do SQL, uma a uma.
    const chaves = [...ITEM.matchAll(/'(nome|qtd|produto_id|combo_id|complementos|escolhas|obs)',/g)].map((m) => m[1]);
    const valores = { nome: "Pizza", qtd: 2, produto_id: 8, combo_id: null, complementos: [], escolhas: null, obs: "bem assada" };
    const item = Object.fromEntries(chaves.map((c) => [c, valores[c]]));
    const pedido = { itens: [item] };
    expect(pedidoPodeSerRefeito(pedido)).toBe(true);
    expect(refazerPedido(pedido, { produtos: [{ produto_id: 8, nome: "Pizza", preco: 50, grupos: [] }], combos: [] }).linhas).toEqual([
      { produto_id: 8, combo_id: null, nome: "Pizza", preco: 50, qtd: 2, complementosEscolhidos: [], obs: "bem assada" },
    ]);
  });

  it("o texto das escolhas continua no formato que a página lê para achar a opção pelo nome", () => {
    // Quem escreve é a criar_pedido_delivery. Se o formato mudar lá, a página
    // para de reconhecer a opção que voltou com outro id e passa a perguntar.
    const pedido = enxuto(semComentario(ultimaDefinicaoDe("criar_pedido_delivery")));
    expect(pedido).toContain("v_ge.nome || ': ' || v_esc_nomes");
    expect(pedido).toContain("concat_ws(', ', v_escolhas, v_ge.nome");
    expect(pedido).toContain("concat_ws(', ', v_comp_nomes, v_escolhas)");
    expect([...pedido.matchAll(/CASE WHEN e\.q > 1 THEN e\.q \|\| 'x ' \|\| e\.nome ELSE e\.nome END, ', '/g)]).toHaveLength(2);
    expect(pedido).toContain("|| 'x ' || c.nome ELSE c.nome END, ', '");
  });
});
