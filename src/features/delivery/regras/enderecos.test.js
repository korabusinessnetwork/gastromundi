// Rodada do delivery de 18/12/2026, item 6. A resposta do ViaCEP só
// preenchia campo vazio, e o endereço lembrado do último pedido nunca era
// trocado pelo do CEP novo. enderecoDoCep decide o que muda.
import { describe, it, expect } from "vitest";
import { enderecoDoCep } from "./enderecos";

const CASA = {
  cidade: "Porto Alegre/RS",
  bairro: "Centro",
  rua: "Rua dos Andradas",
  numero: "1001",
  complemento: "Ap 3",
};

const TRABALHO = {
  bairro: "Jardim Botânico",
  logradouro: "Avenida Bento Gonçalves",
  cidade: "Porto Alegre",
  uf: "RS",
};

describe("enderecoDoCep", () => {
  it("CEP novo troca cidade, bairro e rua, e tira número e complemento da rua velha", () => {
    expect(enderecoDoCep({ antes: CASA, agora: CASA, viaCep: TRABALHO, cepNovo: true })).toEqual({
      cidade: "Porto Alegre/RS",
      bairro: "Jardim Botânico",
      rua: "Avenida Bento Gonçalves",
      numero: "",
      complemento: "",
    });
  });

  it("o que foi digitado depois de trocar o CEP fica", () => {
    const agora = { ...CASA, bairro: "Partenon", numero: "500", complemento: "Fundos" };
    // Número e complemento digitados agora nem entram no que muda.
    expect(enderecoDoCep({ antes: CASA, agora, viaCep: TRABALHO, cepNovo: true })).toEqual({
      cidade: "Porto Alegre/RS",
      bairro: "Partenon",
      rua: "Avenida Bento Gonçalves",
    });
  });

  it("mesma rua com outra grafia de acento ou espaço não apaga o número", () => {
    const antes = { ...CASA, rua: "rua  dos andradas" };
    const patch = enderecoDoCep({
      antes,
      agora: antes,
      viaCep: { ...TRABALHO, logradouro: "Rua dos Andradas", bairro: "Centro Histórico" },
      cepNovo: true,
    });
    expect(patch.rua).toBe("Rua dos Andradas");
    expect(patch).not.toHaveProperty("numero");
    expect(patch).not.toHaveProperty("complemento");
  });

  it("rua vazia que ganhou a do CEP não é troca: o número digitado antes fica", () => {
    const antes = { cidade: "", bairro: "", rua: "", numero: "250", complemento: "" };
    const patch = enderecoDoCep({ antes, agora: antes, viaCep: TRABALHO, cepNovo: true });
    expect(patch.rua).toBe("Avenida Bento Gonçalves");
    expect(patch).not.toHaveProperty("numero");
  });

  it("CEP geral de outra cidade limpa bairro, rua, número e complemento", () => {
    const geral = { bairro: "", logradouro: "", cidade: "Gramado", uf: "RS" };
    expect(enderecoDoCep({ antes: CASA, agora: CASA, viaCep: geral, cepNovo: true })).toEqual({
      cidade: "Gramado/RS",
      bairro: "",
      rua: "",
      numero: "",
      complemento: "",
    });
  });

  it("CEP geral da mesma cidade deixa bairro e rua como estão", () => {
    const geral = { bairro: "", logradouro: "", cidade: "Porto Alegre", uf: "RS" };
    expect(enderecoDoCep({ antes: CASA, agora: CASA, viaCep: geral, cepNovo: true })).toEqual({
      cidade: "Porto Alegre/RS",
      bairro: "Centro",
      rua: "Rua dos Andradas",
    });
  });

  it("CEP geral sem cidade na tela não apaga o bairro que a pessoa já digitou", () => {
    const antes = { cidade: "", bairro: "Centro", rua: "", numero: "", complemento: "" };
    const geral = { bairro: "", logradouro: "", cidade: "Gramado", uf: "RS" };
    const patch = enderecoDoCep({ antes, agora: antes, viaCep: geral, cepNovo: true });
    expect(patch.bairro).toBe("Centro");
    expect(patch.cidade).toBe("Gramado/RS");
  });

  it("o mesmo CEP do endereço na tela só completa o que está vazio", () => {
    const agora = { ...CASA, rua: "" };
    expect(
      enderecoDoCep({
        antes: agora,
        agora,
        viaCep: { ...TRABALHO, bairro: "Centro Histórico", logradouro: "Rua dos Andradas" },
        cepNovo: false,
      })
    ).toEqual({ cidade: "Porto Alegre/RS", bairro: "Centro", rua: "Rua dos Andradas" });
  });
});
