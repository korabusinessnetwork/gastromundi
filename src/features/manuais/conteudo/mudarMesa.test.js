import { describe, it, expect } from "vitest";
import { getPermissions } from "@/constants/roles";
import { manuaisDaPessoa } from "../regras/cargosDoManual";
import { buscarManuais } from "../regras/busca";
import { MANUAIS as CELULAR } from "./celular";
import { MANUAIS as EQUIPE } from "./equipe";

/** Rodada 347: o garçom muda a mesa da comanda pelo celular, e os Manuais abrem também no aviso Caixa fechado. */
const artigo = (manuais, id) => manuais.find((a) => a.id === id);
const secao = (a, titulo) => {
  const { passos, dica = "" } = a.secoes.find((s) => s.titulo === titulo) ?? { passos: [] };
  return [...passos, dica].join("\n");
};
const doGarcom = manuaisDaPessoa(CELULAR, { role: "garcom", permissions: getPermissions("garcom") });

describe("o manual de mudar a mesa pelo celular", () => {
  const texto = secao(artigo(doGarcom, "celular-comandas"), "Mudar a mesa ou o apelido");

  it("o garçom lê, com os nomes da tela e sem pedir senha", () => {
    for (const nome of ["“Mudar mesa”", "“Informar mesa”", "“Número ou nome da mesa”", "“Apelido do cliente”", "“Salvar”"]) expect(texto).toContain(nome);
    expect(texto).toMatch(/Não pede senha/);
  });

  it("avisa o que a equipe precisa saber: o papel que já saiu, o pedido do QR Code e a internet", () => {
    expect(texto).toMatch(/papel que já saiu na cozinha continua com a mesa de antes/);
    expect(texto).toMatch(/pediu pelo QR Code.*lance o pedido dele antes de mudar a mesa/);
    expect(texto).toMatch(/Sem internet.*quando ela voltar/);
    expect(texto).toMatch(/em uso/);
  });

  // Sem internet o registro é tentado uma vez e se perde (resíduo 5 do spec): o manual não pode prometer (ajuste 1 da revisão).
  it("só promete o histórico para a mudança feita com internet", () => {
    expect(texto).toMatch(/A mudança feita com internet fica no histórico, com quem mudou, a mesa de antes e a nova\./);
    expect(texto.match(/histórico/g)).toHaveLength(1);
  });

  it("o de lançar aponta para ele, na comanda que já tem mesa", () => {
    expect(secao(artigo(doGarcom, "celular-lancar-um-pedido"), "Conferir e lançar")).toMatch(/já tem mesa.*“Mudar mesa”/);
  });

  it("a busca por mesa acha o artigo", () => {
    expect(buscarManuais(doGarcom, "mudar mesa").map((a) => a.id)).toContain("celular-comandas");
  });
});

describe("onde ficam os Manuais no celular", () => {
  it("os três lugares que dizem falam também do caixa fechado", () => {
    expect(secao(artigo(CELULAR, "celular-aba-mais"), "Os módulos")).toMatch(/caixa fechado.*“Manuais”/);
    expect(secao(artigo(CELULAR, "celular-sem-internet-ou-caixa-fechado"), "Caixa fechado")).toMatch(/toque em “Manuais”/);
    expect(secao(artigo(EQUIPE, "equipe-o-que-cada-cargo-ve"), "Os manuais de cada cargo")).toMatch(/aba “Mais”.*“Caixa fechado”/);
  });
});
