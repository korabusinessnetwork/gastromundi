// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const h = vi.hoisted(() => ({
  linhas: [],
  crt: 1,
  lote: vi.fn(() => Promise.resolve({ error: null })),
}));
vi.mock("@/features/fiscal/dados/itensFiscal", () => ({
  listarConfigFiscalDosItens: vi.fn(() => Promise.resolve({ data: h.linhas, error: null })),
  salvarConfigFiscalDoItem: vi.fn(() => Promise.resolve({ error: null })),
  salvarConfigFiscalEmLote: (...a) => h.lote(...a),
}));
vi.mock("@/features/fiscal/dados/fiscalConfigRepo", () => ({
  buscarConfigFiscal: vi.fn(() => Promise.resolve({ data: { crt: h.crt }, error: null })),
}));
const PRODUTOS = [
  { id: 1, name: "Coxinha", category: "Salgados" },
  { id: 2, name: "Pastel", category: "Salgados" },
  { id: 3, name: "Quibe", category: "Salgados" },
  { id: 4, name: "Coca lata", category: "Bebidas" },
  { id: 5, name: "Massa", category: "Produção" },
];
vi.mock("@/context/AppContext", () => ({
  useCatalogo: () => ({ products: PRODUTOS }),
  useSessao: () => ({ tenant: { id: "tenant-1" } }),
}));
// A leitura com a sessão conferida (rodada 236) tem teste próprio; aqui ela só repassa.
vi.mock("@/features/admin/dados/leituraConferida", () => ({
  lerComSessaoConferida: (consulta) => consulta(),
}));

import ImpostosAdmin from "./ImpostosAdmin";

beforeEach(() => {
  vi.clearAllMocks();
  h.crt = 1;
  h.linhas = [
    { item_id: 1, ncm: "19022000", cfop: "5102", csosn: "102" },
    { item_id: 2, ncm: "19022000" },
  ];
});

describe("<ImpostosAdmin>, selo só com o imposto completo (T-1)", () => {
  it("conta pronto só quem tem NCM, CFOP e CSOSN; quem tem só o NCM aparece como incompleto", async () => {
    render(<ImpostosAdmin />);
    expect(await screen.findByText("1 pronto")).toBeInTheDocument();
    expect(screen.getByText("3 faltando")).toBeInTheDocument();
    const pastel = screen.getByText("Pastel").closest(".impostos-admin__item");
    expect(within(pastel).getByText("Incompleto")).toBeInTheDocument();
    expect(within(pastel).getByText(/Informe o CFOP/)).toBeInTheDocument();
    const coxinha = screen.getByText("Coxinha").closest(".impostos-admin__item");
    expect(within(coxinha).getByText("Pronto")).toBeInTheDocument();
    expect(screen.queryByText("Massa")).toBeNull();
    expect(screen.queryByText(/·/)).toBeNull();
  });
});

describe("<ImpostosAdmin>, mesmo imposto para a categoria inteira (F-2)", () => {
  it("marca a categoria, aplica o imposto de um produto pronto a todos numa gravação só", async () => {
    const user = userEvent.setup();
    render(<ImpostosAdmin />);
    await screen.findByText("1 pronto");
    await user.click(screen.getByRole("checkbox", { name: "Marcar todos de Salgados" }));
    expect(screen.getByText("3 produtos marcados")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aplicar o mesmo imposto" }));
    expect(screen.getByText("Mesmo imposto para 3 produtos")).toBeInTheDocument();
    expect(screen.getByText(/Começa com o imposto de Coxinha/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Aplicar aos 3 produtos/ }));
    await waitFor(() => expect(h.lote).toHaveBeenCalledTimes(1));
    expect(h.lote.mock.calls[0][0]).toEqual([1, 2, 3]);
    expect(await screen.findByText("3 prontos")).toBeInTheDocument();
    expect(screen.queryByText(/produtos marcados/)).toBeNull();
  });

  it("marca produto a produto e desmarca", async () => {
    const user = userEvent.setup();
    render(<ImpostosAdmin />);
    await screen.findByText("1 pronto");
    await user.click(screen.getByRole("checkbox", { name: "Marcar Coca lata" }));
    await user.click(screen.getByRole("checkbox", { name: "Marcar Quibe" }));
    expect(screen.getByText("2 produtos marcados")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Desmarcar todos" }));
    expect(screen.queryByText(/marcados/)).toBeNull();
  });
});
