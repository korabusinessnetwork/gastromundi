import { describe, it, expect } from "vitest";
import {
  ESPERE_PARA_SAIR, ESPERE_PARA_TROCAR_DE_TELA, PERGUNTA_DA_FILA, EXPLICACAO_DA_FILA,
  pedidosPorEnviar, filaSeguraASaida,
} from "./guardaDeEnvio";
import { MOTIVO_ESPERA_O_CAIXA } from "@/features/comandas/regras/comandasDaFila";
import { textoDeGuardadosSemInternet } from "@/features/comandas/regras/esperasGuardadas";
import { pendenciasDaSessao, MOTIVO_ESPERA_MENSALIDADE, MOTIVO_ESPERA_LOGIN, MOTIVO_ESPERA_QUEM_GRAVA } from "@/features/caixa/regras/esperaDaFila";

// Operações da fila como o computador as grava (ComandasProvider, a venda e a nota).
const itensDaComanda = (tenant = "t1") => ({ tipo: "update_itens", id: "c33", items: [], baseUids: [], total: 30, resto: {}, __tenant: tenant });
const comandaNova = (tenant = "t1") => ({ tipo: "insert", payload: { id: "c9", comanda: "9" }, __tenant: tenant });
const venda = (tenant = "t1") => ({ tipo: "insert_venda", payload: { id: "v1" }, __tenant: tenant });
const notaFiscal = (tenant = "t1") => ({ tipo: "emitir_nfce", vendaId: "v0", __tenant: tenant });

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

  // Segundo ajuste da revisão: a pergunta também aparece com o link de volta,
  // antes de o reenvio passar (o lançamento seguinte gravou no banco, e o de
  // antes ainda está neste computador). A frase vale com e sem internet.
  it("a explicação da pergunta não afirma que está sem internet", () => {
    expect(EXPLICACAO_DA_FILA).not.toMatch(/sem internet/i);
    expect(EXPLICACAO_DA_FILA).toContain("internet");
  });

  it("os pedidos por enviar são os da fila da sessão (a conta de pendenciasDaSessao), sem a nota fiscal", () => {
    const ops = [itensDaComanda(), comandaNova(), notaFiscal(), itensDaComanda("t2"), { ...venda(), retida: { motivo: "desconto" } }, null];
    // A conta do indicador conta a nota; a do Sair, não (ajuste da revisão, B-3 e A-2).
    expect(pendenciasDaSessao(ops, "t1")).toBe(3);
    expect(pedidosPorEnviar(ops, { tenant: "t1", cargo: "caixa" })).toBe(2);
    // Só a nota que insiste na fila: nada que continuar no sistema faria subir.
    expect(pedidosPorEnviar([notaFiscal(), notaFiscal()], { tenant: "t1", cargo: "caixa" })).toBe(0);
    // O de outro estabelecimento, ou sem carimbo, não sai nesta sessão.
    expect(pedidosPorEnviar([itensDaComanda("t2"), { ...comandaNova(), __tenant: undefined }], { tenant: "t1", cargo: "caixa" })).toBe(0);
    expect(pedidosPorEnviar(null, { tenant: "t1" })).toBe(0);
    expect(pedidosPorEnviar([itensDaComanda()])).toBe(0);
  });

  it("o que espera outra coisa não conta: a mensalidade, o login de outro estabelecimento, ou quem grava", () => {
    const ops = [itensDaComanda(), comandaNova(), venda()];
    expect(pedidosPorEnviar(ops, { tenant: "t1", cargo: "caixa", esperaDaFila: { motivo: MOTIVO_ESPERA_MENSALIDADE, quantidade: 3 } })).toBe(0);
    expect(pedidosPorEnviar(ops, { tenant: "t1", cargo: "caixa", esperaDaFila: { motivo: MOTIVO_ESPERA_LOGIN, quantidade: 3 } })).toBe(0);
    // O garçom não grava a venda: ela espera alguém do caixa entrar; as comandas sobem.
    expect(pedidosPorEnviar(ops, { tenant: "t1", cargo: "garcom", esperaDaFila: { motivo: MOTIVO_ESPERA_QUEM_GRAVA, quantidade: 1 } })).toBe(2);
    expect(pedidosPorEnviar(ops, { tenant: "t1", cargo: "caixa" })).toBe(3);
  });

  // Rodada 348: o pedido que chegou depois de a comanda fechar espera uma pessoa resolver no aviso.
  it("nem o que está guardado porque a comanda já tinha fechado", () => {
    const guardado = { tipo: "update_itens", id: "c5", __tenant: "t1", retida: { motivo: "comanda_fechada" } };
    expect(pedidosPorEnviar([guardado], { tenant: "t1", cargo: "caixa" })).toBe(0);
  });

  // Integração da rodada 342: a comanda que o banco recusou ao garçom espera um caixa entrar neste aparelho.
  it("a comanda que espera o caixa também não conta: continuar no sistema não a faria subir", () => {
    const parada = { tipo: "delete", id: "c5", __tenant: "t1", retida: { motivo: MOTIVO_ESPERA_O_CAIXA } };
    expect(pendenciasDaSessao([parada], "t1")).toBe(1);
    expect(pedidosPorEnviar([parada], { tenant: "t1", cargo: "garcom" })).toBe(0);
    expect(pedidosPorEnviar([parada, comandaNova()], { tenant: "t1", cargo: "garcom" })).toBe(1);
  });

  it("sem internet e com pedido por enviar, a fila segura a saída", () => {
    expect(filaSeguraASaida({ redeOnline: false, porEnviar: 1 })).toBe(true);
    expect(filaSeguraASaida({ abriuSemInternet: true, porEnviar: 1 })).toBe(true);
    // O link caiu com o navegador dizendo que há internet: o lançamento foi para a fila.
    expect(filaSeguraASaida({ redeOnline: true, foiParaAFila: true, porEnviar: 1 })).toBe(true);
  });

  it("sem pedido por enviar, ou com internet e nada que tenha ido para a fila agora, não segura", () => {
    expect(filaSeguraASaida({ redeOnline: false, porEnviar: 0 })).toBe(false);
    expect(filaSeguraASaida({ redeOnline: true, porEnviar: 3 })).toBe(false);
    expect(filaSeguraASaida({ redeOnline: true, foiParaAFila: true, porEnviar: 0 })).toBe(false);
    expect(filaSeguraASaida({})).toBe(false);
  });
});
