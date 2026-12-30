/**
 * Guarda das rodadas 318 (TD081) e 319 (TD113), decisões do dono de 2026-12-29 e
 * 2026-12-30, "Parar de oferecer": a tela de permissões só oferece a um cargo o que
 * funciona para ele.
 *
 * Quem decide o que funciona é o banco. Para cada acesso que não é de todos, os
 * cargos que a tela oferece têm de ser exatamente os que o banco aceita nas tabelas e
 * funções principais daquela tela. Se uma migration mudar os cargos, este teste cai,
 * e a decisão volta para o dono, em vez de a lista envelhecer calada.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join, relative } from "path";
import { migracoes, ultimaDefinicaoDe, MIGRATIONS_DIR } from "@/test/migracoes";
import { ROLES, PERMISSION_KEYS, PERMISSION_LABELS, ROLE_FEATURES, permissaoServeAoCargo, mesclarPermissoes, montarMapaCargos } from "./roles";

const RAIZ = join(__dirname, "..", "..");
const SRC = join(RAIZ, "src");
const semComentario = (fonte) => fonte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

/** Os arquivos de código de uma pasta, sem os testes, com o texto sem comentário. */
function arquivosDe(pasta, extensao) {
  return readdirSync(pasta, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && extensao.test(f.name) && !/\.test\.\w+$/.test(f.name) && !(f.parentPath ?? f.path).includes("node_modules"))
    .map((f) => join(f.parentPath ?? f.path, f.name))
    .map((caminho) => [relative(pasta, caminho).split("\\").join("/"), semComentario(readFileSync(caminho, "utf8"))]);
}
const arquivosDoApp = () => arquivosDe(SRC, /\.jsx?$/);

// ── O que o banco aceita ───────────────────────────────────────────
// A 20240108 apaga todas as policies de antes e escreve as de hoje.
const SQL = migracoes().filter((nome) => nome >= "20240108")
  .map((nome) => readFileSync(join(MIGRATIONS_DIR, nome), "utf8").replace(/--[^\n]*/g, ""));

/**
 * As policies vivas da tabela, pelas migrations na ordem em que rodam: a última
 * definição vale. As RESTRICTIVE só estreitam, e a que se prende a uma chave (o
 * caixa só grava o endereço da ponte em `config`) não abre a tabela.
 */
function policiesDe(tabela) {
  const nome = String.raw`"?(\w+)"?\s+ON\s+(?:public\.)?${tabela}\b`;
  const comandos = new RegExp(
    `DROP POLICY (?:IF EXISTS )?${nome}`
    + String.raw`|CREATE POLICY ${nome}\s*(AS (?:RESTRICTIVE|PERMISSIVE)\s+)?(?:FOR (\w+))?([\s\S]*?);`
    + String.raw`|ALTER POLICY ${nome}([\s\S]*?);`, "g");
  const vivas = new Map();
  for (const sql of SQL) {
    for (const [, apagada, criada, tipo, comando, corpo, mudada, corpoNovo] of sql.matchAll(comandos)) {
      if (apagada) vivas.delete(apagada);
      else if (criada) vivas.set(criada, { restritiva: /RESTRICTIVE/.test(tipo ?? ""), comando: (comando ?? "ALL").toUpperCase(), corpo });
      else if (vivas.has(mudada)) vivas.get(mudada).corpo = corpoNovo;
    }
  }
  return [...vivas.values()].filter((p) => !p.restritiva);
}

const cargosNoTexto = (texto) => Object.keys(ROLES).filter((cargo) => texto.includes(`'${cargo}'`));
/** Os cargos com uma policy para o comando que vale na tabela inteira. */
function cargosNaTabela(tabela, comando) {
  const cargos = policiesDe(tabela)
    .filter((p) => ["ALL", comando].includes(p.comando) && !/\b(?:key|origem)\s*(?:=|IN)\s*\(?\s*'/.test(p.corpo))
    .flatMap((p) => cargosNoTexto(p.corpo));
  return [...new Set(cargos)].sort();
}
/** Os cargos da primeira conferência de cargo da função (`NOT IN (...)` antes do RAISE ou do não). */
function cargosNaFuncao(funcao) {
  const sql = ultimaDefinicaoDe(funcao).replace(/--[^\n]*/g, "");
  const corpo = sql.slice(sql.indexOf(`FUNCTION public.${funcao}`));
  return cargosNoTexto(/NOT IN \(([^)]*)\)/.exec(corpo)?.[1] ?? "").sort();
}

/** O principal de cada tela: o que ela lê ou grava para servir de alguma coisa. */
const PRINCIPAL_DA_TELA = {
  produtos: [["products", "INSERT"], ["products", "UPDATE"], ["products", "DELETE"]],
  financeiro: [["lancamentos", "SELECT"], ["lancamentos", "INSERT"], ["lancamentos", "UPDATE"], ["taxas_pagamento", "SELECT"]],
  configuracoes: [["config", "INSERT"], ["config", "UPDATE"], ["mesas", "INSERT"], ["mesas", "UPDATE"]],
  jarvas: ["jarvas_quem_cadastra_cardapio", "jarvas_portas_do_login"],
  relatorio: [["vendas", "SELECT"], ["venda_itens", "SELECT"], ["venda_pagamentos", "SELECT"], ["fechamentos", "SELECT"]],
  estoque: ["estoque_quem_ajusta", ["estoque", "INSERT"], ["estoque", "UPDATE"]],
  pdv: ["abrir_caixa", "fechar_caixa", "registrar_movimento_caixa", ["vendas", "INSERT"], ["venda_pagamentos", "INSERT"]],
};

describe("cada acesso só é oferecido a quem o banco aceita (rodadas 318 e 319)", () => {
  const SO_DE_ALGUNS = PERMISSION_KEYS.filter((key) => Object.keys(ROLES).some((cargo) => !permissaoServeAoCargo(cargo, key)));

  it("todo acesso que não é de todos os cargos tem o principal da tela conferido", () => {
    expect(SO_DE_ALGUNS.sort()).toEqual(Object.keys(PRINCIPAL_DA_TELA).sort());
  });

  it.each(Object.entries(PRINCIPAL_DA_TELA))("%s: os cargos da tela são os que o banco aceita", (key, conferir) => {
    const daTela = Object.keys(ROLES).filter((cargo) => permissaoServeAoCargo(cargo, key)).sort();
    expect(daTela.length).toBeGreaterThan(0);
    for (const onde of conferir) {
      const doBanco = Array.isArray(onde) ? cargosNaTabela(...onde) : cargosNaFuncao(onde);
      expect(doBanco, `${PERMISSION_LABELS[key]}: ${[].concat(onde).join(" ")}`).toEqual(daTela);
    }
  });

  // O limite do caixa em `config` é por chave: se ele virar mais do que o endereço da
  // ponte, a pergunta de Configurações para o caixa volta ao dono.
  it("em Configurações, o caixa só grava o endereço da ponte", () => {
    const doCaixa = policiesDe("config").filter((p) => cargosNoTexto(p.corpo).includes("caixa"));
    expect(doCaixa.length).toBe(1);
    expect([...doCaixa[0].corpo.matchAll(/key\s*(?:=|IN)\s*\(?\s*('[^)]*')/g)].map((m) => m[1].trim())).toEqual(["'ponte_endereco'", "'ponte_endereco'"]);
  });

  // E esse endereço não precisa da tela: quem o grava é o aplicativo do computador do
  // caixa, com qualquer pessoa logada. O caixa sem Configurações continua gravando.
  it("o endereço da ponte é gravado pelo aplicativo, sem depender de permissão", () => {
    const ponte = arquivosDoApp().filter(([nome]) => ["components/shared/PonteLocalBridge.jsx", "hooks/usePonteLocal.js"].includes(nome));
    expect(ponte).toHaveLength(2);
    expect(ponte.map(([, fonte]) => fonte).join("\n")).toMatch(/ativo: PONTE_LIBERADA_NO_PRODUTO && ponteLocalAtiva === true && !isMobile && !!currentUser,/);
    for (const [nome, fonte] of ponte) expect(fonte, nome).not.toMatch(/\bpermissions\b/);
  });

  it("nenhum cargo nasce com permissão que não serve a ele, nem o guia do cargo promete", () => {
    const NO_GUIA = {
      produtos: /produto|cardápio/i, financeiro: /financeiro/i, configuracoes: /configura/i, jarvas: /jarvas/i,
      relatorio: /relatório/i, estoque: /estoque/i, pdv: /frente de caixa/i,
    };
    expect(Object.keys(NO_GUIA).sort()).toEqual(Object.keys(PRINCIPAL_DA_TELA).sort());
    for (const [cargo, { permissions }] of Object.entries(ROLES)) {
      for (const key of SO_DE_ALGUNS.filter((k) => !permissaoServeAoCargo(cargo, k))) {
        expect(permissions[key], `${cargo}: ${key}`).toBe(false);
        expect(ROLE_FEATURES[cargo].join(" "), `${cargo}: ${key}`).not.toMatch(NO_GUIA[key]);
      }
    }
  });

  it("com tudo ligado no banco, na matriz e na pessoa, vale só o que serve ao cargo", () => {
    const tudo = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
    const mapa = montarMapaCargos(Object.keys(ROLES).map((role) => ({ role, permissions: tudo })));
    for (const cargo of Object.keys(ROLES)) {
      const esperado = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, permissaoServeAoCargo(cargo, k)]));
      expect(mesclarPermissoes(mapa[cargo], tudo, cargo), cargo).toEqual(esperado);
    }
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

// "Transferir comandas" ligava e desligava sem mudar nada, porque ninguém lia a chave.
// Se alguém passar a ler, ela volta a ser uma permissão de verdade, com tela e com
// decisão do dono, e não um interruptor solto.
describe("a chave transferir não é lida por ninguém (rodada 319)", () => {
  const A_CHAVE = /["'`]transferir["'`]|\btransferir\s*:|\??\.transferir\b/;

  it("nem no app, nem nas funções de borda, nem nos programas do caixa", () => {
    const pastas = [["src", /\.jsx?$/], ["supabase/functions", /\.[jt]s$/], ["bot", /\.[cm]?js$/], ["ponte", /\.[cm]?js$/]];
    for (const [pasta, extensao] of pastas) {
      const arquivos = arquivosDe(join(RAIZ, pasta), extensao);
      expect(arquivos.length, pasta).toBeGreaterThan(0);
      expect(arquivos.filter(([, fonte]) => A_CHAVE.test(fonte)).map(([nome]) => `${pasta}/${nome}`)).toEqual([]);
    }
  });

  it("nem no banco: nenhuma migration cita a chave, e nada exige que o mapa a tenha", () => {
    expect(SQL.filter((sql) => /'transferir'|"transferir"/.test(sql))).toEqual([]);
    // As duas colunas guardam o mapa como veio: sem CHECK, sem lista de chaves.
    for (const coluna of [/permissions jsonb;/, /permissions jsonb\s+NOT NULL DEFAULT '\{\}'::jsonb/]) {
      expect(SQL.some((sql) => coluna.test(sql))).toBe(true);
    }
    expect(SQL.filter((sql) => /CHECK\s*\([^;]*\bpermissions\b/.test(sql))).toEqual([]);
  });
});
