import { describe, it, expect } from "vitest";
import { podeReenviarNfce, mensagemDoReenvio, INTERVALO_REENVIO_AUTOMATICO_MS } from "./reenvioNfce";

describe("podeReenviarNfce", () => {
  it("libera caixa, gerente e admin, como no servidor", () => {
    expect(podeReenviarNfce("caixa")).toBe(true);
    expect(podeReenviarNfce("gerente")).toBe(true);
    expect(podeReenviarNfce("admin")).toBe(true);
  });
  it("não libera garçom nem quem não tem papel", () => {
    expect(podeReenviarNfce("garcom")).toBe(false);
    expect(podeReenviarNfce(undefined)).toBe(false);
  });
});

describe("mensagemDoReenvio", () => {
  it("falha de rede ou servidor vira pedido para tentar depois", () => {
    expect(mensagemDoReenvio({ ok: false })).toEqual({
      tom: "erro",
      texto: "Não foi possível reenviar agora. Tente de novo em alguns minutos.",
    });
  });
  it("sem certificado explica por que nada saiu", () => {
    const r = mensagemDoReenvio({ ok: true, resumo: { total: 2, segredosProntos: false } });
    expect(r.tom).toBe("aviso");
    expect(r.texto).toMatch(/certificado digital/);
  });
  it("fila vazia", () => {
    expect(mensagemDoReenvio({ ok: true, resumo: { total: 0, segredosProntos: true } }).texto)
      .toBe("Não há notas pendentes para reenviar.");
  });
  it("conta autorizadas, pendentes e recusadas em português", () => {
    const r = mensagemDoReenvio({ ok: true, resumo: { total: 4, segredosProntos: true, autorizadas: 2, aindaPendentes: 1, rejeitadas: 1, falhas: 0, travadas: 0 } });
    expect(r.texto).toBe("2 notas autorizadas, 1 nota ainda pendente, 1 nota recusada pela SEFAZ.");
    expect(r.tom).toBe("aviso");
  });
  it("tudo autorizado é sucesso", () => {
    const r = mensagemDoReenvio({ ok: true, resumo: { total: 1, segredosProntos: true, autorizadas: 1, aindaPendentes: 0, rejeitadas: 0, falhas: 0, travadas: 0 } });
    expect(r).toEqual({ tom: "ok", texto: "1 nota autorizada." });
  });
  it("nota já em reenvio por outro aparelho conta como pendente", () => {
    const r = mensagemDoReenvio({ ok: true, resumo: { total: 1, segredosProntos: true, autorizadas: 0, aindaPendentes: 0, rejeitadas: 0, falhas: 0, travadas: 1 } });
    expect(r.texto).toBe("1 nota ainda pendente.");
  });
  it("o intervalo automático é de 10 minutos", () => {
    expect(INTERVALO_REENVIO_AUTOMATICO_MS).toBe(600_000);
  });
});
