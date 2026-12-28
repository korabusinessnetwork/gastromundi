// @vitest-environment jsdom
//
// TD032, Rodada 202.
//
// As faixas de taxa de entrega são uma lista numa coluna só de config_delivery.
// Adicionar ou remover uma faixa na aba Entrega mandava a lista inteira da cópia
// lida quando a aba abriu: a faixa que outro aparelho pôs ou tirou depois disso
// se perdia. O teste mede o efeito no banco de mentira (o upsert do PostgREST,
// só as colunas enviadas mudam) e o que a tela mostra depois.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

// O mapa arrasta Leaflet inteiro para o jsdom e não tem nada a ver com a gravação.
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));

import { supabase } from "@/lib/supabase";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import AbaEntrega from "./AbaEntrega";

const CENTRO = { tipo: "bairro", bairro: "Centro", taxa: 5 };
const JARDIM = { tipo: "bairro", bairro: "Jardim", taxa: 8 };
const VILA = { tipo: "bairro", bairro: "Vila", taxa: 6 };

let aviso;

beforeEach(() => {
  supabase.reset();
  aviso = vi.fn();
});

async function abrir() {
  render(
    <MemoryRouter>
      <AbaEntrega
        isAdmin
        tenant={{ id: "t1" }}
        currentUser={{ username: "dono", name: "Dono", role: "admin" }}
        aviso={aviso}
      />
    </MemoryRouter>,
  );
  await screen.findByPlaceholderText("Bairro");
}

const listaNaTela = () =>
  Array.from(document.querySelectorAll(".delivery-view__faixa-texto")).map((el) => el.textContent);

const botaoExcluir = (texto) =>
  within(screen.getByText(texto).closest(".delivery-view__faixa")).getByRole("button", { name: "Excluir" });

async function adicionarBairro(user, bairro, taxa) {
  await user.type(screen.getByPlaceholderText("Bairro"), bairro);
  await user.type(screen.getByPlaceholderText("Taxa R$"), taxa);
  await user.click(screen.getByRole("button", { name: /adicionar/i }));
}

describe("aba Entrega, a faixa de outro aparelho não se perde (TD032)", () => {
  it("adicionar uma faixa aqui não apaga a que outro aparelho pôs depois que a aba abriu", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await abrir();

    // O celular do dono põe a Vila enquanto a aba está aberta aqui.
    banco.linha.faixas_taxa = [CENTRO, VILA];

    await adicionarBairro(user, "Jardim", "8");
    await waitFor(() => expect(banco.escritas).toHaveLength(1));

    expect(banco.linha.faixas_taxa.map((f) => f.bairro)).toEqual(["Centro", "Vila", "Jardim"]);
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["faixas_taxa", "tenant_id", "updated_at"]);
    // A tela passa a mostrar o que ficou gravado, com a faixa do outro aparelho.
    await waitFor(() =>
      expect(listaNaTela()).toEqual(["Centro, R$ 5,00", "Vila, R$ 6,00", "Jardim, R$ 8,00"]),
    );
  });

  it("remover uma faixa aqui não apaga a que outro aparelho pôs depois que a aba abriu", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO, JARDIM] });
    const user = userEvent.setup();
    await abrir();

    banco.linha.faixas_taxa = [CENTRO, JARDIM, VILA];

    await user.click(botaoExcluir("Centro, R$ 5,00"));
    await waitFor(() => expect(banco.escritas).toHaveLength(1));

    expect(banco.linha.faixas_taxa.map((f) => f.bairro)).toEqual(["Jardim", "Vila"]);
    await waitFor(() => expect(listaNaTela()).toEqual(["Jardim, R$ 8,00", "Vila, R$ 6,00"]));
  });

  it("remover a faixa que outro aparelho já tirou não grava e mostra a lista do banco", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO, JARDIM] });
    const user = userEvent.setup();
    await abrir();

    // O outro aparelho tirou o Centro e pôs a Vila.
    banco.linha.faixas_taxa = [JARDIM, VILA];

    await user.click(botaoExcluir("Centro, R$ 5,00"));
    await waitFor(() => expect(listaNaTela()).toEqual(["Jardim, R$ 8,00", "Vila, R$ 6,00"]));

    expect(banco.escritas).toHaveLength(0);
    expect(aviso).toHaveBeenCalledWith("Essa faixa já tinha sido removida. A lista agora mostra o que está salvo.", "info");
  });

  it("leitura que falha não grava, avisa e guarda o que foi digitado", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await abrir();

    banco.erroDeLeitura = { message: "sem rede" };

    await adicionarBairro(user, "Jardim", "8");
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Não foi possível salvar.", "err"));

    expect(banco.escritas).toHaveLength(0);
    expect(banco.linha.faixas_taxa).toEqual([CENTRO]);
    expect(listaNaTela()).toEqual(["Centro, R$ 5,00"]);
    // O dono tenta de novo sem redigitar.
    expect(screen.getByPlaceholderText("Bairro")).toHaveValue("Jardim");
    expect(screen.getByPlaceholderText("Taxa R$")).toHaveValue(8);
  });

  it("remover com a leitura falhando não grava nem tira a faixa da tela", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO, JARDIM] });
    const user = userEvent.setup();
    await abrir();

    banco.erroDeLeitura = { message: "sem rede" };

    await user.click(botaoExcluir("Centro, R$ 5,00"));
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Não foi possível salvar.", "err"));

    expect(banco.escritas).toHaveLength(0);
    expect(listaNaTela()).toEqual(["Centro, R$ 5,00", "Jardim, R$ 8,00"]);
  });
});
