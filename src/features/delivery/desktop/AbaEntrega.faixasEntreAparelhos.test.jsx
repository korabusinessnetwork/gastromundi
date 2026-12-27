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
    // Com vírgula, como o campo de dinheiro escreve ao sair dele (rodada 330).
    expect(screen.getByPlaceholderText("Taxa R$")).toHaveValue("8,00");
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

// Rodada 330 (TD096): a taxa da faixa e o pedido mínimo eram o campo de número
// do navegador, que com a interface em inglês descartava a vírgula.
describe("aba Entrega, dinheiro digitado com vírgula (rodada 330)", () => {
  it("\"7,50\" na taxa grava a faixa a R$ 7,50", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    await adicionarBairro(user, "Jardim", "7,50");
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.faixas_taxa).toEqual([{ tipo: "bairro", bairro: "Jardim", taxa: 7.5 }]);
  });

  it("taxa que não é valor não grava a faixa e diz por quê junto do campo", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    await adicionarBairro(user, "Jardim", "7,5o");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(aviso).toHaveBeenCalledWith("Confira a taxa da faixa: o aviso está junto do campo.", "err");
    expect(banco.escritas).toHaveLength(0);
  });

  it("\"25,50\" no pedido mínimo grava R$ 25,50 ao sair do campo", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    const campo = screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");
    await user.clear(campo);
    await user.type(campo, "25,50");
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(25.5);
  });

  it("pedido mínimo que não é valor não grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    const campo = screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");
    await user.clear(campo);
    await user.type(campo, "2x");
    await user.tab();
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números");
    expect(banco.escritas).toHaveLength(0);
  });
});

// Ajuste 1 da revisão da rodada 330: com um mínimo já gravado, apagar o campo
// fazia a tela devolver 0, e o campo se reescrevia como "0,00" com o cursor no
// fim. Digitar 30 dava "0,0030", recusado, e nada era gravado.
describe("aba Entrega, trocar o pedido mínimo apagando e digitando (ajuste 1 da rodada 330)", () => {
  it("de R$ 25, apagar com o backspace e digitar 30 grava R$ 30", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 25, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    const campo = screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");
    expect(campo).toHaveValue("25,00");
    await user.type(campo, "{Backspace}{Backspace}{Backspace}{Backspace}{Backspace}");
    expect(campo).toHaveValue("");
    await user.type(campo, "30");
    expect(campo).toHaveValue("30");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(30);
  });

  it("apagar o mínimo e sair do campo grava sem mínimo (R$ 0)", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 25, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    const campo = screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");
    await user.clear(campo);
    expect(campo).toHaveValue("");
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(0);
    // Ajuste 2: o zero gravado aparece vazio, como sem mínimo (antes, "0,00").
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Configurações salvas.", "ok"));
    expect(campo).toHaveValue("");
    expect(campo).toHaveAttribute("placeholder", "Sem mínimo");
  });
});

// Ajuste 2 da revisão da rodada 330: a loja sem mínimo (o padrão da loja nova,
// R$ 0) mostrava "0,00" no campo. Quem clicava e digitava 30 ficava com
// "0,0030", recusado com a frase das duas casas, e nada gravava.
describe("aba Entrega, loja sem pedido mínimo (ajuste 2 da rodada 330)", () => {
  it.each([
    ["a loja nova, sem a linha da configuração", null],
    ["o mínimo R$ 0 gravado", { tenant_id: "t1", aberto: true, pedido_minimo: 0, faixas_taxa: [] }],
  ])("%s: o campo vem vazio, e clicar e digitar 30 grava R$ 30", async (_nome, linha) => {
    const banco = instalarConfigDeliveryFalsa(supabase, linha);
    const user = userEvent.setup();
    await abrir();
    const campo = screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");
    expect(campo).toHaveValue("");
    expect(campo).toHaveAttribute("placeholder", "Sem mínimo");
    await user.click(campo);
    await user.type(campo, "30");
    expect(campo).toHaveValue("30");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(30);
    expect(campo).toHaveValue("30,00");
  });

  it("passar pelo campo vazio sem digitar não grava nada", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    const campo = screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");
    await user.click(campo);
    await user.tab();
    expect(banco.escritas).toHaveLength(0);
  });
});

// Ajuste 3 da revisão da rodada 330 (regressão do ajuste 2): o "zero aparece
// vazio" olhava o pedido mínimo a cada tecla, e não só o que veio do banco.
// Quando a digitação passava por um zero ("0", "0,"), a tela entregava 0, o
// campo recebia vazio e apagava o texto no meio da digitação. De R$ 0,50,
// apagar até "0," e digitar 75 gravava R$ 75, e não R$ 0,75.
describe("aba Entrega, o pedido mínimo digitado tecla a tecla (ajuste 3 da rodada 330)", () => {
  const campoMinimo = () => screen.getByText("Pedido mínimo (R$)").closest(".delivery-view__campo").querySelector("input");

  // Digita uma tecla por vez e confere, a cada uma, que o campo mostra o que
  // foi digitado até ali, sem aviso. `trocar`: a primeira tecla substitui o
  // texto inteiro, como quem seleciona o valor e digita por cima.
  async function digitarTeclaATecla(user, texto, { trocar = false } = {}) {
    const campo = campoMinimo();
    for (let i = 0; i < texto.length; i++) {
      const selecao = trocar && i === 0 ? { initialSelectionStart: 0, initialSelectionEnd: campo.value.length } : {};
      await user.type(campo, texto[i], selecao);
      expect(campo).toHaveValue(texto.slice(0, i + 1));
      expect(screen.queryByRole("alert"), texto.slice(0, i + 1)).toBeNull();
    }
  }

  const casos = [
    ["0,50", 0.5, "0,50"],
    ["30", 30, "30,00"],
    ["10,05", 10.05, "10,05"],
  ];

  it.each(casos)("loja sem mínimo (R$ 0 gravado): \"%s\" tecla a tecla grava %s", async (texto, esperado, mostrado) => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    expect(campoMinimo()).toHaveValue("");
    await digitarTeclaATecla(user, texto);
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].pedido_minimo).toBe(esperado);
    expect(banco.linha.pedido_minimo).toBe(esperado);
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Configurações salvas.", "ok"));
    expect(campoMinimo()).toHaveValue(mostrado);
  });

  it.each(casos)("mínimo de R$ 25 gravado: selecionar e digitar \"%s\" tecla a tecla grava %s", async (texto, esperado, mostrado) => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 25, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    expect(campoMinimo()).toHaveValue("25,00");
    await digitarTeclaATecla(user, texto, { trocar: true });
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0].pedido_minimo).toBe(esperado);
    expect(banco.linha.pedido_minimo).toBe(esperado);
    await waitFor(() => expect(aviso).toHaveBeenCalledWith("Configurações salvas.", "ok"));
    expect(campoMinimo()).toHaveValue(mostrado);
  });

  it("de R$ 0,50, apagar até \"0,\" e digitar 75 grava R$ 0,75 (e não R$ 75)", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0.5, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    const campo = campoMinimo();
    expect(campo).toHaveValue("0,50");
    await user.type(campo, "{Backspace}");
    expect(campo).toHaveValue("0,5");
    await user.type(campo, "{Backspace}");
    expect(campo).toHaveValue("0,");
    await user.type(campo, "7");
    expect(campo).toHaveValue("0,7");
    await user.type(campo, "5");
    expect(campo).toHaveValue("0,75");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(0.75);
  });

  it("de R$ 25, trocar por \"0\" deixa o 0 no campo enquanto digita; ao sair, grava sem mínimo e o campo fica vazio", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 25, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    await digitarTeclaATecla(user, "0", { trocar: true });
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(0);
    await waitFor(() => expect(campoMinimo()).toHaveValue(""));
    expect(campoMinimo()).toHaveAttribute("placeholder", "Sem mínimo");
  });

  it("loja sem mínimo: digitar \"0\" e sair não grava, e o campo volta vazio, pronto para o 30", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0, faixas_taxa: [] });
    const user = userEvent.setup();
    await abrir();
    await digitarTeclaATecla(user, "0");
    await user.tab();
    expect(banco.escritas).toHaveLength(0);
    expect(campoMinimo()).toHaveValue("");
    await digitarTeclaATecla(user, "30");
    await user.tab();
    await waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.linha.pedido_minimo).toBe(30);
  });
});
