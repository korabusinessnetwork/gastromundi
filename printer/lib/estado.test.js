import { describe, it, expect } from "vitest";
import { rotuloDoTrabalho, situacaoDoTrabalho, ultimasImpressoes, resumirEstado, temVersaoNova, trabalhosParaTentarDeNovo, linkDeAtualizacaoConfiavel, porcentagemBaixada, versaoValida, digitalDoInstalador } from "./estado.js";

const vinculado = { estabelecimento: { vinculado: true, nome: "Casa Coffee Colab" } };

describe("rotuloDoTrabalho", () => {
  it("prefere a linha que fala de comanda, mesa ou venda", () => {
    expect(rotuloDoTrabalho({ linhas: ["CASA COFFEE COLAB", "--------", "COMANDA 13   Mesa 4", "1x Cafe"] })).toBe("COMANDA 13 Mesa 4");
  });
  it("sem palavra conhecida, usa a primeira linha com texto", () => {
    expect(rotuloDoTrabalho({ linhas: ["", "=====", "TESTE DE IMPRESSAO"] })).toBe("TESTE DE IMPRESSAO");
  });
  it("linha comprida é encurtada, e sem linhas vira Impressão", () => {
    expect(rotuloDoTrabalho({ linhas: ["x".repeat(60)] })).toHaveLength(40);
    expect(rotuloDoTrabalho({})).toBe("Impressão");
  });
});

describe("situacaoDoTrabalho", () => {
  it("traduz os estados da fila", () => {
    expect(situacaoDoTrabalho({ estado: "concluido" })).toEqual({ tipo: "ok", texto: "impresso" });
    expect(situacaoDoTrabalho({ estado: "falhou" }).tipo).toBe("erro");
    expect(situacaoDoTrabalho({ estado: "na_fila", tentativas: 0 }).tipo).toBe("andamento");
    expect(situacaoDoTrabalho({ estado: "na_fila", tentativas: 2 }).tipo).toBe("erro");
  });
});

describe("ultimasImpressoes", () => {
  it("mais recentes primeiro, limitado", () => {
    const t = [1, 2, 3].map((n) => ({ id: `i${n}`, criadoEm: `2026-11-30T1${n}:00:00Z`, estado: "concluido", linhas: [`COMANDA ${n}`] }));
    expect(ultimasImpressoes(t, 2).map((x) => x.id)).toEqual(["i3", "i2"]);
  });
});

describe("resumirEstado", () => {
  it("tudo impresso e ligado ao estabelecimento: tudo certo", () => {
    expect(resumirEstado({ ponteNoAr: true, painel: vinculado, trabalhos: [{ estado: "concluido" }] }))
      .toMatchObject({ tipo: "ok", detalhe: "Ligado a Casa Coffee Colab" });
  });
  it("impressão falhando: problema, contando o que espera, com o que fazer", () => {
    const r = resumirEstado({ ponteNoAr: true, painel: vinculado, trabalhos: [
      { estado: "na_fila", tentativas: 1 }, { estado: "na_fila", tentativas: 0 }, { estado: "falhou" }, { estado: "concluido" },
    ] });
    expect(r.tipo).toBe("problema");
    expect(r.detalhe).toBe("3 impressões esperando na fila");
    expect(r.passos).toHaveLength(3);
  });
  it("sem vínculo: pede para abrir o sistema", () => {
    expect(resumirEstado({ ponteNoAr: true, painel: { estabelecimento: { vinculado: false } } }).tipo).toBe("atencao");
  });
  it("pedido do celular parado há mais de um minuto: atenção, pedindo o sistema aberto (P-05)", () => {
    const agora = Date.parse("2026-12-12T15:00:00Z");
    const parado = { ...vinculado, pendentes: 2, pedidoMaisAntigoEm: "2026-12-12T14:58:30Z" };
    const r = resumirEstado({ ponteNoAr: true, painel: parado, trabalhos: [], agora });
    expect(r.tipo).toBe("atencao");
    expect(r.titulo).toBe("Pedido do celular esperando o caixa");
    expect(r.detalhe).toMatch(/2 pedidos/);
    expect(r.passos?.[0]).toMatch(/Abra o sistema KORA neste computador/);
  });
  it("pedido do celular recém-chegado ainda não é aviso", () => {
    const agora = Date.parse("2026-12-12T15:00:00Z");
    const novo = { ...vinculado, pendentes: 1, pedidoMaisAntigoEm: "2026-12-12T14:59:30Z" };
    expect(resumirEstado({ ponteNoAr: true, painel: novo, trabalhos: [], agora }).tipo).toBe("ok");
  });
  it("motor fora do ar: iniciando no começo, problema depois", () => {
    expect(resumirEstado({ ponteNoAr: false, iniciando: true }).tipo).toBe("iniciando");
    expect(resumirEstado({ ponteNoAr: false }).tipo).toBe("problema");
  });
});

describe("temVersaoNova", () => {
  it("compara número por número", () => {
    expect(temVersaoNova("1.2.9", "1.2.10")).toBe(true);
    expect(temVersaoNova("1.2.10", "1.2.9")).toBe(false);
    expect(temVersaoNova("1.0.0", "1.0.0")).toBe(false);
    expect(temVersaoNova("1.0.0", "")).toBe(false);
  });
});

describe("trabalhosParaTentarDeNovo", () => {
  it("só os que desistiram", () => {
    expect(trabalhosParaTentarDeNovo([{ id: "a", estado: "falhou" }, { id: "b", estado: "na_fila" }]).map((t) => t.id)).toEqual(["a"]);
  });
});

describe("linkDeAtualizacaoConfiavel", () => {
  it("aceita o instalador dos Releases do GitHub e o endereço para onde ele redireciona", () => {
    expect(linkDeAtualizacaoConfiavel("https://github.com/korabusinessnetwork/gastromundi/releases/download/kora-printer-v1.1.0/KoraPrinter-Setup.exe")).toBe(true);
    expect(linkDeAtualizacaoConfiavel("https://objects.githubusercontent.com/github-production-release-asset/x")).toBe(true);
    expect(linkDeAtualizacaoConfiavel("https://release-assets.githubusercontent.com/github-production-release-asset/x")).toBe(true);
  });

  it("recusa outro site, http e lixo", () => {
    expect(linkDeAtualizacaoConfiavel("https://exemplo.com/KoraPrinter-Setup.exe")).toBe(false);
    expect(linkDeAtualizacaoConfiavel("https://github.com.exemplo.com/x.exe")).toBe(false);
    expect(linkDeAtualizacaoConfiavel("http://github.com/x.exe")).toBe(false);
    expect(linkDeAtualizacaoConfiavel("file:///C:/x.exe")).toBe(false);
    expect(linkDeAtualizacaoConfiavel("")).toBe(false);
    expect(linkDeAtualizacaoConfiavel(null)).toBe(false);
  });
});

describe("porcentagemBaixada", () => {
  it("calcula e limita entre 0 e 100", () => {
    expect(porcentagemBaixada(50, 200)).toBe(25);
    expect(porcentagemBaixada(300, 200)).toBe(100);
  });
  it("sem tamanho conhecido não inventa número", () => {
    expect(porcentagemBaixada(50, 0)).toBeNull();
    expect(porcentagemBaixada(50, undefined)).toBeNull();
  });
});

describe("versaoValida", () => {
  it("só número.número.número", () => {
    expect(versaoValida("1.2.0")).toBe(true);
    expect(versaoValida("1.2")).toBe(false);
    expect(versaoValida("1.2.0/../x")).toBe(false);
    expect(versaoValida(null)).toBe(false);
  });
});

describe("digitalDoInstalador", () => {
  const link = "https://github.com/korabusinessnetwork/gastromundi/releases/download/kora-printer-v1.2.0/KoraPrinter-Setup.exe";
  const hex = "5e9c58d99e84138329a36652c758a0549f4fe9133ce5e7c225b9ef31c48b837e";

  it("lê a digital do arquivo do link", () => {
    expect(digitalDoInstalador({ assets: [{ browser_download_url: link, digest: `sha256:${hex}` }] }, link)).toBe(hex);
  });

  it("sem o arquivo, sem digital ou digital estranha: null", () => {
    expect(digitalDoInstalador({ assets: [{ browser_download_url: "https://github.com/outro.exe", digest: `sha256:${hex}` }] }, link)).toBeNull();
    expect(digitalDoInstalador({ assets: [{ browser_download_url: link }] }, link)).toBeNull();
    expect(digitalDoInstalador({ assets: [{ browser_download_url: link, digest: "md5:abc" }] }, link)).toBeNull();
    expect(digitalDoInstalador(null, link)).toBeNull();
  });
});

// Rodada 1.5 da revisão (P-09): a Ponte só era religada quando o processo
// terminava. Travada sem responder, ficava assim, e a tela prometia "ligando
// de novo sozinho".
describe("vigia da Ponte", () => {
  it("conta o silêncio e zera quando ela responde", async () => {
    const { proximoSilencio } = await import("./estado.js");
    expect(proximoSilencio(0, false)).toBe(1);
    expect(proximoSilencio(4, false)).toBe(5);
    expect(proximoSilencio(9, true)).toBe(0);
  });

  it("manda religar depois de 30 segundos sem resposta, com leitura a cada 2 segundos", async () => {
    const { precisaReligarPonte, LEITURAS_SEM_RESPOSTA_PARA_RELIGAR } = await import("./estado.js");
    expect(LEITURAS_SEM_RESPOSTA_PARA_RELIGAR).toBe(15);
    expect(precisaReligarPonte(14)).toBe(false);
    expect(precisaReligarPonte(15)).toBe(true);
  });
});
