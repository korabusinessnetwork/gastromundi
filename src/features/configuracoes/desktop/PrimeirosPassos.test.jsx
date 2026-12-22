// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import PrimeirosPassos from "./PrimeirosPassos";
import AvisoPrimeirosPassos from "./AvisoPrimeirosPassos";
import ParabensPrimeiraVenda from "./ParabensPrimeiraVenda";
import { montarPrimeirosPassos } from "@/features/configuracoes/regras/primeirosPassos";

const DONA = { id: 1, role: "admin", permissions: { pdv: true, produtos: true, configuracoes: true } };
const PRODUTO = { id: 1, category: "Cafés", active: true, tenant_id: "t1" };

/** O guia como o gancho o entrega, com os dados do estabelecimento. */
function guia(dados = {}, extra = {}) {
  return {
    ...montarPrimeirosPassos({
      situacao: "pode", temVenda: false, tenantId: "t1", currentUser: DONA, users: [DONA], produtos: [],
      modoConfirmado: false, modoPdv: "salao", equipePulada: false, caixaAberto: false, ...dados,
    }),
    caixaAberto: dados.caixaAberto ?? false, recolhido: false, alternarRecolhido: vi.fn(),
    confirmarAtendimento: vi.fn(async () => ({ error: null })), pularEquipe: vi.fn(async () => ({ error: null })),
    parabens: false, aoMostrarParabens: vi.fn(), fecharParabens: vi.fn(),
    ...extra,
  };
}

let endereco;
function Endereco() {
  const l = useLocation();
  endereco = l.pathname + l.search;
  return null;
}
function mostrar(ui) {
  endereco = null;
  return render(
    <MemoryRouter initialEntries={["/aqui"]}>
      <Routes><Route path="*" element={<>{ui}<Endereco /></>} /></Routes>
    </MemoryRouter>,
  );
}
const passoDaVez = () => screen.getAllByRole("listitem").find((li) => li.getAttribute("aria-current") === "step");
const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

describe("PrimeirosPassos, o quadro", () => {
  it("sistema vazio: quatro passos, o cardápio em destaque e o progresso em palavras", () => {
    mostrar(<PrimeirosPassos guia={guia()} />);
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 de 4");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(within(passoDaVez()).getByText("Cadastrar o cardápio")).toBeInTheDocument();
  });

  it("só o passo da vez tem botão de resolver", () => {
    mostrar(<PrimeirosPassos guia={guia()} />);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Recolher", "Cadastrar produtos"]);
  });

  it("o botão do cardápio abre o cadastro de produtos", async () => {
    mostrar(<PrimeirosPassos guia={guia()} />);
    await tocar("Cadastrar produtos");
    expect(endereco).toBe("/app/produtos");
  });

  it("passo feito fica discreto, com o visto e sem botão", () => {
    mostrar(<PrimeirosPassos guia={guia({ produtos: [PRODUTO], modoConfirmado: true, modoPdv: "balcao" })} />);
    expect(screen.getByRole("status")).toHaveTextContent("2 de 4");
    const feitos = screen.getAllByRole("listitem").slice(0, 2);
    expect(feitos[0]).toHaveTextContent("Cadastrar o cardápioFeito");
    expect(feitos[1]).toHaveTextContent("Balcão, sem mesa");
    for (const li of feitos) expect(within(li).queryByRole("button")).toBeNull();
  });

  it("como é o atendimento se responde ali mesmo, num toque", async () => {
    const g = guia({ produtos: [PRODUTO] });
    mostrar(<PrimeirosPassos guia={g} />);
    await tocar(/Salão, com mesa/);
    expect(g.confirmarAtendimento).toHaveBeenCalledWith("salao");
    expect(endereco).toBe("/aqui");
  });

  it("se não der para salvar, diz o que houve e deixa tocar de novo", async () => {
    const g = guia({ produtos: [PRODUTO] }, { confirmarAtendimento: vi.fn(async () => ({ error: { message: "rede" } })) });
    mostrar(<PrimeirosPassos guia={g} />);
    await tocar(/Balcão, sem mesa/);
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para salvar agora. Confira a internet e toque de novo.");
    expect(screen.getByRole("button", { name: /Balcão, sem mesa/ })).toBeEnabled();
  });

  it("equipe: abre a aba Usuários, ou pula", async () => {
    const g = guia({ produtos: [PRODUTO], modoConfirmado: true });
    mostrar(<PrimeirosPassos guia={g} />);
    await tocar("Pular");
    expect(g.pularEquipe).toHaveBeenCalledTimes(1);
    await tocar("Cadastrar equipe");
    expect(endereco).toBe("/app/configuracoes?aba=usuarios");
  });

  it("quem não abre a tela não é mandado para ela", () => {
    const semConfig = { ...DONA, permissions: { pdv: true, produtos: true, configuracoes: false } };
    mostrar(<PrimeirosPassos guia={guia({ currentUser: semConfig, users: [semConfig], produtos: [PRODUTO], modoConfirmado: true })} />);
    expect(screen.queryByRole("button", { name: "Cadastrar equipe" })).toBeNull();
    expect(screen.getByText("Seu acesso não abre esta tela. Fale com o administrador.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pular" })).toBeInTheDocument();
  });

  const PRONTO = { produtos: [PRODUTO], modoConfirmado: true, equipePulada: true };

  it("última etapa fora do caixa: leva para a Frente de Caixa", async () => {
    mostrar(<PrimeirosPassos guia={guia(PRONTO)} />);
    await tocar("Ir para a Frente de Caixa");
    expect(endereco).toBe("/app/pdv");
  });

  it("última etapa na Frente de Caixa: abre o caixa ali, e depois a comanda", async () => {
    const acoes = { "abrir-caixa": vi.fn(), "nova-comanda": vi.fn() };
    const { unmount } = mostrar(<PrimeirosPassos guia={guia({ ...PRONTO, caixaAberto: false })} acoes={acoes} />);
    await tocar("Abrir caixa");
    expect(acoes["abrir-caixa"]).toHaveBeenCalledTimes(1);
    unmount();
    mostrar(<PrimeirosPassos guia={guia({ ...PRONTO, caixaAberto: true })} acoes={acoes} />);
    await tocar("Nova comanda");
    expect(acoes["nova-comanda"]).toHaveBeenCalledTimes(1);
    expect(endereco).toBe("/aqui");
  });

  // Ajuste da revisão: com o caixa fechado, o quadro ocupa a Frente de Caixa. Quem
  // já tem comanda esperando, ou já quer vender, não pode ficar sem o Abrir caixa.
  describe("Abrir caixa fora da vez", () => {
    const naFrente = (dados, extra = {}) => {
      const acoes = { "abrir-caixa": vi.fn(), "nova-comanda": vi.fn() };
      mostrar(<PrimeirosPassos guia={guia(dados)} acoes={acoes} {...extra} />);
      return acoes;
    };
    const botoes = () => screen.getAllByRole("button").map((b) => b.textContent);

    it("no primeiro passo, sem comanda, não aparece: ainda não há o que vender", () => {
      naFrente({});
      expect(botoes()).toEqual(["Recolher", "Cadastrar produtos"]);
    });

    it("depois do primeiro passo, fica à mão, e o destaque continua no próximo passo", async () => {
      const acoes = naFrente({ produtos: [PRODUTO] });
      expect(within(passoDaVez()).getByText("Dizer como é o atendimento")).toBeInTheDocument();
      expect(within(passoDaVez()).queryByRole("button", { name: "Abrir caixa" })).toBeNull();
      expect(screen.getByText("O caixa está fechado.")).toBeInTheDocument();
      await tocar("Abrir caixa");
      expect(acoes["abrir-caixa"]).toHaveBeenCalledTimes(1);
    });

    it("com comanda esperando, aparece até no primeiro passo e diz por quê", async () => {
      const acoes = naFrente({}, { comandasAbertas: 1 });
      expect(screen.getByText("Há 1 comanda aberta. Abra o caixa para receber.")).toBeInTheDocument();
      await tocar("Abrir caixa");
      expect(acoes["abrir-caixa"]).toHaveBeenCalledTimes(1);
    });

    it("no último passo o botão já é Abrir caixa: diz a comanda, sem repetir o botão", () => {
      naFrente(PRONTO, { comandasAbertas: 2 });
      expect(screen.getByText("Há 2 comandas abertas. Abra o caixa para receber.")).toBeInTheDocument();
      expect(botoes()).toEqual(["Recolher", "Abrir caixa"]);
    });

    it("com o caixa aberto, não há o que abrir", () => {
      naFrente({ produtos: [PRODUTO], caixaAberto: true }, { comandasAbertas: 1 });
      expect(screen.queryByText(/comanda aberta/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Abrir caixa" })).toBeNull();
    });

    it("no Painel, que não abre o caixa, o quadro continua como era", () => {
      mostrar(<PrimeirosPassos guia={guia({ produtos: [PRODUTO] })} />);
      expect(screen.queryByText("O caixa está fechado.")).toBeNull();
      expect(screen.queryByRole("button", { name: "Abrir caixa" })).toBeNull();
    });
  });

  it("recolhido, vira uma linha com o progresso e o próximo passo", () => {
    const g = guia({ produtos: [PRODUTO] }, { recolhido: true });
    mostrar(<PrimeirosPassos guia={g} />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    const linha = screen.getByRole("button");
    expect(linha).toHaveTextContent("Primeiros passos");
    expect(linha).toHaveTextContent("1 de 4");
    expect(linha).toHaveTextContent("Dizer como é o atendimento");
    fireEvent.click(linha);
    expect(g.alternarRecolhido).toHaveBeenCalledTimes(1);
  });

  it("diz que o resto das configurações não se perdeu", () => {
    mostrar(<PrimeirosPassos guia={guia()} depois={["Nota fiscal", "Radar de oportunidades"]} />);
    expect(screen.getByText("Nota fiscal e Radar de oportunidades ficam para depois da primeira venda, no quadro Falta configurar.")).toBeInTheDocument();
  });

  it("com um assunto só, a frase concorda", () => {
    mostrar(<PrimeirosPassos guia={guia()} depois={["Nota fiscal"]} />);
    expect(screen.getByText("Nota fiscal fica para depois da primeira venda, no quadro Falta configurar.")).toBeInTheDocument();
  });
});

describe("AvisoPrimeirosPassos, o botão da Frente de Caixa", () => {
  let g;
  beforeEach(() => { g = guia({ produtos: [PRODUTO], modoConfirmado: true, equipePulada: true, caixaAberto: true }, { recolhido: true }); });

  it("fica num botão com o progresso e só abre quando tocam", async () => {
    mostrar(<AvisoPrimeirosPassos guia={g} acoes={{ "nova-comanda": vi.fn() }} />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    await tocar("Primeiros passos, 3 de 4");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("escolher uma ação fecha o painel, para não cobrir a venda", async () => {
    const nova = vi.fn();
    mostrar(<AvisoPrimeirosPassos guia={g} acoes={{ "nova-comanda": nova }} />);
    await tocar("Primeiros passos, 3 de 4");
    await tocar("Nova comanda");
    expect(nova).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});

describe("ParabensPrimeiraVenda", () => {
  it("avisa que apareceu e fecha no toque", () => {
    const g = guia({}, { parabens: true });
    render(<ParabensPrimeiraVenda guia={g} />);
    expect(screen.getByRole("status")).toHaveTextContent("Parabéns pela primeira venda!");
    expect(g.aoMostrarParabens).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(g.fecharParabens).toHaveBeenCalledTimes(1);
  });
});
