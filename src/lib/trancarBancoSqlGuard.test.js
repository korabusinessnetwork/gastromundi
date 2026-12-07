import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { SLUGS_RESERVADOS } from "./slugEstabelecimento";

// Onda 0, rodada 0.1 da revisão de 2026-12 (docs/09_BACKLOG/revisao_2026-12).
// Cada correção da migration 20270105 tem uma checagem aqui, e a definição
// VIGENTE de cada função (a do último arquivo que a recria) é a que conta:
// uma migration futura que volte atrás reprova a suíte.
const DIR = join(__dirname, "../../supabase/migrations");
const arquivos = readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort();
const conteudo = Object.fromEntries(arquivos.map((n) => [n, readFileSync(join(DIR, n), "utf8")]));

function semComentario(sql) {
  return sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
}

/** Corpo vigente de uma função: o do último arquivo que a cria ou recria. */
function definicaoVigente(nome) {
  const re = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${nome}\\s*\\(`, "i");
  const donos = arquivos.filter((n) => re.test(conteudo[n]));
  expect(donos.length, `nenhuma migration cria ${nome}`).toBeGreaterThan(0);
  const sql = semComentario(conteudo[donos[donos.length - 1]]);
  const inicio = sql.search(re);
  const fim = sql.indexOf("$$;", sql.indexOf("$$", inicio) + 2);
  return sql.slice(inicio, fim);
}

const MIG = semComentario(conteudo["20270105_trancar_banco.sql"] ?? "");

describe("Trancar o banco (rodada 0.1)", () => {
  it("comandas_arquivadas tem a RESTRICTIVE de isolamento por estabelecimento", () => {
    expect(MIG).toMatch(/comandas_arquivadas_tenant_isolation[\s\S]{0,120}AS RESTRICTIVE FOR ALL[\s\S]{0,80}tenant_id = public\.tenant_atual_id\(\)/);
  });

  it("a função pública que testava senha é apagada", () => {
    expect(MIG).toMatch(/DROP FUNCTION IF EXISTS public\.registrar_tentativa_login\(text, text\)/);
  });

  it("verificar_senha_admin vigente conta as tentativas e exige sessão", () => {
    const f = definicaoVigente("verificar_senha_admin");
    expect(f).toMatch(/VOLATILE/);
    expect(f).toMatch(/senha_admin_tentativas/);
    expect(f).toMatch(/v_falhas >= 5/);
    expect(f).toMatch(/IF v_caller IS NULL THEN/);
  });

  it("login_tentativas tem a coluna que as funções procuram", () => {
    expect(MIG).toMatch(/RENAME COLUMN email TO chave/);
  });

  it('"pautas" é endereço reservado no banco e na tela', () => {
    expect(definicaoVigente("slug_reservado")).toMatch(/'pautas'/);
    expect(SLUGS_RESERVADOS).toContain("pautas");
  });

  it("pautas só abre para conta sem estabelecimento", () => {
    expect(definicaoVigente("eh_socio_pautas")).toMatch(/tenant_atual_id\(\) IS NULL/);
  });

  it("proximo_numero_nfce vigente usa a guarda IS NOT TRUE", () => {
    const f = definicaoVigente("proximo_numero_nfce");
    expect(f).toMatch(/\(p_tenant_id = public\.tenant_atual_id\(\)\) IS NOT TRUE/);
    expect(f).not.toMatch(/IF NOT \(/);
  });

  it("o hook de token só entrega papel e estabelecimento para cadastro ativo", () => {
    expect(definicaoVigente("custom_access_token_hook")).toMatch(/AND active = true/);
  });

  it("nfce_emitidas: só caixa, gerente e admin gravam, com isolamento", () => {
    for (const p of ["nfce_emitidas_insert", "nfce_emitidas_update"]) {
      const bloco = MIG.slice(MIG.indexOf(`CREATE POLICY "${p}"`), MIG.indexOf(";", MIG.indexOf(`CREATE POLICY "${p}"`)));
      expect(bloco).toMatch(/IN \('caixa', 'gerente', 'admin'\)/);
    }
    expect(MIG).toMatch(/nfce_emitidas_tenant_isolation[\s\S]{0,120}AS RESTRICTIVE FOR ALL/);
  });

  it("uma nota autorizada por venda e um número por série", () => {
    // A 20270106 trocou o índice da 20270105: a reserva com falha grava uma
    // linha pendente, e a nova tentativa da mesma venda precisa gravar a sua.
    const ajuste = semComentario(conteudo["20270106_nota_unica_autorizada.sql"] ?? "");
    expect(ajuste).toMatch(/DROP INDEX IF EXISTS public\.nfce_emitidas_venda_unica/);
    expect(ajuste).toMatch(/UNIQUE INDEX IF NOT EXISTS nfce_emitidas_venda_autorizada_unica[\s\S]{0,120}WHERE status = 'autorizada'/);
    expect(MIG).toMatch(/UNIQUE INDEX IF NOT EXISTS nfce_emitidas_numero_unico[\s\S]{0,80}\(tenant_id, tp_amb, serie, numero\)/);
  });
});
