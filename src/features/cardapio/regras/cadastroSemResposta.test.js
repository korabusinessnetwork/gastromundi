// Ajuste 3 da integração das rodadas 298, 299 e 300: o produto novo cuja gravação
// ficou sem resposta do banco pode ter sido gravado. A regra acha, na lista
// relida, o produto que a tentativa criou: um que não estava na lista antes, com o
// mesmo nome e a mesma categoria. Um de mesmo nome que já existia não conta.
//
// Segundo ajuste da revisão da rodada 300: "antes" é a lista que este aparelho
// tinha, e os produtos não chegam em tempo real. Um produto de mesmo nome e
// categoria cadastrado por outro aparelho depois da carga era adotado como o
// cadastro sem resposta. Agora o preço tentado também é conferido.
import { describe, it, expect } from "vitest";
import { conferirCadastrosSemResposta, idsDosProdutos } from "./cadastroSemResposta";

const PICANTE = { id: 1, name: "Molho picante", category: "Molhos" };
const ANTIGO = { id: 2, name: "Molho da casa", category: "Insumo" };
const NOVO = { id: "p9", name: "Molho da casa", category: "Insumo" };

describe("idsDosProdutos", () => {
  it("guarda os ids como texto, para o número e o texto baterem", () => {
    const ids = idsDosProdutos([{ id: 1 }, { id: "p9" }]);
    expect(ids.has("1")).toBe(true);
    expect(ids.has("p9")).toBe(true);
    expect(idsDosProdutos(null).size).toBe(0);
  });
});

describe("conferirCadastrosSemResposta", () => {
  it("acha o produto que não estava na lista, com o mesmo nome e a mesma categoria", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: idsDosProdutos([PICANTE]),
      produtos: [PICANTE, NOVO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([{ pendente: { nome: "Molho da casa", categoria: "Insumo" }, produto: NOVO }]);
    expect(semProduto).toEqual([]);
  });

  it("não liga para maiúsculas nem para espaço nas pontas", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 7, name: "X-BACON", category: "Delivery" }],
      pendentes: [{ nome: " x-bacon ", categoria: "delivery" }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([7]);
  });

  it("um produto de mesmo nome que já existia antes da tentativa não conta", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: idsDosProdutos([PICANTE, ANTIGO]),
      produtos: [PICANTE, ANTIGO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toHaveLength(1);
  });

  it("o mesmo nome em outra categoria não é o produto da tentativa", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 3, name: "Molho da casa", category: "Molhos" }],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([]);
  });

  it("sem categoria no cadastro, confere só o nome", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [NOVO],
      pendentes: [{ nome: "Molho da casa" }],
    });
    expect(achados.map((a) => a.produto)).toEqual([NOVO]);
  });

  it("cada produto achado serve a um cadastro só", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [NOVO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }, { nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toHaveLength(1);
    expect(semProduto).toHaveLength(1);
  });

  it("sem produto novo na lista relida, o cadastro não foi gravado", () => {
    const pendente = { nome: "Coca lata", categoria: "Bebidas" };
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: idsDosProdutos([PICANTE]),
      produtos: [PICANTE],
      pendentes: [pendente],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toEqual([pendente]);
  });

  it("o preço tentado também é conferido: o de outro preço, cadastrado por outro aparelho, não conta", () => {
    const DO_OUTRO = { id: 50, name: "X-BACON", price: 30, category: "Delivery" };
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [DO_OUTRO],
      pendentes: [{ nome: "X-BACON", categoria: "Delivery", preco: 32 }],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toHaveLength(1);
  });

  it("o preço bate em centavos, venha ele como número ou como texto do banco", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 8, name: "X-BACON", price: "32.50", category: "Delivery" }, { id: 9, name: "Coca lata", price: 0, category: "Insumo" }],
      pendentes: [{ nome: "X-BACON", categoria: "Delivery", preco: 32.5 }, { nome: "Coca lata", categoria: "Insumo", preco: 0 }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([8, 9]);
  });

  // Ajuste 4 da integração da rodada 300 (ponto 2): o banco arredonda o preço de
  // três casas meio para longe do zero, sobre o texto decimal, e a conta em ponto
  // flutuante arredondava para o outro lado; o produto gravado não era achado.
  it.each([
    [1.005, 1.01],
    ["32.995", "33.00"],
    [2.135, 2.14],
  ])("o preço tentado de três casas (%s) bate com o que o banco gravou (%s)", (tentado, gravado) => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 8, name: "X-BACON", price: gravado, category: "Delivery" }],
      pendentes: [{ nome: "X-BACON", categoria: "Delivery", preco: tentado }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([8]);
  });

  // Ajuste 4 da integração da rodada 300 (ponto 1): o grupo de escolha guarda uma
  // lista só de candidatos, cada um com a lista de antes da sua tentativa, e o
  // produto que um candidato já achou não serve a outro.
  it("cada cadastro pode trazer a lista de antes da sua tentativa, no lugar da geral", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [PICANTE, NOVO],
      pendentes: [
        { nome: "Molho da casa", categoria: "Insumo", idsAntes: idsDosProdutos([PICANTE, NOVO]) },
        { nome: "Molho picante", categoria: "Molhos", idsAntes: new Set() },
      ],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([1]);
    expect(semProduto.map((p) => p.nome)).toEqual(["Molho da casa"]);
  });

  it("o produto já tomado por outro cadastro não serve a este", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      tomados: new Set(["p9"]),
      produtos: [NOVO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([]);
  });

  it("sem preço no cadastro, o preço não é conferido", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ ...NOVO, price: 3 }],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p9"]);
  });
});
