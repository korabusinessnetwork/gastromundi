// @vitest-environment jsdom
// Rodada 322: a mudança de preço que ficou sem resposta sobrevive a fechar a janela, e
// morre na saída. O AppProvider é o de verdade; só o Supabase é falso.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/context/bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { AppProvider, useCatalogo, useSessao } from "@/context/AppContext";
import { banco, A } from "@/context/bancoDaTrocaDeLogin";
import { filaOffline } from "@/lib/offline/filaApp";
import { useMudarPreco } from "./useMudarPreco";

const PRATO = { id: "prod-a", name: "Prato do A", price: 40 };
const app = {};
function Janela() { app.mudarPreco = useMudarPreco().mudarPreco; return null; }
function Tela({ aberta }) {
  app.sessao = useSessao();
  app.produtos = useCatalogo().products;
  return aberta && app.sessao.currentUser ? <Janela /> : null;
}

const respirar = async () => { for (let i = 0; i < 8; i++) await act(async () => {}); };
const desenhar = async (aberta) => {
  const arvore = <AppProvider><Tela aberta={aberta} /></AppProvider>;
  await act(async () => { if (app.tela) app.tela.rerender(arvore); else app.tela = render(arvore); });
  await respirar();
};
const entrar = async () => { await act(async () => { await app.sessao.login("gerente-a", "SenhaCerta#123"); }); await respirar(); };
const sair = async () => { await act(async () => { await app.sessao.logout(); }); await respirar(); };
const registros = () => banco.gravacoes.filter((g) => g.tabela === "operator_logs" && g.linha.action_type === "produto:editar").map((g) => g.linha.payload.msg);

/** A gravação entra no banco, a internet cai antes de a resposta chegar, e a janela é fechada sem ela. */
async function perderResposta() {
  banco.tabelas[A].products = [{ ...banco.tabelas[A].products[0], price: 45 }];
  banco.online = false;
  let r;
  await act(async () => { r = await app.mudarPreco(PRATO, 45); });
  await desenhar(false);
  banco.online = true;
  expect(r.mensagem).toMatch(/não deu para confirmar/i);
}

let onLineOriginal;
beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
  app.tela = null;
  await desenhar(false);
  await entrar();
  await desenhar(true);
  await perderResposta();
});
afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("mudança de preço sem resposta, com o AppProvider de verdade", () => {
  it("fechar e abrir a janela: a dúvida é resolvida, e este aparelho passa a ter o preço novo", async () => {
    expect(app.produtos[0].price).toBe(40);
    await desenhar(true);
    expect(registros()).toEqual(["Preço de Prato do A está em R$ 45,00. A tela mostrava R$ 40,00 quando esta mudança foi pedida, e a resposta do banco se perdeu"]);
    expect(app.produtos[0].price).toBe(45);
  });

  it("sair e entrar de novo, com a mesma conta: a dúvida ficou na sessão de antes, e nada é registrado", async () => {
    await sair();
    await entrar();
    await desenhar(true);
    await act(async () => { await app.mudarPreco({ ...PRATO, price: 45 }, 50); });
    expect(registros()).toEqual(["Preço de Prato do A mudou de R$ 45,00 para R$ 50,00"]);
  });
});
