// @vitest-environment jsdom
//
// Bloco Vigia do banco do Console (X-16). Protege: mudança por fora aparece
// como alerta com a lista; leitura que falha diz que não sabe e deixa tentar
// de novo, sem mostrar um "tudo certo" que ninguém conferiu.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const ler = vi.hoisted(() => vi.fn());
vi.mock("@/features/console/dados/vigia", () => ({ lerVigiaDoBanco: ler }));

import VigiaDoBanco from "./VigiaDoBanco";

beforeEach(() => ler.mockReset());

describe("VigiaDoBanco", () => {
  it("mostra o alerta com o que mudou", async () => {
    ler.mockResolvedValue({ error: null, data: {
      ultima_conferencia: new Date().toISOString(), total_abertas: 1,
      divergencias: [{ objeto: "função verificar_senha_admin(text,text)", tipo: "funcao", situacao: "mudou", achada_em: new Date().toISOString() }],
    } });
    render(<VigiaDoBanco />);
    expect(await screen.findByRole("alert")).toHaveTextContent("1 mudança no banco fora das atualizações registradas");
    expect(screen.getByText("função verificar_senha_admin(text,text)")).toBeInTheDocument();
    expect(screen.getByText("Mudou")).toBeInTheDocument();
  });

  it("tudo certo quando o banco bate com o registrado", async () => {
    ler.mockResolvedValue({ error: null, data: {
      ultima_conferencia: new Date().toISOString(), total_abertas: 0, divergencias: [],
      referencia: { migration: "20270121_vigia_do_banco" },
    } });
    render(<VigiaDoBanco />);
    expect(await screen.findByText("O banco bate com as atualizações registradas")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("erro de leitura oferece tentar de novo, e a nova leitura vale", async () => {
    ler.mockResolvedValueOnce({ data: null, error: { message: "rede" } });
    render(<VigiaDoBanco />);
    expect(await screen.findByText("Não deu para ler a conferência do banco")).toBeInTheDocument();

    ler.mockResolvedValueOnce({ error: null, data: { ultima_conferencia: new Date().toISOString(), total_abertas: 0, divergencias: [] } });
    await userEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    expect(await screen.findByText("O banco bate com as atualizações registradas")).toBeInTheDocument();
    expect(ler).toHaveBeenCalledTimes(2);
  });
});
