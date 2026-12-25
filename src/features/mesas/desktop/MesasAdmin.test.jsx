// @vitest-environment jsdom
//
// Refatoração 3: a tela de mesas virou gancho (`useMesasAdmin`) mais as janelas
// de criar e de excluir em arquivos próprios. Ela não tinha teste nenhum; estes
// prendem o caminho que o gerente usa: abrir o mapa, criar mesa, recusar número
// repetido e excluir com confirmação.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";

const banco = vi.hoisted(() => ({ mesas: [] }));
vi.mock("@/features/mesas/dados/mesas", () => ({
  listarMesas: vi.fn(() => Promise.resolve({ data: banco.mesas.map(m => ({ ...m })), error: null })),
  criarMesa: vi.fn((linha) => { banco.mesas.push(linha); return Promise.resolve({ error: null }); }),
  alterarCapacidadeMesa: vi.fn(() => Promise.resolve({ error: null })),
  excluirMesa: vi.fn((numero) => {
    banco.mesas = banco.mesas.filter(m => m.numero !== numero);
    return Promise.resolve({ error: null });
  }),
  salvarLayoutMesas: vi.fn(() => Promise.resolve({ error: null })),
}));

vi.mock("@/features/qrNaMesa/desktop/QrNaMesaPainel", () => ({
  default: ({ onVoltar }) => <div>painel do QR Code<button onClick={onVoltar}>voltar</button></div>,
}));

import { criarMesa, excluirMesa } from "@/features/mesas/dados/mesas";
import MesasAdmin from "./MesasAdmin";

const SZ = { pad: 16, gap: 12, fontSm: 12, fontMd: 14, fontLg: 18, radius: 12 };

async function montar() {
  await act(async () => { render(<MesasAdmin sz={SZ} />); });
}

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };

beforeEach(() => {
  vi.clearAllMocks();
  banco.mesas = [{ numero: "1", capacidade: 4, posicao_x: 1, posicao_y: 1 }];
});

describe("MesasAdmin", () => {
  it("mostra as mesas cadastradas", async () => {
    await montar();
    expect(screen.queryByText("Carregando…")).toBeNull();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("cria uma mesa pela janela e ela aparece no mapa", async () => {
    await montar();
    await clicar(screen.getByRole("button", { name: /Nova Mesa/ }));
    fireEvent.change(screen.getByPlaceholderText("Ex: 1, 2, Varanda A…"), { target: { value: "Varanda A" } });
    await clicar(screen.getByRole("button", { name: "Criar mesa" }));

    expect(criarMesa).toHaveBeenCalledWith(expect.objectContaining({ numero: "Varanda A" }));
    expect(screen.getByText("Varanda A")).toBeInTheDocument();
  });

  it("número repetido não grava e a janela explica", async () => {
    await montar();
    await clicar(screen.getByRole("button", { name: /Nova Mesa/ }));
    fireEvent.change(screen.getByPlaceholderText("Ex: 1, 2, Varanda A…"), { target: { value: "1" } });
    await clicar(screen.getByRole("button", { name: "Criar mesa" }));

    expect(criarMesa).not.toHaveBeenCalled();
    expect(screen.getByText("Já existe uma mesa com este número/nome.")).toBeInTheDocument();
  });

  // TD023: os botões só apareciam com o mouse em cima, e na tela de toque a
  // ação ficava escondida para quem não sabia que ela existia.
  it("editar e remover aparecem sem passar o mouse, em cada mesa", async () => {
    await montar();
    const cartao = screen.getByText("1").closest("[draggable]");
    expect(within(cartao).getByRole("button", { name: "Editar mesa 1" })).toBeInTheDocument();
    expect(within(cartao).getByRole("button", { name: "Remover mesa 1" })).toBeInTheDocument();
  });

  it("editar pelo botão do cartão abre a janela da mesa, sem passar o mouse", async () => {
    await montar();
    await clicar(screen.getByRole("button", { name: "Editar mesa 1" }));
    expect(screen.getByDisplayValue("1")).toBeInTheDocument();
  });

  it("excluir pede confirmação e só então remove", async () => {
    await montar();
    await clicar(screen.getByTitle("Remover"));
    expect(excluirMesa).not.toHaveBeenCalled();

    await clicar(screen.getByRole("button", { name: "Sim, remover" }));
    expect(excluirMesa).toHaveBeenCalledWith("1");
    expect(screen.queryByTitle("Remover")).toBeNull();
  });
});

// Rodada 301: o QR Code na mesa mora na área de Mesas.
describe("QR Code na mesa", () => {
  it("abre pelo cabeçalho e volta para o mapa, sem perder o que foi arrastado", async () => {
    await montar();
    await clicar(screen.getByRole("button", { name: "QR Code na mesa" }));
    expect(await screen.findByText("painel do QR Code")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar mesa 1" })).toBeNull();
    await clicar(screen.getByRole("button", { name: "voltar" }));
    expect(screen.getByRole("button", { name: "Editar mesa 1" })).toBeInTheDocument();
  });

  it("excluir a mesa avisa que o QR Code dela para", async () => {
    await montar();
    await clicar(screen.getByTitle("Remover"));
    expect(screen.getByText(/Se ela tem QR Code, o impresso para de funcionar/)).toBeInTheDocument();
  });
});
