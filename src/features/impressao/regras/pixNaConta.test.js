import { describe, it, expect } from "vitest";
import QRCode from "qrcode";
import { montarCodigoPix } from "@/features/caixa/regras/codigoPix";
import { montarComprovantePagamento, montarCupomPreNota } from "../dados/impressao";
import { resolverBlocosComanda } from "./layoutComanda";
import { formatarComprovanteEscpos, montarPapelEscpos } from "./escposFormatador";
import { renderizarRecibo } from "./renderizar";
import { linhasDoPapel, papelDoDocumento } from "./motorDocumento";
import { colunasEscpos } from "./largura";
import { moduloDoQrCode, resultadoDoQrCode } from "./pixNaConta";

// Rodada 323: o QR Code do Pix na conta impressa, da mesma lista de blocos para
// o navegador e para a térmica.

const CHAVE = { tipo: "cpf", chave: "52998224725", nome: "Cantina da Praca", cidade: "Sao Paulo" };
const VENDA = {
  comanda: "42",
  items: [{ name: "Prato do dia", qty: 2, price: 32.5 }, { name: "Refrigerante", qty: 1, price: 6 }],
  valorTaxa: 7.1, valorAjuste: 0, ajuste: null, total: 78.1,
  pagamentos: [{ metodo: null, valor: 78.1, troco: 0 }],
};
const TENANT = { nome: "Cantina da Praça", tema: {} };
const AGORA = new Date(2026, 11, 25, 21, 30);
const pixDe = (valor) => ({ codigo: montarCodigoPix({ ...CHAVE, valor }), valor, nome: CHAVE.nome });
const conta = (extra = {}, config = {}) => ({
  ...montarCupomPreNota({ venda: VENDA, tenant: TENANT, configImpressao: config, pix: pixDe(78.1) }), agora: AGORA, ...extra,
});
const tipos = (doc) => resolverBlocosComanda(doc.layout, doc).map((b) => b.tipo);

describe("o QR Code do Pix na lista de blocos da conta", () => {
  it("sai logo abaixo do total, com o valor da conta", () => {
    const blocos = resolverBlocosComanda(conta().layout, conta());
    const total = blocos.findIndex((b) => b.rotulo === "TOTAL");
    expect(blocos[total].valor).toBe("R$ 78,10");
    expect(blocos[total + 1]).toMatchObject({ tipo: "pix", codigo: pixDe(78.1).codigo });
    expect(blocos[total + 1].textos).toEqual({
      titulo: "Pague com Pix",
      valor: "R$ 78,10",
      recebe: "Recebe: Cantina da Praca",
      como: "Leia o QR Code no aplicativo do seu banco e avise quem atende você.",
      validade: "Vale só para esta conta, impressa em 25/12 às 21:30. Já pagou? Não pague de novo.",
    });
  });

  it("com o TOTAL escondido no layout, o QR Code ainda sai, no fim", () => {
    const layoutComanda = [{ tipo: "itens" }, { tipo: "total", visivel: false }, { tipo: "rodape", texto: "Volte sempre" }];
    expect(tipos(conta({}, { layoutComanda }))).toEqual(["itens", "texto", "pix"]);
  });

  it("a conta sem Pix sai como sempre saiu", () => {
    const semPix = montarCupomPreNota({ venda: VENDA, tenant: TENANT, configImpressao: {} });
    expect(semPix).not.toHaveProperty("pix");
    expect(tipos(semPix)).not.toContain("pix");
  });

  it("o comprovante de depois de pagar nunca leva QR Code, nem se alguém mandar", () => {
    const doc = { ...montarComprovantePagamento({ venda: VENDA, tenant: TENANT, configImpressao: {} }), pix: pixDe(78.1) };
    expect(tipos(doc)).not.toContain("pix");
  });

  it("QR Code de outro valor não sai: papel e código dizem o mesmo", () => {
    expect(tipos(conta({ pix: pixDe(78.11) }))).not.toContain("pix");
    // Conta zerada pelo desconto: o papel mostra o subtotal no TOTAL (defeito
    // antigo, no spec), e cobrar esse valor seria cobrar errado.
    const zerada = montarCupomPreNota({ venda: { ...VENDA, total: 0 }, tenant: TENANT, configImpressao: {}, pix: { ...pixDe(78.1), valor: 0 } });
    expect(tipos(zerada)).not.toContain("pix");
  });

  it("sem o código, nenhum bloco", () => {
    expect(tipos(conta({ pix: { codigo: null, valor: 78.1, nome: "X" } }))).not.toContain("pix");
    expect(tipos(conta({ pix: "lixo" }))).not.toContain("pix");
  });
});

describe("no papel do navegador", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
  const html = (extra) => renderizarRecibo(conta({ pix: { ...pixDe(78.1), svg, ...extra } }));

  it("o desenho entra como imagem, com o valor no texto alternativo", () => {
    const pagina = html();
    expect(pagina).toContain(`src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replaceAll("'", "&#39;")}"`);
    expect(pagina).toContain('alt="QR Code do Pix de R$ 78,10"');
    expect(pagina).toContain("Pague com Pix");
    expect(pagina).toContain("Recebe: Cantina da Praca");
  });

  it("sem o desenho, não sobra texto de Pix no papel", () => {
    const pagina = html({ svg: undefined });
    expect(pagina).not.toContain("Pague com Pix");
    expect(pagina).toContain("TOTAL");
  });

  it("a chave não aparece escrita: pode ser o CPF do dono", () => {
    const pagina = html().replace(/src="[^"]*"/g, "");
    expect(pagina).not.toContain("52998224725");
    expect(pagina).not.toContain("529.982.247-25");
  });

  it("nome de quem recebe não vira código na página", () => {
    expect(html({ nome: '<img src=x onerror="a()">' })).not.toContain("<img src=x");
  });
});

describe("na térmica", () => {
  it.each([[58, 32], [80, 48]])("papel de %d mm: as linhas são as de sempre, e o QR Code vai à parte", (mm, colunas) => {
    const doc = conta();
    const semPix = { ...doc, pix: undefined };
    const papel = montarPapelEscpos(doc, colunas);
    // Programa antigo só lê `linhas`: elas não mudam em nada.
    expect(papel.linhas).toEqual(formatarComprovanteEscpos(semPix, colunas));
    expect(formatarComprovanteEscpos(doc, colunas)).toEqual(papel.linhas);
    expect(papel.linhas.join("\n")).not.toMatch(/pix/i);
    expect(papel.linhas[papel.qrCode.depoisDaLinha - 1]).toMatch(/^TOTAL\s+R\$ 78,10$/);
    expect(papel.qrCode.texto).toBe(pixDe(78.1).codigo);
    expect(papel.qrCode.modulo).toBe(moduloDoQrCode(colunasEscpos(mm)));
    for (const linha of [...papel.qrCode.acima, ...papel.qrCode.abaixo]) expect(linha.length).toBeLessThanOrEqual(colunas);
    expect(papel.qrCode.acima.map((l) => l.trim())).toEqual(["", "Pague com Pix", "R$ 78,10"]);
    const abaixo = papel.qrCode.abaixo.map((l) => l.trim()).join(" ");
    expect(abaixo).toContain("Recebe: Cantina da Praca");
    expect(abaixo).toContain("impressa em 25/12 às 21:30");
    expect(JSON.stringify([papel.linhas, papel.qrCode.acima, papel.qrCode.abaixo])).not.toContain("52998224725");
  });

  it("conta sem Pix não tem QR Code", () => {
    expect(montarPapelEscpos({ ...conta(), pix: undefined }, 48).qrCode).toBeNull();
  });

  // Cada ponto da cabeça tem 0,125 mm: 384 pontos no papel de 58 mm, 576 no de 80.
  it.each([[32, 384], [48, 576]])("com %d colunas, o maior código possível cabe na largura e cada quadrinho passa de 0,6 mm", (colunas, pontos) => {
    const maior = montarCodigoPix({ chave: "a".repeat(77), nome: "N".repeat(25), cidade: "C".repeat(15), valor: 9999999999.99 });
    const modulos = QRCode.create(maior, { errorCorrectionLevel: "M" }).modules.size;
    const modulo = moduloDoQrCode(colunas);
    // Quatro quadrinhos de margem clara de cada lado, como o QR Code exige.
    expect((modulos + 8) * modulo).toBeLessThanOrEqual(pontos);
    expect(modulo * 0.125).toBeGreaterThanOrEqual(0.6);
  });
});

describe("no Kora Printer, que monta o papel com o layout dele", () => {
  const config = { perfilImpressora: { larguraMm: 58 }, layoutComanda: [{ tipo: "itens" }, { tipo: "total" }, { tipo: "rodape", texto: "Volte sempre" }] };

  it("o QR Code vem junto do papel, sem depender de um bloco no layout salvo lá", () => {
    const papel = papelDoDocumento(conta(), config);
    expect(papel.linhas).toEqual(linhasDoPapel({ ...conta(), pix: undefined }, config));
    expect(papel.qrCode.texto).toBe(pixDe(78.1).codigo);
    expect(papel.linhas[papel.qrCode.depoisDaLinha - 1]).toMatch(/^TOTAL/);
  });

  it("via da cozinha e comprovante de caixa não têm QR Code", () => {
    const via = { tipo: "via_producao", comanda: "1", horario: AGORA.toISOString(), itens: [], pix: pixDe(78.1) };
    const caixa = { tipo: "comprovante_caixa", titulo: "SANGRIA", linhas: [], notas: [], pix: pixDe(78.1) };
    expect(papelDoDocumento(via, config).qrCode).toBeNull();
    expect(papelDoDocumento(caixa, config).qrCode).toBeNull();
  });
});

describe("resultadoDoQrCode, o que o programa da impressora respondeu", () => {
  it("documento sem Pix não tem o que dizer", () => {
    expect(resultadoDoQrCode({ tipo: "comprovante" }, { id: "a" })).toBeUndefined();
  });
  it("programa antigo não fala de QR Code na resposta; o novo diz se ele vai sair", () => {
    expect(resultadoDoQrCode(conta(), { ok: true, id: "a" })).toBe("programa_antigo");
    expect(resultadoDoQrCode(conta(), { ok: true, id: "a", qrCode: true })).toBe("vai_sair");
    expect(resultadoDoQrCode(conta(), { ok: true, id: "a", qrCode: false })).toBe("nao_sai");
  });
});
