import { describe, it, expect } from "vitest";
import { validarCnpj, validarConfigFiscal } from "./validarConfigFiscal";

// Config mínima e VÁLIDA — cada teste parte daqui e estraga um campo.
const base = () => ({
  cnpj: "11222333000181",
  ie: "1234567",
  razao_social: "Zé Lanches LTDA",
  uf: "RS",
  codigo_municipio: "4314902",
  municipio: "Porto Alegre",
  logradouro: "Rua das Flores",
  numero_end: "100",
  bairro: "Centro",
  cep: "90000000",
  serie: 1,
  ambiente: 2,
  ativo: false,
});

describe("validarCnpj, dígitos verificadores (módulo 11)", () => {
  it("aceita um CNPJ válido, com e sem máscara", () => {
    expect(validarCnpj("11222333000181")).toBe(true);
    expect(validarCnpj("11.222.333/0001-81")).toBe(true);
  });

  it("rejeita dígito verificador errado", () => {
    expect(validarCnpj("11222333000182")).toBe(false);
  });

  it("rejeita comprimento errado e vazio", () => {
    expect(validarCnpj("123")).toBe(false);
    expect(validarCnpj("")).toBe(false);
    expect(validarCnpj(null)).toBe(false);
  });

  it("rejeita todos os dígitos iguais (passaria no módulo 11, mas é inválido)", () => {
    expect(validarCnpj("00000000000000")).toBe(false);
    expect(validarCnpj("11111111111111")).toBe(false);
  });
});

describe("validarConfigFiscal, obrigatórios e formatos", () => {
  it("config completa e válida → ok, sem erros", () => {
    const { ok, erros } = validarConfigFiscal(base());
    expect(ok).toBe(true);
    expect(erros).toEqual({});
  });

  it("CNPJ ausente/ inválido acusa erro no campo", () => {
    expect(validarConfigFiscal(base()).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), cnpj: "" }).erros.cnpj).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), cnpj: "11222333000182" }).erros.cnpj).toBeTruthy();
  });

  it("IE aceita dígitos (com ou sem máscara); rejeita lixo e vazio", () => {
    expect(validarConfigFiscal({ ...base(), ie: "1234567" }).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), ie: "096/3376393" }).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), ie: "abc" }).erros.ie).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), ie: "" }).erros.ie).toBeTruthy();
  });

  // E-14: quem emite NFC-e precisa de Inscrição Estadual. ISENTO virava IE
  // vazia no XML (o montador só deixa dígitos), e a Sefaz recusa no esquema.
  it("IE ISENTO é recusada para o emitente de NFC-e, com o motivo", () => {
    for (const ie of ["ISENTO", "isento", " Isento "]) {
      const r = validarConfigFiscal({ ...base(), ie });
      expect(r.ok).toBe(false);
      expect(r.erros.ie).toMatch(/Inscrição Estadual/);
    }
  });

  // E-16 e F-13: CRT 4 (MEI) existe no leiaute 4.00.
  it("CRT aceita 1, 2, 3 e 4 (MEI); recusa o resto", () => {
    for (const crt of [1, 2, 3, 4, "4"]) {
      expect(validarConfigFiscal({ ...base(), crt }).erros.crt).toBeUndefined();
    }
    expect(validarConfigFiscal({ ...base(), crt: 5 }).erros.crt).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), crt: 0 }).erros.crt).toBeTruthy();
  });

  it("série fora de 1–999 (ou não-inteira) acusa erro", () => {
    expect(validarConfigFiscal({ ...base(), serie: 0 }).erros.serie).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), serie: 1000 }).erros.serie).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), serie: 1.5 }).erros.serie).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), serie: "" }).erros.serie).toBeTruthy();
  });

  it("ambiente só aceita 1 (produção) ou 2 (homologação)", () => {
    expect(validarConfigFiscal({ ...base(), ambiente: 1 }).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), ambiente: 3 }).erros.ambiente).toBeTruthy();
  });

  it("UF, código IBGE e CEP validam formato", () => {
    expect(validarConfigFiscal({ ...base(), uf: "R" }).erros.uf).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), codigo_municipio: "123" }).erros.codigo_municipio).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), cep: "9000" }).erros.cep).toBeTruthy();
  });

  it("endpoints: formato https:// se preenchidos; obrigatórios só quando ativo", () => {
    // Desligado: URL vazia não é erro, mas URL malformada é.
    expect(validarConfigFiscal({ ...base(), ativo: false }).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), url_autorizacao: "http://x" }).erros.url_autorizacao).toBeTruthy();

    // Ligado sem endpoints → erro em todos (não dá pra emitir sem eles).
    const ligadoSemUrls = validarConfigFiscal({ ...base(), ativo: true });
    expect(ligadoSemUrls.erros.url_autorizacao).toBeTruthy();
    expect(ligadoSemUrls.erros.url_qrcode).toBeTruthy();
    expect(ligadoSemUrls.erros.url_recepcao_evento).toBeTruthy();
    expect(ligadoSemUrls.erros.url_inutilizacao).toBeTruthy();

    // Ligado com endpoints https válidos → ok.
    const ligadoOk = validarConfigFiscal({
      ...base(), ativo: true,
      url_autorizacao: "https://nfce.sefazrs.rs.gov.br/ws/NFeAutorizacao/NFeAutorizacao4.asmx",
      url_qrcode: "https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx",
      url_recepcao_evento: "https://nfce.sefazrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      url_inutilizacao: "https://nfce.sefazrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
    });
    expect(ligadoOk.ok).toBe(true);
  });

  it("csc_id opcional: aceita até 6 dígitos, rejeita não-numérico/longo", () => {
    expect(validarConfigFiscal({ ...base(), csc_id: "" }).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), csc_id: "000001" }).ok).toBe(true);
    expect(validarConfigFiscal({ ...base(), csc_id: "1234567" }).erros.csc_id).toBeTruthy();
    expect(validarConfigFiscal({ ...base(), csc_id: "abc" }).erros.csc_id).toBeTruthy();
  });
});

// ── Rodada 241: emissor de notas por provedor ──────────────────────────
import { oQueFaltaParaEmitir, oQueFaltaParaCadastrarNoEmissor, passoDoEmissor } from "./validarConfigFiscal";

const CONFIG_PRONTA = {
  cnpj: "11222333000181", razao_social: "Zé Lanches LTDA", ie: "1234567", csc_id: "1",
  codigo_municipio: "4314902", municipio: "Porto Alegre", logradouro: "Rua das Flores",
  bairro: "Centro", cep: "90000000", url_autorizacao: "https://a", url_qrcode: "https://q",
};
const CERT_OK = { tem_certificado: true, tem_csc: true };

describe("oQueFaltaParaEmitir com o emissor de notas", () => {
  it("sem emissor informado, igual a antes (Direto na Sefaz)", () => {
    expect(oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK)).toEqual([]);
    expect(oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, { provedor: "sefaz", situacao: null })).toEqual([]);
  });

  it("Brasil NFe ainda não cadastrado: acrescenta o cadastro no emissor", () => {
    const falta = oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, { provedor: "brasilnfe", situacao: "nao_cadastrada" });
    expect(falta).toEqual([{ chave: "emissor", texto: "Cadastrar o estabelecimento no emissor de notas." }]);
  });

  it("Brasil NFe com cadastro recusado também pede o cadastro", () => {
    const falta = oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, { provedor: "brasilnfe", situacao: "recusada" });
    expect(falta.map((f) => f.chave)).toEqual(["emissor"]);
  });

  it("Brasil NFe cadastrado: nada a acrescentar", () => {
    expect(oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, { provedor: "brasilnfe", situacao: "cadastrada" })).toEqual([]);
  });

  it("o item do emissor vem depois do que falta da Sefaz", () => {
    const falta = oQueFaltaParaEmitir({ ...CONFIG_PRONTA, ie: "" }, CERT_OK, { provedor: "brasilnfe", situacao: "nao_cadastrada" });
    expect(falta.map((f) => f.chave)).toEqual(["ie", "emissor"]);
  });
});

describe("oQueFaltaParaCadastrarNoEmissor", () => {
  const agora = new Date("2026-12-22T12:00:00Z");
  const ficha = { valido_ate: "2027-06-01T00:00:00Z", tem_csc: true };

  it("com certificado válido, senha do CSC e IE, nada falta", () => {
    expect(oQueFaltaParaCadastrarNoEmissor({ ie: "123" }, ficha, agora)).toEqual([]);
  });

  it("sem certificado, sem senha do CSC e sem IE, diz as três coisas", () => {
    const falta = oQueFaltaParaCadastrarNoEmissor({ ie: "" }, null, agora);
    expect(falta.map((f) => f.chave)).toEqual(["certificado", "csc", "ie"]);
  });

  it("certificado vencido conta como faltando, com a frase de trocar", () => {
    const falta = oQueFaltaParaCadastrarNoEmissor({ ie: "123" }, { ...ficha, valido_ate: "2026-01-01T00:00:00Z" }, agora);
    expect(falta).toHaveLength(1);
    expect(falta[0].chave).toBe("certificado");
    expect(falta[0].texto).toMatch(/venceu/);
  });

  it("IE ISENTO conta como informada", () => {
    expect(oQueFaltaParaCadastrarNoEmissor({ ie: "ISENTO" }, ficha, agora)).toEqual([]);
  });
});

describe("passoDoEmissor", () => {
  it("Direto na Sefaz ou sem informação: não há passo", () => {
    expect(passoDoEmissor(null)).toBeNull();
    expect(passoDoEmissor({ provedor: "sefaz" })).toBeNull();
  });

  it("Brasil NFe: o passo diz se está cadastrado", () => {
    expect(passoDoEmissor({ provedor: "brasilnfe", situacao: "cadastrada" })).toMatchObject({ chave: "emissor", feito: true });
    expect(passoDoEmissor({ provedor: "brasilnfe", situacao: "nao_cadastrada" })).toMatchObject({ chave: "emissor", feito: false });
    expect(passoDoEmissor({ provedor: "brasilnfe", situacao: "recusada", mensagem: "IE inválida" }).detalhe).toMatch(/IE inválida/);
  });
});

// Ajuste 1 da revisão da rodada 241: sem conseguir ler o emissor, a tela não
// pode afirmar que está tudo pronto.
describe("emissor que não deu para conferir", () => {
  const SEM_LEITURA = { erroLeitura: true };

  it("oQueFaltaParaEmitir acrescenta conferir o emissor", () => {
    const falta = oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, SEM_LEITURA);
    expect(falta).toEqual([{ chave: "emissor", texto: "Conferir o emissor de notas, não deu para ler por onde as notas saem." }]);
  });

  it("passoDoEmissor mostra o passo como não conferido", () => {
    expect(passoDoEmissor(SEM_LEITURA)).toEqual({
      chave: "emissor",
      rotulo: "Emissor de notas",
      feito: false,
      detalhe: "Não deu para conferir por onde as notas saem. Veja o quadro Emissor de notas, mais abaixo.",
    });
  });
});

// Ajuste 2 da revisão da rodada 241: quem tem a permissão Configurações mas
// não é admin nem gerente não pode ler o emissor (42501). Isso não é falha
// técnica: a tela pede para o dono conferir e não afirma que está tudo pronto.
describe("emissor que o usuário não pode ver", () => {
  const SEM_PERMISSAO = { semPermissao: true };

  it("oQueFaltaParaEmitir pede ao dono para conferir, sem falar em leitura falha", () => {
    const falta = oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, SEM_PERMISSAO);
    expect(falta).toEqual([{ chave: "emissor", texto: "Peça ao dono para conferir o emissor de notas." }]);
  });

  it("passoDoEmissor mostra o passo com o pedido ao dono, sem falar em leitura falha", () => {
    const passo = passoDoEmissor(SEM_PERMISSAO);
    expect(passo).toEqual({
      chave: "emissor",
      rotulo: "Emissor de notas",
      feito: false,
      detalhe: "Peça ao dono para conferir o emissor de notas.",
    });
    expect(passo.detalhe).not.toMatch(/Não deu/);
  });

  it("emissor ainda carregando (undefined): sem passo e sem item", () => {
    expect(passoDoEmissor(undefined)).toBeNull();
    expect(oQueFaltaParaEmitir(CONFIG_PRONTA, CERT_OK, undefined)).toEqual([]);
  });
});
