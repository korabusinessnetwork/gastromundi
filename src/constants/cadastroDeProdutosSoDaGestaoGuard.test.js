/**
 * Guarda da rodada 318 (TD081, decisão do dono de 2026-12-29): a opção Cadastro
 * de produtos não volta para o caixa nem para o garçom.
 *
 * O banco só aceita o gerente e o administrador mudando produto. Quem pode ter a
 * permissão, na tela, tem de ser exatamente quem o banco aceita: se uma migration
 * mudar os cargos, este teste cai, e a decisão volta para o dono.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join, relative } from "path";
import { migracoes, MIGRATIONS_DIR } from "@/test/migracoes";
import { ROLES, ROLE_FEATURES, PERMISSION_KEYS, permissaoServeAoCargo, mesclarPermissoes, montarMapaCargos } from "./roles";

const SRC = join(__dirname, "..");
const semComentario = (fonte) => fonte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

/** Os arquivos do app, sem os testes, com o texto sem comentário. */
function arquivosDoApp() {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.jsx?$/.test(f.name) && !/\.test\.jsx?$/.test(f.name))
    .map((f) => join(f.parentPath ?? f.path, f.name))
    .map((caminho) => [relative(SRC, caminho).split("\\").join("/"), semComentario(readFileSync(caminho, "utf8"))]);
}

/**
 * Os cargos que gravam em `products`, pelas policies permissivas das migrations na
 * ordem em que rodam: a última definição vale. As RESTRICTIVE só estreitam.
 */
function cargosQueGravamProduto() {
  const comandos = /DROP POLICY (?:IF EXISTS )?"?(\w+)"?\s+ON (?:public\.)?products\b|CREATE POLICY "?(\w+)"?\s+ON (?:public\.)?products\b\s+(AS RESTRICTIVE\s+)?FOR (\w+)([\s\S]*?);/g;
  const vivas = new Map();
  for (const nome of migracoes()) {
    const sql = readFileSync(join(MIGRATIONS_DIR, nome), "utf8").replace(/--[^\n]*/g, "");
    for (const m of sql.matchAll(comandos)) {
      if (m[1]) vivas.delete(m[1]);
      else vivas.set(m[2], { restritiva: Boolean(m[3]), comando: m[4].toUpperCase(), corpo: m[5] });
    }
  }
  const cargos = new Set();
  for (const p of vivas.values()) {
    if (p.restritiva || p.comando === "SELECT") continue;
    for (const cargo of Object.keys(ROLES)) if (p.corpo.includes(`'${cargo}'`)) cargos.add(cargo);
  }
  return [...cargos].sort();
}

describe("Cadastro de produtos não volta para o caixa nem para o garçom (rodada 318)", () => {
  it("quem pode ter a permissão é quem o banco deixa mudar produto", () => {
    const doBanco = cargosQueGravamProduto();
    expect(doBanco).toEqual(["admin", "gerente"]);
    expect(Object.keys(ROLES).filter((cargo) => permissaoServeAoCargo(cargo, "produtos")).sort()).toEqual(doBanco);
  });

  it("nenhum cargo nasce com permissão que não serve a ele, nem o guia do cargo promete", () => {
    for (const [cargo, { permissions }] of Object.entries(ROLES)) {
      for (const key of PERMISSION_KEYS) if (!permissaoServeAoCargo(cargo, key)) expect(permissions[key], `${cargo}: ${key}`).toBe(false);
      if (!permissaoServeAoCargo(cargo, "produtos")) expect(ROLE_FEATURES[cargo].join(" "), cargo).not.toMatch(/produto|cardápio/i);
    }
  });

  it("com tudo ligado no banco, na matriz e na pessoa, a permissão efetiva do caixa e do garçom diz não", () => {
    const tudo = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
    const mapa = montarMapaCargos(Object.keys(ROLES).map((role) => ({ role, permissions: tudo })));
    for (const cargo of ["caixa", "garcom"]) expect(mesclarPermissoes(mapa[cargo], tudo, cargo), cargo).toEqual({ ...tudo, produtos: false });
    for (const cargo of ["gerente", "admin"]) expect(mesclarPermissoes(mapa[cargo], tudo, cargo), cargo).toEqual(tudo);
  });

  // Uma tela nova que liste as permissões tem de perguntar se cada uma serve ao
  // cargo, e quem calcula a efetiva tem de dizer o cargo.
  it("toda tela que oferece as permissões pergunta se ela serve ao cargo", () => {
    const oferecem = arquivosDoApp().filter(([nome, fonte]) => nome !== "constants/roles.js" && /\bPERMISSION_KEYS\b/.test(fonte));
    expect(oferecem.map(([nome]) => nome)).toEqual(["features/configuracoes/desktop/UsuariosTab.jsx"]);
    for (const [nome, fonte] of oferecem) {
      expect(fonte, nome).toMatch(/permissaoServeAoCargo\(form\.role, /); // Acesso deste funcionário
      expect(fonte, nome).toMatch(/permissaoServeAoCargo\(r\.id, key\)/); // Permissões por cargo
    }
  });

  it("todo cálculo da permissão efetiva diz de que cargo é", () => {
    const chamadas = arquivosDoApp().flatMap(([nome, fonte]) =>
      [...fonte.matchAll(/(?<!const )\bmesclarPermissoes\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g)].map((m) => [nome, m[1]]));
    expect(chamadas.length).toBeGreaterThanOrEqual(8);
    for (const [nome, argumentos] of chamadas) {
      let nivel = 0;
      const virgulas = [...argumentos].filter((c) => {
        if ("([{".includes(c)) nivel += 1;
        else if (")]}".includes(c)) nivel -= 1;
        return c === "," && nivel === 0;
      }).length;
      expect(virgulas, `${nome}: mesclarPermissoes(${argumentos})`).toBeGreaterThanOrEqual(2);
    }
  });
});
