import { describe, it, expect, beforeEach, vi } from "vitest";

const { rpc, reportarFalha } = vi.hoisted(() => ({ rpc: vi.fn(), reportarFalha: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha }));

import { salvarSubproduto, mensagemDeRecusaSubproduto, SUBPRODUTO_SEM_INTERNET } from "./subprodutos";
import { LIBERACAO_VENCIDA, MENSALIDADE_NO_ESTOQUE, QUANTIDADE_ACIMA_DO_TETO } from "@/features/estoque/regras/liberacaoEstoque";

// Rodada 214 (TD048 item 1): o saldo de subproduto só muda com a senha de um
// gerente ou admin. A tela manda a quantidade só quando ela mudou; vazia quer
// dizer "não mexe no saldo" (migration 20270216).
const CHEDDAR = {
  id: "sp-1", nome: "Cheddar", categoria: "Adicionais", preco: 3, unidadeMedida: "Unidade",
  controlaEstoque: true, ativo: true, minimo: 2,
};

beforeEach(() => {
  rpc.mockReset();
  reportarFalha.mockReset();
});

describe("salvarSubproduto, a quantidade só quando muda", () => {
  it("a quantidade que não mudou vai vazia, e o mínimo vai", async () => {
    rpc.mockResolvedValue({ data: "sp-1", error: null });
    await salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_quantidade: null, p_minimo: 2, p_controla_estoque: true });
  });

  it("a quantidade mudada vai com o número novo", async () => {
    rpc.mockResolvedValue({ data: "sp-1", error: null });
    await salvarSubproduto({ ...CHEDDAR, quantidade: 10, quantidadeDeAntes: 6 });

    expect(rpc.mock.calls[0][1]).toMatchObject({ p_quantidade: 10 });
  });

  it("banco ainda sem a 20270216: a quantidade vazia recusada volta com a quantidade de antes, como era", async () => {
    rpc
      .mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Quantidade em estoque inválida." } })
      .mockResolvedValueOnce({ data: "sp-1", error: null });
    const id = await salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 });

    expect(id).toBe("sp-1");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_quantidade: 6, p_minimo: 2 });
  });

  it("a quantidade mudada que o banco recusa não é reenviada", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Quantidade em estoque inválida." } });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: -1, quantidadeDeAntes: 6 })).rejects.toThrow("Quantidade em estoque inválida.");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("a recusa sobe com o código do banco, para a tela saber que a liberação venceu", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "GME01", message: LIBERACAO_VENCIDA } });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: 10, quantidadeDeAntes: 6 })).rejects.toMatchObject({
      code: "GME01",
      message: LIBERACAO_VENCIDA,
    });
  });
});

describe("mensagemDeRecusaSubproduto", () => {
  it("a liberação vencida pede a senha de novo", () => {
    expect(mensagemDeRecusaSubproduto({ code: "GME01", message: "qualquer" })).toBe(LIBERACAO_VENCIDA);
  });

  it("a loja bloqueada pela mensalidade diz o motivo e onde regularizar", () => {
    expect(mensagemDeRecusaSubproduto({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." })).toBe(MENSALIDADE_NO_ESTOQUE);
  });

  it("a falta da permissão Estoque diz o que fazer, em vez do recado genérico de cargo", () => {
    const frase = "Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários.";
    expect(mensagemDeRecusaSubproduto({ code: "42501", message: frase })).toBe(frase);
  });

  it("a quantidade acima do teto mostra a frase do banco", () => {
    expect(mensagemDeRecusaSubproduto({ code: "22023", message: QUANTIDADE_ACIMA_DO_TETO })).toBe(QUANTIDADE_ACIMA_DO_TETO);
  });

  it("a recusa da regra, em inglês técnico, continua virando o recado do cargo", () => {
    expect(mensagemDeRecusaSubproduto({ code: "42501", message: 'new row violates row-level security policy for table "subprodutos"' }))
      .toBe("Seu usuário não pode alterar subprodutos. Peça a um gerente ou ao administrador.");
  });
});

// Ajuste da revisão de segurança da rodada 214 (A-1): sem internet, a janela
// mostrava o texto cru do navegador ("TypeError: Failed to fetch"), porque o
// erro de rede saía da tradução e caía no error.message.
describe("mensagemDeRecusaSubproduto, sem internet e recado técnico", () => {
  it.each([
    ["Chrome", { message: "TypeError: Failed to fetch", details: "TypeError: Failed to fetch", hint: "", code: "" }],
    ["Safari", { message: "TypeError: Load failed", details: "", hint: "", code: "" }],
    ["o tempo limite", { message: "Error: A conexão com o servidor demorou demais (tempo limite). Verifique a internet e tente de novo.", code: "" }],
  ])("sem internet (%s), diz o que fazer, sem o texto do navegador", (_, error) => {
    const recado = mensagemDeRecusaSubproduto(error);
    expect(recado).toBe(SUBPRODUTO_SEM_INTERNET);
    expect(recado).not.toMatch(/TypeError|Error:|fetch|Load failed/);
  });

  it("o recado sem internet fala do cadastro, e não da entrada de estoque", () => {
    expect(SUBPRODUTO_SEM_INTERNET).toMatch(/^Sem internet\./);
    expect(SUBPRODUTO_SEM_INTERNET).not.toMatch(/entrada|ajustar/i);
    expect(SUBPRODUTO_SEM_INTERNET).toMatch(/confira a lista antes de criar de novo/);
  });

  it.each([
    ["a chave repetida", { code: "23505", message: 'duplicate key value violates unique constraint "subprodutos_pkey"' }],
    ["a função que o banco ainda não tem", { code: "PGRST202", message: "Could not find the function public.salvar_subproduto(p_id, p_nome) in the schema cache" }],
    ["a sessão vencida", { code: "PGRST301", message: "JWT expired" }],
    ["sem código", { message: "Unexpected token < in JSON at position 0" }],
  ])("o recado técnico (%s) vira o recado genérico, sem repassar o texto", (_, error) => {
    expect(mensagemDeRecusaSubproduto(error)).toBe("Não deu para salvar o subproduto. Nada foi gravado, tente de novo.");
  });

  it("as frases do próprio cadastro continuam aparecendo", () => {
    expect(mensagemDeRecusaSubproduto({ code: "P0001", message: "Informe o nome." })).toBe("Informe o nome.");
    expect(mensagemDeRecusaSubproduto({ code: "P0002", message: "Este subproduto não existe mais, ou seu usuário não pode alterá-lo." }))
      .toBe("Este subproduto não existe mais, ou seu usuário não pode alterá-lo.");
  });
});

describe("salvarSubproduto sem internet", () => {
  it("a recusa de rede sobe com a frase do cadastro e não é reenviada", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" } });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 })).rejects.toThrow(SUBPRODUTO_SEM_INTERNET);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("a chamada que lança em vez de responder também", async () => {
    rpc.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: 10, quantidadeDeAntes: 6 })).rejects.toThrow(SUBPRODUTO_SEM_INTERNET);
  });
});

// Ajuste da revisão do ajuste da rodada 214 (ponto 2): o recado genérico é a
// falha que ninguém previu, e ela sumia sem deixar rastro. Só ela é relatada,
// como a recusa desconhecida da liberação (useLiberacaoEstoque); a rede e as
// recusas conhecidas são fluxo esperado. O contexto leva só a ação e a tabela,
// nada do que foi digitado.
describe("salvarSubproduto, a falha que ninguém previu é relatada", () => {
  it.each([
    ["a chave repetida", { code: "23505", message: 'duplicate key value violates unique constraint "subprodutos_pkey"' }],
    ["a função que o banco ainda não tem", { code: "PGRST202", message: "Could not find the function public.salvar_subproduto in the schema cache" }],
    ["sem código", { message: "Unexpected token < in JSON at position 0" }],
  ])("o recado genérico (%s) relata o erro, só com a ação e a tabela", async (_, error) => {
    rpc.mockResolvedValue({ data: null, error });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 }))
      .rejects.toThrow("Não deu para salvar o subproduto. Nada foi gravado, tente de novo.");
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(reportarFalha).toHaveBeenCalledWith(error, { acao: "salvarSubproduto", tabela: "subprodutos" });
  });

  it.each([
    ["sem internet", { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" }],
    ["a liberação vencida", { code: "GME01", message: LIBERACAO_VENCIDA }],
    ["a mensalidade", { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }],
    ["a regra do cargo", { code: "42501", message: 'new row violates row-level security policy for table "subprodutos"' }],
    ["a frase do cadastro", { code: "P0001", message: "Informe o nome." }],
    ["o teto da quantidade", { code: "22023", message: QUANTIDADE_ACIMA_DO_TETO }],
  ])("a recusa conhecida (%s) não é relatada", async (_, error) => {
    rpc.mockResolvedValue({ data: null, error });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: 10, quantidadeDeAntes: 6 })).rejects.toThrow();
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a recusa do banco de antes, reenviada com a quantidade de antes, não é relatada", async () => {
    rpc
      .mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Quantidade em estoque inválida." } })
      .mockResolvedValueOnce({ data: "sp-1", error: null });

    await salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 });
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a chamada que lança sem ser de rede também é relatada", async () => {
    rpc.mockRejectedValue(new Error("Cannot read properties of undefined"));

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 }))
      .rejects.toThrow("Não deu para salvar o subproduto. Nada foi gravado, tente de novo.");
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(reportarFalha.mock.calls[0][1]).toEqual({ acao: "salvarSubproduto", tabela: "subprodutos" });
  });
});

describe("salvarSubproduto, a recusa sem internet avisa a tela", () => {
  it("sobe marcada como sem internet, para a tela recarregar a lista ao fechar", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" } });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 })).rejects.toMatchObject({ semInternet: true });
  });

  it("a recusa do banco não", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Informe o nome." } });

    await expect(salvarSubproduto({ ...CHEDDAR, quantidade: null, quantidadeDeAntes: 6 })).rejects.toMatchObject({ semInternet: false });
  });
});
