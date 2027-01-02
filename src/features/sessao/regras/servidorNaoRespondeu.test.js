import { describe, it, expect } from "vitest";
import { servidorNaoRespondeu } from "./servidorNaoRespondeu";

describe("servidorNaoRespondeu (ajuste final da rodada 235)", () => {
  it("a rede, o prazo e o servidor fora do ar não são resposta", () => {
    expect(servidorNaoRespondeu({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 })).toBe(true);
    expect(servidorNaoRespondeu({ message: "A conexão com o servidor demorou demais (tempo limite)." })).toBe(true);
    expect(servidorNaoRespondeu({ message: "{}", status: 500 })).toBe(true);
    expect(servidorNaoRespondeu({ message: "HTTP 522", status: 522 })).toBe(true);
  });

  it("a recusa do servidor é resposta, diga o que disser a mensagem", () => {
    expect(servidorNaoRespondeu({ message: "Invalid login credentials", status: 400 })).toBe(false);
    expect(servidorNaoRespondeu({ message: "Request rate limit reached", status: 429 })).toBe(false);
    expect(servidorNaoRespondeu({ message: "upstream timeout", status: 403 })).toBe(false);
  });

  it("sem erro, ou sem dizer o que foi, não é falta de resposta", () => {
    expect(servidorNaoRespondeu(null)).toBe(false);
    expect(servidorNaoRespondeu(undefined)).toBe(false);
    expect(servidorNaoRespondeu({ message: "Invalid login credentials" })).toBe(false);
  });
});
