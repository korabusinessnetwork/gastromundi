import { describe, it, expect } from "vitest";
import {
  camposDaConsultaCnpj, camposParaPreencher, oQueFaltaParaEmitir, passosDaEmissao,
  soDigitos, faltasDoImposto, impostoDoProdutoPronto, contarProdutosComImposto, produtosQueVaoNaNota,
  situacaoDoCertificadoNaNota, emissaoLigadaDeVerdade, oQueImpedeLigar, AVISO_DELIVERY,
} from "./preenchimentoFiscal";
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
    expect(p.find((x) => x.chave === "csc").detalhe).toMatch(/número e a senha/);
  });
});


// ── Frente 3 do raio-x: impostos dos produtos, certificado e portão da nota ──

const AGORA = new Date("2026-12-21T12:00:00-03:00");
const FICHA_OK = { titular: "BAR", cnpj: "11222333000181", valido_ate: "2027-12-01T12:00:00Z", tem_csc: true };
const FICHA_VENCIDA = { ...FICHA_OK, valido_ate: "2026-12-16T12:00:00Z" };
const FICHA_VENCENDO = { ...FICHA_OK, valido_ate: "2027-01-10T12:00:00Z" };
const CONFIG_OK = {
  cnpj: "1", razao_social: "BAR", codigo_municipio: "4314902", municipio: "PORTO ALEGRE", logradouro: "x", bairro: "x",
  cep: "1", ie: "123", csc_id: "1", uf: "RS", ambiente: 2, crt: 1, ...enderecosDaSefaz("RS", 2),
};

describe("soDigitos", () => {
  it("tira ponto, traço e espaço do que o dono digitou", () => {
    expect(soDigitos("2106.90.90")).toBe("21069090");
    expect(soDigitos(" 5.102 ")).toBe("5102");
    expect(soDigitos(null)).toBe("");
  });
});

describe("faltasDoImposto e impostoDoProdutoPronto (T-1, E-11, E-8)", () => {
  const simples = { ncm: "21069090", cfop: "5102", csosn: "102" };

  it("pronto só com NCM, CFOP e a situação do ICMS do regime", () => {
    expect(impostoDoProdutoPronto(simples, 1)).toBe(true);
    expect(impostoDoProdutoPronto({ ncm: "21069090" }, 1)).toBe(false);
    expect(impostoDoProdutoPronto({ ncm: "21069090", cfop: "5102" }, 1)).toBe(false);
    expect(impostoDoProdutoPronto(null, 1)).toBe(false);
  });

  it("Simples e MEI pedem CSOSN; regime normal e acima do sublimite pedem CST (E-16)", () => {
    expect(impostoDoProdutoPronto(simples, 4)).toBe(true);
    expect(impostoDoProdutoPronto(simples, 3)).toBe(false);
    expect(impostoDoProdutoPronto(simples, 2)).toBe(false);
    expect(impostoDoProdutoPronto({ ncm: "21069090", cfop: "5102", cst_icms: "00" }, 3)).toBe(true);
    expect(faltasDoImposto(simples, 3).map((f) => f.campo)).toEqual(["cst_icms"]);
  });

  it("sem o regime da empresa, aceita CSOSN ou CST", () => {
    expect(impostoDoProdutoPronto(simples, null)).toBe(true);
    expect(faltasDoImposto({ ncm: "21069090", cfop: "5102" }, "").map((f) => f.campo)).toEqual(["icms"]);
  });

  it("NCM precisa de 8 números e CFOP de 4, começando com 5; ponto não conta (E-11)", () => {
    expect(faltasDoImposto({ ...simples, ncm: "2106909" }, 1)[0]).toMatchObject({ campo: "ncm" });
    expect(faltasDoImposto({ ...simples, ncm: "2106.90.90" }, 1)).toEqual([]);
    expect(faltasDoImposto({ ...simples, cfop: "510" }, 1)[0]).toMatchObject({ campo: "cfop" });
    expect(faltasDoImposto({ ...simples, cfop: "6102" }, 1)[0].texto).toMatch(/começa com 5/);
    expect(faltasDoImposto({ ...simples, cfop: "5.102" }, 1)).toEqual([]);
  });

  it("código de substituição tributária cobra o CEST com 7 números (E-8)", () => {
    const st = { ncm: "22021000", cfop: "5405", csosn: "500" };
    expect(faltasDoImposto(st, 1).map((f) => f.campo)).toEqual(["cest"]);
    expect(faltasDoImposto({ ...st, cest: "03.007.00" }, 1)).toEqual([]);
    expect(faltasDoImposto({ ncm: "22021000", cfop: "5405", cst_icms: "60" }, 3).map((f) => f.campo)).toEqual(["cest"]);
    expect(faltasDoImposto({ ...simples, cest: "123" }, 1).map((f) => f.campo)).toEqual(["cest"]);
  });
});

describe("produtos no quadro (T-1)", () => {
  const produtos = [
    { id: 1, category: "Lanches" }, { id: 2, category: "Bebidas" }, { id: 3, category: "Produção" }, { id: 4, category: "Insumo" },
  ];
  it("Produção e Insumo não vão na nota", () => {
    expect(produtosQueVaoNaNota(produtos).map((p) => p.id)).toEqual([1, 2]);
  });
  it("conta só os prontos de verdade, não os que têm só o NCM", () => {
    const porItem = { 1: { ncm: "21069090", cfop: "5102", csosn: "102" }, 2: { ncm: "22021000" }, 3: { ncm: "1", cfop: "5102", csosn: "102" } };
    expect(contarProdutosComImposto(produtos, porItem, 1)).toEqual({ prontos: 1, total: 2 });
  });
});

describe("certificado na nota (T-9, S-8)", () => {
  it("diz se falta, venceu, vence logo ou vale", () => {
    expect(situacaoDoCertificadoNaNota(null, AGORA).tipo).toBe("falta");
    expect(situacaoDoCertificadoNaNota(FICHA_VENCIDA, AGORA)).toMatchObject({ tipo: "vencido", data: "16/12/2026" });
    expect(situacaoDoCertificadoNaNota(FICHA_VENCENDO, AGORA)).toMatchObject({ tipo: "vence_logo", data: "10/01/2027" });
    expect(situacaoDoCertificadoNaNota(FICHA_OK, AGORA).tipo).toBe("valido");
  });

  it("certificado vencido é o que falta para emitir", () => {
    const falta = oQueFaltaParaEmitir(CONFIG_OK, { tem_certificado: true, tem_csc: true, valido_ate: FICHA_VENCIDA.valido_ate }, { agora: AGORA });
    expect(falta.map((f) => f.chave)).toEqual(["certificado"]);
    expect(falta[0].texto).toMatch(/venceu em 16\/12\/2026/);
  });

  it("no quadro, vencido e vencendo contam como Falta, com a data", () => {
    const vencido = passosDaEmissao(CONFIG_OK, FICHA_VENCIDA, { agora: AGORA })[0];
    expect(vencido).toMatchObject({ chave: "certificado", feito: false });
    expect(vencido.detalhe).toMatch(/Venceu em 16\/12\/2026/);
    const vencendo = passosDaEmissao(CONFIG_OK, FICHA_VENCENDO, { agora: AGORA })[0];
    expect(vencendo.feito).toBe(false);
    expect(vencendo.detalhe).toMatch(/Vence em 10\/01\/2027/);
    expect(passosDaEmissao(CONFIG_OK, FICHA_OK, { agora: AGORA })[0].feito).toBe(true);
  });
});

describe("passo dos produtos no quadro (T-1)", () => {
  it("mostra quantos produtos têm imposto, e Tudo pronto não acontece com produto faltando", () => {
    const p = passosDaEmissao(CONFIG_OK, FICHA_OK, { agora: AGORA, produtos: { prontos: 3, total: 10 } });
    const passo = p.find((x) => x.chave === "produtos");
    expect(passo).toMatchObject({ feito: false, rotulo: "Impostos dos produtos" });
    expect(passo.detalhe).toMatch(/^3 de 10 produtos/);
    expect(oQueFaltaParaEmitir(CONFIG_OK, { tem_certificado: true, tem_csc: true }, { produtos: { prontos: 3, total: 10 } }).map((f) => f.chave))
      .toEqual(["produtos"]);
    expect(passosDaEmissao(CONFIG_OK, FICHA_OK, { agora: AGORA, produtos: { prontos: 10, total: 10 } }).find((x) => x.chave === "produtos").feito).toBe(true);
  });

  it("sem a contagem (leitura falhou), o passo não aparece em vez de mentir", () => {
    expect(passosDaEmissao(CONFIG_OK, FICHA_OK, { agora: AGORA }).some((x) => x.chave === "produtos")).toBe(false);
  });
});

describe("portão da nota (T-2, decisão 054)", () => {
  it("ligada de verdade é emissão ligada e certificado válido, sem olhar o adicional", () => {
    expect(emissaoLigadaDeVerdade({ ativo: true }, FICHA_OK, AGORA)).toBe(true);
    expect(emissaoLigadaDeVerdade({ ativo: true }, FICHA_VENCENDO, AGORA)).toBe(true);
    expect(emissaoLigadaDeVerdade({ ativo: true }, FICHA_VENCIDA, AGORA)).toBe(false);
    expect(emissaoLigadaDeVerdade({ ativo: true }, null, AGORA)).toBe(false);
    expect(emissaoLigadaDeVerdade({ ativo: false }, FICHA_OK, AGORA)).toBe(false);
  });

  it("o passo Emissão ligada só fica feito com o certificado válido, e diz por que não", () => {
    const ligadaVencida = passosDaEmissao({ ...CONFIG_OK, ativo: true }, FICHA_VENCIDA, { agora: AGORA }).find((x) => x.chave === "ativo");
    expect(ligadaVencida.feito).toBe(false);
    expect(ligadaVencida.detalhe).toMatch(/certificado/);
    expect(passosDaEmissao({ ...CONFIG_OK, ativo: true }, FICHA_OK, { agora: AGORA }).find((x) => x.chave === "ativo").feito).toBe(true);
  });
});

describe("oQueImpedeLigar (T-8)", () => {
  it("sem certificado, vencido ou configuração faltando, diz o motivo", () => {
    expect(oQueImpedeLigar(CONFIG_OK, null, AGORA)[0]).toMatch(/certificado digital/);
    expect(oQueImpedeLigar(CONFIG_OK, FICHA_VENCIDA, AGORA)[0]).toMatch(/venceu em 16\/12\/2026/);
    expect(oQueImpedeLigar({ ...CONFIG_OK, ie: "" }, FICHA_OK, AGORA)).toEqual(["Informar a Inscrição Estadual."]);
  });
  it("tudo certo, nada impede; produto sem imposto não trava a chave", () => {
    expect(oQueImpedeLigar(CONFIG_OK, FICHA_OK, AGORA)).toEqual([]);
    expect(oQueImpedeLigar(CONFIG_OK, FICHA_VENCENDO, AGORA)).toEqual([]);
  });
});

describe("aviso do delivery (C-7)", () => {
  it("diz que o delivery ainda não emite nota", () => {
    expect(AVISO_DELIVERY).toMatch(/delivery ainda não saem com nota/);
  });
});
