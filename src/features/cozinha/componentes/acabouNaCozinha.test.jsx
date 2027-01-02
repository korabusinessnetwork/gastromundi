// @vitest-environment jsdom
//
// Rodada 231: tocar no item do pedido, na cozinha, e avisar que acabou. As duas
// telas (computador e celular) usam as mesmas peças, então os mesmos testes
// rodam nas duas.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { tokenDe } from "@/test/sessaoDeTeste";
import CozinhaView from "@/features/cozinha/desktop/CozinhaView";
import CozinhaModulo from "@/pages/mobile/modulos/cozinha/CozinhaModulo";

const agora = new Date();
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
const aviso = (campos = {}) => ({ id: "a1", produto_id: 7, acabou_em: agora.toISOString(), acabou_por: "Bea", volta_em: "2999-01-01T03:00:00Z", voltou_em: null, ...campos });
const BURGUER = { id: 1, name: "X-Burguer", category: "Lanches", active: true };
const BATATA = { id: 7, name: "Batata frita", category: "Porções", active: true };
const COCA = { id: 9, name: "Coca", category: "Bebidas", active: true };
const COMBO_DELIVERY = "a1310000-0000-0000-0000-000000000001";

const pedido = (items) => ({
  id: "p1", comanda: "5", mesa: "3", items, status: "open", status_cozinha: "aguardando",
  created_at: agora.toISOString(), em_preparo_em: null, pronto_em: null,
});

let marcarAcabou;
let marcarVoltou;
function preparar({ products = [BURGUER, BATATA, COCA], disponivel = true, items = [{ id: 7, name: "Batata frita", qty: 2 }] } = {}) {
  setAppMock({
    currentUser: { name: "Bea", username: "bea", role: "garcom", permissions: { cozinha: true } },
    products, acabouDisponivel: disponivel, marcarAcabou, marcarVoltou,
  });
  mockSupabase.current.setTableResult("pending", { data: [pedido(items)], error: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.reset();
  mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDe({ tenantId: "t1", cargo: "garcom" }) } } });
  marcarAcabou = vi.fn(() => Promise.resolve({ error: null }));
  marcarVoltou = vi.fn(() => Promise.resolve({ error: null }));
});

describe.each([
  ["computador", () => renderWithProviders(<CozinhaView />)],
  ["celular", () => renderWithProviders(<CozinhaModulo onVoltar={() => {}} />)],
])("cozinha do %s, avisar que acabou", (_onde, abrir) => {
  const tocarNoItem = async (nome) => {
    const user = userEvent.setup();
    abrir();
    await user.click(await screen.findByRole("button", { name: nome }));
    return user;
  };

  it("tocar no item abre a escolha, que diz de onde o prato sai", async () => {
    preparar();
    await tocarNoItem(/Batata frita/);
    const janela = screen.getByRole("dialog", { name: "Batata frita acabou?" });
    expect(janela).toHaveTextContent(/do caixa, do celular do garçom e do cardápio online/);
    // O adicional do delivery ligado ao produto não acompanha o aviso, então a
    // janela não promete as escolhas.
    expect(janela).toHaveTextContent(/O combo que leva este item também para de vender\./);
    expect(janela).not.toHaveTextContent(/escolhas/);
    expect(within(janela).getByRole("button", { name: /Acabou, só hoje/ })).toHaveTextContent("Volta sozinho amanhã");
    expect(within(janela).getByRole("button", { name: /Acabou, até eu avisar/ })).toBeInTheDocument();
    expect(marcarAcabou).not.toHaveBeenCalled();
  });

  it.each([
    [/Acabou, só hoje/, true],
    [/Acabou, até eu avisar/, false],
  ])("a opção %s avisa com o prazo certo, fecha e confirma", async (opcao, soHoje) => {
    preparar();
    const user = await tocarNoItem(/Batata frita/);
    await user.click(screen.getByRole("button", { name: opcao }));
    expect(marcarAcabou).toHaveBeenCalledTimes(1);
    expect(marcarAcabou).toHaveBeenCalledWith(BATATA, { soHoje });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("Batata frita saiu da venda no caixa, no celular e no cardápio online.");
  });

  // Ajuste 2: o recado do celular fica preso por cima da lista, então precisa
  // sair da frente quando a pessoa quiser.
  it.each([
    ["que deu certo", { error: null }, "status"],
    ["que falhou", { error: { message: "Sem internet, tente de novo." } }, "alert"],
  ])("o recado do Voltou %s some ao tocar em fechar", async (_qual, resposta, papel) => {
    preparar({ products: [{ ...BATATA, acabou: aviso() }] });
    marcarVoltou.mockResolvedValue(resposta);
    const user = userEvent.setup();
    abrir();
    await user.click(await screen.findByRole("button", { name: "Voltou, Batata frita" }));
    await screen.findByRole(papel);
    await user.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByRole(papel)).not.toBeInTheDocument();
  });

  // Ajuste 2: com a lista rolada, a resposta tem de estar no item tocado.
  it("o item do prato que acabou diz Acabou no lugar da pergunta, inclusive no que veio do delivery", async () => {
    preparar({
      products: [BURGUER, { ...BATATA, acabou: aviso() }, COCA],
      items: [{ id: 7, name: "Batata frita", qty: 2 }, { id: "7", name: "Batata do site", qty: 1 }, { id: 9, name: "Coca", qty: 1 }],
    });
    abrir();
    const rotulo = (nome) => screen.getByRole("button", { name: nome }).textContent.match(/Acabou.*$/)[0];
    await screen.findByRole("button", { name: /Batata do site/ });
    expect(rotulo(/2.*Batata frita/)).toBe("Acabou");
    expect(rotulo(/Batata do site/)).toBe("Acabou");
    expect(rotulo(/1.*Coca/)).toBe("Acabou?");
  });

  it("no combo e no prato com escolha, o item diz qual parte acabou", async () => {
    preparar({
      products: [BURGUER, { ...BATATA, acabou: aviso() }, { ...COCA, acabou: aviso({ id: "a2", produto_id: 9 }) }],
      items: [
        { id: 1, name: "Combo da casa", qty: 1, combo: { comboId: "c", produtos: [{ id: 7 }], escolhas: [{ produtoId: 9 }] } },
        { id: 1, name: "X-Burguer", qty: 1, combo: { escolhas: [] } },
      ],
    });
    abrir();
    expect(await screen.findByRole("button", { name: /Combo da casa/ })).toHaveTextContent(/Acabou: Batata frita, Coca$/);
    expect(screen.getByRole("button", { name: /X-Burguer/ })).toHaveTextContent(/Acabou\?$/);
  });

  it("cancelar e Esc fecham sem avisar nada", async () => {
    preparar();
    const user = await tocarNoItem(/Batata frita/);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Batata frita/ }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(marcarAcabou).not.toHaveBeenCalled();
  });

  it("a recusa do banco aparece na janela, que continua aberta", async () => {
    preparar();
    marcarAcabou.mockResolvedValue({ error: { message: "Seu usuário não tem a permissão Cozinha." } });
    const user = await tocarNoItem(/Batata frita/);
    await user.click(screen.getByRole("button", { name: /Acabou, só hoje/ }));
    const janela = screen.getByRole("dialog");
    expect(await within(janela).findByRole("alert")).toHaveTextContent("Seu usuário não tem a permissão Cozinha.");
  });

  it("combo pergunta o que acabou, com o que ele leva", async () => {
    preparar({ items: [{ id: 1, name: "Combo da casa", qty: 1, combo: { comboId: "c", produtos: [{ id: 7 }], escolhas: [{ produtoId: 9 }] } }] });
    const user = await tocarNoItem(/Combo da casa/);
    const janela = screen.getByRole("dialog", { name: "O que acabou?" });
    expect(within(janela).getByRole("button", { name: "X-Burguer" })).toBeInTheDocument();
    expect(within(janela).getByRole("button", { name: "Coca" })).toBeInTheDocument();
    await user.click(within(janela).getByRole("button", { name: "Batata frita" }));
    await user.click(screen.getByRole("button", { name: /Acabou, só hoje/ }));
    expect(marcarAcabou).toHaveBeenCalledWith(BATATA, { soHoje: true });
  });

  it("combo que veio do delivery busca o que ele leva", async () => {
    mockSupabase.current.setTableResult("combos", { data: { item_principal_id: 1, combo_produtos: [{ produto_id: 7 }] }, error: null });
    preparar({ items: [{ id: COMBO_DELIVERY, name: "Combo do site", qty: 1 }] });
    await tocarNoItem(/Combo do site/);
    expect(await screen.findByRole("button", { name: "Batata frita" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "X-Burguer" })).toBeInTheDocument();
  });

  // Ajuste 2: falha de rede não é "sem produto no cadastro".
  it("combo do delivery sem resposta do banco: a janela diz que não carregou e tenta de novo", async () => {
    let cai = true;
    mockSupabase.current.setTableHandler("combos", () => (cai
      ? { data: null, error: { message: "TypeError: Failed to fetch" } }
      : { data: { item_principal_id: 1, combo_produtos: [{ produto_id: 7 }] }, error: null }));
    preparar({ items: [{ id: COMBO_DELIVERY, name: "Combo do site", qty: 1 }] });
    const user = await tocarNoItem(/Combo do site/);
    const janela = screen.getByRole("dialog");
    expect(await within(janela).findByRole("alert")).toHaveTextContent("Não deu para carregar o que vai neste combo. Confira a internet e tente de novo.");
    expect(janela).not.toHaveTextContent(/não está ligado a um produto/);

    await user.click(within(janela).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(janela).findByRole("alert")).toBeInTheDocument();
    cai = false;
    await user.click(within(janela).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(janela).findByRole("button", { name: "Batata frita" })).toBeInTheDocument();
    expect(within(janela).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("combo do delivery que saiu do cadastro continua com a frase de item sem produto", async () => {
    mockSupabase.current.setTableResult("combos", { data: null, error: null });
    preparar({ items: [{ id: COMBO_DELIVERY, name: "Combo do site", qty: 1 }] });
    await tocarNoItem(/Combo do site/);
    expect(await screen.findByText(/não está ligado a um produto do cadastro/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  // Ajustes 1 e 2: o pedido do delivery guarda o id e o texto do que foi
  // escolhido, e não a escolha. A janela só consegue tirar o prato inteiro, e
  // diz isso já ao abrir: entrando depois, a frase empurrava os botões no toque.
  // O adicional ("Bacon") é dos grupos próprios do delivery, sem nome de grupo.
  it.each(["Molho: Cheddar", "Bacon"])("prato do delivery com a escolha %s: a janela já abre dizendo que o aviso vale para o item inteiro", async (escolha) => {
    preparar({ items: [{ id: "7", name: "Batata frita", qty: 1, obs: [escolha] }] });
    const user = await tocarNoItem(/Batata frita/);
    const janela = screen.getByRole("dialog", { name: "Batata frita acabou?" });
    expect(janela).toHaveTextContent(
      "O aviso vale para o item inteiro. Se acabou só uma escolha dele, avise o gerente. Se for um sabor, dá também para tocar nele num pedido feito na casa.",
    );
    expect(mockSupabase.current.from).not.toHaveBeenCalledWith("grupos_escolha");
    await user.click(within(janela).getByRole("button", { name: /Acabou, só hoje/ }));
    expect(marcarAcabou).toHaveBeenCalledWith(BATATA, { soHoje: true });
  });

  it("combo com escolha que veio do delivery: a lista diz que o que o cliente escolheu não está nela", async () => {
    mockSupabase.current.setTableResult("combos", { data: { item_principal_id: 1, combo_produtos: [{ produto_id: 7 }] }, error: null });
    preparar({ items: [{ id: COMBO_DELIVERY, name: "Combo do site", qty: 1, obs: ["Bebida: Coca"] }] });
    await tocarNoItem(/Combo do site/);
    expect(await screen.findByRole("button", { name: "Batata frita" })).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "O que o cliente escolheu no delivery não aparece aqui. Se foi isso que acabou, toque nele num pedido feito na casa ou avise o gerente.",
    );
  });

  it.each([
    ["da casa com a observação digitada", { id: 7, name: "Batata frita", qty: 1, obs: ["sem sal"] }],
    ["da casa com as escolhas", { id: 7, name: "Batata frita", qty: 1, obs: ["sem sal"], combo: { escolhas: [] } }],
    ["do delivery sem escolha nem observação", { id: "7", name: "Batata frita", qty: 1, obs: [] }],
    ["lançado pela página do Wi-Fi do caixa", { id: 7, name: "Batata frita", qty: 1, obs: "sem sal" }],
  ])("no item %s, a janela não fala em item inteiro", async (_qual, item) => {
    preparar({ items: [item] });
    await tocarNoItem(/Batata frita/);
    expect(screen.getByRole("dialog", { name: "Batata frita acabou?" })).not.toHaveTextContent(/item inteiro|não aparece aqui/);
  });

  it("item sem produto no cadastro diz o que fazer", async () => {
    preparar({ items: [{ id: 999, name: "Prato antigo", qty: 1 }] });
    await tocarNoItem(/Prato antigo/);
    expect(screen.getByRole("dialog")).toHaveTextContent(/não está ligado a um produto do cadastro/);
    expect(screen.queryByRole("button", { name: /Acabou, só hoje/ })).not.toBeInTheDocument();
  });

  it("a faixa Acabou hoje mostra o que está fora, quem avisou e a hora, e o Voltou devolve num toque", async () => {
    preparar({ products: [BURGUER, { ...BATATA, acabou: aviso() }, { ...COCA, acabou: aviso({ id: "a2", produto_id: 9, acabou_por: "Caio", volta_em: null, acabou_em: "2026-01-02T15:00:00Z" }) }] });
    const user = userEvent.setup();
    abrir();
    const faixa = await screen.findByRole("region", { name: "Acabou hoje" });
    expect(faixa).toHaveTextContent(`Bea avisou às ${hora}`);
    expect(faixa).toHaveTextContent("Só hoje, volta sozinho amanhã");
    expect(faixa).toHaveTextContent("Caio avisou em 02/01, às 12:00");
    expect(faixa).toHaveTextContent("Até alguém avisar que voltou");
    await user.click(within(faixa).getByRole("button", { name: "Voltou, Batata frita" }));
    expect(marcarVoltou).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
    expect(await screen.findByRole("status")).toHaveTextContent("Batata frita voltou para a venda.");
  });

  it("o Voltou que falha avisa e o produto continua na faixa", async () => {
    preparar({ products: [{ ...BATATA, acabou: aviso() }] });
    marcarVoltou.mockResolvedValue({ error: { message: "Sem internet, tente de novo." } });
    const user = userEvent.setup();
    abrir();
    await user.click(await screen.findByRole("button", { name: "Voltou, Batata frita" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem internet, tente de novo.");
    expect(screen.getByRole("region", { name: "Acabou hoje" })).toHaveTextContent("Batata frita");
  });

  it("tocar no item que já acabou mostra quem avisou, com o Voltou", async () => {
    preparar({ products: [{ ...BATATA, acabou: aviso() }] });
    const user = await tocarNoItem(/2.*Batata frita/);
    const janela = screen.getByRole("dialog", { name: "Batata frita acabou" });
    expect(janela).toHaveTextContent(`Bea avisou às ${hora}`);
    expect(within(janela).queryByRole("button", { name: /Acabou, só hoje/ })).not.toBeInTheDocument();
    await user.click(within(janela).getByRole("button", { name: "Voltou" }));
    expect(marcarVoltou).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("produto que o dono desligou: o Voltou não promete que ele voltou à venda", async () => {
    preparar({ products: [{ ...BATATA, active: false, acabou: aviso() }] });
    const user = userEvent.setup();
    abrir();
    await user.click(await screen.findByRole("button", { name: "Voltou, Batata frita" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/continua fora da venda porque está desligado no cadastro/);
  });

  it("sem nada fora, não há faixa", async () => {
    preparar();
    abrir();
    await screen.findByRole("button", { name: /Batata frita/ });
    expect(screen.queryByRole("region", { name: "Acabou hoje" })).not.toBeInTheDocument();
  });

  it("com o banco ainda sem a migration, a cozinha é a de antes: o item aparece e não é um botão", async () => {
    preparar({ disponivel: false });
    abrir();
    // Uma vez no Total a fazer (rodada 251) e outra no cartão.
    expect(await screen.findAllByText(/Batata frita/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Batata frita/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Acabou?")).not.toBeInTheDocument();
  });
});

// Ajuste 2: no celular a tela inteira rola, e quem toca num item no meio da
// lista não vê o topo. O jsdom não desenha, então a conferência é no estilo; a
// de verdade foi por imagem, em 390 x 844 com a lista rolada.
describe("onde o recado do Acabou aparece", () => {
  it("fica preso na tela, acima da barra de abas do celular", () => {
    const css = readFileSync(resolve(process.cwd(), "src/features/cozinha/componentes/RecadoDaCozinha.css"), "utf8");
    const regra = css.match(/^\.recado-cozinha \{([^}]*)\}/m)?.[1] ?? "";
    expect(regra).toMatch(/position: fixed;/);
    expect(regra).toMatch(/bottom: calc\(var\(--tap-min\) \+ env\(safe-area-inset-bottom, 0px\)/);
  });
});
