// @vitest-environment jsdom
//
// Reteste 3 pela tela da rodada 298 (espelho local, 25/12/2026). O caixa, que
// pela regra única da rodada 291 abre o Delivery, com a permissão de produtos
// abria as abas Entrega e taxas e Complementos com as chaves e os campos
// desligados sem dizer por quê, e lia textos que mandavam fazer o que ele não
// pode: "Vai fechar em um feriado? Desligue esta chave antes", "Peça ao
// administrador para preencher o horário" (como se o horário fosse o único
// impedimento), "Deixe vazio para esconder o botão." num campo travado, e em
// Complementos "Crie o primeiro grupo" e "Toque num card para editar" sem botão
// nenhum. Agora as duas abas fazem o que a aba Cardápio já fazia: dizem no alto
// que é da gerência, a chave e o campo travados dizem o mesmo ao passar o mouse,
// e o que manda agir só aparece para quem pode agir. A gerência vê tudo como
// antes.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { usePedidosDelivery, listarProdutosDelivery, carregarConfigDelivery, listarBibliotecaGrupos } = vi.hoisted(() => ({
  usePedidosDelivery: vi.fn(),
  listarProdutosDelivery: vi.fn(),
  carregarConfigDelivery: vi.fn(),
  listarBibliotecaGrupos: vi.fn(),
}));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));
vi.mock("@/features/delivery/deliveryAdmin", async (importOriginal) => ({
  ...(await importOriginal()),
  listarProdutosDelivery,
  carregarConfigDelivery,
  listarBibliotecaGrupos,
}));
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));

import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import { getPermissions } from "@/constants/roles";
import DeliveryView from "./DeliveryView";

const usuario = (role, extra = {}) => ({
  id: 9, username: role, name: `Pessoa ${role}`, role, permissions: { ...getPermissions(role), ...extra },
});
const CAIXA = usuario("caixa", { produtos: true });
// O caixa a quem o administrador deu também as Configurações: o atalho para o
// horário o levaria à aba Geral, porque a aba Delivery das Configurações só
// aparece para a gerência.
const CAIXA_COM_CONFIGURACOES = usuario("caixa", { produtos: true, configuracoes: true });
const GERENTE = usuario("gerente", { produtos: true });

const AVISO_ENTREGA = "Só a gerência muda a entrega e as taxas. Aqui você confere a entrega e as taxas do delivery.";
const AVISO_COMPLEMENTOS = "Só a gerência muda os complementos. Aqui você confere os complementos do delivery.";
const CHAVE = "Só a gerência muda esta chave.";
const CAMPO = "Só a gerência muda este campo.";
const ESCOLHA = "Só a gerência muda esta escolha.";

const HORARIO = { auto: true, dias: [1, 2, 3, 4, 5], faixas: [{ abre: "11:00", fecha: "14:00" }] };
// Tudo o que faz a aba escrever um texto que manda agir: a retirada sem o
// endereço, o aceite automático e a confirmação no WhatsApp ligados, o agendar
// ligado com um preparo que não cabe no horário, e a taxa por distância sem o
// ponto de partida (sem as colunas da origem na linha: com elas nulas, a aba
// lê o ponto 0, 0 e não avisa; resíduo no spec).
const TUDO_LIGADO = {
  aberto: true, pedido_minimo: 30, tempo_preparo_min: 200, horario: HORARIO,
  faixas_taxa: [{ tipo: "km", km_ate: 3, taxa: 5 }], endereco_origem: null,
  permite_retirada: true, aceite_automatico: true, whatsapp_no_aceite: true, agendar_dias: 1, whatsapp_loja: "11987654321",
};
const GRUPO = {
  id: "g1", nome: "Adicionais", min_escolhas: 0, max_escolhas: 2, ordem: 0,
  itens: [{ id: "i1", produto_id: 1, nome: "Bacon", preco: 4 }], produtoIds: [1], subgrupoIds: [],
};

// O que manda a pessoa fazer alguma coisa na tela: só para quem pode fazer.
const MANDA_AGIR = [
  /Desligue/, /Deixe vazio/, /preencha/i, /Diminua/, /\bMarque\b/, /\bcrie\b/i, /Peça ao administrador/,
  /prefira deixar desligado/, /Você continua podendo/, /\btoque em\b/i, /para editar/, /clique/i, /Comece a digitar/, /\bligue\b/i,
];

async function abrirAba(currentUser, nome) {
  setAppMock({ currentUser, products: [{ id: 1, name: "X-Burger", price: 25, category: "Lanches", active: true }] });
  render(<MemoryRouter><DeliveryView notify={vi.fn()} /></MemoryRouter>);
  await screen.findByText(/pedidos em andamento|nenhum pedido por aqui ainda|itens? no cardápio online/i);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
}
const abrirEntrega = async (currentUser) => {
  await abrirAba(currentUser, "Entrega e taxas");
  await screen.findByText("Pedido mínimo (R$)");
};
const abrirComplementos = async (currentUser) => {
  await abrirAba(currentUser, "Complementos");
  await screen.findByText(/Nenhum grupo ainda|Adicionais/, { selector: ".delivery-view__vazio-titulo, .delivery-view__grupo-nome" });
};
const area = () => document.querySelector(".delivery-view__area");
// Tudo o que a aba escreve para quem olha: o texto e os title e aria-label.
const textosDaAba = () => {
  const atributos = [...area().querySelectorAll("[title], [aria-label]")]
    .flatMap((n) => [n.getAttribute("title"), n.getAttribute("aria-label")])
    .filter(Boolean);
  return [area().textContent, ...atributos];
};
const naoMandaAgir = () => {
  for (const texto of textosDaAba()) {
    for (const padrao of MANDA_AGIR) expect(texto, String(padrao)).not.toMatch(padrao);
  }
};
const campo = (rotulo) => within(area()).getByText(rotulo).closest(".delivery-view__campo").querySelector("input");

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  usePedidosDelivery.mockReturnValue({ pedidos: [], carregando: false, erro: null, recarregar: vi.fn(async () => {}) });
  listarProdutosDelivery.mockResolvedValue({ data: [{ id: "l1", produto_id: 1, disponivel: true, ordem: 0 }], error: null });
  carregarConfigDelivery.mockResolvedValue({ data: TUDO_LIGADO, error: null });
  listarBibliotecaGrupos.mockResolvedValue({ data: [GRUPO], error: null });
  supabase.setTableResult("combos", { data: [], error: null });
  supabase.setRpcResult("cardapio_publico", { data: { produtos: [{ produto_id: 1 }], combos: [] }, error: null });
});

describe("Entrega e taxas, que o caixa só confere", () => {
  it("diz no alto que é da gerência", async () => {
    await abrirEntrega(CAIXA);
    expect(screen.getByRole("note")).toHaveTextContent(AVISO_ENTREGA);
  });

  it("cada chave e cada campo travados dizem que só a gerência muda", async () => {
    await abrirEntrega(CAIXA);
    const chaves = within(area()).getAllByRole("checkbox");
    expect(chaves).toHaveLength(4);
    for (const chave of chaves) {
      expect(chave).toBeDisabled();
      expect(chave).toHaveAttribute("title", CHAVE);
    }
    for (const rotulo of ["Pedido mínimo (R$)", "Tempo de preparo (min)"]) {
      expect(campo(rotulo)).toBeDisabled();
      expect(campo(rotulo)).toHaveAttribute("title", CAMPO);
    }
    expect(screen.getByLabelText("WhatsApp da loja")).toBeDisabled();
    expect(screen.getByLabelText("WhatsApp da loja")).toHaveAttribute("title", CAMPO);
    expect(screen.getByPlaceholderText("Rua, número, bairro, cidade")).toHaveAttribute("title", CAMPO);
    for (const prazo of ["Hoje e amanhã", "Até 3 dias", "Até 7 dias"]) {
      expect(screen.getByRole("button", { name: prazo })).toBeDisabled();
      expect(screen.getByRole("button", { name: prazo })).toHaveAttribute("title", ESCOLHA);
    }
  });

  it("nenhum texto manda o caixa fazer o que ele não pode, e o que falta diz que é a gerência", async () => {
    await abrirEntrega(CAIXA);
    naoMandaAgir();
    expect(screen.queryByText(/Vai fechar em um feriado/)).toBeNull();
    expect(screen.getByText(/A gerência precisa preencher o “Endereço do estabelecimento”/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Nenhum horário cabe: .* A gerência precisa diminuir o preparo ou aumentar o horário\./);
    expect(screen.getByText(/Falta o ponto de partida no mapa, e sem ele o cálculo por distância não funciona\. A gerência precisa marcar\./)).toBeInTheDocument();
    expect(screen.getByText(/A taxa é por distância/)).toBeInTheDocument();
    // O que ele pode fazer continua: deixar o sistema aberto para ouvir o aviso.
    expect(screen.getByText(/Deixe o sistema aberto em pelo menos um aparelho/)).toBeInTheDocument();
  });

  it.each([
    ["sem horário", { horario: {}, agendar_dias: null }, /^A chave só liga com o horário de funcionamento preenchido e a abertura automática ligada\./],
    ["ligada e parada sem horário", { horario: {}, agendar_dias: 1 }, /^Parado: sem o horário automático preenchido, o cliente não consegue agendar\./],
  ])("%s, o horário vazio diz a verdade: quem preenche é a gerência", async (_nome, linha, frase) => {
    carregarConfigDelivery.mockResolvedValue({ data: { ...TUDO_LIGADO, ...linha, tempo_preparo_min: 30 }, error: null });
    await abrirEntrega(CAIXA_COM_CONFIGURACOES);
    const falta = document.querySelector(".agendamento-loja__falta");
    expect(falta.firstChild.textContent).toMatch(frase);
    expect(within(falta).getByText("A gerência precisa preencher o horário em Configurações, Delivery.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Preencher o horário" })).toBeNull();
    naoMandaAgir();
  });

  it("a gerência vê tudo como antes: sem o aviso, com as chaves soltas e os textos que mandam agir", async () => {
    await abrirEntrega(GERENTE);
    expect(screen.queryByText(AVISO_ENTREGA)).toBeNull();
    for (const chave of within(area()).getAllByRole("checkbox")) {
      expect(chave).toBeEnabled();
      expect(chave).not.toHaveAttribute("title");
    }
    expect(campo("Pedido mínimo (R$)")).toBeEnabled();
    expect(campo("Pedido mínimo (R$)")).not.toHaveAttribute("title");
    expect(screen.getByLabelText("WhatsApp da loja")).not.toHaveAttribute("title");
    expect(screen.getByRole("button", { name: "Até 3 dias" })).not.toHaveAttribute("title");
    for (const texto of [
      /Deixe vazio para esconder o botão\./,
      /Vai fechar em um feriado\? Desligue esta chave antes, para ninguém agendar para esse dia\./,
      /Preencha em “Endereço do estabelecimento”, no modo de taxa por distância\./,
      /Diminua o preparo ou aumente o horário\./,
      /Marque o ponto de partida no mapa, sem ele o cálculo por distância não funciona\./,
      /Marque no mapa de onde você entrega e crie anéis por distância/,
      /Você continua podendo cancelar um pedido\./,
      /talvez prefira deixar desligado\./,
    ]) {
      expect(area().textContent).toMatch(texto);
    }
    expect(textosDaAba().join(" ")).not.toMatch(/Só a gerência/);
  });

  it("a gerência sem horário segue com o atalho ou com a quem pedir, como antes", async () => {
    carregarConfigDelivery.mockResolvedValue({ data: { ...TUDO_LIGADO, horario: {}, agendar_dias: null, tempo_preparo_min: 30 }, error: null });
    await abrirEntrega(GERENTE);
    expect(screen.getByText(/^Antes, preencha o horário de funcionamento e ligue a abertura automática\./)).toBeInTheDocument();
    expect(screen.getByText("Peça ao administrador para preencher o horário em Configurações, Delivery.")).toBeInTheDocument();
  });
});

describe("Complementos, que o caixa só confere", () => {
  it("diz no alto que é da gerência, e explica o card sem mandar editar", async () => {
    await abrirComplementos(CAIXA);
    expect(screen.getByRole("note")).toHaveTextContent(AVISO_COMPLEMENTOS);
    expect(screen.queryByText(/Crie um grupo uma vez/)).toBeNull();
    expect(screen.getByText("Cada grupo (ex.: “Adicionais”, “Molhos”) aparece nos produtos marcados nele. Toque num card para ver o grupo.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Novo grupo (ex.: Adicionais)")).toBeNull();
    naoMandaAgir();
  });

  it("sem grupo nenhum, diz que a gerência ainda não criou, em vez de mandar criar", async () => {
    listarBibliotecaGrupos.mockResolvedValue({ data: [], error: null });
    await abrirComplementos(CAIXA);
    expect(screen.getByText("Nenhum grupo ainda")).toBeInTheDocument();
    expect(screen.getByText("A gerência ainda não criou grupos de complementos.")).toBeInTheDocument();
    expect(screen.queryByText(/Crie o primeiro grupo/)).toBeNull();
    naoMandaAgir();
  });

  it("o grupo aberto continua dizendo que é da gerência, e cada campo travado diz o mesmo", async () => {
    await abrirComplementos(CAIXA);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Adicionais/ })); });
    expect(screen.getByRole("note")).toHaveTextContent(AVISO_COMPLEMENTOS);
    const nome = screen.getByDisplayValue("Adicionais");
    expect(nome).toBeDisabled();
    expect(nome).toHaveAttribute("title", CAMPO);
    const maximo = screen.getByDisplayValue("2");
    expect(maximo).toBeDisabled();
    expect(maximo).toHaveAttribute("title", CAMPO);
    for (const opcao of ["Opcional", "Obrigatório"]) {
      expect(screen.getByRole("button", { name: opcao })).toBeDisabled();
      expect(screen.getByRole("button", { name: opcao })).toHaveAttribute("title", ESCOLHA);
    }
    naoMandaAgir();
  });

  it("a gerência vê tudo como antes: sem o aviso, com o convite a criar e a editar", async () => {
    await abrirComplementos(GERENTE);
    expect(screen.queryByText(AVISO_COMPLEMENTOS)).toBeNull();
    expect(screen.getByText("Crie um grupo uma vez (ex.: “Adicionais”, “Molhos”) e marque em quais produtos ele aparece. Toque num card para editar.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Novo grupo (ex.: Adicionais)")).toBeEnabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Adicionais/ })); });
    expect(screen.getByDisplayValue("Adicionais")).toBeEnabled();
    expect(screen.getByDisplayValue("Adicionais")).not.toHaveAttribute("title");
    expect(screen.getByDisplayValue("2")).toHaveAttribute("title", "0 = sem limite");
    expect(screen.getByRole("button", { name: "Opcional" })).not.toHaveAttribute("title");
    expect(textosDaAba().join(" ")).not.toMatch(/Só a gerência/);
  });

  it("a gerência sem grupo nenhum continua lendo o convite a criar o primeiro", async () => {
    listarBibliotecaGrupos.mockResolvedValue({ data: [], error: null });
    await abrirComplementos(GERENTE);
    expect(screen.getByText("Crie o primeiro grupo (ex.: “Adicionais”) e escolha em quais produtos ele aparece.")).toBeInTheDocument();
  });
});
