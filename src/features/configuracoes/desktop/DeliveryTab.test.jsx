// @vitest-environment jsdom
//
// Rodada 197, achado C11 da varredura de 2026-12-17. Configurações › Delivery
// gravava a linha inteira de config_delivery a partir da cópia lida ao abrir a
// aba: ligar uma chave ou salvar o horário devolvia ao banco a taxa e o
// aberto daquela leitura, por cima do que o Delivery ou o celular tinham
// gravado depois. Agora grava só o que foi mexido aqui.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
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

// Rodada 292 (g10 do QA de 24/12/2026): com a opção desligada o texto dizia
// "as duas listas são independentes" e "tirar do balcão não tira do delivery".
// Não é verdade: o cardápio online só mostra produto à venda no PDV
// (cardapio_publico e criar_pedido_delivery exigem products.active), então
// desabilitar no cadastro sempre tira do cardápio online. O que a opção muda é
// a chave do produto no Delivery (o gatilho da 20261213): ligada, ela desliga e
// liga junto; desligada, fica como estava.
describe("Configurações › Delivery, o texto da opção de desabilitar diz o que acontece", () => {
  const NOME_DA_CHAVE = "Desabilitar no cadastro do PDV tira o produto do cardápio online";
  const ajuda = () =>
    screen.getByRole("button", { name: NOME_DA_CHAVE }).closest(".geral-tab__card").querySelector(".geral-tab__ajuda");

  it("desligada: diz que desabilitar no cadastro tira do cardápio online do mesmo jeito, e que só a chave do Delivery fica", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", espelhar_desabilitado: false });
    await montar();

    expect(ajuda()).toHaveTextContent(
      "Desligado: desabilitar em Cadastro Produtos tira o produto do cardápio online do mesmo jeito, porque o cardápio online só mostra o que está à venda no PDV. Só a chave dele no Delivery continua como estava: ao reabilitar, o produto volta ao cardápio online se essa chave estiver ligada. Tirar do delivery nunca tira do balcão."
    );
    expect(ajuda().textContent).not.toMatch(/independentes|tirar do balcão não tira do delivery/i);
  });

  // Ajuste da revisão: o gatilho grava `disponivel = NEW.active` ao reabilitar,
  // então a chave liga mesmo que o dono a tivesse desligado antes de
  // desabilitar. "Liga de novo" dava a entender que ela só volta ao que era.
  it("ligada: diz que a chave do Delivery desliga junto e liga ao reabilitar, mesmo que estivesse desligada antes", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", espelhar_desabilitado: true });
    await montar();

    expect(ajuda()).toHaveTextContent(
      "Ligado: desabilitar em Cadastro Produtos tira o produto do cardápio online e desliga também a chave dele no Delivery. Ao reabilitar, a chave do Delivery liga, mesmo que estivesse desligada antes, e o produto volta ao cardápio online. Tirar do delivery nunca tira do balcão."
    );
    expect(ajuda().textContent).not.toMatch(/liga de novo/);
  });

  // Ajuste da revisão: o título da opção fica como está (decisão do dono), e
  // com a chave desligada ele sozinho sugere que desabilitar não tira do site.
  // Quem usa leitor de tela ouvia só o título; o texto de ajuda, que diz o que
  // acontece, passa a descrever a chave.
  it("o texto de ajuda descreve a chave para o leitor de tela, nos dois estados", async () => {
    for (const ligada of [false, true]) {
      supabase.reset();
      instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", espelhar_desabilitado: ligada });
      await montar();

      const chave = screen.getByRole("button", { name: NOME_DA_CHAVE });
      expect(chave).toHaveAttribute("aria-pressed", String(ligada));
      expect(chave).toHaveAccessibleDescription(ajuda().textContent);
      expect(chave).toHaveAccessibleDescription(/desabilitar em Cadastro Produtos tira o produto do cardápio online/);
      cleanup();
    }
  });

  it("o recado de depois do toque também diz o que muda, nos dois sentidos", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", espelhar_desabilitado: false });
    const user = userEvent.setup();
    await montar();

    await user.click(screen.getByRole("button", { name: NOME_DA_CHAVE }));
    await waitFor(() => expect(banco.linha.espelhar_desabilitado).toBe(true));
    expect(
      await screen.findByText("Desabilitar no cadastro agora desliga também a chave do produto no Delivery.")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: NOME_DA_CHAVE }));
    await waitFor(() => expect(banco.linha.espelhar_desabilitado).toBe(false));
    expect(
      await screen.findByText("Desabilitar no cadastro agora deixa a chave do produto no Delivery como está.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/independentes/)).toBeNull();
  });
});

// Rodada 300, item 5 do reteste do QA: em 1440x900 o recado de depois do toque
// aparecia no pé da aba, embaixo do cartão do WhatsApp, fora da tela e sem ser
// anunciado. Agora ele fica no próprio cartão da chave, como status (e o erro
// como alerta), e o leitor de tela o lê.
describe("Configurações › Delivery, o recado da chave fica junto dela (rodada 300)", () => {
  const NOME_DA_CHAVE = "Desabilitar no cadastro do PDV tira o produto do cardápio online";
  const cartaoDa = (nome) => screen.getByRole("button", { name: nome }).closest(".geral-tab__card");

  it("ligar a opção mostra o recado no cartão dela, como status", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", espelhar_desabilitado: false });
    const user = userEvent.setup();
    await montar();

    await user.click(screen.getByRole("button", { name: NOME_DA_CHAVE }));

    const recado = await screen.findByRole("status");
    expect(recado).toHaveTextContent("Desabilitar no cadastro agora desliga também a chave do produto no Delivery.");
    expect(cartaoDa(NOME_DA_CHAVE)).toContainElement(recado);
  });

  it("a publicação automática também diz no próprio cartão", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", sincronizar_automatico: false });
    const user = userEvent.setup();
    await montar();
    const nome = "Publicar produto novo do PDV automaticamente no cardápio online";

    await user.click(screen.getByRole("button", { name: nome }));

    const recado = await screen.findByRole("status");
    expect(recado).toHaveTextContent("Produto novo passa a entrar sozinho no cardápio online.");
    expect(cartaoDa(nome)).toContainElement(recado);
  });

  it("a gravação recusada avisa no cartão da chave, como alerta", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", espelhar_desabilitado: false });
    const user = userEvent.setup();
    await montar();
    supabase.setTableHandler("config_delivery", ({ method }) => (
      method === "upsert" || method === "update" ? { data: null, error: { message: "TypeError: Failed to fetch" } } : undefined
    ));

    await user.click(screen.getByRole("button", { name: NOME_DA_CHAVE }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível salvar essa opção. Nada mudou.");
    expect(cartaoDa(NOME_DA_CHAVE)).toContainElement(alerta);
    expect(screen.getByRole("button", { name: NOME_DA_CHAVE })).toHaveAttribute("aria-pressed", "false");
  });

  it("tocar em outra chave tira o recado da anterior", async () => {
    instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1" });
    const user = userEvent.setup();
    await montar();
    const outra = "Publicar produto novo do PDV automaticamente no cardápio online";

    await user.click(screen.getByRole("button", { name: NOME_DA_CHAVE }));
    await screen.findByText("Desabilitar no cadastro agora desliga também a chave do produto no Delivery.");
    await user.click(screen.getByRole("button", { name: outra }));
    await screen.findByText("Produto novo passa a entrar sozinho no cardápio online.");

    expect(screen.queryByText("Desabilitar no cadastro agora desliga também a chave do produto no Delivery.")).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
