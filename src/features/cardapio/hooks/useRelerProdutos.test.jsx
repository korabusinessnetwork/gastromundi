// @vitest-environment jsdom
//
// Ajuste 3 da integração das rodadas 298, 299 e 300: quem confere se o produto
// novo sem resposta do banco foi gravado precisa da lista relida, e o
// `recarregarProdutos` do catálogo só diz se a leitura deu certo. O gancho espera
// o desenho seguinte e devolve a lista que a tela passou a ter.
import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, act } from "@testing-library/react";
import { useRelerProdutos } from "./useRelerProdutos";

let api;
function Tela({ releitura }) {
  const [products, setProducts] = useState([{ id: 1, name: "Molho picante" }]);
  const recarregarProdutos = async () => {
    const r = await releitura();
    if (!r.error) setProducts(r.data);
    return { error: r.error ?? null };
  };
  api = useRelerProdutos(products, recarregarProdutos);
  return <span>{products.length}</span>;
}

// O `act` assíncrono só desenha depois que a função dele termina: esperar ali
// dentro pelo desenho travaria. A releitura começa dentro dele, e ele desenha o
// que ela pede até não sobrar nada; a promessa é lida depois.
async function relerNaTela() {
  let promessa;
  await act(async () => { promessa = api.reler(); });
  return promessa;
}

describe("useRelerProdutos", () => {
  it("devolve a lista relida, e não a de antes da releitura", async () => {
    const relida = [{ id: 1, name: "Molho picante" }, { id: "p9", name: "Molho da casa" }];
    render(<Tela releitura={async () => ({ data: relida })} />);

    const resultado = await relerNaTela();

    expect(resultado.error).toBeNull();
    expect(resultado.produtos).toEqual(relida);
  });

  it("com a releitura falhando, devolve o erro sem lista", async () => {
    const semRede = { message: "TypeError: Failed to fetch" };
    render(<Tela releitura={async () => ({ error: semRede })} />);

    const resultado = await relerNaTela();

    expect(resultado).toEqual({ error: semRede, produtos: null });
  });

  it("a releitura que lança vira erro, sem travar quem espera", async () => {
    render(<Tela releitura={async () => { throw new Error("caiu"); }} />);

    const resultado = await relerNaTela();

    expect(resultado.produtos).toBeNull();
    expect(resultado.error).toBeInstanceOf(Error);
  });
});
