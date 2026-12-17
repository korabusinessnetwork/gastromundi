// @vitest-environment jsdom
//
// Rodada 195, ajuste do C8: o celular do garçom guarda a última carga boa dos
// grupos de escolha para continuar tirando pedido quando abre sem internet.
// A cópia é carimbada com o estabelecimento da sessão, como a cópia offline do
// bootstrap: num navegador dividido por dois estabelecimentos, um nunca lê a
// cópia do outro.
import { describe, it, expect, beforeEach } from "vitest";
import {
  CHAVE_COPIA_GRUPOS_DE_ESCOLHA,
  guardarCopiaDosGruposDeEscolha,
  lerCopiaDosGruposDeEscolha,
} from "./copiaDosGruposDeEscolha";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const GRUPOS = {
  10: [{ id: "g-refri", nome: "Qual refrigerante?", minimo: 1, maximo: 1, itens: [{ produtoId: 11, preco: 2 }] }],
};

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tokenDe = (tenantId) =>
  `${b64url({ alg: "HS256" })}.${b64url({ sub: "x", app_metadata: { tenant_id: tenantId } })}.x`;
const entrarComo = (tenantId) =>
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: tokenDe(tenantId) }));

beforeEach(() => {
  window.localStorage.clear();
});

describe("cópia local dos grupos de escolha", () => {
  it("guarda e lê de volta para o mesmo estabelecimento", () => {
    guardarTokenDeTeste();
    expect(guardarCopiaDosGruposDeEscolha(GRUPOS)).toBe(true);
    expect(lerCopiaDosGruposDeEscolha()).toEqual(GRUPOS);
    expect(JSON.parse(window.localStorage.getItem(CHAVE_COPIA_GRUPOS_DE_ESCOLHA)).__tenant).toBe(TENANT_DE_TESTE);
  });

  it("a cópia de outro estabelecimento não serve", () => {
    entrarComo("tenant-a");
    guardarCopiaDosGruposDeEscolha(GRUPOS);
    entrarComo("tenant-b");
    expect(lerCopiaDosGruposDeEscolha()).toBeNull();
  });

  it("sem estabelecimento na sessão não guarda nem lê", () => {
    expect(guardarCopiaDosGruposDeEscolha(GRUPOS)).toBe(false);
    expect(window.localStorage.getItem(CHAVE_COPIA_GRUPOS_DE_ESCOLHA)).toBeNull();

    guardarTokenDeTeste();
    guardarCopiaDosGruposDeEscolha(GRUPOS);
    window.localStorage.removeItem("sb-teste-auth-token");
    expect(lerCopiaDosGruposDeEscolha()).toBeNull();
  });

  it("cópia estragada vale como cópia nenhuma", () => {
    guardarTokenDeTeste();
    window.localStorage.setItem(CHAVE_COPIA_GRUPOS_DE_ESCOLHA, "{ não é json");
    expect(lerCopiaDosGruposDeEscolha()).toBeNull();
    window.localStorage.setItem(
      CHAVE_COPIA_GRUPOS_DE_ESCOLHA,
      JSON.stringify({ __tenant: TENANT_DE_TESTE, gruposPorProduto: [1, 2] }),
    );
    expect(lerCopiaDosGruposDeEscolha()).toBeNull();
  });
});
