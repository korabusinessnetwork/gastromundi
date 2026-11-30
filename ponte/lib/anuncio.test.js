import { describe, it, expect } from "vitest";
import { garantirIdPublico, montarAnuncio, enderecosDeBroadcast, PORTA_ANUNCIO } from "./anuncio.js";

describe("anúncio na rede", () => {
  it("sorteia o id público uma vez só e mantém depois", () => {
    const r = garantirIdPublico({ token: "x" }, () => "a1b2c3d4e5f6");
    expect(r).toEqual({ config: { token: "x", idPublico: "a1b2c3d4e5f6" }, mudou: true });
    expect(garantirIdPublico(r.config, () => "ffffffffffff")).toEqual({ config: r.config, mudou: false });
  });

  it("id fora do formato é trocado", () => {
    expect(garantirIdPublico({ idPublico: "curto" }, () => "0123456789ab").config.idPublico).toBe("0123456789ab");
  });

  it("o anúncio segue o contrato e não leva o token", () => {
    const json = JSON.parse(montarAnuncio({ idPublico: "a1b2c3d4e5f6", nome: "Casa Coffee Colab", porta: 8123 }).toString("utf8"));
    expect(json).toEqual({ app: "kora-printer", v: 1, id: "a1b2c3d4e5f6", nome: "Casa Coffee Colab", porta: 8123 });
    expect(JSON.stringify(json)).not.toMatch(/token/i);
    expect(PORTA_ANUNCIO).toBe(8125);
  });

  it("broadcast geral mais o de cada rede, sem a interna e sem 169.254", () => {
    const r = enderecosDeBroadcast({
      lo: [{ family: "IPv4", address: "127.0.0.1", netmask: "255.0.0.0", internal: true }],
      wifi: [{ family: "IPv4", address: "192.168.0.37", netmask: "255.255.255.0", internal: false }, { family: "IPv6", address: "fe80::1", netmask: "ffff::", internal: false }],
      cabo: [{ family: 4, address: "10.1.5.20", netmask: "255.255.0.0", internal: false }],
      apipa: [{ family: "IPv4", address: "169.254.3.4", netmask: "255.255.0.0", internal: false }],
    });
    expect(r).toEqual(["255.255.255.255", "192.168.0.255", "10.1.255.255"]);
  });
});
