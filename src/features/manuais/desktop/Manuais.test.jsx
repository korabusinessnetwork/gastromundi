// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { PERMISSION_KEYS, mesclarPermissoes } from "@/constants/roles";
import Manuais from "./Manuais";
import ArtigoDoManual from "./ArtigoDoManual";
import { MANUAIS_DO_SISTEMA } from "../regras/manuaisDoSistema";
import { MANUAIS as FISCAL } from "../conteudo/fiscal";

const ABRIR = {
  id: "abrir-o-caixa",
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
  id: "fechar-o-caixa",
  area: "caixa",
  titulo: "Como fechar o caixa",
  resumo: "No fim do dia, para conferir a gaveta.",
  modulo: null,
  tela: null,
  secoes: [{ titulo: "Fechando", passos: ["Toque em “Fechar caixa”."] }],
};

const ENTRADA = {
  id: "entrada-de-mercadoria",
  area: "estoque",
  titulo: "Entrada de mercadoria",
  resumo: "Quando a compra chega do fornecedor.",
  modulo: "estoque",
  tela: { rotulo: "Estoque", rota: "/app/estoque" },
  secoes: [{ titulo: "Registrando", passos: ["Escolha o produto."] }],
};

const SITE = {
  id: "pedidos-do-site",
  area: "delivery",
  titulo: "Pedidos do site",
  resumo: "Como aceitar os pedidos que chegam pelo site.",
  modulo: "delivery",
  tela: null,
  secoes: [{ titulo: "Aceitando", passos: ["Toque no pedido."] }],
};

// Sem módulo, mas a tela é de um módulo do plano (financeiro).
const CONTAS = {
  id: "contas",
  area: "financeiro",
  titulo: "Lançar uma conta",
  resumo: "Para a conta de luz não passar do dia.",
  modulo: null,
  tela: { rotulo: "Financeiro", rota: "/app/financeiro" },
  secoes: [{ titulo: "Lançando", passos: ["Escolha a data."] }],
};

// Fora da ordem das áreas de propósito: quem ordena é a página.
const LISTA = [SITE, ENTRADA, ABRIR, FECHAR];

function renderizar(props = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/app/admin" element={<Manuais manuais={LISTA} {...props} />} />
      <Route path="/app/pdv" element={<p>Tela da Frente de Caixa</p>} />
    </Routes>,
    { route: "/app/admin" },
  );
}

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

  // Integração (revisão de segurança da rodada 226, A-1): o manual mora dentro
  // da Gestão. "Ir para" uma seção da Gestão não navega para /app/admin, onde a
  // pessoa já está (o botão não fazia nada): abre a seção certa na própria Gestão.
  it("o artigo de uma seção da Gestão abre essa seção, e não navega para onde já está", async () => {
    const user = userEvent.setup();
    const FICHA = {
      id: "ficha-tecnica", area: "estoque", titulo: "Ficha técnica", resumo: "O custo de cada prato.", modulo: null,
      tela: { rotulo: "Ficha Técnica", rota: "/app/admin", secao: "fichas" },
      secoes: [{ titulo: "Montando", passos: ["Escolha o prato."] }],
    };
    const onAbrirSecao = vi.fn();
    setAppMock({ currentUser: { id: 1, name: "Dona", username: "dona", role: "admin", permissions: { configuracoes: true } } });
    renderizar({ manuais: [FICHA], onAbrirSecao });

    await user.click(screen.getByRole("button", { name: "Ficha técnica" }));
    await user.click(screen.getByRole("button", { name: "Ir para Ficha Técnica" }));
    expect(onAbrirSecao).toHaveBeenCalledWith("fichas");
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
      id: "ficha-tecnica", area: "estoque", titulo: "Ficha técnica", resumo: "O custo de cada prato.", modulo: null,
      tela: { rotulo: "Ficha Técnica", rota: "/app/admin", secao: "fichas" },
      secoes: [{ titulo: "Montando", passos: ["Escolha o prato."] }],
    };
    setAppMock({ currentUser: { id: 2, name: "Gerente", username: "gerente", role: "gerente", permissions: { financeiro: true, relatorio: true } } });
    renderizar({ manuais: [FICHA], onAbrirSecao: vi.fn() });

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
    const CARDAPIO = { ...ABRIR, id: "cadastrar-produto", titulo: "Cadastrar um produto", tela: { rotulo: "Cadastro Produtos", rota: "/app/produtos" } };
    const DELIVERY = { ...ABRIR, id: "pedido-do-delivery", titulo: "Aceitar um pedido", tela: { rotulo: "Delivery", rota: "/app/delivery" } };
    setAppMock({ currentUser: { id: 3, name: "Bia", username: "bia", role: "caixa", permissions: { pdv: true, relatorio: true, produtos: false } } });
    renderizar({ manuais: [CARDAPIO, DELIVERY] });

    await user.click(screen.getByRole("button", { name: "Cadastrar um produto" }));
    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
    expect(screen.getByText("A tela Cadastro Produtos não é do seu cargo. Se precisar de algo dela, fale com a gerência.")).toBeInTheDocument();
    expect(screen.queryByText(/quem cuida das permissões/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Voltar aos manuais" }));
    await user.click(screen.getByRole("button", { name: "Aceitar um pedido" }));
    expect(screen.getByRole("button", { name: "Ir para Delivery" })).toBeInTheDocument();
  });

  // Rodada 319: Configurações e Financeiro são só da gerência, e quem lê manual com o
  // cargo de Caixa é o que tem Relatórios, que abre a Gestão. O rodapé dos manuais de
  // verdade, um por um: ele nunca manda pedir o que ninguém consegue ligar para ele.
  it("o Caixa com Relatórios lê, em cada manual, o botão ou que a tela não é do cargo dele, e nunca que falta liberar", async () => {
    const quem = { id: 3, name: "Bia", username: "bia", role: "caixa" };
    const tudo = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
    const rodapes = {};
    for (const artigo of MANUAIS_DO_SISTEMA.filter((a) => a.tela)) {
      setAppMock({ currentUser: { ...quem, permissions: mesclarPermissoes(tudo, null, "caixa") } });
      const { unmount } = renderWithProviders(<ArtigoDoManual artigo={artigo} onVoltar={() => {}} onAbrirSecao={() => {}} />);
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
    renderizar({ manuais: [IMPOSTOS], onAbrirSecao: vi.fn() });

    await user.click(screen.getByRole("button", { name: IMPOSTOS.titulo }));

    expect(screen.queryByRole("button", { name: /^Ir para/ })).not.toBeInTheDocument();
    expect(screen.getByText(
      "Você ainda não tem acesso à tela Impostos. Peça a quem cuida das permissões para liberar esta tela.",
    )).toBeInTheDocument();
  });

  it("com Configurações, o artigo dos impostos abre a seção Impostos", async () => {
    const user = userEvent.setup();
    const IMPOSTOS = FISCAL.find((a) => a.id === "fiscal-impostos-dos-produtos");
    const onAbrirSecao = vi.fn();
    setAppMock({ currentUser: { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { configuracoes: true } } });
    renderizar({ manuais: [IMPOSTOS], onAbrirSecao });

    await user.click(screen.getByRole("button", { name: IMPOSTOS.titulo }));
    await user.click(screen.getByRole("button", { name: "Ir para Impostos" }));

    expect(onAbrirSecao).toHaveBeenCalledWith("impostos");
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
      <MemoryRouter initialEntries={["/app/admin"]}>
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

  it("não filtra pela permissão de quem lê: quem abre a Gestão treina a equipe", () => {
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

describe("Manuais, a saída para a Gestão", () => {
  it("“Voltar à Gestão” aparece no índice e chama quem abriu", async () => {
    const user = userEvent.setup();
    const onVoltar = vi.fn();
    renderizar({ onVoltar });

    await user.click(screen.getByRole("button", { name: "Voltar à Gestão" }));
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });

  it("no artigo só há um jeito de voltar, para os manuais", async () => {
    const user = userEvent.setup();
    renderizar({ onVoltar: vi.fn() });

    await user.click(screen.getByRole("button", { name: "Como abrir o caixa" }));

    expect(screen.queryByRole("button", { name: "Voltar à Gestão" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar aos manuais" })).toBeInTheDocument();
  });
});
