import { describe, it, expect } from "vitest";
import { getPermissions, mesclarPermissoes, montarMapaCargos } from "@/constants/roles";
import { cadastroRelidoSemMatriz } from "./meuCadastroRelido";

// Ajuste 1 da revisão da rodada 297: a releitura do próprio cadastro (na
// renovação do token e na gravação recusada) leu o cadastro, mas não a matriz
// "Permissões por cargo". As permissões pelo padrão do cargo não podem valer
// como se fossem a matriz do estabelecimento.

const comPadrao = (u) => ({ ...u, permissions: mesclarPermissoes(getPermissions(u.role), u.permissoesOverride, u.role) });

// A matriz do estabelecimento dá Relatórios ao garçom, que de fábrica não tem.
const matrizCarregada = montarMapaCargos([{ role: "garcom", permissions: { palm: true, relatorio: true } }]);

describe("o cadastro relido sem a matriz por cargo (ajuste 1 da revisão da rodada 297)", () => {
  it("com a matriz já carregada, a base é ela, e não o padrão do cargo", () => {
    const relido = comPadrao({ id: 2, name: "Garçom", role: "garcom", permissoesOverride: null });
    const naTela = { ...relido, permissions: mesclarPermissoes(matrizCarregada.garcom, null, "garcom") };

    const r = cadastroRelidoSemMatriz({ relido, naTela, matrizCarregada });

    expect(r.permissions.relatorio).toBe(true);
    expect(r.permissions).toEqual(naTela.permissions);
  });

  it("o ajuste por pessoa que mudou vale por cima da matriz já carregada", () => {
    const relido = comPadrao({ id: 2, name: "Garçom", role: "garcom", permissoesOverride: { cozinha: false } });
    const naTela = { ...relido, permissoesOverride: null, permissions: mesclarPermissoes(matrizCarregada.garcom, null, "garcom") };

    const r = cadastroRelidoSemMatriz({ relido, naTela, matrizCarregada });

    expect(r.permissoesOverride).toEqual({ cozinha: false });
    expect(r.permissions.cozinha).toBe(false);
    expect(r.permissions.relatorio).toBe(true);
  });

  it("o cargo novo usa a linha dele na matriz já carregada", () => {
    const relido = comPadrao({ id: 1, name: "Ex-gerente", role: "garcom", permissoesOverride: null });
    const naTela = { ...relido, role: "gerente", permissions: getPermissions("gerente") };

    const r = cadastroRelidoSemMatriz({ relido, naTela, matrizCarregada });

    expect(r.role).toBe("garcom");
    expect(r.permissions.relatorio).toBe(true);
    expect(r.permissions.pdv).toBe(false);
  });

  it("sem matriz carregada e com o mesmo cargo, as permissões da tela ficam como estão", () => {
    const naTela = { id: 2, name: "Garçom", role: "garcom", permissoesOverride: null, permissions: { ...getPermissions("garcom"), relatorio: true } };
    const relido = comPadrao({ id: 2, name: "Garçom Silva", role: "garcom", permissoesOverride: { cozinha: false } });

    const r = cadastroRelidoSemMatriz({ relido, naTela, matrizCarregada: {} });

    expect(r.name).toBe("Garçom Silva");
    expect(r.permissions).toBe(naTela.permissions);
    expect(r.permissoesOverride).toBe(naTela.permissoesOverride);
  });

  it("sem matriz carregada e com o cargo mudado, vale o padrão do cargo novo", () => {
    const naTela = { id: 50, name: "Admin", role: "admin", permissoesOverride: null, permissions: getPermissions("admin") };
    const relido = comPadrao({ id: 50, name: "Admin", role: "gerente", permissoesOverride: null });

    const r = cadastroRelidoSemMatriz({ relido, naTela, matrizCarregada: null });

    expect(r).toBe(relido);
    expect(r.permissions.configuracoes).toBe(false);
  });

  it("a permissão fixa do administrador vale também aqui", () => {
    const admin = montarMapaCargos([]).admin;
    const relido = comPadrao({ id: 50, name: "Admin", role: "admin", permissoesOverride: { configuracoes: false } });

    const r = cadastroRelidoSemMatriz({ relido, naTela: null, matrizCarregada: { admin } });

    expect(r.permissions.configuracoes).toBe(true);
  });
});
