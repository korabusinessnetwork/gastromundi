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

//
// Ajuste da revisão: o carimbo sai do token guardado neste navegador, mesmo
// vencido. Sem internet há mais tempo que a validade do login, o `getSession`
// não devolve sessão nenhuma, e a configuração guardada era ignorada: o papel
// saía no padrão de fábrica, sem a letra, o corte nem o endereço da casa.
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
  localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: banco.sessao.access_token }));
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

  it("sem internet e com o login vencido, continua valendo a do estabelecimento do token guardado", async () => {
    banco.leitura = { data: { value: { cnpj: "CNPJ do t1", rodapePersonalizado: "Volte sempre" } }, error: null };
    await buscarConfigImpressao();
    banco.leitura = REDE_CAIDA;
    banco.sessao = null; // venceu, e sem internet não há como renovar

    const { data, error } = await buscarConfigImpressao();
    expect(data.rodapePersonalizado).toBe("Volte sempre");
    expect(error).toBeNull();

    // E sem token nenhum (a pessoa saiu), não vale para quem estiver na tela.
    localStorage.removeItem("sb-teste-auth-token");
    expect((await buscarConfigImpressao()).data.cnpj || "").toBe("");
  });

  it("salvar que termina depois da troca de login guarda com o carimbo de quem salvou", async () => {
    banco.gravacao = async () => { entrar("t2"); return { error: null }; };
    await salvarConfigImpressao({ cnpj: "CNPJ do t1" });
    expect(JSON.parse(localStorage.getItem(CHAVE)).__tenant).toBe("t1");
  });
});
