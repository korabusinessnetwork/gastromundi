// Anúncio do Kora Printer na rede local (contrato em .full-auto/CONTRATOS.md,
// seção 1). O app do garçom escuta a porta 8125 e acha o computador do caixa
// sozinho, seja qual for o IP dele. O anúncio diz só "estou aqui": nunca leva
// o token, então quem só escuta a rede (o celular do cliente no mesmo Wi-Fi)
// não ganha acesso a nada.

import crypto from "node:crypto";

export const PORTA_ANUNCIO = 8125;
export const INTERVALO_ANUNCIO_MS = 2000;

/** Garante o identificador público fixo da instalação. Devolve {config, mudou}. */
export function garantirIdPublico(config, sortear = () => crypto.randomBytes(6).toString("hex")) {
  const atual = typeof config?.idPublico === "string" && /^[0-9a-f]{12}$/.test(config.idPublico) ? config.idPublico : null;
  if (atual) return { config, mudou: false };
  return { config: { ...config, idPublico: sortear() }, mudou: true };
}

/** O pacote do anúncio, em JSON de uma linha. */
export function montarAnuncio({ idPublico, nome, porta }) {
  return Buffer.from(JSON.stringify({ app: "kora-printer", v: 1, id: idPublico, nome: nome ?? null, porta }), "utf8");
}

/**
 * Endereços para onde anunciar: o broadcast geral e o broadcast de cada rede
 * IPv4 do computador (PC com cabo e Wi-Fi ao mesmo tempo, por exemplo). Ignora
 * a interface interna (127.x) e endereço sem máscara.
 *
 * @param {Record<string, Array<{family:string|number, address:string, netmask:string, internal:boolean}>>} interfaces
 */
export function enderecosDeBroadcast(interfaces) {
  const saida = new Set(["255.255.255.255"]);
  for (const lista of Object.values(interfaces ?? {})) {
    for (const i of lista ?? []) {
      const ipv4 = i && (i.family === "IPv4" || i.family === 4) && !i.internal;
      if (!ipv4 || !i.netmask) continue;
      const ip = i.address.split(".").map(Number);
      const mascara = i.netmask.split(".").map(Number);
      if (ip.length !== 4 || mascara.length !== 4 || ip.some(Number.isNaN) || mascara.some(Number.isNaN)) continue;
      if (ip[0] === 169 && ip[1] === 254) continue; // sem DHCP, não é a rede do salão
      saida.add(ip.map((b, k) => (b | (~mascara[k] & 255)) & 255).join("."));
    }
  }
  return [...saida];
}
