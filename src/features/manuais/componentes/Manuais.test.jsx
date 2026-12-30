// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { PERMISSION_KEYS, getPermissions, mesclarPermissoes } from "@/constants/roles";
import Manuais from "./Manuais";
import ArtigoDoManual from "./ArtigoDoManual";
import { MANUAIS_DO_SISTEMA } from "../regras/manuaisDoSistema";
import { manuaisDaPessoa } from "../regras/cargosDoManual";
import { MANUAIS as FISCAL } from "../conteudo/fiscal";

// Os ids são os de artigos de verdade (rodada 341): é pelo id que o mapa dos cargos diz quem
// lê, e um id que não está nele só aparece para o administrador.

const ABRIR = {
  id: "caixa-abrir",
  area: "caixa",
  titulo: "Como abrir o caixa",
  resumo: "O primeiro passo do dia, antes da primeira venda.",
  modulo: null,
  tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
  secoes: [
    {
      titulo: "Abrindo o caixa",
      passos: ["Entre na “Frente de Caixa”.", "Toque em “Abrir caixa”.", "Digite o troco que está na gaveta."],
      dica: "Conte as moedas antes de digitar o troco.",
    },
    { titulo: "Conferindo", passos: ["Veja o valor no topo da tela."] },
  ],
};

const FECHAR = {
  id: "caixa-fechar",
  area: "caixa",
  titulo: "Como fechar o caixa",
  resumo: "No fim do dia, para conferir a gaveta.",
  modulo: null,
  tela: null,
  secoes: [{ titulo: "Fechando", passos: ["Toque em “Fechar caixa”."] }],
};

const ENTRADA = {
  id: "estoque-dar-entrada",
  area: "estoque",
  titulo: "Entrada de mercadoria",
  resumo: "Quando a compra chega do fornecedor.",
  modulo: "estoque",
  tela: { rotulo: "Estoque", rota: "/app/estoque" },
  secoes: [{ titulo: "Registrando", passos: ["Escolha o produto."] }],
};

const SITE = {
  id: "delivery-atender-os-pedidos",
  area: "delivery",
  titulo: "Pedidos do site",
  resumo: "Como aceitar os pedidos que chegam pelo site.",
  modulo: "delivery",
  tela: null,
  secoes: [{ titulo: "Aceitando", passos: ["Toque no pedido."] }],
};

// Sem módulo, mas a tela é de um módulo do plano (financeiro).
const CONTAS = {
  id: "financeiro-lancar-uma-conta",
  area: "financeiro",
  titulo: "Lançar uma conta",
  resumo: "Para a conta de luz não passar do dia.",
  modulo: null,
  tela: { rotulo: "Financeiro", rota: "/app/financeiro" },
  secoes: [{ titulo: "Lançando", passos: ["Escolha a data."] }],
};

// Fora da ordem das áreas de propósito: quem ordena é a página.
const LISTA = [SITE, ENTRADA, ABRIR, FECHAR];

function Gestao() {
  const { state } = useLocation();
  return <p>{`Gestão na seção ${state?.secao ?? "nenhuma"}`}</p>;
}

function renderizar(props = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/app/manuais" element={<Manuais manuais={LISTA} {...props} />} />
      <Route path="/app/pdv" element={<p>Tela da Frente de Caixa</p>} />
      <Route path="/app/admin" element={<Gestao />} />
    </Routes>,
    { route: "/app/manuais" },
  );
}

/** Quem lê, com o acesso de fábrica do cargo e o ajuste da pessoa. */
const quem = (role, ajuste = {}) => ({ id: 3, name: "Bia", username: "bia", role, permissions: mesclarPermissoes(getPermissions(role), ajuste, role) });
const titulos = () => screen.queryAllByRole("article").map((a) => within(a).getByRole("button").textContent);

const busca = () => screen.getByRole("searchbox", { name: "Buscar nos manuais" });

beforeEach(() => {
  setAppMock();
});

describe("Manuais, o índice do blog", () => {
  it("mostra o título, a apresentação, a busca e os artigos agrupados por assunto", () => {
    renderizar();

    expect(screen.getByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
    expect(screen.getByText(/passo a passo de cada tela do sistema/i)).toBeInTheDocument();
    expect(busca()).toHaveAttribute("placeholder", "Buscar nos manuais");

    // Os assuntos são os títulos das seções, na ordem das áreas.
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent))
      .toEqual(["Caixa", "Estoque e compras", "Delivery"]);

    const caixa = screen.getByRole("region", { name: "Caixa" });
    const cartoes = within(caixa).getAllByRole("article");
    expect(cartoes).toHaveLength(2);
    const primeiro = cartoes[0];
    expect(within(primeiro).getByRole("button", { name: "Como abrir o caixa" })).toBeInTheDocument();
    expect(within(primeiro).getByText("Caixa")).toBeInTheDocument();
    expect(within(primeiro).getByText("O primeiro passo do dia, antes da primeira venda.")).toBeInTheDocument();
    expect(within(primeiro).getByText("1 min de leitura")).toBeInTheDocument();
    expect(within(cartoes[1]).getByRole("button", { name: "Como fechar o caixa" })).toBeInTheDocument();
  });

  it("não tem fileira de filtros por categoria: o assunto é o título da seção", () => {
    renderizar();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Caixa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Estoque e compras" })).not.toBeInTheDocument();
  });
});

describe("Manuais, a busca", () => {
  it("acha pelo título, sem acento e sem diferenciar maiúscula, e esconde o resto", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.type(busca(), "MERCADÓRIA");

    expect(screen.getByRole("button", { name: "Entrada de mercadoria" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Como abrir o caixa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Caixa" })).not.toBeInTheDocument();
    expect(screen.getByText("1 manual encontrado")).toBeInTheDocument();
  });

  it("acha pelo texto dos passos", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.type(busca(), "troco gaveta");

    expect(screen.getByRole("button", { name: "Como abrir o caixa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Como fechar o caixa" })).not.toBeInTheDocument();
  });

  it("limpar a busca mostra todos de novo", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.type(busca(), "caixa");
    await user.click(screen.getByRole("button", { name: "Limpar busca" }));

    expect(busca()).toHaveValue("");
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });

  it("sem resultado, diz o que fazer e oferece limpar a busca", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.type(busca(), "xilofone");

    const aviso = screen.getByRole("status");
    expect(aviso).toHaveTextContent("Nenhum manual com “xilofone”. Confira a palavra ou limpe a busca.");
    expect(screen.queryAllByRole("article")).toHaveLength(0);

    await user.click(within(aviso).getByRole("button", { name: "Limpar busca" }));
    expect(busca()).toHaveValue("");
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });
});

describe("Manuais, o artigo", () => {
  it("abre com o assunto, o título, o resumo, as seções, os passos numerados e a dica", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));

    const titulo = screen.getByRole("heading", { level: 1, name: "Como abrir o caixa" });
    expect(titulo).toHaveFocus();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByText("Caixa")).toBeInTheDocument();
    expect(screen.getByText("O primeiro passo do dia, antes da primeira venda.")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent))
      .toEqual(["Abrindo o caixa", "Conferindo"]);

    const [passos] = screen.getAllByRole("list");
    expect(passos.tagName).toBe("OL");
    const itens = within(passos).getAllByRole("listitem");
    expect(itens.map((li) => li.textContent)).toEqual(ABRIR.secoes[0].passos);

    // O rótulo de tela aparece destacado, com as aspas no lugar.
    const rotulo = within(itens[1]).getByText("“Abrir caixa”");
    expect(rotulo.tagName).toBe("STRONG");

    expect(screen.getByRole("note")).toHaveTextContent("Conte as moedas antes de digitar o troco.");
    expect(screen.getAllByRole("note")).toHaveLength(1);
  });

  it("“Voltar aos manuais” volta ao índice com a busca do jeito que estava", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.type(busca(), "caixa");
    await user.click(screen.getByRole("button", { name: "Como fechar o caixa" }));
    await user.click(screen.getByRole("button", { name: "Voltar aos manuais" }));

    expect(busca()).toHaveValue("caixa");
    expect(screen.getByRole("button", { name: "Como fechar o caixa" })).toHaveFocus();
  });

  // Ajuste 1 da revisão: o foco volta ao cartão uma vez só. Antes, o cartão lido
  // puxava o foco toda vez que a busca o escondia e ele voltava, e o resto do
  // que a pessoa digitava caía no cartão.
  it("depois de voltar, buscar de novo não tira o foco do campo", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));
    await user.click(screen.getByRole("button", { name: "Voltar aos manuais" }));
    expect(screen.getByRole("button", { name: "Como abrir o caixa" })).toHaveFocus();

    // "entx" esconde o cartão; apagar letra por letra o traz de volta.
    await user.type(busca(), "entx");
    expect(screen.queryByRole("button", { name: "Como abrir o caixa" })).not.toBeInTheDocument();
    await user.keyboard("{Backspace}{Backspace}{Backspace}{Backspace}caixa");

    expect(busca()).toHaveFocus();
    expect(busca()).toHaveValue("caixa");
    expect(screen.getByRole("button", { name: "Como abrir o caixa" })).toBeInTheDocument();
  });

  it("“Limpar busca” devolve o foco ao campo, e não ao cartão lido", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));
    await user.click(screen.getByRole("button", { name: "Voltar aos manuais" }));

    // O botão de dentro do quadro de busca sem resultado.
    await user.type(busca(), "xilofone");
    await user.click(within(screen.getByRole("status")).getByRole("button", { name: "Limpar busca" }));
    expect(busca()).toHaveFocus();
    await user.keyboard("fechar");
    expect(busca()).toHaveValue("fechar");

    // O botão de dentro do campo.
    await user.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(busca()).toHaveFocus();
    await user.keyboard("troco");
    expect(busca()).toHaveValue("troco");
  });

  it("o botão de ir para a tela leva à tela do artigo", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: { id: 1, name: "Dona", username: "dona", role: "admin", permissions: { configuracoes: true, pdv: true } } });
    renderizar();

    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));
    await user.click(screen.getByRole("button", { name: "Ir para Frente de Caixa" }));

    expect(await screen.findByText("Tela da Frente de Caixa")).toBeInTheDocument();
  });

  // Rodada 341: os manuais têm endereço próprio, fora da Gestão. "Ir para" uma seção dela
  // leva à Gestão e diz qual seção abrir (AdminView.test.jsx prova o outro lado).
  it("o artigo de uma seção da Gestão leva à Gestão já nessa seção", async () => {
    const user = userEvent.setup();
    const FICHA = {
      id: "estoque-ficha-tecnica", area: "estoque", titulo: "Ficha técnica", resumo: "O custo de cada prato.", modulo: null,
      tela: { rotulo: "Ficha Técnica", rota: "/app/admin", secao: "fichas" },
      secoes: [{ titulo: "Montando", passos: ["Escolha o prato."] }],
    };
    setAppMock({ currentUser: { id: 1, name: "Dona", username: "dona", role: "admin", permissions: { configuracoes: true } } });
    renderizar({ manuais: [FICHA] });

    await user.click(screen.getByRole("button", { name: "Ficha técnica" }));
    await user.click(screen.getByRole("button", { name: "Ir para Ficha Técnica" }));
    expect(await screen.findByText("Gestão na seção fichas")).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: sem a permissão, a rota protegida mandava a pessoa
  // calada para outra tela.
  it("sem a permissão da tela, no lugar do botão diz a quem pedir", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: { id: 2, name: "Gerente", username: "gerente", role: "gerente", permissions: { configuracoes: true } } });
    renderizar();

    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));

    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
    expect(screen.getByText(
      "Você ainda não tem acesso à tela Frente de Caixa. Peça a quem cuida das permissões para liberar esta tela.",
    )).toBeInTheDocument();
    expect(screen.queryByText("Agora é só abrir a tela e seguir os passos.")).not.toBeInTheDocument();
  });

  // Rodada 280: a Gestão abre também para o Gerente (Financeiro e Relatórios),
  // e as seções que gravam nos cadastros pedem Configurações. O artigo de uma
  // dessas seções não pode oferecer a ele um botão que volta à grade sem ela.
  it("o artigo de uma seção da Gestão que a pessoa não vê diz a quem pedir, no lugar do botão", async () => {
    const user = userEvent.setup();
    const FICHA = {
      id: "estoque-ficha-tecnica", area: "estoque", titulo: "Ficha técnica", resumo: "O custo de cada prato.", modulo: null,
      tela: { rotulo: "Ficha Técnica", rota: "/app/admin", secao: "fichas" },
      secoes: [{ titulo: "Montando", passos: ["Escolha o prato."] }],
    };
    setAppMock({ currentUser: { id: 2, name: "Gerente", username: "gerente", role: "gerente", permissions: { financeiro: true, relatorio: true } } });
    renderizar({ manuais: [FICHA] });

    await user.click(screen.getByRole("button", { name: "Ficha técnica" }));

    expect(screen.queryByRole("button", { name: "Ir para Ficha Técnica" })).not.toBeInTheDocument();
    expect(screen.getByText(
      "Você ainda não tem acesso à tela Ficha Técnica. Peça a quem cuida das permissões para liberar esta tela.",
    )).toBeInTheDocument();
  });

  // Integração da rodada 318: o rodapé mandava o Caixa pedir uma permissão que ele não
  // pode mais ter, e dizia que ele não abria o Delivery, que abre pelo cargo dele.
  it("a tela que o cargo não pode ter não manda pedir permissão, e o Delivery do Caixa tem o botão", async () => {
    const user = userEvent.setup();
    const CARDAPIO = { ...ABRIR, id: "cardapio-cadastrar-produto", titulo: "Cadastrar um produto", tela: { rotulo: "Cadastro Produtos", rota: "/app/produtos" } };
    const DELIVERY = { ...ABRIR, id: "delivery-atender-os-pedidos", titulo: "Aceitar um pedido", tela: { rotulo: "Delivery", rota: "/app/delivery" } };
    setAppMock({ currentUser: { id: 3, name: "Bia", username: "bia", role: "caixa", permissions: { pdv: true, relatorio: true, produtos: false } } });
    // Desde a rodada 341 o Caixa nem recebe o manual do cardápio. O rodapé continua certo se
    // um dia um artigo dele terminar numa tela da gerência.
    const { unmount } = renderWithProviders(<ArtigoDoManual artigo={CARDAPIO} onVoltar={() => {}} />);
    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
    expect(screen.getByText("A tela Cadastro Produtos não é do seu cargo. Se precisar de algo dela, fale com a gerência.")).toBeInTheDocument();
    expect(screen.queryByText(/quem cuida das permissões/)).not.toBeInTheDocument();

    unmount();
    renderizar({ manuais: [CARDAPIO, DELIVERY] });
    expect(titulos()).toEqual(["Aceitar um pedido"]);
    await user.click(screen.getByRole("button", { name: "Aceitar um pedido" }));
    expect(screen.getByRole("button", { name: "Ir para Delivery" })).toBeInTheDocument();
  });

  // Rodada 319: Configurações e Financeiro são só da gerência. O rodapé dos manuais de
  // verdade, um por um, também dos que o Caixa não recebe desde a rodada 341: ele nunca
  // manda pedir o que ninguém consegue ligar.
  it("o Caixa com Relatórios lê, em cada manual, o botão ou que a tela não é do cargo dele, e nunca que falta liberar", async () => {
    const tudo = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
    const rodapes = {};
    for (const artigo of MANUAIS_DO_SISTEMA.filter((a) => a.tela)) {
      setAppMock({ currentUser: quem("caixa", tudo) });
      const { unmount } = renderWithProviders(<ArtigoDoManual artigo={artigo} onVoltar={() => {}} />);
      const texto = document.querySelector(".manual-artigo__rodape").textContent;
      expect(texto, artigo.id).not.toMatch(/quem cuida das permissões/);
      (rodapes[artigo.tela.rotulo] ??= new Set()).add(/não é do seu cargo/.test(texto) ? "não é do cargo" : /^Agora é só abrir/.test(texto) ? "botão" : texto);
      unmount();
    }
    const com = (rodape) => Object.keys(rodapes).filter((rotulo) => [...rodapes[rotulo]].join() === rodape).sort();
    expect(com("botão")).toEqual(["Clientes", "Cozinha", "Delivery", "Estoque", "Frente de Caixa", "Notas Emitidas", "Painel", "Relatório"]);
    expect(com("não é do cargo")).toEqual([
      "Cadastro Produtos", "Compras", "Configuração Fiscal", "Configurações", "Feedbacks", "Ficha Técnica", "Financeiro", "Fornecedores", "Impostos", "Notas de Entrada",
    ]);
  });

  // Ajuste 1 da revisão da rodada 280: o artigo dos impostos levava à Gestão sem
  // dizer a seção, e o Gerente, que agora abre a Gestão, recebia "Ir para Gestão"
  // e voltava à grade sem Impostos. O artigo de verdade, e não um de mentira.
  it("o artigo dos impostos não oferece ao Gerente a Gestão sem Impostos", async () => {
    const user = userEvent.setup();
    const IMPOSTOS = FISCAL.find((a) => a.id === "fiscal-impostos-dos-produtos");
    setAppMock({ currentUser: { id: 2, name: "Gerente", username: "gerente", role: "gerente", permissions: { pdv: true, financeiro: true, relatorio: true } } });
    renderizar({ manuais: [IMPOSTOS] });

    await user.click(screen.getByRole("button", { name: IMPOSTOS.titulo }));

    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
    expect(screen.getByText(
      "Você ainda não tem acesso à tela Impostos. Peça a quem cuida das permissões para liberar esta tela.",
    )).toBeInTheDocument();
  });

  it("com Configurações, o artigo dos impostos abre a seção Impostos", async () => {
    const user = userEvent.setup();
    const IMPOSTOS = FISCAL.find((a) => a.id === "fiscal-impostos-dos-produtos");
    setAppMock({ currentUser: { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { configuracoes: true } } });
    renderizar({ manuais: [IMPOSTOS] });

    await user.click(screen.getByRole("button", { name: IMPOSTOS.titulo }));
    await user.click(screen.getByRole("button", { name: "Ir para Impostos" }));

    expect(await screen.findByText("Gestão na seção impostos")).toBeInTheDocument();
  });

  it("artigo sem tela não tem botão de ir para a tela", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: "Como fechar o caixa" }));

    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
  });
});

describe("Manuais, o plano do estabelecimento", () => {
  it("artigo de módulo fora do plano não aparece, nem na busca", async () => {
    const user = userEvent.setup();
    setAppMock({ moduloHabilitado: (modulo) => modulo === "estoque" });
    renderizar();

    expect(screen.queryByRole("button", { name: "Pedidos do site" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Delivery" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrada de mercadoria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Como abrir o caixa" })).toBeInTheDocument();

    await user.type(busca(), "pedidos site");
    expect(screen.getByRole("status")).toHaveTextContent("Nenhum manual com “pedidos site”");
  });

  // Ajuste 2 da revisão: o artigo sem módulo aparece sempre, como no contrato
  // com as rodadas 227 e 228. Quando a tela dele não está no plano, o fim do
  // artigo diz isso no lugar do "Ir para", que cairia no aviso de plano.
  it("artigo sem módulo cuja tela está fora do plano aparece, e diz que a tela não está no plano", async () => {
    const user = userEvent.setup();
    setAppMock({
      moduloHabilitado: () => false,
      currentUser: { id: 1, name: "Dona", username: "dona", role: "admin", permissions: { configuracoes: true, financeiro: true } },
    });
    renderizar({ manuais: [ABRIR, CONTAS] });

    expect(screen.getByRole("button", { name: "Como abrir o caixa" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Lançar uma conta" }));

    expect(screen.getByRole("heading", { level: 1, name: "Lançar uma conta" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
    expect(screen.getByText("A tela Financeiro não está no plano atual do estabelecimento.")).toBeInTheDocument();
    expect(screen.queryByText("Agora é só abrir a tela e seguir os passos.")).not.toBeInTheDocument();
  });

  it("com a tela fora do plano, não manda pedir permissão: a permissão não abriria a tela", async () => {
    const user = userEvent.setup();
    setAppMock({
      moduloHabilitado: () => false,
      currentUser: { id: 2, name: "Gerente", username: "gerente", role: "gerente", permissions: { configuracoes: true } },
    });
    renderizar({ manuais: [CONTAS] });

    await user.click(screen.getByRole("button", { name: "Lançar uma conta" }));

    expect(screen.getByText("A tela Financeiro não está no plano atual do estabelecimento.")).toBeInTheDocument();
    expect(screen.queryByText(/Peça a quem cuida das permissões/)).not.toBeInTheDocument();
  });

  // Ajuste 2 da revisão: no app, `moduloHabilitado` tem a mesma identidade a
  // vida toda (useFuncaoEstavel) e a lista é constante; o filtro tem de seguir
  // o resultado da função, e não a identidade dela.
  it("o plano muda com a página aberta: o artigo que saiu some e o índice volta", async () => {
    const user = userEvent.setup();
    let modulos = ["estoque", "delivery"];
    const moduloHabilitado = (modulo) => modulos.includes(modulo);
    const tela = () => (
      <MemoryRouter initialEntries={["/app/manuais"]}>
        <Manuais manuais={LISTA} />
      </MemoryRouter>
    );
    setAppMock({ moduloHabilitado, tenant: { modulosDisponiveis: modulos } });
    const { rerender } = render(tela());

    await user.click(screen.getByRole("button", { name: "Entrada de mercadoria" }));
    expect(screen.getByRole("heading", { level: 1, name: "Entrada de mercadoria" })).toBeInTheDocument();

    modulos = ["delivery"];
    setAppMock({ moduloHabilitado, tenant: { modulosDisponiveis: modulos } });
    rerender(tela());

    expect(screen.queryByRole("heading", { level: 1, name: "Entrada de mercadoria" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrada de mercadoria" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pedidos do site" })).toBeInTheDocument();
  });

  it("não esconde do administrador o manual da tela que ele não tem ligada: ele treina a equipe", () => {
    setAppMock({ currentUser: { id: 1, name: "Dona", username: "dona", role: "admin", permissions: { configuracoes: true } } });
    renderizar();

    expect(screen.getByRole("button", { name: "Entrada de mercadoria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pedidos do site" })).toBeInTheDocument();
  });
});

describe("Manuais, sem manual nenhum", () => {
  it("diz que estão sendo escritos e não mostra a busca", () => {
    renderizar({ manuais: [] });

    expect(screen.getByRole("status")).toHaveTextContent("Os manuais estão sendo escritos. Em breve eles aparecem aqui.");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("com todos fora do plano, também", () => {
    setAppMock({ moduloHabilitado: () => false });
    renderizar({ manuais: [ENTRADA, SITE] });

    expect(screen.getByRole("status")).toHaveTextContent("Os manuais estão sendo escritos.");
  });
});

/*
 * Rodada 341, pedido do dono de 2026-12-30: "Os manuais devem ser por cargo", "O garçom não
 * pode ver manuais de caixa", "E vice e versa". A regra está em cargosDoManual.test.js; aqui,
 * a tela com os manuais de verdade.
 */
describe("Manuais, cada cargo só com os dele", () => {
  const deVerdade = (currentUser) => {
    setAppMock({ currentUser });
    return renderizar({ manuais: MANUAIS_DO_SISTEMA });
  };
  const assuntos = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

  it("o garçom vê três assuntos, o trabalho dele primeiro, e nenhum é o Caixa nem as Vendas", () => {
    deVerdade(quem("garcom"));
    expect(assuntos()).toEqual(["No celular", "Cozinha", "Configurações e assinatura"]);
    expect(titulos()).toHaveLength(10);
    expect(titulos()).toContain("Lançar um pedido pelo celular");
    expect(titulos()).not.toContain("Vender no balcão pelo celular");
  });

  it("o caixa vê o Caixa e as Vendas, e do celular só a venda de balcão", () => {
    deVerdade(quem("caixa"));
    expect(assuntos()).toEqual(["Caixa", "Vendas e comandas", "Cozinha", "Relatórios e Painel", "Financeiro e clientes", "Configurações e assinatura", "Delivery", "No celular"]);
    const celular = within(screen.getByRole("region", { name: "No celular" })).getAllByRole("article");
    expect(celular).toHaveLength(1);
    expect(celular[0]).toHaveTextContent("Vender no balcão pelo celular");
  });

  it("a busca do garçom não acha o manual do caixa nem conta com ele", async () => {
    const user = userEvent.setup();
    deVerdade(quem("garcom"));
    await user.type(busca(), "sangria");
    expect(screen.getByRole("status")).toHaveTextContent("Nenhum manual com “sangria”");
    await user.clear(busca());
    await user.type(busca(), "caixa fechado verificar");
    expect(screen.getByText("1 manual encontrado")).toBeInTheDocument();
    expect(titulos()).toEqual(["Quando o celular fica sem internet ou o caixa está fechado"]);
  });

  it("a apresentação fala das telas da pessoa, e só para a gerência fala em treinar a equipe", () => {
    for (const [role, treina] of [["garcom", false], ["caixa", false], ["gerente", true], ["admin", true]]) {
      const { unmount } = deVerdade(quem(role));
      expect(Boolean(screen.queryByText(/treinar a equipe/)), role).toBe(treina);
      expect(Boolean(screen.queryByText("O passo a passo das telas que você usa, para aprender sem pressa.")), role).toBe(!treina);
      unmount();
    }
  });

  it("a seção que é da gerência não aparece no artigo do caixa, e o tempo de leitura é o do que ele vê", async () => {
    const user = userEvent.setup();
    const TITULO = "Receber pedidos agendados com a loja fechada";
    const ler = async (role) => {
      const { unmount } = deVerdade(quem(role));
      await user.click(screen.getByRole("button", { name: TITULO }));
      const lido = { secoes: assuntos(), minutos: Number(/(\d+) min de leitura/.exec(document.body.textContent)[1]) };
      unmount();
      return lido;
    };
    const caixa = await ler("caixa");
    const gerente = await ler("gerente");
    expect(caixa.secoes).toEqual(["O que o cliente vê", "Na hora de preparar"]);
    expect(gerente.secoes).toHaveLength(5);
    expect(caixa.minutos).toBeLessThan(gerente.minutos);
  });

  it("o acesso ligado traz o manual da tela, e desligado o leva", () => {
    const { unmount } = deVerdade(quem("caixa"));
    expect(titulos()).not.toContain("Dar entrada de mercadoria no estoque");
    unmount();
    deVerdade(quem("caixa", { estoque: true }));
    expect(titulos()).toContain("Dar entrada de mercadoria no estoque");
  });

  it("todo manual que o caixa e o garçom recebem termina numa tela que eles abrem", () => {
    const tudo = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
    for (const pessoa of [quem("garcom"), quem("garcom", tudo), quem("caixa"), quem("caixa", tudo)]) {
      for (const artigo of manuaisDaPessoa(MANUAIS_DO_SISTEMA, pessoa).filter((a) => a.tela)) {
        setAppMock({ currentUser: pessoa });
        const { unmount } = renderWithProviders(<ArtigoDoManual artigo={artigo} onVoltar={() => {}} />);
        const texto = document.querySelector(".manual-artigo__rodape").textContent;
        // O Relatório do caixa de fábrica abre pelo cadeado do menu, com a senha de um gerente.
        const comSenha = artigo.tela.rota === "/app/relatorio" && !pessoa.permissions.relatorio;
        expect(texto, `${pessoa.role}: ${artigo.id}`).toMatch(comSenha ? /peça a senha de um gerente ou administrador/ : /^Agora é só abrir/);
        unmount();
      }
    }
  });
});

describe("Manuais, a pessoa muda com a página aberta (rodada 341)", () => {
  const tela = () => (
    <MemoryRouter initialEntries={["/app/manuais"]}>
      <Manuais />
    </MemoryRouter>
  );

  it("o gerente que vira garçom com um manual de caixa aberto cai na lista dele", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: quem("gerente") });
    const { rerender } = render(tela());
    await user.click(screen.getByRole("button", { name: "Abrir o caixa" }));
    expect(screen.getByRole("heading", { level: 1, name: "Abrir o caixa" })).toBeInTheDocument();

    setAppMock({ currentUser: quem("garcom") });
    rerender(tela());
    expect(screen.queryByText("Abrir o caixa")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
    expect(titulos()).toHaveLength(10);
  });

  it("o caixa que vira garçom também, e o contrário", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: quem("garcom") });
    const { rerender } = render(tela());
    await user.click(screen.getByRole("button", { name: "Lançar um pedido pelo celular" }));
    setAppMock({ currentUser: quem("caixa") });
    rerender(tela());
    expect(screen.queryByText("Lançar um pedido pelo celular")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Abrir o caixa" }));
    setAppMock({ currentUser: quem("garcom") });
    rerender(tela());
    expect(screen.queryByText("Abrir o caixa")).not.toBeInTheDocument();
  });

  it("o artigo que os dois leem continua aberto, com as seções do cargo novo", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: quem("gerente") });
    const { rerender } = render(tela());
    await user.click(screen.getByRole("button", { name: "Atender os pedidos do delivery" }));
    expect(screen.getByRole("heading", { level: 2, name: "Cancelar um pedido" })).toBeInTheDocument();
    setAppMock({ currentUser: quem("caixa") });
    rerender(tela());
    expect(screen.getByRole("heading", { level: 1, name: "Atender os pedidos do delivery" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Cancelar um pedido" })).not.toBeInTheDocument();
  });
});

describe("Manuais, por onde se volta", () => {
  it("no computador o índice não tem Voltar: o menu está ao lado", () => {
    renderizar();
    expect(screen.queryByRole("button", { name: /^Voltar/ })).not.toBeInTheDocument();
  });

  it("no artigo só há um jeito de voltar, para os manuais", async () => {
    const user = userEvent.setup();
    renderizar({ cabecalho: <button type="button">Voltar</button> });

    expect(screen.getByRole("button", { name: "Voltar" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));

    expect(screen.getAllByRole("button", { name: /^Voltar/ }).map((b) => b.textContent)).toEqual(["Voltar aos manuais"]);
  });
});
