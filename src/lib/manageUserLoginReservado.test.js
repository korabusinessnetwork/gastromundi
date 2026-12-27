import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "fs";
import { join } from "path";
import {
  LOGIN_RESERVADO,
  MENSAGEM_LOGIN_RESERVADO,
  loginReservado,
} from "../../supabase/functions/_shared/loginReservado.ts";

/**
 * Rodada 335 (TD092): a função manage-user não cria conta de acesso com o
 * login delivery.
 *
 * A comanda que o pedido do cardápio online gera é gravada com o autor
 * "delivery", e um funcionário com esse login abriria comandas com o mesmo
 * autor. Decisão do dono (26/12): reservar o login. A tela de usuários recusa
 * antes de gravar, o banco recusa a troca para ele (gatilho da 20270513) e a
 * função recusa criar a conta, com a mesma frase nos três.
 *
 * Mesmo instrumento de functionsGuardaEntrada.test.js:
 *   (A) COMPORTAMENTO, em _shared/loginReservado.ts, que é puro e roda aqui;
 *   (B) FIAÇÃO, no texto do index.ts (ele chama Deno.serve no topo e importa de
 *       URL, então nenhum teste o carrega): a ação create chama a regra e
 *       responde 400 com a frase antes de qualquer gravação.
 * A manage-user não tem ação de trocar o login (ele não muda depois de criado,
 * rodada 297); a troca pela API é a do banco, provada no cenário 203. O
 * provisionamento do Console e o cadastro pelo site usam a mesma regra (ajuste
 * da revisão, no fim deste arquivo).
 */

const RAIZ = join(__dirname, "../..");
const FUNCOES = join(RAIZ, "supabase/functions");
const INDEX = join(FUNCOES, "manage-user/index.ts");

/** O texto do index.ts sem as linhas de comentário. */
function semComentarios(caminho) {
  return readFileSync(caminho, "utf8")
    .split("\n")
    .filter((linha) => {
      const t = linha.trim();
      return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/*"));
    })
    .join("\n");
}

describe("manage-user: a regra do login reservado (A, comportamento)", () => {
  it("o login reservado é delivery", () => {
    expect(LOGIN_RESERVADO).toBe("delivery");
  });

  it("recusa delivery sem diferença de maiúscula e sem contar espaço nenhum", () => {
    for (const login of ["delivery", "Delivery", "DELIVERY", " delivery", "delivery ", "de livery", "deli\tvery", "deli\u00a0very"]) {
      expect(loginReservado(login)).toBe(true);
    }
  });

  it("deixa passar o login parecido, o vazio e o corpo que não é texto", () => {
    for (const login of ["deliveryman", "delivery2", "entregas", "delivery.loja", "delivry", "", null, undefined, 42, {}, ["delivery"]]) {
      expect(loginReservado(login)).toBe(false);
    }
  });

  it("a frase diz o que fazer, sem travessão", () => {
    expect(MENSAGEM_LOGIN_RESERVADO).toBe("O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.");
    expect(MENSAGEM_LOGIN_RESERVADO).not.toMatch(/\u2014/);
  });
});

describe("manage-user: a ação create recusa o login reservado (B, fiação)", () => {
  const fonte = semComentarios(INDEX);
  const create = fonte.slice(fonte.indexOf('if (action === "create")'), fonte.indexOf('if (action === "update_password")'));

  it("importa a regra do _shared", () => {
    expect(fonte).toMatch(/import \{ loginReservado, MENSAGEM_LOGIN_RESERVADO \} from "\.\.\/_shared\/loginReservado\.ts";/);
  });

  it("responde 400 com a frase da regra, pelo login que chegou", () => {
    expect(create).toContain("if (loginReservado(username)) return json({ error: MENSAGEM_LOGIN_RESERVADO }, 400);");
  });

  it("a recusa vem antes de criar a conta no Auth e de vincular o cadastro", () => {
    const recusa = create.indexOf("loginReservado(username)");
    expect(recusa).toBeGreaterThan(-1);
    expect(recusa).toBeLessThan(create.indexOf("auth.admin.createUser("));
    expect(recusa).toBeLessThan(create.indexOf('.from("users")'));
  });

  it("das funções, só a manage-user importa a regra direto; as outras duas, pelo módulo de validação delas", () => {
    const quemUsa = readdirSync(FUNCOES)
      .filter((pasta) => pasta !== "_shared" && existsSync(join(FUNCOES, pasta, "index.ts")))
      .filter((pasta) => readFileSync(join(FUNCOES, pasta, "index.ts"), "utf8").includes("_shared/loginReservado.ts"));
    expect(quemUsa).toEqual(["manage-user"]);
  });
});

// Ajuste da revisão da rodada 335 (resíduo 1): o primeiro administrador de um
// estabelecimento novo nasce pelo Console (provisionar-estabelecimento) e pelo
// cadastro pelo site (cadastro-self-service), com service_role, fora do gatilho
// de users. A regra chega às duas pelo módulo puro de cada uma, que os testes
// delas exercitam (src/lib/provisionamentoValidacao.test.js e
// src/features/cadastro/regras/cadastroServidor.test.js); aqui, a fiação.
describe("as funções que criam o primeiro administrador usam a mesma regra (fiação)", () => {
  const SHARED = join(FUNCOES, "_shared");

  it("o Console: a validação da borda importa a regra e recusa com a frase, depois de normalizar o login", () => {
    const validacao = semComentarios(join(SHARED, "validacaoProvisionamento.ts"));
    expect(validacao).toMatch(/import \{ loginReservado, MENSAGEM_LOGIN_RESERVADO \} from "\.\/loginReservado\.ts";/);
    const corpo = validacao.slice(validacao.indexOf("export function validarEntradaProvisionamento("));
    const normaliza = corpo.indexOf("const username = normalizarUsername(comoTexto(admin.username));");
    const recusa = corpo.indexOf("if (loginReservado(username)) return erro(MENSAGEM_LOGIN_RESERVADO);");
    expect(normaliza).toBeGreaterThan(-1);
    expect(recusa).toBeGreaterThan(normaliza);
    expect(recusa).toBeLessThan(corpo.indexOf("return {\n    erro: null,"));
    expect(readFileSync(join(FUNCOES, "provisionar-estabelecimento", "index.ts"), "utf8"))
      .toMatch(/from "\.\.\/_shared\/validacaoProvisionamento\.ts"/);
  });

  it("o cadastro pelo site: o login que sai do nome do dono não é o reservado", () => {
    const cadastro = semComentarios(join(SHARED, "cadastroSelfService.ts"));
    expect(cadastro).toMatch(/import \{ loginReservado \} from "\.\/loginReservado\.ts";/);
    expect(cadastro).toContain('return usuario.length >= MIN_USERNAME && !loginReservado(usuario) ? usuario : "admin";');
    expect(readFileSync(join(FUNCOES, "cadastro-self-service", "index.ts"), "utf8"))
      .toMatch(/from "\.\.\/_shared\/cadastroSelfService\.ts"/);
  });
});
