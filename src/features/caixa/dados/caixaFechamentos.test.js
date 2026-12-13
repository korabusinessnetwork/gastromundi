// D-20: a carga lê só os fechamentos recentes, não o histórico inteiro com o
// JSON de cada um.
import { describe, it, expect, vi } from "vitest";

const chamadas = vi.hoisted(() => []);
vi.mock("@/lib/supabase", () => {
  const b = {
    select: (...a) => { chamadas.push(["select", ...a]); return b; },
    order: (...a) => { chamadas.push(["order", ...a]); return b; },
    limit: (...a) => { chamadas.push(["limit", ...a]); return Promise.resolve({ data: [], error: null }); },
  };
  return { supabase: { from: () => b } };
});

import { listarFechamentos, LIMITE_FECHAMENTOS } from "./caixa";

describe("listarFechamentos", () => {
  it("traz os mais recentes, com limite", async () => {
    await listarFechamentos();
    expect(chamadas).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(chamadas).toContainEqual(["limit", LIMITE_FECHAMENTOS]);
    expect(LIMITE_FECHAMENTOS).toBeGreaterThanOrEqual(365);
  });
});
