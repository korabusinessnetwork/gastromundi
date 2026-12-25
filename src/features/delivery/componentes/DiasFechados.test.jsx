// @vitest-environment jsdom
//
// Rodada 321. Os dias em que a loja não abre, junto do horário automático, no
// computador e no celular. O que não pode falhar: o dia marcado aparece na lista, o
// feriado marca num toque, e o pedido que já estava agendado para o dia é dito, com o
// caminho até ele. Marcar não cancela nada. Onde o recado aparece na tela, com a altura
// de verdade, é medido no Chromium por scripts/telas/diasFechados.mjs.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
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
import { tokenDe } from "@/test/sessaoDeTeste";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import DeliveryTab from "@/features/configuracoes/desktop/DeliveryTab";
import SecaoDelivery from "@/pages/mobile/modulos/configuracoes/SecaoDelivery";

const NOITE = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
const NATAL = { de: "2027-12-25", ate: "2027-12-25" };
const FERIAS = { de: "2028-01-03", ate: "2028-01-16" };
const pedido = (id, em) => ({ id, numero: `2712-${id}`, status: "agendado", agendado_para: em, comecar_em: em, cliente_nome: "Ana" });
// 20:00 de sábado, 00:30 de domingo (da noite de sábado) e 01:00 de sábado (da de sexta).
const PEDIDOS = [pedido("b", "2027-12-26T03:30:00Z"), pedido("a", "2027-12-25T23:00:00Z"), pedido("c", "2027-12-25T04:00:00Z")];

const SEM_ACESSO = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";

let banco;
const abrirPedido = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  setAppMock();
  supabase.auth.getSession = vi.fn(async () => ({ data: { session: { access_token: tokenDe({ tenantId: "t1", cargo: "admin" }) } } }));
  supabase.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
  supabase.setTableResult("delivery_pedidos", { data: [], error: null });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-12-20T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const instalar = (linha = {}) => {
  banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", horario: NOITE, dias_fechados: [], ...linha });
};
const TELAS = [["no computador", <DeliveryTab key="d" sz={{ pad: 16 }} />], ["no celular", <SecaoDelivery key="s" />]];

async function abrir(tela = TELAS[0][1], { central = { abrirPedido } } = {}) {
  const user = userEvent.setup();
  render(<CentralPedidosDelivery.Provider value={central}>{tela}</CentralPedidosDelivery.Provider>);
  await screen.findByRole("heading", { name: "Dias em que a loja não abre" });
  await act(async () => {});
  return user;
}
const cartao = () => screen.getByRole("region", { name: "Dias em que a loja não abre" });
const itens = () => within(cartao()).queryAllByRole("listitem").filter((l) => l.matches(".dias-fechados__item"));
const linhas = () => itens().map((l) => l.textContent);
const recado = () => cartao().querySelector(".dias-fechados__resposta");
const botao = (nome) => within(cartao()).getByRole("button", { name: nome });
const semBotao = (nome) => expect(within(cartao()).queryByRole("button", { name: nome })).toBeNull();
// O Sim da pergunta só responde depois de passar o tempo de um toque dobrado.
const dizerSim = async (user) => {
  await vi.waitFor(() => expect(botao("Sim, marcar e fechar")).toBeEnabled(), { timeout: 3000 });
  await user.click(botao("Sim, marcar e fechar"));
};
// Passa o tempo de um toque dobrado: o próximo toque num feriado já é outro gesto. A hora
// do evento, no jsdom, é a do relógio falso.
const outroGesto = async () => {
  await act(() => new Promise((pronto) => { setTimeout(pronto, 500); }));
  vi.setSystemTime(Date.now() + 500);
};
const data = (rotulo, valor) => fireEvent.change(within(cartao()).getByLabelText(rotulo), { target: { value: valor } });

describe.each(TELAS)("dias em que a loja não abre, %s", (_onde, tela) => {
  it("o próximo feriado marca num toque, entra na lista e some das sugestões", async () => {
    instalar();
    const user = await abrir(tela);
    expect(within(cartao()).getByText(/Nenhum dia marcado/)).toBeInTheDocument();
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: sábado, 25/12.");
    expect(banco.linha.dias_fechados).toEqual([NATAL]);
    expect(linhas()).toEqual([expect.stringMatching(/^Natal.*sábado, 25\/12/)]);
    semBotao(/Marcar Natal/);
    expect(botao("Marcar Ano Novo, sábado, 01/01/2028")).toBeInTheDocument();
    expect(within(cartao()).getByText(/Feriado da cidade ou do estado não aparece aqui: escolha a data/)).toBeInTheDocument();
  });

  it("tirar pergunta antes, e o dia volta a ser sugerido", async () => {
    instalar({ dias_fechados: [NATAL, FERIAS] });
    const user = await abrir(tela);
    expect(linhas()).toHaveLength(2);
    expect(linhas()[1]).toMatch(/de segunda, 03\/01\/2028, a domingo, 16\/01\/2028.*14 dias/);
    await user.click(botao("Tirar Natal, sábado, 25/12"));
    expect(banco.escritas).toHaveLength(0);
    await user.click(botao("Deixar marcado"));
    expect(linhas()).toHaveLength(2);
    await user.click(botao("Tirar Natal, sábado, 25/12"));
    expect(within(cartao()).getByText("A loja volta a abrir nesse dia. Tirar da lista?")).toBeInTheDocument();
    await user.click(botao("Sim, tirar"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Tirado da lista: sábado, 25/12.");
    expect(banco.linha.dias_fechados).toEqual([FERIAS]);
    expect(linhas()).toHaveLength(1);
    expect(botao("Marcar Natal, sábado, 25/12")).toBeInTheDocument();
  });

  it("a data à mão, de um dia ou de um período, com o botão dizendo o que vai marcar", async () => {
    instalar();
    const user = await abrir(tela);
    await user.click(botao("Escolher outra data"));
    expect(botao("Escolha o dia")).toBeDisabled();
    data("Primeiro dia", "2027-12-24");
    expect(botao("Marcar sexta, 24/12")).toBeEnabled();
    data(/Último dia/, "2027-12-23");
    expect(within(cartao()).getByRole("alert")).toHaveTextContent("O último dia vem antes do primeiro.");
    expect(botao("Escolha o dia")).toBeDisabled();
    data(/Último dia/, "2027-12-26");
    await user.click(botao("Marcar de sexta, 24/12, a domingo, 26/12"));
    await within(cartao()).findByRole("status");
    expect(banco.linha.dias_fechados).toEqual([{ de: "2027-12-24", ate: "2027-12-26" }]);
    // O formulário fecha: a próxima coisa a olhar é a lista.
    expect(within(cartao()).queryByLabelText("Primeiro dia")).toBeNull();
    semBotao(/Marcar Natal/);
  });

  it("um número a mais no ano é dito na tela, que continua de pé, e nada é gravado", async () => {
    instalar();
    const user = await abrir(tela);
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2028-01-03");
    data(/Último dia/, "20288-01-16");
    expect(within(cartao()).getByRole("alert")).toHaveTextContent("Confira o ano do último dia.");
    expect(botao("Escolha o dia")).toBeDisabled();
    // O outro campo também: o ano comprido parecia uma data deste ano.
    data("Primeiro dia", "20277-12-24");
    data(/Último dia/, "");
    expect(within(cartao()).getByRole("alert")).toHaveTextContent("Confira o ano do primeiro dia.");
    data("Primeiro dia", "2028-01-03");
    data(/Último dia/, "2028-01-16");
    await user.click(botao("Marcar de segunda, 03/01/2028, a domingo, 16/01/2028"));
    await within(cartao()).findByRole("status");
    expect(banco.linha.dias_fechados).toEqual([FERIAS]);
  });

  it("com o ano ainda pela metade, o botão diz para conferir o ano, sem acusar erro", async () => {
    instalar();
    const user = await abrir(tela);
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "0277-12-24");
    expect(botao("Confira o ano")).toBeDisabled();
    expect(within(cartao()).queryByRole("alert")).toBeNull();
    data("Primeiro dia", "2028-01-03");
    data(/Último dia/, "0277-01-16");
    expect(botao("Confira o ano")).toBeDisabled();
    data(/Último dia/, "");
    expect(botao("Marcar segunda, 03/01/2028")).toBeEnabled();
  });

  it("o campo de data não deixa passar de um ano à frente", async () => {
    instalar();
    const user = await abrir(tela);
    await user.click(botao("Escolher outra data"));
    // Com o máximo no campo, o navegador só aceita quatro números no ano.
    expect(within(cartao()).getByLabelText("Primeiro dia")).toHaveAttribute("max", "2028-12-20");
    expect(within(cartao()).getByLabelText(/Último dia/)).toHaveAttribute("max", "2028-12-20");
  });

  it("com pedido agendado para o dia, diz quantos são e leva até eles, sem cancelar nenhum", async () => {
    instalar();
    supabase.setTableResult("delivery_pedidos", { data: PEDIDOS, error: null });
    const user = await abrir(tela);
    expect(within(cartao()).queryByRole("alert")).toBeNull();
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    // O da 01:00 de sábado é da noite de sexta, e essa abre.
    const aviso = await within(cartao()).findByRole("alert");
    expect(aviso).toHaveTextContent("2 pedidos já estão agendados para esse dia. Eles continuam marcados: fale com os clientes, e cancele o que não for sair.");
    // Na linha do dia, e no recado junto de onde a pessoa tocou.
    expect(recado()).toHaveTextContent("2 pedidos já estão agendados para esse dia: fale com os clientes.");
    expect(within(cartao()).getAllByRole("button", { name: "Ver os pedidos" })).toHaveLength(2);
    await user.click(within(recado()).getByRole("button", { name: "Ver os pedidos" }));
    expect(abrirPedido).toHaveBeenLastCalledWith(expect.objectContaining({ id: "a" }));
    await user.click(within(itens()[0]).getByRole("button", { name: "Ver os pedidos" }));
    expect(abrirPedido).toHaveBeenCalledWith(expect.objectContaining({ id: "a", status: "agendado" }));
    expect(supabase.calls.filter((c) => c.table === "delivery_pedidos" && c.method === "update")).toEqual([]);
  });

  it("no controle manual, diz que quem fecha é a pessoa", async () => {
    instalar({ horario: { ...NOITE, auto: false }, dias_fechados: [NATAL] });
    await abrir(tela);
    expect(within(cartao()).getByText(/No controle manual, quem fecha o delivery nesses dias é você\./)).toBeInTheDocument();
    expect(linhas()).toHaveLength(1);
  });

  it("com o banco ainda sem a coluna, diz por quê e não oferece nada", async () => {
    banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", horario: NOITE });
    await abrir(tela);
    expect(within(cartao()).getByText("Esta opção fica disponível assim que a atualização do sistema terminar.")).toBeInTheDocument();
    expect(within(cartao()).queryAllByRole("button")).toEqual([]);
  });
});

describe("a lista e o que ela diz", () => {
  it("no controle manual, a lista vazia não promete que o delivery abre sozinho", async () => {
    instalar({ horario: {} });
    await abrir();
    expect(within(cartao()).getByText("Nenhum dia marcado.")).toBeInTheDocument();
  });

  it("a data que não existe, gravada por fora da tela, não derruba a lista", async () => {
    instalar({ dias_fechados: [{ de: "2027-12-21", ate: "2027-13-45" }, { de: "2028-13-01", ate: "2028-13-01" }, NATAL] });
    await abrir();
    expect(linhas()).toEqual([expect.stringMatching(/^Natal.*sábado, 25\/12/)]);
  });

  it("o dia que passou não aparece, e o período que já começou, sim", async () => {
    instalar({ dias_fechados: [{ de: "2027-12-19", ate: "2027-12-19" }, { de: "2027-12-18", ate: "2027-12-21" }] });
    await abrir();
    expect(linhas()).toEqual([expect.stringMatching(/^de sábado, 18\/12, a amanhã, 21\/12/)]);
  });

  it("o pedido feito com a tela aberta entra na conta do dia marcado depois", async () => {
    instalar({ dias_fechados: [FERIAS] });
    const user = await abrir();
    supabase.setTableResult("delivery_pedidos", { data: PEDIDOS, error: null });
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    expect(await within(cartao()).findByText(/2 pedidos já estão agendados para esse dia\. Eles/)).toBeInTheDocument();
  });

  it("um pedido só fala no singular, e quem não abre o Delivery lê onde ele está", async () => {
    instalar({ dias_fechados: [FERIAS] });
    supabase.setTableResult("delivery_pedidos", { data: [pedido("z", "2028-01-05T22:00:00Z")], error: null });
    await abrir(undefined, { central: null });
    expect(within(cartao()).getByRole("alert")).toHaveTextContent("1 pedido já está agendado para esses dias. Ele continua marcado: fale com o cliente, e cancele se não for sair. Ele está em Delivery, Pedidos.");
    semBotao(/Ver o/);
  });

  it("não deu para ler os pedidos: diz, em vez de calar, e deixa conferir de novo", async () => {
    instalar({ dias_fechados: [NATAL] });
    // A sessão venceu: o banco responde vazio, sem erro.
    supabase.auth.getSession = vi.fn(async () => ({ data: { session: null } }));
    const user = await abrir();
    expect(within(cartao()).getByRole("alert")).toHaveTextContent("Não deu para conferir se há pedido agendado para os dias marcados.");
    supabase.auth.getSession = vi.fn(async () => ({ data: { session: { access_token: tokenDe({ tenantId: "t1", cargo: "admin" }) } } }));
    supabase.setTableResult("delivery_pedidos", { data: PEDIDOS, error: null });
    await user.click(botao("Conferir de novo"));
    expect(await within(cartao()).findByText(/2 pedidos já estão agendados/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(within(cartao()).queryByText(/deu para conferir/)).toBeNull();
  });

  it("a noite que vira explica a madrugada, só na loja que tem", async () => {
    instalar();
    await abrir();
    expect(within(cartao()).getByText(/A noite da véspera continua até a hora de fechar/)).toBeInTheDocument();
  });

  it("e a loja que fecha antes da meia-noite não lê isso", async () => {
    instalar({ horario: { ...NOITE, faixas: [{ abre: "11:00", fecha: "14:00" }] } });
    await abrir();
    expect(within(cartao()).queryByText(/A noite da véspera/)).toBeNull();
  });
});

describe("marcar hoje com o delivery aberto", () => {
  const HOJE = { de: "2027-12-25", ate: "2027-12-25" };
  const PERGUNTA = "O delivery está aberto agora e vai fechar na hora. Marcar assim mesmo?";
  // 20:00 de Natal, dentro do horário.
  beforeEach(() => vi.setSystemTime(new Date("2027-12-25T23:00:00Z")));

  it.each(TELAS)("o feriado de hoje pergunta antes, e só fecha com o sim, %s", async (_onde, tela) => {
    instalar({ aberto: true });
    const user = await abrir(tela);
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    expect(within(cartao()).getByText(PERGUNTA)).toBeInTheDocument();
    // O foco vai para a resposta que não muda nada.
    expect(botao("Não marcar")).toHaveFocus();
    await user.click(botao("Não marcar"));
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
    expect(banco.escritas).toHaveLength(0);
    await outroGesto();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    await dizerSim(user);
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: hoje, 25/12. O delivery está fechado agora.");
    expect(banco.linha).toMatchObject({ aberto: false, dias_fechados: [HOJE] });
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
  });

  it("a data à mão que pega hoje também pergunta, e trocar a data tira a pergunta", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2027-12-25");
    await user.click(botao("Marcar hoje, 25/12"));
    expect(within(cartao()).getByText(PERGUNTA)).toBeInTheDocument();
    expect(banco.escritas).toHaveLength(0);
    data(/Último dia/, "2027-12-26");
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
    await user.click(botao("Marcar de hoje, 25/12, a amanhã, 26/12"));
    await dizerSim(user);
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: de hoje, 25/12, a amanhã, 26/12. O delivery está fechado agora.");
    expect(banco.linha.dias_fechados).toEqual([{ de: "2027-12-25", ate: "2027-12-26" }]);
    expect(within(cartao()).queryByLabelText("Primeiro dia")).toBeNull();
  });

  it("o dia que não é hoje marca num toque, com o delivery aberto", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    await outroGesto();
    await user.click(botao("Marcar Ano Novo, sábado, 01/01/2028"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent(/^Marcado: sábado, 01\/01\/2028\.(?!.*delivery)/);
    // A pergunta de hoje, que ficou sem resposta, sai: a pessoa foi para outro dia.
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
    expect(banco.linha).toMatchObject({ aberto: true, dias_fechados: [{ de: "2028-01-01", ate: "2028-01-01" }] });
  });

  it("com o delivery fechado agora, hoje marca num toque, e não diz que fechou nada", async () => {
    vi.setSystemTime(new Date("2027-12-25T15:00:00Z"));
    instalar();
    const user = await abrir();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent(/^Marcado: hoje, 25\/12\.(?!.*delivery)/);
  });

  it("a gravação que não foi não diz que fechou, e a data continua no campo", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2027-12-25");
    supabase.setTableHandler("config_delivery", ({ method }) => (method === "select"
      ? { data: { ...banco.linha }, error: null }
      : { data: null, error: { code: "42501", message: "new row violates row-level security policy" } }));
    await user.click(botao("Marcar hoje, 25/12"));
    await dizerSim(user);
    expect(await within(cartao()).findByRole("alert")).toHaveTextContent(SEM_ACESSO);
    expect(within(cartao()).getByLabelText("Primeiro dia")).toHaveValue("2027-12-25");
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
  });
});

// Rodada 321, ajuste da revisão: quem marca pela data está rolado para baixo dos feriados,
// e o recado ficava lá em cima.
describe("o recado aparece junto de onde a pessoa tocou, e a tela leva até ele", () => {
  let rolou;
  beforeEach(() => {
    rolou = [];
    Element.prototype.scrollIntoView = function rolar(opcoes) { rolou.push([this, opcoes]); };
  });
  afterEach(() => { delete Element.prototype.scrollIntoView; });
  const levouAte = (el) => expect(rolou).toContainEqual([el, { block: "nearest" }]);

  it.each(TELAS)("marcado pela data, fica no lugar do formulário, com o caminho até a linha do dia, %s", async (_onde, tela) => {
    instalar({ dias_fechados: [NATAL] });
    supabase.setTableResult("delivery_pedidos", { data: [pedido("z", "2028-01-05T22:00:00Z")], error: null });
    const user = await abrir(tela);
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2028-01-03");
    data(/Último dia/, "2028-01-16");
    await user.click(botao("Marcar de segunda, 03/01/2028, a domingo, 16/01/2028"));
    await within(cartao()).findByRole("status");
    expect(recado()).toHaveTextContent("Marcado: de segunda, 03/01/2028, a domingo, 16/01/2028.");
    expect(recado().nextElementSibling).toBe(botao("Escolher outra data"));
    levouAte(recado());
    await vi.waitFor(() => expect(recado()).toHaveTextContent("1 pedido já está agendado para esses dias: fale com o cliente."));
    await user.click(within(recado()).getByRole("button", { name: "Ver na lista" }));
    expect(itens()[1]).toHaveFocus();
    levouAte(itens()[1]);
  });

  it("abrir o formulário de novo, ou desistir dele, leva embora o recado que não é mais dele", async () => {
    instalar();
    const user = await abrir();
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2027-12-24");
    await user.click(botao("Marcar sexta, 24/12"));
    await within(cartao()).findByRole("status");
    await user.click(botao("Escolher outra data"));
    expect(recado()).toBeNull();
    supabase.setTableHandler("config_delivery", () => ({ data: null, error: { code: "57014", message: "timeout" } }));
    data("Primeiro dia", "2027-12-23");
    await user.click(botao("Marcar quinta, 23/12"));
    expect(await within(cartao()).findByRole("alert")).toHaveTextContent("Não foi possível salvar.");
    await user.click(botao("Desistir"));
    expect(recado()).toBeNull();
  });

  it("marcado pelo feriado, fica logo embaixo dos feriados", async () => {
    instalar();
    const user = await abrir();
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    await within(cartao()).findByRole("status");
    expect(recado().previousElementSibling).toHaveClass("dias-fechados__feriados");
    levouAte(recado());
  });

  it("tirado da lista, fica no lugar da linha que saiu", async () => {
    const dias = ["2027-12-21", "2027-12-23", "2027-12-27"].map((d) => ({ de: d, ate: d }));
    instalar({ dias_fechados: dias });
    const user = await abrir();
    await user.click(botao("Tirar quinta, 23/12"));
    await user.click(botao("Sim, tirar"));
    await within(cartao()).findByRole("status");
    expect(itens()).toHaveLength(2);
    expect(recado().closest("li").previousElementSibling).toBe(itens()[0]);
    expect(recado().closest("li").nextElementSibling).toBe(itens()[1]);
    levouAte(recado());
  });

  it("o único dia da lista tirado: o recado continua onde ela estava", async () => {
    instalar({ dias_fechados: [NATAL] });
    const user = await abrir();
    await user.click(botao("Tirar Natal, sábado, 25/12"));
    await user.click(botao("Sim, tirar"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Tirado da lista: sábado, 25/12.");
    expect(recado().nextElementSibling).toHaveTextContent("Nenhum dia marcado.");
  });

  it.each([
    ["da data", async (user) => { await user.click(botao("Escolher outra data")); data("Primeiro dia", "2027-12-24"); await user.click(botao("Marcar sexta, 24/12")); },
      () => expect(recado().closest("form")).not.toBeNull()],
    ["do feriado", (user) => user.click(botao("Marcar Ano Novo, sábado, 01/01/2028")), () => expect(recado().previousElementSibling).toHaveClass("dias-fechados__feriados")],
    ["da linha", async (user) => { await user.click(botao("Tirar Natal, sábado, 25/12")); await user.click(botao("Sim, tirar")); },
      () => expect(recado().closest("li").previousElementSibling).toBe(itens()[0])],
  ])("a gravação que não foi diz o motivo no mesmo lugar, %s", async (_qual, tocar, noLugar) => {
    instalar({ dias_fechados: [NATAL] });
    const user = await abrir();
    supabase.setTableHandler("config_delivery", ({ method }) => (method === "select"
      ? { data: { ...banco.linha }, error: null } : { data: null, error: { code: "42501", message: "new row violates row-level security policy" } }));
    await tocar(user);
    expect(await within(cartao()).findByRole("alert")).toHaveTextContent(SEM_ACESSO);
    noLugar();
    levouAte(recado());
  });
});

describe("o recado diz o que o banco devolveu, e não o que a tela achava", () => {
  const PERGUNTA = /vai fechar na hora/;
  const MANUAL = { ...NOITE, auto: false };
  beforeEach(() => vi.setSystemTime(new Date("2027-12-25T23:00:00Z")));

  it("outro aparelho passou para o controle manual: o delivery continua aberto, e quem fecha é a pessoa", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    expect(within(cartao()).getByText(PERGUNTA)).toBeInTheDocument();
    banco.linha.horario = MANUAL;
    await dizerSim(user);
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: hoje, 25/12. O delivery continua aberto: ele está no controle manual, e quem fecha é você.");
    expect(recado()).not.toHaveTextContent("fechado agora");
    expect(banco.linha.aberto).toBe(true);
    // E a partir daí o cartão segue o que o banco disse.
    await user.click(botao("Tirar Natal, hoje, 25/12"));
    expect(within(cartao()).getByText(/quem abre e fecha o delivery é você/)).toBeInTheDocument();
  });

  it("o contrário: a tela leu manual, e o automático ligado em outro aparelho fechou na hora", async () => {
    instalar({ aberto: true, horario: MANUAL });
    const user = await abrir();
    banco.linha.horario = NOITE;
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: hoje, 25/12. O delivery está fechado agora.");
    expect(banco.linha.aberto).toBe(false);
  });

  it("o horário mudou em outro aparelho, e o delivery já estava fechado: não diz que fechou", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    Object.assign(banco.linha, { aberto: false, horario: { ...NOITE, faixas: [{ abre: "11:00", fecha: "14:00" }] } });
    await dizerSim(user);
    expect(await within(cartao()).findByRole("status")).toHaveTextContent(/^Marcado: hoje, 25\/12\.(?!.*delivery)/);
  });

  it("no controle manual, marcar outro dia não fala do delivery de agora", async () => {
    instalar({ aberto: true, horario: MANUAL });
    const user = await abrir();
    await user.click(botao("Marcar Ano Novo, sábado, 01/01/2028"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent(/^Marcado: sábado, 01\/01\/2028\.(?!.*delivery)/);
  });

  it("o dia que outro aparelho já tinha marcado, com o delivery fechado: diz que está fechado", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    Object.assign(banco.linha, { aberto: false, dias_fechados: [{ de: "2027-12-25", ate: "2027-12-25" }] });
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    await dizerSim(user);
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: hoje, 25/12. O delivery está fechado agora.");
    expect(banco.escritas).toEqual([]);
  });
});

describe("a conferência dos pedidos diz em que pé está", () => {
  const demorada = () => {
    let soltar;
    supabase.setTableHandler("delivery_pedidos", () => new Promise((ok) => { soltar = ok; }));
    return (resposta) => act(async () => { soltar(resposta); });
  };
  const CONFERINDO = /Conferindo se há pedido agendado para os dias marcados/;

  it("conferindo, e depois que não há nenhum", async () => {
    instalar({ dias_fechados: [NATAL] });
    const responder = demorada();
    await abrir();
    expect(within(cartao()).getByText(CONFERINDO)).toBeInTheDocument();
    await vi.waitFor(() => responder({ data: [], error: null }));
    expect(await within(cartao()).findByText("Nenhum pedido agendado para os dias marcados.")).toBeInTheDocument();
    expect(within(cartao()).queryByText(CONFERINDO)).toBeNull();
  });

  it("e depois que há, na linha do dia", async () => {
    instalar({ dias_fechados: [NATAL] });
    supabase.setTableResult("delivery_pedidos", { data: PEDIDOS, error: null });
    await abrir();
    expect(await within(cartao()).findByText(/2 pedidos já estão agendados/)).toBeInTheDocument();
    expect(within(cartao()).queryByText(/Nenhum pedido agendado/)).toBeNull();
    expect(within(cartao()).queryByText(CONFERINDO)).toBeNull();
  });

  it("Conferir de novo que falha mostra que tentou, e diz que ainda não deu", async () => {
    instalar({ dias_fechados: [NATAL] });
    supabase.setTableResult("delivery_pedidos", { data: null, error: { code: "500", message: "fora do ar" } });
    const user = await abrir();
    expect(await within(cartao()).findByText("Não deu para conferir se há pedido agendado para os dias marcados.")).toBeInTheDocument();
    await user.click(botao("Conferir de novo"));
    // O erro volta na hora, e mesmo assim dá para ver que o botão fez alguma coisa.
    expect(botao("Conferindo…")).toBeDisabled();
    expect(await within(cartao()).findByText("Ainda não deu para conferir se há pedido agendado para os dias marcados. Confira a internet.", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(botao("Conferir de novo")).toBeEnabled();
  });

  it("no recado de quem marcou, também: conferindo, não deu, e o que achou", async () => {
    instalar();
    const responder = demorada();
    const user = await abrir();
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    await within(cartao()).findByRole("status");
    expect(recado()).toHaveTextContent("Conferindo se há pedido agendado para esse dia…");
    await responder({ data: null, error: { code: "500", message: "fora do ar" } });
    await vi.waitFor(() => expect(recado()).toHaveTextContent("Não deu para conferir se há pedido agendado para esse dia."));
    supabase.setTableResult("delivery_pedidos", { data: [], error: null });
    supabase.setTableHandler("delivery_pedidos", () => ({ data: [], error: null }));
    await user.click(within(recado()).getByRole("button", { name: "Conferir de novo" }));
    await vi.waitFor(() => expect(recado()).toHaveTextContent("Nenhum pedido agendado para esse dia."), { timeout: 3000 });
  });
});

describe("tirar um dia no controle manual", () => {
  it("não promete que a loja abre", async () => {
    instalar({ horario: { ...NOITE, auto: false }, dias_fechados: [NATAL] });
    const user = await abrir();
    await user.click(botao("Tirar Natal, sábado, 25/12"));
    expect(within(cartao()).getByText("No controle manual, quem abre e fecha o delivery é você, e isso não muda. Tirar da lista?")).toBeInTheDocument();
    expect(within(cartao()).queryByText(/volta a abrir/)).toBeNull();
  });
});

describe("a pergunta de hoje, com o dedo ainda na tela", () => {
  const PERGUNTA = /vai fechar na hora/;
  beforeEach(() => vi.setSystemTime(new Date("2027-12-25T23:00:00Z")));

  it("o segundo toque imediato no Sim não grava nada, e o Sim volta a responder logo depois", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    await user.click(botao("Sim, marcar e fechar"));
    expect(banco.escritas).toEqual([]);
    expect(within(cartao()).getByText(PERGUNTA)).toBeInTheDocument();
    await dizerSim(user);
    await vi.waitFor(() => expect(banco.escritas).toHaveLength(1));
  });

  it("a tela não anda na hora: o foco não rola, e só depois ela leva até a pergunta", async () => {
    const rolou = [];
    Element.prototype.scrollIntoView = function rolar() { rolou.push(this.className); };
    const focar = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      instalar({ aberto: true });
      const user = await abrir();
      await user.click(botao("Marcar Natal, hoje, 25/12"));
      expect(botao("Não marcar")).toHaveFocus();
      expect(focar).toHaveBeenLastCalledWith({ preventScroll: true });
      expect(rolou).toEqual([]);
      await vi.waitFor(() => expect(rolou).toEqual([expect.stringContaining("dias-fechados__pergunta--agora")]), { timeout: 3000 });
    } finally {
      delete Element.prototype.scrollIntoView;
      focar.mockRestore();
    }
  });

  it("uma pergunta de cada vez: abrir a do feriado tira a da data, e respondida não sobra nenhuma", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2027-12-25");
    await user.click(botao("Marcar hoje, 25/12"));
    expect(within(cartao()).getAllByText(PERGUNTA)).toHaveLength(1);
    await outroGesto();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    expect(within(cartao()).getAllByText(PERGUNTA)).toHaveLength(1);
    await dizerSim(user);
    await within(cartao()).findByRole("status");
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
    // Tirar o dia deixa a pergunta verdadeira de novo, mas ninguém tocou em marcar.
    await user.click(botao("Tirar Natal, hoje, 25/12"));
    await user.click(botao("Sim, tirar"));
    await vi.waitFor(() => expect(linhas()).toHaveLength(0));
    expect(within(cartao()).queryByText(PERGUNTA)).toBeNull();
  });

  it("a pergunta some quando deixa de ser verdade", async () => {
    instalar({ aberto: true });
    const user = await abrir();
    await user.click(botao("Marcar Natal, hoje, 25/12"));
    expect(within(cartao()).getByText(PERGUNTA)).toBeInTheDocument();
    // Desligou a abertura automática no cartão de cima: agora quem fecha é a pessoa.
    await user.click(screen.getByRole("button", { name: "Abrir e fechar o delivery automaticamente" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await vi.waitFor(() => expect(banco.linha.horario.auto).toBe(false));
    await vi.waitFor(() => expect(within(cartao()).queryByText(PERGUNTA)).toBeNull());
  });
});

// Rodada 321, segundo ajuste da revisão: a gravação volta, o feriado marcado sai da grade, e
// o seguinte para debaixo do dedo. Quem estava lá na hora do segundo toque é medido no
// Chromium; aqui se cobra que a grade não atenda ninguém nesse meio tempo.
describe("o segundo toque do mesmo gesto não marca outro feriado", () => {
  const ANO_NOVO = "Marcar Ano Novo, sábado, 01/01/2028";
  /** Um toque com a hora marcada, em milissegundos: é o que separa o toque dobrado de outro gesto. */
  const tocarAos = (ms, alvo) => act(async () => {
    const toque = createEvent.click(alvo);
    Object.defineProperty(toque, "timeStamp", { value: ms });
    fireEvent(alvo, toque);
  });
  const marcados = () => banco.linha.dias_fechados.map((p) => p.de);

  it.each(TELAS)("marcado um, os outros esperam apagados e voltam a responder logo depois, %s", async (_onde, tela) => {
    instalar();
    const user = await abrir(tela);
    await tocarAos(1000, botao("Marcar Natal, sábado, 25/12"));
    await vi.waitFor(() => expect(linhas()).toHaveLength(1));
    // Salvou, e o resto do cartão já responde. A grade, que mudou de lugar, ainda não.
    expect(botao("Ver na lista")).toBeEnabled();
    expect(botao(ANO_NOVO)).toBeDisabled();
    await user.click(botao(ANO_NOVO));
    expect(marcados()).toEqual(["2027-12-25"]);
    await vi.waitFor(() => expect(botao(ANO_NOVO)).toBeEnabled(), { timeout: 3000 });
    await user.click(botao(ANO_NOVO));
    await vi.waitFor(() => expect(marcados()).toEqual(["2027-12-25", "2028-01-01"]));
  });

  it("a gravação demorada não gasta a espera: ela conta de quando a grade muda", async () => {
    instalar();
    await abrir();
    let soltar;
    const linha = { ...banco.linha };
    supabase.setTableHandler("config_delivery", ({ method }) => (method === "select"
      ? { data: linha, error: null }
      : new Promise((ok) => { soltar = () => ok({ data: { ...linha, dias_fechados: [NATAL] }, error: null }); })));
    await tocarAos(1000, botao("Marcar Natal, sábado, 25/12"));
    await vi.waitFor(() => expect(soltar).toBeTypeOf("function"));
    await outroGesto();
    await act(async () => soltar());
    expect(linhas()).toHaveLength(1);
    expect(botao(ANO_NOVO)).toBeDisabled();
    await vi.waitFor(() => expect(botao(ANO_NOVO)).toBeEnabled(), { timeout: 3000 });
  });

  it.each([
    ["Não marcar", async () => {
      vi.setSystemTime(new Date("2027-12-25T23:00:00Z"));
      instalar({ aberto: true });
      await abrir();
      await tocarAos(1000, botao("Marcar Natal, hoje, 25/12"));
    }],
    ["Deixar marcado", async () => {
      instalar({ dias_fechados: [NATAL] });
      await abrir();
      await tocarAos(1000, botao("Tirar Natal, sábado, 25/12"));
    }],
    ["Desistir", async () => {
      instalar();
      await abrir();
      await tocarAos(1000, botao("Escolher outra data"));
    }],
  ])("%s também muda a grade de lugar: o segundo toque não marca, e o próximo gesto marca", async (nome, preparar) => {
    await preparar();
    await tocarAos(5000, botao(nome));
    expect(botao(ANO_NOVO)).toBeEnabled();
    for (const ms of [5010, 5200, 5440]) {
      await tocarAos(ms, botao(ANO_NOVO));
      expect(banco.escritas).toEqual([]);
    }
    // O toque que não valeu não recomeça a conta: quem insiste é atendido.
    await tocarAos(5460, botao(ANO_NOVO));
    await vi.waitFor(() => expect(marcados()).toContain("2028-01-01"));
  });

  it("Ver na lista leva a tela até a linha, e o segundo toque não marca o que passou por baixo", async () => {
    instalar();
    await abrir();
    await tocarAos(1000, botao("Marcar Natal, sábado, 25/12"));
    await vi.waitFor(() => expect(botao(ANO_NOVO)).toBeEnabled(), { timeout: 3000 });
    await tocarAos(5000, botao("Ver na lista"));
    await tocarAos(5200, botao(ANO_NOVO));
    expect(marcados()).toEqual(["2027-12-25"]);
  });

  it("quem toca pela primeira vez no cartão é atendido na hora", async () => {
    instalar();
    await abrir();
    await tocarAos(10, botao(ANO_NOVO));
    await vi.waitFor(() => expect(marcados()).toEqual(["2028-01-01"]));
  });
});

describe("quando a gravação não vai", () => {
  const falhar = (error) => {
    supabase.setTableHandler("config_delivery", ({ method }) => (method === "select" ? { data: { ...banco.linha }, error: null } : { data: null, error }));
  };

  it("sem resposta, não afirma o que não sabe, e tocar de novo resolve", async () => {
    instalar();
    const user = await abrir();
    const { linha } = banco;
    falhar({ code: "", message: "TypeError: Failed to fetch" });
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    expect(await within(cartao()).findByRole("alert")).toHaveTextContent("A conexão falhou e não deu para confirmar se salvou. Confira a internet e toque de novo.");
    expect(linhas()).toEqual([]);
    // Tinha salvado: tocar de novo acha o dia no banco, e a lista mostra.
    linha.dias_fechados = [NATAL];
    await outroGesto();
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    expect(await within(cartao()).findByRole("status")).toHaveTextContent("Marcado: sábado, 25/12.");
    expect(linhas()).toHaveLength(1);
  });

  it("a recusa que a tela não conhece diz que nada mudou", async () => {
    instalar();
    const user = await abrir();
    falhar({ code: "57014", message: "canceling statement due to statement timeout" });
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    expect(await within(cartao()).findByRole("alert")).toHaveTextContent("Não foi possível salvar. Nada mudou.");
  });

  it("quem perdeu o acesso lê o que fazer, e a data escolhida fica no campo", async () => {
    instalar();
    const user = await abrir();
    await user.click(botao("Escolher outra data"));
    data("Primeiro dia", "2027-12-24");
    falhar({ code: "42501", message: "new row violates row-level security policy" });
    await user.click(botao("Marcar sexta, 24/12"));
    expect(await within(cartao()).findByRole("alert")).toHaveTextContent(SEM_ACESSO);
    expect(within(cartao()).getByLabelText("Primeiro dia")).toHaveValue("2027-12-24");
  });

  it("enquanto salva, nenhum outro botão daqui responde", async () => {
    instalar();
    const user = await abrir();
    let soltar;
    const linha = { ...banco.linha };
    supabase.setTableHandler("config_delivery", ({ method }) => (method === "select"
      ? { data: linha, error: null }
      : new Promise((ok) => { soltar = () => ok({ data: { ...linha, dias_fechados: [NATAL] }, error: null }); })));
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    await vi.waitFor(() => expect(soltar).toBeTypeOf("function"));
    expect(within(cartao()).getAllByRole("button").every((b) => b.disabled)).toBe(true);
    await act(async () => soltar());
    expect(linhas()).toHaveLength(1);
  });
});

describe("ao lado do horário, que tem o Salvar dele", () => {
  it.each(TELAS)("marcar um dia não perde nem grava o horário que a pessoa estava mudando, %s", async (_onde, tela) => {
    instalar();
    const user = await abrir(tela);
    await user.click(screen.getByRole("button", { name: "Dom" }));
    await user.click(botao("Marcar Natal, sábado, 25/12"));
    await within(cartao()).findByRole("status");
    expect(banco.linha.horario).toEqual(NOITE);
    expect(screen.getByRole("button", { name: "Dom" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await vi.waitFor(() => expect(banco.linha.horario.dias).toEqual([1, 2, 3, 4, 5, 6]));
    expect(banco.linha.dias_fechados).toEqual([NATAL]);
  });

  it.each(TELAS)("salvar o horário no dia fechado não manda abrir a loja, %s", async (_onde, tela) => {
    // 20:00 de segunda, dentro da faixa, com hoje marcado.
    vi.setSystemTime(new Date("2027-12-20T23:00:00Z"));
    instalar({ dias_fechados: [{ de: "2027-12-20", ate: "2027-12-20" }] });
    const user = await abrir(tela);
    await user.click(screen.getByRole("button", { name: "Dom" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await vi.waitFor(() => expect(banco.escritas).toHaveLength(1));
    expect(banco.escritas[0]).toMatchObject({ aberto: false });
  });
});
