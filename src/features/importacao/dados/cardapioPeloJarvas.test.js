import { describe, it, expect, vi, beforeEach } from "vitest";

// Rodada 218: a camada de dados do cadastro de cardápio pelo Jarvas. Só fala
// com as funções do banco (20270218) e traduz o erro para a tela.

const rpc = vi.fn();
const consulta = { select: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn() };
const from = vi.fn(() => consulta);
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a) => rpc(...a), from: (...a) => from(...a) } }));

import {
  buscarMetodoDoCardapio,
  salvarMetodoDoCardapio,
  gravarImportacaoDoCardapio,
  desfazerImportacaoDoCardapio,
  buscarUltimaImportacaoDoCardapio,
  mensagemDoErroDoCardapio,
  CADASTRO_AINDA_SENDO_LIGADO,
} from "./cardapioPeloJarvas";

beforeEach(() => {
  rpc.mockReset();
  from.mockClear();
  for (const f of Object.values(consulta)) f.mockReset().mockReturnValue(consulta);
});

describe("mensagemDoErroDoCardapio", () => {
  it("o banco sem a migration vira o aviso de que ainda está sendo ligado", () => {
    for (const code of ["PGRST202", "42883", "42P01", "PGRST205"]) {
      expect(mensagemDoErroDoCardapio({ code, message: "x" })).toBe(CADASTRO_AINDA_SENDO_LIGADO);
    }
  });

  it("a recusa do banco (acesso, validação, prazo) aparece com a frase dele", () => {
    expect(mensagemDoErroDoCardapio({ code: "42501", message: "O plano do estabelecimento não inclui o Jarvas." }))
      .toBe("O plano do estabelecimento não inclui o Jarvas.");
    expect(mensagemDoErroDoCardapio({ code: "P0001", message: "Esta importação já foi desfeita." })).toBe("Esta importação já foi desfeita.");
  });

  it("erro técnico não vai para a tela", () => {
    expect(mensagemDoErroDoCardapio({ code: "08006", message: "connection to server at 10.0.0.1 failed" }))
      .toBe("Não consegui falar com o sistema agora. Confira a internet e tente de novo.");
    expect(mensagemDoErroDoCardapio(null)).toBe("Não consegui falar com o sistema agora. Confira a internet e tente de novo.");
  });
});

describe("buscarMetodoDoCardapio", () => {
  it("lê o jeito guardado, só com as escolhas conhecidas", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: { metodo: { categorias: "secoes", lixo: 1 } }, error: null });
    expect(await buscarMetodoDoCardapio()).toEqual({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    expect(from).toHaveBeenCalledWith("jarvas_metodo_cardapio");
    expect(consulta.select).toHaveBeenCalledWith("metodo");
  });

  it("sem nada guardado, o jeito vem vazio (a primeira importação pergunta)", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await buscarMetodoDoCardapio()).metodo).toEqual({ secoes: {} });
  });

  it("sem a tabela no banco, avisa que ainda está sendo ligado", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: null, error: { code: "42P01" } });
    expect(await buscarMetodoDoCardapio()).toMatchObject({ indisponivel: true });
  });
});

describe("salvarMetodoDoCardapio", () => {
  it("manda o jeito pela função do banco", async () => {
    rpc.mockResolvedValue({ data: { categorias: "existentes", secoes: {} }, error: null });
    expect(await salvarMetodoDoCardapio({ categorias: "existentes", secoes: {} })).toEqual({ metodo: { categorias: "existentes", secoes: {} }, erro: null });
    expect(rpc).toHaveBeenCalledWith("jarvas_salvar_metodo_cardapio", { p_metodo: { categorias: "existentes", secoes: {} } });
  });

  it("a recusa vira frase", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários." } });
    expect((await salvarMetodoDoCardapio({})).erro).toMatch(/permissão Jarvas/);
  });
});

describe("gravarImportacaoDoCardapio", () => {
  it("manda só os campos que o banco aceita", async () => {
    rpc.mockResolvedValue({ data: { id: "imp-1", criados: 1, atualizados: 1, grupos: 0, ids: [9], desfazer_ate: "2026-12-20T18:00:00Z" }, error: null });
    const r = await gravarImportacaoDoCardapio({
      arquivo: "cardapio.pdf",
      criar: [{ nome: "X-Bacon", preco: 28, categoria: "Lanches", chave: "xbacon", ehBase: false }],
      atualizar: [{ id: 2, nome: "X-Salada", preco: 24, categoria: "Lanches", antes: { preco: 22, categoria: "Lanches" } }],
      grupos: [],
    });
    expect(rpc).toHaveBeenCalledWith("jarvas_importar_cardapio", {
      p_arquivo: "cardapio.pdf",
      p_criar: [{ nome: "X-Bacon", preco: 28, categoria: "Lanches" }],
      p_atualizar: [{ id: 2, preco: 24, categoria: "Lanches" }],
      p_grupos: [],
    });
    expect(r).toEqual({ resultado: expect.objectContaining({ id: "imp-1" }), erro: null });
  });

  it("a recusa vira frase e não há resultado", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "Um produto veio com preço inválido." } });
    expect(await gravarImportacaoDoCardapio({ arquivo: "", criar: [], atualizar: [], grupos: [] }))
      .toEqual({ resultado: null, erro: "Um produto veio com preço inválido." });
  });

  it("falha de rede (exceção) também vira frase", async () => {
    rpc.mockRejectedValue(new Error("Failed to fetch"));
    expect((await gravarImportacaoDoCardapio({ arquivo: "", criar: [], atualizar: [], grupos: [] })).erro).toMatch(/internet/);
  });
});

describe("desfazer e a última importação", () => {
  it("desfaz pelo id", async () => {
    rpc.mockResolvedValue({ data: { removidos: 2, desligados: 0, restaurados: 1, mudados_depois: 0, ja_removidos: 0 }, error: null });
    expect((await desfazerImportacaoDoCardapio("imp-1")).resultado).toMatchObject({ removidos: 2 });
    expect(rpc).toHaveBeenCalledWith("jarvas_desfazer_importacao_cardapio", { p_id: "imp-1" });
  });

  it("a última importação vem com os campos do Desfazer", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: { id: "imp-1" }, error: null });
    expect((await buscarUltimaImportacaoDoCardapio()).importacao).toEqual({ id: "imp-1" });
    expect(from).toHaveBeenCalledWith("jarvas_importacoes_cardapio");
    expect(consulta.select).toHaveBeenCalledWith("id, arquivo, criados, atualizados, feita_em, desfazer_ate, desfeita_em");
    expect(consulta.order).toHaveBeenCalledWith("feita_em", { ascending: false });
  });
});
