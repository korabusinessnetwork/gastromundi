// @vitest-environment jsdom
//
// Rodada 275. O campo "WhatsApp da loja" (o número do botão "Falar com a loja
// no WhatsApp" do cardápio online, rodada 250) também na aba Delivery das
// Configurações do computador. Esta aba grava com o botão Salvar, e o número só
// vai junto quando a pessoa mudou o campo: Salvar o horário, ou ligar uma chave,
// nunca regrava o número que a aba leu ao abrir, senão a troca ou o apagamento
// feito em outro aparelho é desfeito em silêncio (achado A-1 da revisão de
// segurança da rodada 250).
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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
import { setAppMock } from "@/test/mockApp";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import DeliveryTab from "./DeliveryTab";

const AJUDA = /Aparece no cardápio online como o botão Falar com a loja no WhatsApp/;
const ERRO = "Confira o número: DDD e o número completo, como (11) 91234-5678.";
const NADA_SALVO = "Nada foi salvo: confira o número do WhatsApp da loja.";
const ERRO_DE_FORA = "Use um número do Brasil, sem o + ou com o +55: o DDD e o número, como (11) 91234-5678.";
const chaves = (corpo) => Object.keys(corpo).sort();

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  setAppMock();
});

async function abrir() {
  render(<DeliveryTab sz={{ pad: 16 }} />);
  return screen.findByLabelText("WhatsApp da loja");
}

const salvar = () => screen.getByRole("button", { name: "Salvar" });
const ligarHorario = () => screen.getByRole("button", { name: "Abrir e fechar o delivery automaticamente" });

// O banco de antes da 20270308 (o mesmo molde de AbaEntrega.whatsappDaLoja):
// pedir a coluna nova na leitura, ou na volta da gravação, é recusado com
// 42703; mandá-la no corpo, com PGRST204.
const COLUNA_AUSENTE = { code: "42703", message: "column config_delivery.whatsapp_loja does not exist" };
function instalarBancoSemAColuna(linhaInicial) {
  const banco = { linha: { ...linhaInicial }, escritas: [] };
  const ultimaSelecao = () =>
    [...supabase.calls].reverse().find((c) => c.table === "config_delivery" && c.method === "select")?.args?.[0] ?? "";
  supabase.setTableHandler("config_delivery", ({ method, args }) => {
    const colunas = method === "select" ? args[0] : ultimaSelecao();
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

describe("Configurações do computador, aba Delivery, o campo WhatsApp da loja", () => {
  it("mostra o número do banco com a máscara, e a ajuda diz onde ele aparece e que vazio esconde o botão", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const campo = await abrir();
    expect(campo).toHaveValue("(11) 98765-4321");
    expect(screen.getByText(AJUDA).textContent).toMatch(/Deixe vazio para esconder o botão/);
    expect(campo).toBeEnabled();
  });

  it("sem mudança nenhuma o Salvar fica desligado, e liga quando o número muda", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const user = userEvent.setup();
    const campo = await abrir();
    expect(salvar()).toBeDisabled();
    await user.type(campo, "{Backspace}");
    expect(salvar()).toBeEnabled();
  });

  it("digitar vai pondo a máscara, e Salvar grava só os dígitos, e só o número", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.type(campo, "11987654321");
    expect(campo).toHaveValue("(11) 98765-4321");
    await user.click(salvar());

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBe("11987654321");
    expect(chaves(banco.escritas[0])).toEqual(["tenant_id", "updated_at", "whatsapp_loja"]);
    expect(banco.linha.aberto).toBe(true);
    expect(await screen.findByText("WhatsApp da loja salvo.")).toBeInTheDocument();
    expect(campo).toHaveValue("(11) 98765-4321");
    expect(salvar()).toBeDisabled();
  });

  it("colar o número com o +55, como o WhatsApp mostra, grava o DDD e o número, sem o 55", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.click(campo);
    await user.paste("+55 91 98765-4321");
    expect(campo).toHaveValue("(91) 98765-4321");
    await user.click(salvar());

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBe("91987654321");
  });

  // Ajuste 1 da revisão: o "+" do teclado era jogado fora a cada tecla.
  // "+55 91 98765-4321" ficava "5591987654321" e era recusado com a frase de
  // número incompleto; "+55 98765-4321" (sem o DDD) gravava "55987654321", um
  // número de DDD 55 no botão de todos os clientes.
  it("digitar o número com o +55, como o WhatsApp mostra, grava o DDD e o número, sem o 55", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.type(campo, "+55 91 98765-4321");
    expect(campo).toHaveValue("(91) 98765-4321");
    await user.click(salvar());

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBe("91987654321");
    expect(await screen.findByText("WhatsApp da loja salvo.")).toBeInTheDocument();
  });

  it("digitar o +55 sem o DDD não vira um número de DDD 55: a frase aparece e nada grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.type(campo, "+55 98765-4321");
    expect(campo).not.toHaveValue("(55) 98765-4321");
    expect(campo).toHaveValue("(98) 7654-321");
    await user.click(salvar());

    expect(await screen.findByText(ERRO)).toBeInTheDocument();
    expect(screen.getByText(NADA_SALVO)).toBeInTheDocument();
    expect(banco.escritas).toHaveLength(0);
  });

  // Ajuste da revisão da rodada 275: o "+" que não vinha seguido do 55 sumia,
  // e "+51 987 654 321" (um celular do Peru) gravava "51987654321", um número
  // de DDD 51 no botão de todos os clientes, sem frase nenhuma.
  it("colar um celular de fora do Brasil com o + não vira um número de DDD: a frase aparece e nada grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.click(campo);
    await user.paste("+51 987 654 321");
    expect(campo).toHaveValue("+51987654321");
    await user.click(salvar());

    expect(await screen.findByText(ERRO_DE_FORA)).toBeInTheDocument();
    expect(screen.getByText(NADA_SALVO)).toBeInTheDocument();
    expect(banco.escritas).toHaveLength(0);
  });

  it("número que não existe: a frase aparece ao sair do campo, e Salvar não grava nada, nem o horário mexido junto", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "21999998888" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.click(ligarHorario());
    await user.clear(campo);
    await user.type(campo, "1198765");
    await user.tab();
    expect(await screen.findByText(ERRO)).toBeInTheDocument();
    expect(campo).toHaveAttribute("aria-invalid", "true");

    await user.click(salvar());
    expect(await screen.findByText(NADA_SALVO)).toBeInTheDocument();
    expect(banco.escritas).toHaveLength(0);
    expect(banco.linha.whatsapp_loja).toBe("21999998888");
    expect(campo).toHaveFocus();

    // Corrigido o número, a frase some e o Salvar grava os dois de uma vez.
    await user.type(campo, "4321");
    expect(screen.queryByText(ERRO)).not.toBeInTheDocument();
    expect(screen.queryByText(NADA_SALVO)).not.toBeInTheDocument();
    await user.click(salvar());
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(chaves(banco.escritas[0])).toEqual(["aberto", "horario", "tenant_id", "updated_at", "whatsapp_loja"]);
    expect(banco.escritas[0].whatsapp_loja).toBe("11987654321");
    expect(await screen.findByText("Configurações salvas.")).toBeInTheDocument();
  });

  it("apagar o número e salvar grava nulo: o botão some do cardápio", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.clear(campo);
    await user.click(salvar());

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].whatsapp_loja).toBeNull();
    expect(await screen.findByText("WhatsApp da loja apagado. O botão saiu do cardápio online.")).toBeInTheDocument();
  });

  it("Salvar o horário sem mexer no campo não manda o número", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
    const user = userEvent.setup();
    const campo = await abrir();

    await user.click(campo);
    await user.click(ligarHorario());
    await user.click(salvar());

    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0]).not.toHaveProperty("whatsapp_loja");
    expect(banco.linha.whatsapp_loja).toBe("11987654321");
    expect(campo).toHaveValue("(11) 98765-4321");
  });

  describe("com outro aparelho mudando o número enquanto a aba está aberta", () => {
    it("o outro aparelho troca o número: Salvar o horário não o desfaz, e o campo passa a mostrar o número novo", async () => {
      const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
      const user = userEvent.setup();
      const campo = await abrir();

      banco.antesDaProximaEscrita((linha) => { linha.whatsapp_loja = "21999998888"; });
      await user.click(ligarHorario());
      await user.click(salvar());
      await waitFor(() => expect(banco.escritas).toHaveLength(1));
      expect(banco.escritas[0]).not.toHaveProperty("whatsapp_loja");
      await waitFor(() => expect(campo).toHaveValue("(21) 99999-8888"));

      // Passar pelo campo e salvar outra vez também não regrava o número velho.
      await user.click(campo);
      await user.click(ligarHorario());
      await user.click(salvar());
      await waitFor(() => expect(banco.escritas).toHaveLength(2));
      expect(banco.escritas[1]).not.toHaveProperty("whatsapp_loja");
      expect(banco.linha.whatsapp_loja).toBe("21999998888");
    });

    it("o outro aparelho apaga o número: o campo fica vazio, e salvar de novo não traz o número de volta", async () => {
      const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
      const user = userEvent.setup();
      const campo = await abrir();

      banco.antesDaProximaEscrita((linha) => { linha.whatsapp_loja = null; });
      await user.click(ligarHorario());
      await user.click(salvar());
      await waitFor(() => expect(banco.escritas).toHaveLength(1));
      await waitFor(() => expect(campo).toHaveValue(""));

      await user.click(ligarHorario());
      await user.click(salvar());
      await waitFor(() => expect(banco.escritas).toHaveLength(2));
      expect(banco.escritas[1]).not.toHaveProperty("whatsapp_loja");
      expect(banco.linha.whatsapp_loja).toBeNull();
    });

    it("ligar uma chave que grava na hora também traz o número do banco, sem mandar o número", async () => {
      const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
      const user = userEvent.setup();
      const campo = await abrir();

      banco.antesDaProximaEscrita((linha) => { linha.whatsapp_loja = "21999998888"; });
      await user.click(screen.getByRole("button", { name: /publicar produto novo do pdv/i }));
      await waitFor(() => expect(banco.escritas).toHaveLength(1));
      expect(banco.escritas[0]).not.toHaveProperty("whatsapp_loja");
      await waitFor(() => expect(campo).toHaveValue("(21) 99999-8888"));
      expect(salvar()).toBeDisabled();
    });

    it("quem está no meio de uma mudança no campo não a perde quando uma chave grava", async () => {
      const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", whatsapp_loja: "11987654321" });
      const user = userEvent.setup();
      const campo = await abrir();

      await user.clear(campo);
      await user.type(campo, "31999997777");
      banco.antesDaProximaEscrita((linha) => { linha.whatsapp_loja = "21999998888"; });
      await user.click(screen.getByRole("button", { name: /publicar produto novo do pdv/i }));
      await waitFor(() => expect(banco.escritas).toHaveLength(1));
      expect(campo).toHaveValue("(31) 99999-7777");

      await user.click(salvar());
      await waitFor(() => expect(banco.escritas).toHaveLength(2));
      expect(banco.escritas[1].whatsapp_loja).toBe("31999997777");
    });
  });

  describe("banco ainda sem a coluna (antes da migration 20270308)", () => {
    it("o campo fica travado com o porquê, e Salvar o horário continua gravando", async () => {
      const banco = instalarBancoSemAColuna({ tenant_id: "t1", aberto: false, horario: {}, faixas_taxa: [] });
      const user = userEvent.setup();
      const campo = await abrir();

      expect(campo).toBeDisabled();
      expect(screen.getByText(/Este campo fica disponível assim que a atualização do sistema terminar/)).toBeInTheDocument();

      await user.click(ligarHorario());
      await user.click(salvar());
      await waitFor(() => expect(banco.escritas).toHaveLength(1));
      expect(banco.escritas[0]).not.toHaveProperty("whatsapp_loja");
      expect(await screen.findByText("Abertura automática salva.")).toBeInTheDocument();
    });
  });
});
