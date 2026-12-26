// @vitest-environment jsdom
//
// Rodada 260: com o acesso desligado, o banco esconde os estabelecimentos sem dar
// erro, e o Console dizia "Nenhum estabelecimento ainda, crie o primeiro". Aqui o
// módulo do Console é o de verdade e só o client do Supabase é dublado, porque o
// que se prova é a pergunta que a tela faz ao banco e com qual token.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { tokenDe } from "@/test/sessaoDeTeste";
import ConsolePage from "./ConsolePage";

const TOKEN = tokenDe({ tenantId: null, cargo: "plataforma", authId: "auth-vera" });
const LOJA = { id: "t1", nome: "Bar do Zé", plano_codigo: "basico", tema: {}, slug: "bardoze", created_at: "2026-01-10T12:00:00Z" };
const LOJA2 = { ...LOJA, id: "t2", nome: "Padaria da Lia", slug: "lia" };
const logout = vi.fn();

const comSessao = (token) =>
  supabase.auth.getSession.mockResolvedValue({ data: { session: token ? { access_token: token } : null } });
const perguntas = () => supabase.calls.filter((c) => c.rpc === "is_super_admin");
const abrir = (route = "/console?aba=estabelecimentos") => renderWithProviders(<ConsolePage />, { route });
const definirRede = (ligada) => Object.defineProperty(window.navigator, "onLine", { value: ligada, configurable: true });

describe("ConsolePage, o acesso desligado", () => {
  beforeEach(() => {
    supabase.reset();
    supabase.setTableResult("planos", { data: [{ codigo: "basico", nome: "Básico", ordem: 1 }], error: null });
    comSessao(TOKEN);
    logout.mockReset();
    setAppMock({ currentUser: { name: "Vera", role: "plataforma" }, logout });
  });
  afterEach(() => definirRede(true));

  for (const aba of ["", "?aba=estabelecimentos"]) {
    it(`diz que o acesso foi desligado, em vez de uma base vazia (/console${aba})`, async () => {
      supabase.setRpcResult("is_super_admin", { data: false, error: null });
      const user = userEvent.setup();
      abrir(`/console${aba}`);

      expect(await screen.findByRole("heading", { name: "Seu acesso ao Console foi desligado." })).toBeInTheDocument();
      expect(screen.getByText("Fale com quem administra a Kora.")).toBeInTheDocument();
      expect(screen.queryByText(/Nenhum estabelecimento/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Seções do console" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Criar o primeiro|Novo estabelecimento/i })).not.toBeInTheDocument();

      // A única saída da tela, e ela funciona.
      const botoes = screen.getAllByRole("button");
      expect(botoes).toHaveLength(1);
      await user.click(screen.getByRole("button", { name: "Sair" }));
      expect(logout).toHaveBeenCalledTimes(1);
    });
  }

  it("pergunta ao banco com o token da sessão preso no pedido", async () => {
    supabase.setRpcResult("is_super_admin", { data: false, error: null });
    abrir();
    await screen.findByText("Seu acesso ao Console foi desligado.");
    expect(perguntas()).toContainEqual({ rpc: "is_super_admin", method: "setHeader", args: ["Authorization", `Bearer ${TOKEN}`] });
  });

  it("com o acesso valendo e a base vazia de verdade, continua o convite para criar o primeiro", async () => {
    supabase.setRpcResult("is_super_admin", { data: true, error: null });
    abrir();
    expect(await screen.findByText("Nenhum estabelecimento ainda")).toBeInTheDocument();
    expect(screen.queryByText(/acesso ao Console foi desligado/i)).not.toBeInTheDocument();
  });

  it("com a lista da plataforma na tela, nem pergunta", async () => {
    supabase.setTableResult("tenants", { data: [LOJA, LOJA2], error: null });
    abrir();
    expect(await screen.findByText("Bar do Zé")).toBeInTheDocument();
    expect(perguntas()).toEqual([]);
  });

  it("se a pergunta falha pela internet, não acusa desligamento nem mostra base vazia, e deixa tentar de novo", async () => {
    supabase.setRpcError("is_super_admin", { message: "TypeError: Failed to fetch" });
    const user = userEvent.setup();
    abrir();
    expect(await screen.findByText(/Não foi possível carregar os estabelecimentos/)).toBeInTheDocument();
    expect(screen.queryByText(/desligado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhum estabelecimento ainda/i)).not.toBeInTheDocument();

    supabase.setTableResult("tenants", { data: [LOJA], error: null });
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Bar do Zé")).toBeInTheDocument();
  });

  // Sem sessão valendo o banco responde à visitante, que também não é super-admin:
  // o "não" dela não quer dizer que alguém desligou o acesso.
  it("sem sessão neste navegador, não pergunta e não acusa desligamento", async () => {
    comSessao(null);
    supabase.setRpcResult("is_super_admin", { data: false, error: null });
    abrir();
    expect(await screen.findByText(/Não foi possível carregar os estabelecimentos/)).toBeInTheDocument();
    expect(perguntas()).toEqual([]);
    expect(screen.queryByText(/desligado/i)).not.toBeInTheDocument();
  });

  it("falha na própria lista continua sendo erro de leitura, sem pergunta", async () => {
    supabase.setTableError("tenants", { message: "network" });
    supabase.setRpcResult("is_super_admin", { data: false, error: null });
    abrir();
    expect(await screen.findByText(/Não foi possível carregar os estabelecimentos/)).toBeInTheDocument();
    expect(perguntas()).toEqual([]);
  });

  // Quem virou funcionário de um restaurante lê a própria loja, e só ela.
  it("rebaixado para um restaurante, a loja dele não passa por base inteira", async () => {
    supabase.setTableResult("tenants", { data: [LOJA], error: null });
    supabase.setRpcResult("is_super_admin", { data: false, error: null });
    abrir();
    expect(await screen.findByText("Seu acesso ao Console foi desligado.")).toBeInTheDocument();
    expect(screen.queryByText("Bar do Zé")).not.toBeInTheDocument();
  });

  it("com uma loja só e sem conseguir confirmar, a lista aparece", async () => {
    supabase.setTableResult("tenants", { data: [LOJA], error: null });
    supabase.setRpcError("is_super_admin", { message: "TypeError: Failed to fetch" });
    abrir();
    expect(await screen.findByText("Bar do Zé")).toBeInTheDocument();
    expect(screen.queryByText(/desligado/i)).not.toBeInTheDocument();
  });

  // O banco esconde os pagamentos sem dar erro: o Dashboard lia R$ 0,00 recebido no
  // mês, e a janela, que a loja nunca pagou.
  describe("desligado com o Console já aberto", () => {
    const abrirEDesligar = async (resposta, route) => {
      supabase.setTableResult("tenants", { data: [LOJA, LOJA2], error: null });
      supabase.setTableResult("assinaturas", { data: [{ tenant_id: "t1", valor_mensal: 300, data_vencimento: "2099-01-10", carencia_dias: 5, status: "ativo", isento_ate: null, isencao_motivo: null }], error: null });
      abrir(route);
      await screen.findByText("Bar do Zé");
      resposta();
    };
    const naoVale = () => supabase.setRpcResult("is_super_admin", { data: false, error: null });
    const semResposta = () => supabase.setRpcError("is_super_admin", { message: "TypeError: Failed to fetch" });
    const irPara = (nome) => userEvent.click(screen.getByRole("button", { name: nome }));

    it("ao trocar de aba, a frase aparece no lugar de números zerados", async () => {
      await abrirEDesligar(naoVale);
      await irPara(/^Dashboard/);
      expect(await screen.findByText("Seu acesso ao Console foi desligado.")).toBeInTheDocument();
      expect(screen.queryByText(/Recebido este mês/)).not.toBeInTheDocument();
    });

    for (const aba of ["estabelecimentos", "planos"]) {
      it(`ao abrir os pagamentos de uma loja, também (${aba})`, async () => {
        await abrirEDesligar(naoVale, `/console?aba=${aba}`);
        await irPara("Ver pagamentos de Bar do Zé");
        expect(await screen.findByText("Seu acesso ao Console foi desligado.")).toBeInTheDocument();
        expect(screen.queryByText(/Nenhum pagamento registrado/)).not.toBeInTheDocument();
      });
    }

    it("sem conseguir confirmar, a troca de aba segue normal", async () => {
      await abrirEDesligar(semResposta);
      await irPara(/^Dashboard/);
      expect(await screen.findByText(/Recebido este mês/)).toBeInTheDocument();
      expect(screen.queryByText(/desligado/i)).not.toBeInTheDocument();
    });
  });

  describe("quando a conexão volta com o Console aberto", () => {
    const abrirCairEVoltar = async () => {
      supabase.setTableResult("tenants", { data: [LOJA, LOJA2], error: null });
      definirRede(false);
      abrir();
      await screen.findByText("Bar do Zé");
      supabase.setTableResult("tenants", { data: [], error: null });
      definirRede(true);
      fireEvent(window, new Event("online"));
    };

    it("desligado nesse meio tempo, a lista velha sai e a frase aparece", async () => {
      supabase.setRpcResult("is_super_admin", { data: false, error: null });
      await abrirCairEVoltar();
      expect(await screen.findByText("Seu acesso ao Console foi desligado.")).toBeInTheDocument();
      expect(screen.queryByText("Bar do Zé")).not.toBeInTheDocument();
      expect(screen.queryByText("Dados atualizados.")).not.toBeInTheDocument();
    });

    it("sem conseguir confirmar, a lista que já estava na tela fica", async () => {
      supabase.setRpcError("is_super_admin", { message: "TypeError: Failed to fetch" });
      await abrirCairEVoltar();
      expect(await screen.findByText("Não foi possível atualizar os dados.")).toBeInTheDocument();
      expect(screen.getByText("Bar do Zé")).toBeInTheDocument();
      expect(screen.queryByText(/desligado/i)).not.toBeInTheDocument();
    });
  });
});
