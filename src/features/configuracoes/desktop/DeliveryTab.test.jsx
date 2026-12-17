// @vitest-environment jsdom
//
// Rodada 197, achado C11 da varredura de 2026-12-17. Configurações › Delivery
// gravava a linha inteira de config_delivery a partir da cópia lida ao abrir a
// aba: ligar uma chave ou salvar o horário devolvia ao banco a taxa e o
// aberto daquela leitura, por cima do que o Delivery ou o celular tinham
// gravado depois. Agora grava só o que foi mexido aqui.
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

const CENTRO = { tipo: "bairro", bairro: "Centro", taxa: 5 };
const HORARIO_SEMPRE_ABERTO = {
  auto: true,
  dias: [0, 1, 2, 3, 4, 5, 6],
  faixas: [
    { abre: "00:00", fecha: "12:00" },
    { abre: "12:00", fecha: "00:00" },
  ],
};

const chaves = (corpo) => Object.keys(corpo).sort();

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  setAppMock();
});

async function montar() {
  render(<DeliveryTab sz={{ pad: 16 }} />);
  await screen.findByRole("button", { name: "Abrir e fechar o delivery automaticamente" });
}

describe("Configurações › Delivery, grava só o que foi mexido (C11)", () => {
  it("ligar a publicação automática grava só essa chave", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await montar();
    // Depois desta leitura, o Delivery do computador fecha a loja e a aba
    // Entrega muda a taxa.
    banco.antesDaProximaEscrita((linha) => {
      linha.aberto = false;
      linha.faixas_taxa = [{ ...CENTRO, taxa: 9 }];
    });

    await user.click(screen.getByRole("button", { name: /publicar produto novo do pdv/i }));
    await waitFor(() => expect(banco.linha.sincronizar_automatico).toBe(true));

    expect(banco.linha.aberto).toBe(false);
    expect(banco.linha.faixas_taxa[0].taxa).toBe(9);
    expect(chaves(banco.escritas[0])).toEqual(["sincronizar_automatico", "tenant_id", "updated_at"]);
  });

  it("salvar o horário grava o horário e o aberto que ele pede, sem mexer na taxa", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: false, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await montar();
    banco.antesDaProximaEscrita((linha) => {
      linha.faixas_taxa = [{ ...CENTRO, taxa: 9 }];
    });

    await user.click(screen.getByRole("button", { name: "Abrir e fechar o delivery automaticamente" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(banco.linha.horario.auto).toBe(true));

    expect(banco.linha.faixas_taxa[0].taxa).toBe(9);
    expect(chaves(banco.escritas[0])).toEqual(["aberto", "horario", "tenant_id", "updated_at"]);
  });

  it("desligar o horário automático não mexe no aberto gravado depois desta leitura", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, {
      tenant_id: "t1",
      aberto: true,
      horario: HORARIO_SEMPRE_ABERTO,
    });
    const user = userEvent.setup();
    await montar();
    banco.antesDaProximaEscrita((linha) => {
      linha.aberto = false;
    });

    await user.click(screen.getByRole("button", { name: "Abrir e fechar o delivery automaticamente" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(banco.linha.horario.auto).toBe(false));

    expect(banco.linha.aberto).toBe(false);
    expect(chaves(banco.escritas[0])).toEqual(["horario", "tenant_id", "updated_at"]);
  });
});
