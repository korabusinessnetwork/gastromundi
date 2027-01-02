// @vitest-environment jsdom
//
// Ajuste da revisão da rodada 235: a importação continuava depois da saída e
// gravava o resto da planilha no estabelecimento de quem entrou em seguida. Aqui
// é a tela de verdade; o que se confere é que cada importação pergunta, antes de
// gravar, se quem a pediu ainda está nesta aba.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const banco = vi.hoisted(() => ({ gravacoes: [], leituras: {} }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (tabela) => {
      const b = {};
      for (const m of ["select", "eq", "order"]) b[m] = () => b;
      b.then = (ok, falha) => Promise.resolve({ data: banco.leituras[tabela] ?? [], error: null }).then(ok, falha);
      return { ...b, insert: () => { banco.gravacoes.push(tabela); return Promise.resolve({ error: null }); } };
    },
    rpc: (nome) => { banco.gravacoes.push(nome); return Promise.resolve({ data: null, error: null }); },
  },
}));

import { setAppMock } from "@/test/mockApp";
import ImportarExportarTab from "./ImportarExportarTab";

const PLANILHAS = {
  "Produtos (cardápio)": "nome;preco;categoria\nX-Salada;20,00;Lanches\n",
  Clientes: "nome;telefone\nAna Souza;51999990001\n",
  "Estoque inicial": "produto;quantidade\nSuco;30\n",
};

async function importar(titulo) {
  const { container } = render(<ImportarExportarTab />);
  const cartao = screen.getByText(titulo).closest(".imex__card");
  fireEvent.click([...cartao.querySelectorAll("button")].find((b) => b.textContent.includes("Importar")));
  const arquivo = new File([PLANILHAS[titulo]], "planilha.csv", { type: "text/csv" });
  fireEvent.change(container.querySelector("input[type=file]"), { target: { files: [arquivo] } });
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar importação" }));
}

beforeEach(() => {
  banco.gravacoes = [];
  banco.leituras = { products: [{ id: 1, name: "Suco", price: 5, category: "Bebidas", active: true }] };
});

describe("importar com a sessão mudando no meio", () => {
  for (const titulo of Object.keys(PLANILHAS)) {
    it(`${titulo}: não grava nada com o login de outro, e diz por que parou`, async () => {
      setAppMock({ aindaComQuemPediu: () => false });
      await importar(titulo);
      expect((await screen.findByRole("alert")).textContent).toContain("a importação parou porque a sessão mudou");
      expect(banco.gravacoes).toEqual([]);
    });

    it(`${titulo}: sem ninguém sair, grava como sempre`, async () => {
      setAppMock({ recarregarProdutos: vi.fn(() => Promise.resolve()) });
      await importar(titulo);
      await waitFor(() => expect(screen.getByText(/Importação concluída/)).toBeTruthy());
      expect(banco.gravacoes).toHaveLength(1);
    });
  }
});
