// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import LayoutComanda from "./LayoutComanda";

/**
 * Editor do layout da comanda. O que estes testes protegem: o papel que
 * o dono VÊ é o papel que a impressora recebe, nas duas saídas, e salvar
 * o layout nunca leva junto nada que não seja dele.
 *
 * Só o que fala com o Supabase é dublado — o renderizador é o de
 * verdade, senão a pré-visualização estaria sendo testada contra uma
 * imitação dela mesma.
 */
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});
// Rodada 254: a tela relê antes de gravar, então o teste olha o que ficou no banco.
let banco;
const gravado = () => banco.t1.config_impressao;

const { mockTenant } = vi.hoisted(() => ({ mockTenant: { valor: null } }));
vi.mock("@/context/AppContext", () => {
  // Todos os ganchos do contexto devolvem o mesmo dublê (tarefa 2.8).
  const gancho = () => ({ tenant: mockTenant.valor });
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

const CONFIG_BASE = {
  mostrarLogo: true,
  mostrarEnderecoCnpj: true,
  endereco: "Rua das Flores, 10",
  cnpj: "12.345.678/0001-90",
  rodapePersonalizado: "Obrigado pela preferência!",
  perfilImpressora: { larguraMm: 58, driver: "browser-raster", margemMm: 2, cortaPapel: true, fonteBase: null, impressora: null },
  layoutComanda: [],
};

// O HTML que o navegador imprimiria, exatamente como está na tela.
const papel = () => document.querySelector(".layout-comanda__preview-iframe")?.getAttribute("srcdoc") ?? "";

const acharBloco = (rotulo) => screen.getByText(rotulo).closest("li");

beforeEach(() => {
  vi.clearAllMocks();
  mockTenant.valor = { id: "t1", nome: "Restaurante Exemplo", tema: {} };
  mockSupabase.current.reset();
  banco = instalarBancoDaConfig(mockSupabase.current);
  banco.t1.config_impressao = { ...CONFIG_BASE };
});

async function abrirEditor() {
  render(<LayoutComanda />);
  await waitFor(() => expect(screen.getByText("Lista dos itens")).toBeInTheDocument());
}

describe("LayoutComanda, a lista mostra a comanda de cima para baixo", () => {
  it("abre com os blocos do estabelecimento e o papel já montado", async () => {
    await abrirEditor();

    expect(screen.getByText("Nome do estabelecimento")).toBeInTheDocument();
    expect(screen.getByText("Mensagem final")).toBeInTheDocument();
    expect(papel()).toContain("Restaurante Exemplo");
    expect(papel()).toContain("Obrigado pela preferência!");
    expect(papel()).toContain("Rua das Flores, 10");
  });

  it("mostra na própria linha o texto que aquele bloco imprime", async () => {
    await abrirEditor();

    expect(within(acharBloco("Endereço")).getByText("Rua das Flores, 10")).toBeInTheDocument();
  });
});

describe("mexer no layout muda o papel na hora, antes de salvar", () => {
  it("desligar um bloco tira ele do papel, e não salva nada", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("switch", { name: "Imprimir Mensagem final" }));

    await waitFor(() => expect(papel()).not.toContain("Obrigado pela preferência!"));
    expect(papel()).toContain("Restaurante Exemplo");
    expect(banco.gravacoes).toBe(0);
  });

  it("subir um bloco muda a ordem impressa", async () => {
    await abrirEditor();

    const antes = papel();
    expect(antes.indexOf("Restaurante Exemplo")).toBeLessThan(antes.indexOf("Obrigado pela preferência!"));

    const linha = acharBloco("Mensagem final");
    for (let i = 0; i < 20; i += 1) {
      const subir = within(linha).getByRole("button", { name: "Subir Mensagem final" });
      if (subir.disabled) break;
      await userEvent.click(subir);
    }

    await waitFor(() => {
      const depois = papel();
      expect(depois.indexOf("Obrigado pela preferência!")).toBeLessThan(depois.indexOf("Restaurante Exemplo"));
    });
  });

  it("acrescentar um texto livre imprime o que foi digitado", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("button", { name: /Texto livre/ }));
    await userEvent.type(screen.getByLabelText("O que escrever"), "Wi-fi: gastro2026");

    await waitFor(() => expect(papel()).toContain("Wi-fi: gastro2026"));
  });

  it("o que o dono digita nunca vira HTML no papel (XSS na janela de impressão)", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("button", { name: /Texto livre/ }));
    await userEvent.type(screen.getByLabelText("O que escrever"), "<img src=x onerror=alert(1)>");

    await waitFor(() => expect(papel()).toContain("&lt;img src=x"));
    expect(papel()).not.toContain("<img src=x");
  });

  it("editar o texto de um bloco muda o papel", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByText("Mensagem final"));
    const campo = screen.getByLabelText("Texto");
    await userEvent.clear(campo);
    await userEvent.type(campo, "Volte sempre!");

    await waitFor(() => expect(papel()).toContain("Volte sempre!"));
    expect(papel()).not.toContain("Obrigado pela preferência!");
  });
});

describe("largura das colunas da lista de itens", () => {
  // Teclado em vez de arrastar: jsdom não tem layout, então um gesto de
  // ponteiro mediria uma barra de largura zero. As setas passam pelo
  // MESMO cálculo do arrasto — o que se testa aqui é a regra, não o
  // gesto.
  const divisoria = (nome) => within(acharBloco("Lista dos itens")).getByRole("button", { name: new RegExp(nome) });

  it("alargar a coluna do nome estreita a de quantidade, e o papel muda junto", async () => {
    await abrirEditor();
    await userEvent.click(screen.getByText("Lista dos itens"));

    const larguraDe = (html, indice) => Number(html.match(/<col style="width:([\d.]+)%"/g)[indice].match(/([\d.]+)/)[1]);
    const antes = papel();

    divisoria("Largura entre Item e Qtd").focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");

    await waitFor(() => {
      const depois = papel();
      expect(larguraDe(depois, 0)).toBeGreaterThan(larguraDe(antes, 0));
      expect(larguraDe(depois, 1)).toBeLessThan(larguraDe(antes, 1));
    });
  });

  it("nenhuma coluna some de tanto arrastar — o piso segura", async () => {
    await abrirEditor();
    await userEvent.click(screen.getByText("Lista dos itens"));

    divisoria("Largura entre Item e Qtd").focus();
    for (let i = 0; i < 40; i += 1) await userEvent.keyboard("{ArrowRight}");

    await waitFor(() => {
      const larguras = [...papel().matchAll(/<col style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
      expect(larguras).toHaveLength(4);
      for (const l of larguras) expect(l).toBeGreaterThan(0);
      expect(larguras.reduce((t, n) => t + n, 0)).toBeCloseTo(100, 0);
    });
  });

  it("a largura escolhida é gravada com o resto do layout", async () => {
    await abrirEditor();
    await userEvent.click(screen.getByText("Lista dos itens"));

    divisoria("Largura entre Item e Qtd").focus();
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.click(screen.getByRole("button", { name: "Salvar layout" }));

    await waitFor(() => expect(banco.gravacoes).toBe(1));
    const larguras = gravado().layoutComanda.find((b) => b.tipo === "itens").opcoes.larguras;

    expect(Object.keys(larguras)).toEqual(["nome", "qtd", "unitario", "total"]);
    expect(Object.values(larguras).reduce((t, n) => t + n, 0)).toBeCloseTo(100, 0);
  });
});

describe("as duas saídas de impressão", () => {
  it("a aba da térmica mostra o texto puro, na largura real do papel", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("button", { name: "Na térmica" }));

    const termica = document.querySelector(".layout-comanda__preview-termica");
    expect(termica).toBeInTheDocument();
    expect(termica.textContent).toContain("Restaurante Exemplo");
    expect(termica.textContent).toContain("Obrigado pela preferência!");
    // 58mm = 32 colunas de hardware; nenhuma linha pode passar disso.
    for (const linha of termica.textContent.split("\n")) expect(linha.length).toBeLessThanOrEqual(32);
  });

  it("quem imprime na térmica já abre a tela vendo a térmica", async () => {
    banco.t1.config_impressao = { ...CONFIG_BASE, perfilImpressora: { ...CONFIG_BASE.perfilImpressora, driver: "escpos-ponte" } };

    await abrirEditor();

    expect(document.querySelector(".layout-comanda__preview-termica")).toBeInTheDocument();
  });
});

describe("salvar", () => {
  it("grava o layout e mantém o que é da outra aba", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("switch", { name: "Imprimir Mensagem final" }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar layout" }));

    await waitFor(() => expect(banco.gravacoes).toBe(1));
    expect(gravado().layoutComanda.find((b) => b.tipo === "rodape").visivel).toBe(false);
    expect(gravado().perfilImpressora.larguraMm).toBe(58);
  });

  it("desligar endereço e CNPJ desliga também a flag antiga que a identidade lê", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("switch", { name: "Imprimir Endereço" }));
    await userEvent.click(screen.getByRole("switch", { name: "Imprimir CNPJ" }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar layout" }));

    await waitFor(() => expect(banco.gravacoes).toBe(1));
    expect(gravado().mostrarEnderecoCnpj).toBe(false);
  });

  it("o botão fica desabilitado enquanto nada mudou", async () => {
    await abrirEditor();

    expect(screen.getByRole("button", { name: "Salvar layout" })).toBeDisabled();
    expect(screen.getByText("Tudo salvo.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("switch", { name: "Imprimir Mensagem final" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar layout" })).toBeEnabled());
  });

  it("falha ao salvar avisa e não finge que salvou", async () => {
    banco.aoGravar = () => ({ data: null, error: { message: "sem internet" } });
    await abrirEditor();

    await userEvent.click(screen.getByRole("switch", { name: "Imprimir Mensagem final" }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar layout" }));

    await waitFor(() => expect(screen.getByText(/Falha ao salvar/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Salvar layout" })).toBeEnabled();
  });
});

describe("voltar ao padrão", () => {
  it("pede confirmação antes e preserva o conteúdo, só a arrumação volta ao padrão", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("button", { name: /Voltar ao padrão/ }));
    expect(screen.getByText(/O que você escreveu e o que está\s+imprimindo continuam/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Sim, voltar ao padrão" }));

    await waitFor(() => expect(papel()).toContain("Obrigado pela preferência!"));
    expect(papel()).toContain("Rua das Flores, 10");
  });

  it("cancelar não mexe em nada", async () => {
    await abrirEditor();

    await userEvent.click(screen.getByRole("button", { name: /Voltar ao padrão/ }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.getByRole("button", { name: "Salvar layout" })).toBeDisabled();
  });
});

describe("erro de leitura", () => {
  it("tranca a tela em vez de mostrar o layout de fábrica", async () => {
    banco.aoLer = () => ({ data: null, error: { message: "sem conexão" } });

    render(<LayoutComanda />);

    await waitFor(() => expect(screen.getByText(/Não deu para carregar o layout/)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Salvar layout" })).not.toBeInTheDocument();
    expect(document.querySelector(".layout-comanda__preview-iframe")).not.toBeInTheDocument();
  });
});

// Rodada 323: com o QR Code do Pix ligado na conta, a prévia mostra o papel com ele.
describe("LayoutComanda, o QR Code do Pix na conta", () => {
  it("ligado: aparece abaixo do TOTAL, nas duas saídas, e não é um Pix de verdade", async () => {
    const user = userEvent.setup();
    banco.t1.config_impressao = { ...CONFIG_BASE, pixNaConta: true };
    await abrirEditor();
    await waitFor(() => expect(papel()).toContain("Pague com Pix"));
    expect(papel()).toMatch(/TOTAL[\s\S]*Pague com Pix[\s\S]*Obrigado pela preferência!/);
    expect(decodeURIComponent(papel().match(/charset=utf-8,([^"]+)/)[1])).not.toContain("br.gov.bcb.pix");
    await user.click(screen.getByRole("button", { name: "Na térmica" }));
    expect(document.querySelector("pre").textContent).toMatch(/TOTAL[\s\S]*Pague com Pix[\s\S]*\[QR Code do Pix\][\s\S]*Recebe: Restaurante Exemplo/);
  });

  it("desligado, a prévia é a de sempre", async () => {
    await abrirEditor();
    expect(papel()).not.toMatch(/Pague com Pix/);
  });
});
