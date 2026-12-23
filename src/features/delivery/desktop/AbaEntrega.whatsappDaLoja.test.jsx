// @vitest-environment jsdom
//
// Rodada 250. O campo "WhatsApp da loja", na aba Entrega: é o número do botão
// "Falar com a loja no WhatsApp" do cardápio online. Máscara de telefone como o
// resto do sistema, validação antes de gravar com uma frase de gente, e só os
// dígitos no banco. O app sobe antes da migration 20270308: com o banco sem a
// coluna, a aba abre e o resto da configuração continua gravando.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

// O mapa arrasta Leaflet inteiro para o jsdom e não tem nada a ver com o campo.
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));

import { supabase } from "@/lib/supabase";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import { carregarConfigDelivery } from "@/features/delivery/dados/admin";
import AbaEntrega from "./AbaEntrega";

let aviso;

beforeEach(() => {
  supabase.reset();
  aviso = vi.fn();
});

async function abrir({ isAdmin = true } = {}) {
  render(
    <AbaEntrega
      isAdmin={isAdmin}
      tenant={{ id: "t1" }}
      currentUser={{ username: "dono", name: "Dono", role: "admin" }}
      aviso={aviso}
    />,
  );
  return screen.findByLabelText("WhatsApp da loja");
}

const AJUDA = /Aparece no cardápio online como o botão Falar com a loja no WhatsApp/;
const ERRO = "Confira o número: DDD e o número completo, como (11) 91234-5678.";

// O banco de antes da 20270308: pedir a coluna nova na leitura (ou na volta da
// gravação) é recusado com 42703, e mandá-la no corpo, com PGRST204, como o
// PostgREST faz.
const COLUNA_AUSENTE = { code: "42703", message: "column config_delivery.whatsapp_loja does not exist" };
function instalarBancoSemAColuna(linhaInicial) {
  const banco = { linha: { ...linhaInicial }, escritas: [], leituras: [] };
  const ultimaSelecao = () =>
    [...supabase.calls].reverse().find((c) => c.table === "config_delivery" && c.method === "select")?.args?.[0] ?? "";
  supabase.setTableHandler("config_delivery", ({ method, args }) => {
    const colunas = method === "select" ? args[0] : ultimaSelecao();
    banco.leituras.push(colunas);
    if (method === "upsert" && Object.prototype.hasOwnProperty.call(args[0], "whatsapp_loja")) {
      return { data: null, error: { code: "PGRST204", message: "Could not find the 'whatsapp_loja' column" } };
    }
    if (String(colunas).includes("whatsapp_loja")) return { data: null, error: COLUNA_AUSENTE };
    if (method === "upsert") {
      banco.escritas.push({ ...args[0] });
      banco.linha = { ...banco.linha, ...args[0] };
    }
    return { data: { ...banco.linha }, error: null };
  });
  return banco;
}

describe("aba Entrega, o campo WhatsApp da loja", () => {
  it("mostra o número salvo com a máscara, e a ajuda diz onde ele aparece e que vazio esconde o botão", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const campo = await abrir();
    expect(campo).toHaveValue("(11) 98765-4321");
    expect(screen.getByText(AJUDA)).toBeInTheDocument();
    expect(screen.getByText(AJUDA).textContent).toMatch(/Deixe vazio para esconder o botão/);
  });

  it("digitar vai pondo a máscara, e sair do campo grava só os dígitos, e só ele", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.type(campo, "11987654321");
    expect(campo).toHaveValue("(11) 98765-4321");
    await user.tab();

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBe("11987654321");
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["tenant_id", "updated_at", "whatsapp_loja"]);
    expect(banco.linha.aberto).toBe(true);
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Configurações salvas.", "ok"));
  });

  it("Enter também grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();
    await user.type(campo, "5133334444{Enter}");
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBe("5133334444");
  });

  it("número que não existe não grava: a frase aparece embaixo do campo e some quando a pessoa corrige", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.type(campo, "1198765");
    await user.tab();

    expect(await screen.findByText(ERRO)).toBeInTheDocument();
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(banco.escritas).toHaveLength(0);

    await user.type(campo, "4321");
    expect(screen.queryByText(ERRO)).not.toBeInTheDocument();
  });

  // Ajuste 1 da revisão: o campo cortava em 11 dígitos o que a pessoa colava, e
  // "+55 91 98765-4321" gravava "55919876543", um número de DDD 55 que passa na
  // régua. O botão de todos os clientes abriria a conversa com um desconhecido.
  it("colar o número como o WhatsApp mostra, com o +55, grava o DDD e o número, sem o 55", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.click(campo);
    await user.paste("+55 91 98765-4321");
    expect(campo).toHaveValue("(91) 98765-4321");
    await user.tab();

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBe("91987654321");
    expect(banco.escritas[0].whatsapp_loja).not.toBe("55919876543");
    expect(screen.queryByText(ERRO)).not.toBeInTheDocument();
  });

  it("o que passa de 11 dígitos não é cortado em silêncio: aparece inteiro, a frase aparece e nada grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.click(campo);
    await user.paste("5591987654321");
    expect(campo).toHaveValue("5591987654321");
    await user.tab();

    expect(await screen.findByText(ERRO)).toBeInTheDocument();
    expect(banco.escritas).toHaveLength(0);
    expect(aviso).not.toHaveBeenCalledWith("Configurações salvas.", "ok");
  });

  it("apagar o número grava nulo: o botão some do cardápio", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.clear(campo);
    await user.tab();

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBeNull();
  });

  it("passar pelo campo sem mudar nada não grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const user = userEvent.setup();
    const campo = await abrir();
    await user.click(campo);
    await user.tab();
    expect(banco.escritas).toHaveLength(0);
  });

  it("quem não pode mexer na configuração vê o número, mas não edita", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const campo = await abrir({ isAdmin: false });
    expect(campo).toBeDisabled();
    expect(campo).toHaveValue("(11) 98765-4321");
  });
});

describe("banco ainda sem a migration 20270308 (o app sobe antes)", () => {
  it("a leitura da configuração cai para as colunas de antes, e avisa que o campo não existe ainda", async () => {
    instalarBancoSemAColuna({ tenant_id: "t1", aberto: true, pedido_minimo: 20 });
    const { data, error, semWhatsappDaLoja } = await carregarConfigDelivery();
    expect(error).toBeNull();
    expect(data).toMatchObject({ aberto: true, pedido_minimo: 20 });
    expect(semWhatsappDaLoja).toBe(true);
  });

  it("a aba abre, o campo fica travado com o porquê, e o resto da configuração continua gravando", async () => {
    const banco = instalarBancoSemAColuna({ tenant_id: "t1", aberto: true, permite_retirada: false, faixas_taxa: [] });
    const user = userEvent.setup();
    const campo = await abrir();

    expect(screen.queryByText("Não foi possível carregar a configuração de entrega.")).not.toBeInTheDocument();
    expect(campo).toBeDisabled();
    expect(screen.getByText(/Este campo fica disponível assim que a atualização do sistema terminar/)).toBeInTheDocument();

    // Ligar a retirada no local grava, e a volta da gravação vem sem a coluna nova.
    const retirada = screen.getAllByRole("checkbox")[0];
    await user.click(retirada);
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0]).toMatchObject({ permite_retirada: true, tenant_id: "t1" });
    expect(banco.escritas[0]).not.toHaveProperty("whatsapp_loja");
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Configurações salvas.", "ok"));
    expect(aviso).not.toHaveBeenCalledWith("Não foi possível salvar.", "err");
  });
});
