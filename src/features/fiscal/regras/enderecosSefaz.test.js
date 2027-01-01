import { describe, it, expect } from "vitest";
import {
  enderecosDaSefaz, enderecosDeConsultaDaSefaz, enderecoConsultaPorChave,
  CAMPOS_ENDERECO_SEFAZ, ENDERECOS_A_CONFIRMAR_NA_HOMOLOGACAO,
} from "./enderecosSefaz";

describe("enderecosDeConsultaDaSefaz (rodada 233)", () => {
  it("RS tem status, consulta de protocolo e consulta por chave nos dois ambientes", () => {
    for (const amb of [1, 2]) {
      const e = enderecosDeConsultaDaSefaz("rs", amb);
      expect(e.url_status_servico).toMatch(/^https:\/\/nfce(-homologacao)?\.sefazrs\.rs\.gov\.br\/ws\/NfeStatusServico\/NfeStatusServico4\.asmx$/);
      expect(e.url_consulta_protocolo).toMatch(/^https:\/\/nfce(-homologacao)?\.sefazrs\.rs\.gov\.br\/ws\/NfeConsulta\/NfeConsulta4\.asmx$/);
      expect(e.url_consulta_chave).toBeTruthy();
    }
  });

  it("homologação e produção usam servidores diferentes, no mesmo servidor dos outros serviços do ambiente", () => {
    const prod = enderecosDeConsultaDaSefaz("RS", 1);
    const homo = enderecosDeConsultaDaSefaz("RS", 2);
    expect(homo.url_status_servico).toMatch(/homologacao/);
    expect(prod.url_status_servico).not.toMatch(/homologacao/);
    const host = (u) => new URL(u).host;
    expect(host(prod.url_status_servico)).toBe(host(enderecosDaSefaz("RS", 1).url_autorizacao));
    expect(host(homo.url_consulta_protocolo)).toBe(host(enderecosDaSefaz("RS", 2).url_autorizacao));
  });

  it("E-12 e F-5: a consulta por chave não é o endereço do QR Code", () => {
    for (const amb of [1, 2]) {
      expect(enderecoConsultaPorChave("RS", amb)).not.toBe(enderecosDaSefaz("RS", amb).url_qrcode);
      expect(enderecoConsultaPorChave("RS", amb)).toMatch(/sefaz\.rs\.gov\.br\/nfce\/consulta$/);
    }
  });

  it("UF fora da tabela devolve null", () => {
    expect(enderecosDeConsultaDaSefaz("ZZ", 1)).toBeNull();
    expect(enderecoConsultaPorChave("", 2)).toBeNull();
  });

  it("os endereços novos não entram em enderecosDaSefaz (não são coluna da configuração)", () => {
    expect(Object.keys(enderecosDaSefaz("RS", 2)).sort()).toEqual([...CAMPOS_ENDERECO_SEFAZ].sort());
  });

  it("os três ficam marcados como a confirmar na homologação", () => {
    expect(ENDERECOS_A_CONFIRMAR_NA_HOMOLOGACAO).toEqual(["url_status_servico", "url_consulta_protocolo", "url_consulta_chave"]);
  });
});
