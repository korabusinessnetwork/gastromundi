import { describe, it, expect } from "vitest";
import {
  CODIGO_CONTATO_DE_QUEM_DEVE,
  CODIGO_CLIENTE_EXCLUIDO,
  CONTATO_DE_QUEM_DEVE,
  CLIENTE_EXCLUIDO,
  EDICAO_NAO_SALVA,
  NOME_EM_BRANCO,
  TELEFONE_EM_BRANCO,
  MOTIVO_CLIENTE_EXCLUIDO,
  VENDA_GUARDADA_CLIENTE_EXCLUIDO,
  mensagemDaEdicaoRecusada,
  recusaPorClienteExcluido,
  mensagemDoClienteExcluido,
  avisoDoFiadoSemCliente,
  campoEmBrancoNaEdicao,
} from "./clienteComFiado";

/**
 * Rodada 313: o cliente com fiado não perde o nome nem o telefone (GMK02), e o
 * cliente excluído não recebe venda nem fiado (GMK03). As frases são as do
 * banco (20270426), conferidas byte a byte pelo guarda
 * src/lib/clienteComFiadoProtegidoSqlGuard.test.js.
 */
describe("os códigos e as frases da rodada 313", () => {
  it("os códigos são da família GM, dos clientes", () => {
    expect(CODIGO_CONTATO_DE_QUEM_DEVE).toBe("GMK02");
    expect(CODIGO_CLIENTE_EXCLUIDO).toBe("GMK03");
    expect(MOTIVO_CLIENTE_EXCLUIDO).toBe("cliente_excluido");
  });

  it("as frases de tela não têm travessão nem nome de tabela", () => {
    const frases = [CONTATO_DE_QUEM_DEVE, CLIENTE_EXCLUIDO, EDICAO_NAO_SALVA, NOME_EM_BRANCO, TELEFONE_EM_BRANCO,
      VENDA_GUARDADA_CLIENTE_EXCLUIDO, avisoDoFiadoSemCliente(30)];
    for (const f of frases) expect(f, f).not.toMatch(/—|clientes|lancamentos|anonimizado|GMK/);
  });
});

describe("mensagemDaEdicaoRecusada", () => {
  it("a recusa do fiado vem com a frase do banco", () => {
    expect(mensagemDaEdicaoRecusada({ code: "GMK02", message: CONTATO_DE_QUEM_DEVE })).toBe(CONTATO_DE_QUEM_DEVE);
  });

  it("o cliente excluído no meio da edição também vem com a frase do banco", () => {
    const frase = "Este cliente foi excluído e não pode mais ser alterado.";
    expect(mensagemDaEdicaoRecusada({ code: "42501", message: frase })).toBe(frase);
  });

  it("texto técnico nunca vai para a tela", () => {
    expect(mensagemDaEdicaoRecusada({ code: "42501", message: "new row violates row-level security policy for table \"clientes\"" })).toBe(EDICAO_NAO_SALVA);
    expect(mensagemDaEdicaoRecusada({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" })).toBe(EDICAO_NAO_SALVA);
    expect(mensagemDaEdicaoRecusada({ message: "Failed to fetch" })).toBe(EDICAO_NAO_SALVA);
    expect(mensagemDaEdicaoRecusada(null)).toBe(EDICAO_NAO_SALVA);
  });

  it("código de fora da lista não passa a mensagem, mesmo em português", () => {
    expect(mensagemDaEdicaoRecusada({ code: "23505", message: "Já existe." })).toBe(EDICAO_NAO_SALVA);
  });
});

describe("recusaPorClienteExcluido e mensagemDoClienteExcluido", () => {
  it("só o GMK03 é a recusa do cliente excluído", () => {
    expect(recusaPorClienteExcluido({ code: "GMK03", message: CLIENTE_EXCLUIDO })).toBe(true);
    expect(recusaPorClienteExcluido({ code: "GMK02", message: CONTATO_DE_QUEM_DEVE })).toBe(false);
    expect(recusaPorClienteExcluido({ code: "P0001", message: CLIENTE_EXCLUIDO })).toBe(false);
    expect(recusaPorClienteExcluido(null)).toBe(false);
  });

  it("a frase é a do banco; sem ela, a frase local, que é a mesma", () => {
    expect(mensagemDoClienteExcluido({ code: "GMK03", message: CLIENTE_EXCLUIDO })).toBe(CLIENTE_EXCLUIDO);
    expect(mensagemDoClienteExcluido({ code: "GMK03", message: "" })).toBe(CLIENTE_EXCLUIDO);
    expect(mensagemDoClienteExcluido({ code: "GMK03", message: "permission denied for table vendas" })).toBe(CLIENTE_EXCLUIDO);
  });
});

describe("avisoDoFiadoSemCliente", () => {
  it("diz que a venda entrou, quanto de fiado ficou de fora e o que fazer", () => {
    expect(avisoDoFiadoSemCliente(30)).toBe(
      "A venda foi registrada, mas o fiado de R$ 30,00 não entrou: o cliente foi excluído do cadastro nesse meio tempo. Fale com o gerente para combinar a cobrança.",
    );
  });
});

describe("campoEmBrancoNaEdicao", () => {
  it("o nome apagado ou só com espaços diz por quê", () => {
    expect(campoEmBrancoNaEdicao({ nome: "", telefone: "(11) 97777-6666" })).toEqual({ nome: NOME_EM_BRANCO, telefone: null });
    expect(campoEmBrancoNaEdicao({ nome: "   ", telefone: "(11) 97777-6666" })).toEqual({ nome: NOME_EM_BRANCO, telefone: null });
  });

  it("o telefone apagado diz por quê, e o incompleto fica com o aviso que já existe", () => {
    expect(campoEmBrancoNaEdicao({ nome: "João", telefone: "" })).toEqual({ nome: null, telefone: TELEFONE_EM_BRANCO });
    expect(campoEmBrancoNaEdicao({ nome: "João", telefone: "(11) 9" })).toEqual({ nome: null, telefone: null });
  });

  it("preenchido, nada a dizer", () => {
    expect(campoEmBrancoNaEdicao({ nome: "João", telefone: "(11) 97777-6666" })).toEqual({ nome: null, telefone: null });
  });
});
