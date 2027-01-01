// @vitest-environment jsdom
//
// Rodada 348, ajuste 3 da revisão (ponto 7). O erro da comanda que fechou traz a mesa, o nome e quem abriu a que está com o
// número agora, para a tela dizer. O celular escrevia o objeto inteiro no console, e o serviço de erros guarda o console
// como migalha do próximo erro, com o nome do cliente dentro.
//
// Com o serviço de verdade, ligado como o app o liga, e o que ele manda pela rede lido daqui.
import { it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import { render, act, screen, within, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import * as Sentry from "@sentry/react";
import { AppProvider } from "@/context/AppContext";
import MobilePage from "@/pages/MobilePage";
import { initObservabilidade } from "@/lib/observabilidade";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const DA_CLIENTE = /Marilda|mesa 88/;
let mandados;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };

// O serviço põe a escuta dele no console uma vez só, na primeira ligada: o console calado do teste vem antes, e fica.
const calado = console.error;
beforeAll(() => { console.error = () => {}; });
afterAll(() => { console.error = calado; });

beforeEach(async () => {
  mandados = [];
  vi.stubEnv("MODE", "production");
  vi.stubEnv("VITE_SENTRY_DSN", "https://chave@erros.exemplo.com/1");
  vi.stubGlobal("fetch", async (_url, { body } = {}) => { mandados.push(typeof body === "string" ? body : new TextDecoder().decode(body)); return new Response("{}"); });
  initObservabilidade();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: GARCOM.role, authId: GARCOM.auth_id });
  reiniciarBanco({
    perfil: GARCOM, sessao: { access_token: token, user: { id: GARCOM.auth_id } },
    comandas: [{ id: "c5", comanda: "5", mesa: "3", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" }],
    tabelas: { products: [{ id: 1, name: "Cerveja", price: 16, category: "Bebidas", active: true }] },
  });
  guardarTokenDeTeste(token);
  render(<MemoryRouter><AppProvider><MobilePage /></AppProvider></MemoryRouter>);
  await respirar();
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: /Cerveja/ }));
  await clicar("Abrir carrinho do pedido");
  await clicar("Lançar pedido");
  fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "5" }));
});
afterEach(async () => { cleanup(); await Sentry.close(100); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const reabrirParaACliente = () => {
  fecharEmOutroAparelho("c5");
  banco.comandas.push({ id: "c5b", comanda: "5", mesa: "88", apelido: "Marilda", garcom: "Rui", status: "open", created_at: new Date().toISOString(), items: [], total: 0 });
};
/** Um erro qualquer do app, depois: ele leva as migalhas de antes. */
const oQueSaiuNoProximoErro = async () => {
  console.error("prova de que o console vira migalha:", { em: "qualquer objeto" });
  Sentry.captureException(new Error("outra coisa quebrou depois"));
  await Sentry.flush(500);
  const tudo = mandados.join("\n");
  expect(tudo).toContain("outra coisa quebrou depois");
  expect(tudo).toMatch(/prova de que o console vira migalha.*qualquer objeto/);
  return tudo;
};

it.each([
  ["lançando", async () => { reabrirParaACliente(); await clicar("Adicionar à Comanda"); }],
  ["enviando uma espera", async () => { await clicar(/Deixar em espera/); reabrirParaACliente(); await clicar(/em espera/); await clicar(/Enviar todos/); }],
])("a comanda que já é de outra cliente, %s: a tela diz de quem é, e o serviço de erros não", async (_como, fazer) => {
  await fazer();
  expect(document.body.textContent).toMatch(DA_CLIENTE);
  expect(await oQueSaiuNoProximoErro()).not.toMatch(DA_CLIENTE);
});

it("os outros erros vão com o código e o resumo, sem a linha do banco que veio dentro deles", async () => {
  banco.respostas.gravar_itens_comanda = { data: null, error: { code: "23514", message: "new row violates check constraint", details: "Failing row contains (c5, 5, mesa 88, Marilda).", hint: null } };
  await clicar("Adicionar à Comanda");
  const saiu = await oQueSaiuNoProximoErro();
  expect(saiu).toContain("23514");
  expect(saiu).not.toMatch(DA_CLIENTE);
});
