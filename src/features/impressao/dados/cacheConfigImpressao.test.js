// @vitest-environment jsdom
// D-19: a cópia local da configuração de impressão sem carimbo de
// estabelecimento (formato antigo) não vale mais: ela podia ser de outro
// estabelecimento que usou o mesmo computador.
//
// Rodada 235: a sessão daqui tem a forma da de verdade. O estabelecimento só
// existe no token; o `session.user` não o traz, e lendo de lá o carimbo era
// sempre nulo: o cache de um estabelecimento (com o endereço e o CNPJ que saem
// no cupom) valia para o outro.
import { describe, it, expect, vi, beforeEach } from "vitest";

const banco = vi.hoisted(() => ({ sessao: null, leitura: null, gravacao: null }));
vi.mock("@/lib/supabase", () => {
  const b = { select: () => b, eq: () => b, maybeSingle: () => Promise.resolve(banco.leitura) };
  return {
    supabase: {
      from: () => ({ ...b, upsert: () => banco.gravacao() }),
      auth: { getSession: () => Promise.resolve({ data: { session: banco.sessao } }) },
    },
  };
});

import { buscarConfigImpressao, salvarConfigImpressao } from "./impressao";

const CHAVE = "kora.cache.config_impressao.v1";
const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const entrar = (tenant) => {
  banco.sessao = {
    access_token: `${b64url({ alg: "HS256" })}.${b64url({ sub: "u1", app_metadata: { tenant_id: tenant } })}.x`,
    user: { id: "u1", app_metadata: { provider: "email" } },
  };
};
const REDE_CAIDA = { data: null, error: { message: "rede" } };

beforeEach(() => {
  localStorage.clear();
  entrar("t1");
  banco.leitura = REDE_CAIDA;
  banco.gravacao = () => Promise.resolve({ error: null });
});

describe("cópia local da configuração de impressão", () => {
  it("formato antigo, sem carimbo, é ignorado quando o banco falha", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ marcaDoTeste: "antigo" }));
    const { data, error } = await buscarConfigImpressao();
    expect(data.marcaDoTeste).toBeUndefined();
    expect(error).not.toBeNull();
  });

  it("cópia carimbada do mesmo estabelecimento continua valendo", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ __tenant: "t1", valor: { marcaDoTeste: "meu" } }));
    const { data, error } = await buscarConfigImpressao();
    expect(data.marcaDoTeste).toBe("meu");
    expect(error).toBeNull();
  });

  it("a cópia guardada por um estabelecimento não vale para o outro", async () => {
    banco.leitura = { data: { value: { cnpj: "CNPJ do t1" } }, error: null };
    await buscarConfigImpressao();
    banco.leitura = REDE_CAIDA;
    expect((await buscarConfigImpressao()).data.cnpj).toBe("CNPJ do t1");

    entrar("t2");
    const { data, error } = await buscarConfigImpressao();
    expect(data.cnpj || "").toBe("");
    expect(error).not.toBeNull();
  });

  it("salvar que termina depois da troca de login guarda com o carimbo de quem salvou", async () => {
    banco.gravacao = async () => { entrar("t2"); return { error: null }; };
    await salvarConfigImpressao({ cnpj: "CNPJ do t1" });
    expect(JSON.parse(localStorage.getItem(CHAVE)).__tenant).toBe("t1");
  });
});
