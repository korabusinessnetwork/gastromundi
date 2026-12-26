import { describe, it, expect } from "vitest";
import {
  CODIGO_CONTATO_SO_GERENCIA,
  CODIGO_CLIENTE_EXCLUIDO,
  CONTATO_SO_GERENCIA,
  CLIENTE_EXCLUIDO,
  EDICAO_NAO_SALVA,
  NOME_EM_BRANCO,
  NOME_SEM_LETRA,
  TELEFONE_EM_BRANCO,
  MOTIVO_CLIENTE_EXCLUIDO,
  VENDA_GUARDADA_CLIENTE_EXCLUIDO,
  CLIENTE_EXCLUIDO_SAIU_DA_VENDA,
  mensagemDaEdicaoRecusada,
  recusaPorClienteExcluido,
  mensagemDoClienteExcluido,
  avisoDoFiadoSemCliente,
  campoEmBrancoNaEdicao,
  receitaSemOClienteExcluido,
  nomeSemLetraNemAlgarismo,
} from "./clienteComFiado";

/**
 * Rodada 313: só a gerência deixa um cliente sem nome ou com telefone inválido
 * (GMK02; até o ajuste da revisão, só o cliente com fiado), e o cliente excluído
 * não recebe venda nem fiado (GMK03). As frases são as do
 * banco (20270426), conferidas byte a byte pelo guarda
 * src/lib/clienteComFiadoProtegidoSqlGuard.test.js.
 */
describe("os códigos e as frases da rodada 313", () => {
  it("os códigos são da família GM, dos clientes", () => {
    expect(CODIGO_CONTATO_SO_GERENCIA).toBe("GMK02");
    expect(CODIGO_CLIENTE_EXCLUIDO).toBe("GMK03");
    expect(MOTIVO_CLIENTE_EXCLUIDO).toBe("cliente_excluido");
  });

  it("a recusa do contato não fala de fiado: ela vale para qualquer cliente (ajuste da revisão)", () => {
    expect(CONTATO_SO_GERENCIA).toBe("Só o gerente ou o administrador pode deixar o cliente sem nome ou com um telefone inválido.");
    expect(CONTATO_SO_GERENCIA).not.toMatch(/fiado|deve/);
  });

  it("as frases de tela não têm travessão nem nome de tabela", () => {
    const frases = [CONTATO_SO_GERENCIA, CLIENTE_EXCLUIDO, EDICAO_NAO_SALVA, NOME_EM_BRANCO, NOME_SEM_LETRA, TELEFONE_EM_BRANCO,
      VENDA_GUARDADA_CLIENTE_EXCLUIDO, CLIENTE_EXCLUIDO_SAIU_DA_VENDA, avisoDoFiadoSemCliente(30)];
    for (const f of frases) expect(f, f).not.toMatch(/—|clientes|lancamentos|anonimizado|GMK/);
  });
});

describe("mensagemDaEdicaoRecusada", () => {
  it("a recusa do contato vem com a frase do banco", () => {
    expect(mensagemDaEdicaoRecusada({ code: "GMK02", message: CONTATO_SO_GERENCIA })).toBe(CONTATO_SO_GERENCIA);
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
    expect(recusaPorClienteExcluido({ code: "GMK02", message: CONTATO_SO_GERENCIA })).toBe(false);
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

  // Ajuste da revisão: o nome sem nenhuma letra nem algarismo, com caracteres que
  // o trim não tira, deixava o Salvar livre e o banco recusava depois.
  it("o nome sem letra nem algarismo diz que precisa de uma letra ou um número", () => {
    expect(campoEmBrancoNaEdicao({ nome: "\u2800", telefone: "(11) 97777-6666" })).toEqual({ nome: NOME_SEM_LETRA, telefone: null });
    expect(campoEmBrancoNaEdicao({ nome: "---", telefone: "(11) 97777-6666" })).toEqual({ nome: NOME_SEM_LETRA, telefone: null });
  });
});

// Ajuste da revisão: o mesmo critério do banco (a 20270426 conta as letras e os
// algarismos pela classificação dele, depois de tirar os preenchimentos do
// coreano). A lista que o cenário 197 passa pelo banco é conferida no guarda.
describe("nomeSemLetraNemAlgarismo", () => {
  it("o vazio, os espaços, os invisíveis de qualquer faixa e a pontuação sozinha não têm letra", () => {
    for (const nome of ["", "   ", "\u00a0\u3000", "\u2800", "\u17b4\u17b5", "\u180b\u180f", "\ufff0\ufffb", "\u0001\u001f\u007f\u009f",
      "\u{e0020}\u{1d173}", "\u3164\u115f\u1160\uffa0", "...", "-", "\u00b9\u00bd", null, undefined]) {
      expect(nomeSemLetraNemAlgarismo(nome), JSON.stringify(nome)).toBe(true);
    }
  });

  it("letra de qualquer escrita, acentuada ou não, e algarismo valem", () => {
    for (const nome of ["Ana", "É", "Ó", "\u674e", "Иван", "123", "Ana\u200cLu", "\u3164B", "\u2160", "\u0661", "Jose\u0301"]) {
      expect(nomeSemLetraNemAlgarismo(nome), nome).toBe(false);
    }
  });
});

// Ajuste 1 da revisão: a receita de Pix, dinheiro ou cartão recusada porque o
// cliente foi excluído entre a venda e a receita. O dinheiro foi recebido, e a
// receita não precisa do cliente: ela é gravada de novo, com o mesmo id, sem ele.
describe("receitaSemOClienteExcluido", () => {
  const RECUSA = { code: "GMK03", message: CLIENTE_EXCLUIDO };
  const recebida = { id: "l-1", tipo: "receita", categoria: "vendas", valor: 30, status: "recebido", origem: "venda", venda_id: "v-1", cliente_id: "c-9" };

  it("a receita recebida recusada pelo cliente excluído volta sem o cliente, com o mesmo id e o resto igual", () => {
    expect(receitaSemOClienteExcluido(recebida, RECUSA)).toEqual({ ...recebida, cliente_id: null });
  });

  it("o fiado não: a conta a receber precisa de um dono, e o aviso do fiado cuida dele", () => {
    expect(receitaSemOClienteExcluido({ ...recebida, status: "previsto" }, RECUSA)).toBeNull();
  });

  it("outra recusa, sem recusa ou sem cliente, nada a regravar", () => {
    expect(receitaSemOClienteExcluido(recebida, { code: "42501", message: "x" })).toBeNull();
    expect(receitaSemOClienteExcluido(recebida, null)).toBeNull();
    expect(receitaSemOClienteExcluido({ ...recebida, cliente_id: null }, RECUSA)).toBeNull();
    expect(receitaSemOClienteExcluido({ ...recebida, tipo: "despesa" }, RECUSA)).toBeNull();
  });
});

describe("CLIENTE_EXCLUIDO_SAIU_DA_VENDA", () => {
  it("diz o que aconteceu e a próxima ação, sem mandar escolher cliente onde não há seletor", () => {
    expect(CLIENTE_EXCLUIDO_SAIU_DA_VENDA).toBe(
      "Este cliente foi excluído do cadastro e saiu desta venda. Confirme o pagamento de novo para registrar a venda sem cliente.",
    );
    expect(CLIENTE_EXCLUIDO_SAIU_DA_VENDA).not.toMatch(/Escolha outro cliente/);
  });
});
