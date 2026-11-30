import { describe, it, expect } from "vitest";
import {
  validarSenha, validarConta, validarEndereco, validarEstabelecimento, validarDocumentoDoPagador, mascararDocumentoDoPagador,
  ETAPAS, etapaInicial, proximaEtapa, etapaAnterior, indiceDaEtapa, MIN_SENHA,
} from "./cadastro";
import { PACOTE_KORA, formatarPrecoPacote } from "./pacote";
import { PACOTE_KORA as PACOTE_DA_BORDA } from "../../../../supabase/functions/_shared/pacoteKora.js";

describe("validarSenha", () => {
  it("pede o mínimo de caracteres", () => {
    expect(validarSenha("a1")).toBe(`Use pelo menos ${MIN_SENHA} caracteres.`);
    expect(validarSenha("")).not.toBeNull();
  });
  it("pede letras e números juntos", () => {
    expect(validarSenha("somenteletras")).toBe("Misture letras e números.");
    expect(validarSenha("12345678")).toBe("Misture letras e números.");
  });
  it("aceita senha com letra e número", () => {
    expect(validarSenha("cafe2026")).toBeNull();
    expect(validarSenha("Pão de queijo 7")).toBeNull();
  });
  it("recusa o que o Auth cortaria em silêncio (mais de 72 bytes)", () => {
    expect(validarSenha("a1".repeat(40))).toBe("Senha muito longa.");
  });
});

describe("validarConta", () => {
  it("devolve todos os erros de uma vez", () => {
    const { valido, erros } = validarConta({ nome: "", email: "x", senha: "1" });
    expect(valido).toBe(false);
    expect(Object.keys(erros).sort()).toEqual(["email", "nome", "senha"]);
  });
  it("aceita conta completa", () => {
    expect(validarConta({ nome: "Maria Souza", email: "maria@bar.com.br", senha: "cafe2026" }).valido).toBe(true);
  });
});

describe("validarEndereco", () => {
  it("vale o endereço que nasce do texto, não o texto cru", () => {
    expect(validarEndereco("Bar do Zé")).toBeNull();
    expect(validarEndereco("!")).not.toBeNull();
  });
  it("recusa rótulo reservado do sistema", () => {
    expect(validarEndereco("console")).toBe("Este endereço é reservado do sistema. Escolha outro.");
    expect(validarEndereco("www")).not.toBeNull();
  });
});

describe("validarEstabelecimento", () => {
  it("não repete o erro no endereço quando o nome é que falta", () => {
    const { erros } = validarEstabelecimento({ estabelecimento: "", endereco: "" });
    expect(erros.estabelecimento).toBeTruthy();
    expect(erros.endereco).toBeUndefined();
  });
  it("aceita nome, endereço e documento válidos", () => {
    expect(validarEstabelecimento({ estabelecimento: "Bar do Zé", endereco: "bardoze", documento: "529.982.247-25" }).valido).toBe(true);
  });

  it("pede CPF ou CNPJ certo de quem paga", () => {
    expect(validarEstabelecimento({ estabelecimento: "Bar do Zé", endereco: "bardoze" }).erros.documento).toMatch(/Informe o CPF/);
    expect(validarDocumentoDoPagador("529.982.247-24")).toMatch(/CPF não está certo/);
    expect(validarDocumentoDoPagador("11.222.333/0001-81")).toBeNull();
    expect(validarDocumentoDoPagador("1234")).toMatch(/11 números/);
    expect(mascararDocumentoDoPagador("11222333000181")).toBe("11.222.333/0001-81");
    expect(mascararDocumentoDoPagador("5299822")).toBe("529.982.2");
  });
});

describe("máquina de etapas", () => {
  it("tem as cinco etapas na ordem do pedido do dono", () => {
    expect(ETAPAS.map((e) => e.id)).toEqual(["conta", "estabelecimento", "pacote", "pagamento", "pronto"]);
  });
  it("sem conta começa do começo", () => {
    expect(etapaInicial({ temSessao: false, situacao: "pronto" })).toBe("conta");
  });
  it("quem volta cai onde parou", () => {
    expect(etapaInicial({ temSessao: true, situacao: "sem_cadastro" })).toBe("estabelecimento");
    expect(etapaInicial({ temSessao: true, situacao: null })).toBe("estabelecimento");
    expect(etapaInicial({ temSessao: true, situacao: "aguardando_pagamento" })).toBe("pagamento");
    expect(etapaInicial({ temSessao: true, situacao: "pagamento_recusado" })).toBe("pagamento");
    expect(etapaInicial({ temSessao: true, situacao: "pronto" })).toBe("pronto");
  });
  it("avança uma por vez e para no fim", () => {
    expect(proximaEtapa("conta")).toBe("estabelecimento");
    expect(proximaEtapa("pacote")).toBe("pagamento");
    expect(proximaEtapa("pronto")).toBeNull();
    expect(proximaEtapa("inexistente")).toBeNull();
  });
  it("não volta para a conta já criada nem sai do pronto", () => {
    expect(etapaAnterior("estabelecimento")).toBeNull();
    expect(etapaAnterior("pronto")).toBeNull();
    expect(etapaAnterior("conta")).toBeNull();
    expect(etapaAnterior("pacote")).toBe("estabelecimento");
    expect(etapaAnterior("pagamento")).toBe("pacote");
  });
  it("sabe o índice de cada etapa", () => {
    expect(indiceDaEtapa("conta")).toBe(0);
    expect(indiceDaEtapa("pronto")).toBe(4);
    expect(indiceDaEtapa("x")).toBe(-1);
  });
});

describe("pacote único", () => {
  it("a tela e a função que cobra leem o MESMO preço", () => {
    expect(PACOTE_KORA).toBe(PACOTE_DA_BORDA);
    expect(PACOTE_KORA.precoMensal).toBeGreaterThan(0);
  });
  it("formata o preço para a tela", () => {
    expect(formatarPrecoPacote(299)).toBe("R$ 299");
    expect(formatarPrecoPacote(299.9)).toBe("R$ 299,90");
    expect(formatarPrecoPacote(1397)).toBe("R$ 1.397");
    expect(formatarPrecoPacote("x")).toBe("");
  });
});
