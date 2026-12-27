// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g4): /app/delivery pedia a permissão de
// produtos, e o caixa que abria a tela era mandado de volta para a Frente de
// Caixa. A rota usa a mesma regra da central (regras/acessoAoDelivery.js).
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/components/desktop/UpgradeNecessario", () => ({ default: ({ label }) => <div>Plano sem {label}</div> }));

import { setAppMock } from "@/test/mockApp";
import { getPermissions } from "@/constants/roles";
import RotaDoDelivery from "./RotaDoDelivery";

const usuario = (role, extra = {}) => ({
  id: 5, username: role, role, permissions: { ...getPermissions(role), ...extra },
});

function montar() {
  render(
    <MemoryRouter initialEntries={["/app/delivery"]}>
      <Routes>
        <Route
          path="/app/delivery"
          element={(
            <RotaDoDelivery requiredPermission="produtos" requiredModulo="delivery" moduloLabel="Delivery">
              <div>Tela do delivery</div>
            </RotaDoDelivery>
          )}
        />
        <Route path="/app/pdv" element={<div>Frente de Caixa</div>} />
        <Route path="/palm" element={<div>Palm</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  setAppMock({ moduloHabilitado: () => true });
});

describe("RotaDoDelivery", () => {
  it("o caixa entra na tela do delivery, mesmo sem a permissão de produtos", () => {
    setAppMock({ currentUser: usuario("caixa"), moduloHabilitado: () => true });
    montar();
    expect(screen.getByText("Tela do delivery")).toBeInTheDocument();
  });

  it("o garçom sem a permissão de produtos volta para a tela dele", () => {
    setAppMock({ currentUser: usuario("garcom"), moduloHabilitado: () => true });
    montar();
    expect(screen.queryByText("Tela do delivery")).not.toBeInTheDocument();
    expect(screen.getByText("Palm")).toBeInTheDocument();
  });

  it("o garçom com a permissão de produtos entra, para a configuração", () => {
    setAppMock({ currentUser: usuario("garcom", { produtos: true }), moduloHabilitado: () => true });
    montar();
    expect(screen.getByText("Tela do delivery")).toBeInTheDocument();
  });

  it("plano sem o módulo: o gerente vê o convite do plano, como antes", () => {
    setAppMock({ currentUser: usuario("gerente"), moduloHabilitado: (m) => m !== "delivery" });
    montar();
    expect(screen.getByText("Plano sem Delivery")).toBeInTheDocument();
  });

  it("a rota /app/delivery do estabelecimento usa esta regra", () => {
    const rotas = readFileSync(join(__dirname, "..", "..", "..", "app", "rotas", "estabelecimento.jsx"), "utf8");
    expect(rotas).toMatch(/telaDoApp\("delivery", DeliveryPage, "produtos", MODULOS\.DELIVERY, "Delivery", RotaDoDelivery\)/);
  });
});
