// @vitest-environment jsdom
// Rodada 301, ajuste 1: os botões da mesa num celular em que o relógio anda durante o
// desenho. Com o relógio parado dos outros testes, uma tela que se redesenha sem parar
// passa despercebida.
import { Profiler } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import BotoesDaMesa from "./BotoesDaMesa";

afterEach(() => { vi.restoreAllMocks(); });

describe("o relógio dos botões", () => {
  it("com alguém esperando, a página não se redesenha sozinha: é a bateria do cliente", () => {
    // Anda a cada leitura, e para na 200ª: a tela com defeito termina o teste em vez de travá-lo.
    let agora = Date.parse("2026-12-24T23:14:00Z");
    let leituras = 0;
    vi.spyOn(Date, "now").mockImplementation(() => (agora += leituras++ < 200 ? 2 : 0));
    const desenhos = vi.fn();
    const situacao = { atendendo: true, garcom: { estado: "esperando", hora: "20:14", de_novo_em: 300 }, conta: null };
    render(
      <Profiler id="botoes" onRender={desenhos}>
        <BotoesDaMesa mesa="5" situacao={situacao} libera={{ garcom: agora + 300_000 }} chamando={null} aviso="" onChamar={() => {}} />
      </Profiler>,
    );
    expect(desenhos.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
