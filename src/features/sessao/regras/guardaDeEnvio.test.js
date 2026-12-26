import { describe, it, expect } from "vitest";
import {
  ESPERE_PARA_SAIR, ESPERE_PARA_TROCAR_DE_TELA, PERGUNTA_DA_FILA, EXPLICACAO_DA_FILA,
  pedidosPorEnviar, filaSeguraASaida,
} from "./guardaDeEnvio";
import { textoDeGuardadosSemInternet } from "@/features/comandas/regras/esperasGuardadas";

describe("guarda de envio do computador (rodada 334, TD086)", () => {
  it("as frases de esperar são as do Voltar da rodada 293, com o que a pessoa pediu no fim", () => {
    expect(ESPERE_PARA_SAIR).toBe("O pedido está sendo lançado. Espere terminar para sair.");
    expect(ESPERE_PARA_TROCAR_DE_TELA).toBe("O pedido está sendo lançado. Espere terminar para trocar de tela.");
  });

  it("a pergunta da fila diz que os pedidos ainda não foram lançados e termina no caminho da rodada 281", () => {
    expect(PERGUNTA_DA_FILA).toBe("Sair com pedidos guardados?");
    expect(EXPLICACAO_DA_FILA).toContain("ainda não foram lançados");
    // A mesma instrução do aviso fixo do pedido guardado (rodada 281).
    expect(textoDeGuardadosSemInternet(1).endsWith("Continue no sistema até lá.")).toBe(true);
    expect(EXPLICACAO_DA_FILA.endsWith("Continue no sistema até lá.")).toBe(true);
  });

  it("os pedidos por enviar são os da sessão menos os que esperam outra coisa, a conta do indicador de internet", () => {
    expect(pedidosPorEnviar({ pendenciasDaSessao: 5, esperaDaFila: { quantidade: 2 } })).toBe(3);
    expect(pedidosPorEnviar({ pendenciasDaSessao: 2, esperaDaFila: { quantidade: 2 } })).toBe(0);
    expect(pedidosPorEnviar({ pendenciasDaSessao: 1, esperaDaFila: { quantidade: 4 } })).toBe(0);
    expect(pedidosPorEnviar({})).toBe(0);
    expect(pedidosPorEnviar({ pendenciasDaSessao: 3, esperaDaFila: null })).toBe(3);
  });

  it("sem internet e com pedido por enviar, a fila segura a saída", () => {
    expect(filaSeguraASaida({ redeOnline: false, pendenciasDaSessao: 1 })).toBe(true);
    expect(filaSeguraASaida({ abriuSemInternet: true, pendenciasDaSessao: 1 })).toBe(true);
    // O link caiu com o navegador dizendo que há internet: o lançamento foi para a fila.
    expect(filaSeguraASaida({ redeOnline: true, foiParaAFila: true, pendenciasDaSessao: 1 })).toBe(true);
  });

  it("sem pedido por enviar, ou com internet e nada que tenha ido para a fila agora, não segura", () => {
    expect(filaSeguraASaida({ redeOnline: false, pendenciasDaSessao: 0 })).toBe(false);
    expect(filaSeguraASaida({ redeOnline: false, pendenciasDaSessao: 2, esperaDaFila: { quantidade: 2 } })).toBe(false);
    expect(filaSeguraASaida({ redeOnline: true, pendenciasDaSessao: 3 })).toBe(false);
    expect(filaSeguraASaida({ redeOnline: true, foiParaAFila: true, pendenciasDaSessao: 0 })).toBe(false);
    expect(filaSeguraASaida({})).toBe(false);
  });
});
