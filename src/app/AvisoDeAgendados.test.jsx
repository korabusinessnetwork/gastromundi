// @vitest-environment jsdom
//
// Rodada 300, ajuste 1 da revisão. No cargo Caixa o Delivery vem desligado, e a
// central de pedidos só ligava com ele: a loja que abre de manhã só com o Caixa
// perdia os pedidos agendados da noite sem ninguém saber. O pedido agendado não
// tem comanda até alguém começar, então o aviso tem de chegar a quem o banco
// deixa começar, com o botão ali mesmo.
//
// As permissões daqui são as padrão de cada cargo, e não uma inventada no teste.
//
// Integração com as rodadas 291 a 300 do QA de 24/12: a regra única do delivery
// (regras/acessoAoDelivery.js) deu ao Caixa padrão a central inteira, pelo cargo,
// e o aviso só dos agendados ficou para um cargo que comece o agendado e não leia
// os pedidos, que hoje não existe. O comportamento do aviso é testado montado como
// o provedor o monta nesse caso (MontagemDoProvedor); quem recebe o quê, pelo
// provedor de verdade, no fim do arquivo.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from "react-router-dom";

const mockSupabase = vi.hoisted(() => ({ atual: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.atual = createMockSupabase();
  return { supabase: mockSupabase.atual };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const som = vi.hoisted(() => ({ estado: "liberado", alertarPedidosNovos: vi.fn(() => ({ tocou: true })), liberarSom: vi.fn(async () => "liberado") }));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  alertarPedidosNovos: som.alertarPedidosNovos,
  liberarSom: som.liberarSom,
  assinarEstadoDoSom: (fn) => { fn(som.estado); return () => {}; },
  notificacoesSuportadas: () => false,
}));

import { getPermissions } from "@/constants/roles";
import MODULOS from "@/constants/modulos";
import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, tokenDe } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { useSessao } from "@/context/AppContext";
import { podeComecarAgendado } from "@/features/delivery/regras/agendamento";
import AvisoDeAgendados from "./AvisoDeAgendados";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";

const supa = () => mockSupabase.atual;
const AGORA = new Date("2027-04-21T13:00:00Z"); // 10:00 em São Paulo
const agendado = (id, nome, comecar, para) => ({
  id, numero: `270421-00${id}`, status: "agendado", cliente_nome: nome, cliente_telefone: "51987650180", total: 40, tipo_entrega: "entrega",
  created_at: "2027-04-20T23:00:00Z", comecar_em: comecar, agendado_para: para,
});
const ATRASADO = agendado(1, "Ana", "2027-04-21T12:30:00Z", "2027-04-21T13:00:00Z");
const NA_HORA = agendado(2, "Bia", "2027-04-21T13:00:00Z", "2027-04-21T13:30:00Z");
const DAQUI_A_POUCO = agendado(3, "Caio", "2027-04-21T13:01:00Z", "2027-04-21T13:31:00Z");
const COMECOU = { data: { ok: true, ja_comecou: false }, error: null };

const banco = (pedidos) => supa().setTableResult("delivery_pedidos", { data: pedidos, error: null });
const leituras = () => supa().calls.filter((c) => c.table === "delivery_pedidos" && c.method === "select").length;
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tocar = (elemento) => act(async () => { fireEvent.click(elemento); });
const pessoa = (role, extra = {}) => ({ id: 2, name: "Caio", username: "caio", role, permissions: { ...getPermissions(role), ...extra } });
// A sessão do navegador é a mesma que a tela mostra: estabelecimento e cargo no token.
const sessao = (token) => supa().auth.getSession.mockResolvedValue({ data: { session: token ? { access_token: token } : null } });
const entrar = (currentUser, moduloHabilitado = () => true) => {
  sessao(currentUser ? tokenDe({ tenantId: TENANT_DE_TESTE, cargo: currentUser.role }) : null);
  setAppMock({ currentUser, moduloHabilitado, tenant: { id: TENANT_DE_TESTE, nome: "Pizzaria Bella" } });
};
const comecar = (dentro = screen) => dentro.getByRole("button", { name: "Começar o preparo" });
const linhas = () => screen.getAllByRole("listitem").map((l) => l.textContent);
const encolher = () => tocar(screen.getByRole("button", { name: "Deixar para depois" }));
const faixa = (texto = "1 pedido agendado para começar") => screen.queryByRole("button", { name: texto });

function Tela() {
  const { pathname } = useLocation();
  const ir = useNavigate();
  const central = useCentralPedidosDelivery();
  return (
    <>
      <p>Tela {pathname}, central {central ? "ligada" : "desligada"}</p>
      <input aria-label="Busca" />
      <button onClick={() => ir("/app/cozinha")}>Outra tela</button>
    </>
  );
}
/** O aviso como o provedor o monta para quem começa o agendado e não lê os pedidos. */
function MontagemDoProvedor({ children }) {
  const { currentUser, moduloHabilitado, tenant } = useSessao();
  const monta = Boolean(moduloHabilitado?.(MODULOS.DELIVERY)) && podeComecarAgendado(currentUser);
  return (
    <>
      {monta && <AvisoDeAgendados key={currentUser.id} operador={currentUser} loja={tenant} />}
      {children}
    </>
  );
}
async function abrirCom(Envolve, caminho) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[caminho]}>
        <Envolve>
          <Routes><Route path="*" element={<Tela />} /></Routes>
        </Envolve>
      </MemoryRouter>,
    );
  });
  await passar(0);
}
const abrir = (caminho = "/app/pdv") => abrirCom(MontagemDoProvedor, caminho);
const abrirNoProvedor = (caminho = "/app/pdv") => abrirCom(ProvedorPedidosDelivery, caminho);

beforeEach(() => {
  retomarTempoReal();
  supa().reset();
  vi.clearAllMocks();
  localStorage.clear();
  som.estado = "liberado";
  entrar(pessoa("caixa"));
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe("o aviso só dos agendados, para quem começa e não abre o Delivery", () => {
  it("o cargo do teste é o que vem sem a configuração do Delivery", () => {
    expect(getPermissions("caixa").produtos).toBe(false);
  });

  it("ouve e vê o atrasado quando abre o sistema, e começa dali", async () => {
    banco([ATRASADO]);
    supa().setRpcResult("comecar_pedido_agendado", COMECOU);
    await abrir();
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido agendado atrasado");
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Pedido 270421-001, Ana");
    expect(linhas()[0]).toContain("Hoje10:00");
    expect(linhas()[0]).toContain("Atrasado, era para começar há 30 min");
    // Nada leva para a tela que ele não abre.
    expect(screen.queryByText(/Ver pedido/)).toBeNull();

    banco([]);
    await tocar(comecar());
    expect(supa().calls.find((c) => c.rpc === "comecar_pedido_agendado").args[0]).toEqual({ p_pedido_id: 1, p_mesmo_assim: false });
    expect(screen.getByRole("status")).toHaveTextContent("Pedido 270421-001: em preparo, foi para a cozinha.");
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.getByText(/Tela \/app\/pdv/)).toBeInTheDocument();
    // O recado se vai sozinho, e a tela volta a ficar livre.
    await passar(10_000);
    expect(screen.queryByRole("status")).toBeNull();
  });

  // Reteste 3 pela tela (rodada 298): o registro do Começar o preparo ia sem a
  // frase, o nome e o cargo; o aviso recebe a pessoa inteira, como o quadro.
  it("começar pelo aviso fica no Histórico de ações com a frase, o nome e o cargo", async () => {
    banco([ATRASADO]);
    supa().setRpcResult("comecar_pedido_agendado", COMECOU);
    await abrir();
    banco([]);
    await tocar(comecar());
    const registros = supa().calls.filter((c) => c.table === "operator_logs" && c.method === "insert").map((c) => c.args[0]);
    expect(registros).toEqual([{
      operator_id: "caio",
      action_type: "delivery:status",
      payload: {
        msg: "Pedido 270421-001: Agendado para Em preparo",
        name: "Caio",
        role: "caixa",
        pedido_id: 1,
        numero: "270421-001",
        de: "agendado",
        para: "em_preparo",
      },
    }]);
  });

  it("antes da hora fica calado; na hora toca uma vez, também no celular", async () => {
    banco([DAQUI_A_POUCO]);
    await abrir("/palm");
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    await passar(90_000);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Hora de começar um pedido agendado");
    await passar(10 * 60_000);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    // A frase acompanha o relógio, sem precisar de pedido novo.
    expect(linhas()[0]).toMatch(/Atrasado, era para começar há 1\d min/);
  });

  it("lê só os agendados, e só o que o aviso mostra", async () => {
    banco([NA_HORA]);
    await abrir();
    const chamadas = supa().calls.filter((c) => c.table === "delivery_pedidos");
    expect(chamadas.find((c) => c.method === "eq").args).toEqual(["status", "agendado"]);
    const campos = chamadas.find((c) => c.method === "select").args[0].split(",");
    expect(campos).toEqual(expect.arrayContaining(["id", "numero", "cliente_nome", "status", "agendado_para", "comecar_em"]));
    for (const nao of ["endereco", "bairro", "cep", "comanda_agendada"]) expect(campos).not.toContain(nao);
    // Para o resto do sistema a central continua desligada (o som do Pedir a conta segue a regra dele).
    expect(screen.getByText(/central desligada/)).toBeInTheDocument();
  });

  it("o pedido de sempre não toca para ele: a comanda já vai sozinha para a cozinha", async () => {
    banco([]);
    await abrir();
    await act(async () => {
      supa().emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "INSERT", new: { ...NA_HORA, id: 9, status: "recebido", comecar_em: null, agendado_para: null } });
    });
    await passar(60_000);
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("vários de uma vez: cada um com o seu botão, na ordem do horário", async () => {
    banco([NA_HORA, ATRASADO]);
    supa().setRpcResult("comecar_pedido_agendado", COMECOU);
    await abrir();
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("2 pedidos agendados para começar");
    const itens = screen.getAllByRole("listitem");
    expect(itens.map((i) => i.textContent.match(/Ana|Bia/)[0])).toEqual(["Ana", "Bia"]);
    banco([ATRASADO]);
    await tocar(comecar(within(itens[1])));
    expect(supa().calls.find((c) => c.rpc === "comecar_pedido_agendado").args[0].p_pedido_id).toBe(2);
    expect(linhas()).toHaveLength(1);
  });

  it("deixar para depois encolhe o aviso, sem perder o caminho, e o próximo abre de novo", async () => {
    banco([ATRASADO, DAQUI_A_POUCO]);
    await abrir();
    await tocar(screen.getByRole("button", { name: "Deixar para depois" }));
    expect(screen.queryByRole("listitem")).toBeNull();
    await tocar(screen.getByRole("button", { name: "1 pedido agendado para começar" }));
    expect(linhas()).toHaveLength(1);

    await tocar(screen.getByRole("button", { name: "Deixar para depois" }));
    await passar(90_000);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(2);
    expect(linhas()).toHaveLength(2);
  });

  it("o que acabou é dito pelo nome, com o telefone do cliente para combinar", async () => {
    banco([NA_HORA]);
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: false, em_falta: ["Bolo"] }, error: null });
    await abrir();
    await tocar(comecar());
    expect(screen.getByText("Bolo")).toBeInTheDocument();
    expect(screen.getByText(/Fale com o cliente antes, \(51\) 98765-0180, ou comece/)).toBeInTheDocument();
    // Daqui ele não cancela: o aviso diz a quem pedir.
    expect(screen.getByText(/Se o cliente desistir, peça para a gerência cancelar em Delivery, Pedidos\./)).toBeInTheDocument();
    supa().setRpcResult("comecar_pedido_agendado", COMECOU);
    banco([]);
    await tocar(screen.getByRole("button", { name: "Começar mesmo assim" }));
    expect(screen.getByRole("status")).toHaveTextContent("foi para a cozinha");
  });

  it("cancelado em outro aparelho: diz isso e relê, e o pedido sai do aviso", async () => {
    banco([ATRASADO]);
    supa().setRpcError("comecar_pedido_agendado", { code: "55000", message: "Este pedido foi cancelado." });
    await abrir();
    const antes = leituras();
    banco([]);
    await tocar(comecar());
    expect(leituras()).toBeGreaterThan(antes);
    expect(screen.getByRole("alert")).toHaveTextContent("Este pedido foi cancelado.");
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("começado ou cancelado em outro aparelho, some sozinho, também se o tempo real perdeu a mudança", async () => {
    banco([ATRASADO, NA_HORA]);
    await abrir();
    await act(async () => {
      supa().emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "UPDATE", new: { ...ATRASADO, status: "em_preparo" } });
    });
    expect(linhas()).toHaveLength(1);
    banco([]);
    await passar(60_000);
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("tocar na notificação do sistema traz o aviso, e não leva à tela que ele não abre", async () => {
    banco([ATRASADO]);
    await abrir();
    await tocar(screen.getByRole("button", { name: "Deixar para depois" }));
    const { aoClicar } = som.alertarPedidosNovos.mock.calls[0][1];
    await act(async () => aoClicar(ATRASADO));
    expect(linhas()).toHaveLength(1);
    expect(screen.getByText(/Tela \/app\/pdv/)).toBeInTheDocument();
  });

  it("som bloqueado: pede o toque só na loja que tem pedido agendado", async () => {
    som.estado = "bloqueado";
    banco([]);
    await abrir();
    expect(screen.queryByRole("button", { name: /Ativar som/ })).toBeNull();
    banco([DAQUI_A_POUCO]);
    await passar(60_000);
    await tocar(screen.getByRole("button", { name: /Ativar som dos pedidos/ }));
    expect(som.liberarSom).toHaveBeenCalled();
  });

  it("com os avisos desligados neste aparelho não toca, e o aviso na tela continua", async () => {
    localStorage.setItem("kora.delivery.avisos", "0");
    som.estado = "bloqueado";
    banco([ATRASADO]);
    await abrir();
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Ativar som/ })).toBeNull();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

// Ajuste 2 da revisão: encolhido, o aviso ficava por cima da seta Voltar e do Sair
// do celular, e o Caixa só saía da tela de cobrar perdendo a venda montada.
describe("o aviso encolhido não atrapalha o que está embaixo", () => {
  it("é uma faixa antes da tela, e nenhuma caixa fica por cima dela", async () => {
    banco([ATRASADO]);
    await abrir("/palm");
    await encolher();
    const tela = screen.getByText(/Tela \/palm/);
    expect(faixa().compareDocumentPosition(tela) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(faixa().parentElement).toBe(tela.parentElement);
    expect(document.querySelector(".aviso-delivery")).toBeNull();
  });

  it("o próximo pedido abre o aviso e a faixa fica: a tela não anda debaixo do dedo", async () => {
    banco([ATRASADO, DAQUI_A_POUCO]);
    await abrir();
    expect(faixa()).toBeNull();
    await encolher();
    await passar(90_000);
    expect(linhas()).toHaveLength(2);
    expect(faixa("2 pedidos agendados para começar")).toBeInTheDocument();
    await tocar(faixa("2 pedidos agendados para começar"));
    expect(linhas()).toHaveLength(2);
    expect(faixa("2 pedidos agendados para começar")).toBeNull();
  });
});

// Ajuste 2 da revisão, a lição da rodada 236: sem sessão, com a de outra loja ou
// com a mensalidade bloqueada, o banco responde vazio sem erro.
describe("a leitura vazia só tira o pedido da tela com prova", () => {
  const minuto = () => passar(60_000);

  it("a sessão que não vale mais deixa o aviso como estava, e o pedido sai quando ela volta", async () => {
    banco([ATRASADO]);
    await abrir();
    sessao(null);
    banco([]);
    await minuto();
    expect(linhas()).toHaveLength(1);
    entrar(pessoa("caixa"));
    await minuto();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("a sessão que entrou em outra loja, em outra aba, não troca a lista desta", async () => {
    banco([ATRASADO]);
    await abrir();
    sessao(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "caixa" }));
    banco([{ ...NA_HORA, cliente_nome: "Cliente de outra loja" }]);
    await minuto();
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Ana");
  });

  it.each([
    ["a mensalidade bloqueada", () => supa().setRpcResult("assinatura_atual_ativa", { data: false, error: null })],
    ["o cargo que o banco não deixa ler", () => sessao(tokenDe({ tenantId: TENANT_DE_TESTE, cargo: "garcom" }))],
  ])("%s também não apaga", async (_nome, acontecer) => {
    banco([ATRASADO]);
    await abrir();
    acontecer();
    banco([]);
    await minuto();
    expect(linhas()).toHaveLength(1);
  });

  it.each([["começou aqui", false], ["já tinha começado em outro aparelho", true]])("mas o que %s sai na hora, sem esperar a releitura", async (_nome, jaComecou) => {
    banco([ATRASADO, NA_HORA]);
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: jaComecou }, error: null });
    await abrir();
    await encolher();
    await tocar(faixa("2 pedidos agendados para começar"));
    sessao(null);
    await tocar(comecar(within(screen.getAllByRole("listitem")[0])));
    await minuto();
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Bia");
    await tocar(comecar());
    await minuto();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("button", { name: /agendados? para começar/ })).toBeNull();
  });

  it("a loja que não tem agendado não paga a conferência a cada minuto", async () => {
    banco([]);
    await abrir();
    await minuto();
    await minuto();
    expect(leituras()).toBe(3);
    expect(supa().calls.some((c) => c.rpc === "assinatura_atual_ativa")).toBe(false);
  });
});

// Ajuste 2 da revisão: no quadro do computador, começar abre a mensagem ao cliente
// na loja que confirma pelo WhatsApp. Pelo aviso do Caixa ninguém avisava ninguém.
describe("a confirmação ao cliente na loja que usa o WhatsApp", () => {
  const mensagem = () => screen.queryByRole("link", { name: "Avisar o cliente no WhatsApp" });
  const texto = (link) => decodeURIComponent(link.getAttribute("href"));
  const lojaConfirma = (ligada = true) => supa().setTableResult("config_delivery", { data: { whatsapp_no_aceite: ligada, tempo_preparo_min: 30 }, error: null });
  /** A lista só tem os agendados; o pedido inteiro, com o endereço, é lido pelo id. */
  function bancoDaLoja(...pedidos) {
    let resta = pedidos;
    supa().setTableHandler("delivery_pedidos", ({ args }) => (args[0].includes("forma_pagamento")
      ? { data: { ...pedidos.find((p) => p.id === supa().calls.findLast((c) => c.table === "delivery_pedidos" && c.method === "eq").args[1]), forma_pagamento: "pix", endereco: "Rua X, 10" }, error: null }
      : { data: resta, error: null }));
    supa().setTableResult("delivery_pedido_itens", { data: [{ id: 1, nome: "Pizza Calabresa", qtd: 1 }], error: null });
    supa().setRpcResult("comecar_pedido_agendado", COMECOU);
    return (...sobram) => { resta = sobram; };
  }

  it("oferece a mesma mensagem do quadro, com a hora marcada, os itens e o endereço", async () => {
    lojaConfirma();
    const ficam = bancoDaLoja(ATRASADO);
    await abrir();
    ficam();
    await tocar(comecar());
    expect(mensagem()).toHaveAttribute("target", "_blank");
    expect(mensagem().getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5551987650180/);
    expect(texto(mensagem())).toContain("Aqui é da equipe Pizzaria Bella.");
    expect(texto(mensagem())).toContain("Ele está marcado para hoje, 10:00.");
    expect(texto(mensagem())).toContain("1× Pizza Calabresa");
    expect(texto(mensagem())).toContain("*Entrega em:* Rua X, 10");
    // Não some sozinho: é o único jeito de o cliente saber. Sai ao mandar ou no X.
    await passar(60_000);
    fireEvent.click(mensagem());
    expect(mensagem()).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("dois seguidos: cada cliente com a sua mensagem, e o X tira só aquela", async () => {
    lojaConfirma();
    const ficam = bancoDaLoja(ATRASADO, NA_HORA);
    await abrir();
    ficam(NA_HORA);
    await tocar(comecar(within(screen.getAllByRole("listitem")[0])));
    ficam();
    await tocar(comecar());
    const recados = screen.getAllByRole("status");
    expect(recados.map((r) => r.textContent)).toEqual([expect.stringContaining("270421-001"), expect.stringContaining("270421-002")]);
    await tocar(within(recados[0]).getByRole("button", { name: "Fechar aviso" }));
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(texto(mensagem())).toContain("Oi, Bia!");
  });

  it("a loja que não usa não vê nada, e nem o pedido inteiro é lido", async () => {
    lojaConfirma(false);
    const ficam = bancoDaLoja(ATRASADO);
    await abrir();
    ficam();
    await tocar(comecar());
    expect(screen.getByRole("status")).toHaveTextContent("foi para a cozinha");
    expect(mensagem()).toBeNull();
    expect(supa().calls.some((c) => c.table === "delivery_pedido_itens")).toBe(false);
    expect(supa().calls.some((c) => c.table === "delivery_pedidos" && String(c.args?.[0]).includes("endereco"))).toBe(false);
  });

  it("começado em outro aparelho, a confirmação já saiu de lá", async () => {
    lojaConfirma();
    const ficam = bancoDaLoja(ATRASADO);
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: true }, error: null });
    await abrir();
    ficam();
    await tocar(comecar());
    expect(screen.getByRole("status")).toHaveTextContent("já tinha sido começado em outro aparelho");
    expect(mensagem()).toBeNull();
  });
});

// Ajuste 3 da revisão: o banco começou, e a rede caiu antes da resposta. A tela
// dizia "Ele continua agendado", e no segundo toque, "em outro aparelho".
describe("a resposta que se perdeu ao começar", () => {
  const SEM_REDE = { code: "", message: "TypeError: Failed to fetch" };
  const DUVIDA = "A conexão falhou e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo.";
  const mensagem = () => screen.queryByRole("link", { name: "Avisar o cliente no WhatsApp" });
  const caiu = () => supa().setRpcError("comecar_pedido_agendado", SEM_REDE);
  const voltou = (resposta) => { supa().setRpcError("comecar_pedido_agendado", null); supa().setRpcResult("comecar_pedido_agendado", resposta); };
  const JA_COMECOU = { data: { ok: true, ja_comecou: true }, error: null };
  /** `lista` é o que os agendados respondem agora; `pedido`, a leitura pelo id. */
  const estado = { lista: null, pedido: null };
  const lidosPeloId = () => supa().calls.filter((c) => c.table === "delivery_pedidos" && c.method === "eq" && c.args[0] === "id").length;

  beforeEach(() => {
    estado.lista = { data: [ATRASADO], error: null };
    estado.pedido = { data: { ...ATRASADO, status: "em_preparo", forma_pagamento: "pix", endereco: "Rua X, 10" }, error: null };
    supa().setTableHandler("delivery_pedidos", ({ args }) => (args[0].includes("forma_pagamento") ? estado.pedido : estado.lista));
    supa().setTableResult("config_delivery", { data: { whatsapp_no_aceite: true, tempo_preparo_min: 30 }, error: null });
    caiu();
  });

  it("não afirma o que não sabe, e o segundo toque conta como começado aqui, com o WhatsApp do cliente", async () => {
    await abrir();
    estado.lista = { data: null, error: SEM_REDE };
    await tocar(comecar());
    expect(screen.getByText(DUVIDA)).toBeInTheDocument();
    expect(screen.queryByText(/continua agendado/)).toBeNull();
    expect(linhas()).toHaveLength(1);
    voltou(JA_COMECOU);
    await tocar(comecar());
    expect(screen.queryByText(/outro aparelho/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Pedido 270421-001: em preparo, foi para a cozinha.");
    expect(decodeURIComponent(mensagem().getAttribute("href"))).toContain("Oi, Ana!");
    // E o recado é um só, mesmo quando a releitura mostra que ele saiu da lista.
    estado.lista = { data: [], error: null };
    await passar(60_000);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("a releitura mostra que ele saiu: confere pelo id, diz que foi para a cozinha e oferece o WhatsApp", async () => {
    await abrir();
    estado.lista = { data: [], error: null };
    await tocar(comecar());
    expect(lidosPeloId()).toBeGreaterThan(0);
    expect(screen.queryByText(DUVIDA)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Pedido 270421-001: em preparo, foi para a cozinha.");
    expect(mensagem()).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("a resposta do segundo toque chega depois da releitura: o recado e o WhatsApp do cliente ficam", async () => {
    await abrir();
    estado.lista = { data: null, error: SEM_REDE };
    await tocar(comecar());
    let responder;
    supa().rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await tocar(comecar());
    estado.lista = { data: [], error: null };
    await passar(60_000);
    expect(mensagem()).toBeInTheDocument();
    await act(async () => { responder(JA_COMECOU); });
    expect(screen.queryByText(/outro aparelho/)).toBeNull();
    expect(mensagem()).toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("saiu porque foi cancelado: diz isso, e não que foi para a cozinha", async () => {
    await abrir();
    estado.lista = { data: [], error: null };
    estado.pedido = { data: { ...ATRASADO, status: "cancelado" }, error: null };
    await tocar(comecar());
    expect(screen.getByRole("alert")).toHaveTextContent("O pedido 270421-001 foi cancelado.");
    expect(screen.queryByText(/foi para a cozinha/)).toBeNull();
    expect(mensagem()).toBeNull();
    // Uma vez só: o recado se vai e não volta a cada releitura.
    await passar(180_000);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("o segundo toque responde que foi cancelado: a tela diz isso uma vez", async () => {
    await abrir();
    estado.lista = { data: null, error: SEM_REDE };
    await tocar(comecar());
    estado.lista = { data: [], error: null };
    estado.pedido = { data: { ...ATRASADO, status: "cancelado" }, error: null };
    supa().setRpcError("comecar_pedido_agendado", { code: "55000", message: "Este pedido foi cancelado." });
    await tocar(comecar());
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Este pedido foi cancelado."]);
    expect(lidosPeloId()).toBe(0);
  });

  it("não deu para conferir pelo id: não inventa, e confere de novo na releitura seguinte", async () => {
    await abrir();
    estado.lista = { data: [], error: null };
    // A sessão que não vale responde vazio sem erro (rodada 236).
    estado.pedido = { data: null, error: null };
    await tocar(comecar());
    expect(screen.getByText(DUVIDA)).toBeInTheDocument();
    await passar(30_000);
    expect(screen.queryByRole("status")).toBeNull();
    estado.pedido = { data: { ...ATRASADO, status: "saiu_entrega", forma_pagamento: "pix" }, error: null };
    await passar(60_000);
    expect(screen.getByRole("status")).toHaveTextContent("Pedido 270421-001: em preparo, foi para a cozinha.");
  });

  it("a recusa do banco não deixa dúvida: se depois outro aparelho começa, é isso que a tela diz", async () => {
    supa().setRpcError("comecar_pedido_agendado", { code: "57014", message: "canceling statement due to statement timeout" });
    await abrir();
    await tocar(comecar());
    expect(screen.getByText("Não foi possível começar este pedido. Ele continua agendado, tente de novo.")).toBeInTheDocument();
    voltou(JA_COMECOU);
    await tocar(comecar());
    expect(screen.getByText("O pedido 270421-001 já tinha sido começado em outro aparelho.")).toBeInTheDocument();
    expect(mensagem()).toBeNull();
  });

  it("e o pedido que outro aparelho começou, sem toque nenhum aqui, sai calado", async () => {
    await abrir();
    estado.lista = { data: [], error: null };
    await passar(60_000);
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(lidosPeloId()).toBe(0);
  });
});

describe("quem recebe o quê, pelo provedor de verdade", () => {
  it("o Caixa padrão lê os pedidos pelo cargo (rodada 291): ouve o agendado pela central, e o aviso só dos agendados não aparece", async () => {
    banco([ATRASADO]);
    await abrirNoProvedor();
    expect(screen.getByText(/central ligada/)).toBeInTheDocument();
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Começar o preparo" })).toBeNull();
  });

  it("o gerente a quem o dono tirou a configuração do Delivery também ouve pela central: quem decide é o cargo", async () => {
    entrar(pessoa("gerente", { produtos: false }));
    banco([ATRASADO]);
    await abrirNoProvedor();
    expect(screen.getByText(/central ligada/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Começar o preparo" })).toBeNull();
  });

  it("quem abre o Delivery continua com o aviso de sempre, uma vez só", async () => {
    entrar(pessoa("caixa", { produtos: true }));
    banco([ATRASADO]);
    await abrirNoProvedor();
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Começar o preparo" })).toBeNull();
  });

  it.each([
    ["o garçom, que o banco não deixa começar", () => entrar(pessoa("garcom"))],
    ["o plano sem o módulo Delivery", () => entrar(pessoa("caixa"), (m) => m !== MODULOS.DELIVERY)],
    ["ninguém logado", () => entrar(null)],
  ])("%s: não lê nem avisa", async (_nome, preparar) => {
    preparar();
    banco([ATRASADO]);
    await abrirNoProvedor();
    expect(leituras()).toBe(0);
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("quem sai leva o aviso junto, quem entra depois é avisado, e a tela de baixo não é remontada", async () => {
    banco([ATRASADO]);
    await abrirNoProvedor();
    fireEvent.change(screen.getByLabelText("Busca"), { target: { value: "bolo" } });
    entrar(null);
    await tocar(screen.getByText("Outra tela"));
    expect(screen.queryByRole("alert")).toBeNull();
    await passar(120_000);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);

    entrar(pessoa("gerente", { produtos: false }));
    await tocar(screen.getByText("Outra tela"));
    await passar(0);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Busca")).toHaveValue("bolo");
  });
});
