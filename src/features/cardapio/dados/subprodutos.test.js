import { describe, it, expect, beforeEach, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

import { salvarSubproduto, mensagemDeRecusaSubproduto } from "./subprodutos";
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
