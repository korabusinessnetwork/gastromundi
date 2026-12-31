// @vitest-environment jsdom
//
// Segundo ajuste da revisão da rodada 348. A leitura de quem está com a comanda pode levar vinte segundos no Wi-Fi ruim, e a
// lista pode mudar nesse meio tempo por um caminho que a linha não trava. O pedido só vai se ainda é o do toque. Nas telas de
// verdade, em src/pages/MobilePage.esperaDeComandaFechada.test.jsx.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

vi.mock("@/features/comandas/dados/comandaQueSaiu", () => ({ lerQuemEstaCom: vi.fn() }));
vi.mock("@/context/AppContext", () => ({ useOffline: () => ({ estabelecimentoDaqui: () => "t1" }) }));

import { lerQuemEstaCom } from "@/features/comandas/dados/comandaQueSaiu";
import { filaOffline } from "@/lib/offline/filaApp";
import { useEsperaParada } from "./useEsperaParada";

const DA_ANA = { id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", items: [] };
const PARADA = { comanda: "5", items: [{ id: 1, name: "Cerveja", price: 16, qty: 1 }], guardadaEm: 100, comandaFechada: true, aberta: { id: "c5b", quem: "mesa 8, Ana", curto: "mesa 8, Ana" } };

let responder, enviar, tela;
const montar = () => renderHook((props) => useEsperaParada(props), { initialProps: tela });
/** O toque, a mudança no meio, e a resposta do banco. */
const tocarEMudar = async (mudanca, resposta = { aberta: DA_ANA, error: null }) => {
  const gancho = montar();
  let fim;
  act(() => { fim = gancho.result.current.porNaComanda("5"); });
  await mudanca(gancho);
  await act(async () => { responder(resposta); await fim; });
  return gancho;
};

beforeEach(() => {
  window.localStorage.clear();
  filaOffline.limpar();
  enviar = vi.fn(() => Promise.resolve());
  lerQuemEstaCom.mockReset().mockImplementation(() => new Promise((r) => { responder = r; }));
  tela = { esperas: [PARADA], setEsperas: vi.fn(), mapa: {}, ocupado: false, enviar, aindaComQuemPediu: () => true, podeSomarEm: () => true };
});

it("sem nada mudar no meio, o pedido vai, com a comanda que o banco acabou de dizer", async () => {
  const gancho = await tocarEMudar(({ result }) => { expect(result.current.andamento).toEqual({ comanda: "5", texto: "Conferindo…" }); });
  expect(enviar.mock.calls).toEqual([[[PARADA], { conferida: DA_ANA }]]);
  expect(gancho.result.current.andamento).toBeNull();
});

it("quem envia é o de agora, com a lista e a comanda de agora, e não os do instante do toque", async () => {
  const deAgora = vi.fn(() => Promise.resolve());
  const levada = { ...PARADA, levadaAoCaixa: true };
  await tocarEMudar(({ rerender }) => rerender({ ...tela, esperas: [levada], enviar: deAgora }));
  expect(enviar).not.toHaveBeenCalled();
  expect(deAgora).toHaveBeenCalledWith([levada], { conferida: DA_ANA });
});

describe("a espera mudou enquanto o banco respondia: nada é enviado, e nada muda na lista", () => {
  it.each([
    ["foi para outra comanda", [{ ...PARADA, comanda: "8", guardadaEm: 200, comandaFechada: undefined }]],
    ["saiu da lista", []],
    ["é outra versão, com outros itens", [{ ...PARADA, guardadaEm: 200, items: [] }]],
    ["já não está parada", [{ ...PARADA, comandaFechada: undefined }]],
  ])("%s", async (_como, esperas) => {
    await tocarEMudar(({ rerender }) => rerender({ ...tela, esperas }));
    expect(enviar).not.toHaveBeenCalled();
    expect(tela.setEsperas).not.toHaveBeenCalled();
  });

  it("e a tela saiu: quem abrir de novo encontra a espera, e não um envio que ela não vê", async () => {
    await tocarEMudar(({ unmount }) => unmount());
    expect(enviar).not.toHaveBeenCalled();
  });
});

// A comanda aberta aqui sem internet só está na fila deste celular: o banco responde que não há nenhuma.
describe("a 5 aberta neste celular, que ainda não subiu", () => {
  const DAQUI = { id: "nova", comanda: "5", mesa: "2", items: [] };
  const abrirSemInternet = () => filaOffline.enfileirar({ tipo: "insert", payload: DAQUI, __tenant: "t1" });
  const semNinguem = { ...PARADA, aberta: null };
  const mostrou = () => tela.setEsperas.mock.calls.map(([mudar]) => mudar([semNinguem])[0].aberta?.id);

  it.each([
    ["já estava na fila no toque, e sobe durante a leitura", () => { tela.mapa = { 5: DAQUI }; abrirSemInternet(); }, () => filaOffline.limpar()],
    ["é aberta durante a leitura", () => {}, ({ rerender }) => { abrirSemInternet(); rerender({ ...tela, mapa: { 5: DAQUI } }); }],
  ])("%s: a linha diz de quem ela é, e nada é enviado", async (_como, antes, durante) => {
    tela.esperas = [semNinguem];
    antes();
    await tocarEMudar(durante, { aberta: null, error: null });
    expect(enviar).not.toHaveBeenCalled();
    expect(mostrou()).toEqual(["nova"]);
  });

  it("a que só a lista mostra, sem nada na fila, já fechou: o pedido abre uma nova", async () => {
    Object.assign(tela, { esperas: [semNinguem], mapa: { 5: DAQUI } });
    await tocarEMudar(() => {}, { aberta: null, error: null });
    expect(enviar).toHaveBeenCalledWith([semNinguem], { conferida: null });
  });
});

it("com a leitura no caminho, um segundo toque e a troca dela não fazem nada, nem pôr outra", async () => {
  tela.esperas = [PARADA, { ...PARADA, comanda: "8" }];
  await tocarEMudar(({ result }) => {
    act(() => { result.current.porNaComanda("5"); result.current.porNaComanda("8"); result.current.trocar("5", "12"); });
  });
  expect(lerQuemEstaCom).toHaveBeenCalledTimes(1);
  expect(enviar).toHaveBeenCalledTimes(1);
  expect(tela.setEsperas).not.toHaveBeenCalled();
});

// Com o cardápio ainda chegando os botões da linha estão ligados: o toque que não pode valer não some calado.
it("com a tela ocupada, pôr e trocar não acontecem, e a linha diz", () => {
  tela.ocupado = true;
  const { result } = montar();
  act(() => { result.current.porNaComanda("5"); result.current.trocar("5", "12"); });
  expect(lerQuemEstaCom).not.toHaveBeenCalled();
  expect(tela.setEsperas.mock.calls.map(([mudar]) => mudar([PARADA]).map((e) => [e.comanda, e.erro]))).toEqual(Array(2).fill([["5", "Este pedido ainda não foi lançado. Toque de novo."]]));
});

it("trocar a comanda de outra parada vale no meio da leitura", async () => {
  tela.esperas = [PARADA, { ...PARADA, comanda: "8" }];
  await tocarEMudar(({ result }) => { act(() => { result.current.trocar("8", "12"); }); });
  const [[mudar]] = tela.setEsperas.mock.calls;
  expect(mudar(tela.esperas).map((e) => e.comanda)).toEqual(["5", "12"]);
  expect(enviar).toHaveBeenCalledTimes(1);
});
