import { describe, it, expect } from "vitest";
import {
  PERMISSION_KEYS,
  PERMISSION_LABELS,
  getPermissions,
  mesclarPermissoes,
  calcularOverride,
  PERMISSION_DESCRICOES,
  ROLE_FEATURES,
  montarMapaCargos,
  permissaoFixaDoCargo,
  permissaoServeAoCargo,
  ajusteQueVale,
  comPermissoesDoCargo,
} from "./roles";

describe("PERMISSION_KEYS / LABELS", () => {
  it("todas as chaves têm rótulo", () => {
    for (const k of PERMISSION_KEYS) {
      expect(PERMISSION_LABELS[k]).toBeTruthy();
    }
  });

  it("cobre exatamente as chaves do mapa de um cargo", () => {
    const doCargo = Object.keys(getPermissions("admin")).sort();
    expect([...PERMISSION_KEYS].sort()).toEqual(doCargo);
  });
});

// Run 5, leva 2 — o fallback antigo era garçom, e garçom NÃO é vazio: tem
// palm, cozinha e clientes. Qualquer role fora da tabela (typo no banco, cargo
// novo criado antes da matriz, o papel `plataforma` do Console) entrava num
// estabelecimento com essas três liberadas. Cargo desconhecido = nada.
describe("getPermissions, cargo desconhecido falha FECHADO (leva 2)", () => {
  const semNada = (mapa) => {
    expect(Object.keys(mapa).sort()).toEqual([...PERMISSION_KEYS].sort());
    for (const k of PERMISSION_KEYS) expect(mapa[k]).toBe(false);
  };

  it("cargo que não existe não recebe nenhuma permissão", () => {
    semNada(getPermissions("supervisor"));
  });

  it("papel `plataforma` (Console) não ganha acesso ao app do tenant", () => {
    semNada(getPermissions("plataforma"));
  });

  it("typo no cargo não vira garçom", () => {
    semNada(getPermissions("gerennte"));
    expect(getPermissions("gerennte").palm).toBe(false);
    expect(getPermissions("gerennte").cozinha).toBe(false);
    expect(getPermissions("gerennte").clientes).toBe(false);
  });

  it("null, undefined e string vazia não recebem nada", () => {
    semNada(getPermissions(null));
    semNada(getPermissions(undefined));
    semNada(getPermissions(""));
  });

  it("chave herdada do Object.prototype não vira cargo", () => {
    semNada(getPermissions("constructor"));
    semNada(getPermissions("toString"));
    semNada(getPermissions("__proto__"));
  });

  it("os quatro cargos reais continuam intactos", () => {
    expect(getPermissions("garcom").palm).toBe(true);
    expect(getPermissions("garcom").pdv).toBe(false);
    expect(getPermissions("caixa").pdv).toBe(true);
    expect(getPermissions("gerente").financeiro).toBe(true);
    expect(getPermissions("gerente").configuracoes).toBe(false);
    expect(getPermissions("admin").configuracoes).toBe(true);
  });

  it("o mapa fechado é imutável, ninguém liga permissão nele por acidente", () => {
    const mapa = getPermissions("inexistente");
    expect(() => { mapa.pdv = true; }).toThrow();
    expect(getPermissions("outro-inexistente").pdv).toBe(false);
  });
});

describe("mesclarPermissoes", () => {
  it("sem override, retorna o mapa do cargo (completo, booleano)", () => {
    const base = getPermissions("caixa");
    const out = mesclarPermissoes(base, null);
    for (const k of PERMISSION_KEYS) expect(out[k]).toBe(!!base[k]);
  });

  it("override manda quando a chave está presente", () => {
    const base = getPermissions("caixa"); // relatorio:false
    const out = mesclarPermissoes(base, { relatorio: true });
    expect(out.relatorio).toBe(true);
    expect(out.pdv).toBe(true); // herdado do cargo
  });

  it("ignora chaves desconhecidas no override", () => {
    const base = getPermissions("garcom");
    const out = mesclarPermissoes(base, { hackzone: true });
    expect(out).not.toHaveProperty("hackzone");
  });

  it("sempre devolve todas as chaves como booleano, mesmo com base parcial", () => {
    const out = mesclarPermissoes({ pdv: true }, null);
    expect(out.pdv).toBe(true);
    expect(out.financeiro).toBe(false);
    expect(Object.keys(out).sort()).toEqual([...PERMISSION_KEYS].sort());
  });
});

describe("calcularOverride", () => {
  it("retorna null quando o desejado é igual ao cargo", () => {
    const base = getPermissions("gerente");
    expect(calcularOverride({ ...base }, base)).toBeNull();
  });

  it("captura só as chaves que diferem do cargo", () => {
    const base = getPermissions("caixa"); // relatorio:false, pdv:true
    const desejado = mesclarPermissoes(base, { relatorio: true });
    const ov = calcularOverride(desejado, base);
    expect(ov).toEqual({ relatorio: true });
  });

  it("captura tanto liberação quanto restrição", () => {
    const base = getPermissions("gerente"); // financeiro:true, configuracoes:false
    const desejado = mesclarPermissoes(base, { financeiro: false, configuracoes: true }, "gerente");
    const ov = calcularOverride(desejado, base);
    expect(ov).toEqual({ financeiro: false, configuracoes: true });
  });

  it("ida-e-volta: mesclar(base, calcularOverride(x, base)) reproduz x", () => {
    const base = getPermissions("garcom");
    const desejado = mesclarPermissoes(base, { pdv: true, financeiro: true });
    const ov = calcularOverride(desejado, base);
    expect(mesclarPermissoes(base, ov)).toEqual(desejado);
  });
});

// Rodada 218: a permissão "Jarvas" (conversar com o Jarvas e cadastrar o
// cardápio pelo PDF). Ligada por padrão para admin e gerente, desligada para
// os outros cargos, com rótulo e descrição na tela de Usuários. O banco lê a
// mesma regra (jarvas_quem_cadastra_cardapio, 20270218, e
// jarvas_portas_do_login, 20270222).
describe("permissão Jarvas (rodada 218)", () => {
  it("existe na lista dos editores, com rótulo e descrição sem travessão", () => {
    expect(PERMISSION_KEYS).toContain("jarvas");
    expect(PERMISSION_LABELS.jarvas).toBe("Jarvas, o assistente");
    expect(PERMISSION_DESCRICOES.jarvas).toMatch(/cardápio/);
    expect(`${PERMISSION_LABELS.jarvas} ${PERMISSION_DESCRICOES.jarvas}`).not.toMatch(/—/);
  });

  it("ligada por padrão para admin e gerente, desligada para caixa e garçom", () => {
    expect(getPermissions("admin").jarvas).toBe(true);
    expect(getPermissions("gerente").jarvas).toBe(true);
    expect(getPermissions("caixa").jarvas).toBe(false);
    expect(getPermissions("garcom").jarvas).toBe(false);
  });

  it("cargo desconhecido não ganha a permissão", () => {
    expect(getPermissions("supervisor").jarvas).toBe(false);
  });

  it("a descrição diz o que a permissão libera e para quem vale (rodadas 217 e 222)", () => {
    // Desde a rodada 222 a mesma chave corta também a conversa com o Jarvas
    // (decidirPortasDoJarvas na função de borda e jarvas_portas_do_login no
    // banco), e desde a 217 esconde o Jarvas inteiro: o sino com os avisos, as
    // perguntas prontas e a pergunta ao assistente. Quem desliga a chave para
    // impedir a importação tira tudo isso: a tela tem de dizer. O interruptor
    // ligado para caixa ou garçom continua sem efeito, por isso a descrição
    // diz para quem vale.
    expect(PERMISSION_DESCRICOES.jarvas).toBe(
      "Ver o Jarvas: os avisos, as perguntas prontas e as perguntas ao assistente. Com Cadastro de produtos, também cadastra o cardápio pelo PDF. Vale para gerente e administrador.",
    );
    expect(PERMISSION_DESCRICOES.jarvas).toMatch(/avisos/);
    expect(PERMISSION_DESCRICOES.jarvas).toMatch(/perguntas prontas/);
    expect(PERMISSION_DESCRICOES.jarvas).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("a matriz salva antes da permissão existir (sem a chave) segue o padrão do cargo", () => {
    const salvaAntes = { pdv: true, palm: true, relatorio: true, produtos: true };
    expect(mesclarPermissoes(mesclarPermissoes(getPermissions("gerente"), salvaAntes), null).jarvas).toBe(true);
  });

  it("o gerente pode ter a permissão tirada só para ele", () => {
    expect(mesclarPermissoes(getPermissions("gerente"), { jarvas: false }).jarvas).toBe(false);
  });

  it("aparece na lista do que o cargo faz, para gerente e admin", () => {
    expect(ROLE_FEATURES.gerente).toContain("Jarvas, o assistente");
    expect(ROLE_FEATURES.admin).toContain("Jarvas, o assistente");
    expect(ROLE_FEATURES.caixa).not.toContain("Jarvas, o assistente");
  });
});

// Rodada 297 (g1): o único administrador desmarcava Configurações no próprio
// cadastro, salvava e perdia a tela de Usuários. Só uma correção no banco
// devolvia o acesso. A coluna do administrador na matriz por cargo já era
// travada; o ajuste por pessoa passa a ser também.
describe("o administrador nunca perde Configurações (rodada 297)", () => {
  it("o ajuste por pessoa que tira Configurações do administrador não vale", () => {
    const efetivo = mesclarPermissoes(getPermissions("admin"), { configuracoes: false }, "admin");
    expect(efetivo.configuracoes).toBe(true);
  });

  it("os outros ajustes do administrador continuam valendo", () => {
    const efetivo = mesclarPermissoes(getPermissions("admin"), { configuracoes: false, financeiro: false }, "admin");
    expect(efetivo.financeiro).toBe(false);
    expect(efetivo.configuracoes).toBe(true);
  });

  it("nem a linha do administrador na matriz do estabelecimento tira Configurações", () => {
    const mapa = montarMapaCargos([{ role: "admin", permissions: { configuracoes: false } }]);
    expect(mapa.admin.configuracoes).toBe(true);
  });

  it("para os outros cargos, o ajuste por pessoa continua tirando Configurações", () => {
    const efetivo = mesclarPermissoes({ ...getPermissions("gerente"), configuracoes: true }, { configuracoes: false }, "gerente");
    expect(efetivo.configuracoes).toBe(false);
  });

  it("só Configurações é fixa, e só para o administrador", () => {
    expect(permissaoFixaDoCargo("admin", "configuracoes")).toBe(true);
    expect(permissaoFixaDoCargo("admin", "financeiro")).toBe(false);
    expect(permissaoFixaDoCargo("gerente", "configuracoes")).toBe(false);
    expect(permissaoFixaDoCargo("constructor", "configuracoes")).toBe(false);
  });

  it("o ajuste gravado do administrador perde a chave fixa, e o que sobra vazio volta a seguir o cargo", () => {
    expect(ajusteQueVale("admin", { configuracoes: false })).toBeNull();
    expect(ajusteQueVale("admin", { configuracoes: false, financeiro: false })).toEqual({ financeiro: false });
    expect(ajusteQueVale("gerente", { configuracoes: true })).toEqual({ configuracoes: true });
    expect(ajusteQueVale("admin", null)).toBeNull();
  });
});

// A matriz do estabelecimento sobre o padrão do roles.js. Morava dentro da carga
// (CoordenacaoDaCarga) e passou a ser lida também ao abrir a sessão (rodada 297).
describe("montarMapaCargos", () => {
  it("sem linhas, cada cargo fica com o padrão", () => {
    const mapa = montarMapaCargos([]);
    for (const cargo of ["admin", "gerente", "caixa", "garcom"]) expect(mapa[cargo]).toEqual(getPermissions(cargo));
  });

  it("a linha do estabelecimento muda só as chaves que traz", () => {
    const mapa = montarMapaCargos([{ role: "caixa", permissions: { relatorio: true } }]);
    expect(mapa.caixa.relatorio).toBe(true);
    expect(mapa.caixa.pdv).toBe(true);
    expect(mapa.gerente).toEqual(getPermissions("gerente"));
  });

  it("linha sem cargo é ignorada, e lista ausente é o mesmo que vazia", () => {
    expect(montarMapaCargos([{ permissions: { pdv: false } }]).caixa.pdv).toBe(true);
    expect(montarMapaCargos(null).garcom).toEqual(getPermissions("garcom"));
  });
});

// Rodada 318 (TD081, decisão do dono de 2026-12-29, "Parar de oferecer"): preço e
// cardápio são do gerente e do administrador. O banco nunca aceitou essa gravação do
// caixa nem do garçom, e a tela oferecia a permissão a eles assim mesmo.
describe("Cadastro de produtos é só do gerente e do administrador (rodada 318)", () => {
  it.each(["caixa", "garcom"])("%s: nem a matriz do estabelecimento nem o ajuste da pessoa ligam", (cargo) => {
    const mapa = montarMapaCargos([{ role: cargo, permissions: { ...getPermissions(cargo), produtos: true, relatorio: true } }]);
    expect(mapa[cargo].produtos).toBe(false);
    const efetivo = mesclarPermissoes(mapa[cargo], { produtos: true, estoque: true }, cargo);
    expect(efetivo.produtos).toBe(false);
    // As outras permissões da matriz e da pessoa continuam valendo.
    expect(efetivo.relatorio).toBe(true);
    expect(efetivo.estoque).toBe(true);
    // Nem com a base que ainda diz sim (a guardada por uma versão anterior).
    expect(mesclarPermissoes({ ...getPermissions(cargo), produtos: true }, null, cargo).produtos).toBe(false);
  });

  it.each(["gerente", "admin"])("%s: continua como é, ligada de fábrica e podendo ser tirada e devolvida", (cargo) => {
    expect(montarMapaCargos([])[cargo].produtos).toBe(true);
    const semProdutos = montarMapaCargos([{ role: cargo, permissions: { ...getPermissions(cargo), produtos: false } }])[cargo];
    expect(semProdutos.produtos).toBe(false);
    expect(mesclarPermissoes(semProdutos, { produtos: true }, cargo).produtos).toBe(true);
    expect(mesclarPermissoes(getPermissions(cargo), { produtos: false }, cargo).produtos).toBe(false);
  });

  it("cargo desconhecido, ou quem chama sem dizer o cargo, não ganha", () => {
    expect(mesclarPermissoes({ produtos: true }, { produtos: true }, "supervisor").produtos).toBe(false);
    expect(mesclarPermissoes({ produtos: true }, { produtos: true }).produtos).toBe(false);
    expect(montarMapaCargos([{ role: "supervisor", permissions: { produtos: true } }]).supervisor.produtos).toBe(false);
  });

  it("permissaoServeAoCargo: só Cadastro de produtos tem dono; as outras servem a todos os cargos", () => {
    for (const cargo of ["garcom", "caixa", "gerente", "admin"]) {
      const servem = PERMISSION_KEYS.filter((k) => permissaoServeAoCargo(cargo, k));
      const esperadas = ["gerente", "admin"].includes(cargo) ? PERMISSION_KEYS : PERMISSION_KEYS.filter((k) => k !== "produtos");
      expect(servem, cargo).toEqual(esperadas);
    }
    expect(permissaoServeAoCargo("caixa", "constructor")).toBe(true);
  });

  it("o ajuste salvo da pessoa perde só o Cadastro de produtos ligado, e as outras exceções ficam", () => {
    expect(ajusteQueVale("caixa", { produtos: true, relatorio: true, clientes: false })).toEqual({ relatorio: true, clientes: false });
    expect(ajusteQueVale("garcom", { produtos: true })).toBeNull();
    expect(ajusteQueVale("gerente", { produtos: true })).toEqual({ produtos: true });
    expect(ajusteQueVale("gerente", { produtos: false })).toEqual({ produtos: false });
  });

  it("o gerente sem Cadastro de produtos que vira caixa não o ganha se voltar a gerente: a retirada fica guardada", () => {
    const guardado = ajusteQueVale("caixa", { produtos: false });
    expect(guardado).toEqual({ produtos: false });
    expect(mesclarPermissoes(getPermissions("gerente"), guardado, "gerente").produtos).toBe(false);
  });

  it("a pessoa guardada na aba por uma versão anterior volta sem a permissão que o cargo não pode ter", () => {
    const caixa = { id: 5, name: "Bia", role: "caixa", permissoesOverride: { produtos: true }, permissions: { ...getPermissions("caixa"), produtos: true, relatorio: true } };
    const lida = comPermissoesDoCargo(caixa);
    expect(lida.permissions).toEqual({ ...getPermissions("caixa"), relatorio: true });
    expect(lida).toMatchObject({ id: 5, name: "Bia", role: "caixa" });
    const gerente = { id: 6, role: "gerente", permissions: { ...getPermissions("gerente"), financeiro: false } };
    expect(comPermissoesDoCargo(gerente)).toEqual(gerente);
    expect(comPermissoesDoCargo(null)).toBeNull();
  });

  it("a descrição diz para quem vale, como a do Jarvas", () => {
    expect(PERMISSION_DESCRICOES.produtos).toBe("Criar e editar produtos do cardápio. Vale para gerente e administrador.");
  });
});
