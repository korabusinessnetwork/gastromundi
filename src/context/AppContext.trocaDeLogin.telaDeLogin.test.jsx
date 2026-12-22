// @vitest-environment jsdom
//
// Rodada 235: montar o app do zero na saída não pode ser visto por quem usa. A
// tela de login aparece na hora, uma vez só, e não é montada de novo durante o
// login: o que foi digitado, o erro e o motivo de uma recusa continuam lá. O
// AppProvider, a rota protegida e a tela de login são os de verdade.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent, cleanup } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

const consoleProprio = vi.hoisted(() => ({ ligado: false }));
vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/console/regras/consoleHost", async (original) => ({ ...(await original()), consoleAtivo: () => consoleProprio.ligado }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
const { imprimirLancamento } = vi.hoisted(() => ({ imprimirLancamento: vi.fn() }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento }));

import { AppProvider, useSessao, useCatalogo } from "./AppContext";
import LoginPage from "@/pages/LoginPage";
import PrivateRoute from "@/routes/PrivateRoute";
import { filaOffline } from "@/lib/offline/filaApp";
import { banco, A } from "./bancoDaTrocaDeLogin";

function Painel() {
  const { currentUser, logout } = useSessao();
  const { products } = useCatalogo();
  return (
    <div>
      <p>Olá, {currentUser.name}</p>
      <ul>{products.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
      <button onClick={() => logout()}>Sair</button>
    </div>
  );
}

const respirar = async (vezes = 8) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };

async function abrir() {
  const router = createMemoryRouter([
    { path: "/login", element: <LoginPage /> },
    { path: "/app", element: <PrivateRoute><Painel /></PrivateRoute> },
  ], { initialEntries: ["/app"] });
  await act(async () => { render(<AppProvider><RouterProvider router={router} /></AppProvider>); });
  await respirar();
}

const campo = (nome) => screen.getByPlaceholderText(nome);
async function entrarPelaTela(usuario, senha = "SenhaCerta#123") {
  fireEvent.change(campo("Digite seu usuário"), { target: { value: usuario } });
  fireEvent.change(campo("Digite sua senha"), { target: { value: senha } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Entrar" })); });
  await respirar();
}
/** Cada montagem da tela de login pergunta a marca do endereço uma vez. */
const montagensDoLogin = () => banco.rpcs.filter((r) => r.nome === "branding_por_slug").length;

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
  consoleProprio.ligado = false;
  imprimirLancamento.mockReset();
  imprimirLancamento.mockResolvedValue({ error: null, impresso: true });
});
afterEach(cleanup);

describe("a tela de login na troca de quem está logado (rodada 235)", () => {
  it("sair leva à tela de login na hora, montada uma vez, e entrar mostra só o que é de quem entrou", async () => {
    await abrir();
    await entrarPelaTela("gerente-a");
    expect(screen.getByText("Prato secreto do A")).toBeTruthy();
    const antes = montagensDoLogin();

    // A saída no servidor ainda a caminho: a tela não espera por ela.
    const presa = banco.prender("signOut");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sair" })); });
    expect(screen.getByRole("button", { name: "Entrar" }).disabled).toBe(false);
    expect(screen.queryByText("Prato secreto do A")).toBeNull();
    await act(async () => { presa.soltar(); });
    await respirar();
    expect(montagensDoLogin()).toBe(antes + 1);

    await entrarPelaTela("admin-b");
    expect(screen.getByText("Olá, Admin do B")).toBeTruthy();
    expect(screen.queryByText("Prato secreto do A")).toBeNull();
    expect(montagensDoLogin()).toBe(antes + 1);
  });

  it("senha errada: o usuário digitado e o erro continuam na tela", async () => {
    await abrir();
    await entrarPelaTela("gerente-a");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sair" })); });
    await respirar();
    const montagens = montagensDoLogin();

    await entrarPelaTela("ninguem");

    expect(screen.getByRole("alert").textContent).toContain("Usuário ou senha incorretos");
    expect(campo("Digite seu usuário").value).toBe("ninguem");
    expect(montagensDoLogin()).toBe(montagens);
  });

  it("a conta da plataforma recusada no endereço do estabelecimento continua vendo o motivo", async () => {
    consoleProprio.ligado = true;
    await abrir();

    await entrarPelaTela("plataforma");
    await respirar();

    expect(screen.getByRole("alert").textContent).toContain("Esta conta é da plataforma");
    expect(banco.quem()).toBeNull();
    // E a recusa não deixa nada no caminho de quem entra em seguida.
    await entrarPelaTela("gerente-a");
    expect(screen.getByText("Prato secreto do A")).toBeTruthy();
  });
});

describe("o caixa que imprime os pedidos do Palm, na troca de quem está logado (rodada 235)", () => {
  const lancada = (id, comanda, hora) => ({
    id, comanda, status: "open", total: 40, tenant_id: A,
    items: [{ uid: `item-${id}`, id: "prod-a", name: "Prato secreto do A", price: 40, qty: 1, launched_at: hora }],
  });
  const sairPelaTela = async () => {
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sair" })); });
    await respirar();
  };

  it("os avisos de quem saiu não ficam para quem entrou", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    imprimirLancamento.mockResolvedValue({ error: { message: "Impressora sem papel." }, impresso: true });
    banco.erros.fechamentos = { code: "42501", message: "permission denied" };
    await abrir();
    await entrarPelaTela("gerente-a");
    await act(async () => { banco.emitir("pending", { eventType: "INSERT", new: lancada("nova-a", "8", "2026-12-22T15:20:00.000Z"), old: {} }); });
    await respirar();
    const avisos = () => screen.queryAllByRole("alert").map((a) => a.textContent).join(" | ");
    expect(avisos()).toContain("os fechamentos de caixa");
    expect(avisos()).toContain("Comanda 8");

    await sairPelaTela();
    expect(avisos()).toBe("");

    // Durante a carga do B, que ainda não disse o que deu errado nela.
    const presa = banco.prender("products");
    await entrarPelaTela("admin-b");
    expect(screen.getByText("Olá, Admin do B")).toBeTruthy();
    expect(avisos()).toBe("");
    await act(async () => { presa.soltar(); });
    await respirar();
  });

  it("o pedido que o Palm lançou com o caixa na tela de login sai na cozinha quando o próximo entra", async () => {
    await abrir();
    await entrarPelaTela("gerente-a");
    await sairPelaTela();
    banco.tabelas[A].pending.push(lancada("na-troca", "9", "2026-12-22T15:30:00.000Z"));

    await entrarPelaTela("gerente-a");

    expect(imprimirLancamento.mock.calls.map(([p]) => p.comanda)).toEqual(["9"]);
  });
});
