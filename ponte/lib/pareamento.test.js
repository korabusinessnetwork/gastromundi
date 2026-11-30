import { describe, it, expect } from "vitest";
import { gerarCodigo, conferirCodigo, nomeDoAparelho, VALIDADE_CODIGO_MS, MAX_ERROS } from "./pareamento.js";

const T0 = 1_000_000;

describe("pareamento por código", () => {
  it("código de 6 dígitos válido por 5 minutos", () => {
    const e = gerarCodigo(T0, () => "042195");
    expect(e).toEqual({ codigo: "042195", expiraEm: T0 + VALIDADE_CODIGO_MS, erros: 0 });
    expect(gerarCodigo(T0).codigo).toMatch(/^\d{6}$/);
  });

  it("código certo libera e não pode ser usado de novo", () => {
    const r = conferirCodigo(gerarCodigo(T0, () => "123456"), "123 456", T0 + 1000);
    expect(r).toEqual({ status: 200, estado: null });
  });

  it("código errado conta erro; vencido recusa", () => {
    const e = gerarCodigo(T0, () => "123456");
    const r = conferirCodigo(e, "000000", T0);
    expect(r.status).toBe(401);
    expect(r.estado.erros).toBe(1);
    expect(conferirCodigo(e, "123456", T0 + VALIDADE_CODIGO_MS + 1).status).toBe(401);
    expect(conferirCodigo(null, "123456", T0).status).toBe(401);
  });

  it("cinco erros seguidos anulam o código", () => {
    let e = gerarCodigo(T0, () => "123456");
    let r;
    for (let i = 0; i < MAX_ERROS; i++) { r = conferirCodigo(e, "999999", T0); e = r.estado; }
    expect(r.status).toBe(429);
    expect(e).toBeNull();
    expect(conferirCodigo(e, "123456", T0).status).toBe(401);
  });

  it("nome do aparelho limpo e curto", () => {
    expect(nomeDoAparelho("Moto G\n(13)")).toBe("Moto G (13)");
    expect(nomeDoAparelho("")).toBe("celular sem nome");
  });
});
