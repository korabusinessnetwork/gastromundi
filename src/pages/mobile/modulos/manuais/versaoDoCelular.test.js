import { describe, it, expect } from "vitest";
import { getPermissions } from "@/constants/roles";
import { MANUAIS_DO_SISTEMA } from "@/features/manuais/regras/manuaisDoSistema";
import { FEITO_NO_CELULAR, TELA_SO_DO_CELULAR } from "@/features/manuais/regras/fimNoCelular";
import { MODULOS_MAIS } from "@/pages/mobile/pagina/apoio";
import { versaoDoCelular } from "./versaoDoCelular";

// Ajuste da revisão da rodada 341. A tabela, com o porquê de cada linha, está em
// specs/manuais-por-cargo.md, seção 14.
const DONA = { id: 1, role: "admin", permissions: getPermissions("admin") };
const versao = (rota, usuario = DONA, moduloHabilitado = () => true) => versaoDoCelular(rota, usuario, moduloHabilitado);
const telaDo = (artigo) => TELA_SO_DO_CELULAR[artigo.id] ?? artigo.tela;

describe("a versão do celular de cada tela dos manuais", () => {
  it("é a do cartão do Mais, e a engrenagem para as Configurações", () => {
    expect(versao("/app/pdv")).toBe("pdv");
    expect(versao("/app/cozinha")).toBe("cozinha");
    expect(versao("/app/configuracoes")).toBe("configuracoes");
    for (const rota of ["/app/dashboard", "/app/notas-fiscais", "/app/admin", "/app/fiscal", "/app/feedbacks", "/app/nao-existe"]) expect(versao(rota), rota).toBeNull();
  });

  it("a pessoa que não vê o cartão não abre a versão dele", () => {
    expect(versao("/app/estoque", { id: 2, role: "caixa", permissions: getPermissions("caixa") })).toBeNull();
    expect(versao("/app/pdv", DONA, (modulo) => modulo !== "pdv")).toBeNull();
  });

  it("o cartão que ainda leva à tela do computador não tem versão do celular", () => {
    MODULOS_MAIS.push({ chave: "tela-nova", perm: "pdv", modulo: null, rota: "/app/tela-nova" });
    try { expect(versao("/app/tela-nova")).toBeNull(); } finally { MODULOS_MAIS.pop(); }
  });

  // A tela que ganhar uma versão do celular também reprova aqui, até alguém ler a tela e dizer.
  it("todo artigo cuja tela tem versão do celular diz se ela faz o que ele ensina", () => {
    const comVersao = MANUAIS_DO_SISTEMA.filter((a) => telaDo(a) && versao(telaDo(a).rota)).map((a) => a.id);
    const semResposta = comVersao.filter((id) => !Object.prototype.hasOwnProperty.call(FEITO_NO_CELULAR, id));
    expect(semResposta, `Leia a tela do celular e diga em src/features/manuais/regras/fimNoCelular.js se ela faz o que o manual ensina:\n${semResposta.join("\n")}`).toEqual([]);
    expect(Object.keys(FEITO_NO_CELULAR).filter((id) => !comVersao.includes(id)), "artigo que não existe, ou cuja tela só existe no computador").toEqual([]);
  });
});
