// @vitest-environment jsdom
//
// Rodada 300. A chave "Agendar com a loja fechada", na aba Entrega: nasce
// desligada, só liga com o horário automático preenchido (sem ele, a tela leva a
// pessoa até lá), e grava só o prazo escolhido. O app sobe antes da migration
// 20270420: com o banco sem a coluna, a chave trava e o resto continua gravando.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));

import { getPermissions } from "@/constants/roles";
import { supabase } from "@/lib/supabase";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import { carregarConfigDelivery } from "@/features/delivery/dados/admin";
import AbaEntrega from "./AbaEntrega";

const HORARIO = { auto: true, dias: [1, 2, 3, 4, 5], faixas: [{ abre: "11:00", fecha: "14:00" }] };

let aviso;
beforeEach(() => {
  supabase.reset();
  aviso = vi.fn();
});

function Onde() {
  const { pathname, search } = useLocation();
  return <p>Tela {pathname + search}</p>;
}

async function abrir({ isAdmin = true, role = "admin" } = {}) {
  render(
    <MemoryRouter initialEntries={["/app/delivery"]}>
      <Routes>
        <Route
          path="/app/delivery"
          element={<AbaEntrega isAdmin={isAdmin} tenant={{ id: "t1" }} currentUser={{ username: "dono", name: "Dono", role, permissions: getPermissions(role) }} aviso={aviso} />}
        />
        <Route path="*" element={<Onde />} />
      </Routes>
    </MemoryRouter>,
  );
  return screen.findByRole("checkbox", { name: /Agendar com a loja fechada/ });
}

const prazo = (nome) => screen.queryByRole("button", { name: nome });
const instalar = (linha = {}) => instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", horario: HORARIO, agendar_dias: null, agendar_limite: null, dias_fechados: [], ...linha });

describe("aba Entrega, agendar com a loja fechada", () => {
  it("nasce desligada; ligar aceita para hoje e amanhã, e grava só isso", async () => {
    const banco = instalar();
    const chave = await abrir();
    expect(chave).not.toBeChecked();
    expect(chave).toBeEnabled();
    expect(prazo("Hoje e amanhã")).toBeNull();

    await userEvent.click(chave);
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["agendar_dias", "tenant_id", "updated_at"]);
    expect(banco.linha.agendar_dias).toBe(1);
    expect(await screen.findByRole("button", { name: "Hoje e amanhã" })).toHaveAttribute("aria-pressed", "true");
    expect(chave).toBeChecked();
  });

  it("troca o prazo num toque, e desligar apaga", async () => {
    const banco = instalar({ agendar_dias: 1 });
    const chave = await abrir();
    await userEvent.click(prazo("Até 7 dias"));
    await waitFor(() => expect(banco.linha.agendar_dias).toBe(7));
    expect(await screen.findByRole("button", { name: "Até 7 dias" })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(chave);
    await waitFor(() => expect(banco.linha.agendar_dias).toBeNull());
    expect(prazo("Até 7 dias")).toBeNull();
  });

  it.each([
    ["sem horário nenhum", {}],
    ["com o automático desligado", { ...HORARIO, auto: false }],
    ["com uma faixa pela metade", { ...HORARIO, faixas: [{ abre: "11:00", fecha: null }] }],
  ])("%s, a chave não liga e o botão leva ao horário", async (_nome, horario) => {
    instalar({ horario });
    const chave = await abrir();
    expect(chave).toBeDisabled();
    expect(screen.getByText(/Antes, preencha o horário de funcionamento/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Preencher o horário" }));
    expect(screen.getByText("Tela /app/configuracoes?aba=delivery")).toBeInTheDocument();
  });

  it("o Gerente, que não abre as Configurações, lê a quem pedir, em vez de um botão que não leva a lugar nenhum", async () => {
    instalar({ horario: {} });
    expect(await abrir({ role: "gerente" })).toBeDisabled();
    expect(getPermissions("gerente").configuracoes).toBe(false);
    expect(screen.queryByRole("link", { name: "Preencher o horário" })).toBeNull();
    expect(screen.getByText("Peça ao administrador para preencher o horário em Configurações, Delivery.")).toBeInTheDocument();
  });

  it("antes de ligar, manda atualizar os outros computadores: a versão antiga não mostra o agendado", async () => {
    instalar();
    const chave = await abrir();
    expect(screen.getByText(/Antes de ligar, toque em Atualizar nos outros computadores que mostrarem o aviso de versão nova/)).toBeInTheDocument();
    await userEvent.click(chave);
    expect(await screen.findByText(/com o login do caixa ou da gerência/)).toBeInTheDocument();
    expect(screen.queryByText(/Antes de ligar/)).toBeNull();
  });

  it("ligada, diz quem ouve o aviso, e leva até onde se marcam os dias em que a loja não abre", async () => {
    instalar({ agendar_dias: 7 });
    await abrir();
    expect(screen.getByText(/Deixe o sistema aberto em pelo menos um aparelho, com o login do caixa ou da gerência\./)).toBeInTheDocument();
    expect(screen.getByText(/Vai fechar em um feriado, ou tirar férias\? Marque os dias, e ninguém agenda para eles\./)).toBeInTheDocument();
    expect(screen.queryByText(/Desligue esta chave antes/)).toBeNull();
    // Todo link desta chave é um botão da tela: sem a cor de um deles, sai no azul do navegador.
    expect(screen.getByRole("link", { name: "Marcar os dias" })).toHaveClass("delivery-view__btn--secundario");
    await userEvent.click(screen.getByRole("link", { name: "Marcar os dias" }));
    expect(screen.getByText("Tela /app/configuracoes?aba=delivery")).toBeInTheDocument();
  });

  it("o Gerente, que não abre as Configurações, lê a quem pedir para marcar os dias", async () => {
    instalar({ agendar_dias: 7 });
    await abrir({ role: "gerente" });
    expect(screen.getByText(/Peça ao administrador para marcar os dias em Configurações, Delivery, e ninguém agenda para eles\./)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Marcar os dias" })).toBeNull();
  });

  // Rodada 321.
  it("o limite por horário nasce sem limite, e trocar grava só ele", async () => {
    const banco = instalar({ agendar_dias: 1 });
    await abrir();
    const grupo = within(screen.getByRole("group", { name: "Quantos pedidos você aceita no mesmo horário?" }));
    expect(grupo.getAllByRole("button").map((b) => b.textContent)).toEqual(["Sem limite", "1", "2", "3", "5", "10", "15", "20"]);
    expect(grupo.getByRole("button", { name: "Sem limite" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Vários clientes podem marcar o mesmo horário.")).toBeInTheDocument();

    await userEvent.click(grupo.getByRole("button", { name: "3 pedidos" }));
    await waitFor(() => expect(banco.linha.agendar_limite).toBe(3));
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["agendar_limite", "tenant_id", "updated_at"]);
    expect(await screen.findByText(/Com 3 pedidos marcados, o horário aparece como lotado e o cliente escolhe outro\. Pedido cancelado libera a vaga\./)).toBeInTheDocument();
    expect(grupo.getByRole("button", { name: "3 pedidos" })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(grupo.getByRole("button", { name: "Sem limite" }));
    await waitFor(() => expect(banco.linha.agendar_limite).toBeNull());
  });

  it("um pedido só por horário fala no singular, e quem não é da gerência só vê", async () => {
    instalar({ agendar_dias: 1, agendar_limite: 1 });
    await abrir({ isAdmin: false });
    expect(screen.getByText(/Com 1 pedido marcado, o horário aparece como lotado/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sem limite" })).toBeDisabled();
  });

  it("com a chave desligada, não pergunta o limite", async () => {
    instalar({ agendar_limite: 3 });
    await abrir();
    expect(screen.queryByText("Quantos pedidos você aceita no mesmo horário?")).toBeNull();
  });

  it("com o banco ainda sem a 20270502, o limite não aparece pela metade, e o feriado continua com o aviso de antes", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", horario: HORARIO, agendar_dias: 7 });
    await abrir();
    expect(screen.queryByRole("button", { name: "Sem limite" })).toBeNull();
    expect(screen.getByText("Quantos pedidos você aceita no mesmo horário?")).toBeInTheDocument();
    expect(screen.getByText("Esta opção fica disponível assim que a atualização do sistema terminar.")).toBeInTheDocument();
    expect(screen.getByText(/Vai fechar em um feriado\? Desligue esta chave antes, para ninguém agendar para esse dia/)).toBeInTheDocument();
  });

  it("ligada e depois sem o horário: diz que está parada, e dá para desligar", async () => {
    const banco = instalar({ horario: { ...HORARIO, auto: false }, agendar_dias: 3 });
    const chave = await abrir();
    expect(screen.getByRole("alert")).toHaveTextContent(/Parado: sem o horário automático preenchido, o cliente não consegue agendar/);
    expect(chave).toBeEnabled();
    await userEvent.click(chave);
    await waitFor(() => expect(banco.linha.agendar_dias).toBeNull());
  });

  it("com o preparo maior que o tempo aberto, avisa que nenhum horário cabe", async () => {
    instalar({ agendar_dias: 1, tempo_preparo_min: 200 });
    await abrir();
    expect(screen.getByRole("alert")).toHaveTextContent(/Nenhum horário cabe/);
  });

  it("quem não é da gerência só vê", async () => {
    instalar({ agendar_dias: 1 });
    expect(await abrir({ isAdmin: false })).toBeDisabled();
    expect(prazo("Até 3 dias")).toBeDisabled();
  });
});

describe("com o banco ainda sem a 20270420", () => {
  function instalarSemAColuna() {
    const banco = { linha: { tenant_id: "t1", horario: HORARIO, whatsapp_loja: "11987654321", pedido_minimo: 0, faixas_taxa: [] }, escritas: [] };
    const selecao = () => [...supabase.calls].reverse().find((c) => c.table === "config_delivery" && c.method === "select")?.args?.[0] ?? "";
    supabase.setTableHandler("config_delivery", ({ method, args }) => {
      if (String(method === "select" ? args[0] : selecao()).includes("agendar_dias")) {
        return { data: null, error: { code: "42703", message: "column config_delivery.agendar_dias does not exist" } };
      }
      if (method === "upsert") { banco.escritas.push(args[0]); banco.linha = { ...banco.linha, ...args[0] }; }
      return { data: { ...banco.linha }, error: null };
    });
    return banco;
  }

  it("a chave trava e diz por quê, e o WhatsApp da loja, que o banco já tem, continua lá", async () => {
    const banco = instalarSemAColuna();
    const chave = await abrir();
    expect(chave).toBeDisabled();
    expect(screen.getByText(/fica disponível assim que a atualização do sistema terminar/)).toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp da loja")).toHaveValue("(11) 98765-4321");
    await userEvent.click(screen.getByRole("checkbox", { name: /Confirmar no WhatsApp/ }));
    await waitFor(() => expect(banco.linha.whatsapp_no_aceite).toBe(true));
  });

  it("a leitura diz o que falta, e nada além", async () => {
    instalarSemAColuna();
    const lida = await carregarConfigDelivery();
    expect(lida).toMatchObject({ error: null, semAgendamento: true, semWhatsappDaLoja: false });
    expect(lida.data.whatsapp_loja).toBe("11987654321");
  });
});
