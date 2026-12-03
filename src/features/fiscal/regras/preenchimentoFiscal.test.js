import { describe, it, expect } from "vitest";
import { camposDaConsultaCnpj, camposParaPreencher, oQueFaltaParaEmitir, passosDaEmissao } from "./preenchimentoFiscal";
import { enderecosDaSefaz, enderecosAoTrocarAmbiente } from "./enderecosSefaz";

const RECEITA = {
  razao_social: "BAR DO ZE LTDA", nome_fantasia: "Bar do Zé", uf: "rs", codigo_municipio_ibge: 4314902,
  municipio: "PORTO ALEGRE", descricao_tipo_de_logradouro: "RUA", logradouro: "DOS ANDRADAS", numero: "100",
  complemento: "", bairro: "CENTRO", cep: "90020-000", ddd_telefone_1: "5133334444", opcao_pelo_simples: true,
};

describe("camposDaConsultaCnpj", () => {
  it("traduz a resposta da Receita para a configuração fiscal", () => {
    expect(camposDaConsultaCnpj(RECEITA)).toEqual({
      razao_social: "BAR DO ZE LTDA", nome_fantasia: "Bar do Zé", uf: "RS", codigo_municipio: "4314902",
      municipio: "PORTO ALEGRE", logradouro: "RUA DOS ANDRADAS", numero_end: "100", bairro: "CENTRO",
      cep: "90020000", fone: "5133334444", crt: 1,
    });
  });

  it("regime normal quando não é do Simples; sem número vira S/N; resposta vazia não quebra", () => {
    const r = camposDaConsultaCnpj({ ...RECEITA, opcao_pelo_simples: false, numero: "" });
    expect(r.crt).toBe(3);
    expect(r.numero_end).toBe("S/N");
    expect(camposDaConsultaCnpj(null)).toEqual({});
    expect(camposDaConsultaCnpj({ opcao_pelo_simples: null, cep: "123" })).toEqual({});
  });
});

describe("camposParaPreencher", () => {
  it("só preenche o que está vazio, nunca passa por cima do que foi digitado", () => {
    expect(camposParaPreencher({ razao_social: "Minha Razão", bairro: " " }, { razao_social: "OUTRA", bairro: "CENTRO", ie: "" }))
      .toEqual({ bairro: "CENTRO" });
  });
});

describe("oQueFaltaParaEmitir", () => {
  const completo = {
    cnpj: "1", razao_social: "x", codigo_municipio: "4314902", municipio: "x", logradouro: "x", bairro: "x", cep: "1",
    ie: "123", csc_id: "1", ...enderecosDaSefaz("RS", 2),
  };

  it("nada falta quando tudo está lá", () => {
    expect(oQueFaltaParaEmitir(completo, { tem_certificado: true, tem_csc: true })).toEqual([]);
  });

  it("sem nada, pede o certificado, a IE e o CSC", () => {
    expect(oQueFaltaParaEmitir(null, null).map((f) => f.chave)).toEqual(["certificado", "ie", "csc", "sefaz"]);
  });

  it("com certificado e sem endereço, pede para conferir os dados", () => {
    const sem = { ...completo, bairro: "" };
    expect(oQueFaltaParaEmitir(sem, { tem_certificado: true, tem_csc: true }).map((f) => f.chave)).toEqual(["dados"]);
  });
});

describe("enderecos da Sefaz", () => {
  it("RS em produção e em homologação; UF fora da tabela devolve null", () => {
    expect(enderecosDaSefaz("rs", 1).url_autorizacao).toMatch(/^https:\/\/nfce\.sefazrs/);
    expect(enderecosDaSefaz("RS", 2).url_autorizacao).toMatch(/homologacao/);
    expect(enderecosDaSefaz("ZZ", 1)).toBeNull();
  });

  it("trocar de ambiente leva os endereços junto, mas não mexe no que foi digitado à mão", () => {
    const cfg = { uf: "RS", ambiente: 2, ...enderecosDaSefaz("RS", 2), url_qrcode: "https://outro.exemplo/qr" };
    const m = enderecosAoTrocarAmbiente(cfg, 1);
    expect(m.url_autorizacao).toBe(enderecosDaSefaz("RS", 1).url_autorizacao);
    expect(m.url_qrcode).toBeUndefined();
    expect(enderecosAoTrocarAmbiente({ uf: "ZZ", ambiente: 2 }, 1)).toEqual({});
  });
});

describe("passosDaEmissao", () => {
  it("sem certificado, o primeiro passo diz que não há certificado guardado", () => {
    const p = passosDaEmissao({ uf: "RS", ambiente: 2 }, null);
    expect(p[0]).toMatchObject({ chave: "certificado", feito: false });
    expect(p[0].detalhe).toMatch(/Nenhum certificado guardado/);
    expect(p.find((x) => x.chave === "ativo").feito).toBe(false);
  });

  it("com certificado, mostra o tipo, o titular, o CNPJ e a validade", () => {
    const p = passosDaEmissao({ uf: "RS", ambiente: 2, razao_social: "BAR DO ZE LTDA", municipio: "PORTO ALEGRE" },
      { titular: "BAR DO ZE LTDA", cnpj: "11222333000181", valido_ate: "2027-12-01T12:00:00Z", tem_csc: false });
    expect(p[0]).toMatchObject({ feito: true });
    expect(p[0].detalhe).toBe("A1 (arquivo) de BAR DO ZE LTDA, CNPJ 11.222.333/0001-81, vale até 01/12/2027.");
    expect(p.find((x) => x.chave === "csc").detalhe).toMatch(/ID e a senha/);
  });
});
