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
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { tokenDe } from "@/test/sessaoDeTeste";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import { buscarConfigImpressao, lerConfigImpressaoGravada, mudarConfigImpressao } from "./impressao";

const CHAVE = "kora.cache.config_impressao.v1";
const guardada = () => JSON.parse(localStorage.getItem(CHAVE));
const semRede = () => ({ data: null, error: { message: "rede" } });
const vezesQuePerguntou = (nome) => mockSupabase.current.calls.filter((c) => c.rpc === nome && !c.method).length;

let banco;
beforeEach(() => {
  localStorage.clear();
  mockSupabase.current.reset();
  banco = instalarBancoDaConfig(mockSupabase.current);
});

describe("cópia local da configuração de impressão", () => {
  it("formato antigo, sem carimbo, é ignorado quando o banco falha", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ marcaDoTeste: "antigo" }));
    banco.aoLer = semRede;
    const { data, error } = await buscarConfigImpressao();
    expect(data.marcaDoTeste).toBeUndefined();
    expect(error).not.toBeNull();
  });

  it("cópia carimbada do mesmo estabelecimento continua valendo", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ __tenant: "t1", valor: { marcaDoTeste: "meu" } }));
    banco.aoLer = semRede;
    const { data, error } = await buscarConfigImpressao();
    expect(data.marcaDoTeste).toBe("meu");
    expect(error).toBeNull();
  });

  it("a cópia guardada por um estabelecimento não vale para o outro", async () => {
    banco.t1.config_impressao = { cnpj: "CNPJ do t1" };
    await buscarConfigImpressao();
    banco.aoLer = semRede;
    expect((await buscarConfigImpressao()).data.cnpj).toBe("CNPJ do t1");

    banco.entrar("t2");
    banco.aoLer = semRede;
    const { data, error } = await buscarConfigImpressao();
    expect(data.cnpj || "").toBe("");
    expect(error).not.toBeNull();
  });

  it("sem internet e com o login vencido, continua valendo a do estabelecimento do token guardado", async () => {
    banco.t1.config_impressao = { cnpj: "CNPJ do t1", rodapePersonalizado: "Volte sempre" };
    await buscarConfigImpressao();
    banco.vencerLogin(); // venceu, e sem internet não há como renovar

    const { data, error } = await buscarConfigImpressao();
    expect(data.rodapePersonalizado).toBe("Volte sempre");
    expect(error).toBeNull();

    // E sem token nenhum (a pessoa saiu), não vale para quem estiver na tela.
    localStorage.removeItem("sb-teste-auth-token");
    expect((await buscarConfigImpressao()).data.cnpj || "").toBe("");
  });

  // Rodada 254: com o login vencido e internet, o banco responde vazio SEM erro.
  describe("leitura vazia sem erro não apaga a cópia, e o papel continua saindo por ela", () => {
    const MINHA = { rodapePersonalizado: "Volte sempre", imprimirAoLancar: false };
    it.each([
      ["com o login vencido", () => banco.vencerLogin()],
      ["com a mensalidade bloqueada", () => {
        banco.t1 = {};
        mockSupabase.current.setRpcResult("assinatura_atual_ativa", { data: false, error: null });
      }],
      ["com outra aba em outro estabelecimento no meio da leitura", () => {
        mockSupabase.current.auth.getSession.mockResolvedValueOnce({ data: { session: { access_token: tokenDe({ tenantId: "t2" }) } } });
      }],
    ])("%s", async (_, preparar) => {
      banco.t1.config_impressao = MINHA;
      await buscarConfigImpressao();
      preparar();
      const { data, error } = await buscarConfigImpressao();
      expect(data).toMatchObject(MINHA);
      expect(error).toBeNull();
      expect(guardada()).toEqual({ __tenant: "t1", valor: MINHA });
    });
  });

  it("vazio de verdade limpa a cópia: quem voltou à configuração de fábrica não imprime pela antiga", async () => {
    banco.t1.config_impressao = { rodapePersonalizado: "Volte sempre" };
    await buscarConfigImpressao();
    delete banco.t1.config_impressao;
    expect((await buscarConfigImpressao()).data.rodapePersonalizado).toBe("Obrigado pela preferência!");
    expect(guardada().valor).toEqual({});
  });

  // Imprimir não pode ficar mais lento nem depender de mais uma resposta.
  it("quem nunca configurou nada imprime no padrão com uma ida só ao servidor", async () => {
    const { data, error } = await buscarConfigImpressao();
    expect(error).toBeNull();
    expect(data).toMatchObject({ imprimirAoLancar: true, pontosImpressao: [{ id: "p1", nome: "Cozinha" }] });
    expect(vezesQuePerguntou("assinatura_atual_ativa")).toBe(0);
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });

  it("quem vai dizer na tela que não há configuração pede a prova: sem ela, é falha", async () => {
    expect((await buscarConfigImpressao({ comProva: true })).error).toBeNull();
    mockSupabase.current.setRpcResult("assinatura_atual_ativa", { data: false, error: null });
    expect((await buscarConfigImpressao({ comProva: true })).error).toBeTruthy();
  });

  it("a cópia vazia que a versão antiga deixou no aparelho não conta como configuração", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ __tenant: "t1", valor: {} }));
    banco.vencerLogin();
    expect((await buscarConfigImpressao()).error).toBeTruthy();
  });

  it("salvar que termina depois da troca de login guarda com o carimbo de quem salvou, e no banco de quem salvou", async () => {
    const { data: antes } = await lerConfigImpressaoGravada("t1");
    banco.aoGravar = (responder) => { banco.entrar("t2"); return responder(); };
    await mudarConfigImpressao({ tenantId: "t1", tinhaAlgo: false, antes, depois: { imprimirAoLancar: false } });
    expect(guardada()).toEqual({ __tenant: "t1", valor: { imprimirAoLancar: false } });
    expect(banco.t1.config_impressao).toEqual({ imprimirAoLancar: false });
    expect(banco.t2).toEqual({});
  });
});
