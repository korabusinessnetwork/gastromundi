// @vitest-environment jsdom
//
// Run 1 da auditoria — conferência do fechamento de caixa.
//
// Os quatro furos que estes testes prendem, todos da mesma família ("a tela
// mente sobre o dinheiro"):
//
//   1. o esperado em caixa era `totalVendas + fundo`, então valor recebido em
//      método NÃO configurado (fiado, método removido da config) entrava na
//      conta sem ter campo onde ser conferido — o caixa exato era acusado de
//      falta pelo valor inteiro do método, e a falsa falta era gravada;
//   2. sem round2, a soma de centavos deriva (16.10 × 3 = 48.300000000000004)
//      e o caixa conferido no centavo aparecia em vermelho como falta;
//   3. abertura de caixa ilegível virava NaN e o filtro descartava TODAS as
//      vendas: "0 vendas hoje" com o caixa cheio na gaveta;
//   4. o botão travava em "Fechando..." depois de uma falha, justamente
//      quando o aviso pede para tentar de novo.
//
// Contexto FAKE (src/test/mockApp.jsx) porque o modal só consome o shape de
// useApp(); o alvo aqui é a aritmética e o estado do próprio modal.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock } from "@/test/mockApp";
import { formatarReais } from "@/lib/dinheiro";
import FechamentoModal, { inicioSessao } from "./FechamentoModal";
import { FORMAS_ESTRANHAS, vendaComForma } from "@/test/formasEstranhas";

/** Venda fechada com um ou mais pagamentos, no instante do teste. */
const venda = (id, pagamentos) => ({
  id,
  at: new Date().toISOString(),
  total: pagamentos.reduce((s, p) => s + p.valor, 0),
  pagamentos,
});

/** Texto da linha do resumo (label e valor moram no mesmo pai). */
const linha = (label) => screen.getByText(label).parentElement.textContent;

/** Campo "Conferido", na ordem em que os meios são exibidos. */
const inputConferido = (i = 0) =>
  document.querySelectorAll(".fechamento-modal__input-conferido")[i];

/** O operador conta e digita cada forma, na ordem da tela (rodada 1.3, R-05). */
function contar(...valores) {
  valores.forEach((v, i) => fireEvent.change(inputConferido(i), { target: { value: String(v) } }));
}

function montar(props = {}) {
  return render(
    <FechamentoModal
      sales={[]}
      fundoAtual={0}
      sessaoAbertaEm={null}
      onConfirm={vi.fn(() => Promise.resolve())}
      onClose={vi.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setAppMock({ meiosPagamento: ["dinheiro", "credito", "debito", "pix"] });
});

describe("FechamentoModal, método não configurado (Run 1)", () => {
  it("valor em método sem linha de conferência fica FORA do esperado em caixa", () => {
    // R$ 50 em dinheiro (confere) + R$ 20 em fiado (não é meio configurado).
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }, { metodo: "fiado", valor: 20 }])] });
    contar(50, 0, 0, 0);

    // O fiado aparece no aviso, e o aviso explica que está fora da conta.
    expect(screen.getByText(/R\$ 20,00 em métodos não configurados/)).toBeInTheDocument();
    expect(screen.getByText(/Fica fora da conferência do caixa/)).toBeInTheDocument();

    // Total de vendas segue sendo os R$ 70 vendidos, mas o esperado NA GAVETA
    // é só o que pode ser conferido: R$ 50.
    expect(linha("Total de Vendas (sistema)")).toContain("R$ 70,00");
    expect(linha("Total Esperado em Caixa")).toContain("R$ 50,00");
    expect(linha("Total Conferido")).toContain("R$ 50,00");

    // E o caixa está certo — antes acusava "Falta no Caixa" de R$ 20,00.
    expect(screen.getByText("Caixa Conferido")).toBeInTheDocument();
    expect(screen.queryByText("Falta no Caixa")).not.toBeInTheDocument();
  });

  it("o valor não conferível também não é gravado como falta no fechamento", async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }, { metodo: "fiado", valor: 20 }])], onConfirm });
    contar(50, 0, 0, 0);

    await act(async () => { fireEvent.click(screen.getByText("Confirmar Fechamento")); });

    // totalVendas guarda a venda inteira (relatório), totalConferido só o que
    // foi contado, e totalEsperado registra o que DEVIA estar na gaveta — sem
    // ele o relatório e o Jarvas recalculam vendas + fundo e a falsa falta de
    // R$ 20 volta a aparecer depois do fechamento.
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      totalVendas: 70,
      totalEsperado: 50,
      totalConferido: 50,
      conferidoPorMetodo: { dinheiro: 50, credito: 0, debito: 0, pix: 0 },
    }));
  });
});

describe("FechamentoModal, deriva de centavos (Run 1)", () => {
  it("caixa conferido no centavo não aparece como falta", () => {
    // 16.10 × 3 = 48.300000000000004 em ponto flutuante.
    setAppMock({ meiosPagamento: ["dinheiro"] });
    montar({
      sales: [
        venda(1, [{ metodo: "dinheiro", valor: 16.1 }]),
        venda(2, [{ metodo: "dinheiro", valor: 16.1 }]),
        venda(3, [{ metodo: "dinheiro", valor: 16.1 }]),
      ],
    });
    contar("48.30");

    expect(linha("Total Esperado em Caixa")).toContain("R$ 48,30");
    expect(linha("Caixa Conferido")).toContain("R$ 0,00");
    expect(screen.queryByText("Falta no Caixa")).not.toBeInTheDocument();
  });

  it("diferença de verdade continua sendo acusada", () => {
    // O guarda do guarda: arredondar não pode engolir falta real.
    setAppMock({ meiosPagamento: ["dinheiro"] });
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])] });

    fireEvent.change(inputConferido(), { target: { value: "40" } });

    expect(linha("Falta no Caixa")).toContain("-R$ 10,00");
  });

  it("campo esvaziado vale zero (o operador disse que não tem nada ali)", () => {
    setAppMock({ meiosPagamento: ["dinheiro"] });
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])] });

    fireEvent.change(inputConferido(), { target: { value: "" } });

    expect(linha("Total Conferido")).toContain("R$ 0,00");
    expect(linha("Falta no Caixa")).toContain("-R$ 50,00");
  });
});

describe("FechamentoModal, janela da sessão (Run 1)", () => {
  it("abertura de caixa ilegível não faz as vendas do dia desaparecerem", () => {
    // Valor fora do padrão ISO guardado em config.sessao_aberta_em: antes
    // virava NaN e o filtro `>= NaN` descartava todas as vendas.
    montar({
      sessaoAbertaEm: "31/07/2026 08:00",
      sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])],
    });

    expect(screen.getByText(/1 venda hoje/)).toBeInTheDocument();
    expect(linha("Total de Vendas (sistema)")).toContain("R$ 50,00");
  });

  it("inicioSessao: abertura válida manda; ilegível ou ausente cai no início do dia local", () => {
    const abertura = "2026-07-29T14:00:00.000Z";
    expect(inicioSessao(abertura)).toBe(new Date(abertura).getTime());

    const referencia = new Date(2026, 6, 29, 15, 30, 0).getTime();
    const meiaNoiteLocal = new Date(2026, 6, 29, 0, 0, 0, 0).getTime();
    expect(inicioSessao("31/07/2026 08:00", referencia)).toBe(meiaNoiteLocal);
    expect(inicioSessao(null, referencia)).toBe(meiaNoiteLocal);
    expect(inicioSessao("", referencia)).toBe(meiaNoiteLocal);
  });
});

describe("FechamentoModal, meio de pagamento que chega depois (Run 1)", () => {
  it("linha nova aparece para contar, e o caixa contado certo fecha conferido", () => {
    // A config chega por realtime: o modal pode abrir antes de o Pix existir
    // na lista de meios. A linha nova aparece vazia, como as outras, à espera
    // da contagem (rodada 1.3, R-05).
    setAppMock({ meiosPagamento: ["dinheiro"] });
    const sales = [venda(1, [{ metodo: "dinheiro", valor: 50 }, { metodo: "pix", valor: 30 }])];
    const { rerender } = montar({ sales });

    expect(screen.getByText(/R\$ 30,00 em métodos não configurados/)).toBeInTheDocument();

    setAppMock({ meiosPagamento: ["dinheiro", "pix"] });
    rerender(
      <FechamentoModal sales={sales} fundoAtual={0} sessaoAbertaEm={null} onConfirm={vi.fn()} onClose={vi.fn()} />,
    );

    expect(linha("Total Esperado em Caixa")).toContain("R$ 80,00");
    contar(50, 30);
    expect(linha("Total Conferido")).toContain("R$ 80,00");
    expect(screen.getByText("Caixa Conferido")).toBeInTheDocument();
    expect(screen.queryByText("Falta no Caixa")).not.toBeInTheDocument();
  });
});

describe("FechamentoModal, botão depois de uma falha (Run 1)", () => {
  it("falha ao gravar libera o botão para tentar de novo", async () => {
    // Falha de verdade: quem chama avisa o operador e MANTÉM o modal aberto
    // (DesktopLayout). O botão precisa voltar a funcionar, senão o "tente
    // novamente" do aviso é impossível de seguir.
    // Falha real: o contrato do onConfirm (DesktopLayout) devolve { error }.
    // Com erro, o modal fica no formulário — não avança para o comprovante.
    const onConfirm = vi.fn(() => Promise.resolve({ error: { message: "Sem permissão." } }));
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])], onConfirm });
    contar(50, 0, 0, 0);

    const botao = screen.getByText("Confirmar Fechamento").closest("button");
    await act(async () => { fireEvent.click(botao); });

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(botao).not.toBeDisabled();
    expect(screen.getByText("Confirmar Fechamento")).toBeInTheDocument();
    expect(screen.queryByText("Fechando...")).not.toBeInTheDocument();

    await act(async () => { fireEvent.click(botao); });
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("não dispara dois fechamentos no clique duplo", async () => {
    let liberar;
    const onConfirm = vi.fn(() => new Promise((resolve) => { liberar = resolve; }));
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])], onConfirm });
    contar(50, 0, 0, 0);

    const botao = screen.getByText("Confirmar Fechamento").closest("button");
    fireEvent.click(botao);
    fireEvent.click(botao);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Fechando...")).toBeInTheDocument();

    await act(async () => { liberar({ error: null }); });
  });

  it("fechamento gravado vira o comprovante com botão de imprimir", async () => {
    const onConfirm = vi.fn(() => Promise.resolve({ error: null }));
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])], onConfirm });
    contar(50, 0, 0, 0);

    const botao = screen.getByText("Confirmar Fechamento").closest("button");
    await act(async () => { fireEvent.click(botao); });

    // O formulário sai; entra a confirmação + o comprovante para anexar.
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByText("Confirmar Fechamento")).not.toBeInTheDocument();
    expect(screen.getByText("Imprimir comprovante")).toBeInTheDocument();
    expect(screen.getByText("Concluir")).toBeInTheDocument();
  });
});

describe("FechamentoModal, contagem e justificativa (rodada 1.3, R-05)", () => {
  it("abre com os campos vazios e o botão travado, dizendo o que falta contar", () => {
    setAppMock({ meiosPagamento: ["dinheiro", "pix"] });
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])] });
    expect(inputConferido(0).value).toBe("");
    expect(screen.getByText("Confirmar Fechamento").closest("button")).toBeDisabled();
    expect(screen.getByText(/Conte e digite o valor de Dinheiro, Pix/)).toBeInTheDocument();
  });

  it("diferença acima de R$ 1,00 pede justificativa antes de fechar", () => {
    setAppMock({ meiosPagamento: ["dinheiro"] });
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }])] });
    contar(40);
    const botao = screen.getByText("Confirmar Fechamento").closest("button");
    expect(botao).toBeDisabled();
    expect(screen.getByText("Justificativa da diferença (obrigatória)")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Ex: sobra/), { target: { value: "troco dado a mais" } });
    expect(botao).not.toBeDisabled();
  });
});

// TD073 (rodada 291): o banco aceita qualquer texto como forma de pagamento. Com
// "constructor", o valor era somado na função que todo objeto do JavaScript já
// tem, e sumia do fechamento sem aviso nenhum.
describe("FechamentoModal, venda com uma forma de pagamento estranha (rodada 291)", () => {
  it.each(FORMAS_ESTRANHAS)("$caso: o valor aparece no aviso, pelo nome, e o esperado conta só o dinheiro", ({ id, nome }) => {
    montar({ sales: [vendaComForma(id)], fundoAtual: 100 });
    contar(150, 0, 0, 0);

    const aviso = document.querySelector(".fechamento-modal__banner-texto").textContent;
    expect(aviso).toContain("R$ 20,00 em métodos não configurados:");
    expect(aviso).toContain(`${nome} (R$ 20,00)`);
    expect(linha("Total de Vendas (sistema)")).toContain("R$ 70,00");
    expect(linha("Total Esperado em Caixa")).toContain("R$ 150,00");
    expect(screen.getByText("Caixa Conferido")).toBeInTheDocument();
  });

  it("todas juntas: a soma do aviso com o dinheiro bate com o total vendido", () => {
    const sales = FORMAS_ESTRANHAS.map(({ id }, i) => vendaComForma(id, { id: `v${i}` }));
    montar({ sales });
    const quantas = sales.length;
    expect(linha("Total de Vendas (sistema)")).toContain(formatarReais(70 * quantas));
    expect(linha("Total Esperado em Caixa")).toContain(formatarReais(50 * quantas));
    expect(document.querySelector(".fechamento-modal__banner-texto").textContent)
      .toContain(`${formatarReais(20 * quantas)} em métodos não configurados`);
  });

  it("valor em texto soma como número", () => {
    montar({ sales: [vendaComForma("fiado", { pagamentos: [{ metodo: "dinheiro", valor: "50.00" }, { metodo: "fiado", valor: "20.00" }] })] });
    expect(linha("Total Esperado em Caixa")).toContain("R$ 50,00");
    expect(screen.getByText(/R\$ 20,00 em métodos não configurados/)).toBeInTheDocument();
  });

  it.each(["constructor", "__proto__", "toString"])("%s entre os meios ativos: a linha abre vazia, pede a contagem e grava o que foi contado", async (id) => {
    const onConfirm = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ meiosPagamento: ["dinheiro", id] });
    montar({ sales: [vendaComForma(id)], onConfirm });
    expect(inputConferido(1).value).toBe("");
    contar(50);
    expect(screen.getByText(`Conte e digite o valor de ${id}. Se não tem nada, digite 0.`)).toBeInTheDocument();

    contar(50, 20);
    expect(linha("Total Esperado em Caixa")).toContain("R$ 70,00");
    await act(async () => { fireEvent.click(screen.getByText("Confirmar Fechamento")); });
    expect(Object.entries(onConfirm.mock.calls[0][0].conferidoPorMetodo)).toEqual([["dinheiro", 50], [id, 20]]);
  });
});

// Ajuste da rodada 291: o aviso mandava ativar em Configurações também a forma que não
// existe lá, e quem fecha o caixa procurava um botão que não há.
describe("FechamentoModal, o que fazer com a forma que ficou fora da conferência", () => {
  const NAO_EXISTE = "Fica fora da conferência do caixa. Essa forma não existe no cadastro: confira a venda em Relatórios, Vendas.";
  const ajuda = (...formas) => {
    montar({ sales: [venda(1, [{ metodo: "dinheiro", valor: 50 }, ...formas.map((metodo) => ({ metodo, valor: 20 }))])] });
    return document.querySelector(".fechamento-modal__banner-ajuda").textContent;
  };
  const CIELO = { id: "custom_cielo_1", label: "Cielo" };

  it.each([["de fábrica", "pix"], ["criada pelo estabelecimento", CIELO.id]])("forma %s, desligada: ativar resolve", (_qual, metodo) => {
    setAppMock({ meiosPagamento: ["dinheiro"], metodosCustom: [CIELO] });
    expect(ajuda(metodo)).toBe("Fica fora da conferência do caixa. Ative o método em Configurações para conferi-lo aqui.");
  });

  it.each(["constructor", "__proto__", "", "Dinheiro", "fiado", "custom_apagada_2"])("%j não existe no cadastro: conferir a venda", (metodo) => {
    setAppMock({ meiosPagamento: ["dinheiro"], metodosCustom: [CIELO] });
    expect(ajuda(metodo)).toBe(NAO_EXISTE);
  });

  it("mais de uma que não existe: no plural", () => {
    expect(ajuda("constructor", "fiado"))
      .toBe("Fica fora da conferência do caixa. Essas formas não existem no cadastro: confira as vendas em Relatórios, Vendas.");
  });

  it("uma de cada: a frase diz qual é qual", () => {
    setAppMock({ meiosPagamento: ["dinheiro"], metodosCustom: [CIELO] });
    expect(ajuda("pix", CIELO.id, "constructor"))
      .toBe("Fica fora da conferência do caixa. Ative em Configurações para conferir aqui: Pix, Cielo. Não existe no cadastro, confira a venda em Relatórios, Vendas: constructor.");
  });
});

// Nenhum total muda para venda normal: a conta de antes, copiada, contra o que a
// janela grava agora, em sessões sorteadas (sempre as mesmas).
describe("FechamentoModal, a conta de antes e a de agora em sessões sorteadas (rodada 291)", () => {
  let semente = 2910;
  const sorteio = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  const MEIOS = ["dinheiro", "credito", "debito", "pix", "custom_vale_1783529650712"];
  const FORMAS = [...MEIOS, "fiado", "voucher", "cartao", "custom_apagada_1783529650713"];

  const sistemaDeAntes = (sales, fundo) => {
    const m = {};
    const naoMapeados = {};
    MEIOS.forEach((k) => { m[k] = 0; });
    sales.forEach((v) => {
      const porMetodo = v.pagamentos.reduce((acc, p) => { acc[p.metodo] = (acc[p.metodo] ?? 0) + (p.valor ?? 0); return acc; }, {});
      Object.entries(porMetodo).forEach(([metodo, valor]) => {
        if (m[metodo] !== undefined) m[metodo] += valor;
        else naoMapeados[metodo] = (naoMapeados[metodo] ?? 0) + valor;
      });
    });
    m.dinheiro += fundo;
    return { m, naoMapeados };
  };

  it("30 sessões: cada linha da coluna Sistema, o esperado e o aviso dão o mesmo", () => {
    setAppMock({ meiosPagamento: MEIOS });
    for (let s = 0; s < 30; s++) {
      const sales = Array.from({ length: 1 + Math.floor(sorteio() * 12) }, (_, i) => venda(i, Array.from(
        { length: 1 + Math.floor(sorteio() * 3) },
        () => ({ metodo: FORMAS[Math.floor(sorteio() * FORMAS.length)], valor: Math.round(sorteio() * 30000) / 100 }),
      )));
      const fundo = Math.round(sorteio() * 20000) / 100;
      const { m, naoMapeados } = sistemaDeAntes(sales, fundo);
      const { unmount } = montar({ sales, fundoAtual: fundo });

      expect([...document.querySelectorAll(".fechamento-modal__valor-sistema")].map((e) => e.textContent))
        .toEqual(MEIOS.map((k) => formatarReais(m[k])));
      expect(linha("Total Esperado em Caixa")).toContain(formatarReais(MEIOS.reduce((t, k) => t + m[k], 0)));
      const fora = Object.values(naoMapeados).reduce((t, v) => t + v, 0);
      if (Object.keys(naoMapeados).length) expect(document.querySelector(".fechamento-modal__banner-texto").textContent).toContain(`${formatarReais(fora)} em métodos`);
      else expect(document.querySelector(".fechamento-modal__banner-texto")).toBeNull();
      unmount();
    }
  });
});

// Rodada 330 (TD096): o conferido era o campo de número do navegador, que com a
// interface em inglês descarta a vírgula ("16,10" virava 1610). Agora é o campo
// de dinheiro único, e o texto que não dá para entender não fecha o caixa.
describe("FechamentoModal, o conferido com vírgula (rodada 330)", () => {
  it("\"16,10\" digitado confere R$ 16,10", async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    setAppMock({ meiosPagamento: ["dinheiro"] });
    montar({ onConfirm, sales: [venda(1, [{ metodo: "dinheiro", valor: 16.1 }])] });
    await userEvent.type(inputConferido(0), "16,10");
    await act(async () => { fireEvent.click(screen.getByText("Confirmar Fechamento").closest("button")); });
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      totalConferido: 16.1,
      conferidoPorMetodo: { dinheiro: 16.1 },
    }));
  });

  it("texto que não é valor não fecha o caixa e diz o porquê na linha da forma", async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    setAppMock({ meiosPagamento: ["dinheiro"] });
    montar({ onConfirm, sales: [venda(1, [{ metodo: "dinheiro", valor: 16.1 }])] });
    await userEvent.type(inputConferido(0), "16,1o");
    const botao = screen.getByText("Confirmar Fechamento").closest("button");
    expect(botao).toBeDisabled();
    await act(async () => { fireEvent.click(botao); });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(inputConferido(0).closest(".fechamento-modal__linha").querySelector("[role='alert']"))
      .toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(screen.getByRole("status")).toHaveTextContent("Confira o valor de Dinheiro.");
  });
});
