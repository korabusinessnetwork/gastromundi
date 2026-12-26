// @vitest-environment jsdom
//
// Rodada 300. O cardápio com a loja fechada: diz quando abre, e na loja que
// aceita pedido agendado o cliente faz o pedido inteiro e escolhe o dia e a hora.
//
// O que não pode falhar: o pedido marcado para depois nunca vai para agora sem o
// cliente mandar, nem o contrário, com a loja abrindo ou fechando no meio; e a
// sacola não se perde em nenhum desses casos.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const SLUG = "resto";

const m = vi.hoisted(() => ({ cardapio: vi.fn(), enviar: vi.fn(), meus: vi.fn() }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/delivery/delivery", async () => ({
  ...(await vi.importActual("@/features/delivery/delivery")),
  carregarCardapio: m.cardapio,
  enviarPedido: m.enviar,
  meusPedidos: m.meus,
}));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBrandingPorSlug: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/lib/tenantSlug", () => ({
  slugDoSubdominio: () => SLUG,
  resolverSlugTenant: () => SLUG,
  slugDaVitrine: () => ({ slug: SLUG, origem: "subdominio" }),
}));

import CardapioPage from "./CardapioPage";

const BASE = {
  recebe_pedidos: true,
  pedido_minimo: 0,
  tempo_preparo_min: 30,
  permite_retirada: true,
  endereco_retirada: "Rua da Loja, 1",
  produtos: [{ produto_id: 7, nome: "Marmita", preco: 25, categoria: "Pratos", grupos: [] }],
  combos: [],
};
const JANELAS = [
  { dia: "2027-04-20", horas: ["18:30", "19:00"] },
  { dia: "2027-04-21", horas: ["11:30", "12:00"] },
  { dia: "2027-04-24", horas: ["00:30", "11:30"] },
];
const ABERTURA = { hoje: "2027-04-20", dia: "2027-04-20", hora: "18:00", janelas: JANELAS };
const ABERTA = { ...BASE, aberto: true };
const FECHADA = { ...BASE, aberto: false };
const SO_DIZ_QUANDO_ABRE = { ...FECHADA, abertura: { ...ABERTURA, janelas: null } };
const AGENDA = { ...FECHADA, abertura: ABERTURA };

const comCardapio = (c) => m.cardapio.mockResolvedValue({ data: c, error: null });
const CHAVE_SACOLA = `kora.delivery.sacola.${SLUG}`;
const naSacola = () => JSON.parse(sessionStorage.getItem(CHAVE_SACOLA) ?? "[]").length;

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  sessionStorage.setItem(CHAVE_SACOLA, JSON.stringify([
    { _linha: "l1", produto_id: 7, nome: "Marmita", preco: 25, qtd: 1, complementosEscolhidos: [], obs: "" },
  ]));
  m.meus.mockResolvedValue({ data: [], error: null });
  m.enviar.mockImplementation(async (_slug, payload) => ({
    data: { ok: true, numero: "270421-001", total: 25, tipo: "retirada", status: payload.agendar_para ? "agendado" : "recebido", agendado: payload.agendar_para ?? null },
    error: null,
  }));
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

const abrir = async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await act(async () => { render(<CardapioPage />); });
  return user;
};
/** O relógio de dois minutos do cardápio passa, e a página lê de novo. */
const relerCardapio = async (c) => {
  comCardapio(c);
  await act(async () => { vi.advanceTimersByTime(2 * 60 * 1000 + 50); });
  await act(async () => {});
};
const botao = (nome) => screen.getByRole("button", { name: nome });
const tocar = (user, nome) => user.click(botao(nome));

const ESCOLHER_HORARIO = "Escolher o dia e o horário";
/** Da sacola até a folha da entrega preenchida, indo buscar no local. */
async function preencherEntrega(user) {
  await tocar(user, "Ver a sacola");
  await tocar(user, /Ir para a entrega/);
  await tocar(user, /Retirar no local/);
  await user.type(screen.getByLabelText("Seu nome"), "Ana");
  await user.type(screen.getByLabelText("Telefone"), "11912345678");
}
/** E o botão dela, que diz qual é o próximo passo. */
async function passarPelaEntrega(user, proximo = ESCOLHER_HORARIO) {
  await preencherEntrega(user);
  await tocar(user, proximo);
}
const escolher = async (user, dia, hora) => {
  await tocar(user, dia);
  await tocar(user, hora);
  await tocar(user, new RegExp(`^Seguir com ${dia.toLowerCase()}, ${hora}`));
};
const enviado = () => m.enviar.mock.calls.at(-1)[1];

describe("a loja fechada diz quando abre", () => {
  it("no selo e no aviso, mesmo sem aceitar pedido agendado, e o pedido continua travado", async () => {
    comCardapio(SO_DIZ_QUANDO_ABRE);
    await abrir();
    expect(screen.getByText("Fechado. Abre hoje às 18:00")).toBeInTheDocument();
    expect(screen.getByText(/O estabelecimento está fechado agora\. Abre hoje às 18:00\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver a sacola" })).toBeNull();
  });

  it("sem saber quando abre, fica como sempre", async () => {
    comCardapio(FECHADA);
    await abrir();
    expect(screen.getByText("Fechado no momento")).toBeInTheDocument();
    expect(screen.getByText(/os pedidos abrem no horário de funcionamento/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver a sacola" })).toBeNull();
  });

  it("aberta, nada muda e ninguém fala em agendar", async () => {
    comCardapio(ABERTA);
    const user = await abrir();
    expect(screen.getByText("Aberto agora")).toBeInTheDocument();
    await passarPelaEntrega(user, "Ir para o pagamento");
    await tocar(user, "Dinheiro");
    await tocar(user, /Confirmar pedido/);
    await act(async () => {});
    expect(enviado()).not.toHaveProperty("agendar_para");
    expect(screen.queryByText(/abriu enquanto você escolhia/)).toBeNull();
    expect(screen.getByText("Pedido enviado!")).toBeInTheDocument();
    expect(screen.getByText("Como foi seu pedido?")).toBeInTheDocument();
  });
});

describe("agendar com a loja fechada", () => {
  it("o cliente faz o pedido inteiro, escolhe o dia e a hora, e o botão diz o que vai acontecer", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    expect(screen.getByText(/Você já pode deixar seu pedido agendado/)).toBeInTheDocument();
    await passarPelaEntrega(user);

    expect(screen.getByRole("heading", { name: "Quando você vai buscar?" })).toBeInTheDocument();
    // Os dias em palavras, o primeiro já aberto, e nenhuma hora escolhida por ele.
    const dias = within(screen.getByRole("group", { name: "Dia" })).getAllByRole("button").map((b) => b.textContent);
    expect(dias).toEqual(["Hoje", "Amanhã", "Sábado, 24/04"]);
    expect(botao("Hoje")).toHaveAttribute("aria-pressed", "true");
    expect(botao("Escolha o horário")).toBeDisabled();

    await tocar(user, "Sábado, 24/04");
    expect(botao("00:30 da madrugada")).toBeInTheDocument();
    await tocar(user, "Amanhã");
    expect(screen.queryByRole("button", { name: "18:30" })).toBeNull();
    await tocar(user, "11:30");
    expect(botao("11:30")).toHaveAttribute("aria-pressed", "true");
    // Olhar outro dia não perde a escolha, nem esconde qual ela é.
    await tocar(user, "Hoje");
    await tocar(user, "Seguir com amanhã, 11:30");

    expect(screen.getByText("amanhã, 11:30")).toBeInTheDocument();
    await tocar(user, "Dinheiro");
    await tocar(user, /Agendar para amanhã, 11:30/);
    await act(async () => {});
    expect(enviado().agendar_para).toEqual({ dia: "2027-04-21", hora: "11:30" });

    expect(await screen.findByText("Pedido agendado!")).toBeInTheDocument();
    expect(screen.getByText("amanhã, 11:30")).toBeInTheDocument();
    expect(screen.queryByText(/preparo em/)).toBeNull();
    // Ainda não comeu: não é hora de avaliar.
    expect(screen.queryByText("Como foi seu pedido?")).toBeNull();
    await vi.waitFor(() => expect(naSacola()).toBe(0));
  });

  it("dá para trocar o horário no pagamento, e voltar mantém a escolha", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Amanhã", "11:30");
    await tocar(user, "Trocar o horário");
    expect(botao("Amanhã")).toHaveAttribute("aria-pressed", "true");
    expect(botao("11:30")).toHaveAttribute("aria-pressed", "true");
    await escolher(user, "Hoje", "19:00");
    expect(botao(/Agendar para hoje, 19:00/)).toBeInTheDocument();
  });
});

// Ajuste 3 da revisão: os freios do agendado contam os que ainda estão em aberto.
describe("o cliente já tem três pedidos agendados", () => {
  it("lê o porquê no pagamento, com a sacola e o horário como estavam", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Amanhã", "11:30");
    await tocar(user, "Dinheiro");
    const RECUSA = "Você já tem 3 pedidos agendados aqui. Para marcar mais, fale com o estabelecimento.";
    m.enviar.mockResolvedValueOnce({ data: null, error: { code: "23514", message: RECUSA } });
    await tocar(user, /Agendar para amanhã, 11:30/);
    await act(async () => {});
    expect(screen.getByText(RECUSA)).toBeInTheDocument();
    expect(screen.getByText("amanhã, 11:30")).toBeInTheDocument();
    expect(naSacola()).toBe(1);
    // A loja cancelou um: o mesmo botão manda. A resposta chega depois do toque,
    // como na recusa acima: sem esperar por ela, a tela ainda está enviando.
    await tocar(user, /Agendar para amanhã, 11:30/);
    await act(async () => {});
    expect(enviado().agendar_para).toEqual({ dia: "2027-04-21", hora: "11:30" });
    expect(await screen.findByText("Pedido agendado!")).toBeInTheDocument();
  });
});

describe("a loja abre com o cliente na tela", () => {
  it("quem já marcou continua marcado, e só vai para agora se pedir", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Hoje", "18:30");
    await tocar(user, "Dinheiro");

    await relerCardapio(ABERTA);
    expect(screen.getByText(/já abriu\. Seu pedido continua marcado para hoje, 18:30\./)).toBeInTheDocument();
    await tocar(user, /Agendar para hoje, 18:30/);
    expect(enviado().agendar_para).toEqual({ dia: "2027-04-20", hora: "18:30" });
  });

  it("e pode pedir para agora com um toque", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Hoje", "18:30");
    await tocar(user, "Dinheiro");
    await relerCardapio(ABERTA);
    await tocar(user, "Quero para agora");
    await tocar(user, /Confirmar pedido/);
    expect(enviado()).not.toHaveProperty("agendar_para");
  });

  it("na folha da entrega o botão diz o próximo passo, e muda quando a loja abre", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await preencherEntrega(user);
    expect(botao(ESCOLHER_HORARIO)).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Ir para o pagamento" })).toBeNull();
    await relerCardapio(ABERTA);
    await tocar(user, "Ir para o pagamento");
    expect(screen.getByRole("heading", { name: "Pagamento" })).toBeInTheDocument();
  });

  it("abriu antes de ele chegar na escolha do horário: o pagamento diz que o pedido vai para agora", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await tocar(user, "Ver a sacola");
    await relerCardapio(ABERTA);
    await tocar(user, /Ir para a entrega/);
    await tocar(user, /Retirar no local/);
    await user.type(screen.getByLabelText("Seu nome"), "Ana");
    await user.type(screen.getByLabelText("Telefone"), "11912345678");
    await tocar(user, "Ir para o pagamento");
    expect(screen.getByText("O estabelecimento abriu enquanto você escolhia. Seu pedido vai para agora.")).toBeInTheDocument();
  });

  it("abriu com a escolha feita e a lista na tela: a folha diz que continua marcado", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await tocar(user, "19:00");
    await relerCardapio(ABERTA);
    expect(screen.getByText("O estabelecimento acabou de abrir. Seu pedido continua marcado para hoje, 19:00.")).toBeInTheDocument();
    await tocar(user, "Ir para o pagamento");
    await tocar(user, "Dinheiro");
    await tocar(user, /Agendar para hoje, 19:00/);
    expect(enviado().agendar_para).toEqual({ dia: "2027-04-20", hora: "19:00" });
  });

  it("quem ainda não tinha marcado segue para agora, avisado, com a sacola inteira", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await relerCardapio(ABERTA);
    expect(screen.getByText(/acabou de abrir\. Seu pedido pode ir agora/)).toBeInTheDocument();
    expect(naSacola()).toBe(1);
    await tocar(user, "Ir para o pagamento");
    await tocar(user, "Dinheiro");
    await tocar(user, /Confirmar pedido/);
    expect(enviado()).not.toHaveProperty("agendar_para");
  });
});

describe("a loja fecha com o cliente na tela", () => {
  it("o servidor recusa o pedido para agora, e a tela oferece marcar, sem perder nada", async () => {
    comCardapio(ABERTA);
    const user = await abrir();
    await passarPelaEntrega(user, "Ir para o pagamento");
    await tocar(user, "Dinheiro");
    m.enviar.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Estabelecimento fechado para pedidos no momento." } });
    comCardapio(AGENDA);
    await tocar(user, /Confirmar pedido/);
    await act(async () => {});

    expect(screen.queryByRole("button", { name: /Confirmar pedido/ })).toBeNull();
    await tocar(user, "Escolher o dia e o horário");
    await escolher(user, "Amanhã", "12:00");
    await tocar(user, /Agendar para amanhã, 12:00/);
    expect(enviado().agendar_para).toEqual({ dia: "2027-04-21", hora: "12:00" });
    expect(m.enviar).toHaveBeenCalledTimes(2);
  });
});

describe("o horário escolhido deixa de valer", () => {
  const RECUSA = { data: null, error: { code: "GMV02", message: "Esse horário não está mais disponível. Escolha outro horário para agendar." } };

  it("sai da lista com a página aberta: a tela pede outro, e não manda nada", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Hoje", "18:30");
    await tocar(user, "Dinheiro");
    await relerCardapio({ ...FECHADA, abertura: { ...ABERTURA, janelas: JANELAS.slice(1) } });
    expect(screen.getByRole("alert")).toHaveTextContent("O horário que você escolheu, hoje, 18:30, não está mais disponível.");
    expect(screen.queryByRole("button", { name: /Agendar para|Confirmar pedido/ })).toBeNull();
    await tocar(user, "Escolher outro horário");
    expect(botao("Amanhã")).toHaveAttribute("aria-pressed", "true");
    await escolher(user, "Amanhã", "11:30");
    await tocar(user, /Agendar para amanhã, 11:30/);
    expect(m.enviar).toHaveBeenCalledTimes(1);
  });

  it("o servidor recusa com a loja já aberta: nada vai para agora sem o cliente dizer", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Hoje", "18:30");
    await tocar(user, "Dinheiro");
    m.enviar.mockResolvedValueOnce(RECUSA);
    comCardapio(ABERTA);
    await tocar(user, /Agendar para hoje, 18:30/);
    await act(async () => {});

    expect(screen.getByRole("alert")).toHaveTextContent(/não está mais disponível\. O estabelecimento está aberto agora\./);
    // Um toque a mais no botão de baixo não pode virar pedido.
    expect(botao(/Confirmar pedido/)).toBeDisabled();
    await tocar(user, "Quero para agora");
    await tocar(user, /Confirmar pedido/);
    expect(enviado()).not.toHaveProperty("agendar_para");
    await vi.waitFor(() => expect(naSacola()).toBe(0));
  });

  it("a loja desligou o agendamento com ele escolhendo o horário: a folha não diz que abriu nem deixa ir para o pagamento", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await relerCardapio(SO_DIZ_QUANDO_ABRE);
    expect(screen.getByText("Fechado. Abre hoje às 18:00")).toBeInTheDocument();
    expect(screen.queryByText(/acabou de abrir/)).toBeNull();
    expect(screen.getByText(/está fechado e não está aceitando pedido agendado agora\. Abre hoje às 18:00\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ir para o pagamento" })).toBeNull();
    // Voltou a agendar: a folha volta a oferecer, sem recarregar.
    await relerCardapio(AGENDA);
    expect(botao("18:30")).toBeInTheDocument();
    await relerCardapio(SO_DIZ_QUANDO_ABRE);
    await tocar(user, "Voltar ao cardápio");
    expect(screen.queryByRole("heading", { name: /Quando você/ })).toBeNull();
    expect(naSacola()).toBe(1);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("desligou antes, na folha da entrega: também não vai para um pagamento que o servidor recusaria", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await preencherEntrega(user);
    await relerCardapio(SO_DIZ_QUANDO_ABRE);
    await tocar(user, ESCOLHER_HORARIO);
    expect(screen.queryByRole("heading", { name: "Pagamento" })).toBeNull();
    expect(screen.getByText(/não está aceitando pedido agendado agora/)).toBeInTheDocument();
  });

  it("a loja desligou o agendamento: diz que não dá, sem oferecer uma lista vazia", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Hoje", "18:30");
    await tocar(user, "Dinheiro");
    await relerCardapio(SO_DIZ_QUANDO_ABRE);
    expect(screen.getByRole("alert")).toHaveTextContent("O estabelecimento está fechado e não está aceitando pedido agendado agora.");
    expect(screen.queryByRole("button", { name: /Escolher/ })).toBeNull();
    expect(botao(/Confirmar pedido/)).toBeDisabled();
    expect(naSacola()).toBe(1);
  });
});

// Rodada 321: a loja aceita um número de pedidos por horário.
describe("o horário lota", () => {
  const LOTOU = { data: null, error: { code: "GMV02", details: "lotado", message: "Esse horário acabou de lotar. Escolha outro horário para agendar." } };
  const cheio = (janelas, lotados) => ({ ...FECHADA, abertura: { ...ABERTURA, janelas, lotados } });
  /** Amanhã às 11:30 encheu; às 12:00 ainda cabe. */
  const SO_MEIO_DIA = cheio([JANELAS[0], { dia: "2027-04-21", horas: ["12:00"] }, JANELAS[2]], [{ dia: "2027-04-21", horas: ["11:30"] }]);

  it("outro cliente pegou a última vaga: diz o que houve, com a sacola inteira, e deixa escolher outro", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Amanhã", "11:30");
    await tocar(user, "Dinheiro");
    m.enviar.mockResolvedValueOnce(LOTOU);
    comCardapio(SO_MEIO_DIA);
    await tocar(user, /Agendar para amanhã, 11:30/);
    await act(async () => {});

    expect(screen.getByRole("alert")).toHaveTextContent("O horário que você escolheu, amanhã, 11:30, acabou de lotar. Sua sacola continua como estava.");
    expect(naSacola()).toBe(1);
    expect(screen.queryByRole("button", { name: /Agendar para|Confirmar pedido/ })).toBeNull();
    await tocar(user, "Escolher outro horário");
    // Abre no dia que ele queria, com o cheio à vista.
    expect(botao("Amanhã")).toHaveAttribute("aria-pressed", "true");
    expect(botao("11:30 lotado")).toBeDisabled();
    await tocar(user, "12:00");
    await tocar(user, "Seguir com amanhã, 12:00");
    await tocar(user, /Agendar para amanhã, 12:00/);
    expect(enviado().agendar_para).toEqual({ dia: "2027-04-21", hora: "12:00" });
    expect(await screen.findByText("Pedido agendado!")).toBeInTheDocument();
  });

  it("lotou enquanto ele preenchia o pagamento: a tela diz antes de mandar", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Amanhã", "11:30");
    await tocar(user, "Dinheiro");
    await relerCardapio(SO_MEIO_DIA);
    expect(screen.getByRole("alert")).toHaveTextContent(/amanhã, 11:30, acabou de lotar/);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("lotou o último: diz que não há outro, e quando abre, sem oferecer uma lista vazia", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Amanhã", "11:30");
    await tocar(user, "Dinheiro");
    m.enviar.mockResolvedValueOnce(LOTOU);
    comCardapio(cheio(null, JANELAS));
    await tocar(user, /Agendar para amanhã, 11:30/);
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent(/acabou de lotar\. .*Não há outro horário para agendar agora\. Abre hoje às 18:00\./);
    expect(screen.queryByRole("button", { name: /Escolher/ })).toBeNull();
    expect(botao(/Confirmar pedido/)).toBeDisabled();
    expect(naSacola()).toBe(1);
  });

  it("lotou com a loja já aberta: ele decide se quer para agora", async () => {
    comCardapio(AGENDA);
    const user = await abrir();
    await passarPelaEntrega(user);
    await escolher(user, "Hoje", "18:30");
    await tocar(user, "Dinheiro");
    m.enviar.mockResolvedValueOnce(LOTOU);
    comCardapio(ABERTA);
    await tocar(user, /Agendar para hoje, 18:30/);
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent(/acabou de lotar\. .*O estabelecimento está aberto agora\./);
    await tocar(user, "Quero para agora");
    await tocar(user, /Confirmar pedido/);
    expect(enviado()).not.toHaveProperty("agendar_para");
  });

  it("chegou com tudo lotado: o cardápio diz isso e quando abre, e não convida a agendar", async () => {
    comCardapio(cheio(null, JANELAS));
    await abrir();
    expect(screen.getByText(/está fechado agora\. Abre hoje às 18:00\. Os horários para agendar estão todos lotados\. Você pode ver o cardápio e pedir quando ele abrir\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver a sacola" })).toBeNull();
  });
});

describe("férias marcadas", () => {
  it("diz a data da volta, com o ano que vem ou não", async () => {
    comCardapio({ ...FECHADA, abertura: { hoje: "2027-04-20", dia: "2027-05-14", hora: "18:00", janelas: null } });
    await abrir();
    expect(screen.getByText("Fechado. Abre sexta, 14/05, às 18:00")).toBeInTheDocument();
  });
});
