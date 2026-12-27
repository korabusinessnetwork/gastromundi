// @vitest-environment jsdom
//
// Run 1 da auditoria — a fiação do relatório de fechamentos.
//
// A conta em si mora em @/lib/caixa e tem teste próprio (caixa.test.js). O que
// este arquivo prende é o que a tela e a planilha realmente mostram: o MESMO
// fechamento aparecia "Caixa Conferido" na hora de fechar e "Falta no Caixa
// -R$ 20.00" depois, na linha do relatório, no detalhe e no arquivo exportado,
// porque cada um desses três lugares recalculava `totalVendas + fundo` por
// conta própria. Sem estes testes, voltar qualquer um dos três à conta antiga
// não quebra nada.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

// Captura o que seria escrito no arquivo, em vez de gerar PDF/XLSX de verdade.
// `opts` entra junto porque é lá que viaja o cabeçalho com a marca do
// estabelecimento (`opts.empresa`) — sem capturá-lo, o nome impresso no
// arquivo exportado fica fora do alcance do teste.
const { exportado } = vi.hoisted(() => ({ exportado: { pdf: [], xlsx: [] } }));
vi.mock("@/features/relatorios/regras/exportReport", () => ({
  exportToPDF: (titulo, headers, rows, periodo, opts) => exportado.pdf.push({ titulo, headers, rows, opts }),
  exportToXLSX: (titulo, headers, rows, periodo, opts) => exportado.xlsx.push({ titulo, headers, rows, opts }),
}));

// A aba Desempenho tem relatório e teste próprios; aqui ela só não pode
// arrastar as consultas dela para dentro deste teste.
vi.mock("./DesempenhoReport", () => ({ default: () => <div>Desempenho</div> }));

const { contexto } = vi.hoisted(() => ({ contexto: { current: {} } }));
vi.mock("@/context/AppContext", () => {
  // Todos os ganchos do contexto devolvem o mesmo dublê (tarefa 2.8).
  const gancho = () => contexto.current;
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import RelatorioView from "./RelatorioView";
import { emReais, textoDaCelula } from "@/features/relatorios/regras/celulasExportadas";

/** R$ 70 vendidos com R$ 20 em fiado: só R$ 50 podiam ser contados na gaveta. */
const COM_FIADO = {
  id: 1,
  at: new Date().toISOString(),
  user: "Ana",
  fundo: 0,
  totalVendas: 70,
  totalEsperado: 50,
  totalConferido: 50,
  conferidoPorMetodo: { dinheiro: 50 },
};

/** O mesmo caixa, gravado antes desta versão (sem `totalEsperado`). */
const ANTIGO = {
  id: 2,
  at: new Date().toISOString(),
  user: "Ana",
  fundo: 0,
  totalVendas: 70,
  totalConferido: 50,
  conferidoPorMetodo: { dinheiro: 50 },
};

/** Células da linha da tabela: [data, usuário, fundo, vendas, conferido, diferença, ação]. */
const celulas = (i = 0) =>
  [...document.querySelectorAll("tbody tr")[i].querySelectorAll("td")]
    .map(td => td.textContent.trim());

/** Valor da linha do resumo dentro do modal de detalhe. */
const resumo = (label) => screen.getByText(label).parentElement.textContent;

function montar(fechamentos, tenant = null) {
  contexto.current = {
    sales: [],
    fechamentos,
    pending: [],
    users: [],
    currentUser: { role: "gerente" },
    tenant,
    metodosCustom: [],
  };
  render(<RelatorioView />);
  fireEvent.click(screen.getByText("Fechamentos"));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.reset();
  exportado.pdf.length = 0;
  exportado.xlsx.length = 0;
});

describe("RelatorioView, fechamentos com método sem conferência (Run 1)", () => {
  it("a linha do relatório mostra diferença zero, não a falsa falta do fiado", () => {
    montar([COM_FIADO]);

    const [, usuario, fundo, vendas, conferido, diferenca] = celulas();
    expect(usuario).toBe("Ana");
    expect(fundo).toBe("R$ 0,00");
    expect(vendas).toBe("R$ 70,00");
    expect(conferido).toBe("R$ 50,00");
    expect(diferenca).toBe("R$ 0,00"); // antes: "R$ -20.00"
  });

  it("o detalhe do fechamento concorda com a tela de fechar o caixa", () => {
    montar([COM_FIADO]);
    fireEvent.click(document.querySelector("tbody tr"));

    expect(resumo("Total de Vendas (sistema)")).toContain("R$ 70,00");
    expect(resumo("Total Esperado em Caixa")).toContain("R$ 50,00");
    expect(resumo("Total Conferido")).toContain("R$ 50,00");
    expect(screen.getByText("Caixa Conferido")).toBeInTheDocument();
    expect(screen.queryByText("Falta no Caixa")).not.toBeInTheDocument();
  });

  it("a planilha exportada leva o esperado em caixa e a diferença certa", () => {
    montar([COM_FIADO]);
    fireEvent.click(screen.getByTitle("Exportar Excel"));

    expect(exportado.xlsx).toHaveLength(1);
    const { titulo, headers, rows } = exportado.xlsx[0];
    expect(titulo).toBe("Fechamentos de Caixa");
    expect(headers).toContain("Esperado em Caixa (R$)");

    const esperadoIdx = headers.indexOf("Esperado em Caixa (R$)");
    const difIdx = headers.indexOf("Diferença (R$)");
    // Rodada 294 (g13): o valor vai como número para a planilha, não como texto.
    expect(rows[0][esperadoIdx]).toEqual(emReais(50));
    expect(rows[0][difIdx]).toEqual(emReais(0, { comSinal: true })); // antes: "-20.00"
  });

  it("o PDF sai com as mesmas colunas da planilha", () => {
    montar([COM_FIADO]);
    fireEvent.click(screen.getByTitle("Exportar PDF"));

    expect(exportado.pdf).toHaveLength(1);
    expect(exportado.pdf[0].headers).toContain("Esperado em Caixa (R$)");
    // No PDF o mesmo valor sai em texto, como sempre: "50.00".
    expect(exportado.pdf[0].rows[0].map(textoDaCelula)).toContain("50.00");
  });
});

describe("RelatorioView, marca no cabeçalho do arquivo exportado (Run 5, leva 11)", () => {
  it("sem tema custom, o PDF e a planilha saem com o nome CADASTRADO do estabelecimento", () => {
    // O relatório exportado sai do sistema: vai para o contador, para o
    // sócio, para o banco. Enquanto o fallback era a marca de um cliente,
    // todo estabelecimento sem `nome_exibicao` mandava para fora um arquivo
    // carimbado com o nome de outra empresa (decisão 017).
    montar([COM_FIADO], { id: "t1", nome: "Casa Coffee", tema: {} });

    fireEvent.click(screen.getByTitle("Exportar PDF"));
    fireEvent.click(screen.getByTitle("Exportar Excel"));

    expect(exportado.pdf[0].opts.empresa).toBe("CASA COFFEE by Kora");
    expect(exportado.xlsx[0].opts.empresa).toBe("CASA COFFEE by Kora");
    expect(exportado.pdf[0].opts.empresa).not.toContain("GASTROMUNDI");
  });

  it("com nome_exibicao, o tema manda no cabeçalho", () => {
    montar([COM_FIADO], { id: "t2", nome: "Casa Coffee LTDA", tema: { nome_exibicao: "Casa Coffee" } });

    fireEvent.click(screen.getByTitle("Exportar PDF"));

    expect(exportado.pdf[0].opts.empresa).toBe("CASA COFFEE by Kora");
  });

  it("sem tenant carregado, o cabeçalho é só a marca da plataforma", () => {
    // Abertura offline / bootstrap ainda em voo: sem marca alheia e sem o
    // redundante "KORA by Kora".
    montar([COM_FIADO], null);

    fireEvent.click(screen.getByTitle("Exportar PDF"));

    expect(exportado.pdf[0].opts.empresa).toBe("Kora");
  });
});

describe("RelatorioView, fechamento gravado antes desta versão (Run 1)", () => {
  it("sem o campo gravado, mantém a leitura histórica em vez de inventar zero", () => {
    // Retrocompatibilidade: fechamentos antigos não têm `totalEsperado`, e o
    // fallback (`vendas + fundo`) é o que a tela mostrava na época. Este teste
    // é o contrapeso do anterior — impede "corrigir" tudo para zero.
    montar([ANTIGO]);

    expect(celulas()[5]).toBe("-R$ 20,00");

    fireEvent.click(document.querySelector("tbody tr"));
    expect(resumo("Total Esperado em Caixa")).toContain("R$ 70,00");
    expect(screen.getByText("Falta no Caixa")).toBeInTheDocument();
  });
});

// Refatoração 3: cada aba saiu para um arquivo próprio e lê o estado do gancho
// `useRelatorios`. Vendas e Fechamentos têm testes acima; este garante que as
// outras abas abrem e mostram o conteúdo delas, em vez de quebrar por um nome
// que deixou de chegar.
describe("RelatorioView, cada aba abre com o conteúdo dela", () => {
  it("Cancelamentos, Logs, Credenciais e Admin abrem para quem administra", async () => {
    contexto.current = {
      sales: [], fechamentos: [], pending: [],
      users: [{ id: "u1", name: "Bruna Souza", role: "caixa" }],
      currentUser: { role: "admin" },
      tenant: null,
      metodosCustom: [],
    };
    render(<RelatorioView />);

    fireEvent.click(screen.getByText("Cancelamentos"));
    // Rodada 215: a aba lê as comandas canceladas do arquivo; enquanto lê, diz
    // que está carregando, e só depois diz que não houve cancelamento.
    expect(screen.getByText("Carregando os cancelamentos…")).toBeTruthy();
    expect(await screen.findByText("Nenhum cancelamento no período selecionado")).toBeTruthy();

    fireEvent.click(screen.getByText("Histórico de ações"));
    expect(await screen.findByText("Nenhum evento no período selecionado")).toBeTruthy();

    fireEvent.click(screen.getByText("Acessos"));
    expect(screen.getByText("Bruna Souza")).toBeTruthy();

    fireEvent.click(screen.getByText("Gestão"));
    expect(screen.getByText("Nenhuma venda no período selecionado")).toBeTruthy();
  });
});

// Rodada 280 (TD068, item 3): a lista da aba Acessos vem da tabela users, que o
// banco só entrega inteira ao administrador (users_select_admin); o gerente lê
// só a própria linha (users_select_self, provado no cenário 160). A aba abria para
// o gerente e mostrava uma equipe de uma pessoa só. A tela segue o banco.
describe("RelatorioView, a aba Acessos é do administrador, como no banco (rodada 280)", () => {
  function abrirAcessos(cargo) {
    contexto.current = {
      sales: [], fechamentos: [], pending: [],
      users: [{ id: "u1", name: "Gil Gerente", role: "gerente" }],
      currentUser: { role: cargo },
      tenant: null,
      metodosCustom: [],
    };
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Acessos"));
  }

  it("o gerente lê que a aba é do administrador, e não uma lista com ele só", () => {
    abrirAcessos("gerente");
    expect(screen.getByText("Acesso restrito a administradores")).toBeTruthy();
    expect(screen.queryByText("Gil Gerente")).toBeNull();
  });

  it("o caixa lê o mesmo", () => {
    abrirAcessos("caixa");
    expect(screen.getByText("Acesso restrito a administradores")).toBeTruthy();
  });

  it("o administrador vê a lista", () => {
    abrirAcessos("admin");
    expect(screen.getByText("Gil Gerente")).toBeTruthy();
  });
});

// R-16: "Tudo" e o período escolhido à mão mostram só o histórico guardado
// neste aparelho, e a tela diz isso.
describe("RelatorioView, aviso do histórico local", () => {
  it("em Tudo, avisa que são os últimos 90 dias", () => {
    montar([]);
    expect(screen.queryByText(/últimos 90 dias/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tudo" }));
    expect(screen.getByText("Mostra as vendas dos últimos 90 dias.")).toBeInTheDocument();
  });
});


// Item 10 da varredura de 2026-12-16: a leitura dos logs que falhava virava
// "Nenhum evento no período selecionado". Agora diz que não carregou.
describe("RelatorioView, histórico de ações que não carregou", () => {
  const adm = () => {
    contexto.current = {
      sales: [], fechamentos: [], pending: [], users: [],
      currentUser: { role: "admin" }, tenant: null, metodosCustom: [],
    };
  };

  it("avisa, não diz que não há evento, e tentar de novo recarrega", async () => {
    adm();
    mockSupabase.current.setTableError("operator_logs", { message: "permission denied" });
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Histórico de ações"));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não deu para carregar o histórico de ações.");
    expect(screen.queryByText("Nenhum evento no período selecionado")).toBeNull();

    mockSupabase.current.setTableError("operator_logs", null);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Nenhum evento no período selecionado")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// Segunda revisão da rodada 205: a tentativa de cancelar uma venda que já
// estava cancelada fica registrada com uma ação própria. O rótulo do histórico
// é pelo começo da ação, e "venda" não tinha rótulo: a coluna Ação mostrava o
// nome técnico ("venda:cancelar:ja_cancelada"), e o filtro Vendas não pegava
// nenhuma ação de venda.
describe("RelatorioView, histórico de ações das vendas", () => {
  const MSG = "A venda 5 já constava como cancelada quando Gil Gerente tentou cancelar";

  it("a ação de venda aparece como Venda, sem o nome técnico, e entra no filtro Vendas", async () => {
    contexto.current = {
      sales: [], fechamentos: [], pending: [], users: [],
      currentUser: { role: "admin" }, tenant: null, metodosCustom: [],
    };
    mockSupabase.current.setTableResult("operator_logs", { data: [{
      id: 1, operator_id: "gil", action_type: "venda:cancelar:ja_cancelada",
      payload: { msg: MSG, name: "Gil Gerente", role: "gerente", venda_id: "v5" },
      created_at: new Date().toISOString(),
    }], error: null });
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Histórico de ações"));

    const linha = (await screen.findByText(MSG)).closest("tr");
    expect(linha).toHaveTextContent("Venda");
    expect(linha).not.toHaveTextContent("venda:cancelar");

    // O filtro Vendas do histórico (não a aba Vendas, que tem o mesmo nome).
    const filtroVendas = screen.getAllByRole("button", { name: "Vendas" }).find((b) => b.classList.contains("relatorio-view__chip"));
    fireEvent.click(filtroVendas);
    expect(screen.getByText(MSG)).toBeInTheDocument();
  });
});

// Rodada 215 (TD042): a janela de cancelar comanda diz que os itens vão para
// o relatório de cancelamentos, mas a aba lia só as vendas fechadas e as
// comandas abertas, e a comanda cancelada inteira (que sai das abertas e fica
// no arquivo das comandas) não aparecia. E (TD041) o item cancelado da venda
// fechada não dizia quem autorizou.
describe("RelatorioView, aba Cancelamentos com as comandas canceladas inteiras (TD042)", () => {
  const AGORA = new Date().toISOString();
  const COMANDA_CANCELADA = {
    id: "p-82", comanda: "82", garcom: "Gabi", arquivada_em: AGORA, cancelada_em: AGORA,
    motivo_cancelamento: "cliente foi embora", cancelada_por: "Carla do Caixa", autorizada_por: "Gil Gerente",
    itens: [
      { uid: "u3", name: "Suco de laranja", price: 8, qty: 1, cancelado: true, motivoCancelamento: "cliente foi embora", canceladoPor: "Carla do Caixa", autorizadoPor: "Gil Gerente" },
      { uid: "u4", name: "Pizza grande", price: 50, qty: 1, cancelado: true, motivoCancelamento: "cliente foi embora", canceladoPor: "Carla do Caixa", autorizadoPor: "Gil Gerente" },
    ],
  };
  const VENDA_COM_CANCELADO = {
    id: "v-81", comanda: "81", cashier: "Carla do Caixa", at: AGORA, total: 30,
    items: [
      { uid: "u1", name: "Cerveja", price: 10, qty: 3 },
      { uid: "u2", name: "Batata frita", price: 20, qty: 1, cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Carla do Caixa", autorizadoPor: "Ana Admin" },
    ],
    pagamentos: [{ metodo: "dinheiro", valor: 30 }],
  };
  const leiturasDoArquivo = () => mockSupabase.current.calls.filter((c) => c.table === "comandas_arquivadas" && c.method === "select");
  const linhaDe = (texto) => screen.getByText(texto).closest("tr");

  function abrir({ sales = [], pending = [] } = {}) {
    contexto.current = {
      sales, fechamentos: [], pending, users: [],
      currentUser: { role: "gerente" }, tenant: null, metodosCustom: [],
    };
    render(<RelatorioView />);
  }

  it("lê o arquivo só ao abrir a aba, e mostra a comanda cancelada inteira com o motivo, quem cancelou e quem autorizou", async () => {
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [COMANDA_CANCELADA], error: null });
    abrir();
    expect(leiturasDoArquivo()).toHaveLength(0);

    fireEvent.click(screen.getByText("Cancelamentos"));

    const suco = (await screen.findByText("Suco de laranja")).closest("tr");
    expect(suco).toHaveTextContent("Comanda 82");
    expect(suco).toHaveTextContent("Comanda cancelada");
    expect(suco).toHaveTextContent("cliente foi embora");
    expect(suco).toHaveTextContent("Carla do Caixa");
    expect(suco).toHaveTextContent("autorizado por Gil Gerente");
    expect(linhaDe("Pizza grande")).toHaveTextContent("Comanda cancelada");
    // Só as canceladas: o arquivo também guarda as comandas fechadas como venda.
    const filtros = mockSupabase.current.calls.filter((c) => c.table === "comandas_arquivadas" && c.method === "eq").map((c) => c.args);
    expect(filtros).toContainEqual(["dados->>status", "cancelada"]);
  });

  it("o item cancelado da venda fechada mostra quem autorizou (TD041)", async () => {
    abrir({ sales: [VENDA_COM_CANCELADO] });
    fireEvent.click(screen.getByText("Cancelamentos"));

    const batata = (await screen.findByText("Batata frita")).closest("tr");
    expect(batata).toHaveTextContent("Finalizada");
    expect(batata).toHaveTextContent("autorizado por Ana Admin");
  });

  // Ajuste da revisão (B-01): vale o arquivo, que só a cancelar_comanda grava
  // como cancelada, e não a linha das abertas, que qualquer login escreve.
  it("a comanda que ainda aparece entre as abertas não conta duas vezes, e vale o arquivo", async () => {
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [COMANDA_CANCELADA], error: null });
    abrir({ pending: [{ id: "p-82", comanda: "82", garcom: "Gabi", created_at: AGORA, items: COMANDA_CANCELADA.itens }] });
    fireEvent.click(screen.getByText("Cancelamentos"));

    await waitFor(() => expect(leiturasDoArquivo()).toHaveLength(1));
    expect(await screen.findAllByText("Suco de laranja")).toHaveLength(1);
    expect(linhaDe("Suco de laranja")).toHaveTextContent("Comanda cancelada");
  });

  it("a linha vazia com o id da cancelada, posta nas abertas pela API, não esconde a comanda cancelada (B-01)", async () => {
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [COMANDA_CANCELADA], error: null });
    abrir({ pending: [{ id: "p-82", comanda: "82", status: "closed", items: [], created_at: AGORA }] });
    fireEvent.click(screen.getByText("Cancelamentos"));

    await screen.findByText("Suco de laranja");
    expect(linhaDe("Suco de laranja")).toHaveTextContent("Comanda cancelada");
    expect(linhaDe("Pizza grande")).toHaveTextContent("Comanda cancelada");
  });

  it("a leitura do arquivo que falha avisa, não diz que não houve cancelamento, e tentar de novo recarrega", async () => {
    mockSupabase.current.setTableError("comandas_arquivadas", { message: "network error" });
    abrir();
    fireEvent.click(screen.getByText("Cancelamentos"));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não deu para carregar as comandas canceladas.");
    expect(screen.queryByText("Nenhum cancelamento no período selecionado")).toBeNull();

    mockSupabase.current.setTableError("comandas_arquivadas", null);
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [COMANDA_CANCELADA], error: null });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Suco de laranja")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a planilha leva quem autorizou e a origem de cada linha", async () => {
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [COMANDA_CANCELADA], error: null });
    abrir({ sales: [VENDA_COM_CANCELADO] });
    fireEvent.click(screen.getByText("Cancelamentos"));
    await screen.findByText("Suco de laranja");

    fireEvent.click(screen.getByTitle("Exportar Excel"));

    const { headers, rows } = exportado.xlsx[0];
    const autorizou = headers.indexOf("Autorizado por");
    const origem = headers.indexOf("Origem");
    expect(autorizou).toBeGreaterThan(headers.indexOf("Cancelado por"));
    const porProduto = Object.fromEntries(rows.map((r) => [r[1], r]));
    expect(porProduto["Suco de laranja"][autorizou]).toBe("Gil Gerente");
    expect(porProduto["Suco de laranja"][origem]).toBe("Comanda cancelada");
    expect(porProduto["Batata frita"][autorizou]).toBe("Ana Admin");
  });
});

// Ajuste da revisão da rodada 215 (A-1, A-2 e releitura). Enquanto as
// comandas canceladas não carregaram, ou quando a leitura falhou, o PDF, a
// planilha e os números do topo saíam sem elas e com o total menor, sem aviso
// nenhum. O botão "Tentar de novo" não dava retorno e cada clique disparava mais
// uma leitura. E o arquivo era relido a cada comanda aberta no salão, com a
// lista vazia piscando entre "Nenhum cancelamento" e "Carregando".
describe("RelatorioView, aba Cancelamentos enquanto lê ou depois de falhar (ajuste da revisão)", () => {
  const AGORA = new Date().toISOString();
  const COMANDA_CANCELADA = {
    id: "p-82", comanda: "82", garcom: "Gabi", arquivada_em: AGORA, cancelada_em: AGORA,
    motivo_cancelamento: "cliente foi embora", cancelada_por: "Carla do Caixa", autorizada_por: "Gil Gerente",
    itens: [{ uid: "u3", name: "Suco de laranja", price: 8, qty: 1, cancelado: true }],
  };
  const VENDA_COM_CANCELADO = {
    id: "v-81", comanda: "81", cashier: "Carla do Caixa", at: AGORA, total: 30,
    items: [{ uid: "u2", name: "Batata frita", price: 20, qty: 1, cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Carla do Caixa" }],
    pagamentos: [{ metodo: "dinheiro", valor: 30 }],
  };
  const leiturasDoArquivo = () => mockSupabase.current.calls.filter((c) => c.table === "comandas_arquivadas" && c.method === "select");
  const botoesDeExportar = () => [screen.getByTitle("Exportar PDF"), screen.getByTitle("Exportar Excel")];
  const cartao = (rotulo) => screen.getByText(rotulo).closest(".relatorio-view__kpi");

  /** Cada leitura do arquivo fica esperando até o teste responder. */
  function leiturasNaMao() {
    const pendentes = [];
    mockSupabase.current.setTableHandler("comandas_arquivadas", ({ method }) => {
      if (method !== "select") return undefined;
      return new Promise((responder) => pendentes.push(responder));
    });
    return pendentes;
  }

  /** Responde a leitura de número `i` assim que ela chegar ao dublê. */
  async function responder(pendentes, i, resposta) {
    await waitFor(() => expect(pendentes.length).toBeGreaterThan(i));
    pendentes[i](resposta);
  }

  function contextoCom({ sales = [], pending = [] } = {}) {
    contexto.current = {
      sales, fechamentos: [], pending, users: [],
      currentUser: { role: "gerente" }, tenant: null, metodosCustom: [],
    };
  }

  it("com a leitura pendente, não exporta e os números do topo dizem que estão carregando", async () => {
    leiturasNaMao();
    contextoCom({ sales: [VENDA_COM_CANCELADO] });
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Cancelamentos"));

    // A lista mostra o que já tem, e diz que ainda está lendo.
    expect(screen.getByText("Batata frita")).toBeInTheDocument();
    expect(screen.getByText("Carregando as comandas canceladas…")).toBeInTheDocument();
    // Os números do topo não afirmam um total sem as comandas canceladas.
    expect(cartao("Valor Perdido")).toHaveTextContent("Carregando…");
    expect(cartao("Valor Perdido")).not.toHaveTextContent("R$ 20,00");
    expect(cartao("Ocorrências")).toHaveTextContent("Carregando…");
    // Exportar fica desligado, com a dica do porquê.
    for (const botao of botoesDeExportar()) expect(botao).toBeDisabled();
    expect(screen.getByText("Espere carregar as comandas canceladas")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    fireEvent.click(screen.getByTitle("Exportar PDF"));
    expect(exportado.xlsx).toHaveLength(0);
    expect(exportado.pdf).toHaveLength(0);
  });

  it("com a leitura falha, não exporta e os números do topo dizem que faltaram as comandas canceladas", async () => {
    mockSupabase.current.setTableError("comandas_arquivadas", { message: "network error" });
    contextoCom({ sales: [VENDA_COM_CANCELADO] });
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Cancelamentos"));

    await screen.findByRole("alert");
    expect(cartao("Valor Perdido")).toHaveTextContent("sem as comandas canceladas");
    expect(cartao("Ocorrências")).toHaveTextContent("sem as comandas canceladas");
    for (const botao of botoesDeExportar()) expect(botao).toBeDisabled();
    expect(screen.getByText("Tente carregar de novo antes de exportar")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    expect(exportado.xlsx).toHaveLength(0);
  });

  it("depois de carregar, exporta com as comandas canceladas e os números completos", async () => {
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [COMANDA_CANCELADA], error: null });
    contextoCom({ sales: [VENDA_COM_CANCELADO] });
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Cancelamentos"));

    await screen.findByText("Suco de laranja");
    expect(cartao("Valor Perdido")).toHaveTextContent("R$ 28,00");
    expect(screen.queryByText("Espere carregar as comandas canceladas")).toBeNull();
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    expect(exportado.xlsx[0].rows.map((r) => r[1]).sort()).toEqual(["Batata frita", "Suco de laranja"]);
  });

  it("tentar de novo mostra que está tentando, não dispara outra leitura a cada clique, e volta com a lista", async () => {
    mockSupabase.current.setTableError("comandas_arquivadas", { message: "network error" });
    contextoCom({ sales: [VENDA_COM_CANCELADO] });
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Cancelamentos"));
    await screen.findByRole("alert");
    expect(leiturasDoArquivo()).toHaveLength(1);

    mockSupabase.current.setTableError("comandas_arquivadas", null);
    const pendentes = leiturasNaMao();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));

    const tentando = await screen.findByRole("button", { name: "Tentando de novo…" });
    expect(tentando).toBeDisabled();
    fireEvent.click(tentando);
    fireEvent.click(tentando);
    expect(leiturasDoArquivo()).toHaveLength(2);
    expect(pendentes).toHaveLength(1);

    await responder(pendentes, 0, { data: [COMANDA_CANCELADA], error: null });
    expect(await screen.findByText("Suco de laranja")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("comanda que abre no salão não relê o arquivo; a que sai relê por trás e, com a lista vazia, diz que está carregando", async () => {
    const pendentes = leiturasNaMao();
    const aberta = (id) => ({ id, comanda: id, garcom: "Gabi", created_at: AGORA, items: [] });
    contextoCom({ pending: [aberta("p-1")] });
    const { rerender } = render(<RelatorioView />);
    fireEvent.click(screen.getByText("Cancelamentos"));
    expect(screen.getByText("Carregando os cancelamentos…")).toBeInTheDocument();
    await responder(pendentes, 0, { data: [], error: null });
    expect(await screen.findByText("Nenhum cancelamento no período selecionado")).toBeInTheDocument();

    // Abrir uma comanda nova não tira ninguém das abertas: nada a reler.
    contextoCom({ pending: [aberta("p-1"), aberta("p-2")] });
    rerender(<RelatorioView />);
    expect(leiturasDoArquivo()).toHaveLength(1);

    // A p-1 saiu das abertas (fechada ou cancelada em outro aparelho): relê.
    contextoCom({ pending: [aberta("p-2")] });
    rerender(<RelatorioView />);
    await waitFor(() => expect(leiturasDoArquivo()).toHaveLength(2));
    // Com a lista vazia, a releitura diz que está carregando: a p-1 que saiu
    // pode ter item cancelado, e "Nenhum cancelamento" seria falso até o
    // arquivo responder (integração da rodada 215).
    expect(screen.getByText("Carregando os cancelamentos…")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum cancelamento no período selecionado")).toBeNull();

    await responder(pendentes, 1, { data: [{ ...COMANDA_CANCELADA, id: "p-1", comanda: "1" }], error: null });
    expect(await screen.findByText("Suco de laranja")).toBeInTheDocument();
  });

  it("trocar o período lê do zero e diz que está carregando", async () => {
    const pendentes = leiturasNaMao();
    contextoCom();
    render(<RelatorioView />);
    fireEvent.click(screen.getByText("Cancelamentos"));
    await responder(pendentes, 0, { data: [], error: null });
    await screen.findByText("Nenhum cancelamento no período selecionado");

    fireEvent.click(screen.getByRole("button", { name: "Tudo" }));
    expect(screen.getByText("Carregando os cancelamentos…")).toBeInTheDocument();
    expect(leiturasDoArquivo()).toHaveLength(2);
  });
});
