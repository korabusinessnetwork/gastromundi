// @vitest-environment jsdom
// Rodada 254: com o login vencido e a renovação falhando, o banco esconde a
// linha SEM dar erro. As telas da impressão tomavam o vazio pela configuração de
// fábrica, e salvar qualquer parte gravava o objeto inteiro por cima: as
// estações da cozinha, o destino dos itens e o papel do estabelecimento sumiam.
// O mesmo com dois aparelhos: quem salvava por último apagava a mudança do outro.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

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

import { setAppMock } from "@/test/mockApp";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import LayoutComanda from "./LayoutComanda";
import PerfilImpressora from "./PerfilImpressora";
import PontosImpressao from "./PontosImpressao";

const COZINHA = { id: "p1", nome: "Cozinha", impressora: { tipo: "windows", nome: "EPSON" }, padrao: true };
const BAR = { id: "p2", nome: "Bar", impressora: { tipo: "windows", nome: "BEMATECH" }, padrao: false };
const GRAVADA = {
  imprimirAoLancar: true,
  perfilImpressora: { larguraMm: 58, driver: "escpos-ponte", impressora: { tipo: "windows", nome: "CAIXA" }, cortaPapel: true, fonteBase: null, margemMm: 2 },
  pontosImpressao: [COZINHA, BAR],
  roteamento: { categorias: { Bebidas: "p2" }, produtos: { 2: "p1" } },
  layoutComanda: [{ id: "nome", tipo: "nome", visivel: true }, { id: "texto-1", tipo: "texto", visivel: true, texto: "Wi-fi: casa2026" }],
};

const copiar = (v) => JSON.parse(JSON.stringify(v));

let banco;
const naConfig = () => banco.t1.config_impressao;
const nomes = () => naConfig().pontosImpressao.map((p) => p.nome);

beforeEach(() => {
  localStorage.clear();
  mockSupabase.current.reset();
  setAppMock({ products: [{ id: 1, name: "Picanha", category: "Pratos" }, { id: 2, name: "Chopp", category: "Bebidas" }] });
  banco = instalarBancoDaConfig(mockSupabase.current);
  banco.t1.config_impressao = copiar(GRAVADA);
});

const clicar = (alvo) => act(async () => { fireEvent.click(alvo); });
const abrir = (Tela) => act(async () => { render(<Tela />); });
const botao = (name) => screen.getByRole("button", { name });
const salvarDaSecao = (titulo) => clicar(within(screen.getByRole("heading", { name: titulo }).closest("section")).getByRole("button", { name: /^Salvar/ }));
const nomesNaTela = () => screen.getAllByPlaceholderText("Ex.: Cozinha, Bar, Chapa, Sobremesas").map((i) => i.value);
const trocarNome = (de, para) => fireEvent.change(screen.getAllByDisplayValue(de).find((i) => i.tagName === "INPUT"), { target: { value: para } });
const destinoDe = (categoria) => within(screen.getByText(categoria).closest(".pontos-impressao__linha-categoria")).getByRole("combobox");
const chave = (nome) => screen.getByRole("switch", { name: nome });
const AO_LANCAR = "Imprimir sozinho ao lançar o pedido";
const aviso = () => screen.getByRole("alert");
const TELAS = [["Onde cada item imprime", PontosImpressao], ["Papel da comanda", LayoutComanda], ["Impressora e papel", PerfilImpressora]];

describe("leitura vazia sem erro, com o login vencido", () => {
  it("mudar uma chave depois que o login volta não apaga as estações, os destinos nem o papel", async () => {
    banco.vencerLogin();
    await abrir(PontosImpressao);
    banco.entrar("t1");
    const deNovo = screen.queryByRole("button", { name: "Tentar de novo" });
    if (deNovo) await clicar(deNovo);
    await clicar(chave(AO_LANCAR));
    expect(nomes()).toEqual(["Cozinha", "Bar"]);
    expect(naConfig()).toEqual({ ...GRAVADA, imprimirAoLancar: false });
  });

  describe.each(TELAS)("%s", (_, Tela) => {
    it.each([
      ["login vencido", () => banco.vencerLogin()],
      ["outra aba em outro estabelecimento", () => banco.entrar("t2")],
      ["mensalidade bloqueada", () => {
        delete banco.t1.config_impressao;
        mockSupabase.current.setRpcResult("assinatura_atual_ativa", { data: false, error: null });
      }],
      ["erro do banco", () => { banco.aoLer = () => ({ data: null, error: { message: "permission denied" } }); }],
    ])("%s é falha: nada para salvar, a cópia do aparelho fica como estava, e Tentar de novo resolve", async (__, preparar) => {
      const copia = JSON.stringify({ __tenant: "t1", valor: { ...GRAVADA, rodapePersonalizado: "Cópia" } });
      localStorage.setItem("kora.cache.config_impressao.v1", copia);
      preparar();
      await abrir(Tela);
      expect(screen.getByText(/Não deu para carregar/)).toBeInTheDocument();
      expect(screen.getByText(/espere um minuto e tente de novo/)).toBeInTheDocument();
      expect(screen.queryByText(/permission denied|não prova/)).toBeNull();
      expect(screen.queryByRole("button", { name: /Salvar/ })).toBeNull();
      expect(localStorage.getItem("kora.cache.config_impressao.v1")).toBe(copia);

      banco.entrar("t1");
      banco.t1.config_impressao = copiar(GRAVADA);
      await clicar(botao("Tentar de novo"));
      expect(screen.getAllByRole("button", { name: /^Salvar/ }).length).toBeGreaterThan(0);
      expect(banco.gravacoes).toBe(0);
    });
  });

  it("o login que vence com a tela aberta não grava nada, diz o que fazer e guarda o que foi mudado", async () => {
    await abrir(PontosImpressao);
    trocarNome("Bar", "Bar do salão");
    banco.vencerLogin();
    await salvarDaSecao("Pontos de impressão");
    expect(aviso()).toHaveTextContent(/^Nada foi salvo: não deu para ler a configuração que já está gravada/);
    expect(naConfig()).toEqual(GRAVADA);
    expect(nomesNaTela()).toEqual(["Cozinha", "Bar do salão"]);
    banco.entrar("t1");
    await salvarDaSecao("Pontos de impressão");
    expect(nomes()).toEqual(["Cozinha", "Bar do salão"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a configuração que volta vazia, com uma na tela, não grava: avisa e carrega de novo", async () => {
    await abrir(PontosImpressao);
    delete banco.t1.config_impressao;
    await clicar(chave(AO_LANCAR));
    expect(aviso()).toHaveTextContent(/veio vazia, e aqui na tela havia uma/);
    expect(chave(AO_LANCAR)).toBeChecked();
    expect(banco.t1).toEqual({});
    await clicar(botao("Carregar de novo"));
    await clicar(chave(AO_LANCAR));
    expect(naConfig()).toEqual({ imprimirAoLancar: false });
  });
});

describe("estabelecimento novo, sem nada configurado", () => {
  beforeEach(() => { banco.t1 = {}; });

  it("abre sem aviso e configura as estações, os destinos, a impressora e o papel", async () => {
    await abrir(PontosImpressao);
    expect(screen.queryByText(/Não deu para carregar/)).toBeNull();
    await clicar(botao(/Adicionar ponto/));
    trocarNome("Ponto 2", "Bar");
    await salvarDaSecao("Pontos de impressão");
    expect(nomes()).toEqual(["Cozinha", "Bar"]);
    const idDoBar = naConfig().pontosImpressao[1].id;
    fireEvent.change(destinoDe("Bebidas"), { target: { value: idDoBar } });
    await salvarDaSecao("Para onde vai cada item");
    expect(naConfig().roteamento.categorias).toEqual({ Bebidas: idDoBar });
    cleanup();
    await abrir(PerfilImpressora);
    await clicar(botao("58mm"));
    await salvarDaSecao("Layout da comanda");
    expect(naConfig().perfilImpressora).toEqual({ larguraMm: 58 });
    cleanup();
    await abrir(LayoutComanda);
    await clicar(chave("Imprimir Mensagem final"));
    await clicar(botao("Salvar layout"));
    expect(naConfig().layoutComanda.find((b) => b.tipo === "rodape").visivel).toBe(false);
    expect(nomes()).toEqual(["Cozinha", "Bar"]);
    expect(banco.t2).toEqual({});
  });

  it("recarregar a página espera o estabelecimento chegar, sem aviso de falha que não houve", async () => {
    setAppMock({ products: [], loading: true, tenant: null });
    const { rerender } = render(<PontosImpressao />);
    await act(async () => {});
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    setAppMock({ products: [] });
    await act(async () => { rerender(<PontosImpressao />); });
    expect(nomesNaTela()).toEqual(["Cozinha"]);
  });
});

describe("sem saber qual estabelecimento está aberto", () => {
  beforeEach(() => setAppMock({ products: [], tenant: null }));

  it("vale o da sessão com que a tela carregou: o que se muda aqui não vai para o de outra aba", async () => {
    await abrir(PontosImpressao);
    banco.entrar("t2");
    await clicar(chave(AO_LANCAR));
    expect(aviso()).toHaveTextContent(/^Nada foi salvo/);
    expect(banco.t2).toEqual({});
    banco.entrar("t1");
    await clicar(chave(AO_LANCAR));
    expect(naConfig().imprimirAoLancar).toBe(false);
  });
});

describe("dois aparelhos com a tela aberta", () => {
  it("salvar as estações aqui não desfaz o que o outro aparelho mudou no resto", async () => {
    await abrir(PontosImpressao);
    naConfig().imprimirAoLancar = false;
    naConfig().roteamento.categorias.Pratos = "p1";
    naConfig().pontosImpressao.push({ id: "p-do-outro", nome: "Chapa", impressora: null, padrao: false });
    trocarNome("Bar", "Bar do salão");
    await salvarDaSecao("Pontos de impressão");
    expect(nomes()).toEqual(["Cozinha", "Bar do salão", "Chapa"]);
    expect(naConfig()).toMatchObject({ imprimirAoLancar: false, roteamento: { categorias: { Bebidas: "p2", Pratos: "p1" } } });
    expect(nomesNaTela()).toEqual(["Cozinha", "Bar do salão", "Chapa"]);
  });

  it("salvar o destino, a impressora, a largura e o papel aqui também mexe só nisso", async () => {
    await abrir(PontosImpressao);
    naConfig().roteamento.categorias.Pratos = "p2";
    fireEvent.change(destinoDe("Bebidas"), { target: { value: "p1" } });
    await salvarDaSecao("Para onde vai cada item");
    expect(naConfig().roteamento).toEqual({ categorias: { Bebidas: "p1", Pratos: "p2" }, produtos: { 2: "p1" } });
    expect(destinoDe("Pratos")).toHaveValue("p2");
    cleanup();

    await abrir(PerfilImpressora);
    naConfig().perfilImpressora.cortaPapel = false;
    naConfig().perfilImpressora.impressora = { tipo: "windows", nome: "DO OUTRO" };
    await clicar(botao("80mm"));
    await salvarDaSecao("Layout da comanda");
    expect(naConfig().perfilImpressora).toMatchObject({ larguraMm: 80, cortaPapel: false, impressora: { nome: "DO OUTRO" } });
    cleanup();

    await abrir(LayoutComanda);
    naConfig().layoutComanda[1].texto = "Wi-fi: nova";
    naConfig().perfilImpressora.fonteBase = 18;
    await clicar(chave("Imprimir Nome do estabelecimento"));
    await clicar(botao("Salvar layout"));
    expect(naConfig().layoutComanda.slice(0, 2)).toMatchObject([{ tipo: "nome", visivel: false }, { tipo: "texto", texto: "Wi-fi: nova" }]);
    expect(naConfig().perfilImpressora.fonteBase).toBe(18);
    expect(screen.getAllByText(/Wi-fi: nova/).length).toBeGreaterThan(0);
    expect(nomes()).toEqual(["Cozinha", "Bar"]);
  });

  it("a mesma estação mudada nos dois: não passa por cima, diz o que houve e guarda o que foi digitado", async () => {
    await abrir(PontosImpressao);
    naConfig().pontosImpressao[1].nome = "Bar de cima";
    const deLa = copiar(naConfig());
    trocarNome("Bar", "Bar do salão");
    for (let vez = 0; vez < 2; vez += 1) {
      await salvarDaSecao("Pontos de impressão");
      expect(aviso()).toHaveTextContent('Nada foi salvo: em outro aparelho, o ponto "Bar do salão" foi mudado enquanto você editava.');
      expect(naConfig()).toEqual(deLa);
      expect(nomesNaTela()).toEqual(["Cozinha", "Bar do salão"]);
    }
    await clicar(botao("Carregar de novo"));
    expect(nomesNaTela()).toEqual(["Cozinha", "Bar de cima"]);
    trocarNome("Bar de cima", "Bar do salão");
    await salvarDaSecao("Pontos de impressão");
    expect(nomes()).toEqual(["Cozinha", "Bar do salão"]);
  });

  it("um ponto criado em cada aparelho são dois pontos, e não um", async () => {
    await abrir(PontosImpressao);
    // O outro aparelho criou o dele com o id seguinte da lista, como a versão antiga fazia.
    naConfig().pontosImpressao.push({ id: "p3", nome: "Chapa", impressora: null, padrao: false });
    await clicar(botao(/Adicionar ponto/));
    trocarNome("Ponto 3", "Copa");
    await salvarDaSecao("Pontos de impressão");
    expect(nomes()).toEqual(["Cozinha", "Bar", "Copa", "Chapa"]);
    expect(new Set(naConfig().pontosImpressao.map((p) => p.id)).size).toBe(4);
  });

  it("textos criados em cada aparelho ficam todos, e salvar de novo não repete nenhum", async () => {
    await abrir(LayoutComanda);
    naConfig().layoutComanda.push({ id: "texto-2", tipo: "texto", visivel: true, texto: "De lá" });
    // Dois aqui: o segundo ganharia o mesmo "texto-2" se o id fosse o próximo da lista.
    for (const texto of ["Daqui", "Daqui também"]) {
      await clicar(within(document.querySelector(".layout-comanda__adicionar")).getByRole("button", { name: "Texto livre" }));
      fireEvent.change(screen.getByLabelText("O que escrever"), { target: { value: texto } });
    }
    await clicar(botao("Salvar layout"));
    expect(screen.queryByRole("alert")).toBeNull();
    const textos = () => naConfig().layoutComanda.filter((b) => b.tipo === "texto").map((b) => b.texto);
    expect(textos().sort()).toEqual(["Daqui", "Daqui também", "De lá", "Wi-fi: casa2026"]);
    // A tela ficou igual ao banco: nada a salvar, e a próxima mudança não duplica.
    expect(botao("Salvar layout")).toBeDisabled();
    await clicar(chave("Imprimir Nome do estabelecimento"));
    await clicar(botao("Salvar layout"));
    expect(textos()).toHaveLength(4);
  });

  it("uma seção salva não troca o que ainda não foi salvo na outra, nem a compara com o que veio agora", async () => {
    await abrir(PerfilImpressora);
    await clicar(botao("80mm"));
    naConfig().perfilImpressora.cortaPapel = false;
    await clicar(botao(/^Janela de impressão do navegador/));
    await salvarDaSecao("Impressora");
    expect(naConfig().perfilImpressora).toMatchObject({ driver: "browser-raster", larguraMm: 58, cortaPapel: false });
    expect(botao("80mm").className).toContain("--ativa");
    await salvarDaSecao("Layout da comanda");
    expect(naConfig().perfilImpressora).toMatchObject({ driver: "browser-raster", larguraMm: 80, cortaPapel: false });
  });
});

describe("a gravação que chegou com a resposta perdida", () => {
  it("tentar de novo, corrigindo, não culpa outro aparelho", async () => {
    await abrir(PontosImpressao);
    trocarNome("Bar", "Bar A");
    banco.aoGravar = (responder) => { responder(); return { data: null, error: { message: "sem rede" } }; };
    await salvarDaSecao("Pontos de impressão");
    expect(aviso()).toHaveTextContent("Falha ao salvar, nada mudou. Tente de novo.");
    trocarNome("Bar A", "Bar B");
    await salvarDaSecao("Pontos de impressão");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(nomes()).toEqual(["Cozinha", "Bar B"]);
  });
});

it("enquanto salva, os campos esperam: nada do que se digita some quando a resposta chega", async () => {
  await abrir(PontosImpressao);
  let soltar;
  banco.aoGravar = (responder) => new Promise((ok) => { soltar = () => ok(responder()); });
  trocarNome("Bar", "Bar do salão");
  await salvarDaSecao("Pontos de impressão");
  expect(botao("Salvando…")).toBeDisabled();
  expect(botao(/Adicionar ponto/)).toBeDisabled();
  await act(async () => soltar());
  expect(botao(/Adicionar ponto/)).toBeEnabled();
  expect(nomes()).toEqual(["Cozinha", "Bar do salão"]);
});
