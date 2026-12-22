// @vitest-environment jsdom
//
// Rodada 235, segundo ajuste da revisão: a inatividade conta por conta, e não por
// aba. O caminho inteiro, com a saída de verdade, está em
// src/context/AppContext.trocaDeLogin.outrasAbas.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

import { useInatividade } from "./useInatividade";
import { saveSession, IDLE_MS, AVISO_INATIVIDADE_MS, CHAVE_ATIVIDADE } from "@/utils/session";

const MINUTO = 60_000;
const CONTA = "conta-1";
const avancar = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const mexerNoMouse = () => act(() => { window.dispatchEvent(new Event("mousemove")); });
const anotado = () => Object.values(JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}")).map((u) => u.em);
/** A mesma conta usou outra aba há `ms`. */
const outraAbaUsadaHa = (ms) => {
  const usos = JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}");
  localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify({ ...usos, outra: { conta: CONTA, em: Date.now() - ms } }));
};

let aoVencer;
let aoAvisar;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  saveSession({ id: 1, auth_id: CONTA });
  aoVencer = vi.fn();
  aoAvisar = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const usar = (quem = 1) => renderHook(({ q }) => useInatividade(q, aoVencer, aoAvisar), { initialProps: { q: quem } });

describe("useInatividade", () => {
  it("sem outra aba, avisa aos 28 minutos e vence aos 30, como sempre", () => {
    usar();
    avancar(IDLE_MS - AVISO_INATIVIDADE_MS - 1);
    expect(aoAvisar).not.toHaveBeenCalled();
    avancar(1);
    expect(aoAvisar).toHaveBeenCalledWith(true);
    avancar(AVISO_INATIVIDADE_MS - 1);
    expect(aoVencer).not.toHaveBeenCalled();
    avancar(1);
    expect(aoVencer).toHaveBeenCalledTimes(1);
  });

  it("com outra aba usada há 10 minutos, não avisa e espera os 20 que faltam", () => {
    usar();
    avancar(20 * MINUTO);
    outraAbaUsadaHa(0);
    avancar(10 * MINUTO);
    expect(aoAvisar).not.toHaveBeenCalledWith(true);
    expect(aoVencer).not.toHaveBeenCalled();
    avancar(20 * MINUTO - 1);
    expect(aoVencer).not.toHaveBeenCalled();
    avancar(1);
    expect(aoVencer).toHaveBeenCalledTimes(1);
  });

  it("anota o uso desta aba, sem escrever a cada movimento do mouse", () => {
    usar();
    const inicio = Date.now();
    expect(anotado()).toEqual([inicio]);
    avancar(5_000);
    mexerNoMouse();
    expect(anotado()).toEqual([inicio]);
    avancar(15_000);
    mexerNoMouse();
    expect(anotado()).toEqual([inicio + 20_000]);
  });

  it("quando o navegador não guarda nada, cada aba conta sozinha", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("bloqueado"); });
    usar();
    avancar(IDLE_MS);
    expect(aoVencer).toHaveBeenCalledTimes(1);
  });

  it("sem ninguém logado não conta nem anota", () => {
    sessionStorage.clear();
    usar(null);
    avancar(2 * IDLE_MS);
    mexerNoMouse();
    expect(aoVencer).not.toHaveBeenCalled();
    expect(anotado()).toEqual([]);
  });

  it("fechar a aba tira a anotação dela, e voltar pelo histórico do navegador anota de novo", () => {
    usar();
    outraAbaUsadaHa(0);
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(Object.keys(JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE)))).toEqual(["outra"]);
    avancar(1_000);
    act(() => { window.dispatchEvent(new Event("pageshow")); });
    expect(anotado()).toHaveLength(2);
  });

  it("o relógio do aparelho um pouco atrás do cronômetro não engole o aviso", () => {
    usar();
    avancar(MINUTO);
    mexerNoMouse(); // o último uso é o próprio evento anotado
    vi.setSystemTime(Date.now() - 5);
    avancar(IDLE_MS - AVISO_INATIVIDADE_MS);
    expect(aoAvisar).toHaveBeenLastCalledWith(true);
    avancar(AVISO_INATIVIDADE_MS);
    avancar(5); // o cronômetro é armado de novo para o que falta
    expect(aoVencer).toHaveBeenCalledTimes(1);
    expect(aoAvisar).not.toHaveBeenCalledWith(false); // sem piscar no fim
  });

  it("com o relógio acertado uma hora para trás, a aba em uso continua anotando", () => {
    usar();
    vi.setSystemTime(Date.now() - 60 * MINUTO);
    avancar(MINUTO);
    mexerNoMouse();
    expect(anotado()).toEqual([Date.now()]);
  });

  it("quem volta no último instante tira o aviso da tela no primeiro movimento", () => {
    usar();
    avancar(5_000);
    outraAbaUsadaHa(0); // outra aba usada 5 segundos depois desta
    avancar(IDLE_MS - 5_000);
    expect(aoAvisar).toHaveBeenLastCalledWith(true);
    avancar(2_000);
    mexerNoMouse();
    expect(aoAvisar).toHaveBeenLastCalledWith(false);
    expect(aoVencer).not.toHaveBeenCalled();
  });
});
